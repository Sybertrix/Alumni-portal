import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, ExternalLink, MapPin, UserRound } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { db, linkedIn, result, str } from './client';
import { useSession } from './session';
import { AsyncButton, Empty, Field, Notice, PageHead, TaskForm, TextBox, useLoad } from './ui';

export type Profile = {
  id: string; full_name: string; program: string; graduation_year: number | null; city: string;
  employer: string; job_title: string; bio: string; linkedin: string; discoverable: boolean; avatar_type: string | null;
};
export type Connection = {id: string; sender_id: string; recipient_id: string; status:'pending'|'accepted'};
export const displayName = (profile?: Pick<Profile, 'full_name'> | null) => profile?.full_name || 'PKAGI alum';
export const otherPerson = (connection: Connection, id: string) => connection.sender_id === id ? connection.recipient_id : connection.sender_id;
export async function lookupPeople(ids: string[]) {
  if (!ids.length) return {};
  const rows = await result(db().from('profiles').select('id,full_name').in('id', [...new Set(ids)]));
  return Object.fromEntries((rows ?? []).map(row => [row.id, row]));
}

async function rasterize(file: Blob) {
  if (file.size > 2097152 || !['image/jpeg','image/png','image/webp'].includes(file.type)) throw new Error('Choose a JPEG, PNG or WebP image under 2 MB.');
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const signature = file.type === 'image/jpeg' ? bytes[0]===255 && bytes[1]===216 && bytes[2]===255
    : file.type === 'image/png' ? [137,80,78,71,13,10,26,10].every((byte,i)=>bytes[i]===byte)
    : String.fromCharCode(...bytes.slice(0,4)) === 'RIFF' && String.fromCharCode(...bytes.slice(8,12)) === 'WEBP';
  if (!signature) throw new Error('This file is not a supported image.');
  const bitmap = await createImageBitmap(file, {resizeWidth:320, resizeHeight:320, resizeQuality:'high'});
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 320;
    canvas.getContext('2d')?.drawImage(bitmap,0,0);
    return await new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('The image could not be processed.')), 'image/webp',0.88));
  } finally { bitmap.close(); }
}

export function Avatar({profile}: {profile: Pick<Profile,'id'|'full_name'|'avatar_type'>}) {
  const [url, setUrl] = useState('');
  const {id, avatar_type} = profile;
  useEffect(() => {
    let canceled = false;
    let objectUrl = '';
    if (avatar_type) {
      result(db().storage.from('avatars').download(id+'/avatar')).then(blob => { if (!blob) throw new Error("Photo unavailable"); return rasterize(blob); }).then(blob => {
        if (!canceled) { objectUrl = URL.createObjectURL(blob); setUrl(objectUrl); }
      }).catch(() => {});
    }
    return () => { canceled = true; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  },[id, avatar_type]);
  const initials = profile.full_name.trim().split(/\s+/).slice(0,2).map(word => word[0]).join('').toUpperCase();
  return <span className="avatar" aria-hidden="true">{avatar_type && url ? <img src={url} alt=""/> : initials || <UserRound size={24}/>}</span>;
}

const blankFilters = {name:'',program:'',year:'',city:'',employer:''};
const searchText = (s: string) => s.replace(/[\\%_]/g,'\\$&');
export function Directory() {
  const {member} = useSession();
  const [filter, setFilter] = useState(blankFilters);
  const [page,setPage] = useState(0);
  const load = useCallback(async () => {
    let query = db().from('profiles').select('*').eq('discoverable',true).neq('id',member!.id);
    for (const [field, text] of Object.entries({full_name:filter.name,program:filter.program,city:filter.city,employer:filter.employer})) {
      if (text) query = query.ilike(field, '%'+searchText(text)+'%');
    }
    if (filter.year) query = query.eq('graduation_year', Number(filter.year));
    return (await result(query.order('full_name').order('id').range(page*24,page*24+24))) as Profile[];
  },[filter,member,page]);
  const {value,error} = useLoad(load);
  return <><PageHead title="Alumni directory">Find classmates by name, programme, graduation year, city or employer.</PageHead>
    <TaskForm className="panel filters" button="Search alumni" action={async form => {
      setPage(0);
      setFilter({name:str(form,'name'),program:str(form,'program'),year:str(form,'year'),city:str(form,'city'),employer:str(form,'employer')});
    }}>
      <Field label="Name" name="name"/><Field label="Programme" name="program"/>
      <label>Graduation year<input type="number" name="year" min="1950" max="2100"/></label>
      <Field label="City" name="city"/><Field label="Employer" name="employer"/>
    </TaskForm>
    <Notice error>{error}</Notice>
    {value ? value.length ? <div className="member-grid">{value.slice(0,24).map(profile => <Link key={profile.id} className="panel person-card" to={'/app/people/'+profile.id}>
      <Avatar profile={profile}/><div><h3>{displayName(profile)}</h3><p>{[profile.program,profile.graduation_year].filter(Boolean).join(' · ') || 'PKAGI alumni'}</p>
      {profile.city && <p className="inline"><MapPin size={14}/>{profile.city}</p>}</div>
    </Link>)}</div> : <Empty>No alumni match your search.</Empty> : !error && <p>Loading alumni…</p>}
    <div className="row"><button className="button secondary small" disabled={!page} onClick={()=>setPage(page-1)}>Previous</button>
      <span>Page {page+1}</span><button className="button secondary small" disabled={(value?.length ?? 0)<25} onClick={()=>setPage(page+1)}>Next</button></div>
  </>;
}

export function Person() {
  const {id} = useParams();
  const [reported, setReported] = useState(false);
  const {member} = useSession();
  const load = useCallback(async () => {
    if (!id || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) return null;
    const profile = await result(db().from('profiles').select('*').eq('id',id!).maybeSingle()) as Profile | null;
    if (!profile) return null;
    const entries = await result(db().from('connections').select('*').or('sender_id.eq.'+id+',recipient_id.eq.'+id).limit(1)) as Connection[];
    return {profile, connection:entries[0]};
  },[id]);
  const {value,error,reload} = useLoad(load);
  if (id === member?.id) return <Link to="/app/profile">Edit my profile</Link>;
  if (!value) return <><Link className="inline" to="/app/directory"><ArrowLeft size={17}/> Directory</Link><Notice error>{error}</Notice>{value === null ? <Empty>This profile is unavailable.</Empty> : !error && <p>Loading profile…</p>}</>;
  const {profile, connection} = value;
  return <><Link className="inline" to="/app/directory"><ArrowLeft size={17}/> Directory</Link>
    <div className="panel profile-display"><Avatar profile={profile}/><PageHead title={displayName(profile)}>{[profile.program,profile.graduation_year,profile.city].filter(Boolean).join(' · ')}</PageHead>
      {(profile.job_title || profile.employer) && <p>{[profile.job_title,profile.employer].filter(Boolean).join(' · ')}</p>}
      {profile.bio && <p className="user-content">{profile.bio}</p>}
      {linkedIn(profile.linkedin) && <a className="inline" href={profile.linkedin} target="_blank" rel="noopener noreferrer"><ExternalLink size={17}/> View LinkedIn profile</a>}
      <div className="row">{connection?.status === 'accepted' ? <Link className="button primary" to={'/app/messages/'+connection.id}>Message</Link>
        : connection ? <Link className="button secondary" to="/app/network">View pending request</Link>
        : profile.discoverable && <AsyncButton action={()=>result(db().from('connections').insert({recipient_id:profile.id}))} after={reload}>Connect</AsyncButton>}
        <AsyncButton danger action={()=>result(db().from('blocks').insert({target_id:profile.id}))} after={reload}>Block member</AsyncButton></div>
    </div>
    <details className="panel"><summary>Report this account</summary><TaskForm button="Submit report" reset action={async form=>{
      const reason = str(form,'reason');
      if (reason.length<10) throw new Error('Please include at least 10 characters.');
      await result(db().from('reports').insert({target_id:profile.id,reason}));
    }} after={()=>setReported(true)}><TextBox label="Reason for reporting" name="reason" max={1000}/></TaskForm><Notice>{reported ? 'Report sent for admin review.' : ''}</Notice></details>
  </>;
}

export function ProfileEditor() {
  const {member} = useSession();
  const [notice,setNotice] = useState('');
  const [avatarVersion,bumpAvatar] = useState(0);
  const load = useCallback(async()=>await result(db().from('profiles').select('*').eq('id',member!.id).single()) as Profile,[member]);
  const {value,error,reload} = useLoad(load);
  return <><PageHead title="My profile">Update the details fellow alumni can see. Your sign-in email is private.</PageHead><Notice error>{error}</Notice><Notice>{notice}</Notice>
    {value && <>
      <TaskForm className="panel" button="Save profile" after={()=>{setNotice('Profile saved.');reload();}} action={async form=>{
        const linkedin = str(form,'linkedin');
        const full_name = str(form,'name');
        if (!full_name) throw new Error('Enter your full name.');
        if (linkedin && !linkedIn(linkedin)) throw new Error('Use your public LinkedIn profile URL, beginning with https://www.linkedin.com/in/.');
        const year = str(form,'year');
        await result(db().from('profiles').update({
          full_name, linkedin, program:str(form,'program'), graduation_year:year ? Number(year) : null,
          city:str(form,'city'), employer:str(form,'employer'), job_title:str(form,'job'), bio:str(form,'bio'),
        }).eq('id',value.id));
      }}>
        <div className="form-grid">
          <Field label="Full name" name="name" max={100} value={value.full_name} required/>
          <Field label="City" name="city" max={100} value={value.city}/>
          <Field label="Programme" name="program" max={100} value={value.program} required={member?.status === 'pending'}/>
          <label>Graduation year<input name="year" type="number" min="1950" max="2100" defaultValue={value.graduation_year ?? ''} required={member?.status === 'pending'}/></label>
          <Field label="Employer" name="employer" value={value.employer}/>
          <Field label="Job title" name="job" value={value.job_title}/>
        </div>
        <Field label="LinkedIn profile URL" name="linkedin" type="url" max={250} value={value.linkedin}/>
        <TextBox label="About me" name="bio" max={1000} value={value.bio} required={false}/>
      </TaskForm>
      {member?.status === 'approved' && <section className="panel"><h2>Profile photo</h2><Avatar key={avatarVersion} profile={value}/>
        <TaskForm button="Upload photo" reset after={()=>{bumpAvatar(n=>n+1);reload();setNotice('Photo saved.');}} action={async form=>{
          const file = form.get('photo');
          if (!(file instanceof File) || !file.size) throw new Error('Choose a photo first.');
          const data = await rasterize(file);
          await result(db().storage.from('avatars').upload(value.id+'/avatar',data,{upsert:true,contentType:'image/webp'}));
          await result(db().from('profiles').update({avatar_type:'webp'}).eq('id',value.id));
        }}><label>JPEG, PNG or WebP, up to 2 MB<input name="photo" type="file" accept="image/jpeg,image/png,image/webp" required/></label></TaskForm>
        {value.avatar_type && <AsyncButton danger action={async()=>{
          await result(db().storage.from('avatars').remove([value.id+'/avatar']));
          await result(db().from('profiles').update({avatar_type:null}).eq('id',value.id));
        }} after={()=>{reload();bumpAvatar(n=>n+1);setNotice('Photo removed.');}}>Remove photo</AsyncButton>}
      </section>}
    </>}
  </>;
}

export function Network() {
  const {member} = useSession();
  const id = member!.id;
  const load = useCallback(async()=>{
    const rows = await result(db().from('connections').select('*').order('created_at',{ascending:false}).limit(100)) as Connection[];
    return {rows, people:await lookupPeople(rows.map(row=>otherPerson(row,id)))};
  },[id]);
  const {value,error,reload} = useLoad(load);
  return <><PageHead title="My network">Manage your connections and respond to new requests.</PageHead><Notice error>{error}</Notice>
    {[['Incoming requests',(c:Connection)=>c.status==='pending'&&c.recipient_id===id],['Sent requests',(c:Connection)=>c.status==='pending'&&c.sender_id===id],['Connections',(c:Connection)=>c.status==='accepted']].map(([heading,include])=>{
      const list = value?.rows.filter(include as (c:Connection)=>boolean);
      return <section className="panel" key={String(heading)}><h2>{String(heading)}</h2>
        {list?.length ? list.map(c=>{
          const person = otherPerson(c,id);
          return <div className="list-row" key={c.id}><Link to={'/app/people/'+person}>{displayName(value?.people[person])}</Link><div className="row">
            {c.status==='pending' && c.recipient_id===id && <AsyncButton action={()=>result(db().rpc('accept_connection',{request:c.id}))} after={reload}>Accept</AsyncButton>}
            {c.status==='accepted' && <Link className="button primary small" to={'/app/messages/'+c.id}>Message</Link>}
            <AsyncButton danger action={()=>result(db().from('connections').delete().eq('id',c.id))} after={reload}>
              {c.status==='accepted' ? 'Disconnect' : c.sender_id===id ? 'Cancel request' : 'Decline'}</AsyncButton>
          </div></div>;
        }) : <Empty>{value ? 'No entries here yet.' : 'Loading connections…'}</Empty>}
      </section>;
    })}
  </>;
}

export function Settings() {
  const {member,session} = useSession();
  const load = useCallback(async()=>{
    const [profile, blocks] = await Promise.all([
      result(db().from('profiles').select('discoverable').eq('id',member!.id).single()),
      result(db().from('blocks').select('target_id')),
    ]);
    return {profile,blocks};
  },[member]);
  const {value,error,reload} = useLoad(load);
  const [notice,setNotice] = useState('');
  return <><PageHead title="Settings">Manage directory visibility, blocked accounts and sign-in details.</PageHead><Notice error>{error}</Notice><Notice>{notice}</Notice>
    {value && <><TaskForm className="panel" button="Save privacy settings" action={async form=>{
      await result(db().from('profiles').update({discoverable:form.has('discoverable')}).eq('id',member!.id));
      setNotice('Privacy settings saved.');
    }} after={reload}><h2>Directory visibility</h2><label className="checkbox"><input type="checkbox" name="discoverable" defaultChecked={value.profile?.discoverable}/> Show my profile in the alumni directory</label>
      <p>Existing connections still have access to your profile. Your posts and comments remain visible to the community unless you remove them.</p>
    </TaskForm><section className="panel"><h2>Blocked accounts</h2>{!value.blocks?.length && <p>No blocked accounts.</p>}{value.blocks?.map(({target_id})=><div className="list-row" key={target_id}><code>{target_id}</code><AsyncButton action={()=>result(db().from('blocks').delete().eq('target_id',target_id))} after={reload}>Unblock</AsyncButton></div>)}</section></>}
    <section className="panel"><h2>Sign-in email</h2><p>{session?.user.email}</p><TaskForm button="Send password reset link" action={async()=>{
      const email = session?.user.email;
      if (!email) throw new Error('This account has no email address.');
      const {error} = await db().auth.resetPasswordForEmail(email,{redirectTo:location.origin+'/reset-password'});
      if (error) throw error;
      setNotice('Check your inbox and open the reset link in this browser.');
    }}/></section>
  </>;
}
