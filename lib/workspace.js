import {q,getSetting,setSetting} from './db.js';
import {rates,rescore,fail} from './scan.js';
import {classify,LOCAL_STORES} from './catalog.js';
import {validateStudy,assess,asOf,action,research} from './market.js';
import snapshot from './local-snapshot.json' with { type:'json' };

// A dated starting collection, never represented as a fresh live scan.
async function seed() {
 if(await getSetting('ma-v1'))return;
 const fx=(await rates()).MAD || 10;
 const rows=snapshot.map(p=>({id:p.domain+':'+p.sid,store:p.domain,title:p.title,type:p.type,
   ...classify(p.title,p.type),url:p.url,images:[p.image],price:p.price/fx,price_mad:p.price,rank:p.rank}));
 rows.push({id:'research:curl-kit',store:null,title:'Curl brush + tie-band satin bonnet',
  type:'Offer idea',category:'Hair',kind:'satin bonnet',url:research.parts[1].url,
  images:['https://alicasa.ma/public/uploads/ac-img/1000/cd5a3a0f858dd72539cda4c6ea15aecd.webp',
   'https://alicasa.ma/public/uploads/ac-img/1000/eb74947bb96e2e0a44c1edb5639b6dca.webp'],price:129/fx,price_mad:129,rank:null});
 await q(`INSERT INTO stores(domain,name,niche,handle,currency)
  SELECT x.*, 'MAD' FROM jsonb_to_recordset($1::jsonb) x(domain text,name text,niche text,handle text)
  ON CONFLICT (domain) DO NOTHING`,[JSON.stringify(LOCAL_STORES.map(([domain,name,niche,handle])=>({domain,name,niche,handle})))]);
 await q(`INSERT INTO products(id,store,title,type,category,kind,url,images,price,price_mad,rank,rank_day,first_seen,last_seen)
 SELECT x.*,$2::date,$2::date,$2::date FROM jsonb_to_recordset($1::jsonb)
 AS x(id text,store text,title text,type text,category text,kind text,url text,images jsonb,price float8,price_mad float8,rank int)
 ON CONFLICT(id) DO NOTHING`,[JSON.stringify(rows),research.asOf]);
 await q(`INSERT INTO snapshots SELECT id,rank_day,rank,price FROM products WHERE rank IS NOT NULL
  AND rank_day=$1::date AND store=ANY($2::text[]) ON CONFLICT DO NOTHING`,[research.asOf,LOCAL_STORES.map(s=>s[0])]);
 // Earlier aggregate order counts have no delivery/settlement history.
 await q("UPDATE products SET stage='testing' WHERE stage='winner' AND study IS NULL");
 await q("UPDATE products SET demand=NULL WHERE demand IS NOT NULL");
 await rescore();
 await setSetting('ma-v1',true);
}

let ready,day;
export async function prepare() {
 ready??=seed().catch(e=>{ready=null;throw e;});
 await ready;
 const today=asOf();
 if(day!==today){
  const old=await q("SELECT id,study,study_rev FROM products WHERE stage='winner'");
  for(const p of old) if(!p.study||assess(p.id,p.study,today).status!=='VALIDATED_FOR_ROUTE')
   await q("UPDATE products SET stage='testing' WHERE id=$1 AND study_rev=$2 AND stage='winner'",[p.id,p.study_rev]);
  day=today;
 }
}

export async function saveStudy({id,study,revision}) {
 if(typeof id!=='string'||!Number.isInteger(revision))throw fail('Missing product or revision.');
 const s=validateStudy(study);
 const result=assess(id,s);
 const next=result.status==='VALIDATED_FOR_ROUTE'?'winner':s.batches.some(b=>b.start||b.id)?'testing':'shortlist';
 const [p]=await q(`UPDATE products SET study=$2::jsonb, study_rev=study_rev+1, stage=$3
   WHERE id=$1 AND study_rev=$4 RETURNING id,stage,study,study_rev`,[id,JSON.stringify(s),next,revision]);
 if(!p)throw fail('The product changed in another tab. Reopen it before saving.',409);
 return {...p,result};
}
export async function brief(){
 const rows=await q(`SELECT id,title,images,stage,study FROM products WHERE study IS NOT NULL AND stage <> 'rejected'`);
 const priority=['VALIDATED_FOR_ROUTE','PILOT','WAIT_SETTLEMENT','CHECK_MATCH','SMALL_BATCH','INCOMPLETE','INTEREST_ONLY','HOLD','REPRICE','PAUSE','EXPIRED'];
 const today=asOf();
 return rows.map(({study,...p})=>{
   const r=assess(p.id,study,today);
   return {...p,city:study.city,channel:study.channel,price:study.inputs.price,status:r.status,
    action:action(r),base:r.forecast?.net??null,down:r.forecast?.down??null,lotCash:study.lotCash,
    ads:r.signals.ads||[],sellers:r.signals.sellers,comparisons:r.evidence?.independent??0};
 }).sort((a,b)=>priority.indexOf(a.status)-priority.indexOf(b.status)||
   (b.down??-Infinity)-(a.down??-Infinity)||(a.lotCash??Infinity)-(b.lotCash??Infinity)||a.id.localeCompare(b.id));
}
