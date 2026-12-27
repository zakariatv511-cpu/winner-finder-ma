import {cp,mkdtemp} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {PGlite} from '@electric-sql/pglite';
import {Client} from '@neondatabase/serverless';
import {SCHEMA} from './lib/db.js';
import {backup} from './backup.mjs';

const tables=['stores','products','snapshots','searches','settings'];

export async function transfer(src,dest){
 // Upgrade only the disposable working copy of the verified backup.
 for(const sql of SCHEMA)await src.query(sql);
 await dest.query('BEGIN');
 try{
  await dest.query('SET LOCAL search_path TO public');
  const existing=await dest.query("SELECT 1 FROM information_schema.tables WHERE table_schema='public' LIMIT 1");
  if(existing.rows.length)throw Error('Destination is not empty');
  const counts={};
  for(const sql of SCHEMA)await dest.query(sql.replace('CREATE TABLE IF NOT EXISTS','CREATE TABLE'));
  for(const name of tables){
   const filter=name==='settings'?" WHERE key <> 'login_fails'":'';
   const {rows:[{n}]}=await src.query('SELECT count(*)::int AS n FROM '+name+filter);
   counts[name]=n;
   const order=name==='snapshots'?'product_id,day':({stores:'domain',products:'id',settings:'key',searches:'keyword'})[name];
   for(let i=0;i<n;i+=100){
    const {rows}=await src.query('SELECT row_to_json(t)::text AS payload FROM '+name+' t'+filter+' ORDER BY '+order+' LIMIT 100 OFFSET $1',[i]);
    const json='['+rows.map(x=>x.payload).join(',')+']';
    await dest.query('INSERT INTO '+name+' SELECT * FROM jsonb_populate_recordset(NULL::'+name+',$1::jsonb)',[json]);
   }
   const check=await dest.query('SELECT count(*)::int AS n FROM '+name);
   if(check.rows[0].n!==n)throw Error('Count mismatch');
  }
  if(!counts.products)throw Error('No saved products');
  await dest.query('COMMIT');
  return counts;
 }catch(error){
  await dest.query('ROLLBACK');
  throw error;
 }
}

async function main(){
 if(process.argv[2]!=='--offline'||process.env.PGLITE_DIR)throw Error();
 const connectionString=process.env.DATABASE_URL;
 const url=new URL(connectionString);
 if(!['postgres:','postgresql:'].includes(url.protocol)||!url.hostname.endsWith('.neon.tech')||!url.password)throw Error();
 const root=resolve('.data');
 const saved=await backup(root);
 console.log('Verified backup kept at',saved);
 const work=await mkdtemp(join(root,'transfer-'));
 await cp(saved,join(work,'db'),{recursive:true});
 const src=new PGlite(join(work,'db'));
 const dest=new Client({connectionString});
 try{
   await dest.connect();
   console.log('Verified row counts',await transfer(src,dest));
 }finally{await src.close();await dest.end()}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 main().catch(e=>{
   console.error(e.message==='Destination is not empty'?'Stopped. Use an empty Neon database.':'Transfer could not be confirmed. Check the local database, private Neon settings and destination before retrying.');
   process.exitCode=1;
 });
}
