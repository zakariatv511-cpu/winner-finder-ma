'use client';
import {useState} from 'react';
import {ChevronDown,Settings2,ArrowUpRight} from 'lucide-react';
import {useApp,api} from './lib';
import {mad} from '../../lib/market';
import {scenario,validModel} from '../../lib/supplier-math';

const labels={
 discount:'Below shop price %',sent:'Requests shipped %',paid:'Shipped orders paid %',
 refund:'Paid orders refunded %',loss:'Returns lost or damaged %',ads:'Ads / request',
 delivery:'Paid delivery incl. COD',failed:'Failed delivery, all fees',returnFee:'Return after refund',
 pack:'Packing / parcel',admin:'Handling / request',freight:'Freight / supplier order'
};
const num=s=>s==null||String(s).trim()===''?null:Number(String(s).replace(',','.'));
const amount=(n)=>n==null?'—':mad(n);
function Input({label,value,change,hint}){
 return <label>{label}<input type="text" inputMode="decimal" value={value??''} onChange={e=>change(e.target.value)} placeholder={hint}/></label>
}
function Source({href,children}){
 return <a target="_blank" rel="noopener noreferrer" href={href}>{children}<ArrowUpRight size={13} aria-hidden="true"/></a>
}
const resultTone=n=>n==null?'':n>0?'gain':'loss';
function Actual({actual:a}){
 if(!a)return <p>No settled batch. Actual profit is unknown.</p>;
 if(a.missingSetup)return <p>Settled contribution {mad(a.contribution)}. Enter setup costs in Morocco Lab for the total.</p>;
 return <p>Settled profit {mad(a.net)} over {a.requests} requests, {mad(a.each)} each. Receipts {mad(a.revenue)} after refunds, less goods {mad(a.stock)}, courier {mad(a.fees)}, ads {mad(a.ads)}, other costs {mad(a.other)} and setup {mad(a.setup)}.</p>;
}

function SupplierRow({p,i,model}){
 const {lab,open}=useApp();
 const src=p.sourcing,lot=src?.lot;
 const [form,setForm]=useState({});
 const custom=Object.fromEntries(Object.entries(form).filter(([,v])=>v!=='').map(([k,v])=>[k,num(v)??NaN]));
 if(custom.price==null&&p.savedPrice)custom.price=p.savedPrice;
 if(custom.cost==null&&p.savedUnit)custom.cost=p.savedUnit;
 const est=scenario(p,model,custom);
 const manual=custom.cost!=null;
 const status=!est?(manual||lot?'Check inputs':'Need a quote'):est.net<=0?'Estimated loss':est.down<=0?'Loss in downside case':'Positive estimate';
 const name=src?.parts.map(x=>x.name).join(' + ');
 const change=k=>v=>setForm(prev=>({...prev,[k]:v}));
 const stock=src?.parts[0];
 const alt=manual?'Your cost':stock?stock.seller:'No verified lot';
 return <details className="supRow">
   <summary>
     <span className="supItem"><span className="supRank">{i+1}</span><span><b dir="auto">{p.title}</b><small>{p.store} · {mad(p.price)}</small></span></span>
     <span className="supSource"><b>{alt}</b><small>{manual?'Landed cost entered':lot?(lot.kits+' '+(src.parts.length>1?'kits':'units')+' · '+mad(lot.matchedUnit)+' each'):'See sourcing details'}</small></span>
     <span className="supValue"><small>Cash needed</small>{amount(est?.cash)}</span>
     <span className="supValue"><small>Test price</small>{amount(est?.price)}</span>
     <span className={'supValue '+resultTone(est?.net)}><small>Net / request</small>{amount(est?.net)}</span>
     <span className={'supValue '+resultTone(est?.down)}><small>Downside</small>{amount(est?.down)}</span>
     <ChevronDown className="supArrow" size={17} aria-hidden="true"/>
   </summary>
   <div className="supDetail">
    <div>
     <h4>Wholesale alternative</h4>
     <p>Match by type only. Check the model, materials, quantity, sizes and resale price.</p>
     {['Skincare','Makeup'].includes(p.category)&&<p className="supWarning">Different formula or brand. Confirm authenticity, ingredients and shade or SPF before considering a sale.</p>}
     {src?.parts.map(part=><div className="supOffer" key={part.sku}>
       <Source href={part.url}>{part.name}</Source>
       <p>{part.seller} · {mad(part.unit)} × {part.min} minimum = <b>{mad(part.bulk)}</b>{part.sample!=null?' · Sample '+mad(part.sample):''}</p>
     </div>)}
     {lot&&<p><b>Minimum stock {mad(lot.bulk)}</b>{lot.freightFloor!=null?' · Freight starts at '+mad(lot.freightFloor):' · Freight unknown'}. Confirm the final fee.</p>}
     {lot?.idle>0&&<p>{lot.kits} complete kits. Extra parts worth {mad(lot.idle)} are charged to these kits. No resale value assumed.</p>}
     {src?.leads.map(l=><div className="supOffer" key={l.url}><Source href={l.url}>{l.seller} · {l.name}</Source>
       <p>{l.unit!=null?mad(l.unit)+' per unit. ':''}{l.note}</p></div>)}
     {src?.issues.map(x=><p key={x} className="supWarning">{x}</p>)}
     {!name&&src?.search.map(x=><p key={x.url}><Source href={x.url}>Search AliCasa · {x.label}</Source></p>)}
     <button className="link" onClick={()=>open(p.id)}>View original product</button>
    </div>
    <div>
     <h4>{status}</h4>
     <div className="supFields">
       <Input label="Test sale price" value={form.price} hint={String(est?.price??'DH')} change={change('price')}/>
       <Input label="Your landed cost" value={form.cost} hint={String(est?.unit??'DH')} change={change('cost')}/>
       {!manual&&<Input label="Freight for this lot" value={form.freight} hint={String(model.freight??'DH')} change={change('freight')}/>}
     </div>
     <p>Row edits are temporary.{p.savedUnit?' Using your saved cost unless overridden.':''} {manual?'Your landed cost replaces supplier cost and freight.':'Landed cost includes freight and any leftover stock.'}</p>
     {est?.belowFloor&&<p className="supWarning">Freight is below the supplier’s published starting fee.</p>}
     {est&&<>
       {est.comparison!=null?<p>Discounted shop price {mad(est.reference)}. One sample of each item plus starting delivery costs <b>{mad(est.comparison)}</b>. {est.limited?'We used this lower price for the forecast.':''}</p>:!manual&&<p className="supWarning">No public sample comparison. The shop price may be high for this alternative.</p>}
       {est.above&&<p className="supWarning">Your test price is above the public sample price with starting delivery. Check that buyers will pay the difference.</p>}
       <p>Landed cost <b>{mad(est.unit)}</b> per unit. Break-even sale price <b>{amount(est.breakEven)}</b>.</p>
       <dl className="supLedger">
        {[['Receipts after refunds',est.receipts],['Sold or damaged stock',-est.stock],['Delivery and returns',-est.courier],['Packing and handling',-est.overhead],['Ads',-est.ads],['Estimated net / request',est.net]].map(([k,v])=><div key={k}><dt>{k}</dt><dd>{mad(v)}</dd></div>)}
       </dl>
       <p>{est.beforeAds>0?'Break-even ad cost '+mad(est.beforeAds)+' per request.':'Loses money even before ads.'} {est.kept}% of requests end in a kept sale.</p>
       {est.stressAds!=null&&<p>{est.stressAds>0?'To break even in the downside case, keep base ads at or below '+mad(est.stressAds)+' per request, before the 20% increase.':'The downside case has no room for ad spend.'}</p>}
     </>}
     <Actual actual={p.actual}/>
     <button className="link" onClick={()=>lab(p.id)}>Open Morocco Lab for actual costs</button>
    </div>
   </div>
 </details>
}
export default function Suppliers({data}){
 const {top,sourcing}=data;
 const {say,refresh}=useApp();
 const [fields,set]=useState(sourcing.model);
 const [busy,wait]=useState(false);
 const model=Object.fromEntries(Object.keys(labels).map(k=>[k,num(fields[k])]));
 const valid=validModel(model);
 const priced=top.filter(p=>p.sourcing?.lot).length;
 const save=async reset=>{
  wait(true);
  try{
   await api('supplier-model',{method:'PUT',body:reset?{reset:true}:model});
   if(reset)set(sourcing.defaults);
   refresh();say(reset?'Using example costs':'Saved assumptions for future refreshes');
  }catch(e){say(e.message,true)}finally{wait(false)}
 };
 return <section className="supply" aria-label="Suppliers and profit">
   <div className="supHeader"><h3>Suppliers &amp; profit</h3><b>{priced} / {top.length} alternatives priced</b></div>
   <p>Wholesale alternatives, checked by product type. These are estimates per valid order request, including failed deliveries. Open a row for supplier links and actual results.</p>
   <p>For alternatives, we test the lower of the discounted shop price and the public sample price with starting delivery, when available. Open a row to try your own delivered price.</p>
   <p>{sourcing.checkedAt&&'Checked '+new Date(sourcing.checkedAt).toLocaleString('en-GB')+' · '}All amounts in DH. Public prices expire after 24 hours.</p>
   {sourcing.message&&<p role="status" className="supWarning">{sourcing.message}</p>}
   {sourcing.issues.map((issue,i)=><p className="supWarning" key={i}>{issue}</p>)}
   <details className="supModel">
    <summary><Settings2 size={16} aria-hidden="true"/> Edit assumptions {valid&&<span> · {model.discount}% below retail · {model.paid}% paid · {model.refund}% refunded · {model.ads} DH ads</span>}</summary>
    <p>Starting figures are examples. Use your courier and ad costs. The paid delivery fee includes COD. The failed fee covers the full refused trip. Refunds are a share of paid deliveries and add a return fee. Damaged returns include refused and refunded parcels.</p>
    <div className="supFields">{Object.entries(labels).map(([key,label])=><Input key={key} label={label} value={fields[key]} change={v=>set(prev=>({...prev,[key]:v}))}/>)}</div>
    <div className="row"><button className="btn small" disabled={!valid||busy} onClick={()=>save(false)}>Save assumptions</button><button className="link" onClick={()=>save(true)} disabled={busy}>Restore examples</button></div>
    <p>Saved assumptions apply to every refresh. The original shop prices, your product costs and Morocco Lab studies stay separate. Taxes, samples, unsold complete units and fixed costs are excluded from forecasts.</p>
   </details>
   {!valid&&<p className="supWarning">Use non-negative amounts and percentages up to 100. The discount must be under 100%.</p>}
   <div className="supTitles"><span>Shop product</span><span>Supplier · minimum</span><span>Cash needed</span><span>Test price</span><span>Net / request</span><span>Downside</span></div>
   {top.map((p,i)=><SupplierRow p={p} key={p.id} i={i} model={model}/>)}
   <p>Cash includes the minimum order and estimated freight. Downside lowers shipping and payment rates by 10 percentage points each and raises ad costs by 20%. Sales at these prices are unproven.</p>
 </section>
}
