// All seller and batch fixtures below are synthetic.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {forecast, marketEvidence, batchTotals, auditPilot, decide, bundlePlan, shortlist} from '../lib/winner-ma.mjs'
const db=JSON.parse(readFileSync(new URL('../lib/morocco-2026.json',import.meta.url),'utf8'))
const base=db.assumptions, inputs={...base,ad:14}
const scope={asOf:db.asOf,city:'Casablanca',variant:'kit',substitutes:['5pcs']}
const listing={country:'MA',city:scope.city,currency:'MAD',date:db.asOf,
  variant:'kit',sellerGroup:'one',listing:'1',url:'https://example.org/1',item:112,
  home:18,inStock:true,reviewed:true}
const listings=[listing,{...listing,sellerGroup:'two',url:'https://example.org/2',listing:'2'}]
const checks={stock:true,sample:true,terms:true,claims:true,smallLot:true,route:true,
  supplierDate:db.asOf,carrierDate:db.asOf}
const testKey='kit-129-w25-34-ig-casa-casa-demo'
const ready={inputs,shipping:19,listings,scope,checks,lotCash:310,
  interest:{contacts:10,optIns:3},testKey}
const values={req:50,conf:40,sent:35,paid:30,refund:1,cash:3741,stock:1450,fees:665,ads:500,misc:275}
const group={settled:true,values}
const pilot={version:'MA-2026-1',currency:'MAD',inputs,shipping:19,cityName:scope.city,
  setup:128,checked:true,cohorts:{A:group,B:structuredClone(group)}}
const batches=[{id:'A',start:'2026-11-21',end:'2026-12-01',testKey},
               {id:'B',start:'2026-12-02',end:'2026-12-12',testKey}]
const done={...ready,pilot,batches}
const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-7,actual+' differs from '+expected)
test('published route examples and break-even ceilings',()=>{
  for(const [fee,net,down] of [[19,5.9,-4.76],[35,-2.5,-11],[39,-4.6,-12.56],[45,-7.75,-14.9]]){
    const f=forecast(base,fee)
    close(f.net,net);close(f.down,down)
    close(f.limit,net+18)
  }
  close(forecast(base,19).stressCap,16.84/1.2)
  close(forecast(inputs,19).down,.04)
  close(forecast({...base,fail:10},19).net,4.15)
  close(forecast({...base,price:110.98},19).net,-3.5605)
})
test('unknown, blank, negative, non-finite, invalid or absent data blocks forecasts',()=>{
  for (const goods of [undefined,null,-2,NaN,Infinity,'',false,'18',12.001])
    assert.equal(forecast({...base,goods},19),null)
  assert.equal(forecast(base,null),null)
  assert.equal(forecast({...base,rate:105},19),null)
  assert.equal(forecast({...base,price:0},19),null)
  assert.equal(forecast({...base,del:0},19).minPrice,null)
  assert.equal(decide({...ready,shipping:null}).status,'HOLD')
})
test('26 unique destinations and unmatched Livo tariff',()=>{
  assert.equal(new Set(db.routes.map(r=>r.city)).size,26)
  assert.equal(db.routes.filter(r=>forecast(base,r.livoDestination)===null).length,1)
})
test('minimum lots strand 18 brushes and 297 DH',()=>{
  const p=bundlePlan(db.parts)
  assert.deepEqual([p.kits,p.idle,p.samples,p.bulk,p.extras[1].units],[25,297,128,1409.5,18])
  assert.equal(bundlePlan([db.parts[0],db.parts[0]]),null)
  assert.equal(bundlePlan([{sku:'abc',min:1,unit:5}]).samples,null)
})
test('50 ads from one seller remain one competing seller',()=>{
  const rows=Array.from({length:50},(_,i)=>({...listing,listing:String(i),item:112+i}))
  const m=marketEvidence(rows,scope)
  assert.equal(m.independent,1);assert.equal(m.exact[0].delivered,130)
  assert.equal(decide({...ready,listings:rows}).status,'HOLD')
})
test('a new stock-out or unknown freight supersedes a previous price',()=>{
  for (const change of [{home:null},{inStock:false},{reviewed:false},{item:null}])
    assert.equal(marketEvidence([{...listing,...change},{...listing,date:'2026-12-24'}],scope).independent,0)
})
test('foreign, stale, future, impossible date, unreviewed and unmatched offers are excluded',()=>{
  const excluded=[{country:'FR'},{currency:'EUR'},{date:'2026-12-19'},{date:'2026-12-28'},
    {date:'2025-12-27'},{date:'2026-02-30'},{city:'Rabat'},{reviewed:false},{variant:'single'},
    {url:'javascript:void(0)'},{sellerGroup:''},{inStock:null}]
  for (const invalid of excluded)
    assert.equal(marketEvidence([{...listing,...invalid}],scope).independent,0)
  assert.throws(()=>marketEvidence([],{...scope,asOf:'2027-02-29'}))
})
test('cheaper alternatives stay distinct from exact offers',()=>{
  const m=marketEvidence([listing,{...listings[1],variant:'5pcs',item:92.98}],scope)
  assert.equal(m.independent,2);assert.equal(m.alternatives[0].delivered,110.98)
  assert.equal(m.exact[0].delivered,130)
})
test('evidence gaps, weak opt-ins and stressed losses block pilots',()=>{
  for(const patch of [{checks:{}},{lotCash:null},{interest:{contacts:10,optIns:2}},
    {interest:{contacts:4,optIns:4}},{checks:{...checks,carrierDate:'2026-12-01'}}])
    assert.equal(decide({...ready,...patch}).status,'HOLD')
  assert.equal(decide({...ready,inputs:base}).status,'INTEREST_ONLY')
  assert.equal(decide({...ready,shipping:45}).status,'REPRICE')
  assert.equal(decide(ready).status,'PILOT')
})
test('net variable costs, refunds and invalid funnels',()=>{
  const a=batchTotals(group)
  close(a.adsPerKept,500/29);close(a.profit,851);close(a.each,17.02)
  for(const change of [{paid:36},{refund:30},{req:40.5},{stock:null},{sent:41},{fees:-1}])
    assert.equal(batchTotals({...group,values:{...values,...change}}),null)
})
test('unsettled, incomplete or insufficient pilots cannot validate',()=>{
  for(const [A,status] of [[{...group,settled:false},'WAIT_SETTLEMENT'],
    [{...group,values:{...values,paid:21,sent:26}},'SMALL_BATCH'],
    [{...group,values:{...values,misc:990}},'PAUSE'],
    [{...group,values:{...values,paid:99}},'INCOMPLETE']])
    assert.equal(decide({...done,pilot:{...pilot,cohorts:{A,B:group}}}).status,status)
  assert.equal(auditPilot({...pilot,inputs:base}).status,'REPRICE')
  assert.equal(auditPilot({...pilot,setup:1800}).status,'PAUSE')
  assert.equal(auditPilot({...pilot,setup:null}).status,'INCOMPLETE')
  assert.throws(()=>auditPilot({...pilot,currency:'DT'}))
})
test('cached totals ignored and two distinct settled batches required',()=>{
  assert.equal(auditPilot({...pilot,total:999999}).total,1574)
  for(const patch of [{batches:undefined},{batches:[batches[0],batches[0]]},
    {batches:[batches[0],{...batches[1],start:'2026-11-30'}]},
    {pilot:{...pilot,cityName:'Rabat'}},{testKey:'other'},{pilot:{...pilot,checked:false}}])
    assert.equal(decide({...done,...patch}).status,'CHECK_MATCH')
  assert.equal(decide(done).status,'VALIDATED_FOR_ROUTE')
})
test('rank separately by stressed contribution then by smaller investment',()=>{
  const candidates=[1100,400,700,800].map(lotCash=>decide({...ready,lotCash}))
  const result=shortlist([...candidates,decide(done),decide({...ready,checks:{}}),
    decide({...ready,inputs:{...inputs,ad:12},lotCash:1200})])
  assert.deepEqual(result.toTest.map(r=>r.lotCash),[1200,400,700])
  assert.equal(result.validated.length,1)
})

import {adSignals, benchmark} from '../lib/winner-ma.mjs'
const ad={...listing,network:'meta',adId:'1',active:true}
test('50 distinct ad IDs count as one advertiser and 50 ad records',()=>{
  const ads=Array.from({length:50},(_,i)=>({...ad,adId:String(i)}))
  const a=adSignals([...ads,...ads],scope)
  assert.equal(a.sellers,1);assert.equal(a.recentlyObserved,50);assert.equal(a.seenAcross30Days,0)
})
test('30-day observation span allows previous years but excludes invalid dates, inactivity and stale sightings',()=>{
  const first={...ad,date:'2026-11-27'}
  assert.equal(adSignals([ad,first],scope).seenAcross30Days,1)
  assert.equal(adSignals([ad,{...first,date:'2025-11-27'}],scope).seenAcross30Days,1)
  assert.equal(adSignals([first],scope).sellers,0)
  assert.equal(adSignals([first,{...ad,active:false}],scope).sellers,0)
  assert.equal(adSignals([ad,{...first,network:'tiktok'}],scope).seenAcross30Days,0)
})
test('matching a cheaper alternative can erase the entire margin',()=>{
  const m=marketEvidence([{...listing,variant:'5pcs',item:92.98}],scope)
  const v=benchmark(base,19,m).alternatives[0]
  close(v.premium,18.02);close(v.netIfMatched,-3.5605)
  assert.equal(benchmark(base,null,m).alternatives[0].netIfMatched,null)
})
test('stop after the first settled loss even without a second batch or fresh quotes',()=>{
 const loss={...pilot,setup:null,cohorts:{A:{settled:true,values:{...values,cash:1}}}};
 assert.equal(auditPilot(loss).status,'STOP');
 assert.equal(decide({...ready,checks:{},pilot:loss}).status,'STOP');
});
