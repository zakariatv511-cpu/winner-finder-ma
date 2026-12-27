'use client';
import { useEffect, useState } from 'react';
import { api, STAGES, useApp } from './lib';
import { Photo } from './Card';

const HINT = {
  shortlist: ['Check these', 'Products you shortlist in Discover wait here. Find a supplier and answer the five questions.'],
  testing: ['Run small ads', 'Move a product here when you start ads, then type in your results.'],
  winner: ['Validated routes', 'A product earns its place here when two settled batches pass the Morocco Lab checks.'],
  rejected: ['Not this time', 'Hidden products stay here, so you never test the same one twice.'],
};

export default function Pipeline() {
  const { version, open, money, go } = useApp();
  const [cols, setCols] = useState(null), [err, setErr] = useState('');
  useEffect(() => {
    let live = true;
    Promise.all(['shortlist', 'testing', 'winner', 'rejected'].map((s) => api(`products?stage=${s}&limit=100`).then((d) => [s, d])))
      .then((x) => live && (setCols(Object.fromEntries(x)), setErr(''))).catch((e) => live && setErr(e.message));
    return () => { live = false; };
  }, [version]);
  return (
    <>
      <div className="head"><h1>My tests</h1><p className="muted">Shortlist, test with small ads, keep only what earns.</p></div>
      {err && <p className="err" role="alert">{err}</p>}
      {cols && <div className="board">{Object.entries(HINT).map(([s, [sub, hint]]) => (
        <section key={s} className={`col ${s}`}>
          <h2>{STAGES.find((x) => x.id === s).name} <span>{cols[s].total}</span></h2><p className="muted small">{sub}</p>
          {cols[s].items.length === 0 && <p className="hint">{hint}{s === 'shortlist' && <> <button className="link" onClick={() => go('discover')}>Open Discover</button></>}</p>}
          {cols[s].items.map((p) => (
            <button key={p.id} className="mini" onClick={() => open(p.id)}>
              <div className="mini-photo"><Photo src={p.images?.[0]} alt="" w={160} /></div>
              <div><b>{p.title}</b><span>{money(p.sell_price ?? p.price)} · score {p.score}</span>{p.verdict && <span className={`tag ${p.verdict.verdict}`}>{{ promising:'Check delivery', stop: 'Stop ads', keep: 'Keep testing', 'need-cost': 'Add cost' }[p.verdict.verdict]}</span>}</div>
            </button>))}
        </section>))}</div>}
    </>
  );
}
