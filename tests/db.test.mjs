// Runs the real SQL on an in-memory Postgres.
import test from 'node:test';
import assert from 'node:assert/strict';
delete process.env.DATABASE_URL; delete process.env.POSTGRES_URL;
process.env.PGLITE_DIR = 'memory://';
const { q, setSetting } = await import('../lib/db.js');
const { saveList, rescore, addProduct, nextStore, nextDetail, scanStore } = await import('../lib/scan.js');

const store = { domain: 'colourpop.com' };
const item = (sid, title) => ({ sid, title, type: '', url: `https://colourpop.com/products/${sid}`, image: 'https://c.com/i.jpg', price: 100, currency: 'MAD' });
await setSetting('rates', { at: Date.now(), rates: { USD: 1, MAD: 10, EUR: 0.8 } });
const get = async (id) => (await q('SELECT * FROM products WHERE id = $1', [`colourpop.com:${id}`]))[0];

test('saves, ranks, converts currency and skips non-products', async () => {
  assert.equal(await saveList(store, [item('1', 'Lip Oil'), item('x', 'Gift Card'), item('2', 'Blush Stick')]), 2);
  const a = await get('1'), b = await get('2');
  assert.deepEqual([a.rank, b.rank, a.price, a.kind], [1, 2, 10, 'lip oil']);
});

test('a second scan on the same day makes no fake trend; a new day does', async () => {
  await saveList(store, [item('2', 'Blush Stick'), item('1', 'Lip Oil')]);
  assert.equal((await get('2')).prev_rank, null);
  await q("UPDATE products SET rank_day = rank_day - 1, rank = 5 WHERE id = 'colourpop.com:2'");
  await saveList(store, [item('2', 'Blush Stick')]);
  const p = await get('2');
  assert.deepEqual([p.rank, p.prev_rank], [1, 5]);
  assert.equal((await get('1')).rank, null, 'left the list');
  assert.ok(await rescore() > 0);
  assert.equal(await rescore(), 0, 'nothing changes twice');
  assert.equal((await get('2')).tests.find((t) => t.id === 'momentum').status, 'pass');
});

test('user work survives a new scan', async () => {
  await q("UPDATE products SET stage='testing', cost=2, notes='hi' WHERE id='colourpop.com:2'");
  await saveList(store, [item('2', 'Blush Stick')]);
  const p = await get('2'); assert.deepEqual([p.stage, p.cost, p.notes], ['testing', 2, 'hi']);
});

test('adding by hand', async () => {
  const id = await addProduct({ title: 'Satin bonnet', price: '8', currency: 'EUR', url: 'https://a.com/x', images: ['javascript:1', 'https://a.com/i.png'] });
  const [p] = await q('SELECT * FROM products WHERE id=$1', [id]);
  assert.deepEqual([p.price, p.images, p.stage], [10, ['https://a.com/i.png'], 'shortlist']);
  await assert.rejects(addProduct({ title: 'again', url: 'https://a.com/x' }), /already saved/);
  await assert.rejects(addProduct({ title: '' }));
  await assert.rejects(addProduct({ title: 'x', price: 1, currency: 'ZZZ' }));
});

test('queue: skips recent stores, honours the pause', async () => {
  const s = await nextStore(); assert.ok(s);
  await q('UPDATE stores SET last_try_at = now(), last_status = $1', ['ok']);
  assert.equal(await nextStore(), null);
  assert.ok((await nextDetail()).left >= 1);
  await setSetting('cooldown_until', Date.now() + 5000);
  assert.equal((await scanStore('colourpop.com')).status, 'waiting');
});

test('Morocco migration preserves edits, loads each listing once and detects simultaneous changes',async()=>{
 const {prepare,saveStudy,brief}=await import('../lib/workspace.js');
 const {freshStudy}=await import('../lib/market.js');
 const id='research:curl-kit';
 await prepare();await prepare();
 assert.equal((await q("SELECT count(*)::int n FROM products WHERE store LIKE '%.ma'"))[0].n,82);
 assert.equal((await get('2')).notes,'hi');
 const study=freshStudy({id});
 const saved=await saveStudy({id,study,revision:0});
 assert.equal(saved.study_rev,1);
 assert.equal(saved.stage,'found');
 for(const stage of ['testing','rejected','winner']){
  await q('UPDATE products SET stage=$1 WHERE id=$2',[stage,id]);
  const revision=(await q('SELECT study_rev FROM products WHERE id=$1',[id]))[0].study_rev;
  assert.equal((await saveStudy({id,study,revision})).stage,stage);
  await assert.rejects(saveStudy({id,study,revision:revision+1,markWinner:true}),e=>e.status===409);
 }
 assert.match((await brief())[0].action,/Check prices again/);
 assert.deepEqual(saved.study,study);
 await assert.rejects(saveStudy({id,study,revision:0}),e=>e.status===409);
 assert.equal((await brief())[0].city,'Casablanca');
});

test('per-shop pauses, robots rules, Woo prices and unranked arrivals',async()=>{
 const {collect,reader}=await import('../lib/sources.js');
 await setSetting('cooldown_until',0);
 const paths=[];
 const shop={domain:'curla.ma',handle:'woo'};
 const fetcher=async url=>{
   paths.push(url);
   if(url.endsWith('robots.txt'))return {ok:true,text:'User-agent: *\nDisallow: /*per_page'};
   const id=url.includes('popularity')?1:2;
   return {ok:true,text:JSON.stringify([{id,name:'Brosse cheveux '+id,permalink:'https://curla.ma/'+id,prices:{price:'14950',currency_code:'MAD',currency_minor_unit:2}}])};
 };
 const wait=async()=>{};
 const read=await reader(shop.domain,fetcher,wait);
 assert.equal(await read('/products?per_page=50'),null);
 const {best,arrivals}=await collect(shop,fetcher,wait);
 assert.equal(best[0].price,149.5);assert.equal(arrivals.length,1);
 assert.ok(!paths.some(p=>p.includes('per_page')));
 await saveList(shop,best,arrivals);
 assert.equal((await q("SELECT rank FROM products WHERE id='curla.ma:wc-2'"))[0].rank,null);
 await saveList(shop,[],best);
 assert.equal((await q("SELECT rank FROM products WHERE id='curla.ma:wc-1'"))[0].rank,1);
 await assert.rejects(reader('other.ma',async()=>({status:429,retryAfter:7200})),e=>e.waitMs===7200000);
 await assert.rejects(reader('other.ma',fetcher),e=>e.waitMs>7100000);
 assert.equal((await collect(shop,fetcher,wait)).best.length,1);
});
test('two same-day runs preserve work and disclose changes, partial failures and skipped stores',async()=>{
 const {begin,execute,progress,picks}=await import('../lib/refresh.js');
 const first=await begin();assert.ok(first);
 assert.equal(await begin(),null);
 let calls=0;
 const mock=async domain=>{
  if(domain!=='colourpop.com')return {domain,status:'waiting',waitMs:90000};
  calls++;
  const ids=calls===1?['1','2','3','4']:['2','1','5','4'];
  const found=await saveList(store,ids.map(i=>({...item(i,'Hair brush '+i),price:249})));
  return {status:'ok',domain,ranked:true,found};
 };
 await execute(first,mock);
 const draft={notes:'Keep me',stage:'shortlist'};
 await q("UPDATE products SET notes=$1,stage=$2 WHERE id='colourpop.com:2'",Object.values(draft));
 await q("UPDATE products SET stage='rejected' WHERE id='colourpop.com:4'");
 const second=await begin('cron');
 await execute(second,mock);
 const r=await picks();
 assert.equal(calls,2);assert.equal((await progress()).running,false);
 assert.equal(r.job.results.length,r.job.total);assert.equal(r.job.trigger,'cron');
 assert.deepEqual(r.changes.map(x=>x.change).sort(),['falling','gone','new','rising']);
 assert.equal((await get('2')).notes,draft.notes);assert.equal((await get('2')).stage,draft.stage);
 assert.equal((await get('4')).stage,'rejected');
 assert.equal((await q("SELECT study_rev FROM products WHERE id='research:curl-kit'"))[0].study_rev,4);
 assert.ok(r.top.length&&r.top.length<=10&&r.top.every(x=>x.cap>0&&x.image&&x.reasons.length));
 assert.ok(!r.top.some(x=>['colourpop.com:3','colourpop.com:4'].includes(x.id)));
});
test('follow two new Moroccan shopping links once without visiting Jumia or disabled shops',async()=>{
 const {linkedShops}=await import('../lib/sources.js');
 const {begin,execute}=await import('../lib/refresh.js');
 const links=linkedShops(['curla.ma','jumia.ma','example.com','off.ma','a.ma','b.ma','c.ma'].map(h=>'<a href="https://'+h+'/products/x">').join(''),'www.curla.ma');
 assert.deepEqual(links,['off.ma','a.ma','b.ma','c.ma']);
 await q("INSERT INTO stores(domain,name,enabled) VALUES ('www.off.ma','Off',false)");
 const seen=[];
 const job=await execute(await begin(),async domain=>{
  seen.push(domain);
  return {domain,status:'ok',links:domain==='curla.ma'?links:['c.ma'].filter(()=>domain==='a.ma')};
 });
 assert.deepEqual(job.discovered,['a.ma','b.ma']);
 assert.equal(seen.length,job.total);
 assert.ok(!seen.includes('off.ma')&&!seen.includes('c.ma'));
});
test('scheduled refresh dispatch rejects redirects, duplicate workers and missing jobs',async()=>{
 const {enqueue,claim}=await import('../lib/dispatch.js');
 const {begin,progress}=await import('../lib/refresh.js');
 const {config,default:daily}=await import('../netlify/functions/daily.mjs');
 const {default:worker}=await import('../netlify/functions/refresh-background.mjs');
 const {randomUUID}=await import('node:crypto');
 process.env.CRON_SECRET=randomUUID();
 process.env.URL='https://example.invalid';
 const saved=globalThis.fetch;
 try{
  assert.equal(config.schedule,'0 6 * * *');
  globalThis.fetch=async(u,o)=>{
    assert.equal(u.pathname,'/api/cron');assert.equal(o.redirect,'error');
    assert.equal(o.headers.authorization,'Bearer '+process.env.CRON_SECRET);
    return {ok:true};
  };
  await daily();
  const a=await begin('cron');
  await assert.rejects(enqueue(a.job,async()=>({status:302})));
  assert.equal((await progress()).running,false);
  const b=await begin();
  let sent;
  await enqueue(b.job,async(u,o)=>{sent=o.body;return {status:202}});
  assert.equal(sent,b.job.id);
  await worker(new Request(process.env.URL,{method:'POST',body:sent}));
  assert.equal(await claim(a.job.id),null);
  assert.equal((await claim(sent)).job.id,sent);
  assert.equal(await claim(sent),null);
 }finally{globalThis.fetch=saved;delete process.env.CRON_SECRET;delete process.env.URL}
});

test('the listed position and available variation data survive a second import',async()=>{
 const p={...item('woo','Sac à main'),position:7,images:['https://a.ma/a','https://a.ma/b'],variants_count:4};
 await saveList(store,[p]);
 await saveList(store,[{...p,images:null,variants_count:null}]);
 const row=await get('woo');
 assert.deepEqual([row.rank,row.images,row.variants_count],[7,p.images,4]);
});
test('cron and manual sourcing bind only to the new shortlist by product id, keep user data and expire prices',async()=>{
 const {begin,execute,picks,saveModel}=await import('../lib/refresh.js');
 await setSetting('refresh-v2',{running:false}); // isolate this test from the claimed dispatch job
 const {getSetting}=await import('../lib/db.js');
 const {defaultModel}=await import('../lib/supplier-math.js');
 const domain='colourpop.com',id=domain+':50';
 const model={...defaultModel({shippingCost:3.5,deliveryRate:65},10),paid:60,ads:12.75};
 await saveModel(model);
 await assert.rejects(saveModel({...model,paid:123}),/percentages/);
 const scan=async name=>{
  if(name!==domain)return {domain:name,status:'waiting'};
  await saveList(store,[{...item('50','Sac à main'),price:300}]);
  return {domain,status:'ok',ranked:true,found:1};
 };
 let runs=0;
 const source=async(top,{progress})=>{
   assert.equal(top[0]?.id,id);
   runs++;
   await progress(1,1);
   return {checkedAt:Date.now(),lines:top.map(({id,kind,title})=>({id,kind,title,lot:{bulk:runs*100,kits:5}})),issues:[]};
 };
 await execute(await begin('cron'),scan,source);
 const first=await picks();
 assert.equal(first.top[0].sourcing.lot.bulk,100);assert.equal(first.sourcing.model.ads,12.75);
 assert.equal(first.top[0].actual,null);
 await q("UPDATE products SET stage='testing',notes='keep',cost=1 WHERE id=$1",[id]);
 const job=await execute(await begin(),scan,source);
 assert.equal((await picks()).top[0].sourcing.lot.bulk,200);
 assert.equal((await get('50')).notes,'keep');assert.equal((await get('50')).cost,1);assert.equal((await get('50')).stage,'testing');
 const key='supplier-scan:'+job.id;
 const entry=await getSetting(key);
 await setSetting(key,{...entry,checkedAt:Date.now()-86400001});
 assert.equal((await picks()).top[0].sourcing,null);
 assert.equal((await getSetting('supplier-scan:'+first.job.id)).lines[0].lot.bulk,100);
 await execute(await begin(),scan,async()=>{throw Error('timeout')});
 const failed=await picks();
 assert.equal(failed.job.success,1);assert.equal(failed.top[0].sourcing,null);
 assert.match(failed.sourcing.message,/interrupted/);
 await saveModel({reset:true});assert.equal((await picks()).sourcing.model.ads,18);
});
