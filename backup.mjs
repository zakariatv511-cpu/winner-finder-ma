import {mkdir,readFile,writeFile,readdir,realpath} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';

// Run with the local app closed. Never open or modify the source database.
export async function backup(root){
 const source=await realpath(join(root,'db'));
 if(source!==await realpath(root).then(dir=>join(dir,'db')))throw Error('Unexpected database location');
 await readFile(join(source,'PG_VERSION'));
 const dest=join(root,'backup-'+Date.now());
 await mkdir(dest,{mode:0o700});
 const manifest=[];
 async function copy(folder){
   for(const f of await readdir(join(source,folder),{withFileTypes:true})){
     const name=join(folder,f.name),out=join(dest,name);
     if(f.isDirectory()){await mkdir(out);await copy(name);continue}
     if(!f.isFile())throw Error('Unexpected file type');
     const data=await readFile(join(source,name));
     await writeFile(out,data,{flag:'wx',mode:0o600});
     manifest.push([name,createHash('sha256').update(data).digest('hex')]);
   }
 }
 await copy('');
 for(const [name,hash] of manifest){
   for(const dir of [dest,source]){
     if(createHash('sha256').update(await readFile(join(dir,name))).digest('hex')!==hash)throw Error('Backup verification failed');
   }
 }
 await writeFile(dest+'.json',JSON.stringify(manifest),{flag:'wx',mode:0o600});
 return dest;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 if(process.argv[2]!=='--offline'||process.env.PGLITE_DIR||process.env.DATABASE_URL||process.env.POSTGRES_URL)
   throw Error('For the default local database only. Close Winner Finder and run node backup.mjs --offline');
 console.log('Verified local file copy:',await backup(resolve('.data')));
}
