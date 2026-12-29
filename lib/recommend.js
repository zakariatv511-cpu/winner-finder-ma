import {economics,adVerdict} from './score.js';
import {assess} from './market.js';

const floorMoney=value=>Math.floor(value*100+1e-7)/100;
const identity=title=>title.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'')
 .replace(/\b(black|noir[e]?|blanc[he]*|white|beige|rose|bleu[e]?|rouge|green|vert[e]?|brown|marron|pink|gris[e]?|camel|nude)\b/g,'')
 .replace(/[^\p{L}\p{N}]/gu,'');
const safeUrl=value=>{try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password}catch{return false}};

// Score evidence, never infer sales volumes or a supplier quote from a listed price.
export function recommend(rows,settings,fx,job){
 const counts={reviewed:rows.length,qualified:0};
 const current=job?.finished&&job.success>0;
 const ranked=new Set((job?.results||[]).filter(r=>r.status==='ok'&&r.ranked).map(r=>r.domain));
 const pool=[];
 for(const p of rows){
   if(p.stage==='rejected'||!p.kind||p.category==='Other'||!p.price_mad||p.price_mad<=0||
      !safeUrl(p.url)||!safeUrl(p.images?.[0])||!p.rank||p.rank>25||p.arrival)continue;
   const seen=Date.parse(p.last_seen);
   if(!Number.isFinite(seen)||Date.now()-seen>48*3600000)continue;
   if(current&&(!ranked.has(p.store)||seen<job.started-1000))continue;
   const checks=new Map(p.tests.map(t=>[t.id,t]));
   if(!['pass','warn'].includes(checks.get('risk')?.status)||checks.get('bestseller')?.status!=='pass')continue;
   if(p.checks?.supplier===false||p.checks?.need===false)continue;
   if(p.study){
     let status;
     try{status=assess(p.id,p.study).status}catch{continue}
     if(['STOP','PAUSE','INTEREST_ONLY','REPRICE'].includes(status))continue;
   }
   const price=p.sell_price!=null?p.sell_price*fx:p.price_mad;
   if(!(price>=settings.priceMin*fx-0.005&&price<=settings.priceMax*fx+0.005))continue;
   const product={...p,price:price/fx,sell_price:null};
   const e=economics(product,settings);
   if(!e||e.maxCost<=0||adVerdict(product,settings)?.verdict==='stop')continue;
   const cap=floorMoney(e.maxCost*fx);
   // Stress the paid-delivery rate by ten percentage points, holding shipping per parcel fixed.
   const lower=settings.deliveryRate-10;
   if(lower<=0)continue;
   const stress=floorMoney(economics(product,{...settings,deliveryRate:lower}).maxCost*fx);
   if(!(cap>0&&stress>0)||p.cost!=null&&p.cost*fx>stress+1e-7)continue;
   const reasons=['#'+p.rank+' on the shop’s best-seller list'];
   if(p.days>1)reasons.push('Top 25 on '+p.days+' of the last 7 days');
   if(p.prev_rank!=null&&p.prev_rank>p.rank)reasons.push('Up '+(p.prev_rank-p.rank)+' places since the previous scan day');
   if(p.localStores>1)reasons.push('Similar items ranked at '+p.localStores+' Moroccan shops');
   const warning=checks.get('risk').status==='warn'||['Skincare','Makeup'].includes(p.category);
   const flags=[];
   if(warning)flags.push('Check ingredients and claims');
   if(p.variants_count>10||p.category==='Fashion')flags.push('Check sizes and returns');
   if(p.weight_g>1200)flags.push('Check delivery surcharge');
   if(p.cost==null)flags.push('Supplier quote missing');
   const passed=p.tests.filter(t=>!t.id.startsWith('you-')&&t.status==='pass').length;
   const unknown=p.tests.filter(t=>t.status==='unknown').length;
   pool.push({id:p.id,title:p.title,image:p.images[0],store:p.store,category:p.category,kind:p.kind,
     score:p.score,price,cap,stress,lower,reasons,flags,passed,unknown,seen:p.last_seen,rank:p.rank,
     priority:p.score+Math.min(6,(p.days||1)*2-2)+(p.localStores>1?4:0)-(warning?4:0)});
 }
 counts.qualified=pool.length;
 pool.sort((a,b)=>b.priority-a.priority||a.rank-b.rank||b.stress-a.stress||a.id.localeCompare(b.id));
 const top=[],seen=new Set(),images=new Set(),kinds=new Set();
 // First take the strongest item per category, then fill a second round.
 for(const limit of [1,2]){
   for(const p of pool){
     const key=identity(p.title)||p.title,photo=p.image.split('?')[0];
     if(seen.has(key)||images.has(photo)||kinds.has(p.kind))continue;
     if(top.filter(x=>x.category===p.category).length>=limit||top.filter(x=>x.store===p.store).length>=limit)continue;
     seen.add(key);images.add(photo);kinds.add(p.kind);top.push(p);
     if(top.length===10)break;
   }
   if(top.length===10)break;
 }
 return {top,counts};
}
