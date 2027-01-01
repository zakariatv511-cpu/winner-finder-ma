'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, Ctx } from './lib';
import { Plus, ScanLine, Compass, FlaskConical, Bookmark, Store, Settings2 } from 'lucide-react';
import { Lab, Desk } from './Lab';
import Discover from './Discover';
import Pipeline from './Pipeline';
import Stores from './Stores';
import Settings from './Settings';
import Product from './Product';
import AddProduct from './AddProduct';

const TABS = [['discover','Discover',Compass],['lab','Morocco Lab',FlaskConical],['pipeline','My tests',Bookmark],['stores','Stores',Store],['settings','Settings',Settings2]];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export default function App() {
  const [auth, setAuth] = useState('loading');
  const [status, setStatus] = useState(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('discover');
  const [study,setStudy] = useState(null);
  const [openId, setOpenId] = useState(null);
  const [adding, setAdding] = useState(null);
  const [scan, setScan] = useState(null);
  const [version, setVersion] = useState(0);
  const [toast, setToast] = useState(null);
  const timer = useRef();

  const say = useCallback((text, bad = false) => { clearTimeout(timer.current); setToast({ text, bad }); timer.current = setTimeout(() => setToast(null), 4500); }, []);
  const load = useCallback(async () => {
    try { setStatus(await api('status')); setAuth('ok'); setError(''); }
    catch (e) { if (e.auth) setAuth(e.auth); else { setAuth('error'); setError(e.message); } }
  }, []);
  const refresh = useCallback(() => { setVersion((v) => v + 1); load(); }, [load]);

  useEffect(() => {
    load();
    const onAuth = (e) => setAuth(e.detail);
    const onHash = () => {
      const h = location.hash.slice(1);
      if (h.startsWith('add=')) {
        try { const d = JSON.parse(decodeURIComponent(h.slice(4))); setAdding({ title: String(d.title || ''), url: String(d.url || ''), images: d.image ? [String(d.image)] : [], price: String(d.price || ''), currency: String(d.currency || '') }); } catch { setAdding({}); }
        history.replaceState(null, '', location.pathname);
      } else if (TABS.some(([t]) => t === h)) setTab(h);
    };
    onHash();
    window.addEventListener('wpf-auth', onAuth); window.addEventListener('hashchange', onHash);
    return () => { window.removeEventListener('wpf-auth', onAuth); window.removeEventListener('hashchange', onHash); };
  }, [load]);

  const go = (t) => { setTab(t); history.replaceState(null, '', `#${t}`); window.scrollTo(0, 0); };

  const startScan = useCallback(async()=>{
    setScan({running:true,results:[],total:0,found:0});
    try{setScan(await api('refresh',{method:'POST',body:{}}));}
    catch(e){say(e.message,true);setScan(null)}
  },[say]);
  useEffect(()=>{
    if(auth!=='ok')return;
    let live=true, timer;
    async function poll(){
      try{
        const current=await api('progress');
        if(!live)return;
        if(current?.running)setScan(current);
        else if(scan){
          setScan(null);refresh();
          say(current?.error||'Refresh complete · '+(current?.found||0)+' listings',!!current?.error);
        }
      }catch(e){if(live)say(e.message,true)}
      if(live)timer=setTimeout(poll,scan?2500:30000);
    }
    timer=setTimeout(poll,scan?1800:0);
    return()=>{live=false;clearTimeout(timer)};
  },[auth,!!scan,refresh,say]);

  const value = useMemo(() => {
    const cur = status?.settings.currency || 'USD', rate = status?.rates?.[cur] || 1;
    return {
      status, version, refresh, say, scan, startScan, open: setOpenId, lab:(id)=>{setOpenId(null);setStudy(id)}, add: setAdding, go, cur,
      money: (n) => (n == null ? '–' : new Intl.NumberFormat('en', { style: 'currency', currency: cur, maximumFractionDigits: Math.abs(n * rate) >= 100 ? 0 : 2 }).format(n * rate)),
      toCur: (n) => (n == null ? '' : String(Math.round(n * rate * 100) / 100)), toUsd: (s) => (s === '' ? null : Number(s) / rate),
    };
  }, [status, version, refresh, say, scan, startScan]);

  if (auth === 'loading') return <main className="gate"><p className="muted">Opening your products…</p></main>;
  if (auth !== 'ok') return <Gate mode={auth} error={error} retry={load} />;
  return (
    <Ctx.Provider value={value}>
      <header className="top">
        <button className="brand" onClick={() => go('discover')}><img src="/icon.svg" alt="" width="34" height="34" /> Winner Finder</button>
        <nav aria-label="Main">{TABS.map(([id, name, Icon]) => <button key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => go(id)}><Icon size={17} />{name}</button>)}</nav>
        <div className="top-actions">
          <button className="btn quiet" onClick={() => setAdding({})} aria-label="Add product"><Plus size={17}/><span>Add product</span></button>
          {!scan && <button className="btn" onClick={startScan}><ScanLine size={17}/>Refresh</button>}
        </div>
      </header>
      {scan && <div className="scanbar" role="status"><span className="pulse" aria-hidden="true" /><p><b>{scan.suppliers?'Checking suppliers · '+scan.suppliers.done+' / '+scan.suppliers.total:'Refreshing · '+scan.results.length+' / '+scan.total+' stores'}</b><span>{scan.found} listings · You can close this page.</span></p></div>}
      <main className="page">
        {tab === 'discover' && <Discover />}{tab==='lab' && <Desk/>}{tab === 'pipeline' && <Pipeline />}{tab === 'stores' && <Stores />}{tab === 'settings' && <Settings />}
      </main>
      {study && <Lab key={study} id={study} close={()=>setStudy(null)}/>}
      {openId && <Product key={openId} id={openId} close={() => setOpenId(null)} />}
      {adding && <AddProduct initial={adding} close={() => setAdding(null)} />}
      <Toast toast={toast} />
    </Ctx.Provider>
  );
}

// A popover sits above open dialogs, so messages are never hidden behind a product.
function Toast({ toast }) {
  const ref = useRef();
  useEffect(() => { const el = ref.current; if (el.matches(':popover-open')) el.hidePopover(); if (toast) el.showPopover(); }, [toast]);
  return <div ref={ref} popover="manual" className="toast-area" role="status" aria-live="polite">{toast && <p className={toast.bad ? 'toast bad' : 'toast'}>{toast.text}</p>}</div>;
}

function Gate({ mode, error, retry }) {
  const [pw, setPw] = useState(''), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const submit = async (e) => { e.preventDefault(); setBusy(true); setMsg(''); try { await api('login', { method: 'POST', body: { password: pw } }); await retry(); } catch (x) { setMsg(x.message); } setBusy(false); };
  return (
    <main className="gate"><div className="gate-box">
      <h1>Winner Finder</h1>
      {mode === 'login' && <form onSubmit={submit}><label className="field"><span>Password</span><input type="password" autoComplete="current-password" autoFocus value={pw} onChange={(e) => setPw(e.target.value)} /></label>{msg && <p className="err" role="alert">{msg}</p>}<button className="btn wide" disabled={busy || !pw}>{busy ? 'Opening…' : 'Open my products'}</button></form>}
      {mode === 'setup' && <p>Almost ready. Set the private environment variable <code>APP_PASSWORD</code>. Then restart Winner Finder.</p>}
      {mode === 'error' && <><p className="err" role="alert">{error}</p><button className="btn" onClick={retry}>Try again</button></>}
    </div></main>
  );
}
