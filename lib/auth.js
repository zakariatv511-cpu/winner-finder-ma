import {hosted,cloud} from './hosting.js';
import { createHmac, createHash, timingSafeEqual } from 'node:crypto';
import { getSetting, setSetting } from './db.js';

const COOKIE = 'wpf_session', DAYS = 30;
const pw = () => process.env.APP_PASSWORD || '';
const eq = (a, b) => timingSafeEqual(createHash('sha256').update(String(a)).digest(), createHash('sha256').update(String(b)).digest());
const sign = (exp) => createHmac('sha256', `wpf:${pw()}`).update(String(exp)).digest('hex');

export function authState(req) {
  if (!pw()) return cloud() ? 'setup' : 'ok'; // on your own computer no password is needed
  const [exp, sig] = (req.cookies.get(COOKIE)?.value || '').split('.');
  return exp && sig && Number(exp) > Date.now() && eq(sig, sign(exp)) ? 'ok' : 'login';
}
export const cronAllowed = (req) => Boolean(process.env.CRON_SECRET) && eq(req.headers.get('authorization') || '', `Bearer ${process.env.CRON_SECRET}`);

export async function login(password) {
  const f = (await getSetting('login_fails')) || { n: 0, until: 0 };
  const now = Date.now();
  const n = f.until > now ? f.n : 0;
  if (n >= 10) return { error: 'Too many tries. Wait 15 minutes.', status: 429 };
  if (!pw() || !eq(password || '', pw())) {
    await setSetting('login_fails', { n: n + 1, until: now + 9e5 });
    return { error: 'Wrong password.', status: 401 };
  }
  await setSetting('login_fails', { n: 0, until: 0 });
  const exp = now + DAYS * 864e5;
  return { cookie: `${COOKIE}=${exp}.${sign(exp)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${DAYS * 86400}${hosted() ? '; Secure' : ''}` };
}
export const logoutCookie = `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
