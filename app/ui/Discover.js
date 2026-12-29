'use client';
import {useState,useEffect,useRef} from 'react';
import {Search,SlidersHorizontal,TrendingUp,Layers3,MapPin,Bookmark,ArrowRight,ChevronLeft,ChevronRight,RotateCcw} from 'lucide-react';
import {api,useApp,ago} from './lib';
import Today from './Today';
import Card from './Card';

const SORTS=[['local','Morocco first'],['score','Evidence score'],['rank','Collection rank'],['rising','Rising fastest'],['new','Newest releases'],['added','Recently found'],['cheap','Price · low to high'],['expensive','Price · high to low'],['quality','Most data']];
const initial={q:'',category:'',market:'',sort:'local',min:0,store:'',low:'',high:'',photos:'',period:'',stage:''};
const PAGE=24;
export default function Discover(){
 const {version,status,refresh,say,lab,cur,go}=useApp();
 const [f,F]=useState(initial),[page,setPage]=useState(0),[more,show]=useState(false);
 const [typed,type]=useState(''),[data,load]=useState(null),[error,err]=useState(''),[stores,store]=useState([]);
 const [busy,setBusy]=useState(false);
 const top=useRef(null);
 const set=patch=>{setPage(0);F(o=>({...o,...patch}));};
 const clear=()=>{type('');set(initial);};
 const focus=market=>{clear();set({market,stage:market==='saved'?'shortlist':''});};
 useEffect(()=>{const timer=setTimeout(()=>{if(f.q!==typed)set({q:typed})},260);return()=>clearTimeout(timer)},[typed,f.q]);
 useEffect(()=>{let live=true;api('stores').then(r=>{if(live)store(r)}).catch(e=>say(e.message,true));return()=>{live=false}},[version,say]);
 useEffect(()=>{
  let live=true;
  setBusy(true);
  const args={...f,offset:page*PAGE,limit:PAGE};
  for(const k of ['low','high'])if(args[k]!=='')args[k]=+args[k]/(status.rates[cur]||1);
  api('products?'+new URLSearchParams(args)).then(r=>{
   if(!live)return;
   if(!r.items.length&&page>0){setPage(Math.max(0,Math.ceil(r.total/PAGE)-1));return;}
   load(r);err('');
  }).catch(e=>{if(live)err(e.message)}).finally(()=>{if(live)setBusy(false)});
  return()=>{live=false};
 },[f,version,page,status.rates,cur]);
 const move=async(p,stage)=>{
   try{await api('product',{method:'PATCH',body:{id:p.id,stage}});refresh();
    say(stage==='rejected'?'Hidden. You can restore it in My tests.':stage==='found'?'Removed from shortlist.':'Saved to your shortlist.');
   }catch(e){say(e.message,true)}
 };
 const metrics=[['','Products',status.products,Layers3],['local','MAD listings',status.local,MapPin],['rising','Rising in rank',status.rising,TrendingUp],['saved','Shortlisted',status.stages.shortlist||0,Bookmark]];
 const count=['min','store','low','high','photos','period'].filter(k=>Boolean(f[k])).length;
 const turn=n=>{setPage(n);top.current?.scrollIntoView({block:'start'})};
 return <>
  <div className="headline">
    <div><p className="eyebrow"><i/> Morocco · Product research</p><h1>Discover products</h1></div>
    <button className="briefLink" onClick={()=>go('lab')}>Open Morocco Lab <ArrowRight size={16}/></button>
  </div>
  <div className="tiles">{metrics.map(([key,label,n,Icon])=>
   <button key={key} aria-pressed={f.market===key} onClick={()=>focus(key)}>
     <i><Icon size={20}/></i><span>{label}<strong>{n.toLocaleString()}</strong></span>
   </button>)}</div>
  <Today/>
  <div className="searchPanel" ref={top}>
   <div className="searchLine">
    <label className="searchBox"><Search size={18}/><input type="search" aria-label="Search products" placeholder="Search by product, shop or keyword • brosse, بوني, bracelet" value={typed} onChange={e=>type(e.target.value)}/></label>
    <select aria-label="Sort results" value={f.sort} onChange={e=>set({sort:e.target.value})}>{SORTS.map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>
    <button className="outline" onClick={()=>show(!more)} aria-expanded={more}><SlidersHorizontal size={16}/> Filters {count||''}</button>
   </div>
   {more&&<div className="advanced">
    <label>Store<select value={f.store} onChange={e=>set({store:e.target.value})}><option value="">All stores</option>{stores.map(s=><option key={s.domain} value={s.domain}>{s.name}</option>)}</select></label>
    <label>Min score<select value={f.min} onChange={e=>set({min:Number(e.target.value)})}>{[0,25,40,55,70,85].map(n=><option key={n} value={n}>{n?n+' and up':'Any score'}</option>)}</select></label>
    {['low','high'].map((k,i)=><label key={k}>{i?'Max':'Min'} price · {cur}<input type="number" min="0" step=".01" value={f[k]} onChange={e=>set({[k]:e.target.value})}/></label>)}
    <label className="check"><input type="checkbox" checked={!!f.photos} onChange={e=>set({photos:e.target.checked?'yes':''})}/>Has photo</label>
    <label className="check"><input type="checkbox" checked={!!f.period} onChange={e=>set({period:e.target.checked?'7':''})}/>Seen in 7 days</label>
   </div>}
   <div className="chips" role="group" aria-label="Category">{['',...status.categories].map(c=><button key={c} aria-pressed={f.category===c} onClick={()=>set({category:c})}>{c||'All categories'}</button>)}</div>
  </div>
  <div className="resultsBar"><span><b>{data?.total??'…'} results</b> · {status.stores.last?'Last scan '+ago(status.stores.last):'Local snapshot · 27 Dec 2026'}</span>
    {Object.keys(initial).some(k=>initial[k]!==f[k])?<button onClick={clear}><RotateCcw size={13}/> Clear filters</button>:<button onClick={()=>lab('research:curl-kit')}>Explore curl kit <ArrowRight size={13}/></button>}
  </div>
  {error&&<p className="err" role="alert">{error} <button className="link" onClick={refresh}>Try again</button></p>}
  {!data&&!error&&<div className="grid">{Array.from({length:8},(_,i)=><div key={i} className="card ghost"/>)}</div>}
  {data&&!data.total&&<div className="empty"><h2>No matching products</h2><p>{f.market==='rising'?'Rank changes require observations on different days.':'Try a different category, shop or price.'}</p><button className="btn quiet" onClick={clear}>Reset search</button></div>}
  {data&&<div className="grid" aria-busy={busy}>{data.items.map((p,i)=><Card key={p.id} p={p} move={move} eager={i<5}/>)}</div>}
  {data?.total>PAGE&&<div className="pager"><button className="outline" aria-label="Previous page" disabled={!page||busy} onClick={()=>turn(page-1)}><ChevronLeft size={16}/></button> Page {page+1} of {Math.ceil(data.total/PAGE)}
   <button className="outline" aria-label="Next page" disabled={(page+1)*PAGE>=data.total||busy} onClick={()=>turn(page+1)}><ChevronRight size={16}/></button></div>}
 </>
}
