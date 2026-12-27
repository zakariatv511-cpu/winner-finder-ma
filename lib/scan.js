import { q, getSetting, setSetting } from './db.js';
import { getPublic, assertPublic, UA } from './net.js';
import { parseCollection, parseProductPage, parseProductJs } from './parse.js';
import { localNames } from './market.js';
import { classify, NOT_A_PRODUCT } from './catalog.js';
import { robotsAllows } from './robots.js';
import { scoreProduct, DEFAULT_SETTINGS, marketSettings } from './score.js';

const HANDLES = ['best-sellers', 'bestsellers', 'best-selling', 'best-seller', 'meilleures-ventes'];
const today = () => new Date().toISOString().slice(0, 10);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const fail = (msg, status = 400) => Object.assign(new Error(msg), { status });

export async function loadSettings() {
  const saved = await getSetting('app');
  return { ...DEFAULT_SETTINGS, ...(saved ?? marketSettings(await rates())) };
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
async function pause(seconds) { const ms = Math.max(60, seconds || 60) * 1000; await setSetting('cooldown_until', Date.now() + ms); return ms; }

async function robotsFor(store) {
  if (store.robots_at && Date.now() - new Date(store.robots_at) < 7 * 864e5 && store.robots_ok !== null) return store.robots_ok;
  const r = await getPublic(`https://${store.domain}/robots.txt`, { timeout: 10000, maxBytes: 5e5, accept: 'text/plain' });
  if (r.status === 429) throw Object.assign(new Error('limited'), { retryAfter: r.retryAfter || 60 });
  if (r.status >= 500) throw new Error('The store is not answering right now.');
  const ok = r.ok ? robotsAllows(r.text, '/products/x.js') && (store.handle ? [store.handle] : HANDLES).every(h=>robotsAllows(r.text, '/collections/'+h)) : r.status === 404;
  await q('UPDATE stores SET robots_ok = $2, robots_at = now() WHERE domain = $1', [store.domain, ok]);
  return ok;
}

/** Scan one store. Never throws for store problems: the reason is saved and returned. */
export async function scanStore(domain) {
  const [store] = await q('SELECT * FROM stores WHERE domain = $1', [domain]);
  if (!store) throw fail('Store not found.', 404);
  const wait = await cooldownMs();
  if (wait) return { store: store.name, domain, status: 'waiting', waitMs: wait };
  const done = async (status, extra = {}) => {
    await q('UPDATE stores SET last_try_at = now(), last_status = $2 WHERE domain = $1', [domain, status]);
    return { store: store.name, domain, status, ...extra };
  };
  try {
    if (!(await robotsFor(store))) return done('This store asks robots not to read it, so it is skipped.');
    let list = [], handle = null;
    for (const h of store.handle ? [store.handle] : HANDLES) {
      const r = await getPublic(`https://${domain}/collections/${h}`);
      if (r.status === 429) { const waitMs = await pause(r.retryAfter); await done('Asked us to slow down. It will be tried again.'); return { store: store.name, domain, status: 'waiting', waitMs }; }
      if (r.status === 403) return done('This store blocks automated reading.');
      if (r.ok) list = parseCollection(r.text, r.url);
      if (list.length) { handle = h; break; }
      await sleep(1200);
    }
    if (!list.length) {
      if (store.handle) await q('UPDATE stores SET handle = NULL WHERE domain = $1', [domain]);
      return done('No readable best-seller page found.');
    }
    const found = await saveList(store, list);
    await q('UPDATE stores SET last_scan_at = now(), handle = $2, found = $3, currency = $4 WHERE domain = $1', [domain, handle, found, list[0].currency]);
    await checkDemand(4);
    await rescore();
    return done('ok', { found });
  } catch (e) {
    if (e.retryAfter) return { store: store.name, domain, status: 'waiting', waitMs: await pause(e.retryAfter) };
    return done(e.name === 'TimeoutError' ? 'The store took too long to answer.' : e.status === 400 ? e.message : 'Could not read this store. Try again later.');
  }
}

export async function saveList(store, list) {
  const fx = await rates();
  const rows = list.filter((p) => !NOT_A_PRODUCT.test(p.title)).map((p, i) => ({
    id: `${store.domain}:${p.sid}`, title: p.title.slice(0, 300), type: p.type.slice(0, 120), ...classify(p.title, p.type),
    url: p.url, images: p.image ? [p.image] : [], price: toUsd(p.price, p.currency, fx), price_mad:p.currency==='MAD'?p.price:null, rank: i + 1,
  }));
  const day = today();
  // rank/prev_rank only roll over on a new day, so scanning twice in one day never fakes a trend.
  await q(
    `INSERT INTO products (id, store, title, type, category, kind, url, images, price, price_mad, rank, rank_day)
     SELECT x.id, $2, x.title, x.type, x.category, x.kind, x.url, x.images, x.price, x.price_mad, x.rank, $3::date
     FROM jsonb_to_recordset($1::jsonb) AS x(id text, title text, type text, category text, kind text, url text, images jsonb, price double precision, price_mad double precision, rank int)
     ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title, type = EXCLUDED.type, category = EXCLUDED.category, kind = EXCLUDED.kind,
       url = EXCLUDED.url, price = COALESCE(EXCLUDED.price, products.price), price_mad=COALESCE(EXCLUDED.price_mad,products.price_mad), last_seen = now(),
       images = CASE WHEN jsonb_array_length(products.images) > 1 THEN products.images ELSE EXCLUDED.images END,
       prev_rank = CASE WHEN products.rank_day < EXCLUDED.rank_day THEN products.rank ELSE products.prev_rank END,
       rank = EXCLUDED.rank, rank_day = EXCLUDED.rank_day`,
    [JSON.stringify(rows), store.domain, day]);
  await q(
    `UPDATE products SET prev_rank = CASE WHEN rank_day < $3::date THEN rank ELSE prev_rank END, rank = NULL, rank_day = $3::date
     WHERE store = $1 AND rank IS NOT NULL AND NOT (id IN (SELECT jsonb_array_elements_text($2::jsonb)))`,
    [store.domain, JSON.stringify(rows.map((r) => r.id)), day]);
  await q(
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
    const r = await getPublic(`${p.url}.js`, { timeout: 12000, accept: 'application/json' });
    if (r.status === 429) return { status: 'waiting', waitMs: await pause(r.retryAfter) };
    if (r.ok) {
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
  const kinds = new Map((await q('SELECT kind, count(DISTINCT store)::int AS n FROM products WHERE rank IS NOT NULL AND store IS NOT NULL AND kind IS NOT NULL GROUP BY kind')).map((r) => [r.kind, r.n]));
  const [{ n: scanned }] = await q('SELECT count(DISTINCT store)::int AS n FROM products WHERE rank IS NOT NULL AND store IS NOT NULL');
  const rows = await q(`SELECT id, store, title, type, kind, images, price, sell_price, cost, variants_count, weight_g, rank, prev_rank, demand, checks, score, confidence, tests
    FROM products WHERE $1::text IS NULL OR id = $1`, [id]);
  const changed = [];
  for (const p of rows) {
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
  const { origin, pathname } = new URL(url);
  const rb = await getPublic(`${origin}/robots.txt`, { timeout: 8000, maxBytes: 5e5, accept: 'text/plain' }).catch(() => null);
  if (!rb || (!rb.ok && rb.status!==404)) throw fail('Could not confirm the shop’s collection rules. Use manual entry.',422);
  if (rb?.ok && !/<html/i.test(rb.text) && !robotsAllows(rb.text, pathname)) throw fail('That shop asks robots not to read its pages. Use the "Save product" button in your browser, or type the details.', 422);
  const r = await getPublic(url).catch((e) => { throw e.status ? e : fail('That shop did not answer. Use the "Save product" button in your browser, or type the details.', 422); });
  if (!r.ok) throw fail('That shop blocks automatic reading. Use the "Save product" button in your browser, or type the details.', 422);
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
