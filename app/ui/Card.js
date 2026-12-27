'use client';
import { useState } from 'react';
import { ArrowUpRight, Bookmark, BookmarkCheck, EyeOff, FlaskConical, ImageOff } from 'lucide-react';
import { level, thumb, useApp } from './lib';
import { mad } from '../../lib/market';

export function Photo({ src, alt, w, eager }) {
  const [bad,setBad]=useState(null);
  const small=thumb(src,w);
  const url=bad===small?src:small;
  if(!src||bad===src)return <div className="nophoto"><ImageOff size={22}/>Photo unavailable</div>;
  return <img src={url} alt={alt} loading={eager?'eager':'lazy'} referrerPolicy="no-referrer" onError={()=>setBad(url)}/>;
}

export default function Card({p,move,eager}) {
 const {open,money,lab,cur}=useApp();
 const rise=p.prev_rank&&p.rank?p.prev_rank-p.rank:0;
 const idea=p.id==='research:curl-kit',saved=p.stage!=='found';
 const price=cur==='MAD'&&p.price_mad!=null&&p.sell_price==null?mad(p.price_mad):money(p.sell_price??p.price);
 return <article className="card">
   <div className="card-photo">
     <button className="imageLink" onClick={()=>open(p.id)} aria-label={'View '+p.title}><Photo src={p.images?.[0]} alt="" w={540} eager={eager}/></button>
     <span className="rank">{idea?'Offer idea':p.price_mad!=null?'🇲🇦  MAD':'Global'}{p.rank?'  ·  #'+p.rank:''}</span>
     {p.stage==='winner'&&<span className="won">{p.checkPrices?'Check prices again':'Validated'}</span>}
     <button className={'saveIcon '+(saved?'on':'')} onClick={()=>move(p,saved?'found':'shortlist')}
       aria-label={saved?'Remove from shortlist':'Save to shortlist'} aria-pressed={saved} disabled={saved&&p.stage!=='shortlist'}>
       {saved?<BookmarkCheck size={18}/>:<Bookmark size={18}/>}
     </button>
   </div>
   <button className="card-body" onClick={()=>open(p.id)}>
     <span className="caption">{p.store_name||(idea?'Research brief':'Manual entry')} <span>·</span> {p.category}</span>
     <h3>{p.title}</h3>
     <div className="card-meta"><strong>{price}</strong>{rise>0&&<span className="gain">↑ {rise}</span>}<span className={'evidence '+level(p.score)}>{p.score}/100</span></div>
     <div className="meter" aria-hidden="true"><i className={level(p.score)} style={{width:p.score+'%'}}/></div>
     <div className="caption"><span>{p.known} checks known</span><span>{new Date(p.last_seen).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})}</span></div>
   </button>
   <div className="card-actions">
     <button onClick={()=>lab(p.id)}><FlaskConical size={15}/>{p.study_city||'Test in Morocco'}<ArrowUpRight size={14}/></button>
     <button title="Hide product" aria-label={'Hide '+p.title} onClick={()=>move(p,'rejected')}><EyeOff size={15}/></button>
   </div>
 </article>
}
