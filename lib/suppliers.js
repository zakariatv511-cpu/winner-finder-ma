import {reader} from './sources.js';
import {decode,parseProductPage} from './parse.js';
import {lot} from './supplier-math.js';

const domain='alicasa.ma';
const ali='https://'+domain;
const normalize=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const slugPattern=/^[a-z0-9][a-z0-9-]{2,155}$/;
const byKind={
 ring:['ring','womens-gold-tone-crossover-ring'],
 earrings:['drop earrings','gold-tone-coin-drop-earrings'],
 'hoop earrings':['hoop earrings','xuping-gold-tone-star-drop-hoop-earrings'],
 handbag:['handbag','womens-soft-slouchy-handbag'],
 'shoulder bag':['shoulder bag','womens-saddle-shoulder-bag'],
 'pajama set':['pyjama set','womens-cotton-pyjama-set-button-top-and-floral-trousers'],
 sunscreen:['sunscreen','sunscreen-spf-50'],
 'hair brush':['curl defining brush','curl-defining-brush-with-pick'],
 'hair claw clip':['hair claw clips','hair-claw-clips-pack'],
 'satin bonnet':['satin hair bonnet','satin-hair-bonnet-with-tie-band-black'],
 'face serum':['face serum','hyaluronic-acid-face-serum'],
 dress:['long dress','womens-pleated-loose-long-dress'],
 concealer:['concealer','liquid-concealer-with-applicator']
};
function template(query,slug){
 return {query,slug,search:ali+'/search?keyword='+encodeURIComponent(query)};
}
// Only send catalogue terms to the supplier. Never send user notes, studies or credentials.
export function targets(p){
 const t=normalize(p.title);
 if(p.kind==='hair care'&&/\bbrosse\b/.test(t)&&/\bpince\b/.test(t)){
   const parts=[byKind['hair brush'],byKind['hair claw clip']];
   if(/\bbonnet\b/.test(t))parts.push(byKind['satin bonnet']);
   return parts.map(a=>template(...a));
 }
 if(p.kind==='ring'&&/\btriple\b/.test(t))return [template('triple band ring','womens-gold-tone-triple-band-ring')];
 if(p.kind==='earrings'&&/perle|pearl/.test(t))return [template('pearl earrings','xuping-pearl-flower-drop-earrings')];
 if(p.kind==='matching set'&&/sport|tracksuit/.test(t))return [template('black tracksuit','womens-black-zip-tracksuit-two-pieces')];
 if(p.kind==='dress'&&/midi/.test(t))return [template('midi dress','womens-floral-midi-summer-dress-with-pockets')];
 if(p.kind==='face serum'&&/niacinamide/.test(t))return [template('niacinamide serum','racine-vita-serum-e-oil-vitamin-e-or-niacinamide-10-zinc')];
 if(p.kind==='concealer'&&!/concealer|anti cern|correcteur/.test(t))return [template(/palette/.test(t)?'makeup palette':'foundation')];
 if(p.kind==='pajama set'&&/nuisette|peignoir|nightgown|robe de chambre/.test(t))return [template(/peignoir|robe de chambre/.test(t)?'bathrobe':'nightgown')];
 const preset=Object.hasOwn(byKind,p.kind)?byKind[p.kind]:null;
 return [preset?template(...preset):template(p.kind)];
}
function references(p){
 const links=[];
 if(/beauty of joseon/i.test(p.title))links.push(['CalicosMaroc','https://calicosadv.ma/marques/beauty-of-joseon','Beauty of Joseon']);
 if(/\banua\b/i.test(p.title))links.push(['CalicosMaroc','https://calicosadv.ma/marques/anua','ANUA']);
 if(p.kind==='handbag')links.push(['eGRO','https://egro.ma/products/sac-a-main-pour-femme-simple','Sac à main']);
 if(p.kind==='pajama set')links.push(['Jamlati','https://jamlati.com/fr/pyjama-femme/pijama-2ps-polir-p-199','Pijama']);
 return links;
}
function productNode(html){
 for(const m of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)){
   try{
     const obj=JSON.parse(m[1]),nodes=[obj].flat().flatMap(n=>[n,...[].concat(n?.['@graph']||[])]);
     const p=nodes.find(x=>[].concat(x?.['@type']).includes('Product'));
     if(p)return p;
   }catch{}
 }
}
function samePath(a,b){
 try{
   const x=new URL(a),y=new URL(b);
   return x.origin===y.origin&&x.pathname===y.pathname;
 }catch{return false}
}
function wordsMatch(query,slug){
 const words=new Set(normalize(slug).split(' ').map(w=>w.replace(/s$/,'')));
 return !/\b(men|mens|boys?|kids?|baby|pet|empty|refill|dummy|toy)\b/.test(normalize(slug))&&
   normalize(query).split(' ').every(w=>words.has(w.replace(/s$/,'')));
}
export function searchSlugs(html,query){
 const found=new Set();
 for(const m of html.matchAll(/<a\b[^>]*\bhref="(?:https:\/\/alicasa\.ma)?\/product\/([a-z0-9-]+)"[^>]*class="ac-card-name"/gi)){
   const slug=m[1];
   if(slugPattern.test(slug)&&wordsMatch(query,slug))found.add(slug);
 }
 return [...found].slice(0,2);
}
export function quote(html,url){
 const p=productNode(html),offer=p?.offers;
 if(!p?.name||typeof p.name!=='string'||!samePath(offer?.url,url)||offer.priceCurrency!=='MAD'||
   !/^https?:\/\/schema.org\/InStock$/.test(offer.availability)||!offer.seller?.name)return null;
 const u=new URL(url);
 if(u.origin!==ali||!/^\/product\/[a-z0-9-]+$/.test(u.pathname))return null;
 const w=parseProductPage(html,url).wholesale;
 if(!w||!Number.isInteger(w.min)||w.min!==Number(offer.eligibleQuantity?.value)||
    w.bulk<=0||Math.abs(Number(offer.price)-w.bulk)>.001||!Number.isFinite(Number(offer.price))||
    Math.abs(w.unit*100-Math.round(w.unit*100))>.00001)return null;
 const freight=Number(html.match(/(?:Delivery from|Livraison à partir de)\s+([\d.]+)\s*MAD/i)?.[1]);
 return {...w,sku:u.pathname.slice(9),name:decode(p.name).slice(0,140),url,
   seller:String(offer.seller.name).slice(0,72),freightFloor:freight>0?freight:null};
}
export function lead(html,[site,url,name]){
 if(site==='CalicosMaroc'){
   const title=html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1]||'';
   if(!normalize(title).includes(normalize(name))||!/prix ne sont pas publi/i.test(html))return null;
   return {seller:site,url,name:name+' · brand distributor',note:'Trade account required. Product availability, price and minimum unknown.'};
 }
 const p=productNode(html);
 const a=[].concat(p?.offers||[]).find(o=>samePath(o?.url,url)&&o.priceCurrency==='MAD'&&Number(o.price)>0);
 if(!a||!normalize(p.name||'').includes(normalize(name))||/OutOfStock|SoldOut/.test(a.availability))return null;
 if(site==='Jamlati'&&!/Reseller/.test(a.eligibleCustomerType?.['@id']))return null;
 return {url,seller:site+(a.seller?.name?' · '+a.seller.name:''),name:decode(p.name).slice(0,105),
   unit:Number(a.price),note:'Other model. Confirm the minimum and stock. Excluded from the calculation.'};
}

// The same rate-limited reader is reused for all requests to each supplier.
// Try known product pages first, then the public search form for missing or changed lines.
export async function sourceTop(top,{connect=reader,deadline=Date.now()+135000,progress=async()=>{}}={}){
 const lines=top.map(p=>({id:p.id,kind:p.kind,title:p.title,targets:targets(p),links:references(p),parts:[],leads:[],issues:[]}));
 const stopped=new Map(),clients=new Map(),cache=new Map();
 const output={checkedAt:null,lines,issues:[]};
 const canStart=()=>Date.now()<deadline;
 async function get(url){
   const u=new URL(url),host=u.hostname;
   if(cache.has(url))return cache.get(url);
   if(!canStart()||stopped.has(host))return null;
   try{
     if(!clients.has(host))clients.set(host,await connect(host));
     const read=clients.get(host);
     const r=await read(u.pathname+u.search);
     if(!r)output.issues.push(host+' skipped a page under robots.txt');
     if(r&&[401,403,429].includes(r.status))throw Error('Access limited');
     const html=r?.ok&&(!r.url||samePath(r.url,url))?r.text:null;
     cache.set(url,html);
     return html;
   }catch(e){
     const why=e.waitMs?'paused until '+new Date(Date.now()+e.waitMs).toISOString():'unavailable';
     output.issues.push(host+' '+why);
     stopped.set(host,true);
     return null;
   }
 }
 async function readSlug(slug){
   if(!slugPattern.test(slug))return null;
   const url=ali+'/product/'+slug;
   const html=await get(url);
   if(!html)return null;
   try{return quote(html,url)}catch{return null}
 }
 async function find(item){
   const first=item.slug&&await readSlug(item.slug);
   if(first)return first;
   const list=await get(item.search);
   if(list)for(const slug of searchSlugs(list,item.query)){
     const p=await readSlug(slug);
     if(p&&wordsMatch(item.query,p.name))return p;
   }
   return null;
 }
 async function primary(){
   let done=0;
   for(const row of lines){
     for(const target of row.targets){
       const part=await find(target);
       if(part)row.parts.push(part);
       else row.issues.push('No verified in-stock lot for '+target.query);
     }
     row.lot=row.parts.length===row.targets.length?lot(row.parts):null;
     await progress(++done,lines.length);
   }
 }
 async function secondary(host){
   for(const row of lines)for(const ref of row.links){
     if(new URL(ref[1]).hostname!==host)continue;
     const html=await get(ref[1]);
     if(html)try{const info=lead(html,ref);if(info)row.leads.push(info)}catch{}
   }
 }
 const hosts=new Set(lines.flatMap(x=>x.links.map(r=>new URL(r[1]).hostname)));
 await Promise.all([primary(),...[...hosts].map(secondary)]);
 for(const line of lines){
   line.search=line.targets.map(t=>({label:t.query,url:t.search}));
   delete line.links;delete line.targets;
 }
 if(!canStart())output.issues.push('Time limit reached. Refresh to retry missing prices.');
 output.checkedAt=Date.now();
 return output;
}
