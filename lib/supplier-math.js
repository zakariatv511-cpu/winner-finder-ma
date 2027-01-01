import {batchTotals,bundlePlan,contribution} from './winner-ma.mjs';
import {testIdentity,asOf} from './market.js';

export const roundDH=n=>Math.round((n+Math.sign(n)*1e-9)*100)/100;
const percent=new Set(['paid','sent','refund','loss','discount']);
const money=n=>Number.isFinite(n)&&n>=0&&n<=1e7&&Math.abs(n*100-Math.round(n*100))<1e-5;
const keys=['paid','sent','refund','loss','discount','delivery','failed','returnFee','pack','admin','ads','freight'];
export const validModel=m=>keys.every(k=>money(m?.[k])&&(!percent.has(k)||m[k]<=100))&&m.discount<100;
export function defaultModel(s,fx){
 const ship=roundDH(s.shippingCost*fx);
 return {sent:70,paid:roundDH(s.deliveryRate),refund:5,loss:10,discount:20,
   delivery:ship,failed:ship,returnFee:ship,pack:5,admin:2,ads:18,freight:50};
}
// Only use a complete basket. Treat unmatched stock as having no resale value.
export function lot(parts){
 if(!parts?.length||parts.some(p=>!money(p.unit)||p.unit===0||!Number.isSafeInteger(p.min)||p.min<=0))return null;
 const plan=bundlePlan(parts);
 if(!plan)return null;
 return {...plan,freightFloor:parts.every(p=>money(p.freightFloor))?Math.max(...parts.map(x=>x.freightFloor)):null};
}

// Net contribution per valid request. All delivery charges include COD fees.
// The failed fee covers the entire undelivered trip. A refund after payment
// loses revenue, pays the reverse trip and recovers only resalable goods.
export function simulate(price,goods,m){
 if(!validModel(m)||!(Number.isFinite(price)&&price>0&&Number.isFinite(goods)&&goods>0))return null;
 const ship=m.sent/100,paid=m.paid/100,refund=m.refund/100,loss=m.loss/100;
 const kept=ship*paid*(1-refund);
 const used=kept+(ship-kept)*loss;
 const input={price,goods,rate:m.sent,del:m.paid,ad:m.ads,pack:m.pack,admin:m.admin,
   fail:m.failed+goods*loss,reserve:refund*(price-goods*(1-loss)+m.returnFee)};
 const {net,limit,down,stressCap}=contribution(input,m.delivery);
 const fees=ship*((1-paid)*m.failed+paid*(m.delivery+refund*m.returnFee));
 return {net:roundDH(net),down:roundDH(down),beforeAds:roundDH(limit),
   stressAds:stressCap==null?null:Math.floor(stressCap*100+1e-7)/100,
   receipts:roundDH(kept*price),stock:roundDH(used*goods),courier:roundDH(fees),
   overhead:roundDH(ship*m.pack+m.admin),ads:m.ads,kept:roundDH(100*kept),
   breakEven:kept>0?Math.ceil((price-net/kept)*100-1e-7)/100:null};
}
export function scenario(p,m,custom={}){
 if(!validModel(m))return null;
 const reference=roundDH(p.price*(1-m.discount/100));
 const basket=p.sourcing?.lot;
 // The public one-piece alternative competes with our delivered price.
 // Never charge the sample itself as an extra cost of a wholesale order.
 const comparison=basket?.samples>0&&money(basket.freightFloor)
   ?roundDH(basket.samples+basket.freightFloor):null;
 const price=custom.price??(custom.cost==null&&comparison!=null?Math.min(reference,comparison):reference);
 const freight=custom.freight??m.freight;
 if(!money(freight)||!money(price)||price<=0)return null;
 const cash=basket?roundDH(basket.bulk+freight):null;
 const unit=custom.cost??(basket?cash/basket.kits:null);
 if(custom.cost!=null&&!money(custom.cost))return null;
 const est=simulate(price,unit,m);
 if(!est)return null;
 return {...est,price,reference,comparison,
   limited:custom.price==null&&custom.cost==null&&price<reference,
   above:comparison!=null&&price>comparison,
   unit:roundDH(unit),cash:custom.cost==null?cash:null,
   belowFloor:custom.cost==null&&basket?.freightFloor!=null&&freight<basket.freightFloor};
}

// Never infer a settlement from a shop price, ad clicks or an estimate.
export function settledProfit(p,today=asOf()){
 const s=p?.study;
 if(!s||!Array.isArray(s.batches))return null;
 const complete=s.batches.filter(b=>b?.settled);
 if(!complete.length)return null;
 const dates=new Set();
 let revenue=0,profit=0,requests=0,fees=0,stock=0,ads=0,misc=0;
 for(const b of complete){
   const totals=batchTotals(b);
   if(!totals?.settled||!b.id?.trim()||dates.has(b.id.trim())||
     b.testKey!==testIdentity(p.id,s)||![b.start,b.end].every(d=>/^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d)||
     b.start>b.end||b.end>today||!b.values.req)return null;
   dates.add(b.id.trim());
   profit+=totals.profit;requests+=b.values.req;revenue+=b.values.cash;stock+=b.values.stock;
   fees+=b.values.fees;ads+=b.values.ads;misc+=b.values.misc;
 }
 if(complete.length>1&&complete[0].end>=complete[1].start)return null;
 if(!money(s.setup))return {missingSetup:true,contribution:roundDH(profit),requests};
 const net=roundDH(profit-s.setup);
 return {net,each:roundDH(net/requests),requests,batches:complete.length,setup:s.setup,
   revenue:roundDH(revenue),stock:roundDH(stock),fees:roundDH(fees),ads:roundDH(ads),other:roundDH(misc)};
}
