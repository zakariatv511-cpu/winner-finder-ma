// Winner Finder Morocco | ESM, offline, no dependencies. Money in MAD.
// No network calls or inference from unavailable sales, ad spend or impressions.
const keys = ['price','goods','pack','fail','reserve','admin','ad','rate','del']
const fields = ['req','conf','sent','paid','refund','cash','stock','fees','ads','misc']
const amount = x => Number.isFinite(x) && x >= 0 && x <= 1e9 &&
  Math.abs(x*100 - Math.round(x*100)) < .0001
const count = x => amount(x) && Number.isInteger(x)
const id = s => typeof s === 'string' && s.trim().length > 0
const cents = n => Math.round(n * 100)
const price = n => n / 100
const day = s => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null
  const dt = Date.parse(s)
  return Number.isFinite(dt) && new Date(dt).toISOString().slice(0,10) === s ? dt/86400000 : null
}
const link = s => {
  try { return ['http:', 'https:'].includes(new URL(s).protocol) } catch { return false }
}
const fresh = (when,now) => day(when) !== null && day(now) !== null &&
  day(now) >= day(when) && day(now)-day(when) <= 7

export function forecast(a,ship) {
  if (!keys.every(k=>amount(a?.[k])) || !amount(ship) || !a.price ||
      a.rate>100 || a.del>100) return null
  return contribution(a,ship)
}
// Caller supplies one currency throughout (USD internally or MAD in Lab).
export function contribution(a,ship) {
  const r=a.rate/100, d=a.del/100
  const rs=Math.max(0,r-.1), ds=Math.max(0,d-.1)
  const gross=a.price-a.goods-ship-a.reserve
  const available=(x,y)=>x*(y*gross-a.pack-(1-y)*a.fail)-a.admin
  const limit=available(r,d), net=limit-a.ad, down=available(rs,ds)-1.2*a.ad
  return {net,limit,down,stressCap:rs*ds?available(rs,ds)/1.2:null,
    minPrice:r*d?a.price-net/(r*d):null, goodsCap:r*d?a.goods+net/(r*d):null,
    expectedPaid:100*r*d}
}

// Each line is one distinct component per kit. Minimum means minimum units,
// as opposed to cartons. Sample and bulk freight are separate.
export function bundlePlan(parts) {
  if (!Array.isArray(parts) || !parts.length || parts.some(p=>
    !id(p?.sku)||!count(p.min)||!p.min||!amount(p.unit)) ||
    new Set(parts.map(p=>p.sku)).size!==parts.length) return null
  const kits=Math.min(...parts.map(p=>p.min))
  const total=parts.reduce((s,p)=>s+cents(p.unit)*p.min,0)
  if(!Number.isSafeInteger(total)) return null
  const unit=parts.reduce((s,p)=>s+cents(p.unit),0)
  return {kits, bulk:price(total), matchedUnit:price(unit), idle:price(total-unit*kits),
    extras:parts.map(p=>({sku:p.sku,units:p.min-kits})),
    samples:parts.every(p=>amount(p.sample))?price(parts.reduce((s,p)=>s+cents(p.sample),0)):null}
}

// sellerGroup is a canonical merchant identifier assigned upstream.
// A subsequent out-of-stock or incomplete observation supersedes an older price.
// Input order breaks ties for observations on the same calendar date.
export function marketEvidence(rows, scope) {
  const {asOf,city,variant,substitutes=[]}=scope
  if(day(asOf)===null || !id(city) || !id(variant) || !Array.isArray(substitutes))
    throw new RangeError('Use an ISO date, destination, variant and substitute list.')
  const newest=new Map(), sellers=new Map()
  for(const x of rows) {
    if(x?.country!=='MA' || x.city!==city || !fresh(x.date,asOf) ||
       !id(x.sellerGroup) || !id(x.listing)) continue
    const key=JSON.stringify([x.sellerGroup.trim().toLowerCase(),x.listing])
    if(!newest.has(key) || x.date>=newest.get(key).date) newest.set(key,x)
  }
  for (const x of newest.values()) {
    const exact=x.variant===variant
    if((!exact && !(id(x.variant)&&substitutes.includes(x.variant))) ||
       x.currency!=='MAD' || x.inStock!==true || x.reviewed!==true ||
       !amount(x.item)||x.item===0||!amount(x.home)||!link(x.url)) continue
    const key=x.sellerGroup.trim().toLowerCase()
    const candidate={...x, exact, delivered:price(cents(x.item)+cents(x.home))}
    const old=sellers.get(key)
    if (!old || (exact&&!old.exact) || (old.exact===exact&&candidate.delivered<old.delivered))
      sellers.set(key,candidate)
  }
  const used=new Set()
  const offers=[...sellers.values()].sort((a,b)=>a.delivered-b.delivered).filter(x=>{
    const u=new URL(x.url)
    for(const k of [...u.searchParams.keys()]) if(/^(utm_|fbclid|gclid)/i.test(k))u.searchParams.delete(k)
    u.hash=''
    const key=u.href
    if(used.has(key))return false
    used.add(key)
    return true
  })
  return {independent:offers.length,exact:offers.filter(x=>x.exact),
    alternatives:offers.filter(x=>!x.exact)}
}

export function batchTotals(batch) {
  const z=batch?.values
  if(!fields.every((k,i)=>i<5?count(z?.[k]):amount(z?.[k]))) return null
  if(z.req<z.conf||z.conf<z.sent||z.sent<z.paid||z.paid<z.refund ||
    (z.paid===z.refund&&z.cash>0)) return null
  const profit=price(cents(z.cash)-cents(z.stock)-cents(z.fees)-cents(z.ads)-cents(z.misc))
  return {profit,each:z.req?profit/z.req:null,shipped:z.sent,settled:batch.settled===true,
    adsPerKept:z.paid>z.refund?z.ads/(z.paid-z.refund):null}
}

// Accept aggregate data from a calculator export. Never trust cached outcomes.
// Batch identity and independent verification must come from the host app.
export function auditPilot(s) {
  if(s?.version!=='MA-2026-1'||s.currency!=='MAD') throw new RangeError('Unsupported export')
  const f=forecast(s.inputs,s.shipping)
  const a=batchTotals(s.cohorts?.A), b=batchTotals(s.cohorts?.B)
  const total=a&&b&&amount(s.setup)?price(cents(a.profit)+cents(b.profit)-cents(s.setup)):null
  let status='INCOMPLETE'
  if(a?.settled && a.profit<0) status='STOP'
  else if(total!==null) {
    if (!a.settled||!b.settled) status='WAIT_SETTLEMENT'
    else if (a.shipped<30||b.shipped<30) status='SMALL_BATCH'
    else if (total<=0||a.each<5||b.each<5) status='PAUSE'
    else if (!f || !f.expectedPaid || f.net<=0 || f.stressCap===null || f.down<0) status='REPRICE'
    else status=s.checked===true?'PASSED_ARITHMETIC':'CHECK_MATCH'
  }
  return {forecast:f,a,b,total,status}
}

// x.scope identifies one route and product. testKey must encode offer, price,
// audience, channel, origin, carrier and destination. Never use a product ID alone.
export function decide(x) {
  const {scope, inputs, shipping, checks={}, interest, pilot, batches}=x
  const evidence=marketEvidence(x.listings??[],scope)
  const f=forecast(inputs,shipping)
  const gaps=[]
  if(!f) gaps.push('complete costs, price and rates')
  if(evidence.independent<2) gaps.push('two independent local comparisons')
  for(const k of ['stock','sample','terms','claims','smallLot','route'])
    if(checks[k]!==true) gaps.push(k)
  if(!fresh(checks.supplierDate,scope.asOf)) gaps.push('fresh supplier quote')
  if(!fresh(checks.carrierDate,scope.asOf)) gaps.push('fresh courier quote')
  if(!amount(x.lotCash)) gaps.push('lot cash')
  const ready=count(interest?.contacts)&&count(interest?.optIns)&&
    interest.contacts>=10 && interest.optIns<=interest.contacts
  if(!ready) gaps.push('10 distinct price-aware conversations')
  else if(interest.optIns/interest.contacts<.3) gaps.push('interest below proposed 30%')
  const result=(status,reason,audit=null)=>({status,reason,gaps,evidence,forecast:f,audit,
    city:scope.city,variant:scope.variant,lotCash:x.lotCash??null})
  const audit=pilot?auditPilot(pilot):null
  if(audit?.status==='STOP')return result('STOP','Stop. Your first settled batch lost money. Do not start another batch.',audit)
  if(!f) return result('HOLD','Unknown or invalid costs, price or rates.')
  if(!f.expectedPaid||f.net<=0) return result('REPRICE','No paid volume or nonpositive contribution.')
  if(f.down<0||f.stressCap===null)
    return result('INTEREST_ONLY','Stress test failed. Check price acceptance without buying stock.')
  if(gaps.length) return result('HOLD',gaps.join(' / '))
  if(!pilot) return result('PILOT','Ready for a capped test. No validation yet.')
  if(audit.status!=='PASSED_ARITHMETIC') return result(audit.status,'Check the pilot totals and settlement.',audit)
  const compatible=pilot.cityName===scope.city && pilot.shipping===shipping &&
    keys.every(k=>pilot.inputs[k]===inputs[k]) && id(x.testKey) &&
    Array.isArray(batches) && batches.length===2 &&
    batches.every(b=>id(b?.id)&&b.testKey===x.testKey&&day(b.start)!==null&&day(b.end)!==null&&
      b.start<=b.end && b.end<=scope.asOf) && batches[0].id!==batches[1].id &&
    batches[0].end<batches[1].start
  if(!compatible) return result('CHECK_MATCH','Check offer, route, batch IDs and non-overlapping dates.',audit)
  return result('VALIDATED_FOR_ROUTE','Both settled batches passed for this test key only.',audit)
}

// Separate proven pilot results and proposed pilots. Never fill empty slots with holds.
export function shortlist(results) {
  const top=status=>results.filter(r=>r.status===status)
    .sort((a,b)=>b.forecast.down-a.forecast.down||a.lotCash-b.lotCash).slice(0,3)
  return {validated:top('VALIDATED_FOR_ROUTE'),toTest:top('PILOT')}
}

// Use authorized snapshots. Dates of two sightings establish a span, not proof
// of continuous activity, sales volume or local ad spend.
export function adSignals(rows, {variant,asOf}) {
  if(day(asOf)===null||!id(variant)) throw new RangeError('Check variant and asOf.')
  const groups=new Map()
  for (const row of rows) {
    if (row?.country!=='MA'||row.variant!==variant||row.reviewed!==true||
        !id(row.sellerGroup)||!id(row.adId)||!id(row.network)||!link(row.url)||
        day(row.date)===null||day(row.date)>day(asOf)) continue
    const seller=row.sellerGroup.trim().toLowerCase()
    const key=JSON.stringify([seller,row.network.toLowerCase(),row.adId])
    const g=groups.get(key)??{seller,network:row.network,adId:row.adId,first:null,last:null,active:false}
    if (row.active===true && (!g.first||g.first>row.date)) g.first=row.date
    if (!g.last||row.date>=g.last) {
      g.last=row.date
      g.active=row.active===true
      g.url=row.url
    }
    groups.set(key,g)
  }
  const ads=[...groups.values()].filter(g=>g.active&&fresh(g.last,asOf)).map(g=>({
    ...g,spanDays:day(g.last)-day(g.first)
  }))
  const distinct=arr=>new Set(arr.map(x=>x.seller)).size
  return {recentlyObserved:ads.length, sellers:distinct(ads),
    seenAcross30Days:distinct(ads.filter(g=>g.spanDays>=30)),
    firstSeenThisWeek:distinct(ads.filter(g=>day(asOf)-day(g.first)<7)),ads}
}

export function benchmark(inputs,shipping,evidence) {
  const compare=rows=>rows.map(x=>{
    const f=forecast({...inputs,price:x.delivered},shipping)
    return {seller:x.sellerGroup,variant:x.variant,url:x.url,asOf:x.date,
      delivered:x.delivered,premium:amount(inputs?.price)?price(cents(inputs.price)-cents(x.delivered)):null,
      netIfMatched:f?.net??null}
  })
  return {exact:compare(evidence.exact),alternatives:compare(evidence.alternatives)}
}
