import test from 'node:test';
import assert from 'node:assert/strict';
import {quote,lead,sourceTop,searchSlugs,targets} from '../lib/suppliers.js';
const base='https://alicasa.ma',slug='womens-gold-tone-triple-band-ring',url=base+'/product/'+slug;
const page=(url,overrides={},title='Gold triple band ring')=>{
 const node={'@type':'Product',name:title,offers:{price:700,priceCurrency:'MAD',url,availability:'https://schema.org/InStock',
  eligibleQuantity:{value:25},seller:{name:'AliCasa'},...overrides}};
 return '<script type="application/ld+json">'+JSON.stringify({'@graph':[node]})+'</script>'+
  '<div data-steps=\'[{"min":25,"full":"28 MAD","raw":28},{"min":200,"full":"26 MAD","raw":26}]\' data-min="25"></div>Delivery from 50 MAD';
};
const ring={id:'1',kind:'ring',title:'Le triple'};
test('minimum tier and structured lot must agree in MAD for the requested in-stock item',()=>{
 const p=quote(page(url),url);
 assert.deepEqual([p.unit,p.min,p.bulk,p.freightFloor,p.sku],[28,25,700,50,slug]);
 for(const bad of [{price:28},{priceCurrency:'USD'},{url:base+'/product/other'},{availability:'https://schema.org/OutOfStock'},
  {eligibleQuantity:{value:24}},{seller:null}])assert.equal(quote(page(url,bad),url),null);
 assert.equal(quote(page(url).replace('28 MAD','28 EUR'),url),null);
});
test('a different Top 10 triggers category search and re-verification, never a loose query match',async()=>{
 const card=slug=>'<a href="https://alicasa.ma/product/'+slug+'" class="ac-card-name">Link</a>';
 const html=card('skin-cream')+card('mens-leather-wallet')+card('womens-black-wallet')+card('../admin');
 assert.deepEqual(searchSlugs(html,'wallet'),['womens-black-wallet']);
 const queries=[];
 const result=await sourceTop([{id:'2',kind:'wallet',title:'My personal notes'}],{connect:async host=>async path=>{
   queries.push(path);
   return {ok:true,text:path.startsWith('/search?')?html:page(base+path,{},'Black wallet')};
 }});
 assert.deepEqual(queries,['/search?keyword=wallet','/product/womens-black-wallet']);
 assert.equal(result.lines[0].lot.kits,25);
});
test('one shop pause stops further calls there, and no partial bundle is priced',async()=>{
 const kit={id:'k',kind:'hair care',title:'Pack Brosse Pince Bonnet'};
 assert.equal(targets(kit).length,3);
 let calls=0;
 const r=await sourceTop([kit,ring],{connect:async host=>async path=>{
   if(++calls===2)throw Object.assign(Error('pause'),{waitMs:5000});
   return {ok:true,text:page(base+path,{},'Curl defining brush')};
 }});
 assert.equal(calls,2);assert.equal(r.lines[0].parts.length,1);
 assert.equal(r.lines[0].lot,null);assert.equal(r.lines[1].lot,null);
 assert.match(r.issues[0],/paused/);
});
test('no old quote or fallback price on a blocked or timed-out page',async()=>{
 const r=await sourceTop([ring],{connect:async()=>async()=>null});
 assert.match(r.issues[0],/robots/);assert.equal(r.lines[0].lot,null);
 const t=await sourceTop([ring],{deadline:0,connect:()=>assert.fail()});
 assert.match(t.issues[0],/Time/);assert.equal(t.lines[0].lot,null);
});
test('private trade pricing and unconfirmed minimums stay outside lot calculations',()=>{
 const info=lead('<title>ANUA en gros</title>Les prix ne sont pas publiés',['CalicosMaroc','https://calicosadv.ma/marques/anua','ANUA']);
 assert.equal(info.unit,undefined);
 const backup=lead(page(url,{},'Sac à main'),['eGRO',url,'Sac à main']);
 assert.equal(backup.min,undefined);
});
