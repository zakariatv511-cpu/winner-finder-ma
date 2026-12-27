// Open only this local app once its development server is listening.
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
if(process.platform==='win32'){
  const url='http://127.0.0.1:3147';
  for(let i=0;i<45;i++){
    await delay(1000);
    try{
      const response=await fetch(url,{signal:AbortSignal.timeout(5000),redirect:'error'});
      if(response.ok&&(await response.text()).includes('Winner Finder')){
        spawn('cmd.exe',['/c','start','',url],{stdio:'ignore',windowsHide:true}).unref();
        break;
      }
    }catch{ /* The first development build may still be compiling. */ }
  }
}
