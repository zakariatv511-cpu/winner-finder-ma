import test from 'node:test';
import assert from 'node:assert/strict';
import {simulate,lot,defaultModel,settledProfit,scenario,validModel} from '../lib/supplier-math.js';
import {freshStudy,testIdentity} from '../lib/market.js';
const model=defaultModel({shippingCost:3.5,deliveryRate:65},10);
const parts=[{sku:'brush',unit:16.5,min:43},{sku:'bonnet',unit:28,min:25},{sku:'clip',unit:18.5,min:38}];
test('charge all three opening lots, remaining stock and freight exactly once',()=>{
 const x=lot(parts);
 assert.deepEqual([x.kits,x.matchedUnit,x.bulk,x.idle],[25,63,2112.5,537.5]);
 const p={price:389,sourcing:{lot:x}};
 const z=scenario(p,model);
 assert.deepEqual([z.unit,z.cash,z.price],[86.5,2162.5,311.2]);
 assert.equal(scenario(p,model,{price:299,cost:65}).cash,null);
 assert.equal(scenario({price:389},model),null);
 assert.equal(lot([...parts,parts[0]]),null);
 assert.equal(lot([{sku:'a',min:0,unit:29}]),null);
});
test('reconcile a 100-request ledger with failed trips, refunds, damage and ads',()=>{
 const m={...model,paid:75,sent:80,refund:10,loss:50,failed:25,returnFee:15,ads:15};
 // 80 sent, 60 paid, 6 refunded, 54 kept, 13 more units lost.
 const x=simulate(200,60,m);
 assert.equal(x.net,(54*200-67*60-60*35-20*25-6*15-80*5-100*2-1500)/100);
 assert.equal(x.kept,54);assert.equal(x.beforeAds-x.net,15);
 assert.ok(x.down<x.net);
 assert.ok(simulate(x.breakEven,60,m).net>=0);
 assert.equal(simulate(200,60,{...m,sent:0}).net,-17);
 assert.equal(simulate(200,60,{...m,refund:100}).breakEven,null);
 assert.equal(simulate(200,60,{...m,paid:0}).net,-65);
});
test('invalid or missing costs are never silently accepted',()=>{
 for(const v of [{ads:null},{paid:101},{sent:-1},{loss:NaN},{discount:100},{pack:2.456}])
   assert.equal(validModel({...model,...v}),false);
 assert.equal(simulate(300,null,model),null);
 assert.equal(scenario({price:320},model,{cost:0}),null);
});
test('actuals use only settled, matching, non-overlapping batches and count setup once',()=>{
 const p={id:'a',price_mad:300},s=p.study=freshStudy(p);
 const first={id:'1',start:'2027-01-01',end:'2027-01-02',testKey:testIdentity(p.id,s),values:{req:20,conf:15,sent:12,paid:11,refund:1,cash:2700,fees:360,stock:900,ads:450,misc:70}};
 s.batches=[first];
 const read=()=>settledProfit(p,'2027-02-01');
 assert.equal(read(),null);first.settled=true;
 assert.equal(read().missingSetup,true);s.setup=100;assert.equal(read().net,820);
 const b={...first,id:'2'};s.batches.push(b);
 assert.equal(read(),null);
 b.start=b.end='2027-01-03';assert.equal(read().net,1740);
 b.id='1';assert.equal(read(),null);
 s.city='Temara';s.batches=[first];assert.equal(read(),null);
});
test('compare a complete kit with buying one of each sample plus a single delivery fee',()=>{
 const items=parts.map((p,i)=>({...p,sample:[59,69,59][i],freightFloor:50}));
 const p={price:389,sourcing:{lot:lot(items)}};
 const z=scenario(p,model);
 assert.deepEqual([z.reference,z.comparison,z.price,z.limited,z.cash],[311.2,237,237,true,2162.5]);
 assert.deepEqual([z.net,z.down],[13.94,-3.47]);
 assert.ok(simulate(z.price,z.unit,{...model,ads:z.stressAds}).down>=0);
 assert.ok(simulate(z.price,z.unit,{...model,ads:z.stressAds+.02}).down<0);
 const trial=scenario(p,model,{price:269});
 assert.deepEqual([trial.price,trial.above,trial.limited],[269,true,false]);
 assert.equal(scenario(p,model,{cost:60}).price,311.2);
 assert.equal(scenario({...p,price:199},model).price,159.2);
 for(const missing of ['sample','freightFloor']){
   const partial=lot([{...items[0],[missing]:null},...items.slice(1)]);
   const check=scenario({...p,sourcing:{lot:partial}},model);
   assert.deepEqual([check.price,check.comparison,check.limited],[311.2,null,false]);
 }
});
