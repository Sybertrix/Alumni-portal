import { useCallback, useEffect, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { ArrowRight, Bell, CalendarDays, CircleUserRound, LayoutDashboard, LogOut, Menu, MessageCircle, MessagesSquare, Megaphone, Network as NetworkIcon, Settings as SettingsIcon, ShieldCheck, UsersRound, X } from 'lucide-react';
import { BrowserRouter, Link, Navigate, NavLink, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { Admin } from './admin';
import { date, db, result, supabase } from './client';
import { Announcements, Community, Events, Messages, Notifications, useRealtime } from './community';
import { Directory, Network, Person, ProfileEditor, Settings } from './people';
import { AuthPage, Landing } from './public';
import { SessionContext, useSession, type Member } from './session';
import { AsyncButton, Brand, Empty, Notice, PageHead, ThemeButton, useLoad } from './ui';

function SessionProvider({children}: {children: ReactNode}) {
  const [session,setSession] = useState<Session|null>(null);
  const [member,setMember] = useState<Member|null>(null);
  const [initial,setInitial] = useState(true);
  const [recovery,setRecovery] = useState(false);
  const [checking,setChecking] = useState(false);
  const [error,setError] = useState('');
  const [version,setVersion] = useState(0);
  const userId = session?.user.id;
  const refresh = useCallback(()=>setVersion(n=>n+1),[]);
  useEffect(()=>{
    if (!supabase) {setInitial(false);return;}
    const {data:{subscription}}=supabase.auth.onAuthStateChange((event,newSession)=>{
      setSession(newSession);
      if (event==='PASSWORD_RECOVERY') {
        sessionStorage.setItem('pkagi-recovery',newSession?.user.id ?? '');
        setRecovery(true);
      } else if (!newSession) {
        sessionStorage.removeItem('pkagi-recovery');
        setRecovery(false);
      } else {
        setRecovery(sessionStorage.getItem('pkagi-recovery')===newSession.user.id);
      }
      setInitial(false);
    });
    return ()=>subscription.unsubscribe();
  },[]);
  useEffect(()=>{
    if (!userId) {setMember(null);setChecking(false);setError('');return;}
    let active=true;
    setChecking(true);setError('');
    result(db().from('members').select('id,status,role').eq('id',userId).single()).then(
      row=>{if (active) setMember(row as Member);},
      failure=>{if (active) {setError(failure.message);setMember(null);}},
    ).finally(()=>{if (active) setChecking(false);});
    return ()=>{active=false;};
  },[userId,version]);
  useEffect(()=>{
    if (!userId) return;
    const timer = window.setInterval(()=>{ if (document.visibilityState==='visible') refresh(); },60000);
    return ()=>window.clearInterval(timer);
  },[userId,refresh]);
  const currentMember=member?.id===userId?member:null;
  return <SessionContext.Provider value={{session,member:currentMember,loading:initial||Boolean(userId&&!currentMember&&!error)||checking,recovery,error,refresh}}>{children}</SessionContext.Provider>;
}

function Dashboard() {
  const {member}=useSession();
  const load=useCallback(async()=>{
    const [profile,events,news]=await Promise.all([
      result(db().from('profiles').select('full_name,program,graduation_year').eq('id',member!.id).single()),
      result(db().from('events').select('id,title,starts_at,location').gte('starts_at',new Date().toISOString()).order('starts_at').limit(3)),
      result(db().from('announcements').select('id,title,body').order('created_at',{ascending:false}).limit(3)),
    ]);
    return {profile,events,news};
  },[member]);
  const {value,error}=useLoad(load);
  const name=value?.profile?.full_name.trim().split(/\s+/)[0];
  return <><div className="dashboard-hero"><span className="eyebrow">YOUR ALUMNI NETWORK</span><h1>{name ? 'Welcome, '+name : 'Welcome to PKAGI'}</h1><p>Reconnect. Grow. Give Back.</p><Link className="button light" to="/app/directory">Find fellow alumni <ArrowRight size={18}/></Link></div>
    <Notice error>{error}</Notice>
    {value && (!value.profile?.program || !value.profile?.graduation_year) && <div className="panel row between"><p>Complete your profile so classmates can find you.</p><Link to="/app/profile" className="button secondary small">Edit profile</Link></div>}
    <div className="dashboard-grid"><section className="panel"><h2 className="inline"><CalendarDays size={20}/> Upcoming events</h2>
      {value?.events?.length ? value.events.map(event=><div className="list-row" key={event.id}><div><strong>{event.title}</strong><small>{date(event.starts_at)} · {event.location}</small></div></div>) : <Empty>{value?'No upcoming events yet.':'Loading events…'}</Empty>}
      <Link className="inline" to="/app/events">All events <ArrowRight size={16}/></Link>
    </section><section className="panel"><h2 className="inline"><Megaphone size={20}/> Announcements</h2>
      {value?.news?.length ? value.news.map(item=><div className="list-row" key={item.id}><div><strong>{item.title}</strong><p>{item.body.slice(0,140)}{item.body.length>140?'…':''}</p></div></div>) : <Empty>{value?'No announcements yet.':'Loading announcements…'}</Empty>}
      <Link className="inline" to="/app/announcements">All announcements <ArrowRight size={16}/></Link>
    </section></div>
  </>;
}

const navigation = [
  ['Dashboard','',LayoutDashboard],['Alumni directory','directory',UsersRound],['My network','network',NetworkIcon],['Messages','messages',MessageCircle],
  ['Community','community',MessagesSquare],['Events & reunions','events',CalendarDays],['Announcements','announcements',Megaphone],
  ['Notifications','notifications',Bell],['My profile','profile',CircleUserRound],['Settings','settings',SettingsIcon],
] as const;

function Shell() {
  const {session,member,error,loading,recovery,refresh}=useSession();
  const location=useLocation();
  const [menu,setMenu]=useState(false);
  const approved=member?.status==='approved';
  const load=useCallback(async()=>{
    if (!approved) return 0;
    const {count,error}=await db().from('notifications').select('id',{head:true,count:'exact'}).is('read_at',null);
    if (error) throw error;
    return count ?? 0;
  },[approved]);
  const unread=useLoad(load);
  useRealtime('notifications',approved?'owner_id=eq.'+member.id:undefined,unread.reload);
  useEffect(()=>{setMenu(false);unread.reload();},[location.pathname,unread.reload]);
  if (recovery) return <Navigate to="/reset-password" replace/>;
  if (!session && !loading) return <Navigate to="/login" replace/>;
  if (!member) return <main className="wrap waiting"><Brand/><Notice error>{error}</Notice>{loading ? <p>Checking your account…</p> : <AsyncButton action={async()=>refresh()}>Retry</AsyncButton>}</main>;
  const logout=<AsyncButton action={async()=>{const {error}=await db().auth.signOut();if (error) throw error;}}><LogOut size={16}/> Sign out</AsyncButton>;
  if (!approved) return <><header className="site-header"><div className="wrap header-inner"><Brand/><div className="row"><ThemeButton/>{logout}</div></div></header>
    <main className="wrap waiting">{location.pathname==='/app/profile' && member.status==='pending' ? <><Link to="/app">Back to account status</Link><ProfileEditor/></> : <>
      <PageHead title={{pending:'Your account is under review',rejected:'Your registration was declined',suspended:'Your account is suspended'}[member.status as 'pending'|'rejected'|'suspended']}>
        {member.status==='pending' ? 'Add your programme and graduation year so the alumni team can verify your registration.' : 'Contact the alumni team through the PKAGI website for help with your account.'}
      </PageHead><div className="row">{member.status==='pending' ? <Link className="button primary" to="/app/profile">Complete my profile</Link> : <a className="button primary" href="https://pkagi.in/">Visit PKAGI</a>}
        <AsyncButton action={async()=>refresh()}>Refresh status</AsyncButton></div>
    </>}</main></>;
  return <div className="app-shell"><header className="app-header"><Brand/><div className="row">
    <Link className="icon-button" aria-label="Notifications" to="/app/notifications"><Bell size={20}/>{!!unread.value&&<span className="unread dot"/>}</Link><ThemeButton/>
    <button className="icon-button menu-toggle" aria-expanded={menu} aria-controls="app-navigation" aria-label={menu?'Close menu':'Open menu'} onClick={()=>setMenu(!menu)}>{menu?<X/>:<Menu/>}</button>
  </div></header><aside className={menu?'app-sidebar visible':'app-sidebar'}><nav id="app-navigation" aria-label="Alumni navigation">
    {navigation.map(([label,route,Icon])=><NavLink key={route} end={!route} to={'/app'+(route?'/'+route:'')}><Icon size={19}/>{label}</NavLink>)}
    {member.role==='admin' && <NavLink to="/app/admin"><ShieldCheck size={19}/>Administration</NavLink>}
  </nav>{logout}</aside><main className="app-content"><Outlet/></main></div>;
}

function AdminGate() {
  return useSession().member?.role==='admin' ? <Admin/> : <Navigate to="/app" replace/>;
}

export function App() {
  return <BrowserRouter><SessionProvider><Routes>
    <Route path="/" element={<Landing/>}/>
    <Route path="/login" element={<AuthPage key="login" mode="login"/>}/>
    <Route path="/register" element={<AuthPage key="register" mode="register"/>}/>
    <Route path="/forgot-password" element={<AuthPage key="forgot" mode="forgot"/>}/>
    <Route path="/reset-password" element={<AuthPage key="reset" mode="reset"/>}/>
    <Route path="/app" element={<Shell/>}>
      <Route index element={<Dashboard/>}/><Route path="directory" element={<Directory/>}/><Route path="people/:id" element={<Person/>}/>
      <Route path="network" element={<Network/>}/><Route path="messages" element={<Messages/>}/><Route path="messages/:threadId" element={<Messages/>}/>
      <Route path="community" element={<Community/>}/><Route path="community/:postId" element={<Community/>}/>
      <Route path="events" element={<Events/>}/><Route path="announcements" element={<Announcements/>}/>
      <Route path="notifications" element={<Notifications/>}/><Route path="profile" element={<ProfileEditor/>}/>
      <Route path="settings" element={<Settings/>}/><Route path="admin" element={<AdminGate/>}/>
      <Route path="*" element={<><PageHead title="Page not found"/><Link to="/app">Return to dashboard</Link></>}/>
    </Route>
    <Route path="*" element={<main className="wrap waiting"><PageHead title="Page not found"/><Link to="/">Return to the homepage</Link></main>}/>
  </Routes></SessionProvider></BrowserRouter>;
}
