import dns from 'node:dns/promises';
import net from 'node:net';

export const UA = 'WinningProductFinder/1.0 (product research; follows robots.txt and Retry-After)';

export function isPrivateIp(ip) {
  if (net.isIPv6(ip)) {
    const x = ip.toLowerCase();
    if (x.startsWith('::ffff:')) { const v4 = x.slice(7); return net.isIPv4(v4) ? isPrivateIp(v4) : true; }
    return !/^[23]/.test(x); // only global unicast is allowed
  }
  const [a, b] = ip.split('.').map(Number);
  return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b < 128) ||
    (a === 169 && b === 254) || (a === 172 && b >= 16 && b < 32) || (a === 192 && (b === 168 || b === 0)) || (a === 198 && (b === 18 || b === 19));
}

const bad = (msg) => Object.assign(new Error(msg), { status: 400 });

export async function assertPublic(raw) {
  let u;
  try { u = new URL(raw); } catch { throw bad('That link is not valid.'); }
  if (u.protocol !== 'https:' || u.port || u.username || u.password) throw bad('Use a normal https:// link.');
  if (net.isIP(u.hostname.replace(/^\[|\]$/g, '')) || !u.hostname.includes('.')) throw bad('Use a shop web address, not an IP.');
  let list;
  try { list = await dns.lookup(u.hostname, { all: true }); } catch { throw bad(`Could not find ${u.hostname}. Check the spelling.`); }
  if (!list.length || list.some((x) => isPrivateIp(x.address))) throw bad('That address is not a public website.');
  return u;
}

/** GET a public page. Every redirect hop is checked again, and the size is capped. */
export async function getPublic(raw, { timeout = 20000, maxBytes = 6e6, accept = 'text/html', redirects = true } = {}) {
  let url = raw;
  const signal = AbortSignal.timeout(timeout);
  for (let hop = 0; hop < 5; hop++) {
    const u = await assertPublic(url);
    const res = await fetch(u, { redirect: 'manual', signal, headers: { 'user-agent': UA, accept, 'accept-language': 'en' } });
    if (redirects && res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      await res.body?.cancel();
      url = new URL(res.headers.get('location'), u).href.replace(/^http:/, 'https:');
      continue;
    }
    const chunks = []; let size = 0;
    if (res.body) for await (const c of res.body) { size += c.length; if (size > maxBytes) throw new Error('That page is too large to read.'); chunks.push(c); }
    const retry = res.headers.get('retry-after');
    return { location: res.headers.get('location'), status: res.status, ok: res.ok, url: u.href, text: Buffer.concat(chunks).toString('utf8'), retryAfter: retry ? Math.max(1, Number(retry) || Math.ceil((Date.parse(retry)-Date.now())/1000) || 60) : null };
  }
  throw new Error('Too many redirects.');
}
