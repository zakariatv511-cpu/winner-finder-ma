import {hosted} from './hosting.js';
import { DEFAULT_STORES } from './catalog.js';

// Same Postgres SQL in both places: Neon when DATABASE_URL is set, a local file database otherwise.
const g = globalThis;

export const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS stores (
    domain text PRIMARY KEY, name text NOT NULL, niche text, currency text, handle text,
    enabled boolean NOT NULL DEFAULT true, robots_ok boolean, robots_at timestamptz,
    last_scan_at timestamptz, last_try_at timestamptz, last_status text, found int NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS products (
    id text PRIMARY KEY, store text, title text NOT NULL, type text, category text NOT NULL, kind text,
    url text, images jsonb NOT NULL DEFAULT '[]', price double precision, compare_at double precision,
    variants_count int, weight_g int, published_at timestamptz, rank int, rank_day date, prev_rank int,
    stage text NOT NULL DEFAULT 'found', cost double precision, sell_price double precision, notes text,
    checks jsonb NOT NULL DEFAULT '{}', ad jsonb NOT NULL DEFAULT '{}', demand int,
    score int NOT NULL DEFAULT 0, confidence int NOT NULL DEFAULT 0, tests jsonb NOT NULL DEFAULT '[]',
    detailed_at timestamptz, first_seen timestamptz NOT NULL DEFAULT now(), last_seen timestamptz NOT NULL DEFAULT now())`,
  `ALTER TABLE products ADD COLUMN IF NOT EXISTS study jsonb, ADD COLUMN IF NOT EXISTS study_rev int NOT NULL DEFAULT 0, ADD COLUMN IF NOT EXISTS price_mad float8, ADD COLUMN IF NOT EXISTS arrival boolean NOT NULL DEFAULT false`,
  `CREATE INDEX IF NOT EXISTS products_score ON products (score DESC)`,
  `CREATE INDEX IF NOT EXISTS products_store ON products (store)`,
  `CREATE TABLE IF NOT EXISTS snapshots (
    product_id text NOT NULL REFERENCES products(id) ON DELETE CASCADE, day date NOT NULL, rank int, price double precision,
    PRIMARY KEY (product_id, day))`,
  `CREATE TABLE IF NOT EXISTS searches (keyword text PRIMARY KEY, demand int, checked_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS settings (key text PRIMARY KEY, value jsonb NOT NULL)`,
];

async function connect() {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  let run;
  if (url) {
    const { neon } = await import('@neondatabase/serverless');
    const sql = neon(url);
    run = (q, p = []) => sql.query(q, p);
  } else {
    if (hosted()) throw Object.assign(new Error('Connect your Neon database before starting the hosted app.'), { status: 503, code: 'NO_DB' });
    const { PGlite } = await import('@electric-sql/pglite');
    const { mkdirSync } = await import('node:fs');
    const dir = process.env.PGLITE_DIR || '.data/db';
    if (!dir.startsWith('memory:')) mkdirSync(dir, { recursive: true });
    const pg = new PGlite(dir);
    await pg.waitReady;
    run = async (q, p = []) => (await pg.query(q, p)).rows;
  }
  // Two cold starts can create the same table at once; the loser simply tries again.
  for (const q of SCHEMA) await run(q).catch(() => new Promise((r) => setTimeout(r, 400)).then(() => run(q)));
  await run(
    `INSERT INTO stores (domain, name, niche) SELECT * FROM jsonb_to_recordset($1::jsonb) AS x(domain text, name text, niche text)
     WHERE NOT EXISTS (SELECT 1 FROM settings WHERE key = 'seeded') ON CONFLICT DO NOTHING`,
    [JSON.stringify(DEFAULT_STORES.map(([domain, name, niche]) => ({ domain, name, niche })))]);
  await run(`INSERT INTO settings VALUES ('seeded', 'true') ON CONFLICT DO NOTHING`);
  return run;
}

export async function q(text, params) {
  g.__wpf_db ??= connect().catch((e) => { g.__wpf_db = null; throw e; });
  return (await g.__wpf_db)(text, params);
}

export async function getSetting(key, fallback = null) {
  const [r] = await q('SELECT value FROM settings WHERE key = $1', [key]);
  return r ? r.value : fallback;
}
export const setSetting = (key, value) =>
  q('INSERT INTO settings VALUES ($1, $2::jsonb) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value', [key, JSON.stringify(value)]);
