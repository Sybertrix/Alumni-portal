import { useCallback, useState } from 'react';
import { date, db, result } from './client';
import { displayName, lookupPeople } from './people';
import type { Member } from './session';
import { AsyncButton, Empty, Notice, PageHead, useLoad } from './ui';

type Report = {id:string; reporter_id:string; target_id:string; reason:string; resolved:boolean; created_at:string};
type Audit = {id:number; actor_id:string|null; action:string; subject:string|null; created_at:string};
export function Admin() {
  const [tab,setTab] = useState('Members');
  const [status,setStatus] = useState('');
  const [page,setPage] = useState(0);
  const loadStats = useCallback(async()=>await result(db().rpc('admin_counts')) as Record<string,number>,[]);
  const stats = useLoad(loadStats);
  const load = useCallback(async()=>{
    const start = page*25;
    if (tab==='Reports') {
      const reports = await result(db().from('reports').select('*').order('resolved').order('created_at',{ascending:false}).order('id').range(start,start+25)) as Report[];
      return {reports, people:await lookupPeople(reports.flatMap(row=>[row.reporter_id,row.target_id]))};
    }
    if (tab==='Audit log') {
      return {audit:await result(db().from('audit_log').select('*').order('id',{ascending:false}).range(start,start+25)) as Audit[]};
    }
    let query = db().from('members').select('*, profiles(full_name,program,graduation_year)').order('created_at',{ascending:false}).order('id').range(start,start+25);
    if (status) query = query.eq('status',status);
    return {members:await result(query) as (Member & {profiles:{full_name:string;program:string;graduation_year:number|null}|null})[]};
  },[page,status,tab]);
  const {value,error,reload} = useLoad(load);
  const refresh = ()=>{reload();stats.reload();};
  const length = value?.members?.length ?? value?.reports?.length ?? value?.audit?.length ?? 0;
  return <><PageHead title="Administration">Review registrations, manage reports, and monitor network activity.</PageHead>
    <Notice error>{stats.error || error}</Notice><div className="metric-grid">{Object.entries(stats.value ?? {}).map(([label,count])=><div className="panel metric" key={label}><strong>{count}</strong><span>{label}</span></div>)}</div>
    <div className="row">{['Members','Reports','Audit log'].map(name=><button key={name} className="button secondary small" aria-pressed={tab===name} onClick={()=>{setTab(name);setPage(0);}}>{name}</button>)}</div>
    {tab==='Members' && <section className="panel"><h2>Member management</h2>
      <label>Status filter<select value={status} onChange={e=>{setPage(0);setStatus(e.target.value);}}><option value="">All statuses</option>{['pending','approved','rejected','suspended'].map(s=><option key={s}>{s}</option>)}</select></label>
      {value?.members?.slice(0,25).map(member=><div key={member.id} className="list-row">
        <div><strong>{displayName(member.profiles)}</strong><small>{[member.profiles?.program,member.profiles?.graduation_year,member.role,member.status].filter(Boolean).join(' · ')}</small><small className="identifier">{member.id}</small></div>
        {member.role==='alumnus' && <div className="row">
          {(['approved','rejected','suspended'] as const).filter(s=>s!==member.status).map(decision=><AsyncButton key={decision} danger={decision!=='approved'} action={()=>result(db().rpc('review_member',{person:member.id,decision}))} after={refresh}>
            {{approved:'Approve',rejected:'Reject',suspended:'Suspend'}[decision]}
          </AsyncButton>)}</div>}
      </div>)}
      {value?.members?.length===0 && <Empty>No matching members.</Empty>}
    </section>}
    {tab==='Reports' && <section className="panel"><h2>Member reports</h2>{value?.reports?.slice(0,25).map(report=><div className="list-row" key={report.id}>
      <div><strong>{displayName(value.people[report.target_id])}</strong><small>Reported by {displayName(value.people[report.reporter_id])} · {date(report.created_at)}</small><p className="user-content">{report.reason}</p>
        <small className="identifier">Account ID {report.target_id}</small></div>
      {report.resolved ? <span className="tag">Resolved</span> : <AsyncButton action={()=>result(db().rpc('resolve_report',{report:report.id}))} after={refresh}>Resolve</AsyncButton>}
    </div>)}{value?.reports?.length===0 && <Empty>No reports yet.</Empty>}</section>}
    {tab==='Audit log' && <section className="panel"><h2>Security audit log</h2>{value?.audit?.slice(0,25).map(item=><div className="list-row" key={item.id}>
      <div><strong>{item.action}</strong><small>{date(item.created_at)}</small><small className="identifier">Actor {item.actor_id || 'System'} · Subject {item.subject || 'None'}</small></div>
    </div>)}{value?.audit?.length===0 && <Empty>No audit entries yet.</Empty>}</section>}
    <div className="row"><button className="button secondary small" disabled={!page} onClick={()=>setPage(page-1)}>Previous</button><button className="button secondary small" disabled={length<26} onClick={()=>setPage(page+1)}>Next</button></div>
  </>;
}
