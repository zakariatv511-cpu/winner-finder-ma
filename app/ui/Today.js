'use client';
import {useEffect,useState} from 'react';
import {api,useApp} from './lib';
import {Photo} from './Card';
import {mad} from '../../lib/market';

export default function Today(){
 const {version,open}=useApp();
 const [data,set]=useState(null),[error,fail]=useState('');
 useEffect(()=>{
   let live=true;
   api('today').then(x=>{if(live){set(x);fail('')}}).catch(e=>{if(live)fail(e.message)});
   return ()=>{live=false};
 },[version]);
 if(error)return <p role="alert">{error}</p>;
 if(!data)return <p>Loading recommendations…</p>;
 const {top,job,changes}=data;
 const problems=job?.results.filter(x=>x.status!=='ok'||x.issues?.length)||[];
 return <section className="today">
   <h2>Top 10 today</h2>
   <p>Moroccan prices first, then evidence score. Supplier limits use your profit goal before ads. These are ideas to check, not proven sales.</p>
   <p>{job?.finished?'Last refresh attempt · '+new Date(job.finished).toLocaleString()+' · '+(job.success??0)+' of '+job.total+' shops read':job?.running?'Refreshing…':'Saved examples · Refresh to check current prices'}</p>
   {!!job?.discovered?.length&&<p>New shops checked · {job.discovered.join(', ')}</p>}
   {job?.error&&<p role="alert">{job.error}</p>}
   {!!problems.length&&<details><summary>{problems.length} shops with skipped pages or errors</summary>
     {problems.map(r=><p key={r.domain}>{r.domain} · {r.waitMs?'Requested a break until '+new Date((r.at||job.started)+r.waitMs).toLocaleString():r.status==='ok'?r.issues.join(' · '):r.status}</p>)}</details>}
   <div className="changes">{['new','rising','falling','gone'].map(label=>{
     const rows=changes.filter(x=>x.change===label);
     return <details key={label}><summary>{label} · {rows.length}</summary>
      {label==='gone'&&<small>Left the best-seller list. Stock is unknown.</small>}
      {rows.map(x=><button key={x.id} onClick={()=>open(x.id)}>{x.title} · {x.from??'–'} → {x.to??'–'}</button>)}</details>;
   })}</div>
   {!top.length&&<p>No products with recent evidence and a positive supplier limit. Check shop results and settings.</p>}
   <div className="pickList">{top.map((x,i)=><button className="pick" key={x.id} onClick={()=>open(x.id)}>
     <Photo src={x.image} alt={x.title} w={360} eager={i<3}/>
     <small>#{i+1} · {x.store} · {x.score}/100</small>
     <b>{x.title}</b><span>{mad(x.price)}</span><strong>Supplier max {mad(x.cap)}</strong>
     {x.reasons.map(reason=><span key={reason}>{reason}</span>)}
     <small>Seen {new Date(x.seen).toLocaleDateString('en-GB')}</small>
   </button>)}</div>
 </section>;
}
