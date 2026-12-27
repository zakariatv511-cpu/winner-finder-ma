import {q} from './db.js';

export async function sendJob(path,id,send=fetch){
 const url=new URL(process.env.URL);
 if(url.protocol!=='https:'||!process.env.CRON_SECRET)throw Error('Check schedule configuration');
 const res=await send(new URL(path,url.origin),{
   method:id?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(20000),
   headers:{authorization:'Bearer '+process.env.CRON_SECRET},
   body:id
 });
 if(id?res.status!==202:!res.ok)throw Error('Refresh unavailable');
}

export async function enqueue(job,send){
 try{await sendJob('/.netlify/functions/refresh-background',job.id,send)}
 catch{
  await q(`UPDATE settings SET value=value||$2::jsonb WHERE key='refresh-v2'
   AND value->>'id'=$1 AND value->>'running'='true' AND NOT (value ? 'claimed')`,
   [job.id,JSON.stringify({running:false,finished:Date.now(),error:'Background job unavailable. Check hosting settings.'})]);
  throw Object.assign(Error('Background job unavailable.'),{status:503});
 }
}
export async function claim(id){
 const [row]=await q(`UPDATE settings SET value=value||'{"claimed":true}'::jsonb
   WHERE key='refresh-v2' AND value->>'id'=$1 AND value->>'running'='true'
   AND NOT (value ? 'claimed') AND (value->>'started')::bigint>$2 RETURNING value`,[id,Date.now()-300000]);
 if(!row)return null;
 const stores=await q("SELECT domain FROM stores WHERE enabled ORDER BY (domain LIKE '%.ma') DESC,last_try_at NULLS FIRST,domain");
 return {job:{...row.value,total:stores.length},stores};
}
