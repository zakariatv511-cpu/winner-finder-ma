'use client';
import { useState } from 'react';
import { api, useApp } from './lib';

const MONEY = ['shippingCost', 'minProfit', 'priceMin', 'priceMax'];
export default function Settings() {
  const { status, refresh, say } = useApp();
  const init = () => { const s = status.settings, r = status.rates[s.currency] || 1; return Object.fromEntries(Object.entries(s).map(([k, v]) => [k, MONEY.includes(k) ? String(Math.round(v * r * 100) / 100) : String(v)])); };
  const [f, setF] = useState(init), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const put = (k) => (e) => setF({ ...f, [k]: e.target.value.replace(',', '.') });
  const currency = (e) => { const a = status.rates[f.currency] || 1, b = status.rates[e.target.value] || 1; setF({ ...f, currency: e.target.value, ...Object.fromEntries(MONEY.map((k) => [k, f[k] === '' ? '' : String(Math.round((Number(f[k]) / a) * b * 100) / 100)])) }); };
  const save = async (e) => {
    e.preventDefault(); setErr('');
    if (MONEY.concat('deliveryRate', 'minOrders').some((k) => f[k] === '' || !(Number(f[k]) >= 0))) return setErr('Fill every box with a number.');
    setBusy(true); const r = status.rates[f.currency] || 1;
    try { await api('settings', { method: 'PUT', body: { ...f, ...Object.fromEntries(MONEY.map((k) => [k, Number(f[k]) / r])) } }); say('Saved. Every product was tested again.'); refresh(); } catch (x) { setErr(x.message); } setBusy(false);
  };
  const N = (k, label, hint) => <label className="field"><span>{label}</span><input inputMode="decimal" value={f[k]} onChange={put(k)} /><em>{hint}</em></label>;
  return (
    <>
      <div className="head"><h1>Settings</h1><p className="muted">These settings affect discovery estimates. Verify route costs in Morocco Lab.</p></div>
      <form className="panel" onSubmit={save}>
        <label className="field"><span>Currency</span><select value={f.currency} onChange={currency}>{Object.keys(status.rates).sort().map((c) => <option key={c}>{c}</option>)}</select><em>Catalog currency. Morocco Lab always uses DH.</em></label>
        {N('shippingCost', 'Delivery cost per order', 'What you pay to send one parcel.')}
        {N('deliveryRate', 'Orders that get paid, in %', 'Use 100 for card payments. For cash on delivery, use your real delivered rate.')}
        {N('minProfit', 'Profit goal per order', 'Before ads. This is what you can spend to win an order.')}
        {N('priceMin', 'Lowest selling price', 'Cheaper products rarely cover the ads.')}
        {N('priceMax', 'Highest selling price', 'Above this, people think longer before buying.')}
        {N('minOrders', 'Orders for a promising ad signal', 'Settled batches in Morocco Lab determine validation.')}
        {err && <p className="err" role="alert">{err}</p>}
        <button className="btn" disabled={busy}>{busy ? 'Saving…' : 'Save settings'}</button>
      </form>
      <div className="row after"><a className="btn quiet" href="/api/export" download>Download all products (CSV)</a>{status.cloud && <button className="btn quiet" onClick={async () => { await api('logout', { method: 'POST', body: {} }).catch(() => {}); location.reload(); }}>Sign out</button>}</div>
    </>
  );
}
