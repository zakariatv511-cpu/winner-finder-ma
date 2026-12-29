import test from 'node:test';
import assert from 'node:assert/strict';
import {classify} from '../lib/catalog.js';
import {marketSettings,scoreProduct,settingsAtRate,forStorage,atLocalPrice,economics} from '../lib/score.js';
import {recommend} from '../lib/recommend.js';

const settings=marketSettings({MAD:10});
const make=(id,title,overrides={})=>{
 const p={id:String(id),title,store:'shop'+id+'.ma',price:25,price_mad:250,rank:2,days:2,
  last_seen:new Date().toISOString(),url:'https://shop.ma/'+id,images:['https://shop.ma/'+id+'.jpg'],...classify(title),...overrides};
 return {...p,...scoreProduct(p,{settings,storesScanned:6,storesWithKind:2})};
};
const rank=(rows,job)=>recommend(rows,settings,10,job).top;
test('merchant language classifies Moroccan products without inventing categories',()=>{
 for(const [title,category] of [['Brosse Curla™ — Volume & Définition','Hair'],['Sac bandoulière','Bags'],['حقيبة','Bags'],['Robe imprimée','Fashion'],['حجاب','Accessories'],['Nuisette satin','Sleep & lounge'],['Fond de teint','Makeup'],['Article 4234','Other']])assert.equal(classify(title).category,category);
});
test('prefer ten distinct types and cap each category and shop at two',()=>{
 const rows=['Bracelet','Collier','Bague','Sac à main','Fond de teint','Brosse Curla','Pyjama','Legging','Sérum','Lunettes de soleil','Mascara','Portefeuille','Veste'].map((title,i)=>make(i,title));
 const picks=rank(rows);
 assert.equal(picks.length,10);
 assert.equal(new Set(picks.slice(0,8).map(p=>p.category)).size,8);
 assert.equal(new Set(picks.map(p=>p.kind)).size,10);
 assert.equal(rank(rows.map(p=>({...p,store:'only.ma'}))).length,2);
 assert.deepEqual(rank([...rows].reverse()),picks);
});
test('skip stale, unranked, unsafe, out-of-range and unprofitable candidates',()=>{
 for(const o of [{rank:null},{rank:26},{arrival:true},{price_mad:null},{price_mad:150},{price_mad:450},{cost:9},{stage:'rejected'},{images:[]},{url:'javascript:void(0)'},{checks:{supplier:false}},{cost:5,ad:{orders:5,spend:500}},{last_seen:'2020-01-01'}])assert.equal(rank([make(1,'Sac',o)]).length,0,JSON.stringify(o));
 for(const term of ['gélules','مكمل','complément','comprimés','gommes'])assert.equal(rank([make(1,'Hair brush '+term)]).length,0);
});
test('only eligible current shops can appear after a successful scan',()=>{
 const job={finished:Date.now(),started:Date.now()-5000,success:1,results:[{domain:'shop2.ma',status:'ok',ranked:true}]};
 assert.deepEqual(rank([make(1,'Mascara'),make(2,'Sac')],job).map(x=>x.id),['2']);
});
test('report the safe supplier maximum at both delivery rates, rounded down',()=>{
 const [p]=rank([make(1,'Sac à main',{price_mad:220})]);
 assert.equal(p.cap,73.84);assert.equal(p.stress,47.27);assert.equal(p.lower,55);
 assert.ok(p.unknown>0&&p.flags.includes('Supplier quote missing'));
});
test('one photo or the same item in another colour never takes two places',()=>{
 assert.equal(rank([make(1,'Sac noir'),make(2,'Sac rose',{kind:'other bag'})]).length,1);
 assert.equal(rank([make(1,'Mascara'),make(2,'Pyjama',{images:['https://shop.ma/1.jpg?width=120']})]).length,1);
});
test('MAD goals and shipping remain stable when exchange rates move, without resetting custom values',()=>{
 const old={MAD:10.286926},fx={MAD:10.263772};
 const s=marketSettings(old);
 const updated=settingsAtRate(s,fx);
 assert.equal(updated.shippingCost*fx.MAD,35);
 const p=atLocalPrice({price:21.39,price_mad:220},fx);
 assert.equal(Math.floor(economics(p,updated).maxCost*fx.MAD*100),7384);
 const custom={...s,shippingCost:40/old.MAD,deliveryRate:70};
 assert.deepEqual(settingsAtRate(custom,fx),custom);
 const next=settingsAtRate(forStorage(custom,old),fx);
 assert.equal(next.deliveryRate,70);
 assert.equal(next.shippingCost*fx.MAD,40);
 assert.equal(next.priceMax*fx.MAD,399);
 assert.equal(atLocalPrice({price:31},fx).price,31);
});
test('avoid men-only items and keep unisex options',()=>{
 assert.equal(rank([make(1,'Chaussettes',{url:'https://shop1.ma/products/lot-pour-hommes'})]).length,0);
 for(const title of ['Pyjama Homme','Sac garçon','Bracelet pour hommes','Sac رجالي','Men’s bracelet'])
   assert.equal(rank([make(1,title)]).length,0,title);
 for(const title of ['Sac pour filles','Sac homme femme','Pyjama unisexe','Bracelet women'])
   assert.equal(rank([make(1,title)]).length,1,title);
});
test('a narrow supplier budget needs a real price that fits the lower delivery scenario',()=>{
 const list=rank([make(1,'Mascara',{price_mad:179}),make(2,'Sac',{price_mad:279})]);
 assert.equal(list[0].id,'2');
 assert.equal(list.length,1);
 assert.equal(rank([make(1,'Mascara',{price_mad:179,cost:.6})]).length,1);
 assert.equal(rank([make(1,'Mascara',{price_mad:179,cost:0})]).length,0);
 assert.equal(rank([make(1,'Mascara',{price_mad:179,cost:.7})]).length,0);
});
test('a failed store cannot provide corroboration and a negative stock check rules out a pick',()=>{
 const job={finished:Date.now(),started:Date.now()-5000,success:1,results:[{domain:'shop2.ma',status:'ok',ranked:true,stock:[{id:'2',available:true}]}]};
 const items=[make(1,'Sac'),make(2,'Sac')];
 const [item]=rank(items,job);
 assert.ok(!item.reasons.some(x=>x.includes('Similar items')));
 assert.ok(item.reasons.some(x=>x.includes('reported stock')));
 job.results[0].stock[0].available=false;
 assert.deepEqual(rank(items,job),[]);
});
