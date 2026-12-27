import {spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

export function due(now,previous){
  return now.getUTCHours()>=6 && now.toISOString().slice(0,10)!==previous;
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const secret=randomBytes(32).toString('hex');
  const server=spawn(process.execPath,['node_modules/next/dist/bin/next','dev','--webpack','-H','127.0.0.1','-p','3147'],{
    stdio:'inherit',env:{...process.env,CRON_SECRET:secret}});
  server.on('exit',code=>process.exit(code??1));
  const marker='.data/local-refresh-day';
  let previous='';
  try{previous=readFileSync(marker,'utf8')}catch(e){if(e.code!=='ENOENT')throw e}
  async function check(){
    const now=new Date();
    try{
      if(due(now,previous)){
        const res=await fetch('http://127.0.0.1:3147/api/cron',{
          redirect:'error',signal:AbortSignal.timeout(60000),headers:{authorization:'Bearer '+secret}});
        if(!res.ok||!(await res.json()).id)throw Error('No job started');
        previous=now.toISOString().slice(0,10);
        mkdirSync('.data',{recursive:true});
        writeFileSync(marker,previous);
        console.log('Daily refresh started.');
      }
    }catch{console.log('Daily refresh will retry in one minute.')}
    setTimeout(check,60000);
  }
  setTimeout(check,15000);
}
