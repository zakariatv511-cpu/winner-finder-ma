'use client';
import {assess,freshStudy,mad} from '../../lib/market';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, level, STAGES, useApp } from './lib';
import { Photo } from './Card';

const ICON = { pass: '✓', warn: '~', fail: '✕', unknown: '?' };
const WORD = { pass: 'Pass', warn: 'Maybe', fail: 'Fail', unknown: 'Not known yet' };

export function Dialog({ close, label, className, children }) {
  const ref = useRef();
  useEffect(() => { const d = ref.current; if (!d.open) d.showModal(); document.body.style.overflow = 'hidden'; return () => { document.body.style.overflow = ''; }; }, []);
  return <dialog ref={ref} className={className} aria-label={label} onCancel={(e) => { e.preventDefault(); close(); }} onMouseDown={(e) => e.target === ref.current && close()}><div className="dialog-in"><button className="x" onClick={close} aria-label="Close">✕</button>{children}</div></dialog>;
}

function Amount({ label, hint, value, onSave, money: isMoney = true }) {
  const { cur } = useApp();
  const [v, setV] = useState(value), [bad, setBad] = useState(false);
  useEffect(() => setV(value), [value]);
  const save = () => { if (v === value) return; const n = Number(v); if (v !== '' && !(n >= 0)) return setBad(true); setBad(false); onSave(v); };
  return <label className="field"><span>{label}{isMoney && ` (${cur})`}</span><input inputMode="decimal" value={v} aria-invalid={bad} placeholder={hint} onChange={(e) => setV(e.target.value.replace(',', '.'))} onBlur={save} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />{bad && <em className="err">Enter a number.</em>}</label>;
}

export default function Product({ id, close }) {
  const { money, toCur, toUsd, refresh, say, status,lab,cur } = useApp();
  const [p, setP] = useState(null), [err, setErr] = useState(''), [pic, setPic] = useState(0), [notes, setNotes] = useState('');
  const queue = useRef(Promise.resolve());
  const load = useCallback(async () => { const d = await api(`product?id=${encodeURIComponent(id)}`); setP(d); return d; }, [id]);

  useEffect(() => {
    let live = true;
    load().then(async (d) => {
      if (!live) return; setNotes(d.notes || '');
      if (d.store && !d.detailed_at) { const r = await api('detail', { method: 'POST', body: { id } }).catch(() => null); if (live && r?.status === 'ok') { await load(); refresh(); } }
    }).catch((e) => live && setErr(e.message));
    return () => { live = false; };
  }, [id, load, refresh]);

  // Saves run one after another, in the order they were made.
  const save = (body, msg) => (queue.current = queue.current.then(async () => { try { setP(await api('product', { method: 'PATCH', body: { id, ...body } })); refresh(); if (msg) say(msg); } catch (e) { say(e.message, true); } }));
  if (err) return <Dialog close={close} label="Product" className="drawer"><p className="err">{err}</p></Dialog>;
  if (!p) return <Dialog close={close} label="Product" className="drawer"><p className="muted">Opening product…</p></Dialog>;

  const e = p.economics, v = p.verdict, words = encodeURIComponent(p.kind || p.title), exact = encodeURIComponent(p.title);
  const estimate=assess(id,p.study||freshStudy(p,status.rates.MAD,status.settings),status.today).forecast;
  const auto = p.tests.filter((t) => !t.id.startsWith('you-'));
  const img = p.images[0] ? encodeURIComponent(p.images[0]) : null;
  const links = [
    ['Ads running now', 'Meta Ad Library', `https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=MA&q=${words}`],
    ['Viral videos', 'TikTok', `https://www.tiktok.com/search?q=${words}`],
    ['Suppliers', 'AliExpress', `https://www.aliexpress.com/w/wholesale-${words.replace(/%20/g, '-')}.html`],
    ['Search trend', 'Google Trends', `https://trends.google.com/trends/explore?geo=MA&q=${words}`],
    img ? ['Same photo elsewhere', 'Google Lens', `https://lens.google.com/uploadbyurl?url=${img}`] : ['Same product', 'Google', `https://www.google.com/search?q=${exact}`],
    ['Local alternatives', 'Jumia Maroc', `https://www.jumia.ma/catalog/?q=${words}`],
  ];
  const safe = /^https?:\/\//.test(p.url || '') ? p.url : null;
  return (
    <Dialog close={close} label={p.title} className="drawer">
      <div className="p-top">
        <div className="gallery"><div className="hero"><Photo key={p.images[pic]} src={p.images[pic]} alt={p.title} w={900} eager /></div>
          {p.images.length > 1 && <div className="thumbs">{p.images.slice(0, 6).map((u, i) => <button key={u} aria-label={`Photo ${i + 1}`} aria-pressed={i === pic} onClick={() => setPic(i)}><Photo src={u} alt="" w={120} /></button>)}</div>}</div>
        <div>
          <p className="muted small">{p.store_name || (p.id==='research:curl-kit'?'Proposed offer · demonstration only':'Added by you')}{p.kind && `, ${p.kind}`}</p>
          <h2>{p.title}</h2>
          <p className="price">{cur==='MAD'&&p.price_mad!=null?mad(p.price_mad):money(p.price)}</p>
          <div className={`big-score ${level(p.score)}`}><b>{p.score}</b><span>out of 100<br /><small>{p.confidence < 50 ? 'Few facts yet, so treat this as a guess' : p.confidence < 75 ? 'Based on most of the facts' : 'Based on nearly all the facts'}</small></span></div>
          {p.checkPrices&&<b>Check prices again</b>}
          <button className="btn wide" style={{marginBottom:12}} onClick={()=>lab(id)}>Analyse in Morocco Lab →</button><label className="field"><span>Stage</span><select value={p.stage} onChange={(x) => save({ stage: x.target.value }, 'Stage saved.')}>{STAGES.map((s) => <option disabled={s.id==='winner'} key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          {safe && <a className="link" href={safe} target="_blank" rel="noreferrer">{id==='research:curl-kit'?'See brush supplier':'See it in the store'}</a>}
        </div>
      </div>

      <section><h3>Automatic tests</h3><ul className="tests">{auto.map((t) => <li key={t.id} className={t.status}><i aria-hidden="true">{ICON[t.status]}</i><div><b>{t.name}</b><span>{t.why.replace(/\$(\d+(?:\.\d+)?)/g, (_, n) => money(Number(n)))}</span></div><em>{WORD[t.status]}</em></li>)}</ul></section>

      <section><h3>Quick estimate · per request</h3>
        {p.study||id==='research:curl-kit'?<button className="outline" onClick={()=>lab(id)}>Edit costs in Morocco Lab</button>:<>        <div className="two"><Amount label="Supplier cost" hint={e?.maxCost > 0 ? `under ${toCur(e.maxCost)}` : ''} value={toCur(p.cost)} onSave={(x) => save({ cost: toUsd(x) })} />
          <Amount label="Your selling price" hint={toCur(p.price)} value={toCur(p.sell_price)} onSave={(x) => save({ sell_price: toUsd(x) })} /></div>
        </>}
        <p className="answer">{estimate ? <><b>{mad(estimate.net)}</b> per request after entered costs · {mad(estimate.limit)} before ads</> : 'Enter costs and delivery to calculate profit.'}</p>
        {!p.study&&id!=='research:curl-kit'&&<small>Uses Settings. Assumes every request ships and no extra costs or ads.</small>}
      </section>

      <section><h3>Your five checks</h3>
        <div className="links">{links.map(([a, b, u]) => <a key={b} href={u} target="_blank" rel="noreferrer"><b>{a}</b><span>{b}</span></a>)}</div>
        <ul className="checks">{status.manualChecks.map((c) => <li key={c.id}><span>{c.ask}</span><div role="group" aria-label={c.ask}>{[['Yes', true], ['No', false]].map(([n, val]) => <button key={n} aria-pressed={p.checks[c.id] === val} onClick={() => save({ checks: { [c.id]: p.checks[c.id] === val ? null : val } })}>{n}</button>)}</div></li>)}</ul>
      </section>

      <section><h3>Ad performance</h3><p className="muted">Use these figures to review acquisition. Only settled batches in Morocco Lab can validate an offer.</p>
        <div className="four">
          <Amount label="Spent" value={toCur(p.ad.spend)} onSave={(x) => save({ ad: { spend: toUsd(x) } })} />
          {[['impressions', 'Views'], ['clicks', 'Clicks'], ['orders', 'Orders']].map(([k, n]) => <Amount key={k} label={n} money={false} value={p.ad[k] ? String(p.ad[k]) : ''} onSave={(x) => save({ ad: { [k]: x === '' ? null : Math.round(Number(x)) } })} />)}
        </div>
        {v && <><p className={`verdict ${v.verdict}`}>{v.text.replace(/\$(\d+(?:\.\d+)?)/g, (_, n) => money(Number(n)))}</p>
          <dl className="facts">{[['Cost per order', v.cpa == null ? '–' : money(v.cpa)], ['Clicks per 100 views', v.ctr == null ? '–' : v.ctr.toFixed(1)], ['Orders per 100 clicks', v.conversion == null ? '–' : v.conversion.toFixed(1)], ['Estimated contribution', v.net == null ? '–' : money(v.net)]].map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}</dl>
          {v.verdict === 'promising' && <button className="btn" onClick={()=>lab(id)}>Verify delivered orders</button>}
          {v.verdict === 'stop' && p.stage !== 'rejected' && <button className="btn quiet" onClick={() => save({ stage: 'rejected' }, 'Moved to Rejected.')}>Move to Rejected</button>}</>}
      </section>

      {p.history.length > 1 && <section><h3>Best-seller place over time</h3><table className="hist"><thead><tr><th>Day</th><th>Place</th><th>Price</th></tr></thead><tbody>{p.history.slice(-10).reverse().map((h) => <tr key={h.day}><td>{h.day}</td><td>#{h.rank}</td><td>{money(h.price)}</td></tr>)}</tbody></table></section>}

      <section><label className="field"><span>Notes</span><textarea rows={3} value={notes} onChange={(x) => setNotes(x.target.value)} onBlur={() => notes !== (p.notes || '') && save({ notes }, 'Notes saved.')} placeholder="Supplier link, ad ideas, colours to try" /></label>
        <button className="link danger" onClick={async () => { if (!confirm('Delete this product and its test results for good?')) return; try { await api('product', { method: 'DELETE', body: { id } }); refresh(); close(); say('Product deleted.'); } catch (x) { say(x.message, true); } }}>Delete product</button></section>
    </Dialog>
  );
}
