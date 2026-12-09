import { expect, test } from '@playwright/test';

test('community renders user markup as text and administrator page rejects an alumnus',async({page})=>{
  const memberId='489e9c83-1ee1-4b89-9550-8ae3c8c6420d';
  const postId='76c37015-ab54-4628-b6fb-3bafadf8db85';
  const url=process.env.VITE_SUPABASE_URL || 'http://127.0.0.1:54321';
  const origin=new URL(url).origin;
  const name='Fixture Alumnus';
  const content='<img src=x onerror=alert(42)><script>alert(43)</script>';
  const encoded=(item:object)=>Buffer.from(JSON.stringify(item)).toString('base64url');
  const now=Math.floor(Date.now()/1000);
  const token=encoded({alg:'HS256',typ:'JWT'})+'.'+encoded({sub:memberId,exp:now+3600,iat:now,role:'authenticated'})+'.fixture';
  await page.route(origin+'/**',async route=>{
    const path=new URL(route.request().url()).pathname;
    const headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-expose-headers':'Content-Range'};
    if (route.request().method()==='OPTIONS') { await route.fulfill({status:204,headers}); return; }
    if (path==='/auth/v1/token') {
      await route.fulfill({headers,json:{access_token:token,token_type:'bearer',refresh_token:'fixture',expires_in:3600,user:{id:memberId,email:'fixture@example.test',aud:'authenticated',user_metadata:{},app_metadata:{},created_at:new Date().toISOString()}}});return;
    }
    if (route.request().method()==='HEAD') { await route.fulfill({headers:{...headers,'content-range':'*/0'},status:200}); return; }
    const singular=route.request().headers().accept?.includes('vnd.pgrst.object');
    const profile={id:memberId,full_name:name,program:'Engineering',graduation_year:2020};
    const data=({
      '/rest/v1/members':{id:memberId,status:'approved',role:'alumnus'},
      '/rest/v1/profiles':singular ? profile : [profile],
      '/rest/v1/events':[],
      '/rest/v1/announcements':[],
      '/rest/v1/likes':[],
      '/rest/v1/posts':[{id:postId,author_id:memberId,created_at:new Date().toISOString(),body:content}],
    } as Record<string,unknown>)[path];
    if (data===undefined) { await route.abort(); return; }
    await route.fulfill({headers,json:data});
  });
  const dialogs:string[]=[];
  page.on('dialog',dialog=>{dialogs.push(dialog.message());void dialog.dismiss();});
  await page.goto('/login');
  await page.getByLabel('Email address').fill('fixture@example.test');
  await page.getByLabel('Password',{exact:true}).fill('fixture-password');
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Welcome, Fixture'})).toBeVisible();
  await page.goto('/app/admin');
  await expect(page).toHaveURL(/\/app$/);
  await page.getByRole('link',{name:'Community',exact:true}).click();
  await expect(page.getByText(content,{exact:true})).toBeVisible();
  await expect(page.locator('article img, article script')).toHaveCount(0);
  expect(dialogs).toEqual([]);
});
