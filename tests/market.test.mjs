import assert from 'node:assert/strict';
import test from 'node:test';
import {freshStudy,assess,validateStudy,testIdentity,shippingFor,searchKinds} from '../lib/market.js';
import {parseProductPage} from '../lib/parse.js';
import {classify} from '../lib/catalog.js';
import {scoreProduct,DEFAULT_SETTINGS} from '../lib/score.js';
const id='research:curl-kit', date='2026-12-27';
const example=()=>freshStudy({id});
test('published example and city changes',()=>{
 const s=example();
 assert.equal(assess(id,s,date).status,'INTEREST_ONLY');
 assert.equal(assess(id,s,date).forecast.net.toFixed(2),'5.90');
 s.city='Rabat';
 assert.equal(assess(id,s,date).forecast.net.toFixed(2),'-2.50');
 s.city='Smara';s.carrier='livo';
 assert.equal(shippingFor(s),null);
 assert.equal(assess(id,s,date).status,'HOLD');
 assert.equal(assess(id,s,'2027-01-10').status,'HOLD');
});
test('unknown evidence gets zero points and no cost is guessed',()=>{
 const p={id:'A',price_mad:29,title:'Bague',images:[]};
 const r=scoreProduct(p,{settings:DEFAULT_SETTINGS});
 assert.equal(r.score,Math.round((10+1)/120*100));
 assert.equal(freshStudy(p).inputs.goods,null);
 assert.equal(freshStudy(p).inputs.price,29);
});
test('Darija and French searches match local product kinds',()=>{
 assert.ok(searchKinds('بوني').includes('satin bonnet'));
 assert.equal(classify('Bague dorée','').category,'Jewelry');
 assert.equal(classify('Brosse définition boucles','').kind,'hair brush');
});
test('a lot price is never substituted for a unit cost',()=>{
 const markup=`<script type="application/ld+json">{"@type":"Product","name":"Brush","offers":{"price":709.5,"priceCurrency":"MAD"}}</script><div data-steps='[{"min":43,"raw":16.5,"full":"16.50 MAD"}]' data-min="43"></div>Échantillon: <strong>59 MAD</strong>`;
 const url='https://alicasa.ma/product/example';
 const parsed=parseProductPage(markup,url);
 assert.deepEqual(parsed.wholesale,{min:43,unit:16.5,sample:59,bulk:709.5});
 assert.equal(parsed.price,16.5);
 assert.equal(parseProductPage(markup.replace('709.5','850'),url).wholesale,null);
 assert.equal(parseProductPage(markup,'https://example.org/').wholesale,null);
});
test('repeated proof is tied to one city, audience, channel, price, carrier and product',()=>{
 const s=example();s.inputs.ad=12;
 s.checks={supplierDate:date,carrierDate:date,stock:true,sample:true,smallLot:true,terms:true,claims:true,route:true};
 s.lotCash=340;s.interest={contacts:10,optIns:4};s.setup=100;
 s.listings=['alpha','beta'].map(k=>({sellerGroup:k,city:s.city,url:'https://'+k+'.example/kit',date,inStock:true,reviewed:true,item:109,home:18}));
 assert.equal(assess(id,validateStudy(s),date).status,'PILOT');
 const testKey=testIdentity(id,s);
 s.batches=['A','B'].map((k,i)=>({id:k,testKey,start:'2026-12-'+(i?15:10),end:'2026-12-'+(i?21:14),settled:true,
    values:{req:50,conf:40,sent:35,paid:30,refund:1,cash:3741,stock:1450,fees:665,ads:500,misc:275}}));
 s.checked=true;
 assert.equal(assess(id,validateStudy(s),date).status,'VALIDATED_FOR_ROUTE');
 for(const change of [{audience:'Women 18–24'},{channel:'Facebook'},{inputs:{...s.inputs,price:179}},{city:'Rabat'}]){
  assert.notEqual(assess(id,{...s,...change},date).status,'VALIDATED_FOR_ROUTE');
 }
 s.batches[1].settled=false;
 assert.equal(assess(id,s,date).status,'WAIT_SETTLEMENT');
 s.checks.supplierDate='2026-12-13';
 assert.equal(assess(id,s,date).status,'HOLD');
});
test('wrong amounts, invalid dates, unsafe links and invalid counts fail validation',()=>{
 const s=example();
 for(const patch of [{inputs:{goods:-3}},{checks:{supplierDate:'2026-02-30'}},{city:'Unknown'},{sellerUrl:'javascript:void(0)'},
  {interest:{contacts:3,optIns:8}},{ads:[{}]},{batches:[]}]) assert.throws(()=>validateStudy({...s,...patch}));
});
test('seller aliases sharing a single listing do not create independent evidence',()=>{
 const s=example();
 s.listings=['shop','alias'].map((sellerGroup,i)=>({sellerGroup,city:s.city,url:'https://store.example/product?utm_source='+i,date,inStock:true,reviewed:true,item:109,home:18}));
 assert.equal(assess(id,s,date).evidence.independent,1);
});
test('New Year keeps recent prices and rejects impossible dates',()=>{
 const s=example();s.checks.supplierDate='2027-01-01';
 s.listings=[{city:s.city,date:'2026-12-30',sellerGroup:'A',url:'https://example.org',inStock:true,reviewed:true,item:99,home:15}];
 assert.equal(assess(id,validateStudy(s),'2027-01-02').evidence.independent,1);
 s.checks.supplierDate='2027-02-29';assert.throws(()=>validateStudy(s));
});
import {economics,marketSettings} from '../lib/score.js';
test('same COD profit, custom city and delivery',()=>{
 const p={id:'x',price:24.9,cost:7},settings=marketSettings({MAD:10});
 const s=freshStudy(p,10,settings);
 assert.equal(assess(p.id,s).forecast.net.toFixed(2),(economics(p,settings).profit*10).toFixed(2));
 for(const city of ['Salé','Temara','Mohammedia','Laâyoune','Taza']){
   s.city=city;s.quote=26.25;
   assert.equal(shippingFor(validateStudy(s)),26.25);
 }
});
test('supplement risk in Arabic and French',()=>{
 for(const title of ['complément','Gélules','comprimés','gommes','مكمّل غذائي','أقراص','حبوب','كبسولات']){
  assert.equal(scoreProduct({title,images:[]},{settings:DEFAULT_SETTINGS}).tests.find(t=>t.id==='risk').status,'fail',title);
 }
});
