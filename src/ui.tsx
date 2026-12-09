import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { ArrowUpRight, GraduationCap, Moon, Sun } from 'lucide-react';
import { Link } from 'react-router-dom';

export function ThemeButton() {
  const [dark, setDark] = useState(() => localStorage.getItem('pkagi-theme') === 'dark' ||
    (!localStorage.getItem('pkagi-theme') && matchMedia('(prefers-color-scheme: dark)').matches));
  useEffect(() => { document.documentElement.dataset.theme = dark ? 'dark' : 'light'; }, [dark]);
  return <button className="icon-button" onClick={() => {
    localStorage.setItem('pkagi-theme', dark ? 'light' : 'dark');
    setDark(!dark);
  }} aria-label={dark ? 'Use light mode' : 'Use dark mode'}>{dark ? <Sun size={19}/> : <Moon size={19}/>}</button>;
}

export function Brand() {
  return <Link className="brand" to="/" aria-label="PKAGI Alumni Network home">
    <span className="brand-seal"><img src="/logo.png" alt=""/></span>
    <span><strong>PKAGI</strong><small>ALUMNI NETWORK</small></span>
  </Link>;
}

export function Foot() {
  return <footer className="site-footer"><div className="wrap footer-inner"><Brand/>
    <p>© {new Date().getFullYear()} PKAGI Alumni Network</p>
    <a href="https://pkagi.in/" target="_blank" rel="noreferrer">Official PKAGI website <ArrowUpRight size={15}/></a>
  </div></footer>;
}

export function PageHead({title, children}: {title: string; children?: ReactNode}) {
  return <div className="page-head"><h1>{title}</h1>{children && <p>{children}</p>}</div>;
}

export function Empty({children}: {children: ReactNode}) {
  return <div className="empty"><GraduationCap size={28}/><p>{children}</p></div>;
}

export function Notice({children, error = false}: {children: ReactNode; error?: boolean}) {
  return children ? <p role={error ? 'alert' : 'status'} className={error ? 'notice error' : 'notice'}>{children}</p> : null;
}

export function Field({label, name, value, type = 'text', max = 120, required, autoComplete}: {
  label: string; name: string; value?: string | number | null; type?: string; max?: number; required?: boolean; autoComplete?: string;
}) {
  return <label>{label}<input name={name} defaultValue={value ?? ''} type={type} maxLength={max} required={required} minLength={type === 'password' && name === 'newPassword' ? 12 : undefined} autoComplete={autoComplete}/></label>;
}

export function TextBox({label, name = 'body', value, max = 3000, required = true}: {
  label: string; name?: string; value?: string; max?: number; required?: boolean;
}) {
  return <label>{label}<textarea name={name} defaultValue={value} maxLength={max} rows={3} required={required}/></label>;
}

export function TaskForm({children, action, button, after, reset = false, className = ''}: {
  children?: ReactNode; action: (data: FormData) => Promise<void>; button: string; after?: () => void; reset?: boolean; className?: string;
}) {
  const [state, setState] = useState({busy: false, error: ''});
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setState({busy: true, error: ''});
    try {
      await action(data);
      if (reset) form.reset();
      after?.();
      setState({busy: false, error: ''});
    } catch (error) { setState({busy: false, error: error instanceof Error ? error.message : 'The request failed.'}); }
  }
  return <form onSubmit={submit} className={className}>
    <fieldset disabled={state.busy}>{children}<button className="button primary" type="submit">{state.busy ? 'Please wait…' : button}</button></fieldset>
    <Notice error>{state.error}</Notice>
  </form>;
}

export function useLoad<T>(load: () => Promise<T>) {
  const [value, setValue] = useState<T>();
  const [error, setError] = useState('');
  const [revision, update] = useState(0);
  const reload = useCallback(() => update(n => n + 1), []);
  useEffect(() => {
    let current = true;
    setError('');
    load().then(data => { if (current) setValue(data); }, failure => { if (current) setError(failure.message); });
    return () => { current = false; };
  }, [load, revision]);
  return {value, error, reload};
}

export function AsyncButton({children, action, after, danger}: {children: ReactNode; action: () => Promise<unknown>; after?: () => void; danger?: boolean}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return <span className="action"><button disabled={busy} className={'button secondary small'+(danger ? ' danger' : '')} onClick={async () => {
    setBusy(true); setError('');
    try { await action(); after?.(); } catch (failure) { setError(failure instanceof Error ? failure.message : 'The request failed.'); }
    finally { setBusy(false); }
  }}>{children}</button><Notice error>{error}</Notice></span>;
}
