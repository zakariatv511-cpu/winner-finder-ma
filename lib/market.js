import {quickInputs} from './score.js';
import { decide, adSignals, benchmark, forecast, batchTotals } from './winner-ma.mjs';
import data from './morocco-2026.json' with { type: 'json' };

export const routes = data.routes;
export const research = data;
export const statuses = {
  HOLD:'Check evidence', REPRICE:'Reprice', INTEREST_ONLY:'Interest only',
  STOP:'Stop', PILOT:'Ready to test', INCOMPLETE:'Finish batches', WAIT_SETTLEMENT:'Wait for payout',
  SMALL_BATCH:'More shipments', PAUSE:'Pause', CHECK_MATCH:'Verify batches',
  VALIDATED_FOR_ROUTE:'Validated', EXPIRED:'Review dates'
};
export const drivers = {price:'Delivered price', goods:'Landed goods', pack:'Packing / parcel', fail:'Failed parcel cost',
  reserve:'Reserve / delivery',admin:'Handling / request',ad:'Ads / request',rate:'Shipped / requests %',del:'Paid / shipped %'};
export const totals = {req:'Valid requests',conf:'Confirmed',sent:'Shipped',paid:'Paid deliveries',refund:'Full refunds',
  cash:'Net receipts',stock:'Sold or lost stock',fees:'Courier fees',ads:'Ads',misc:'Other variable costs'};
export const proof = {stock:'Stock available',sample:'Sample inspected',terms:'Return terms clear',
  claims:'Claims checked',smallLot:'Starter lot confirmed',route:'Delivery fees verified'};
export const asOf = () => new Intl.DateTimeFormat('sv-SE',{timeZone:'Africa/Casablanca'}).format(new Date());
export const mad = n => (Number.isFinite(n) ? n.toLocaleString('en-GB',{minimumFractionDigits:2,maximumFractionDigits:2})+' DH' : '—');
export const fieldNumber = s => s==='' || s==null ? null : Number(s);
export const safeLink = url => {
  try { const u = new URL(url);return u.protocol==='https:' && !u.username && !u.password ? u.href : null; }
  catch { return null; }
};
export const localNames = {
 'satin bonnet':['bonnet satin','بوني ساتان','بوني','bonnet kbir'], 'hair brush':['brosse boucles','فرشاة الكيرلي','brosse','كيرلي'],
 'hair claw clip':['pince cheveux','بنس الشعر'], 'makeup bag':['trousse maquillage','تروس ماكياج'],
 'heatless curler':['boucles sans chaleur','كيرلي بلا حرارة'],necklace:['collier','سلسلة'],bracelet:['bracelet','سوار','غورميت'],
 ring:['bague','خاتم'], earrings:['boucles d’oreilles','حلق'], 'lip gloss':['gloss lèvres','غلوس'],
 sunscreen:['écran solaire','واقي الشمس'],'hair care':['soin cheveux','العناية بالشعر'],scrunchie:['chouchou','شوشو'],
 'tote bag':['sac cabas','صاك'], 'pajama set':['pyjama','بيجامة']
};
export function searchKinds(text){
 const k=text.toLowerCase().trim();
 return Object.keys(localNames).filter(key=>localNames[key].some(a=>a.toLowerCase().includes(k)));
}
export function shippingFor(s) {
 const route=routes.find(r=>r.city===s.city);
 return s.carrier==='custom'?s.quote:s.carrier==='livo'?route?.livoDestination??null:route?.mooviaFromCasa??null;
}
export function freshStudy(p,fx=10,settings) {
 const example=p.id==='research:curl-kit';
 const price=p.sell_price!=null?p.sell_price*fx:p.price_mad??(p.price==null?null:p.price*fx);
 return {
   city:'Casablanca',carrier:'moovia',origin:'Casablanca',quote:null,channel:'Instagram',audience:'Women 25–34',
   inputs:example?{...data.assumptions}:{...data.assumptions,price:price==null?null:+price.toFixed(2),goods:p.cost==null?null:+(p.cost*fx).toFixed(2),fail:null},
   ...(!example&&settings?{carrier:'custom',quote:+(settings.shippingCost*fx).toFixed(2),
     inputs:{...quickInputs(settings),fail:+(settings.shippingCost*fx).toFixed(2),price:price==null?null:+price.toFixed(2),goods:p.cost==null?null:+(p.cost*fx).toFixed(2)}}:{}),
   sellerUrl:'',lotCash:null,checks:{},interest:{contacts:null,optIns:null}, listings:[],ads:[],setup:null,
   batches:[{values:{}},{values:{}}],checked:false
 };
}
export const testIdentity=(id,s)=>JSON.stringify([id,s.city,s.origin,s.carrier,s.inputs.price,s.channel,s.audience]);
export function validateStudy(s) {
 const numeric=x=>x===null||x===undefined||(Number.isFinite(x)&&x>=0&&x<=1e9&&Math.abs(x*100-Math.round(x*100))<.0001);
 const str=(x,n=160)=>typeof x==='string'&&x.length<=n;
 const obj=x=>x && typeof x==='object'&&!Array.isArray(x);
 const validDate=x=>x==null||x===''||(str(x,10)&&/^\d{4}-\d\d-\d\d$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x);
 const check=(ok,msg)=>{if(!ok) throw Object.assign(new Error(msg),{status:400});};
 check(obj(s)&&JSON.stringify(s).length<=100000,'Study is missing or too large.');
 check(str(s.city)&&s.city.trim()&&(s.carrier==='custom'||routes.some(r=>r.city===s.city))&&['moovia','livo','custom'].includes(s.carrier)&&str(s.origin)&&s.origin.trim()&&
  (s.carrier!=='moovia'||s.origin==='Casablanca')&&str(s.channel)&&s.channel.trim()&&str(s.audience)&&s.audience.trim(),'Choose a route, channel and audience.');
 check(obj(s.inputs)&&obj(s.checks)&&obj(s.interest)&&Array.isArray(s.batches)&&s.batches.length===2&&
    Array.isArray(s.listings)&&Array.isArray(s.ads)&&s.listings.length<=100&&s.ads.length<=200,'Check study fields and row limits.');
 check([s.quote,s.lotCash,s.setup,...Object.keys(drivers).map(k=>s.inputs[k])].every(numeric)&&
   (s.inputs.rate??0)<=100&&(s.inputs.del??0)<=100,'Use positive amounts or zero and percentages up to 100.');
 check([s.interest.contacts,s.interest.optIns].every(x=>x==null||(numeric(x)&&Number.isInteger(x)))&&
   (s.interest.optIns??0)<=(s.interest.contacts??0),'Check the number of conversations and opt-ins.');
 check(validDate(s.checks.supplierDate)&&validDate(s.checks.carrierDate),'Use valid quote dates.');
 for(const key of Object.keys(proof)) check(s.checks[key]==null||typeof s.checks[key]==='boolean','Invalid checklist.');
 check(str(s.sellerUrl,2000)&&(!s.sellerUrl||safeLink(s.sellerUrl)),'Use an HTTPS supplier link.');
 if(s.wholesale!=null) check(obj(s.wholesale)&&validDate(s.wholesale.date)&&numeric(s.wholesale.unit)&&numeric(s.wholesale.bulk)&&numeric(s.wholesale.sample)&&Number.isInteger(s.wholesale.min),'Invalid supplier tier.');
 for (const x of [...s.listings,...s.ads]) {
   check(obj(x)&&str(x.sellerGroup)&&validDate(x.date)&&str(x.url,2000)&&(!x.url||safeLink(x.url)),'Use valid observation dates, seller names and HTTPS links.');
   check(x.city==null||str(x.city),'Invalid city.');
  check(numeric(x.item)&&numeric(x.home)&&(!x.city||x.city.trim()),'Check comparison amounts and destination.');
 }
 for(const a of s.ads)check(str(a.adId)&&['Meta','TikTok','Other'].includes(a.network),'Check ad ID and network.');
 for(const b of s.batches) {
  check(obj(b)&&obj(b.values)&&validDate(b.start)&&validDate(b.end)&&(b.id==null||str(b.id)),'Use valid batch IDs and dates.');
  check(Object.keys(totals).every((k,i)=>numeric(b.values[k])&&(i>4||b.values[k]==null||Number.isInteger(b.values[k]))),'Use whole order counts and valid amounts.');
 }
 return s;
}
export function assess(id,s,date=asOf()) {
 const shipping=shippingFor(s);
 const scope={city:s.city.trim()?s.city:"(choose a city)",asOf:date,variant:id,substitutes:['alternative']};
 const testKey=testIdentity(id,s);
 const listings=s.listings.map(x=>({...x,listing:x.url,variant:x.alternative?'alternative':id,country:'MA',currency:'MAD'}));
 const ads=s.ads.map(x=>({...x,variant:id,country:'MA'}));
 const hasBatches=s.batches.some(b=>b.start||b.end||b.id||b.settled||Object.values(b.values).some(x=>x!=null));
 const pilot=hasBatches?{version:'MA-2026-1',currency:'MAD',inputs:s.inputs,shipping,cityName:s.city,
   cohorts:{A:s.batches[0],B:s.batches[1]},setup:s.setup,checked:s.checked}:null;
 const out=decide({scope,listings,inputs:s.inputs,shipping,checks:s.checks,interest:s.interest,
   lotCash:s.lotCash,pilot,batches:s.batches,testKey});
 return {...out,signals:adSignals(ads,scope),comparison:benchmark(s.inputs,shipping,out.evidence),
   actuals:s.batches.map(batchTotals)};
}
export function action(result) {
 if(result.status==='HOLD')return 'Next check · '+result.gaps.slice(0,2).map(k=>proof[k]||k).join(' · ');
 if(result.status==='VALIDATED_FOR_ROUTE')return 'Both settled batches met the targets. Keep this route and price together.';
 if(result.status==='INTEREST_ONLY')return 'Check willingness to pay first. The downside scenario loses money or has no deliveries.';
 if(result.status==='REPRICE')return 'Change the price, sourcing or shipping cost before spending on ads.';
 if(result.status==='PILOT')return 'Start a capped pilot and record each shipment through payout.';
 return result.reason;
}
