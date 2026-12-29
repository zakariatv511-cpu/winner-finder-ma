import { q, getSetting, setSetting } from './db.js';
import { assertPublic, UA } from './net.js';
import { parseProductPage, parseProductJs } from './parse.js';
import { localNames } from './market.js';
import { classify, NOT_A_PRODUCT } from './catalog.js';
import { collect,reader,storefront } from './sources.js';
import { scoreProduct, settingsAtRate } from './score.js';

const today = () => new Date().toISOString().slice(0, 10);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const fail = (msg, status = 400) => Object.assign(new Error(msg), { status });

export async function loadSettings() {
  const saved = await getSetting('app');
  return settingsAtRate(saved,await rates());
}

// ---------- exchange rates (free, no key, refreshed daily) ----------
export async function rates() {
  const saved = await getSetting('rates');
  if (saved && Date.now() - saved.at < (saved.fallback ? 300000 : 864e5)) return { MAD:10,...saved.rates };
  try {
    const r = await fetch('https://open.er-api.com/v6/latest/USD', { signal: AbortSignal.timeout(3500) });
    const j = await r.json();
    if (j.result === 'success') { await setSetting('rates', { at: Date.now(), rates: j.rates }); return j.rates; }
  } catch { /* use the last saved rates */ }
  const fx={ USD:1, MAD:10,...saved?.rates }; await setSetting('rates',{at:Date.now(),rates:fx,fallback:true}); return fx;
}
const toUsd = (n, cur, fx) => (n && (cur || 'USD') in fx ? Math.round((n / fx[cur || 'USD']) * 100) / 100 : null);

// ---------- politeness: one shared pause when any store says "slow down" ----------
export async function cooldownMs() { return Math.max(0, ((await getSetting('cooldown_until')) ?? 0) - Date.now()); }
export async function scanStore(domain,{batch=false,fetcher,wait,range}={}) {
 const [store]=await q('SELECT * FROM stores WHERE domain=$1',[domain]);
 if(!store)throw fail('Store not found.',404);
 async function done(status,extra={}){
  await q('UPDATE stores SET last_try_at=now(),last_status=$2 WHERE domain=$1',[domain,status]);
  return {domain,store:store.name,status,...extra};
 }
 const legacy=await cooldownMs();
 if(legacy)return done('waiting',{waitMs:legacy});
 try{
  const {best,handle,arrivals,issues,links}=await collect(store,fetcher,wait,range);
  if(!best.length&&!arrivals.length)return done(issues[0]||'No readable lists');
  const found=await saveList(store,best,arrivals);
  await q('UPDATE stores SET last_scan_at=now(),handle=$2,found=$3,currency=$4 WHERE domain=$1',[domain,handle,found,(best[0]||arrivals[0]).currency]);
  if(!batch)await rescore();
  const stock=best.filter(p=>typeof p.available==='boolean').map(p=>({id:domain+':'+p.sid,available:p.available}));
  return done('ok',{found,issues,links,stock,ranked:best.length>0,arrivals:arrivals.length});
 }catch(e){return done(e.waitMs?'waiting':e.message.slice(0,130),e.waitMs?{waitMs:e.waitMs}:{})}
}

export async function saveList(store, list, arrivals=[]) {
  const fx = await rates();
  const rows = [...list,...arrivals].filter((p) => !NOT_A_PRODUCT.test(p.title)).map((p, i) => ({
    id: `${store.domain}:${p.sid}`, title: p.title.slice(0, 300), type: p.type.slice(0, 120), ...classify(p.title, p.type),
    url: p.url, images: p.images?.length?p.images:p.image?[p.image]:[], variants_count:p.variants_count??null, weight_g:p.weight_g??null, price: toUsd(p.price, p.currency, fx), price_mad:p.currency==='MAD'?p.price:null, rank: arrivals.includes(p)?null:(p.position??i + 1),
  }));
  if(!rows.length)throw Error('No usable products');
  const day = today();
  // rank/prev_rank only roll over on a new day, so scanning twice in one day never fakes a trend.
  await q(
    `INSERT INTO products (id, store, title, type, category, kind, url, images, price, price_mad, rank, rank_day, arrival, variants_count, weight_g)
     SELECT x.id, $2, x.title, x.type, x.category, x.kind, x.url, x.images, x.price, x.price_mad, x.rank, $3::date, x.rank IS NULL, x.variants_count, x.weight_g
     FROM jsonb_to_recordset($1::jsonb) AS x(id text, title text, type text, category text, kind text, url text, images jsonb, price double precision, price_mad double precision, rank int, variants_count int, weight_g int)
     ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title, type = EXCLUDED.type, category = EXCLUDED.category, kind = EXCLUDED.kind,
       url = EXCLUDED.url, price = COALESCE(EXCLUDED.price, products.price), price_mad=EXCLUDED.price_mad, last_seen = now(),
       variants_count = COALESCE(EXCLUDED.variants_count, products.variants_count),weight_g=COALESCE(EXCLUDED.weight_g,products.weight_g),
       images = CASE WHEN jsonb_array_length(EXCLUDED.images) <= 1 AND jsonb_array_length(products.images) > 1 THEN products.images ELSE EXCLUDED.images END,
       arrival = EXCLUDED.arrival, prev_rank = CASE WHEN $4::boolean AND products.rank_day < EXCLUDED.rank_day THEN products.rank ELSE products.prev_rank END,
       rank = CASE WHEN $4 THEN EXCLUDED.rank ELSE products.rank END, rank_day = CASE WHEN $4 THEN EXCLUDED.rank_day ELSE products.rank_day END`,
    [JSON.stringify(rows), store.domain, day, list.length>0]);
  if(list.length)await q(
    `UPDATE products SET prev_rank = CASE WHEN rank_day < $3::date THEN rank ELSE prev_rank END, rank = NULL, arrival = false, rank_day = $3::date
     WHERE store = $1 AND rank IS NOT NULL AND NOT (id IN (SELECT jsonb_array_elements_text($2::jsonb)))`,
    [store.domain, JSON.stringify(rows.map((r) => r.id)), day]);
  if(list.length)await q(
    `INSERT INTO snapshots SELECT id, $2::date, rank, price FROM products WHERE store = $1 AND rank IS NOT NULL
     ON CONFLICT (product_id, day) DO UPDATE SET rank = EXCLUDED.rank, price = EXCLUDED.price`, [store.domain, day]);
  return rows.length;
}

// ---------- search demand: Google autocomplete, cached for two weeks per product type ----------
export async function checkDemand(limit = 4) {
  const due = await q(
    `SELECT p.kind, count(*) AS n FROM products p LEFT JOIN searches s ON s.keyword = 'ma:' || p.kind
     WHERE p.kind IS NOT NULL AND (s.keyword IS NULL OR s.checked_at < now() - interval '14 days')
     GROUP BY p.kind ORDER BY n DESC, p.kind LIMIT $1`, [limit]);
  let completed=0;
  for (const { kind } of due) {
    try {
      const term=localNames[kind]?.[0]||kind;
      const r = await fetch(`https://suggestqueries.google.com/complete/search?client=firefox&hl=fr&gl=ma&q=${encodeURIComponent(term)}`, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(6000) });
      if (!r.ok) break;
      const list = JSON.parse(await r.text())[1];
      if (!Array.isArray(list)) break;
      const n = list.filter((x) => String(x).toLowerCase().startsWith(term.toLowerCase())).length;
      await q('INSERT INTO searches VALUES ($1, $2, now()) ON CONFLICT (keyword) DO UPDATE SET demand = EXCLUDED.demand, checked_at = now()', ['ma:'+kind, n]); completed++;
    } catch { break; }
    await sleep(300);
  }
  await q("UPDATE products p SET demand = s.demand FROM searches s WHERE s.keyword = 'ma:' || p.kind AND p.demand IS DISTINCT FROM s.demand");
  return completed;
}

// ---------- full details: more photos, weight, options ----------
export async function detail(id) {
  const [p] = await q('SELECT * FROM products WHERE id = $1', [id]);
  if (!p) throw fail('Product not found.', 404);
  if (!p.store || !p.url || (p.detailed_at && Date.now() - new Date(p.detailed_at) < 7 * 864e5)) return { status: 'ok' };
  const wait = await cooldownMs();
  if (wait) return { status: 'waiting', waitMs: wait };
  try {
    const u=new URL(p.url);
    if(u.hostname!==storefront(p.store)||!u.pathname.startsWith('/products/'))return {status:'skipped'};
    const r=await (await reader(p.store))(u.pathname+'.js');
    if(r?.ok){
      const d = parseProductJs(JSON.parse(r.text));
      await q(
        `UPDATE products SET images = CASE WHEN $2::jsonb = '[]'::jsonb THEN images ELSE $2::jsonb END, variants_count = COALESCE($3::int, variants_count),
         weight_g = COALESCE($4::int, weight_g), published_at = COALESCE($5::timestamptz, published_at), compare_at = price * $6::double precision, detailed_at = now() WHERE id = $1`,
        [id, JSON.stringify(d.images), d.variants_count, d.weight_g, d.published_at, d.ratioCompare]);
    } else await q('UPDATE products SET detailed_at = now() WHERE id = $1', [id]);
    await rescore(id);
    return { status: 'ok' };
  } catch {
    await q('UPDATE products SET detailed_at = now() WHERE id = $1', [id]);
    return { status: 'skipped' };
  }
}

/** The next product worth completing: only the top 12 of each store, to stay light on their sites. */
export async function nextDetail() {
  const [p] = await q('SELECT id, title FROM products WHERE detailed_at IS NULL AND store IS NOT NULL AND rank <= 12 ORDER BY rank, store LIMIT 1');
  const [c] = await q('SELECT count(*)::int AS n FROM products WHERE detailed_at IS NULL AND store IS NOT NULL AND rank <= 12');
  return p ? { ...p, left: c.n } : null;
}

/** Applies improvements in lib/catalog.js to products that are already saved. */
async function resort() {
  const rows = await q('SELECT id, title, type, category, kind FROM products');
  const moved = rows.map((p) => ({ p, c: classify(p.title, p.type || '') })).filter(({ p, c }) => c.category !== p.category || c.kind !== p.kind).map(({ p, c }) => ({ id: p.id, ...c }));
  if (moved.length) await q('UPDATE products p SET category = x.category, kind = x.kind, demand = NULL FROM jsonb_to_recordset($1::jsonb) AS x(id text, category text, kind text) WHERE p.id = x.id', [JSON.stringify(moved)]);
}

/** Re-run the tests for every product, or for one product when an id is given. */
export async function rescore(id = null) {
  if (!id) await resort();
  const settings = await loadSettings();
  const kinds = new Map((await q(`SELECT kind, count(DISTINCT store)::int AS n FROM products p JOIN stores s ON p.store=s.domain
    WHERE s.enabled AND rank BETWEEN 1 AND 25 AND last_seen>=now()-interval '48 hours' AND kind IS NOT NULL GROUP BY kind`)).map((r) => [r.kind, r.n]));
  const [{ n: scanned }] = await q(`SELECT count(DISTINCT store)::int AS n FROM products p JOIN stores s ON p.store=s.domain
    WHERE s.enabled AND rank BETWEEN 1 AND 25 AND last_seen>=now()-interval '48 hours'`);
  const rows = await q(`SELECT id, store, title, type, kind, images, price, price_mad, sell_price, cost, variants_count, weight_g, rank, prev_rank, demand, checks, score, confidence, tests
    FROM products WHERE $1::text IS NULL OR id = $1`, [id]);
  const fx=(await rates()).MAD||10;
  const changed = [];
  for (const p of rows) {
    if(p.price_mad!=null)p.price=p.price_mad/fx;
    const s = scoreProduct(p, { settings, storesWithKind: kinds.get(p.kind) ?? 0, storesScanned: scanned });
    const same = s.score === p.score && s.confidence === p.confidence && p.tests.length === s.tests.length && s.tests.every((t, i) => t.ratio === p.tests[i].ratio && t.why === p.tests[i].why);
    if (!same) changed.push({ id: p.id, ...s });
  }
  for (let i = 0; i < changed.length; i += 300) {
    await q(`UPDATE products p SET score = x.score, confidence = x.confidence, tests = x.tests
      FROM jsonb_to_recordset($1::jsonb) AS x(id text, score int, confidence int, tests jsonb) WHERE p.id = x.id`, [JSON.stringify(changed.slice(i, i + 300))]);
  }
  return changed.length;
}

export async function nextStore() {
  const [s] = await q(
    `SELECT domain, name FROM stores WHERE enabled AND (last_try_at IS NULL OR last_try_at < now() - interval '20 hours' OR (last_status LIKE 'Asked us%' AND last_try_at < now() - interval '1 minute'))
     ORDER BY (domain LIKE '%.ma') DESC, last_try_at NULLS FIRST, created_at, domain LIMIT 1`);
  return s ?? null;
}

// ---------- adding products by hand ----------
const cleanUrl = (u) => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.href.slice(0, 2000) : null; } catch { return null; } };

export async function preview(url) {
  await assertPublic(url);
  const u=new URL(url);
  const r=await (await reader(u.hostname))(u.pathname+u.search);
  if(!r?.ok)throw fail('Shop rules or availability prevent automatic reading. Use manual entry.',422);
  const p = parseProductPage(r.text, r.url);
  if (/^https:\/\/(?:www\.)?alicasa\.ma\//i.test(r.url)&&!p.wholesale)throw fail('Could not verify the wholesale unit price and minimum. Check the lot manually.',422);
  if (!p.title || (!p.isProduct && !p.price)) throw fail('No product found on that page. Use the "Save product" button in your browser, or type the details.', 422);
  return { ...p, url:r.url };
}

export async function addProduct(b) {
  const title = String(b.title || '').trim().slice(0, 300);
  if (!title) throw fail('Give the product a name.');
  const fx = await rates();
  const cur = String(b.currency || 'USD').toUpperCase();
  if ((b.price || b.cost) && !(cur in fx)) throw fail(`Unknown currency: ${cur}.`);
  const n = (v) => { const x = Number(v); return v !== '' && v != null && Number.isFinite(x) && x >= 0 ? x : null; };
  const url = cleanUrl(b.url);
  const images = [].concat(b.images || []).map(cleanUrl).filter((x) => x?.startsWith('https:')).slice(0, 10);
  if (url) {
    const [old] = await q('SELECT id FROM products WHERE url = $1', [url]);
    if (old) throw Object.assign(fail('You already saved this product.', 409), { id: old.id });
  }
  const id = `me:${crypto.randomUUID()}`, c = classify(title, String(b.type || ''));
  await q(`INSERT INTO products (id, title, type, category, kind, url, images, price, cost, variants_count, stage, price_mad)
           VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10,'shortlist',$11)`,
    [id, title, String(b.type || '').slice(0, 120), c.category, c.kind, url, JSON.stringify(images), toUsd(n(b.price), cur, fx), toUsd(n(b.cost), cur, fx), n(b.variants_count),cur==='MAD'?n(b.price):null]);
  return id;
}
