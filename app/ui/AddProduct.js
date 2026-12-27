'use client';
import { useEffect, useRef, useState } from 'react';
import { api, useApp } from './lib';
import { Dialog } from './Product';
import { Photo } from './Card';

// Runs on any shop page the user is viewing and sends only the product's public details to this app.
const code = (origin) => `javascript:(()=>{const m=n=>document.querySelector('meta[property="'+n+'"],meta[name="'+n+'"]')?.content||'';let p={};for(const s of document.querySelectorAll('script[type="application/ld+json"]')){try{const j=JSON.parse(s.textContent);const f=[j,j['@graph']].flat(3).find(x=>x&&/Product/.test(x['@type']));if(f){p=f;break}}catch(e){}}const o=[p.offers].flat()[0]||{};const i=[p.image].flat()[0];const big=[...document.images].filter(x=>x.naturalWidth>250).sort((a,b)=>b.width*b.height-a.width*a.height)[0];const d={title:(p.name||m('og:title')||document.title).slice(0,200),url:location.href.split('#')[0].slice(0,1500),image:(i&&i.url)||(typeof i=='string'?i:'')||m('og:image')||(big?big.src:''),price:o.price||o.lowPrice||m('product:price:amount')||m('og:price:amount'),currency:o.priceCurrency||m('product:price:currency')||m('og:price:currency')};window.open('${origin}/#add='+encodeURIComponent(JSON.stringify(d)),'_blank')})()`;

export default function AddProduct({ initial, close }) {
  const { refresh, say, open, cur, status } = useApp();
  const filled = Boolean(initial.title);
  const known = (c) => (c && c.toUpperCase() in status.rates ? c.toUpperCase() : cur);
  const [link, setLink] = useState(initial.url || ''), [busy, setBusy] = useState(''), [err, setErr] = useState('');
  const [f, setF] = useState(filled ? { ...initial, currency: known(initial.currency), cost: '' } : null);
  const mark = useRef(), file = useRef();
  useEffect(() => { mark.current?.setAttribute('href', code(location.origin)); }, [f]);

  const read = async (e) => {
    e.preventDefault(); setBusy('read'); setErr('');
    try { const d = await api('preview', { method: 'POST', body: { url: link.trim() } }); setF({ title: d.title, url: link.trim(), images: d.images, price: d.price ?? '', currency: known(d.currency), wholesale:d.wholesale, cost: '', type: d.type, variants_count: d.variants_count }); }
    catch (x) { setErr(x.message); } setBusy('');
  };
  const save = async (e) => {
    e.preventDefault(); setBusy('save'); setErr('');
    try { const r = await api('product', { method: 'POST', body: f }); refresh(); close(); say('Saved to your shortlist.'); open(r.id); }
    catch (x) { if (x.id) { close(); open(x.id); say(x.message); } else setErr(x.message); } setBusy('');
  };
  const upload = async (e) => {
    const x = e.target.files?.[0]; e.target.value = ''; if (!x) return; setErr('');
    if (x.size > 3e6) return setErr('That file is over 3 MB. Split it in two.');
    setBusy('csv');
    try { const r = await api('import', { method: 'POST', body: { csv: await x.text() } }); refresh(); if (r.skipped.length) setErr(`${r.added} added. ${r.skipped.join(' ')}`); else { close(); say(`${r.added} products added.`); } } catch (y) { setErr(y.message); } setBusy('');
  };
  const put = (k) => (e) => setF({ ...f, [k]: e.target.value });

  return (
    <Dialog close={close} label="Add product" className="modal">
      <h2>Add product</h2>
      {err && <p className="err" role="alert">{err}</p>}
      {!f ? <>
        <form onSubmit={read}><label className="field"><span>Product link</span><input type="url" required autoFocus placeholder="https://" value={link} onChange={(e) => setLink(e.target.value)} /></label>
          <div className="row"><button className="btn" disabled={Boolean(busy)}>{busy === 'read' ? 'Reading…' : 'Get product'}</button><button type="button" className="btn quiet" onClick={() => setF({ title: '', url: link, images: [], price: '', currency: cur, cost: '' })}>Type it myself</button></div></form>
        <hr />
        <h3>Save from any website</h3><p>Drag this button to your bookmarks bar. On any product page, such as AliExpress or Amazon, click it to save the product here.</p>
        <a ref={mark} className="btn quiet mark" onClick={(e) => e.preventDefault()}>Save product</a>
        <hr />
        <h3>Add many at once</h3><p>Upload a CSV file with columns named title, price, cost, url and image. Prices default to MAD. Use currency for other markets.</p>
        <input ref={file} type="file" accept=".csv,text/csv" hidden onChange={upload} /><button className="btn quiet" disabled={Boolean(busy)} onClick={() => file.current.click()}>{busy === 'csv' ? 'Adding…' : 'Choose CSV file'}</button>
      </> : <form onSubmit={save}>
        {f.images?.[0] && <div className="add-photo"><Photo key={f.images[0]} src={f.images[0]} alt="" w={400} /></div>}
        <label className="field"><span>Name</span><input required value={f.title} onChange={put('title')} /></label>
         {f.wholesale&&<p className="notice">Wholesale price per unit. Minimum {f.wholesale.min} pieces · {f.wholesale.bulk} DH before freight. Confirm landed cost separately.</p>}
        <div className="three"><label className="field"><span>{f.wholesale?'Listed unit price':'Selling price'}</span><input inputMode="decimal" value={f.price} onChange={put('price')} /></label><label className="field"><span>Supplier cost</span><input inputMode="decimal" value={f.cost} onChange={put('cost')} /></label>
          <label className="field"><span>Currency</span><select value={f.currency} onChange={put('currency')}>{Object.keys(status.rates).sort().map((c) => <option key={c}>{c}</option>)}</select></label></div>
        <label className="field"><span>Photo link</span><input value={f.images?.[0] || ''} onChange={(e) => setF({ ...f, images: [e.target.value, ...(f.images || []).slice(1)].filter(Boolean) })} /></label>
        <div className="row"><button className="btn" disabled={Boolean(busy)}>{busy ? 'Saving…' : 'Save and test it'}</button><button type="button" className="btn quiet" onClick={() => setF(null)}>Back</button></div>
      </form>}
    </Dialog>
  );
}
