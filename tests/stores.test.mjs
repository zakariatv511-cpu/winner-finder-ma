import test from 'node:test';
import assert from 'node:assert/strict';
import {crawlDelay} from '../lib/robots.js';
import {presta,labelledCards,parseCollection,listedStock} from '../lib/parse.js';
import {reader,collect,woo,verifyFinalists,localExpansion,moreLocal} from '../lib/sources.js';
import {classify} from '../lib/catalog.js';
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
 assert.equal(parse(html.replace('class="price"','class="current-price"'))[0].price,189.5);
 assert.equal(parse(html+html).length,1);assert.equal(parse(html)[0].price,189.5);
 assert.equal(parse(html.replace('DH','USD')).length,0);
 assert.equal(parse(html.replace('/97','https://example.org/97')).length,0);
});
test('new sources are Moroccan, added once and do not undo disabled stores',async()=>{
 const [host]=localExpansion[0];
 await q("INSERT INTO stores(domain,name,enabled) VALUES($1,'mine',false)",['www.'+host]);
 await addSources();await addSources();
 assert.ok(moreLocal.every(([domain])=>domain.endsWith('.ma')));
 assert.equal(await getSetting('sources-v4'),true);
 assert.equal(await getSetting('sources-v3'),true);
 assert.equal((await q('SELECT * FROM stores WHERE domain=$1',[host])).length,0);
 assert.equal((await q('SELECT enabled FROM stores WHERE domain=$1',['www.'+host]))[0].enabled,false);
 assert.equal(new Set(localExpansion.map(r=>r[0])).size,localExpansion.length);
 assert.ok(localExpansion.every(([domain])=>domain.endsWith('.ma')));
});
test('accessible Zabax cards need the merchant link, photo, currency and an available product',()=>{
 const card='<article><a aria-label="Robe — 219,99&nbsp;MAD" href="/products/robe"><img src="/a.jpg"></a></article>';
 const parse=html=>labelledCards(html,'https://zabax.ma/collections/best-sellers');
 const items=parse(card.replace('</a>','Épuisé</a>')+card+card);
 assert.deepEqual(items.map(x=>[x.title,x.price,x.position]),[['Robe',219.99,2]]);
 assert.equal(parse(card.replace('/products','https://other.ma/products')).length,0);
 assert.equal(parse(card.replace('MAD','EUR')).length,0);
});
test('the Woo feed keeps the original rank, photos, categories and options of items we can buy',()=>{
 const p={id:4,name:'Luna',categories:[{name:'Brand'},{name:'Sacs à main'}],permalink:'https://demo.ma/product/4',prices:{price:'21900',currency_code:'MAD',currency_minor_unit:2},variations:[1,2],images:[{src:'https://demo.ma/a'},{src:'https://demo.ma/b'}]};
 const items=woo(JSON.stringify([{...p,id:1,is_in_stock:false},{...p,id:2,is_purchasable:false},p,p]),'demo.ma');
 assert.equal(items.length,1);
 assert.equal(items[0].available,undefined);
 assert.deepEqual([items[0].position,items[0].images.length,items[0].variants_count,classify(p.name,items[0].type).category],[3,2,2,'Bags']);
});
test('LadySecret gets ranked sleepwear as well as new arrivals and skips sold out products',async()=>{
 const v=(id,availableForSale=true)=>({availableForSale,product:{id,title:'Ensemble pyjama femme',url:'/products/'+id},price:{amount:270,currencyCode:'MAD'}});
 const html=variants=>'data='+JSON.stringify(JSON.stringify([['collection_viewed',{collection:{productVariants:variants}}]]));
 const result=await collect({domain:'www.ladysecret.ma',handle:'arrivals'},async url=>{
  if(url.endsWith('robots.txt'))return ok('');
  const best=url.endsWith('best-seller');
  return {...ok(html(best?[v(1,false),v(2)]:[v(3)])),url};
 },noWait);
 assert.equal(result.handle,'best-seller');
 assert.equal(result.best.length,1);assert.equal(result.best[0].position,2);
 assert.equal(classify(result.best[0].title).category,'Sleep & lounge');
 assert.equal(result.arrivals.length,1);
 assert.equal(classify('Châle luvensara').category,'Accessories');
 const wrong=v(1);wrong.product.url='https://wrong.ma/product/1';
 assert.equal(parseCollection(html([wrong]),'https://example.ma/').length,0);
});
test('at most one eligible detail is read and a missing or wrong stock response is never trusted',async()=>{
 const check=async(options={})=>{
  let lookups=0;
  const stream=[['collection_viewed',{collection:{productVariants:['Pyjama Homme','Pyjama Femme','Ensemble'].map((title,i)=>({
    product:{title,id:i+1,url:'/products/item'+i},image:{src:'/photo'},price:{amount:260,currencyCode:'MAD'}
  }))}}]];
  const {best}=await collect({domain:'details.ma',handle:'best-sellers'},async url=>{
   if(url.endsWith('/robots.txt'))return ok(options.rules||'');
   if(url.endsWith('/collections/best-sellers'))return {...ok('x='+JSON.stringify(JSON.stringify(stream))),url};
   if(url.endsWith('.js')){
    lookups++;assert.match(url,/item1.js$/);
    return ok(JSON.stringify({id:options.id??2,available:false,variants:[{weight:275},{weight:280}],images:['//test.ma/a','//test.ma/b']}));
   }
   return {ok:false,status:404};
  },noWait,{min:149,max:399});
  assert.equal(lookups,options.rules?0:1);
  return best[1];
 };
 const item=await check();
 assert.deepEqual([item.available,item.weight_g,item.images.length,item.variants_count],[false,280,2,2]);
 assert.equal((await check({id:99})).available,undefined);
 assert.equal((await check({rules:'User-agent: *\nDisallow: /products/'})).available,undefined);
});
const offersPage=(...offers)=>'<script type="application/ld+json">'+JSON.stringify({'@graph':[{'@type':'ProductGroup',hasVariant:offers.map(o=>({offers:o}))}]})+'</script>';
test('offer stock belongs to this product and price, including mixed shades',()=>{
 const url='https://example.ma/products/brush';
 const sold={url,price:'279.0',priceCurrency:'MAD',availability:'https://schema.org/OutOfStock'};
 const yes={...sold,url:url+'?variant=1',availability:'https://schema.org/InStock'};
 assert.equal(listedStock(offersPage(sold),url,279),false);
 assert.equal(listedStock(offersPage(sold,yes),url,279),true);
 assert.equal(listedStock(offersPage(sold,{...yes,price:299}),url,279),false);
 assert.equal(listedStock(offersPage({...yes,url:'/products/bag'}),url,279),undefined);
 assert.equal(listedStock(offersPage({...yes,priceCurrency:'EUR'}),url,279),undefined);
 assert.equal(listedStock('<html>Nothing to see</html>',url,279),undefined);
});
test('refresh replaces a sold out finalist and checks its replacement without retrying a paused merchant',async()=>{
 const result={domain:'first.ma',status:'ok',ranked:true,stock:[]};
 const paused={domain:'snooze.ma',status:'ok',ranked:true,issues:[]};
 const job={started:Date.now(),results:[result,paused]};
 const rows=['a','b','c'].map(id=>({id,store:'first.ma',url:'https://first.ma/products/'+id,price_mad:220}));
 rows.push({id:'d',store:'snooze.ma',url:'https://snooze.ma/products/4',price_mad:220});
 let hits=0;
 const rank=()=>[rows[result.stock.length?1:0],rows[3]];
 await verifyFinalists(job,rows,rank,async url=>{
   if(url.endsWith('/robots.txt'))return ok('');
   if(url.includes('snooze.ma')){hits++;return {status:429,retryAfter:200}}
   return ok(offersPage({url,priceCurrency:'MAD',price:220,availability:url.endsWith('/a')?'OutOfStock':'InStock'}));
 },noWait);
 assert.equal(hits,1);assert.match(paused.issues[0],/paused/);
 assert.deepEqual(result.stock,[{id:'a',available:false},{id:'b',available:true}]);
});
