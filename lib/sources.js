import { getPublic } from './net.js';
import { robotsAllows,crawlDelay } from './robots.js';
import {menOnly,classify} from './catalog.js';
import { decode, parseCollection, parseProductJs, presta, labelledCards, listedStock } from './parse.js';
import { getSetting,setSetting } from './db.js';

export const sources=[
 ['curla.ma','Curla','Hair · MA','woo'],
 ['www.zinabel.ma','Zinabel','Beauty · MA',null],
 ['www.hellobeautiful.ma','Hello Beautiful','Fashion · MA',null]
];
export function woo(text,domain){
 const list=JSON.parse(text);
 if(!Array.isArray(list))return [];
 const seen=new Set();
 return list.flatMap((p,index)=>{
   const amount=Number(p.prices?.price)/10**Number(p.prices?.currency_minor_unit);
   if(!p.id||seen.has(p.id)||!p.name||p.is_purchasable===false||p.is_in_stock===false||!(amount>0&&Number.isFinite(amount))||p.prices.currency_code!=='MAD')return [];
   try{
    const u=new URL(p.permalink);
    if(u.protocol!=='https:'||u.hostname.replace(/^www\./,'')!==domain.replace(/^www\./,''))return [];
    const images=[...new Set((p.images||[]).map(i=>i?.src).filter(src=>/^https:\/\//.test(src)))].slice(0,6);
    seen.add(p.id);
    return [{position:index+1,images,available:p.is_in_stock===true?true:undefined,variants_count:p.variations?.length||null,sid:'wc-'+p.id,title:decode(p.name),type:(p.categories||[]).map(c=>decode(c.name)).join(' · '),url:u.href,
      image:images[0]||null,price:amount,currency:'MAD'}];
   }catch{return []}
 });
}
export const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
// Keep the stored domain as the product ID prefix even when a brand moves.
const canonical={
 'mykitsch.com':'www.mykitsch.com','emijay.com':'www.emijay.com',
 'www.tartecosmetics.com':'tartecosmetics.com','www.adinasjewels.com':'www.adinaeden.com',
 'www.quayaustralia.com':'www.quay.com','www.slipsilk.com':'www.slip.com'
};
export const storefront=domain=>canonical[domain]||domain;
const baseHost=h=>h.replace(/^www\./,'');
const redirect=r=>[301,302,303,307,308].includes(r.status)&&r.location;
function destination(location,current) {
 const next=new URL(location,current);
 if(next.protocol!=='https:'||next.port||next.username||next.password||
    baseHost(next.hostname)!==baseHost(current.hostname))throw Error('Unverified shop redirect');
 return next;
}
export async function reader(domain,fetcher=getPublic,wait=sleep){
 const host=storefront(domain);
 if(/(^|\.)jumia\.ma$/i.test(host))throw Error('Jumia is link only');
 const keys=[...new Set([domain,host].map(h=>'rest:'+baseHost(h)))];
 const left=Math.max(...await Promise.all(keys.map(k=>getSetting(k,0))))-Date.now();
 const paused=waitMs=>Object.assign(Error('Store requested a break'),{waitMs});
 if(left>0)throw paused(left);
 async function pause(ms){
  for(const k of keys)await setSetting(k,Date.now()+ms);
  throw paused(ms);
 }
 async function read(url,accept){
   const r=await fetcher(url.href,{timeout:host==='sacstore.ma'?16000:8500,accept,redirects:false});
   if(r.status===429||r.retryAfter!=null)await pause(Math.max(60,r.retryAfter||60)*1000);
   if(r.status===403||r.status>=500)throw Error('Store unavailable ('+r.status+')');
   return r;
 }
 let origin='https://'+host;
 const policies=new Map();
 async function policy(site){
   if(policies.has(site))return policies.get(site);
   let url=new URL('/robots.txt',site);
   for(let hop=0;hop<3;hop++){
     const rb=await read(url,'text/plain');
     if(redirect(rb)){
       url=destination(rb.location,url);
       if(url.pathname!=='/robots.txt'||url.search)throw Error('Unexpected robots.txt redirect');
       await wait(1200);
       continue;
     }
     if((!rb.ok&&rb.status!==404)||(rb.ok&&/<(?:!doctype|html|body)\b/i.test(rb.text)))throw Error('Could not verify robots.txt ('+rb.status+')');
     const rules=rb.ok?rb.text:'';
     const info={rules,delay:crawlDelay(rules),origin:url.origin};
     policies.set(site,info);
     policies.set(url.origin,info);
     return info;
   }
   throw Error('Too many robots.txt redirects');
 }
 origin=(await policy(origin)).origin;
 return async path=>{
   let url=destination(path,new URL(origin));
   for(let i=0;i<4;i++){
     const {rules,delay,origin:target}=await policy(url.origin);
     if(url.origin!==target)return null;
     const rulePath=url.pathname+url.search;
     if(!robotsAllows(rules,rulePath,'winningproductfinder'))return null;
     if(delay>30000)await pause(delay);
     await wait(delay);
     const r=await read(url,rulePath.includes('wp-json')||rulePath.endsWith('.js')?'application/json':'text/html');
     if(!redirect(r))return r;
     const next=destination(r.location,url);
     if(next.origin!==url.origin)await wait(delay);
     url=next;
   }
   throw Error('Too many page redirects');
 };
}
// Only add these once. A removed or disabled source must stay that way.
export const localExpansion=[
 ['naturiam.ma','Naturiam','Hair · MA','best-sellers'],
 ['beautyforyou.ma','Beauty For You','Beauty · MA','best-sellers'],
 ['www.revolutionbeauty.co.ma','Revolution Beauty Maroc','Makeup · MA','meilleures-ventes'],
 ['felora.ma','Felora','Beauty · MA','bestsellers'],
 ['beautyvana.ma','Beautyvana','Beauty · MA','meilleures-ventes'],
 ['emabeauty.ma','EmaBeauty','Beauty · MA','best-sellers'],
 ['koreanbeauty.ma','Korean Beauty','Skincare · MA','meilleures-ventes'],
 ['vanorzo.ma','Vanorzo','Fashion · MA','meilleures-ventes'],
 ['www.bleather.ma','Bleather','Bags · MA','meilleures-ventes-sacs'],
 ['zabax.ma','Zabax','Fashion · MA','best-sellers'],
 ['oubi.ma','Oubi','Sportswear · MA','nouvelle-collection'],
 ['www.monshop.ma','Monshop','Fashion · MA','best-sellers-femme'],
 ['www.ladysecret.ma','LadySecret','Sleepwear · MA','arrivals'],
 ['lasprezzatura.ma','La Sprezzatura','Sleepwear · MA','arrivals'],
 ['partners.ma',"Partner’s",'Fashion · MA','arrivals'],
 ['kiki.ma','Kiki','Fashion · MA','arrivals'],
 ['lagazzila.ma','La Gazzila','Bags · MA','woo'],
 ['shbeauty.ma','S&H Beauty','Beauty · MA','woo'],
 ['sacstore.ma','SacStore','Bags · MA','woo']
];
export const moreLocal=[
 ['velora.ma','Velora','Sleepwear · MA','best-seller'],
 ['herscarf.ma','HerScarf','Accessories · MA','woo']
];
const routes={
 'www.rarebeauty.com':{best:'bestsellers'},
 'www.hellobeautiful.ma':{new:'new',onlyNew:true},
 'www.ladysecret.ma':{new:'nouveautes',best:'best-seller'},
 'lasprezzatura.ma':{new:'nouveautes'},
 'partners.ma':{new:'nouveaute'},
 'kiki.ma':{new:'ensemble'},
 'www.zinabel.ma':{path:'/meilleures-ventes'}
};
// Check one leading local product using the same robots policy and rate limits.
// An absent or unrelated document is not evidence of stock.
async function inspectOne(read,products,range){
 const p=products.find(p=>p.currency==='MAD'&&p.price>=range.min&&p.price<=range.max&&p.position<=25&&
   p.image&&/^\d+$/.test(p.sid)&&!menOnly(p.title,p.type,p.url)&&classify(p.title,p.type).kind&&
   /^\/products\/[^/]+$/.test(new URL(p.url).pathname));
 if(!p)return;
 const response=await read(new URL(p.url).pathname+'.js');
 if(!response?.ok||!response.text.trimStart().startsWith('{'))return;
 const data=JSON.parse(response.text);
 if(String(data.id)!==p.sid)return;
 const details=parseProductJs(data);
 const images=details.images.filter(u=>!u.startsWith('https://x.invalid/'));
 if(images.length)p.images=images;
 p.variants_count=details.variants_count;
 if(Number.isSafeInteger(details.weight_g)&&details.weight_g<1000000)p.weight_g=details.weight_g;
 if(typeof data.available==='boolean')p.available=data.available;
}
export async function collect(store,fetcher,wait,range){
 const read=await reader(store.domain,fetcher,wait);
 let best=[],arrivals=[],handle=store.handle;
 const route=routes[store.domain]||{};
 const issues=[],links=new Set();
 async function page(path,format='shopify',optional=false){
   const r=await read(path);
   if(!r){issues.push('robots.txt skipped '+path);return []}
   if(!r.ok){
     if(!optional||r.status!==404)issues.push('HTTP '+r.status+' '+path);
     return [];
   }
   if(format==='woo'){
     if(!r.text.trimStart().startsWith('['))return [];
     return woo(r.text,store.domain);
   }
   for(const host of linkedShops(r.text,store.domain))links.add(host);
   if(format==='presta')return presta(r.text,r.url);
   // Do not mistake a redirect to the homepage or a product for a collection.
   if(r.url&&!new URL(r.url).pathname.includes('/collections/'))return [];
   const cards=parseCollection(r.text,r.url);
   return cards.length||store.domain!=='zabax.ma'?cards:labelledCards(r.text,r.url);
 }
 const wc='/wp-json/wc/store/v1/products?orderby=';
 async function arrivalList(){
   if(handle==='woo')return page(wc+'date&order=desc','woo');
   for(const h of route.new?[route.new]:store.domain.endsWith('.ma')?['nouveautes','new-arrivals']:['new-arrivals','new-in']){
     const result=await page('/collections/'+h,'shopify',true);
     if(result.length)return result;
   }
   return [];
 }
 if(route.path){
   best=await page(route.path,'presta');
 }else{
   if(route.best)handle=route.best;
   if(route.onlyNew)handle='arrivals';
   if(handle!=='woo'&&handle!=='arrivals'){
     for(const h of route.best?[route.best]:handle?[handle]:['best-sellers','meilleures-ventes','bestsellers','best-selling','best-seller']){
       best=await page('/collections/'+h);
       if(best.length){handle=h;break}
     }
   }
   if(!best.length&&(!handle||handle==='woo')){
     best=await page(wc+'popularity&order=desc','woo');
     if(best.length)handle='woo';
   }
   try{arrivals=await arrivalList()}
   catch(e){
     if(!best.length)throw e;
     issues.push(e.waitMs?'Arrivals paused by store until '+new Date(Date.now()+e.waitMs).toISOString():'Arrivals skipped · '+e.message.slice(0,90));
   }
 }
 if(range&&store.domain.endsWith('.ma')&&best.length&&handle!=='woo'&&!route.path&&!issues.length){
   try{await inspectOne(read,best,range)}
   catch(e){issues.push(e.waitMs?'Details paused by store until '+new Date(Date.now()+e.waitMs).toISOString():'Details skipped · '+e.message.slice(0,90))}
 }
 const known=new Set(best.map(x=>x.sid));
 if(!best.length&&!arrivals.length&&!issues.length)issues.push('No readable products on the public list');
 return {best,handle,issues,links:[...links],arrivals:arrivals.filter(x=>!known.has(x.sid))};
}
// Use only explicit Moroccan storefront links in the pages we already read.
export function linkedShops(html,source){
 const shops=new Set();
 if(!source.endsWith('.ma'))return [];
 for(const m of html.matchAll(/<a\b[^>]*?\shref\s*=\s*["']https:\/\/((?:www\.)?[a-z0-9][a-z0-9-]{0,61}\.ma)\/(?:collections|products|produit|boutique|shop)(?:[/?#"'])/gi)){
   const host=m[1].toLowerCase(),base=host.replace(/^www\./,'');
   if(base!==source.replace(/^www\./,'')&&base!=='jumia.ma')shops.add(host);
   if(shops.size>=10)break;
 }
 return [...shops];
}

// Recheck only the current finalists whose stock is unknown. Limit to one
// page per shop per pass and never retry a pause or failed read in this job.
export async function verifyFinalists(job,rows,rank,fetcher,wait){
 const checked=new Set(job.results.flatMap(r=>r.stock||[]).map(x=>x.id));
 const products=new Map(rows.map(p=>[p.id,p]));
 const tried=new Set();
 for(let pass=0;pass<2&&Date.now()-job.started<185000;pass++){
   const todo=[];
   const shops=new Set();
   for(const item of rank()){
     const p=products.get(item.id);
     const result=job.results.find(r=>r.domain===p?.store);
     if(!p||!p.store.endsWith('.ma')||checked.has(p.id)||tried.has(p.id)||shops.has(p.store)||
        !result?.ranked||result.status!=='ok'||result.issues?.length)continue;
     shops.add(p.store);tried.add(p.id);
     todo.push({p,result});
   }
   if(!todo.length)break;
   async function worker(){
     while(todo.length&&Date.now()-job.started<185000){
       const {p,result}=todo.shift();
       try{
         const u=new URL(p.url);
         if(baseHost(u.hostname)!==baseHost(p.store)||u.protocol!=='https:'||u.port||u.username||u.password)continue;
         const read=await reader(p.store,fetcher,wait);
         const r=await read(u.pathname+u.search);
         if(!r){(result.issues??=[]).push('robots.txt skipped stock check');continue}
         const available=[404,410].includes(r.status)?false:r.ok?listedStock(r.text,p.url,p.price_mad):undefined;
         if(typeof available==='boolean'){
           (result.stock??=[]).push({id:p.id,available});
           checked.add(p.id);
         }
       }catch(e){
         (result.issues??=[]).push(e.waitMs?'Stock check paused until '+new Date(Date.now()+e.waitMs).toISOString():'Stock check skipped · '+e.message.slice(0,90));
       }
     }
   }
   await Promise.all(Array.from({length:4},worker));
 }
}
