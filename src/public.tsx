import { useState } from 'react';
import { ArrowDown, ArrowRight, ArrowUpRight, CalendarDays, ChevronRight, GraduationCap, MapPin, MessagesSquare, ShieldCheck, UsersRound } from 'lucide-react';
import { Link, Navigate } from 'react-router-dom';
import { db, str, supabase } from './client';
import { useSession } from './session';
import { Brand, Field, Foot, Notice, TaskForm, ThemeButton } from './ui';

function Header() {
  const {session} = useSession();
  return <header className="site-header"><div className="wrap header-inner"><Brand/>
    <nav className="public-nav" aria-label="Main navigation">
      <a href="/#community">Community</a><a href="/#about">About</a>
      <a href="https://pkagi.in/" target="_blank" rel="noreferrer">Institute <ArrowUpRight size={13}/></a>
    </nav>
    <div className="header-actions"><ThemeButton/>{session ? <Link to="/app" className="button primary">Dashboard <ArrowRight size={16}/></Link> : <>
      <Link to="/login" className="sign-in">Sign in</Link><Link to="/register" className="button primary">Join Network <ArrowRight size={16}/></Link>
    </>}</div>
  </div></header>;
}

export function Landing() {
  const {session} = useSession();
  const join = session ? '/app' : '/register';
  return <><Header/><main>
    <section className="hero">
      <div className="wrap hero-grid">
        <div className="hero-copy">
          <div className="eyebrow hero-badge"><GraduationCap size={18}/> THE OFFICIAL PKAGI ALUMNI NETWORK</div>
          <h1>Reconnect.<br/>Grow. <em>Give Back.</em></h1>
          <p>Stay connected to the people and place that shaped your journey. Find classmates, build lasting connections, and give back to the PKAGI community.</p>
          <div className="hero-actions"><Link className="button primary" to={join}>{session ? 'Go to dashboard' : 'Join the Network'} <ArrowRight size={19}/></Link>
            <a className="button secondary" href="#community">Explore the community <ArrowDown size={17}/></a></div>
          <div className="verified"><ShieldCheck size={17}/> A private community for verified PKAGI alumni</div>
        </div>
        <figure className="hero-photo">
          <img src="/campus.webp" width="1440" height="540" fetchPriority="high" alt="The entrance and grounds of the PKAGI campus"/>
          <figcaption><span className="photo-pin"><MapPin size={21}/></span><span><strong>PKAGI Campus</strong><small>Bargarh, Odisha</small></span><a href="https://pkagi.in/" target="_blank" rel="noreferrer" aria-label="Visit the PKAGI institute website"><ArrowUpRight size={19}/></a></figcaption>
        </figure>
      </div>
    </section>
    <section className="community wrap" id="community">
      <div className="section-title"><span className="eyebrow"><i/> YOUR ALUMNI COMMUNITY</span><h2>Stay close, wherever life takes you.</h2><p>Keep in touch with classmates, meet alumni from other batches, and make plans to get together.</p></div>
      <div className="feature-grid">
        {[
          {Icon: UsersRound, title: 'Find your people', description: 'Reconnect with classmates and meet fellow graduates across batches, programmes, and cities.', link:'Explore the directory', path:'directory'},
          {Icon: MessagesSquare, title: 'Share your story', description: 'Celebrate milestones, swap advice, and keep the conversation going with fellow alumni.', link:'Visit the community', path:'community'},
          {Icon: CalendarDays, title: 'Get together', description: 'Discover alumni events and reunions, and make plans to catch up in person.', link:'Browse events', path:'events'},
        ].map(({Icon,title,description,link,path}) => <article className="feature-card" key={title}><span className="feature-icon"><Icon size={24}/></span><h3>{title}</h3><p>{description}</p>
          <Link to={session ? '/app/'+path : '/login?next='+path}>{link} <ChevronRight size={16}/></Link></article>)}
      </div>
    </section>
    <section className="about" id="about"><div className="wrap about-inner"><div><span className="eyebrow">ABOUT THE NETWORK</span><h2>Part of PKAGI, wherever you go.</h2><p>Membership is open to graduates of Padmashree Krutartha Acharya Group of Institutions. Create your account and add your programme and graduation year so the alumni team can review your registration.</p></div><Link className="button primary" to={join}>{session ? 'Open dashboard' : 'Create an account'}<ArrowRight size={18}/></Link></div></section>
  </main><Foot/></>;
}

const titles = {login:'Welcome back', register:'Join the alumni network', forgot:'Reset your password', reset:'Choose a new password'};
const authOrigin = () => window.location.origin;
export function AuthPage({mode}: {mode: keyof typeof titles}) {
  const {session, recovery, loading} = useSession();
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const next = new URLSearchParams(location.search).get('next');
  const destination = next && ['directory','community','events'].includes(next) ? '/app/'+next : '/app';
  if (session && mode !== 'reset') return <Navigate to={recovery ? '/reset-password' : destination} replace/>;
  const description = {
    login:'Sign in to reconnect with your alumni community.',
    register:'Verify your email and complete your profile to request access.',
    forgot:'Enter the email address you used to register.',
    reset:'Use a unique password with at least 12 characters.',
  }[mode];
  const callbackError = new URLSearchParams(location.search).get('error') || new URLSearchParams(location.hash.slice(1)).get('error');
  return <><Header/><main className="auth-shell"><section className="auth-card panel">
    <span className="feature-icon"><GraduationCap size={26}/></span><h1>{titles[mode]}</h1><p>{description}</p>
    {!supabase && <Notice error>The alumni service is awaiting configuration.</Notice>}
    {callbackError && <Notice error>The sign-in link could not be used. Request a new link or sign in again.</Notice>}
    <Notice>{notice}</Notice><Notice error>{error}</Notice>
    {mode === 'reset' && (!session || !recovery) ? (loading ? <p>Checking recovery session…</p> : <Link to="/forgot-password">Request a new reset link</Link>) : <>
      <TaskForm button={{login:'Sign in',register:'Create my account',forgot:'Send reset link',reset:'Update password'}[mode]} action={async form => {
        const auth = db().auth;
        const email = str(form,'email');
        const password = String(form.get(mode === 'login' ? 'password' : 'newPassword') ?? '');
        if (mode === 'register' && !str(form,'fullName')) throw new Error('Enter your full name.');
        const response = mode === 'login' ? await auth.signInWithPassword({email,password})
          : mode === 'register' ? await auth.signUp({email,password,options:{data:{full_name:str(form,'fullName')},emailRedirectTo:authOrigin()+'/login'}})
          : mode === 'forgot' ? await auth.resetPasswordForEmail(email,{redirectTo:authOrigin()+'/reset-password'})
          : await auth.updateUser({password});
        if (response.error) throw response.error;
        if (mode === 'register') setNotice('Check your inbox for a verification link. Open it in this browser.');
        if (mode === 'forgot') setNotice('If this address is registered, you will receive a reset link. Open it in this browser.');
        if (mode === 'reset') {
          const logout = await auth.signOut();
          if (logout.error) throw logout.error;
          location.assign('/login');
        }
      }}>
        {mode === 'register' && <Field label="Full name" name="fullName" max={100} required autoComplete="name"/>}
        {mode !== 'reset' && <Field label="Email address" name="email" type="email" max={254} required autoComplete="email"/>}
        {mode !== 'forgot' && <Field label="Password" name={mode === 'login' ? 'password' : 'newPassword'} type="password" max={128} required autoComplete={mode === 'login' ? 'current-password' : 'new-password'}/>}
        {mode === 'login' && <Link className="forgot" to="/forgot-password">Forgot password?</Link>}
      </TaskForm>
      {(mode === 'login' || mode === 'register') && <><div className="divider">or</div><button type="button" className="button secondary google" disabled={busy} onClick={async () => {
        setBusy(true); setError('');
        try {
          const {error} = await db().auth.signInWithOAuth({provider:'google',options:{redirectTo:authOrigin()+'/login'}});
          if (error) throw error;
        } catch (failure) { setError(failure instanceof Error ? failure.message : 'Google sign-in failed.'); setBusy(false); }
      }}><b aria-hidden="true">G</b> Continue with Google</button></>}
    </>}
    <p className="auth-switch">{mode === 'login' ? <>New to the network? <Link to="/register">Create an account</Link></> : <Link to="/login">Back to sign in</Link>}</p>
  </section></main><Foot/></>;
}
