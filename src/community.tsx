import { useCallback, useEffect, useState } from 'react';
import { CalendarDays, Heart, MapPin, MessageCircle } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { date, db, result, str } from './client';
import { displayName, lookupPeople, otherPerson, type Connection } from './people';
import { useSession } from './session';
import { AsyncButton, Empty, Field, Notice, PageHead, TaskForm, TextBox, useLoad } from './ui';

type Entry = {id:string; author_id:string; body:string; created_at:string};
type EventRow = {id:string; title:string; details:string; kind:'Event'|'Reunion'; location:string; starts_at:string};
type Announcement = {id:string; title:string; body:string; created_at:string};
type Notification = {id:number; kind:string; link_id:string; read_at:string|null; created_at:string};

export function useRealtime(table: 'messages'|'notifications', filter: string|undefined, reload: () => void) {
  useEffect(()=>{
    if (!filter) return;
    const client = db();
    const channel = client.channel(table+'-'+filter)
      .on('postgres_changes',{event:'INSERT',schema:'public',table,filter},reload);
    if (table==='notifications') channel.on('postgres_changes',{event:'UPDATE',schema:'public',table,filter},reload);
    channel.subscribe();
    return ()=>{void client.removeChannel(channel);};
  },[table,filter,reload]);
}

function Comments({id}: {id: string}) {
  const {member} = useSession();
  const [page,setPage] = useState(0);
  const load = useCallback(async()=>{
    const rows = await result(db().from('comments').select('*').eq('post_id',id).order('created_at',{ascending:false}).order('id').range(page*20,page*20+20)) as Entry[];
    return {rows, people:await lookupPeople(rows.map(row=>row.author_id))};
  },[id,page]);
  const {value,error,reload} = useLoad(load);
  return <div className="comments"><TaskForm reset button="Post comment" after={()=>{setPage(0);reload();}} action={async form=>{
    await result(db().from('comments').insert({post_id:id,body:str(form,'body')}));
  }}><TextBox label="Add a comment" max={1000}/></TaskForm><Notice error>{error}</Notice>
    {value?.rows.slice(0,20).map(comment=><div key={comment.id} className="comment">
      <strong>{displayName(value.people[comment.author_id])}</strong> <small>{date(comment.created_at)}</small>
      <p className="user-content">{comment.body}</p>
      {(member?.id===comment.author_id || member?.role==='admin') && <AsyncButton danger action={()=>result(db().from('comments').delete().eq('id',comment.id))} after={reload}>Delete comment</AsyncButton>}
    </div>)}
    <div className="row">{page>0 && <button className="button secondary small" onClick={()=>setPage(page-1)}>Newer comments</button>}
      {(value?.rows.length ?? 0)>20 && <button className="button secondary small" onClick={()=>setPage(page+1)}>Older comments</button>}</div>
  </div>;
}

export function Community() {
  const {member} = useSession();
  const {postId} = useParams();
  const [page,setPage] = useState(0);
  const load = useCallback(async()=>{
    const query = db().from('posts').select('*').order('created_at',{ascending:false}).order('id',{ascending:false});
    const posts = await result(postId ? query.eq('id',postId).limit(1) : query.range(page*10,page*10+10)) as Entry[];
    const [people, likes] = await Promise.all([
      lookupPeople(posts.map(post=>post.author_id)),
      Promise.all(posts.slice(0,10).map(async post=>{
        const [total, own] = await Promise.all([
          db().from('likes').select('*',{count:'exact',head:true}).eq('post_id',post.id),
          result(db().from('likes').select('post_id').eq('post_id',post.id).eq('author_id',member!.id).maybeSingle()),
        ]);
        if (total.error) throw total.error;
        return [post.id,{count:total.count ?? 0, own:Boolean(own)}] as const;
      })),
    ]);
    return {posts,people,likes:Object.fromEntries(likes)};
  },[member,page,postId]);
  const {value,error,reload} = useLoad(load);
  return <><PageHead title="Community">Share news, celebrate milestones, and keep in touch with fellow alumni.</PageHead>
    {!postId ? <TaskForm className="panel" reset button="Publish post" after={()=>{setPage(0);reload();}} action={async form=>{
      await result(db().from('posts').insert({body:str(form,'body')}));
    }}><TextBox label="Share an update"/></TaskForm> : <Link to="/app/community">Back to all posts</Link>}
    <Notice error>{error}</Notice>
    {value?.posts.slice(0,10).map(post=><article key={post.id} className="panel feed-post">
      <div className="row between"><div><b>{displayName(value.people[post.author_id])}</b><small>{date(post.created_at)}</small></div>
        {(member?.id===post.author_id || member?.role==='admin') && <AsyncButton danger action={()=>result(db().from('posts').delete().eq('id',post.id))} after={reload}>Delete post</AsyncButton>}</div>
      <p className="user-content">{post.body}</p>
      <div className="row"><AsyncButton action={()=>value.likes[post.id].own
        ? result(db().from('likes').delete().eq('post_id',post.id).eq('author_id',member!.id))
        : result(db().from('likes').insert({post_id:post.id}))} after={reload}>
        <Heart size={16} fill={value.likes[post.id].own ? 'currentColor' : 'none'}/>{value.likes[post.id].own ? 'Unlike' : 'Like'} · {value.likes[post.id].count}
      </AsyncButton></div>
      <details open={!!postId}><summary className="inline"><MessageCircle size={16}/> Comments</summary><Comments id={post.id}/></details>
    </article>)}
    {value && !value.posts.length && <Empty>{postId ? 'This post is unavailable.' : 'No posts yet. Share the first update.'}</Empty>}
    {!postId && <div className="row"><button className="button secondary small" disabled={!page} onClick={()=>setPage(page-1)}>Newer posts</button><button className="button secondary small" disabled={(value?.posts.length ?? 0)<11} onClick={()=>setPage(page+1)}>Older posts</button></div>}
  </>;
}

function Thread({connectionId}: {connectionId: string}) {
  const {member} = useSession();
  const [page,setPage] = useState(0);
  const load = useCallback(async()=>{
    const connection = await result(db().from('connections').select('id').eq('id',connectionId).eq('status','accepted').maybeSingle());
    if (!connection) return null;
    return await result(db().from('messages').select('*').eq('connection_id',connectionId).order('created_at',{ascending:false}).order('id').range(page*40,page*40+40)) as Entry[];
  },[connectionId,page]);
  const {value,error,reload} = useLoad(load);
  useRealtime('messages','connection_id=eq.'+connectionId,reload);
  return <section className="panel thread"><Notice error>{error}</Notice>
    {value === undefined && !error && <p>Loading messages…</p>}
    {value === null && <Empty>This conversation is unavailable.</Empty>}
    {value && <>
      <div className="row">{page>0 && <button className="button secondary small" onClick={()=>setPage(page-1)}>Newer messages</button>}
        {value.length>40 && <button className="button secondary small" onClick={()=>setPage(page+1)}>Older messages</button>}</div>
      {!value.length && <Empty>No messages yet. Say hello.</Empty>}
      <div className="messages" aria-live="polite">{value.slice(0,40).reverse().map(message=><div key={message.id} className={message.author_id===member?.id?'bubble mine':'bubble'}>
        <p className="user-content">{message.body}</p><small>{date(message.created_at)}</small>
      </div>)}</div>
      <TaskForm reset button="Send message" after={()=>{setPage(0);reload();}} action={async form=>{
        await result(db().from('messages').insert({connection_id:connectionId,body:str(form,'body')}));
      }}><TextBox label="Message"/></TaskForm>
    </>}
  </section>;
}

export function Messages() {
  const {threadId} = useParams();
  const {member} = useSession();
  const id = member!.id;
  const load = useCallback(async()=>{
    const rows = await result(db().from('connections').select('*').eq('status','accepted').order('created_at',{ascending:false}).limit(100)) as Connection[];
    return {rows, people:await lookupPeople(rows.map(row=>otherPerson(row,id)))};
  },[id]);
  const {value,error} = useLoad(load);
  return <><PageHead title="Messages">Private conversations with your alumni connections.</PageHead><Notice error>{error}</Notice>
    <div className="message-layout"><nav className="panel thread-list" aria-label="Conversations">
      <h2>Conversations</h2>{value?.rows.map(row=><Link key={row.id} className={threadId===row.id?'selected':''} to={'/app/messages/'+row.id}>{displayName(value.people[otherPerson(row,id)])}</Link>)}
      {value && !value.rows.length && <p>Add a connection to start a conversation.</p>}
    </nav>{threadId ? <Thread key={threadId} connectionId={threadId}/> : <Empty>Select a conversation.</Empty>}</div>
  </>;
}

function EventForm({event, after}: {event?:EventRow; after:()=>void}) {
  const localStart = event ? new Date(Date.parse(event.starts_at)-new Date(event.starts_at).getTimezoneOffset()*60000).toISOString().slice(0,16) : '';
  return <TaskForm button={event?'Save event':'Publish event'} reset={!event} after={after} action={async form=>{
    const start = new Date(str(form,'start'));
    if (Number.isNaN(start.getTime())) throw new Error('Enter a valid date and time.');
    const payload = {title:str(form,'title'),details:str(form,'details'),location:str(form,'location'),kind:str(form,'kind'),starts_at:start.toISOString()};
    const table = db().from('events');
    await result(event ? table.update(payload).eq('id',event.id) : table.insert(payload));
  }}>
    <Field name="title" label="Event title" max={140} value={event?.title} required/>
    <div className="form-grid"><label>Category<select name="kind" defaultValue={event?.kind}><option>Event</option><option>Reunion</option></select></label>
      <Field type="datetime-local" name="start" label="Start (your local time)" value={localStart} required/></div>
    <Field name="location" label="Location" max={180} value={event?.location} required/>
    <TextBox name="details" label="Details" value={event?.details}/>
  </TaskForm>;
}

export function Events() {
  const {member} = useSession();
  const [archive,setArchive] = useState(false);
  const [page,setPage] = useState(0);
  const load = useCallback(async()=>{
    const now = new Date().toISOString();
    const ordered = db().from('events').select('*').order('starts_at',{ascending:!archive}).order('id').range(page*12,page*12+12);
    const events = await result(archive ? ordered.lt('starts_at',now) : ordered.gte('starts_at',now)) as EventRow[];
    const rsvps = events.length ? await result(db().from('rsvps').select('event_id').eq('member_id',member!.id).in('event_id',events.map(event=>event.id))) : [];
    const counts = member?.role==='admin' ? Object.fromEntries(await Promise.all(events.map(async event=>{
      const count = await db().from('rsvps').select('*',{count:'exact',head:true}).eq('event_id',event.id);
      if (count.error) throw count.error;
      return [event.id,count.count ?? 0];
    }))) : {};
    return {events, rsvps:new Set((rsvps ?? []).map(row=>row.event_id)),counts};
  },[archive,member,page]);
  const {value,error,reload} = useLoad(load);
  return <><PageHead title="Events & reunions">Meet fellow alumni and return to campus for upcoming gatherings.</PageHead>
    {member?.role==='admin' && <details className="panel"><summary>Create an event</summary><EventForm after={()=>{setArchive(false);setPage(0);reload();}}/></details>}
    <div className="row"><button className="button secondary small" aria-pressed={!archive} onClick={()=>{setPage(0);setArchive(false);}}>Upcoming</button><button className="button secondary small" aria-pressed={archive} onClick={()=>{setPage(0);setArchive(true);}}>Past events</button></div>
    <Notice error>{error}</Notice>
    {value?.events.slice(0,12).map(event=><article key={event.id} className="panel event">
      <span className="feature-icon"><CalendarDays size={24}/></span><div><span className="tag">{event.kind}</span><h2>{event.title}</h2><p>{date(event.starts_at)}</p><p className="inline"><MapPin size={16}/>{event.location}</p><p className="user-content">{event.details}</p>
        {!archive && <AsyncButton action={()=>value.rsvps.has(event.id) ? result(db().from('rsvps').delete().eq('event_id',event.id).eq('member_id',member!.id))
          : result(db().from('rsvps').insert({event_id:event.id}))} after={reload}>{value.rsvps.has(event.id)?'Cancel RSVP':'RSVP'}</AsyncButton>}
        {member?.role==='admin' && <><p>{value.counts[event.id]} RSVPs</p><details><summary>Edit event</summary><EventForm key={JSON.stringify(event)} event={event} after={reload}/></details>
          <AsyncButton danger action={async()=>{if (confirm('Delete this event and its RSVPs?')) await result(db().from('events').delete().eq('id',event.id));}} after={reload}>Delete event</AsyncButton></>}
      </div>
    </article>)}
    {value && !value.events.length && <Empty>{archive?'No past events.':'No upcoming events yet.'}</Empty>}
    <div className="row"><button className="button secondary small" disabled={!page} onClick={()=>setPage(page-1)}>Previous</button><button className="button secondary small" disabled={(value?.events.length ?? 0)<13} onClick={()=>setPage(page+1)}>Next</button></div>
  </>;
}

function AnnouncementForm({item,after}: {item?:Announcement; after:()=>void}) {
  return <TaskForm button={item?'Save announcement':'Publish announcement'} after={after} reset={!item} action={async form=>{
    const payload={title:str(form,'title'),body:str(form,'body')};
    const table=db().from('announcements');
    await result(item?table.update(payload).eq('id',item.id):table.insert(payload));
  }}><Field label="Title" name="title" max={140} value={item?.title} required/><TextBox label="Announcement" value={item?.body}/></TaskForm>;
}

export function Announcements() {
  const {member} = useSession();
  const [page,setPage] = useState(0);
  const load = useCallback(async()=>await result(db().from('announcements').select('*').order('created_at',{ascending:false}).order('id').range(page*15,page*15+15)) as Announcement[],[page]);
  const {value,error,reload} = useLoad(load);
  return <><PageHead title="Announcements">Official updates from the alumni team.</PageHead><Notice error>{error}</Notice>
    {member?.role==='admin' && <details className="panel"><summary>Create an announcement</summary><AnnouncementForm after={()=>{setPage(0);reload();}}/></details>}
    {value?.slice(0,15).map(item=><article className="panel" key={item.id}><h2>{item.title}</h2><small>{date(item.created_at)}</small><p className="user-content">{item.body}</p>
      {member?.role==='admin' && <><details><summary>Edit announcement</summary><AnnouncementForm key={JSON.stringify(item)} item={item} after={reload}/></details>
        <AsyncButton danger action={async()=>{if (confirm('Delete this announcement?')) await result(db().from('announcements').delete().eq('id',item.id));}} after={reload}>Delete announcement</AsyncButton></>}
    </article>)}
    {value && !value.length && <Empty>No announcements yet.</Empty>}
    <div className="row"><button className="button secondary small" disabled={!page} onClick={()=>setPage(page-1)}>Newer</button><button className="button secondary small" disabled={(value?.length ?? 0)<16} onClick={()=>setPage(page+1)}>Older</button></div>
  </>;
}

const notificationText: Record<string,[string,string]> = {
  announcement:['New announcement','/app/announcements'],
  connection_request:['New connection request','/app/network'],
  connection_accepted:['Connection request accepted','/app/network'],
  message:['New private message','/app/messages/'],
  comment:['New comment on your post','/app/community/'],
};
export function Notifications() {
  const {member} = useSession();
  const [page,setPage] = useState(0);
  const load = useCallback(async()=>await result(db().from('notifications').select('*').order('created_at',{ascending:false}).order('id',{ascending:false}).range(page*25,page*25+25)) as Notification[],[page]);
  const {value,error,reload}=useLoad(load);
  useRealtime('notifications','owner_id=eq.'+member?.id,reload);
  return <><PageHead title="Notifications">See new activity on your account.</PageHead><Notice error>{error}</Notice>
    <section className="panel">
      {!!value?.some(item=>!item.read_at) && <AsyncButton action={()=>result(db().from('notifications').update({read_at:new Date().toISOString()}).is('read_at',null).eq('owner_id',member!.id))} after={reload}>Mark all as read</AsyncButton>}
      {value?.slice(0,25).map(item=>{
        const [title,path] = notificationText[item.kind] || ['Account activity','/app'];
        return <div className="list-row" key={item.id}><div><Link to={path.endsWith('/') ? path+item.link_id : path}>{!item.read_at && <span className="unread"/>}{title}</Link><small>{date(item.created_at)}</small></div>
          {!item.read_at && <AsyncButton action={()=>result(db().from('notifications').update({read_at:new Date().toISOString()}).eq('id',item.id))} after={reload}>Mark as read</AsyncButton>}</div>;
      })}
      {value && !value.length && <Empty>No notifications yet.</Empty>}
    </section><div className="row"><button className="button secondary small" disabled={!page} onClick={()=>setPage(page-1)}>Newer</button><button className="button secondary small" disabled={(value?.length ?? 0)<26} onClick={()=>setPage(page+1)}>Older</button></div>
  </>;
}
