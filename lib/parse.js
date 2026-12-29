// Pure HTML parsing. Tested against saved pages in tests/.
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo:'’',lsquo:'‘',ndash:'–',mdash:'—',eacute:'é' };
export const decode = (s = '') => String(s).replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => {
  if (e[0] !== '#') return ENT[e.toLowerCase()] ?? m;
  const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
  return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
}).trim();

const abs = (u, base) => { if (!u) return null; try { const x = new URL(u, base); return /^https?:$/.test(x.protocol) ? x.href.replace(/^http:/, 'https:') : null; } catch { return null; } };

function readString(text, start) { // start points at the opening quote
  for (let i = start + 1; i < text.length; i++) { if (text[i] === '\\') i++; else if (text[i] === '"') return text.slice(start, i + 1); }
  return null;
}

/** Products from a Shopify collection page, in the order the store ranks them. */
export function parseCollection(html, base) {
  // Shopify embeds an escaped JSON string: "[[\"page_viewed\",{}],[\"collection_viewed\",{...}]]"
  let at = html.indexOf('\\"collection_viewed\\"'), events = null;
  while (at > 0 && !events) {
    let q = at;
    while (q > 0 && !(html[q] === '"' && html[q - 1] !== '\\')) q--;
    try { const v = JSON.parse(JSON.parse(readString(html, q))); if (Array.isArray(v)) events = v; } catch { /* try the next one */ }
    at = html.indexOf('\\"collection_viewed\\"', at + 10);
  }
  const hit = events?.find((e) => e?.[0] === 'collection_viewed')?.[1]?.collection;
  const seen = new Set(), out = [], positions = new Map();
  for (const v of hit?.productVariants || []) {
    const p = v.product;
    if (!p?.id || !p.title || !p.url || seen.has(p.id)) continue;
    if(!positions.has(p.id))positions.set(p.id,positions.size+1);
    if(v.availableForSale===false||p.availableForSale===false)continue;
    const link=abs(p.url.split('?')[0],base);
    if(!link||new URL(link).hostname.replace(/^www\./,'')!==new URL(base).hostname.replace(/^www\./,''))continue;
    seen.add(p.id);
    out.push({
      position:positions.get(p.id),
      sid: String(p.id), title: decode(p.title), type: decode(p.type || ''),
      url: link, image: v.image?.src ? abs(v.image.src, base) : null,
      price: Number(v.price?.amount) || null, currency: v.price?.currencyCode || null,
    });
  }
  return out;
}

const flat = (x) => (Array.isArray(x) ? x.flatMap(flat) : x && typeof x === 'object' ? [x, ...flat(x['@graph'] || [])] : []);
const is = (o, t) => [].concat(o?.['@type'] || []).includes(t);

/** One product from any shop page, using JSON-LD first and social tags second. */
export function parseProductPage(html, base) {
  const ld = [];
  for (const m of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) { try { ld.push(...flat(JSON.parse(m[1].trim()))); } catch { /* broken JSON-LD */ } }
  const p = ld.find((x) => is(x, 'Product') || is(x, 'ProductGroup'));
  const meta = {};
  for (const m of html.matchAll(/<meta\s[^>]*>/gi)) {
    const k = m[0].match(/(?:property|name)\s*=\s*["']([^"']+)/i)?.[1]?.toLowerCase();
    const v = m[0].match(/content\s*=\s*"([^"]*)"/i)?.[1] ?? m[0].match(/content\s*=\s*'([^']*)'/i)?.[1];
    if (k && v && !(k in meta)) meta[k] = decode(v);
  }
  const variants = [].concat(p?.hasVariant || []);
  const offers = [p, ...variants].flatMap((x) => [].concat(x?.offers || [])).flatMap((o) => [o, ...[].concat(o?.offers || [])]);
  const priced = offers.map((o) => ({ price: Number(String(o.price ?? o.lowPrice ?? o.priceSpecification?.price ?? '').replace(/[^\d.]/g, '')), currency: o.priceCurrency ?? o.priceSpecification?.priceCurrency })).filter((o) => o.price > 0).sort((a, b) => a.price - b.price);
  const images = [p?.image, ...variants.map((v) => v.image), meta['og:image:secure_url'] || meta['og:image']].flat(2).map((i) => abs(typeof i === 'string' ? i : i?.url || i?.contentUrl || '', base)).filter((u) => u && u !== base);
  const title = decode(p?.name || meta['og:title'] || html.match(/<title[^>]*>([^<]*)/i)?.[1] || '');
  let wholesale=null;
  // AliCasa's JSON-LD price describes the entire minimum lot, while the UI
  // presents a tiered unit price. Accept only a matching, explicitly MAD tier.
  if (/^https:\/\/(?:www\.)?alicasa\.ma\//i.test(base)) {
    try {
      const tiers=JSON.parse(html.match(/data-steps='([^']+)'/i)?.[1]||'[]');
      const minimum=Number(html.match(/data-min="(\d+)"/i)?.[1]);
      const first=tiers.find(x=>x.min===minimum&&/\bMAD\b/i.test(x.full));
      const sample=Number(html.match(/(?:Échantillon|Sample)[^<]*<strong>\s*([\d.]+)\s*MAD/i)?.[1]);
      if (minimum>0&&Number.isSafeInteger(minimum)&&Number.isFinite(first?.raw)&&first.raw>0&&
          (!priced.length||Math.abs(minimum*first.raw-priced[0].price)<.01))
        wholesale={min:minimum,unit:first.raw,bulk:Math.round(minimum*first.raw*100)/100,sample:sample||null};
    } catch { /* Unrecognized tier structure. Never estimate a unit cost. */ }
  }
  return {
    wholesale,
    title, type: decode(typeof p?.category === 'string' ? p.category : ''), images: [...new Set(images)].slice(0, 8),
    price: wholesale?.unit ?? priced[0]?.price ?? (Number((meta['product:price:amount'] || meta['og:price:amount'] || '').replace(/[^\d.]/g, '')) || null),
    currency: priced[0]?.currency ?? meta['product:price:currency'] ?? meta['og:price:currency'] ?? null,
    variants_count: variants.length || null, isProduct: Boolean(p) || /product/i.test(meta['og:type'] || ''),
  };
}

/** Extra details from a Shopify product .js document (prices are in cents). */
export function parseProductJs(j) {
  const v = j.variants || [];
  return {
    images: (j.images || []).map((u) => abs(u, 'https://x.invalid')).filter(Boolean).slice(0, 10),
    variants_count: v.length || null, weight_g: Math.max(0, ...v.map((x) => Number(x.weight) || 0)) || null,
    published_at: j.published_at || null, ratioCompare: j.compare_at_price_min > j.price_min ? j.compare_at_price_min / j.price_min : null,
  };
}

export function parseCsv(text) {
  const rows = []; let row = [], cell = '', quoted = false;
  const src = text.replace(/^\uFEFF/, '');
  const head = src.split('\n', 1)[0];
  const sep = [',', ';', '\t'].sort((a, b) => head.split(b).length - head.split(a).length)[0];
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) { if (c === '"') { if (src[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += c; }
    else if (c === '"') quoted = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [h = [], ...body] = rows.filter((r) => r.some((x) => x.trim()));
  const keys = h.map((x) => x.trim().toLowerCase());
  return body.map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? '').trim()])));
}

// A PrestaShop card must contain its own ID, product link and explicit MAD price.
export function presta(html,base){
 const start=html.indexOf('id="js-product-list"');
 if(start>=0)html=html.slice(start).split('id="js-product-list-bottom"')[0];
 const seen=new Set(),items=[];
 let position=0;
 const attr=(s,k)=>s?.match(new RegExp('\\b'+k+'\\s*=\\s*["\']([^"\']+)','i'))?.[1];
 for(const m of html.matchAll(/<article\b([^>]*)>([\s\S]*?)<\/article>/gi)){
   position++;
   const id=attr(m[1],'data-id-product'),block=m[2];
   if(!id||!/^\d+$/.test(id)||seen.has(id)||/out.of.stock|rupture de stock/i.test(block))continue;
   const name=block.match(/<h[1-6]\b[^>]*>[\s\S]*?<a\b([^>]*)>([\s\S]*?)<\/a>/i);
   const link=abs(decode(attr(name?.[1],'href')),base);
   const image=abs(decode(attr(block.match(/<img\b[^>]+>/i)?.[0],'src')),base);
   const title=decode(name?.[2]?.replace(/<[^>]*>/g,''));
   const tag=block.match(/<span\b[^>]*class=["'](?:current-)?price(?:\s[^"']*)?["'][^>]*>([^<]*)<\/span>/i);
   const amount=decode(tag?.[1]).replace(/\s/g,'').match(/^(\d+(?:[.,]\d{1,2})?)(?:DHS?|MAD)$/i);
   if(!link||new URL(link).origin!==new URL(base).origin||!title||!image||!amount)continue;
   seen.add(id);
   items.push({position,sid:'ps-'+id,title,url:link,image,type:'',price:Number(amount[1].replace(',','.')),currency:'MAD'});
 }
 return items;
}

// Some collections use accessible card labels instead of Shopify analytics.
// Use only complete cards in the merchant's own list order.
export function labelledCards(html,base){
 const seen=new Set(),items=[];
 let position=0;
 for(const m of html.matchAll(/<article\b[^>]*>([\s\S]*?)<\/article>/gi)){
   position++;
   const anchor=m[1].match(/<a\b([^>]*\baria-label="[^"]+"[^>]*)>\s*<img\b([^>]*)>/i);
   if(!anchor||/épuisé|sold out|rupture de stock/i.test(m[1]))continue;
   const label=decode(anchor[1].match(/\baria-label="([^"]+)"/i)?.[1]);
   const parsed=label.match(/^(.+)\s+—\s+(\d+(?:[,.]\d{1,2})?)\s+MAD$/);
   const link=abs(decode(anchor[1].match(/\bhref="([^"]+)"/i)?.[1]),base);
   const image=abs(decode(anchor[2].match(/\ssrc="([^"]+)"/i)?.[1]),base);
   if(!parsed||!image||!link)continue;
   const u=new URL(link);
   if(u.origin!==new URL(base).origin||!/^\/products\/[\w-]+$/.test(u.pathname)||seen.has(u.pathname))continue;
   seen.add(u.pathname);
   items.push({position,sid:'path-'+u.pathname.slice(10),url:u.origin+u.pathname,title:parsed[1],
     price:Number(parsed[2].replace(',','.')),currency:'MAD',image,type:''});
 }
 return items;
}

// Check only the requested product at its listed price. A different size or
// colour may be sold out while another variant is still offered at this price.
export function listedStock(html,url,price){
 const key=raw=>{
   try{const u=new URL(raw,url);return u.hostname.replace(/^www\./,'')+u.pathname.replace(/\/$/,'')}catch{return null}
 };
 const data=[];
 for(const m of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)){
   try{data.push(...flat(JSON.parse(m[1])))}catch{}
 }
 const seen=[];
 for(const p of data.filter(x=>is(x,'Product')||is(x,'ProductGroup'))){
   for(const part of [p,...[].concat(p.hasVariant||[])]){
     for(const offer of [].concat(part?.offers||[])){
       const link=offer?.url||part?.url||p.url||p['@id'];
       if(!link||key(link)!==key(url)||offer?.priceCurrency!=='MAD')continue;
       const priceMatch=Math.abs(Number(offer.price)-price)<.005;
       const state=String(offer.availability||'').split('/').pop();
       if(priceMatch&&state==='InStock')return true;
       seen.push(['OutOfStock','SoldOut','Discontinued'].includes(state)||(!priceMatch&&Number(offer.price)>0));
     }
   }
 }
 return seen.length&&seen.every(Boolean)?false:undefined;
}
