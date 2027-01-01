import {enqueue} from '../../../lib/dispatch.js';
import {cloud,netlify} from '../../../lib/hosting.js';
import {after} from 'next/server';
import {begin,execute,progress,picks,saveModel} from '../../../lib/refresh.js';
import { prepare,saveStudy,brief } from '../../../lib/workspace.js';
import { searchKinds,asOf,assess } from '../../../lib/market.js';
import { q, setSetting } from '../../../lib/db.js';
import { authState, cronAllowed, login, logoutCookie } from '../../../lib/auth.js';
import * as S from '../../../lib/scan.js';
import { parseCsv } from '../../../lib/parse.js';
import { DEFAULT_SETTINGS, MANUAL_CHECKS, adVerdict, economics, atLocalPrice, forStorage } from '../../../lib/score.js';
import { CATEGORIES } from '../../../lib/catalog.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const { fail } = S;
const json = (data, status = 200, headers = {}) => Response.json(data, { status, headers: { 'cache-control': 'no-store', ...headers } });
const STAGES = ['found', 'shortlist', 'testing', 'winner', 'rejected'];
const SORTS = {
  local: "(price_mad IS NOT NULL) DESC, rank NULLS LAST, score DESC", quality:"confidence DESC, score DESC",
  score: 'score DESC, confidence DESC, rank NULLS LAST', rank: 'rank NULLS LAST, score DESC',
  rising: '(prev_rank - rank) DESC NULLS LAST, score DESC', new: 'published_at DESC NULLS LAST, first_seen DESC',
  added: 'first_seen DESC, score DESC', cheap: 'price NULLS LAST', expensive: 'price DESC NULLS LAST',
};

const settingsFor = (v) => {
  const out = {};
  const lim = { shippingCost: [0, 1000], deliveryRate: [1, 100], minProfit: [0, 10000], priceMin: [0, 100000], priceMax: [0, 100000], minOrders: [1, 1000] };
  for (const [k, [a, b]] of Object.entries(lim)) if (k in v) {
    const n = Number(v[k]);
    if (v[k] === '' || !Number.isFinite(n) || n < a || n > b) throw fail(`${k}: enter a number from ${a} to ${b}.`);
    out[k] = n;
  }
  if ('currency' in v) out.currency = String(v.currency).toUpperCase().slice(0, 3);
  return out;
};

const withMath = (p, s) => ({ ...p, checkPrices:p.stage==='winner'&&(!p.study||assess(p.id,p.study).status!=='VALIDATED_FOR_ROUTE'), economics: economics(p, s), verdict: adVerdict(p, s) });

const ROUTES = {
  'POST refresh':()=>launch('manual'),
  'GET progress':()=>progress(),
  'GET today':()=>picks(),
  'PUT supplier-model':(_,b)=>saveModel(b),
  'PUT study':(_,b)=>saveStudy(b),
  'GET brief':()=>brief(),
  'GET alternatives':async(req)=>{
    const id=new URL(req.url).searchParams.get('id');
    return q(`SELECT DISTINCT ON (c.store) c.store, c.title, c.url, c.price_mad, c.images->>0 AS image,
        to_char(c.last_seen AT TIME ZONE 'Africa/Casablanca','YYYY-MM-DD') AS observed
      FROM products c JOIN products p ON (c.kind=p.kind OR (p.id='research:curl-kit' AND c.kind='hair brush'))
      WHERE p.id=$1 AND c.id<>p.id AND c.store IS NOT NULL AND c.store IS DISTINCT FROM p.store
       AND c.price_mad>0 AND c.url LIKE 'https://%' AND c.last_seen>=now()-interval '7 days'
       AND c.last_seen<=now() AND c.rank IS NOT NULL
      ORDER BY c.store,c.price_mad,c.id LIMIT 8`,[id]);
  },
  'GET status': async () => {
    const [c] = await q(`SELECT count(*)::int AS products, count(*) FILTER(WHERE price_mad IS NOT NULL AND id<>'research:curl-kit')::int AS local,
    count(*) FILTER(WHERE prev_rank>rank)::int AS rising, count(*) FILTER(WHERE study IS NOT NULL AND stage<>'rejected')::int AS studied, count(*) FILTER (WHERE stage='winner')::int AS winners FROM products`);
    const stages = Object.fromEntries((await q('SELECT stage, count(*)::int AS n FROM products GROUP BY stage')).map((r) => [r.stage, r.n]));
    const [st] = await q('SELECT count(*) FILTER (WHERE last_scan_at IS NOT NULL)::int AS scanned, count(*)::int AS total, max(last_scan_at) AS last FROM stores WHERE enabled');
    return { ...c, today:asOf(), stages, stores: st, settings: await S.loadSettings(), rates: await S.rates(), categories: CATEGORIES, manualChecks: MANUAL_CHECKS, cloud: cloud() };
  },
  'GET products': async (req) => {
    const u = new URL(req.url).searchParams, where = [], args = [];
    const add = (sql, v) => { args.push(v); where.push(sql.replaceAll('?', `$${args.length}`)); };
    const stage = u.get('stage');
    if (STAGES.includes(stage)) add('stage = ?', stage); else if (stage !== 'any') where.push(`stage <> 'rejected'`);
    if (CATEGORIES.includes(u.get('category'))) add('category = ?', u.get('category'));
    if (u.get('store')) add('store = ?', u.get('store'));
    const term=u.get('q')?.trim().slice(0,80);
    if(term) {
      args.push('%'+term.replace(/[\\%_]/g,'\\$&')+'%',searchKinds(term));
      const n=args.length;
      where.push(`(title ILIKE $${n-1} OR kind ILIKE $${n-1} OR type ILIKE $${n-1} OR store ILIKE $${n-1} OR kind=ANY($${n}::text[]))`);
    }
    if (u.get('market')==='local') where.push("price_mad IS NOT NULL AND id<>'research:curl-kit'");
    if (u.get('market')==='global') where.push('price_mad IS NULL');
    if (u.get('market')==='rising') where.push('prev_rank>rank');
    if (u.get('market')==='studied') where.push('study IS NOT NULL');
    if (u.get('photos')==='yes') where.push("jsonb_array_length(images)>0");
    if (u.get('period')==='7') where.push("last_seen >= now()-interval '7 days'");
    for(const [key,sign] of [['low','>='],['high','<=']]){
      const val=u.get(key);
      if(val && Number.isFinite(+val)&&+val>=0) {
        const madRate=(await S.rates()).MAD||10;
        add(`COALESCE(sell_price,price_mad/${Number(madRate)},price) ${sign} ?`,Number(val));
      }
    }
    if (Number(u.get('min')) > 0) add('score >= ?', Math.min(100, Math.round(Number(u.get('min')))));
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const limit = Math.min(500, Math.max(1, parseInt(u.get('limit')) || 48)), offset = Math.max(0, parseInt(u.get('offset')) || 0);
    const [{ n }] = await q(`SELECT count(*)::int AS n FROM products ${w}`, args);
    const items = await q(
      `SELECT id, store, title, category, kind, url, images, price, price_mad, sell_price, cost, rank, prev_rank, stage, score, confidence, ad, first_seen,last_seen,
        study,study->>'city' AS study_city, (SELECT name FROM stores WHERE stores.domain=products.store) AS store_name,
        (SELECT count(*)::int FROM jsonb_array_elements(tests) t WHERE t->>'status' = 'pass') AS passed,
        (SELECT count(*)::int FROM jsonb_array_elements(tests) t WHERE t->>'status' <> 'unknown') AS known
       FROM products ${w} ORDER BY ${Object.hasOwn(SORTS,u.get('sort')) ? SORTS[u.get('sort')] : SORTS.score}, id LIMIT ${limit} OFFSET ${offset}`, args);
    const s = await S.loadSettings();
    const fx=await S.rates();
    return { total: n, items: items.map((p) => withMath(atLocalPrice(p,fx), s)) };
  },
  'GET product': async (req) => {
    const id = new URL(req.url).searchParams.get('id');
    const [p] = await q('SELECT p.*, s.name AS store_name FROM products p LEFT JOIN stores s ON s.domain = p.store WHERE p.id = $1', [id]);
    if (!p) throw fail('Product not found.', 404);
    const history = await q(`SELECT to_char(day, 'YYYY-MM-DD') AS day, rank, price FROM snapshots WHERE product_id = $1 ORDER BY snapshots.day DESC LIMIT 60`, [id]);
    return { ...withMath(atLocalPrice(p,await S.rates()), await S.loadSettings()), history: history.reverse() };
  },
  'PATCH product': async (req, b) => {
    const set = [], args = [b.id];
    const put = (col, v, cast = '') => { args.push(v); set.push(`${col} = $${args.length}${cast}`); };
    if ('stage' in b) { if(b.stage==='winner') throw fail('Save two profitable settled batches in Morocco Lab to validate a route.',409); if (!STAGES.includes(b.stage)) throw fail('Unknown stage.'); put('stage', b.stage); }
    for (const k of ['cost', 'sell_price']) if (k in b) {
      const n = b[k] === null || b[k] === '' ? null : Number(b[k]);
      if (n !== null && !(n >= 0 && n < 1e6)) throw fail('Enter a valid amount.');
      put(k, n);
    }
    if ('notes' in b) put('notes', String(b.notes ?? '').slice(0, 5000));
    // checks and ad are merged key by key (null clears a key), so quick edits never overwrite each other.
    const merge = (col, keys, valid) => {
      const entries = Object.entries(b[col] || {}).filter(([k, v]) => keys.includes(k) && (v === null || valid(v)));
      if (!entries.length) throw fail('Enter a valid number.');
      args.push(entries.filter(([, v]) => v === null).map(([k]) => k), JSON.stringify(Object.fromEntries(entries.filter(([, v]) => v !== null))));
      set.push(`${col} = (${col} - $${args.length - 1}::text[]) || $${args.length}::jsonb`);
    };
    if ('checks' in b) merge('checks', MANUAL_CHECKS.map((c) => c.id), (v) => typeof v === 'boolean');
    if ('ad' in b) merge('ad', ['spend', 'impressions', 'clicks', 'orders'], (v) => typeof v === 'number' && v >= 0 && v < 1e9);
    if (!set.length) throw fail('Nothing to change.');
    const r = await q(`UPDATE products SET ${set.join(', ')} WHERE id = $1 RETURNING id`, args);
    if (!r.length) throw fail('Product not found.', 404);
    if ('cost' in b || 'sell_price' in b || 'checks' in b) await S.rescore(b.id);
    return ROUTES['GET product']({ url: `http://x/?id=${encodeURIComponent(b.id)}` });
  },
  'DELETE product': async (req, b) => { await q('DELETE FROM products WHERE id = $1', [b.id]); return { ok: true }; },
  'POST product': async (req, b) => { const id = await S.addProduct(b); await S.checkDemand(1); await S.rescore(); return { id }; },
  'POST preview': (req, b) => S.preview(String(b.url || '')),
  'POST import': async (req, b) => {
    const rows = parseCsv(String(b.csv || '').slice(0, 3e6)).slice(0, 1000);
    if (!rows.length) throw fail('That file has no rows.');
    const pick = (r, ...names) => { for (const n of names) if (r[n]) return r[n]; return ''; };
    let added = 0; const skipped = [];
    for (const [i, r] of rows.entries()) {
      const money = (v) => String(v).replace(/[^\d.,]/g, '').replace(/,(\d{1,2})$/, '.$1').replace(/,/g, '');
      try {
        await S.addProduct({ title: pick(r, 'title', 'name', 'product'), url: pick(r, 'url', 'link'), images: pick(r, 'image', 'images', 'image_url', 'photo').split(/[|\s]+/).filter(Boolean), price: money(pick(r, 'price', 'price_usd')), cost: money(pick(r, 'cost', 'cost_usd')), currency: pick(r, 'currency') || (r.price_usd||r.cost_usd?'USD':'MAD'), type: pick(r, 'type', 'category') });
        added++;
      } catch (e) { if (!e.status) throw e; if (skipped.length < 20) skipped.push(`Row ${i + 2}: ${e.message}`); }
    }
    await S.rescore();
    return { added, skipped };
  },
  'GET export': async () => {
    const rows = await q(`SELECT p.title, p.category, p.kind, COALESCE(s.name, 'Added by me') AS store, p.price AS price_usd, p.cost AS cost_usd, p.score, p.stage, p.rank, p.url, p.images->>0 AS image, p.notes FROM products p LEFT JOIN stores s ON s.domain = p.store ORDER BY p.score DESC`);
    const cols = ['title', 'category', 'kind', 'store', 'price_usd', 'cost_usd', 'score', 'stage', 'rank', 'url', 'image', 'notes'];
    const cell = (v) => { let t = v == null ? '' : String(v); if (/^[=+\-@\t\r]/.test(t) && typeof v !== 'number') t = `'${t}`; return `"${t.replace(/"/g, '""')}"`; };
    return new Response('\uFEFF' + [cols.join(','), ...rows.map((r) => cols.map((c) => cell(r[c])).join(','))].join('\r\n'), { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="products.csv"' } });
  },
  'GET stores': () => q('SELECT domain, name, niche, enabled, last_scan_at, last_try_at, last_status, found FROM stores ORDER BY created_at, name'),
  'POST store': async (req, b) => {
    let host; try { host = new URL(/^https?:\/\//i.test(b.domain) ? b.domain : `https://${b.domain}`).hostname.toLowerCase(); } catch { throw fail('Type a store address like shop.com.'); }
    const { assertPublic } = await import('../../../lib/net.js');
    await assertPublic(`https://${host}/`);
    const [old] = await q('SELECT domain FROM stores WHERE domain = ANY($1)', [[host, host.startsWith('www.') ? host.slice(4) : `www.${host}`]]);
    if (old) throw fail('That store is already in your list.', 409);
    const name = host.replace(/^www\./, '').split('.')[0];
    await q('INSERT INTO stores (domain, name, niche) VALUES ($1, $2, $3)', [host, name[0].toUpperCase() + name.slice(1), 'Added by me']);
    return S.scanStore(host);
  },
  'PATCH store': async (req, b) => { await q('UPDATE stores SET enabled = $2 WHERE domain = $1', [b.domain, Boolean(b.enabled)]); return { ok: true }; },
  'DELETE store': async (req, b) => { await q('DELETE FROM stores WHERE domain = $1', [b.domain]); return { ok: true }; },
  // One small step per call, so every request fits inside Vercel's free time limit.
  'POST scan': async (req, b) => {
    if (b.domain) return S.scanStore(b.domain);
    const s = await S.nextStore();
    if (s) return S.scanStore(s.domain);
    const [c] = await q('SELECT count(*)::int AS n FROM stores WHERE enabled');
    return { status: 'done', stores: c.n };
  },
  'POST detail': async (req, b) => {
    if (b.id) return S.detail(b.id);
    const n = await S.nextDetail();
    if (!n) { const more = await S.checkDemand(5); if (more) await S.rescore(); return { status: more ? 'searches' : 'done' }; }
    return { ...(await S.detail(n.id)), title: n.title, left: n.left - 1 };
  },
  'PUT settings': async (req, b) => {
    const s = { ...DEFAULT_SETTINGS, ...(await S.loadSettings()), ...settingsFor(b) };
    if (s.priceMin > s.priceMax) throw fail('The lowest price must be under the highest price.');
    const fx=await S.rates();
    if (!Object.hasOwn(fx,s.currency)) throw fail('Unknown currency.');
    await setSetting('app', forStorage(s,fx)); await S.rescore();
    return s;
  },
};

async function launch(trigger){
 const batch=await begin(trigger);
 if(!batch)return progress();
 if(netlify())await enqueue(batch.job);
 else after(async()=>{await execute(batch)});
 return batch.job;
}
async function cron(){
 await prepare();
 return launch('cron');
}

async function handle(req, { params }) {
  const key = `${req.method} ${(await params).path.join('/')}`;
  try {
    if (key === 'GET cron') return cronAllowed(req) ? json(await cron()) : json({ error: 'Not allowed.' }, 401);
    if (req.method !== 'GET') {
      const site = req.headers.get('sec-fetch-site');
      if (site && site !== 'same-origin') return json({ error: 'Not allowed.' }, 403);
      if (!req.headers.get('content-type')?.includes('application/json')) return json({ error: 'Not allowed.' }, 415);
    }
    const body = req.method === 'GET' ? {} : await req.json().catch(() => null);
    if (!body || typeof body !== 'object') return json({ error: 'Bad request.' }, 400);
    if (key === 'POST login') { const r = await login(body.password); return r.cookie ? json({ ok: true }, 200, { 'set-cookie': r.cookie }) : json({ error: r.error }, r.status); }
    if (key === 'POST logout') return json({ ok: true }, 200, { 'set-cookie': logoutCookie });
    const auth = authState(req);
    if (auth !== 'ok') return json({ error: auth === 'setup' ? 'Set APP_PASSWORD and restart Winner Finder.' : 'Please sign in.', auth }, auth === 'setup' ? 503 : 401);
    const fn = ROUTES[key];
    if (!fn) return json({ error: 'Not found.' }, 404);
    await prepare();
    const out = await fn(req, body);
    return out instanceof Response ? out : json(out);
  } catch (e) {
    if (e.status) return json({ error: e.message, code: e.code, id: e.id }, e.status);
    console.error('Winner Finder request failed', req.method, e instanceof TypeError ? 'TypeError' : 'ServerError');
    return json({ error: 'Something went wrong. Try again.' }, 500);
  }
}
export { handle as GET, handle as POST, handle as PATCH, handle as PUT, handle as DELETE };
