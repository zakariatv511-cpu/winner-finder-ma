'use client';
import {useEffect,useState} from 'react';
import {ArrowRight,Download,ExternalLink,Plus,Save,Trash2,ArrowUpRight} from 'lucide-react';
import {api,useApp} from './lib';
import {Photo} from './Card';
import {Dialog} from './Product';
import {forecast,bundlePlan,batchTotals} from '../../lib/winner-ma.mjs';
import {statuses,mad,action,assess,drivers,totals,proof,localNames,routes,shippingFor,fieldNumber,
  research,safeLink,freshStudy,testIdentity} from '../../lib/market';

const tabs=['Economics','Market & ads','Supply & interest','Settled orders'];
const example='research:curl-kit';
const Select=({label,value,values,onChange})=><label>{label}<select value={value} onChange={e=>onChange(e.target.value)}>{values.map(x=>{
 const [key,name]=Array.isArray(x)?x:[x,x];return <option key={key} value={key}>{name}</option>;
})}</select></label>;
function City({value,onChange,label='Destination'}){
 return <label>{label}<input list="maCities" maxLength={160} value={value} onChange={e=>onChange(e.target.value)}/></label>;
}
function Field({label,value,change,type='number',whole=false,max,placeholder}) {
 const numeric=type==='number';
 return <label>{label}<input type={type} value={value??''} maxLength={type==='url'?2000:160}
   min={numeric?0:undefined} max={max} step={numeric?(whole?1:'.01'):undefined}
   placeholder={placeholder|| (numeric?'Unknown':'')} onChange={e=>change(numeric?fieldNumber(e.target.value):e.target.value)}/></label>;
}
const Tick=({label,value,change})=><label className="check"><input type="checkbox" checked={!!value} onChange={e=>change(e.target.checked)}/>{label}</label>;
const Link=({url,children})=>safeLink(url)?<a className="source" href={url} target="_blank" rel="noreferrer">{children}<ExternalLink size={13}/></a>:null;
const Flag=({code})=><span className={'flag '+code}>{statuses[code]}</span>;
const moneyClass=n=>n==null?'':n>0?'positive':'negative';
const hasData=b=>b.id||b.start||b.end||b.settled||Object.values(b.values).some(x=>x!=null);

export function Desk(){
 const {version,lab,go}=useApp();
 const [rows,set]=useState(null),[error,err]=useState('');
 useEffect(()=>{let active=true;api('brief').then(x=>{if(active){set(x);err('')}}).catch(e=>{if(active)err(e.message)});return()=>{active=false}},[version]);
 const [view,viewAs]=useState('studies');
 const ready=rows?.filter(x=>['PILOT','VALIDATED_FOR_ROUTE'].includes(x.status)).slice(0,3)||[];
 return <>
  <div className="headline"><div><p className="eyebrow"><i/> Morocco · Daily decisions</p><h1>Morocco Lab</h1></div>
   <button className="outline" onClick={()=>go('discover')}>Find products <ArrowRight size={16}/></button></div>
  <div className="chips deskTabs"><button aria-pressed={view==='studies'} onClick={()=>viewAs('studies')}>Offer studies</button><button aria-pressed={view==='ads'} onClick={()=>viewAs('ads')}>Ad watch</button></div>
  {view==='ads'?<Watch rows={rows||[]}/>:<>
  <div className="deskHero"><div><span>RESEARCH CASE &nbsp; / &nbsp; CASABLANCA</span><h2>Can a curl kit earn its price?</h2>
    <p>Compare the 129 DH offer with a local alternative, check the minimum order and try a Darija hook.</p></div>
    <button onClick={()=>lab(example)}>Open study <ArrowUpRight size={17}/></button></div>
  <div className="head"><h2>Top decisions</h2><p className="muted small">Validated routes first, then pilot candidates. Higher downside margin and lower cash commitments rank first within each group.</p></div>
  {error&&<p className="err">{error}</p>}{!rows&&!error&&<p>Checking your studies…</p>}
  {rows&&!ready.length&&<p className="notice">No offer has passed the evidence and cost checks yet. Open a product and save its study to track it here.</p>}
  {ready.length>0&&<div className="topPicks">{ready.map(r=><button key={r.id} onClick={()=>lab(r.id)}><Flag code={r.status}/><h3>{r.title}</h3>
    <span>{r.city} · {mad(r.price)}</span><strong>{mad(r.down)} downside / request</strong></button>)}</div>}
  {rows?.length>0&&<><div className="head"><h2>Saved studies ({rows.length})</h2></div>
   <div className="studies">{rows.map(r=><button key={r.id} onClick={()=>lab(r.id)}>
    <div className="micro"><Photo src={r.images[0]} w={160} alt=""/></div>
    <div><strong>{r.title}</strong><p>{r.city} · {r.channel} · {mad(r.price)}</p><p>{r.action}</p></div>
    <div><Flag code={r.status}/><p>{r.comparisons} sellers · {r.sellers} advertisers</p></div>
    <div><b className={moneyClass(r.base)}>{mad(r.base)}</b><p>Base / request</p></div>
    <div><b className={moneyClass(r.down)}>{mad(r.down)}</b><p>Downside</p></div></button>)}</div></>}
  </>}
 </>
}

function Watch({rows}){
 const {lab,status}=useApp();
 const [term,set]=useState(''),[network,filter]=useState(''),[span,age]=useState('all');
 const ads=rows.flatMap(r=>r.ads.map(a=>({...a,product:r}))).filter(a=>
  (!network||a.network===network)&&(!term||[a.seller,a.adId,a.product.title].join(' ').toLowerCase().includes(term.toLowerCase()))&&
  (span==='all'||(span==='30'?a.spanDays>=30:Date.parse(status.today)-Date.parse(a.first)<7*864e5))
 ).sort((a,b)=>b.spanDays-a.spanDays);
 return <>
  <div className="head"><h2>Ad watch</h2><p className="muted">Reviewed Moroccan sightings from your studies. Only ads last seen active in the past seven days appear. Photos show the product. The dates describe sightings only.</p></div>
  <div className="searchLine">
   <input type="search" placeholder="Search seller, product or ad ID" aria-label="Search ad observations" value={term} onChange={e=>set(e.target.value)}/>
   <select aria-label="Network" value={network} onChange={e=>filter(e.target.value)}><option value="">All networks</option><option>Meta</option><option>TikTok</option><option>Other</option></select>
   <select aria-label="Observation span" value={span} onChange={e=>age(e.target.value)}><option value="all">All spans</option><option value="new">First seen this week</option><option value="30">30+ days apart</option></select>
  </div>
  <div className="resultsBar"><b>{ads.length} {ads.length===1?'ad':'ads'} · {new Set(ads.map(a=>a.seller)).size} {new Set(ads.map(a=>a.seller)).size===1?'advertiser':'advertisers'}</b>
    <Link url="https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=MA">Meta Ad Library · Morocco</Link></div>
  {!ads.length&&<p className="notice">No matching observations. Open a product in Morocco Lab, choose Market &amp; ads and log a checked ad.</p>}
  <div className="grid">{ads.map(a=><article className="card" key={JSON.stringify([a.product.id,a.seller,a.adId,a.network])}>
   <div className="card-photo"><button className="imageLink" onClick={()=>lab(a.product.id)} aria-label={'Open '+a.product.title}><Photo src={a.product.images[0]} w={420} alt=""/></button>
   <span className="rank">{a.network} · {a.spanDays} days apart</span></div>
   <div className="card-body"><b>{a.seller}</b><h3>{a.product.title}</h3><span className="caption">{a.first} → {a.last}</span><Link url={a.url}>Open ad</Link></div>
  </article>)}</div>
 </>
}

export function Lab({id,close}){
 const {status,refresh,say}=useApp();
 const [p,setP]=useState(null),[s,setS]=useState(null),[error,err]=useState(''),[busy,lock]=useState(false),[dirty,edit]=useState(false),[tab,select]=useState(0);
 const today=status.today;
 useEffect(()=>{
  let live=true;
  api('product?id='+encodeURIComponent(id)).then(x=>{
   if(live){setP(x);setS(x.study||freshStudy(x,status.rates.MAD,status.settings))}
  }).catch(e=>{if(live)err(e.message)});
  return()=>{live=false};
 },[id]);
 const exit=()=>{if(!busy&&(!dirty||confirm('Discard unsaved changes to this study?')))close()};
 if(!s)return <Dialog close={exit} className="drawer" label="Morocco Lab"><p>{error||'Opening the study…'}</p></Dialog>;
 const set=patch=>{
   const next={...s,checked:false,...patch};
   if(testIdentity(id,next)!==testIdentity(id,s)){
     next.interest={contacts:null,optIns:null};
     next.checks={...s.checks,route:false,carrierDate:''};
   }
   setS(next);edit(true);err('');
 };
 const change=(k,v)=>set({[k]:v});
 const put=(name,k,v)=>change(name,{...s[name],[k]:v});
 const result=assess(id,s,today),f=result.forecast;
 const save=async(markWinner=false)=>{
  lock(true);err('');
  try{
   const r=await api('study',{method:'PUT',body:{id,revision:p.study_rev,study:s,markWinner}});
   setP({...p,...r});edit(false);refresh();say('Study saved · '+r.stage+' · '+statuses[r.result.status]);
  }catch(e){err(e.message)} finally{lock(false)}
 };
 const download=()=>{
   const url=URL.createObjectURL(new Blob([JSON.stringify({id,title:p.title,asOf:today,study:s,result},null,2)],{type:'application/json'}));
   const a=document.createElement('a');a.href=url;a.download='winner-finder-study.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 };
 const ctx={id,p,s,change,put,set,today,result};
 return <Dialog close={exit} label="Morocco Lab" className="drawer lab">
  <datalist id="maCities">{[...new Set([...routes.map(r=>r.city),'Salé','Temara','Mohammedia','Laâyoune'])].map(x=><option key={x} value={x}/>)}</datalist>
  <div className="labTitle"><div className="micro"><Photo src={p.images[0]} alt="" w={160}/></div><div><p className="eyebrow">Morocco Lab · {s.city}</p><h2>{p.title}</h2></div></div>
  <div className="labSummary">{[['Base / request',f?.net],['Downside / request',f?.down],['Break-even ads',f?.limit]].map(([label,value])=><div key={label}><span>{label}</span><strong className={moneyClass(value)}>{mad(value)}</strong></div>)}</div>
  <div className="notice" aria-live="polite"><Flag code={result.status}/>{action(result)}</div>
  <div className="labTabs">{tabs.map((x,i)=><button key={x} aria-pressed={tab===i} onClick={()=>select(i)}>{x}</button>)}</div>
  <fieldset disabled={busy} className="labPane">
   {tab===0&&<Economics {...ctx}/>}{tab===1&&<Market {...ctx}/>}{tab===2&&<Supply {...ctx}/>}{tab===3&&<Batches {...ctx}/>}
   {tab!==3&&<button className="outline next" onClick={()=>select(tab+1)}>{tabs[tab+1]} <ArrowRight size={14}/></button>}
  </fieldset>
  <div className="saveBar">
   {p.stage!=='winner'&&result.status==='VALIDATED_FOR_ROUTE'&&<button className="btn" disabled={busy} onClick={()=>save(true)}>Save and mark winner</button>}
   {p.stage==='winner'&&result.status!=='VALIDATED_FOR_ROUTE'&&<b>Check prices again</b>}
   {error&&<p className="err" role="alert">{error}</p>}
   <div className="row"><button className="outline" onClick={download}><Download size={15}/> Export</button>
    <span className="muted small">{dirty?'Unsaved changes':p.study?'Saved':'Draft'}</span>
    <button className="btn" disabled={busy} onClick={()=>save()}><Save size={16}/>{busy?'Saving…':'Save study'}</button></div>
  </div>
 </Dialog>;
}

function Economics({id,s,put,set,change,result}){
 const f=result.forecast,ship=shippingFor(s);
 const conflicts=s.batches.some(b=>hasData(b)&&b.testKey!==testIdentity(id,s));
 return <>
  <h3>Offer & route</h3>
  <p className="muted">All amounts in DH. Prefilled costs and conversion rates are assumptions. Check your actual quotes before spending.</p>
  <div className="labGrid">
   <City value={s.city} onChange={city=>set({city,quote:null,carrier:routes.some(r=>r.city===city)?s.carrier:'custom'})}/>
   <Select label="Carrier" value={s.carrier} values={[['moovia','Moovia · from Casa'],['livo','Livo · destination'],['custom','My own quote']]} onChange={v=>set({carrier:v,quote:null,origin:v==='moovia'?'Casablanca':s.origin})}/>
   {s.carrier==='custom'?<Field label="Delivery fee" value={s.quote} change={v=>set({quote:v,checks:{...s.checks,route:false,carrierDate:''}})}/>:<label>Delivery fee<input disabled value={mad(ship)}/></label>}
    {s.carrier==='custom'?<City label="Origin" value={s.origin} onChange={v=>change('origin',v)}/>:<Select label="Origin" value={s.origin} values={s.carrier==='moovia'?['Casablanca']:routes.map(r=>r.city)} onChange={v=>change('origin',v)}/>}
   <Select label="Channel" value={s.channel} values={['Instagram','TikTok','Facebook','WhatsApp','Storefront','Other']} onChange={v=>change('channel',v)}/>
   <Select label="Audience" value={s.audience} values={['Women 25–34','Women 18–24','Women 35+','All adults']} onChange={v=>change('audience',v)}/>
  </div>
  {ship==null&&<p className="err">No matching rate. Use your own quote.</p>}
  <h3>Cash on delivery</h3>
  <div className="labGrid">{Object.entries(drivers).map(([k,label])=><Field key={k} label={label} value={s.inputs[k]} max={['rate','del'].includes(k)?100:undefined} change={v=>put('inputs',k,v)}/>)}</div>
  {conflicts&&<p className="err">The route, price or audience changed. Existing batches stay attached to the previous offer. Export them before clearing.</p>}
  <p className="muted">Count all distinct requests at the displayed price, including refusals. Enter 0 for a verified free return. Include any outbound fee and loss on failed shipments. Fixed overhead and taxes are excluded.</p>
  {f&&<div className="noteBox"><b>Break-even price {mad(f.minPrice)}</b> · maximum landed cost {mad(f.goodsCap)}<br/>
    Suggested ad ceiling under stress <b>{f.stressCap!=null&&f.stressCap>=0?mad(f.stressCap):'No room for ads'}</b> per request.
    <p>Downside lowers each conversion rate by 10 percentage points and raises ad cost by 20%.</p></div>}
  <details><summary>Compare 26 delivery destinations</summary>
   <p>Successful deliveries only. Recheck pickup, returns and timing with each carrier.</p>
   <div className="row"><Link url={research.ratesSources.moovia}>Moovia</Link><Link url={research.ratesSources.livo}>Livo</Link></div>
   <div className="tableWrap"><table><thead><tr><th>City</th><th>Moovia</th><th>Net / req.</th><th>Livo</th><th>Net / req.</th></tr></thead>
    <tbody>{routes.map(r=><tr key={r.city} className={r.city===s.city?'current':''}><td>{r.city}</td>{[r.mooviaFromCasa,r.livoDestination].flatMap((v,i)=>{
      const n=forecast(s.inputs,v)?.net;
      return [<td key={i+'f'}>{v??'—'}</td>,<td key={i+'n'} className={moneyClass(n)}>{mad(n)}</td>];
    })}</tr>)}</tbody></table></div>
  </details>
 </>
}

function Market({id,p,s,change,result,today}){
 const aliases=localNames[p.kind]||[];
 const [term,search]=useState(id===example?'bonnet satin boucle':aliases[0]||p.kind||p.title);
 const q=encodeURIComponent(term);
 const links=[['Meta ads · MA','https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=MA&q='+q],
  ['TikTok','https://www.tiktok.com/search?q='+q],['Jumia Maroc','https://www.jumia.ma/catalog/?q='+q],
  ['Trends · MA','https://trends.google.com/trends/explore?geo=MA&q='+q],['Wholesale · MA','https://www.google.com/search?q='+encodeURIComponent(term+' grossiste Maroc')]];
 const seen=result.signals;
 const matched=result.comparison;
 return <>
  <h3>Research this market</h3>
  <Field type="search" label="Search term" value={term} change={search}/>
  <div className="row terms">{[...new Set([...aliases,...(id===example?research.aliases:[])])].map(t=><button key={t} onClick={()=>search(t)}>{t}</button>)}</div>
  <div className="row">{links.map(([n,u])=><Link key={n} url={u}>{n}</Link>)}</div>
  {id===example&&s.city==='Casablanca'&&<>
    <h3>Casablanca–Anfa · 27 Dec 2026</h3>
    <p>Different contents. These listings still need seller and stock checks.</p>
    {research.comparisons.map((x,i)=>{
      const cost=x.home==null?null:x.item+x.home;
      return <div key={i} className="sourceLine"><Link url={x.url}>{['Five-piece kit','Ten-piece kit','Curla set'][i]}</Link>
       <span>{cost==null?'Check delivery':mad(cost)+' delivered'}</span>
       <span>Match price · {cost?mad(forecast({...s.inputs,price:cost},shippingFor(s))?.net):'—'} / req.</span></div>;
    })}
   </>}
  <h3>Local comparisons · {result.evidence?.independent||0} sellers</h3>
  <p>Log two independent sellers. Use one consistent name per merchant. Each must have a checked link, current stock and home delivery for this destination within seven days.</p>
  <Matches id={id} s={s} change={change}/>
  <ReadListing onRead={x=>change('listings',[...s.listings,{date:today,sellerGroup:new URL(x.url).hostname,url:x.url,city:s.city,item:x.price,home:null,reviewed:false,inStock:false,alternative:false}])}/>
  <Rows kind="listings"  {...{s,change,today}}/>
  {[...matched.exact,...matched.alternatives].map(r=><div className="sourceLine" key={r.seller}>
   <Link url={r.url}>{r.seller}</Link><span>{r.variant===id?'Same offer':'Substitute'} · {mad(r.delivered)}</span><b>Match · {mad(r.netIfMatched)} / req.</b>
  </div>)}
  <h3>Advertising signals</h3>
  <div className="noteBox">{seen.sellers} advertisers · {seen.recentlyObserved||0} recent ads · {seen.firstSeenThisWeek||0} newly seen advertisers · {seen.seenAcross30Days||0} with 30+ day spans</div>
  <p>Record real observations in Morocco. Use the same network, seller and ad ID for repeat sightings. A span measures days between observations. Sales and continuous activity remain unknown.</p>
  <Rows kind="ads" {...{s,change,today}}/>
 </>
}

function Matches({id,s,change}){
 const [hits,set]=useState([]);
 useEffect(()=>{let live=true;api('alternatives?id='+encodeURIComponent(id)).then(rows=>{if(live)set(rows)}).catch(()=>{});return()=>{live=false}},[id]);
 if(!hits.length)return null;
 return <details><summary>Related listings from {hits.length} other Moroccan stores</summary>
  <p>Matched by product type only. Verify the actual bundle, seller, stock and delivery cost before using any price.</p>
  {hits.map(x=><div className="sourceLine" key={x.store}>
    <div className="micro"><Photo src={x.image} alt="" w={150}/></div>
    <div style={{flex:1,minWidth:120}}><Link url={x.url}>{x.title}</Link>{x.store} · {mad(x.price_mad)}</div>
    <button className="outline" disabled={s.listings.some(y=>y.url===x.url&&y.city===s.city)}
     onClick={()=>change('listings',[...s.listings,{sellerGroup:x.store,url:x.url,date:x.observed,city:s.city,item:x.price_mad,home:null,inStock:false,reviewed:false,alternative:true}])}>Use listing</button>
   </div>)}
  </details>
}
function ReadListing({onRead,wholesale=false}){
 const [url,input]=useState(''),[busy,lock]=useState(false),[error,err]=useState('');
 const read=async()=>{
   lock(true);err('');
   try{
     const x=await api('preview',{method:'POST',body:{url:url.trim()}});
     if(x.currency!=='MAD'||!x.price)throw new Error('A confirmed MAD price was unavailable. Use manual entry.');
     if(wholesale&&!x.wholesale)throw new Error('No verified unit price and minimum found. Enter the quote manually.');
     if(!wholesale&&x.wholesale)throw new Error('This is a wholesale listing. Use the Supply tab.');
     onRead(x);input('');
   }catch(e){err(e.message)}finally{lock(false)}
 };
 return <div className="readLine"><label>{wholesale?'Read an AliCasa wholesale link':'Read a public Moroccan product link'}
   <input type="url" placeholder="https://" value={url} onChange={e=>input(e.target.value)} disabled={busy}/></label>
   <button className="outline" onClick={read} disabled={busy||!url.trim()}>{busy?'Reading…':'Read price'}</button>
   {error&&<p className="err" role="alert">{error}</p>}</div>
}

function Rows({kind,s,change,today}){
 const rows=s[kind], ads=kind==='ads';
 const add=()=>change(kind,[...rows,{date:today,sellerGroup:'',url:'',reviewed:false,...(ads?{network:'Meta',adId:'',active:true}:{city:s.city,item:null,home:null,inStock:false,alternative:false})}]);
 return <div className="rows">{rows.map((r,i)=>{
  const put=(k,v)=>change(kind,rows.map((x,j)=>j===i?{...x,...(k==='url'||k==='sellerGroup'||k==='city'?{reviewed:false}:{}),[k]:v}:x));
  return <div key={i} className="rowPanel"><div className="row"><b>{ads?'Ad':'Listing'} {i+1}</b>
   <button className="remove" aria-label={'Remove row '+(i+1)} onClick={()=>change(kind,rows.filter((_,j)=>j!==i))}><Trash2 size={16}/></button></div>
   <div className="labGrid">
    <Field type="text" label="Seller" value={r.sellerGroup} change={v=>put('sellerGroup',v)}/>
    <Field type="date" label="Observed" value={r.date} max={today} change={v=>put('date',v)}/>
    {ads?<Select label="Network" value={r.network} values={['Meta','TikTok','Other']} onChange={v=>put('network',v)}/>:
     <City value={r.city} onChange={v=>put('city',v)}/>}
    {ads?<Field label="Ad ID" type="text" value={r.adId} change={v=>put('adId',v)}/>:
     <><Field label="Item price" value={r.item} change={v=>put('item',v)}/><Field label="Home delivery" value={r.home} change={v=>put('home',v)}/></>}
    <Field type="url" label="Source link" value={r.url} placeholder="https://" change={v=>put('url',v)}/>
   </div>
   <div className="row">
    <Tick label="Checked in Morocco" value={r.reviewed} change={v=>put('reviewed',v)}/>
    {ads?<Tick label="Active" value={r.active} change={v=>put('active',v)}/>:<>
      <Tick label="In stock" value={r.inStock} change={v=>put('inStock',v)}/>
      <Tick label="Substitute" value={r.alternative} change={v=>put('alternative',v)}/></>}
    <Link url={r.url}>Source</Link></div>
  </div>
 })}<button className="outline" onClick={add}><Plus size={15}/>{ads?'Log ad observation':'Add comparison'}</button></div>
}

function Supply({id,s,put,change,set,today,result}){
 const plan=bundlePlan(research.parts);
 return <>
  {id===example&&<><h3>AliCasa · published minimums</h3>
   {research.parts.map(x=><div className="sourceLine" key={x.sku}><Link url={x.url}>{x.sku}</Link><span>{x.min} × {mad(x.unit)}</span><span>Sample {mad(x.sample)}</span></div>)}
   <div className="noteBox"><b>{mad(plan.bulk)} before freight</b> · {plan.kits} kits, {plan.extras[1].units} extra brushes. {mad(plan.idle)} tied up in unmatched units. Samples cost {mad(plan.samples)} before shipping.</div>
   <p dir="rtl" lang="ar">سلام، بغيت نجرب عيّنة ديال البوني وفرشاة الكيرلي. واش ممكن تصيفطوهم بجوج فطرد واحد؟ بغيت نعرف القياس ونوع الثوب وثمن 5 و10 و25 باك مع التوصيل.</p></>}
  <h3>Supply checks</h3>
  <p>Use the price of a lot you can actually buy. Confirm all costs and dates from written terms. Refresh quotes every seven days.</p>
  <ReadListing wholesale onRead={x=>set({sellerUrl:x.url,wholesale:{...x.wholesale,date:today},lotCash:null,checks:{}})}/>
  {s.wholesale&&<div className="noteBox">Read {s.wholesale.date} · {mad(s.wholesale.unit)} per unit × {s.wholesale.min} units · {mad(s.wholesale.bulk)} before freight · Sample {mad(s.wholesale.sample)}. Confirm the full delivered quote below.</div>}
  <Field label="Supplier link (optional)" type="url" value={s.sellerUrl} change={v=>set({sellerUrl:v,wholesale:null,checks:{}})} placeholder="https://"/>
  <div className="labGrid">
   <Field label="Starter lot incl. freight" value={s.lotCash} change={v=>change('lotCash',v)}/>
   <Field type="date" label="Supplier checked" value={s.checks.supplierDate} max={today} change={v=>put('checks','supplierDate',v)}/>
   <Field type="date" label="Courier checked" value={s.checks.carrierDate} max={today} change={v=>put('checks','carrierDate',v)}/>
  </div>
  <div className="labGrid checksGrid">{Object.entries(proof).map(([k,label])=><Tick key={k} label={label} value={s.checks[k]} change={v=>put('checks',k,v)}/>)}</div>
  <h3>Test interest before spending</h3>
  <p>Ask at least ten different people who saw the delivered price. Aim for 30% requesting a stock alert. This is a screening rule. Never count a conversation as an order.</p>
  {id===example&&<p dir="rtl" lang="ar">واش البوني كيجيك صغير على الكيرلي؟ شوفي القياس ديالو وكيفاش كيتربط. غنوريك الفرشاة على خصلة وحدة ومن بعد كيفاش كنجمع شعري فالليل.</p>}
  <p dir="rtl" lang="ar">الثمن {s.inputs.price??'…'} درهم مع التوصيل لـ {s.city}. إلا كنتي مهتمة، صيفطي لينا باش نخبروك ملي يتوفر المنتوج. دابا غير كنجمعو الآراء، ماشي طلبية.</p>
  <div className="labGrid">{[['contacts','Conversations'],['optIns','Stock alerts']].map(([k,label])=><Field key={k} whole label={label} value={s.interest[k]} change={v=>put('interest',k,v)}/>)}</div>
  {result.gaps.length>0&&<p className="notice">Still needed · {result.gaps.map(k=>proof[k]||k).join(' · ')}</p>}
 </>
}

function Batches({id,s,change,today,result}){
 const key=testIdentity(id,s);
 const combined=s.batches.map(batchTotals);
 return <>
  <h3>Verify two separate batches</h3>
  <p>Track the same offer, route, audience and channel in two consecutive, non-overlapping periods. Enter known zeros. Exclude test submissions and duplicates. Include unreachable customers.</p>
  <p>Receipts are after refunds and before courier deductions. Count sold or written-off goods once. Include shipping, returns, packing, ads and handling. Keep resalable returns in stock.</p>
  {s.batches.map((b,i)=>{
    const setB=next=>change('batches',s.batches.map((x,j)=>j===i?next:x));
    const update=patch=>setB({...b,settled:false,testKey:b.testKey||key,...patch});
    const x=combined[i],mismatch=hasData(b)&&b.testKey!==key;
    return <div className="rowPanel" key={i}>
     <div className="row"><b>Batch {i?'B':'A'}</b><button className="remove" onClick={()=>{if(confirm('Clear the selected draft batch? Export a copy first if you still need it.'))setB({values:{}})}}>Clear batch</button></div>
     {mismatch&&<p className="err">This batch belongs to an earlier configuration. Restore that offer or export and clear the batch.</p>}
     <fieldset disabled={mismatch} className="labGrid">
      <Field type="text" label="Batch ID" value={b.id} change={v=>update({id:v})}/>
      {['start','end'].map(k=><Field key={k} type="date" label={k==='start'?'Start':'End'} max={today} value={b[k]} change={v=>update({[k]:v})}/>)}
      {Object.entries(totals).map(([k,label],j)=><Field key={k} label={label} whole={j<5} value={b.values[k]} change={v=>update({values:{...b.values,[k]:v}})}/>)}
     </fieldset>
     <Tick label="All deliveries, refunds and payouts settled" value={b.settled} change={v=>update({settled:v})}/>
     {x?<p><b>{mad(x.profit)}</b> total · {mad(x.each)} / request · {mad(x.adsPerKept)} ads / kept order</p>:<p>Complete all totals and check the order counts.</p>}
    </div>;
  })}
  <Field label="One-time setup costs across both batches" value={s.setup} change={v=>change('setup',v)}/>
  <Tick label="Both batches match this offer. I verified all inputs against delivery and payment records." value={s.checked} change={v=>change('checked',v)}/>
  {combined.every(Boolean)&&s.setup!=null&&<h3>After setup · {mad(combined[0].profit+combined[1].profit-s.setup)}</h3>}
  <div className="noteBox">Each settled batch needs 30 shipments and at least 5 DH per valid request. Combined contribution must cover setup. Market and downside checks must also pass. {result.audit?.status==='INCOMPLETE'?'Check all the required fields.':''}</div>
 </>
}
