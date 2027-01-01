'use client';
import {useEffect,useState} from 'react';
import {api,useApp} from './lib';
import Suppliers from './Suppliers';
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
 const {top,job,changes,counts,goal,rate}=data;
 const categories=new Set(top.map(p=>p.category)).size;
 const problems=job?.results.filter(x=>x.status!=='ok'||x.issues?.length)||[];
 return <section className="today">
   <h2>Top 10 today</h2>
   <p><b>{top.length} ideas · {categories} categories</b> · {counts?.qualified} of {counts?.reviewed} recent MAD listings passed the first checks.</p>
   <details className="pickHelp"><summary>How we choose and price ideas</summary>
     <p>We check items in each store’s first 25 best sellers, priced in dirhams and seen within 48 hours. We use your price range and skip restricted keywords, failed profit checks and repeated product types. New arrivals stay in Discover until ranked.</p>
     <p>We take one idea per category first, then a second if it qualifies. Each shop gets two places at most. We favour repeated rankings, similar items at multiple Moroccan shops and room to pay suppliers at a lower delivery rate. Store rank alone cannot prove sales. Confirm stock unless the shop reported it.</p>
     <p>Without a supplier quote, we require room for at least 15% of the sale price at the lower delivery rate. This is a screening rule. {counts?.tight||0} tight budgets stayed in Discover. A confirmed cost that fits can qualify.</p>
     <p>Supplier limits leave {mad(goal)} per parcel sent before ads at {rate}% paid deliveries. The lower limit assumes ten percentage points fewer paid deliveries. Allow extra room for packing and ads. Confirm the supplier price and delivery terms before buying.</p>
   </details>
   <p>{job?.finished?'Last refresh attempt · '+new Date(job.finished).toLocaleString()+' · '+(job.success??0)+' of '+job.total+' shops read · '+job.found+' listings':job?.running?'Refreshing…':'Saved examples · Refresh to check current prices'}</p>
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
   {!top.length&&<p>No recent products passed all filters. Check shop results and your price range.</p>}
   {!!top.length&&data.sourcing&&<Suppliers data={data} key={job?.id}/>}
   <div className="pickList">{top.map((x,i)=><button className="pick" key={x.id} onClick={()=>open(x.id)}>
     <Photo src={x.image} alt={x.title} w={360} eager={i<3}/>
     <span className="pickCategory">#{i+1} · {x.category}</span>
     <small>{x.store} · Evidence {x.score}/100</small>
     <b>{x.title}</b><span>{mad(x.price)}</span><strong>Before ads · max {mad(x.cap)}<br/>At {x.lower}% paid · {mad(x.stress)}</strong>
     {x.reasons.map(reason=><span key={reason}>{reason}</span>)}
     <small>{x.passed} checks passed · {x.unknown} unknown</small>
     {!!x.flags?.length&&<span className="pickFlags">{x.flags.map(f=>f==='Supplier quote missing'?'Exact quote missing':f).join(' · ')}</span>}
     <small>Seen {new Date(x.seen).toLocaleDateString('en-GB')}</small>
   </button>)}</div>
 </section>;
}
