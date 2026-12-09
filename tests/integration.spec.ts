import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';

const url=process.env.VITE_SUPABASE_URL;
const key=process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const serviceKey=process.env.PKAGI_TEST_SERVICE_KEY;
const local=!!(url && /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(url) && key && serviceKey);
test.skip(!local,'Requires the disposable local Supabase stack.');
const options={auth:{autoRefreshToken:false,persistSession:false}};
const password='Local-test-pass-496!';
const stamp=randomUUID().slice(0,8);
const users=new Set<string>();
const system=()=>createClient(url!,serviceKey!,options);
const client=()=>createClient(url!,key!,options);

async function fixture(label:string,role='alumnus',status='approved') {
  const email=label+'-'+stamp+'@example.test';
  const admin=system();
  const {data,error}=await admin.auth.admin.createUser({email,password,email_confirm:true,user_metadata:{full_name:label+' '+stamp}});
  if (error) throw error;
  const id=data.user.id;
  users.add(id);
  const member=await admin.from('members').update({role,status}).eq('id',id);
  if (member.error) throw member.error;
  const signed=client();
  const login=await signed.auth.signInWithPassword({email,password});
  if (login.error) throw login.error;
  return {id,email,signed};
}
async function signIn(page:Page,email:string, secret=password) {
  await page.goto('/login');
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password',{exact:true}).fill(secret);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await expect(page).toHaveURL(/\/app$/);
}

test.afterAll(async()=>{
  for (const id of users) {
    const path=id+'/avatar';
    await system().storage.from('avatars').remove([path]);
    await system().auth.admin.deleteUser(id);
  }
});

test('database denies private reads, role escalation, sender spoofing and invalid writes',async()=>{
  const admin=await fixture('Policy-admin','admin');
  const alice=await fixture('Policy-alice');
  const bob=await fixture('Policy-bob');
  const outsider=await fixture('Policy-outsider');
  const pending=await fixture('Policy-pending','alumnus','pending');
  expect((await client().from('profiles').select()).error).toBeTruthy();
  expect((await pending.signed.from('profiles').select('id')).data).toEqual([{id:pending.id}]);
  expect((await pending.signed.from('posts').insert({body:'pending cannot post'})).error).toBeTruthy();
  expect((await alice.signed.from('members').update({role:'admin'}).eq('id',alice.id)).error).toBeTruthy();
  expect((await alice.signed.rpc('review_member',{person:pending.id,decision:'approved'})).error).toBeTruthy();
  expect((await alice.signed.from('audit_log').select()).data).toEqual([]);
  expect((await alice.signed.from('events').insert({title:'Fake',details:'Forbidden',location:'Town',kind:'Event',starts_at:'2099-01-01'})).error).toBeTruthy();
  expect((await alice.signed.from('posts').insert({author_id:bob.id,body:'spoof'})).error).toBeTruthy();
  expect((await alice.signed.from('posts').insert({body:'   '})).error).toBeTruthy();
  expect((await alice.signed.from('profiles').update({linkedin:'javascript:alert(1)'}).eq('id',alice.id)).error).toBeTruthy();
  expect((await admin.signed.rpc('review_member',{person:pending.id,decision:'approved'})).error).toBeNull();
  expect((await pending.signed.from('members').select('status').single()).data).toEqual({status:'approved'});

  const {data:connection,error}=await alice.signed.from('connections').insert({recipient_id:bob.id}).select('id').single();
  expect(error).toBeNull();
  const id=connection!.id;
  expect((await alice.signed.rpc('accept_connection',{request:id})).error).toBeTruthy();
  expect((await alice.signed.from('messages').insert({connection_id:id,body:'Too early'})).error).toBeTruthy();
  expect((await bob.signed.rpc('accept_connection',{request:id})).error).toBeNull();
  const realtime=new Promise<string>((resolve,reject)=>{
    const timer=setTimeout(()=>reject(new Error('Realtime event timed out')),10000);
    bob.signed.channel('verify-'+id).on('postgres_changes',{event:'INSERT',schema:'public',table:'messages',filter:'connection_id=eq.'+id},event=>{
      clearTimeout(timer);resolve(event.new.body);
    }).subscribe(status=>{
      if (status==='SUBSCRIBED') void alice.signed.from('messages').insert({connection_id:id,body:'Private note'}).then(response=>{
        if (response.error) {clearTimeout(timer);reject(response.error);}
      });
    });
  });
  try { expect(await realtime).toBe('Private note'); } finally { await bob.signed.removeAllChannels(); }
  expect((await bob.signed.from('messages').select('body').eq('connection_id',id)).data).toEqual([{body:'Private note'}]);
  for (const account of [outsider,admin]) expect((await account.signed.from('messages').select('body').eq('connection_id',id)).data).toEqual([]);
  expect((await outsider.signed.from('messages').insert({connection_id:id,body:'Wrong participant'})).error).toBeTruthy();
  expect((await outsider.signed.from('notifications').select().eq('owner_id',bob.id)).data).toEqual([]);
  expect((await bob.signed.from('notifications').select('kind').eq('kind','message')).data).toEqual([{kind:'message'}]);
  expect((await bob.signed.from('blocks').insert({target_id:alice.id})).error).toBeNull();
  expect((await alice.signed.from('connections').select().eq('id',id)).data).toEqual([]);
  expect((await alice.signed.from('profiles').select().eq('id',bob.id)).data).toEqual([]);
  expect((await alice.signed.from('connections').insert({recipient_id:bob.id})).error).toBeTruthy();

  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aFfgAAAAASUVORK5CYII=','base64');
  expect((await alice.signed.storage.from('avatars').upload(bob.id+'/avatar',png,{contentType:'image/png'})).error).toBeTruthy();
  expect((await alice.signed.storage.from('avatars').upload(alice.id+'/avatar',new Uint8Array(2097153),{contentType:'image/png'})).error).toBeTruthy();
  expect((await alice.signed.storage.from('avatars').upload(alice.id+'/avatar','<svg/>',{contentType:'image/svg+xml'})).error).toBeTruthy();
  expect((await alice.signed.storage.from('avatars').upload(alice.id+'/avatar',png,{contentType:'image/png'})).error).toBeNull();
  expect((await client().storage.from('avatars').download(alice.id+'/avatar')).error).toBeTruthy();
  expect((await bob.signed.storage.from('avatars').download(alice.id+'/avatar')).error).toBeTruthy();
  for (let i=0;i<6;i++) expect((await alice.signed.from('posts').insert({body:'Quota row '+i})).error).toBeNull();
  expect((await alice.signed.from('posts').insert({body:'Quota exceeded'})).error?.code).toBe('42901');
});

test('website supports approval, directory, connections, messages, feed, events and safety controls',async({page,browser})=>{
  const admin=await fixture('Flow-admin','admin');
  const alice=await fixture('Flow-alice','alumnus','pending');
  const bob=await fixture('Flow-bob');
  const adminContext=await browser.newContext();
  const bobContext=await browser.newContext();
  try {
    const adminPage=await adminContext.newPage();
    const bobPage=await bobContext.newPage();
    await signIn(page,alice.email);
    await expect(page.getByRole('heading',{name:'Your account is under review'})).toBeVisible();
    await page.getByRole('link',{name:'Complete my profile'}).click();
    await page.getByLabel('Programme').fill('Engineering');
    await page.getByLabel('Graduation year').fill('2020');
    await page.getByLabel('City').fill('Bargarh');
    await page.getByLabel('LinkedIn profile URL').fill('https://www.linkedin.com/in/example-profile');
    await page.getByRole('button',{name:'Save profile'}).click();
    await expect(page.getByText('Profile saved.')).toBeVisible();
    await signIn(adminPage,admin.email);
    await adminPage.getByRole('link',{name:'Administration'}).click();
    await adminPage.locator('.list-row').filter({hasText:'Flow-alice '+stamp}).getByRole('button',{name:'Approve',exact:true}).click();
    await expect(adminPage.locator('.list-row').filter({hasText:'Flow-alice '+stamp})).toContainText('approved');
    await page.getByRole('link',{name:'Back to account status'}).click();
    await page.getByRole('button',{name:'Refresh status'}).click();
    await expect(page.getByRole('heading',{name:/^Welcome/})).toBeVisible();

    await page.getByRole('link',{name:'Alumni directory'}).click();
    await page.getByLabel('Name',{exact:true}).fill('Flow-bob '+stamp);
    await page.getByRole('button',{name:'Search alumni'}).click();
    await page.getByRole('link',{name:new RegExp('Flow-bob '+stamp)}).click();
    await page.getByRole('button',{name:'Connect',exact:true}).click();
    await expect(page.getByRole('link',{name:'View pending request'})).toBeVisible();
    await signIn(bobPage,bob.email);
    await bobPage.getByRole('link',{name:'My network'}).click();
    await bobPage.getByRole('button',{name:'Accept',exact:true}).click();
    await bobPage.getByRole('link',{name:'Message',exact:true}).click();
    await bobPage.getByLabel('Message',{exact:true}).fill('Hello from Bob '+stamp);
    await bobPage.getByRole('button',{name:'Send message'}).click();
    await expect(bobPage.getByText('Hello from Bob '+stamp)).toBeVisible();
    await page.goto('/app/notifications');
    await page.getByRole('link',{name:'New private message'}).click();
    await expect(page.getByText('Hello from Bob '+stamp)).toBeVisible();

    await page.getByRole('link',{name:'Community',exact:true}).click();
    const scriptText='<img src=x onerror=alert(42)> '+stamp;
    await page.getByLabel('Share an update').fill(scriptText);
    await page.getByRole('button',{name:'Publish post'}).click();
    const post=page.locator('article').filter({hasText:stamp});
    await expect(post.getByText(scriptText,{exact:true})).toBeVisible();
    await expect(post.locator('img')).toHaveCount(0);
    await post.getByRole('button',{name:/^Like/}).click();
    await expect(post.getByRole('button',{name:/^Unlike/})).toBeVisible();
    await post.getByText('Comments',{exact:true}).click();
    await post.getByLabel('Add a comment').fill('Good to reconnect '+stamp);
    await post.getByRole('button',{name:'Post comment'}).click();
    await expect(post.getByText('Good to reconnect '+stamp)).toBeVisible();

    await adminPage.getByRole('link',{name:'Events & reunions'}).click();
    await adminPage.getByText('Create an event',{exact:true}).click();
    await adminPage.getByLabel('Event title').fill('Reunion '+stamp);
    await adminPage.getByLabel('Category').selectOption('Reunion');
    await adminPage.getByLabel('Start (your local time)').fill('2099-01-01T12:00');
    await adminPage.getByLabel('Location').fill('PKAGI Campus');
    await adminPage.getByLabel('Details').fill('Campus alumni reunion');
    await adminPage.getByRole('button',{name:'Publish event'}).click();
    await expect(adminPage.getByRole('heading',{name:'Reunion '+stamp})).toBeVisible();
    await page.getByRole('link',{name:'Events & reunions'}).click();
    const event=page.locator('article').filter({hasText:'Reunion '+stamp});
    await event.getByRole('button',{name:'RSVP',exact:true}).click();
    await expect(event.getByRole('button',{name:'Cancel RSVP'})).toBeVisible();

    await adminPage.getByRole('link',{name:'Announcements',exact:true}).click();
    await adminPage.getByText('Create an announcement',{exact:true}).click();
    await adminPage.getByLabel('Title',{exact:true}).fill('Announcement '+stamp);
    await adminPage.getByLabel('Announcement',{exact:true}).fill('An update from PKAGI');
    await adminPage.getByRole('button',{name:'Publish announcement'}).click();
    await page.getByRole('link',{name:'Announcements',exact:true}).click();
    await expect(page.getByRole('heading',{name:'Announcement '+stamp})).toBeVisible();

    await page.goto('/app/people/'+bob.id);
    await page.getByText('Report this account',{exact:true}).click();
    await page.getByLabel('Reason for reporting').fill('Moderation workflow verification.');
    await page.getByRole('button',{name:'Submit report'}).click();
    await expect(page.getByText('Report sent for admin review.')).toBeVisible();
    await adminPage.getByRole('link',{name:'Administration'}).click();
    await adminPage.getByRole('button',{name:'Reports',exact:true}).click();
    await adminPage.locator('.list-row').filter({hasText:bob.id}).getByRole('button',{name:'Resolve'}).click();
    await expect(adminPage.locator('.list-row').filter({hasText:bob.id})).toContainText('Resolved');
    await adminPage.getByRole('button',{name:'Audit log'}).click();
    await expect(adminPage.getByText('report.resolved',{exact:true}).first()).toBeVisible();
    await page.getByRole('button',{name:'Block member'}).click();
    await expect(page.getByText('This profile is unavailable.')).toBeVisible();
    await page.getByRole('link',{name:'Settings',exact:true}).click();
    await page.getByLabel('Show my profile in the alumni directory').uncheck();
    await page.getByRole('button',{name:'Save privacy settings'}).click();
    await expect(page.getByText('Privacy settings saved.')).toBeVisible();
    await page.getByRole('button',{name:'Unblock'}).click();
    await expect(page.getByText('No blocked accounts.')).toBeVisible();
    await page.getByRole('button',{name:'Sign out'}).click();
    await expect(page).toHaveURL(/\/login$/);
  } finally {
    await system().from('events').delete().eq('title','Reunion '+stamp);
    await system().from('announcements').delete().eq('title','Announcement '+stamp);
    await adminContext.close();
    await bobContext.close();
  }
});

async function emailLink(email:string, subject:string) {
  const mailpit='http://127.0.0.1:54324';
  let messageId='';
  await expect.poll(async()=>{
    const response = await fetch(mailpit+'/api/v1/messages');
    const {messages=[]} = await response.json() as {messages:{ID:string; Subject:string; To:{Address:string}[]}[]};
    messageId=messages.find(message=>message.Subject.includes(subject) && message.To.some(recipient=>recipient.Address===email))?.ID ?? '';
    return Boolean(messageId);
  }).toBe(true);
  const response=await fetch(mailpit+'/api/v1/message/'+messageId);
  const message=await response.json() as {HTML:string; Text:string};
  const link=(message.HTML || message.Text).match(/https?:\/\/[^\s"'<>]+\/auth\/v1\/verify\?[^\s"'<>]+/);
  if (!link) throw new Error('The test inbox did not contain a Supabase verification URL.');
  return link[0].replaceAll('&amp;','&');
}

test('registration verifies email and recovery replaces the password',async({page})=>{
  const email='registration-'+stamp+'@example.test';
  await page.goto('/register');
  await page.getByLabel('Full name').fill('Registration Test');
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password',{exact:true}).fill(password);
  await page.getByRole('button',{name:'Create my account'}).click();
  await expect(page.getByText(/Check your inbox for a verification link/)).toBeVisible();
  expect((await client().auth.signInWithPassword({email,password})).error).toBeTruthy();
  await page.goto(await emailLink(email,'Confirm'));
  await expect(page.getByRole('heading',{name:'Your account is under review'})).toBeVisible();
  const directory=await system().auth.admin.listUsers();
  const user=directory.data.users.find(user=>user.email===email);
  if (user) users.add(user.id);
  await page.getByRole('button',{name:'Sign out'}).click();
  await page.getByRole('link',{name:'Forgot password?'}).click();
  await page.getByLabel('Email address').fill(email);
  await page.getByRole('button',{name:'Send reset link'}).click();
  await expect(page.getByText(/you will receive a reset link/)).toBeVisible();
  await page.goto(await emailLink(email,'Reset'));
  await expect(page.getByRole('button',{name:'Update password'})).toBeVisible();
  const replacement='Updated-test-pass-759!';
  await page.getByLabel('Password',{exact:true}).fill(replacement);
  await page.getByRole('button',{name:'Update password'}).click();
  await expect(page).toHaveURL(/\/login$/);
  expect((await client().auth.signInWithPassword({email,password})).error).toBeTruthy();
  await signIn(page,email,replacement);
  await expect(page.getByRole('heading',{name:'Your account is under review'})).toBeVisible();
});
