import {randomUUID} from 'node:crypto';
import {q,getSetting,setSetting} from './db.js';
import {scanStore,rescore,loadSettings,rates} from './scan.js';
import {sources,localExpansion} from './sources.js';
import {economics} from './score.js';
import {asOf} from './market.js';

export async function addSources(){
 for(const [key,shops] of [['sources-v2',sources],['sources-v3',localExpansion]]){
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
export async function execute({job,stores},scan=scanStore){
 const persist=()=>q("UPDATE settings SET value=$2::jsonb WHERE key=$1 AND value->>'id'=$3",[key,JSON.stringify(job),job.id]);
 try{
   const before=await ranks();
   await rates();
   const todo=[...stores];
   async function worker(){
    while(todo.length){
     const {domain}=todo.shift();
     let result;
     if(Date.now()-job.started>220000)result={domain,status:'Time limit. Will retry on the next refresh.'};
     else try{ result=await scan(domain,{batch:true}); }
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
   if(!job.success)job.error='No shop returned products. Previous results kept.';
 }catch{job.error='Refresh interrupted. Retry to check the remaining stores.';}
 job.running=false;
 job.finished=Date.now();
 await setSetting('history:'+job.id,job);
 await persist();
 return job;
}
export async function picks(){
 const job=await progress();
 const s=await loadSettings(),fx=(await rates()).MAD||10;
 const rows=await q(`SELECT p.id,p.title,p.images,p.price,p.price_mad,p.sell_price,p.cost,p.tests,p.score,p.rank,p.last_seen,p.store
  FROM products p JOIN stores s ON s.domain=p.store
  WHERE s.enabled AND stage<>'rejected' AND p.category<>'Other' AND jsonb_array_length(images)>0
   AND (rank IS NOT NULL OR arrival AND last_seen>=now()-interval '24 hours') AND p.last_seen>=now()-interval '7 days'
  ORDER BY (price_mad IS NOT NULL) DESC,score DESC,confidence DESC,rank NULLS LAST,id`);
 const top=[];
 for(const p of rows){
   if(p.tests.some(t=>t.id==='risk'&&t.status==='fail'))continue;
   const price=p.sell_price!=null?p.sell_price*fx:p.price_mad??p.price*fx;
   const e=economics({...p,price:price/fx,sell_price:null},s);
   if(!e||e.maxCost<=0||p.cost!=null&&p.cost>e.maxCost)continue;
   const reasons=p.tests.filter(t=>t.status==='pass'&& !['risk','profit','price'].includes(t.id)).map(t=>t.why);
   if(!reasons.length)reasons.push(p.rank?'Store position #'+p.rank:'Recently listed');
   top.push({id:p.id,title:p.title,image:p.images[0],store:p.store,score:p.score,price,
     cap:Math.floor(e.maxCost*fx*100+1e-7)/100,reasons:reasons.slice(0,3),seen:p.last_seen});
   if(top.length===10)break;
 }
 const diff=job?.finished?await getSetting('changes:'+job.id,[]):[];
 return {top,job,changes:diff,today:asOf()};
}
