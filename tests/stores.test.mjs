import test from 'node:test';
import assert from 'node:assert/strict';
import {crawlDelay} from '../lib/robots.js';
import {presta} from '../lib/parse.js';
import {reader,collect,localExpansion} from '../lib/sources.js';
import {getSetting,q} from '../lib/db.js';
import {addSources} from '../lib/refresh.js';
delete process.env.DATABASE_URL;delete process.env.POSTGRES_URL;
process.env.PGLITE_DIR='memory://';
const noWait=async()=>{};
const ok=text=>({ok:true,status:200,text});
test('ignore unrelated crawl delays but wait ten seconds when requested by this site',async()=>{
 assert.equal(crawlDelay('User-agent: other\nCrawl-delay: 55\nUser-agent: *\nCrawl-delay: 2'),2000);
 const pauses=[];
 const read=await reader('delay.ma',async()=>ok('User-agent: *\nCrawl-delay: 10'),async n=>pauses.push(n));
 await read('/collections/a');await read('/collections/b');
 assert.deepEqual(pauses,[10000,10000]);
});
test('canonical hosts, bounded redirects and robots checks on every target',async()=>{
 const paths=[];
 const fetcher=async url=>{
   paths.push(url);
   if(url.endsWith('/robots.txt'))return ok('User-agent: *\nDisallow: /private');
   if(url.endsWith('/x'))return {status:301,location:'/private'};
   if(url.endsWith('/y'))return {status:302,location:'https://other.ma/'};
   return {status:302,location:'/loop'};
 };
 const read=await reader('emijay.com',fetcher,noWait);
 assert.equal(paths[0],'https://www.emijay.com/robots.txt');
 assert.equal(await read('/x'),null);
 await assert.rejects(read('/y'),/Unverified/);
 await assert.rejects(read('/loop'),/Too many/);
 assert.ok(!paths.some(x=>x.includes('private')||x.includes('other.ma')));
 await assert.rejects(reader('unknown.ma',async()=>ok('<html>Oops'),noWait),/verify/);
});
test('a shop pause during a secondary read preserves its first list and blocks retries',async()=>{
 let calls=0;
 const fetcher=async url=>{
  calls++;
  if(url.endsWith('robots.txt'))return ok('User-agent: *');
  if(url.includes('popularity'))return ok(JSON.stringify([{id:1,name:'Sac',permalink:'https://bag.ma/1',prices:{price:30000,currency_minor_unit:2,currency_code:'MAD'}}]));
  return {status:429,retryAfter:300};
 };
 const result=await collect({domain:'bag.ma',handle:'woo'},fetcher,noWait);
 assert.equal(result.best.length,1);assert.match(result.issues[0],/paused/);
 await assert.rejects(reader('bag.ma',fetcher,noWait),/break/);
 assert.equal(calls,3);
});
test('new arrivals are never labelled best sellers',async()=>{
 const event=[['collection_viewed',{collection:{productVariants:[{product:{id:1,title:'Veste',url:'/products/1'},price:{currencyCode:'MAD',amount:239}}]}}]];
 const result=await collect({domain:'www.hellobeautiful.ma'},async url=>{
  if(url.endsWith('robots.txt'))return ok('');
  assert.match(url,/collections\/new$/);
  return {...ok('data='+JSON.stringify(JSON.stringify(event))),url};
 },noWait);
 assert.equal(result.best.length,0);assert.equal(result.arrivals.length,1);
});
test('PrestaShop cards need explicit local prices and same-shop links',()=>{
 const html='<article data-id-product="97"><img src="/photo.jpg"><h2><a href="/97">Mascara</a></h2><span class="price">189,50&nbsp;DH</span></article>';
 const parse=s=>presta(s,'https://www.zinabel.ma/meilleures-ventes');
 assert.equal(parse(html+html).length,1);assert.equal(parse(html)[0].price,189.5);
 assert.equal(parse(html.replace('DH','USD')).length,0);
 assert.equal(parse(html.replace('/97','https://example.org/97')).length,0);
});
test('new sources are Moroccan, added once and do not undo disabled stores',async()=>{
 const [host]=localExpansion[0];
 await q("INSERT INTO stores(domain,name,enabled) VALUES($1,'mine',false)",['www.'+host]);
 await addSources();await addSources();
 assert.equal(await getSetting('sources-v3'),true);
 assert.equal((await q('SELECT * FROM stores WHERE domain=$1',[host])).length,0);
 assert.equal((await q('SELECT enabled FROM stores WHERE domain=$1',['www.'+host]))[0].enabled,false);
 assert.equal(new Set(localExpansion.map(r=>r[0])).size,localExpansion.length);
 assert.ok(localExpansion.every(([domain])=>domain.endsWith('.ma')));
});
