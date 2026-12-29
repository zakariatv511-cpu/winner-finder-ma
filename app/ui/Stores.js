'use client';
import { useEffect, useState } from 'react';
import { ago, api, useApp } from './lib';

export default function Stores() {
  const { version, refresh, say } = useApp();
  const [list, setList] = useState(null), [domain, setDomain] = useState(''), [busy, setBusy] = useState(''), [err, setErr] = useState('');
  useEffect(() => { api('stores').then(setList).catch((e) => setErr(e.message)); }, [version]);
  const run = async (key, fn) => { setBusy(key); setErr(''); try { await fn(); } catch (e) { setErr(e.message); } setBusy(''); refresh(); };
  const result = (r) => say(r.status === 'ok' ? `${r.store}: ${r.found} listings saved.` : r.status === 'waiting' ? `Stores asked us to slow down. Try again in ${Math.ceil(r.waitMs / 1000)} seconds.` : `${r.store}: ${r.status}`, r.status !== 'ok');
  return (
    <>
      <div className="head"><h1>Stores</h1><p className="muted">Refresh reads enabled stores again unless a shop requests a break.</p></div>
      <form className="addstore" onSubmit={(e) => { e.preventDefault(); run('add', async () => { result(await api('store', { method: 'POST', body: { domain: domain.trim() } })); setDomain(''); }); }}>
        <label className="field"><span>Add a Shopify or WooCommerce store</span><input required placeholder="shop.com" value={domain} onChange={(e) => setDomain(e.target.value)} /></label><button className="btn" disabled={Boolean(busy)}>{busy === 'add' ? 'Checking…' : 'Add store'}</button>
      </form>
      {err && <p className="err" role="alert">{err}</p>}
      <ul className="stores">{list?.map((s) => (
        <li key={s.domain} className={s.enabled ? '' : 'off'}>
          <div><b>{s.name}</b><span className="muted">{s.niche}</span></div>
          <p>{s.last_status === 'ok' ? `${s.found} listings, ${ago(s.last_scan_at)}` : s.last_status || 'Not scanned yet'}</p>
          <div className="row"><button className="btn quiet small" disabled={Boolean(busy) || !s.enabled} onClick={() => run(s.domain, async () => result(await api('scan', { method: 'POST', body: { domain: s.domain } })))}>{busy === s.domain ? 'Reading…' : 'Scan'}</button>
            <button className="link" onClick={() => run('t', () => api('store', { method: 'PATCH', body: { domain: s.domain, enabled: !s.enabled } }))}>{s.enabled ? 'Turn off' : 'Turn on'}</button>
            <button className="link danger" onClick={() => confirm(`Remove ${s.name}? Its saved products stay.`) && run('d', () => api('store', { method: 'DELETE', body: { domain: s.domain } }))}>Remove</button></div>
        </li>))}</ul>
    </>
  );
}
