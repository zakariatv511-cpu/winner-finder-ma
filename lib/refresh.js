import {randomUUID} from 'node:crypto';
import {q,getSetting,setSetting} from './db.js';
import {scanStore,rescore,loadSettings,rates} from './scan.js';
import {sources,localExpansion,moreLocal,verifyFinalists} from './sources.js';
import {recommend} from './recommend.js';
import {sourceTop} from './suppliers.js';
import {defaultModel,roundDH,settledProfit,validModel} from './supplier-math.js';
import {asOf} from './market.js';

export async function addSources(){
 for(const [key,shops] of [['sources-v2',sources],['sources-v3',localExpansion],['sources-v4',moreLocal]]){
   if(await getSetting(key))continue;
   const list=shops.map(([domain,name,niche,handle])=>({domain,name,niche,handle}));
   await q(`INSERT INTO stores(domain,name,niche,handle)
     SELECT x.* FROM jsonb_to_recordset($1::jsonb) AS x(domain text,name text,niche text,handle text)
     WHERE NOT EXISTS (SELECT 1 FROM stores s WHERE regexp_replace(s.domain,'^www[.]','')=regexp_replace(x.domain,'^www[.]',''))
     ON CONFLICT DO NOTHING`,[JSON.stringify(list)]);
   await setSetting(key,true);
 }

}

const key='refresh-v2';
export async function progress(){
 const job=await getSetting(key);
 if(job?.running && Date.now()-job.started>300000)return {...job,running:false,error:'Interrupted. Refresh to retry.'};
 return job;
}
export async function begin(trigger='manual'){
 await addSources();
 const stores=await q("SELECT domain FROM stores WHERE enabled ORDER BY (domain LIKE '%.ma') DESC,last_try_at NULLS FIRST,domain");
 const job={id:randomUUID(),trigger,running:true,started:Date.now(),total:stores.length,results:[],found:0};
 const rows=await q(`INSERT INTO settings(key,value) VALUES ($1,$2::jsonb)
   ON CONFLICT(key) DO UPDATE SET value=excluded.value
   WHERE settings.value->>'running'='false' OR (settings.value->>'started')::bigint<$3
   RETURNING key`,[key,JSON.stringify(job),job.started-300000]);
 return rows.length?{job,stores}:null;
}
export function changes(before,after,results){
 const ok=new Set(results.filter(x=>x.status==='ok'&&x.ranked).map(x=>x.domain));
 const old=new Map(before.map(x=>[x.id,x]));
 return after.flatMap(p=>{
   const prior=old.get(p.id);
   if(p.stage==='rejected'||!results.some(r=>r.domain===p.store&&r.status==='ok'))return [];
   let change;
   if(!prior)change='new';
   else if(!ok.has(p.store))return [];
   else if(prior.rank!=null&&p.rank==null)change='gone';
   else if(p.rank==null||prior.rank===p.rank)return [];
   else change=prior.rank==null?'new':prior.rank>p.rank?'rising':'falling';
   return [{id:p.id,title:p.title,change,from:prior?.rank??null,to:p.rank}];
 });
}
const ranks=()=>q('SELECT id,store,stage,title,rank FROM products WHERE store IS NOT NULL');
export async function execute({job,stores},scan=scanStore,source=scan===scanStore?sourceTop:null){
 const persist=()=>q("UPDATE settings SET value=$2::jsonb WHERE key=$1 AND value->>'id'=$3",[key,JSON.stringify(job),job.id]);
 try{
   const before=await ranks();
   const fx=(await rates()).MAD||10,s=await loadSettings();
   const range={min:s.priceMin*fx-.005,max:s.priceMax*fx+.005};
   const todo=[...stores];
   async function worker(){
    while(todo.length){
     const {domain}=todo.shift();
     let result;
     if(Date.now()-job.started>220000)result={domain,status:'Time limit. Will retry on the next refresh.'};
     else try{ result=await scan(domain,{batch:true,range}); }
     catch{result={domain,status:'Store failed'};}
     job.results.push({...result,at:Date.now()});
     job.found+=result.found||0;
     await persist();
    }
   }
   await Promise.all(Array.from({length:6},worker));
   // Bound discovery to one hop and two new hosts per run. Never re-enable a disabled shop.
   const links=new Set(job.results.flatMap(r=>r.links||[]));
   job.discovered=[];
   for(const host of links){
     if(job.discovered.length>=2||Date.now()-job.started>180000)break;
     const base=host.replace(/^www\./,'');
     const added=await q(`INSERT INTO stores(domain,name,niche)
       SELECT $1,$1,'Linked shop · MA' WHERE NOT EXISTS
       (SELECT 1 FROM stores WHERE domain IN ($2,$3)) ON CONFLICT DO NOTHING RETURNING domain`,
       [host,base,'www.'+base]);
     if(added.length){job.discovered.push(host);todo.push({domain:host});job.total++}
   }
   if(todo.length)await Promise.all([worker(),worker()]);
   await rescore();
   const diff=changes(before,await ranks(),job.results);
   await setSetting('changes:'+job.id,diff);
   job.success=job.results.filter(r=>r.status==='ok').length;
   if(job.success&&source){
     const rows=await candidates();
     const rank=()=>recommend(rows,s,fx,{...job,finished:Date.now()}).top;
     if(scan===scanStore&&Date.now()-job.started<185000)await verifyFinalists(job,rows,rank);
     const finalists=rank();
     const progress=async(done,total)=>{
       job.suppliers={done,total};
       await persist();
     };
     try{
       await progress(0,finalists.length);
       const data=await source(finalists,{deadline:job.started+236000,progress});
       await setSetting('supplier-scan:'+job.id,data);
       job.suppliers={done:data.lines.length,total:finalists.length,priced:data.lines.filter(l=>l.lot).length};
     }catch{
       job.suppliers={error:'Supplier check interrupted. No earlier prices were reused.'};
     }
   }
   if(!job.success)job.error='No shop returned products. Previous results kept.';
 }catch{job.error='Refresh interrupted. Retry to check the remaining stores.';}
 job.running=false;
 job.finished=Date.now();
 await setSetting('history:'+job.id,job);
 await persist();
 return job;
}
async function candidates(){
 return q(`SELECT p.id,p.store,p.title,p.type,p.url,p.category,p.kind,p.images,p.price_mad,p.sell_price,p.cost,
   p.tests,p.stage,p.checks,p.ad,p.study,p.score,p.rank,p.prev_rank,p.arrival,p.last_seen,p.weight_g,p.variants_count,
   (SELECT count(*)::int FROM snapshots d WHERE d.product_id=p.id AND d.day>=current_date-6 AND d.day<=current_date AND d.rank BETWEEN 1 AND 25) days
  FROM products p JOIN stores s ON s.domain=p.store
  WHERE s.enabled AND stage<>'rejected' AND p.price_mad>0 AND p.last_seen>=now()-interval '48 hours'
    AND p.rank BETWEEN 1 AND 25 AND NOT p.arrival`);
}
const modelKey='supplier-model-v1';
export async function saveModel(body){
 if(body?.reset===true){await setSetting(modelKey,null);return {reset:true}}
 const keys=Object.keys(defaultModel({shippingCost:0,deliveryRate:0},1));
 const model=Object.fromEntries(keys.map(k=>[k,body?.[k]]));
 if(!validModel(model))throw Object.assign(Error('Check the numbers and percentages.'),{status:400});
 await setSetting(modelKey,model);
 return model;
}

export async function picks(){
 const job=await progress();
 const s=await loadSettings(),fx=(await rates()).MAD||10;
 const rows=await candidates();
 const {top,counts}=recommend(rows,s,fx,job);
 const [diff,offers,saved]=await Promise.all([
   job?.finished?getSetting('changes:'+job.id,[]):[],
   job?.finished&&job.success&&job.suppliers&&!job.suppliers.error?getSetting('supplier-scan:'+job.id):null,
   getSetting(modelKey)
 ]);
 const defaults=defaultModel(s,fx);
 const model=validModel(saved)?saved:defaults;
 const fresh=offers?.checkedAt>=Date.now()-86400000&&offers.checkedAt<=Date.now();
 for(const p of top){
   const original=rows.find(r=>r.id===p.id);
   p.actual=settledProfit(original);
   p.sourcing=fresh?offers.lines.find(r=>r.id===p.id&&r.kind===p.kind&&r.title===p.title)??null:null;
   p.savedUnit=original.cost>0?roundDH(original.cost*fx):null;
   p.savedPrice=original.sell_price>0?roundDH(original.sell_price*fx):null;
 }
 const sourcing={model,defaults,checkedAt:offers?.checkedAt,issues:offers?.issues??[],
   message:job?.suppliers?.error||(!fresh?(job?.running?'Searching suppliers…':'Refresh to get current supplier prices.'):null)};
 return {top,counts,sourcing,goal:s.minProfit*fx,rate:s.deliveryRate,job,changes:diff,today:asOf()};
}
