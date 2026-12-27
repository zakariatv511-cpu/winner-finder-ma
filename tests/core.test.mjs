import test from 'node:test';
import assert from 'node:assert/strict';
import { classify, NOT_A_PRODUCT } from '../lib/catalog.js';
import { scoreProduct, adVerdict, economics, DEFAULT_SETTINGS, marketSettings } from '../lib/score.js';
import { parseCollection, parseProductPage, parseProductJs, parseCsv, decode } from '../lib/parse.js';
import { robotsAllows } from '../lib/robots.js';
import { isPrivateIp, assertPublic } from '../lib/net.js';

const S = { ...DEFAULT_SETTINGS };
const ctx = { settings: S, storesWithKind: 3, storesScanned: 10 };

test('products are sorted into the right type', () => {
  const k = (t, y) => classify(t, y).kind;
  assert.equal(k('Big Effing Clip in Buttercream Hair Claw'), 'hair claw clip');
  assert.equal(k('White Queen Zippered Pillowcase'), 'satin pillowcase');
  assert.equal(k('CZ Pear Stud Style Huggie Earring'), 'hoop earrings');
  assert.equal(k('Glossy Lip Oil'), 'lip oil');
  assert.equal(k('Elouise Knit Oversized Pullover Sweater'), 'hoodie');
  assert.equal(k('Satin Slip Dress'), 'dress');
  assert.equal(k('Big Effing Clip in Noir', 'Big Effing Clip'), 'hair clip');
  assert.equal(k('Titanium Flower Belly Bar', 'Body Jewellery'), 'body jewelry');
  assert.equal(k('Clip-On Earrings'), 'earrings');
  assert.equal(k('Banana Powder'), 'setting spray');
  assert.equal(classify('Mystery', 'Widget').category, 'Other');
  assert.match('Shipping Protection', NOT_A_PRODUCT); assert.match('E-Gift Card', NOT_A_PRODUCT);
});

test('money: profit, highest supplier cost, unpaid deliveries', () => {
  const e = economics({ price: 30, cost: 8 }, S);
  assert.equal(e.profit, 17); assert.equal(e.maxCost, 15);
  const cod = { ...S, deliveryRate: 60 };
  assert.ok(Math.abs(economics({ price: 30, cost: 8 }, cod).profit - 8.2) < 1e-9);
  const m = economics({ price: 30, cost: null }, cod).maxCost;
  assert.ok(Math.abs(economics({ price: 30, cost: m }, cod).profit - S.minProfit) < 1e-9, 'max cost gives exactly the goal');
  assert.equal(economics({ price: 30, cost: 8, sell_price: 40 }, S).profit, 27);
});

test('Morocco cash on delivery settings', () => {
  const s = marketSettings({ MAD: 10 });
  assert.deepEqual([s.currency, s.deliveryRate, s.shippingCost, s.minProfit], ['MAD', 65, 3.5, 6]);
  const e = economics({ price: 24.9, cost: 7 }, s); // 249 DH product, 70 DH supplier
  assert.ok(Math.abs(e.profit * 10 - 81.35) < 1e-6, 'profit in dirhams');
  assert.ok(Math.abs(e.maxCost * 10 - (249 - 95 / 0.65)) < 1e-6);
  assert.equal(marketSettings({}).shippingCost, 3.5);
});

test('missing facts are unknown and cannot create a high score', () => {
  const r = scoreProduct({ title: 'Claw clip', kind: 'hair claw clip', price: 20, images: [] }, ctx);
  const st = Object.fromEntries(r.tests.map((t) => [t.id, t.status]));
  for (const id of ['bestseller', 'momentum', 'search', 'profit', 'shipping', 'simple']) assert.equal(st[id], 'unknown', id);
  assert.ok(r.confidence < 50);
  assert.ok(r.score < 75, `score ${r.score} is too high for so few facts`);
});

test('strong products beat weak ones and scores stay in range', () => {
  const good = scoreProduct({ title: 'Claw clip', kind: 'hair claw clip', price: 25, cost: 3, rank: 2, prev_rank: 6, demand: 10, weight_g: 80, variants_count: 3, images: [1, 2, 3, 4], checks: { supplier: true, ads: true, wow: true, local: true, need: true } }, { ...ctx, storesWithKind: 5 });
  const poor = scoreProduct({ title: 'Diet gummies', kind: 'x', price: 300, cost: 290, rank: 48, prev_rank: 10, demand: 0, weight_g: 4000, variants_count: 40, images: [], checks: { supplier: false } }, { ...ctx, storesWithKind: 1 });
  assert.equal(good.score, 100); assert.equal(good.confidence, 100);
  assert.ok(poor.score < 25, String(poor.score));
});

test('ad test verdicts', () => {
  const p = (ad, cost = 8) => adVerdict({ price: 30, cost, ad }, S)?.verdict; // break-even is 17
  assert.equal(p({}), undefined);
  assert.equal(p({ spend: 50, orders: 5 }), 'promising');
  assert.equal(p({ spend: 100, orders: 5 }), 'stop');
  assert.equal(p({ spend: 20, orders: 1 }), 'keep');
  assert.equal(p({ spend: 51 }), 'stop');
  assert.equal(p({ spend: 50 }), 'keep');
  assert.equal(p({ spend: 10, orders: 9 }, null), 'need-cost');
  assert.equal(p({ spend: 10, orders: 9 }, 29), 'stop');
});

test('reads a store best-seller page in order', () => {
  const v = (id, title, amount) => ({ price: { amount, currencyCode: 'MAD' }, product: { title, id, url: `/products/p${id}?x=1`, type: 'Clip' }, image: { src: `//shop.com/cdn/shop/files/${id}.jpg?v=1` } });
  const events = JSON.stringify([['page_viewed', {}], ['collection_viewed', { collection: { productVariants: [v('1', 'A "big" clip', 460), v('2', 'B &amp; C', 100), v('1', 'dup', 1)] } }]]);
  const html = `<script>x.publish("collection_viewed_custom");init({initData:1},${JSON.stringify(events)},"b")</script>`;
  const r = parseCollection(html, 'https://shop.com/collections/best-sellers');
  assert.deepEqual(r.map((x) => x.title), ['A "big" clip', 'B & C']);
  assert.equal(r[0].url, 'https://shop.com/products/p1'); assert.equal(r[0].image, 'https://shop.com/cdn/shop/files/1.jpg?v=1'); assert.equal(r[0].currency, 'MAD');
  assert.deepEqual(parseCollection('<html>nothing</html>', 'https://a.com'), []);
});

test('reads one product from any shop page', () => {
  const ld = parseProductPage(`<script type="application/ld+json">{"@graph":[{"@type":"Product","name":"Silk &amp; Co","image":["/a.jpg"],"offers":{"@type":"AggregateOffer","lowPrice":"19.90","priceCurrency":"EUR"}}]}</script>`, 'https://s.com/p');
  assert.equal(ld.title, 'Silk & Co'); assert.equal(ld.price, 19.9); assert.equal(ld.currency, 'EUR'); assert.deepEqual(ld.images, ['https://s.com/a.jpg']);
  const og = parseProductPage(`<meta property="og:title" content="It's nice"><meta property="og:type" content="product"><meta content="12.5" property="og:price:amount">`, 'https://s.com/p');
  assert.equal(og.title, "It's nice"); assert.equal(og.price, 12.5); assert.ok(og.isProduct);
  assert.deepEqual(parseProductPage('<meta property="og:image" content="javascript:alert(1)">', 'https://s.com').images, []);
  assert.equal(decode('&#8217;&#xe9;&#99999999;'), '’é&#99999999;');
  const js = parseProductJs({ variants: [{ weight: 85 }, { weight: 90 }], images: ['//c.com/1.jpg'], price_min: 3000, compare_at_price_min: 4500 });
  assert.deepEqual([js.weight_g, js.variants_count, js.images[0], js.ratioCompare], [90, 2, 'https://c.com/1.jpg', 1.5]);
});

test('reads CSV files with quotes, semicolons and Excel marks', () => {
  assert.deepEqual(parseCsv('\uFEFFTitle;Price\r\n"Clip; big ""XL""";12,5\r\n\r\n'), [{ title: 'Clip; big "XL"', price: '12,5' }]);
  assert.deepEqual(parseCsv('title,url\n"two\nlines",x'), [{ title: 'two\nlines', url: 'x' }]);
});

test('obeys robots.txt', () => {
  const t = 'User-agent: *\nDisallow: /collections/*sort_by*\nAllow: /collections/\nDisallow: /private$\n\nUser-agent: BadBot\nDisallow: /';
  assert.equal(robotsAllows(t, '/collections/best-sellers'), true);
  assert.equal(robotsAllows(t, '/collections/a?sort_by=x'), false);
  assert.equal(robotsAllows(t, '/private'), false); assert.equal(robotsAllows(t, '/private/x'), true);
  assert.equal(robotsAllows(t, '/x', 'badbot'), false);
  assert.equal(robotsAllows('User-agent: *\nDisallow: /', '/a'), false);
  assert.equal(robotsAllows('User-agent: *\nDisallow:', '/a'), true);
});

test('refuses private network addresses', async () => {
  for (const ip of ['127.0.0.1', '10.1.1.1', '192.168.1.1', '172.20.0.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fe80::1', 'fd00::1', '::ffff:127.0.0.1', '::ffff:7f00:1']) assert.equal(isPrivateIp(ip), true, ip);
  for (const ip of ['8.8.8.8', '23.227.38.65', '2606:4700::1']) assert.equal(isPrivateIp(ip), false, ip);
  for (const u of ['http://a.com', 'https://127.0.0.1', 'https://[::1]/', 'https://localhost', 'https://a.com:8080', 'file:///etc/passwd', 'https://u:p@a.com', 'x']) await assert.rejects(assertPublic(u), u);
});

test('amounts in explanations carry the $ mark the app converts', () => {
  const r = scoreProduct({ title: 'Clip', kind: 'hair clip', price: 24.99, images: [] }, ctx);
  assert.match(r.tests.find((t) => t.id === 'price').why, /^Sells at \$24\.99\. Your range is \$12 to \$60\.$/);
  assert.match(r.tests.find((t) => t.id === 'profit').why, /under \$9\.99\./);
  assert.match(adVerdict({ price: 30, cost: 8, ad: { spend: 50, orders: 5 } }, S).text, /\$10 each, under your \$17 limit/);
});
