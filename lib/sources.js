import { getPublic } from './net.js';
import { robotsAllows } from './robots.js';
import { decode, parseCollection } from './parse.js';
import { getSetting,setSetting } from './db.js';

export const sources=[
 ['curla.ma','Curla','Hair · MA','woo'],
 ['www.zinabel.ma','Zinabel','Beauty · MA',null],
 ['www.hellobeautiful.ma','Hello Beautiful','Fashion · MA',null]
];
export function woo(text,domain){
 const list=JSON.parse(text);
 if(!Array.isArray(list))return [];
 return list.flatMap(p=>{
   const amount=Number(p.prices?.price)/10**Number(p.prices?.currency_minor_unit);
   if(!p.id||!p.name||p.is_in_stock===false||!(amount>0&&Number.isFinite(amount))||p.prices.currency_code!=='MAD')return [];
   try{
    const u=new URL(p.permalink);
    if(u.protocol!=='https:'||u.hostname.replace(/^www\./,'')!==domain.replace(/^www\./,''))return [];
    return [{sid:'wc-'+p.id,title:decode(p.name),type:decode(p.categories?.[0]?.name||''),url:u.href,
      image:/^https:\/\//.test(p.images?.[0]?.src)?p.images[0].src:null,price:amount,currency:'MAD'}];
   }catch{return []}
 });
}
export const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
export async function reader(domain,fetcher=getPublic,wait=sleep){
 if(/(^|\.)jumia\.ma$/i.test(domain))throw Error('Jumia is link only');
 const key='rest:'+domain.replace(/^www\./,'');
 const left=(await getSetting(key,0))-Date.now();
 if(left>0)throw Object.assign(Error('Store requested a break'),{waitMs:left});
 const origin='https://'+domain;
 async function read(path,accept){
   const r=await fetcher(origin+path,{timeout:5500,accept,redirects:false});
   if(r.status===429||r.retryAfter!=null){
     const waitMs=Math.max(60,r.retryAfter||60)*1000;
     await setSetting(key,Date.now()+waitMs);
     throw Object.assign(Error('Store requested a break'),{waitMs});
   }
   if(r.status===403||r.status>=500)throw Error('Store unavailable ('+r.status+')');
   return r;
 }
 const rb=await read('/robots.txt','text/plain');
 if((!rb.ok&&rb.status!==404)||(rb.ok&&/<html/i.test(rb.text)))throw Error('Could not verify robots.txt');
 const rules=rb.ok?rb.text:'';
 const delay=Math.max(1200,...Array.from(rules.matchAll(/^\s*crawl-delay:\s*([\d.]+)/gim),m=>Number(m[1])*1000||0));
 if(delay>6000){await setSetting(key,Date.now()+delay);throw Object.assign(Error('Long crawl delay'),{waitMs:delay})}
 return async path=>{
   if(!robotsAllows(rules,path,'winningproductfinder'))return null;
   await wait(delay);
   return read(path,path.includes('wp-json')||path.endsWith('.js')?'application/json':'text/html');
 };
}
export async function collect(store,fetcher,wait){
 const read=await reader(store.domain,fetcher,wait);
 let best=[],arrivals=[],handle=store.handle;
 const issues=[],links=new Set();
 async function page(path,wc=false){
  const r=await read(path);
  if(!r){issues.push('robots.txt skipped '+path);return []}
  if(!r.ok){issues.push('HTTP '+r.status+' '+path);return []}
  if(!wc)for(const host of linkedShops(r.text,store.domain))links.add(host);
  return wc?woo(r.text,store.domain):parseCollection(r.text,r.url);
 }
 const wc='/wp-json/wc/store/v1/products?orderby=';
 if(handle!=='woo'){
   for(const h of handle?[handle]:['best-sellers','meilleures-ventes','bestsellers','best-selling','best-seller']){
     best=await page('/collections/'+h);
     if(best.length){handle=h;break}
   }
 }
 if(!best.length&&(!handle||handle==='woo')){
   best=await page(wc+'popularity&order=desc',true);
   if(best.length)handle='woo';
 }
 if(handle==='woo')arrivals=await page(wc+'date&order=desc',true);
 else for(const h of ['new-arrivals','nouveautes','new-in']){
   arrivals=await page('/collections/'+h);
   if(arrivals.length)break;
 }
 const known=new Set(best.map(x=>x.sid));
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
