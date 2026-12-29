import {contribution} from './winner-ma.mjs';
// Pure scoring logic: no database, no network. Everything here is covered by tests/.
export const DEFAULT_SETTINGS = {
  currency: 'USD',
  shippingCost: 5,        // USD you pay per parcel sent
  deliveryRate: 100,      // % of orders that end up paid (lower this for cash on delivery)
  minProfit: 10,          // USD left per order before ads
  priceMin: 12,
  priceMax: 60,
  minOrders: 5,           // orders needed for a promising acquisition signal
};

// Starting values for a new database: Morocco, cash on delivery, amounts in dirhams. Change them in Settings.
export const MARKET = { currency: 'MAD', fallbackRate: 10, deliveryRate: 65, minOrders: 5, amounts: { shippingCost: 35, minProfit: 60, priceMin: 149, priceMax: 399 } };
export function marketSettings(fx = {}) {
  const rate = fx[MARKET.currency] || MARKET.fallbackRate;
  return { currency: MARKET.currency, deliveryRate: MARKET.deliveryRate, minOrders: MARKET.minOrders, ...Object.fromEntries(Object.entries(MARKET.amounts).map(([k, v]) => [k, v / rate])) };
}

// Settings used to store only a USD conversion. Recover the original MAD
// defaults only when all four amounts imply exactly the same conversion.
const keys=Object.keys(MARKET.amounts);
export function forStorage(s,fx){
 const rate=fx[s.currency]||1;
 return {...s,localAmounts:Object.fromEntries(keys.map(k=>[k,Math.round(s[k]*rate*100)/100]))};
}
export function settingsAtRate(saved,fx){
 if(!saved)return {...DEFAULT_SETTINGS,...marketSettings(fx)};
 const {localAmounts,...rest}=saved;
 const s={...DEFAULT_SETTINGS,...rest};
 const rate=fx[s.currency];
 if(!rate)return s;
 const original=MARKET.amounts.shippingCost/s.shippingCost;
 const defaults=s.currency==='MAD'&&keys.every(k=>Math.abs(MARKET.amounts[k]-original*s[k])<1e-7);
 const local=localAmounts??(defaults?MARKET.amounts:null);
 if(local&&keys.every(k=>Number.isFinite(local[k])&&local[k]>=0)){
   for(const k of keys)s[k]=local[k]/rate;
 }
 return s;
}
export function atLocalPrice(p,fx){
 return p.price_mad>0&&fx.MAD>0?{...p,price:p.price_mad/fx.MAD}:p;
}

export const MANUAL_CHECKS = [
  { id: 'supplier', name: 'Supplier found', ask: 'Did you find a supplier with good reviews?' },
  { id: 'ads', name: 'Others advertise it', ask: 'Are sellers running ads for it right now?' },
  { id: 'wow', name: 'Stops the scroll', ask: 'Can a 3-second video show why she wants it?' },
  { id: 'local', name: 'Hard to find nearby', ask: 'Is it missing from local shops in your market?' },
  { id: 'need', name: 'Real want or need', ask: 'Does it fix a problem, or make a great gift?' },
];

const RISK_FAIL = /compl[eé]ments?|g[eé]lules?|comprim[eé]s?|gommes?\b|مكمل|كبسول|[اأ]قراص|حبوب|علك|فيتامين|supplement|vitamin|gumm(y|ies)|capsule|weight loss|slimming|\bdiet\b|\bcbd\b|whitening injection|prescription|\bvape\b/i;
const RISK_WARN = /serum|creme|shampoing|parfum|nettoyant|hydratant|solaire|acid|retinol|spf|sunscreen|acne|lash glue|perfume|fragrance|eau de|battery|electric|led\b|cream|cleanser|shampoo|\boil\b|peel|toner/i;

const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
// Four decimals, because the app converts these to the user's currency before showing them.
const usd = (n) => (n < 0 ? '-' : '') + '$' + Math.round(Math.abs(n) * 1e4) / 1e4;

/** Money kept per parcel sent, before ads. Unpaid orders still cost the shipping. */
export function quickInputs(s) {
  return {rate:100,del:s.deliveryRate,pack:0,admin:0,ad:0,reserve:0,fail:s.shippingCost};
}
export function economics(p, s) {
  const price = num(p.sell_price) ?? num(p.price);
  if (!price) return null;
  const rate = Math.min(100, Math.max(1, num(s.deliveryRate) ?? 100)) / 100;
  const ship = num(s.shippingCost) ?? 0;
  const cost = num(p.cost);
  const maxCost = price - (ship + (num(s.minProfit) ?? 0)) / rate;
  const profit = cost === null ? null : contribution({...quickInputs(s),del:rate*100,fail:ship,price,goods:cost},ship).net;
  return { price, cost, profit, maxCost, margin: profit === null ? null : (profit / price) * 100 };
}

/** Verdict on a real ad test. Screen acquisition costs separately from settled deliveries. */
export function adVerdict(p, s) {
  const a = p.ad || {};
  const spend = num(a.spend) ?? 0, orders = num(a.orders) ?? 0;
  const clicks = num(a.clicks) ?? 0, impressions = num(a.impressions) ?? 0;
  if (!spend) return null;
  const e = economics(p, s);
  const out = {
    cpa: orders ? spend / orders : null,
    ctr: impressions ? (clicks / impressions) * 100 : null,
    conversion: clicks ? (orders / clicks) * 100 : null,
    breakeven: e?.profit ?? null,
    net: e?.profit == null ? null : orders * e.profit - spend,
  };
  const need = Math.max(1, num(s.minOrders) ?? 5);
  if (out.breakeven === null) return { ...out, verdict: 'need-cost', text: 'Add your supplier cost to get a verdict.' };
  if (out.breakeven <= 0) return { ...out, verdict: 'stop', text: 'You lose money on each order even before ads. Raise the price or find a cheaper supplier.' };
  if (orders >= need && out.cpa < out.breakeven) return { ...out, verdict: 'promising', text: `Promising ad result · ${orders} orders at ${usd(out.cpa)} each, under your ${usd(out.breakeven)} limit.` };
  if (orders >= need) return { ...out, verdict: 'stop', text: `It sells, but each order costs ${usd(out.cpa)} in ads and you only make ${usd(out.breakeven)}.` };
  if (spend >= out.breakeven * 3 * Math.max(1, orders)) return { ...out, verdict: 'stop', text: `Stop: ${usd(spend)} spent for ${orders} order${orders === 1 ? '' : 's'}. That is 3 times what an order can afford.` };
  return { ...out, verdict: 'keep', text: `Keep testing: ${orders} of ${need} orders so far.` };
}

/** ctx: { settings, storesWithKind, storesScanned } */
export function scoreProduct(p, ctx) {
  const s = ctx.settings;
  const tests = [];
  // ratio: 0..1, or null when we do not have the data. Unknown tests contribute no points.
  const add = (id, name, weight, ratio, why) => tests.push({
    id, name, weight, ratio, why,
    status: ratio === null ? 'unknown' : ratio >= 0.75 ? 'pass' : ratio >= 0.4 ? 'warn' : 'fail',
  });

  const rank = num(p.rank);
  add('bestseller', 'Collection position', 25, rank === null ? null : rank <= 10 ? 1 : rank <= 25 ? 0.75 : rank <= 40 ? 0.5 : 0.3,
    rank === null ? 'Not seen on a best-seller list.' : `Number ${rank} on this store's best-seller list.`);

  const n = ctx.storesWithKind ?? 0, scanned = ctx.storesScanned ?? 0;
  add('stores', 'Selling in several stores', 15, !p.kind || scanned < 4 ? null : n >= 4 ? 1 : n === 3 ? 0.8 : n === 2 ? 0.5 : 0.2,
    scanned < 4 ? 'Scan at least 4 stores to unlock this test.' : !p.kind ? 'Product type not recognised.' : `${p.kind}: listed on best-seller pages at ${n} of ${scanned} stores.`);

  const prev = num(p.prev_rank);
  const move = prev === null || rank === null ? null : prev - rank;
  add('momentum', 'Rising or holding', 10, move === null ? null : move > 0 ? 1 : rank <= 10 && move >= -3 ? 0.8 : move >= -5 ? 0.5 : 0.2,
    move === null ? 'Needs scans from two different days.' : move > 0 ? `Up ${move} place${move === 1 ? '' : 's'} since the previous scan day.` : move === 0 ? 'Same place as the last scan.' : `Down ${-move} place${move === -1 ? '' : 's'} since the previous scan day.`);

  const d = num(p.demand);
  add('search', 'Search suggestions', 10, d === null ? null : d >= 8 ? 1 : d >= 3 ? 0.5 : 0.1,
    d === null ? 'Not checked yet.' : `${d} Morocco autocomplete suggestions. This is not search volume.`);

  const e = economics(p, s);
  const target = Math.max(1, num(s.minProfit) ?? 10);
  add('profit', 'Enough profit', 20, !e || e.profit === null ? null : e.profit >= target ? 1 : e.profit >= target * 0.6 ? 0.5 : 0,
    !e ? 'No price found.' : e.profit === null
      ? (e.maxCost > 0 ? `Add your supplier cost. It must be under ${usd(e.maxCost)}.` : 'The price is too low to reach your profit goal at any cost.')
      : `${usd(e.profit)} per order before ads. Your goal is ${usd(target)}.`);

  const price = e?.price ?? null, lo = num(s.priceMin) ?? 0, hi = num(s.priceMax) ?? 1e9;
  add('price', 'Easy price to say yes to', 10, price === null ? null : price >= lo && price <= hi ? 1 : price >= lo * 0.7 && price <= hi * 1.4 ? 0.5 : 0.1,
    price === null ? 'No price found.' : `Sells at ${usd(price)}. Your range is ${usd(lo)} to ${usd(hi)}.`);

  const g = num(p.weight_g);
  add('shipping', 'Light to ship', 8, !g ? null : g <= 500 ? 1 : g <= 1200 ? 0.5 : 0.1, !g ? 'The store does not share the weight.' : `Weighs ${g} g.`);

  const v = num(p.variants_count);
  add('simple', 'Few sizes and options', 7, !v ? null : v <= 4 ? 1 : v <= 10 ? 0.5 : 0.2, !v ? 'Options unknown.' : `${v} option${v === 1 ? '' : 's'} to stock. Fewer means fewer returns.`);

  const imgs = (p.images || []).length;
  add('content', 'Easy to show', 5, imgs >= 4 ? 1 : imgs >= 2 ? 0.5 : 0.2, `${imgs} photo${imgs === 1 ? '' : 's'} on the store page.`);

  const text = `${p.title || ''} ${p.type || ''}`.normalize('NFD').replace(/\p{M}/gu,'');
  add('risk', 'Low rules risk', 10, RISK_FAIL.test(text) ? 0 : RISK_WARN.test(text) ? 0.5 : 1,
    RISK_FAIL.test(text) ? 'Often restricted by ad platforms or customs.' : RISK_WARN.test(text) ? 'Check cosmetic or safety rules in your country.' : 'No restricted words found.');

  for (const c of MANUAL_CHECKS) {
    const a = p.checks?.[c.id];
    if (a === true || a === false) add(`you-${c.id}`, c.name, 6, a ? 1 : 0, a ? 'You said yes.' : 'You said no.');
  }

  const known = tests.filter((t) => t.ratio !== null);
  const max = known.reduce((x, t) => x + t.weight, 0);
  // Only observed facts can earn points. This is discovery evidence, not a sales prediction.
  const all = tests.reduce((x, t) => x + t.weight, 0);
  const score = Math.round((tests.reduce((x, t) => x + t.weight * (t.ratio ?? 0), 0) / all) * 100);
  const allAuto = 120 + MANUAL_CHECKS.length * 6;
  return { score, confidence: Math.round((max / allAuto) * 100), tests };
}
