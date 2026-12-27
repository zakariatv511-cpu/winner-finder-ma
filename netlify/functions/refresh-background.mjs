import {cronAllowed} from '../../lib/auth.js';
import {claim} from '../../lib/dispatch.js';
import {execute} from '../../lib/refresh.js';

export default async function run(request){
 if(request.method!=='POST'||!cronAllowed(request)||!process.env.DATABASE_URL)return;
 const batch=await claim(await request.text());
 if(batch)await execute(batch);
}
