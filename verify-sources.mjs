// 三个第三方源交叉校验：shoppation / eververse.report / kyberscorner
// 用法: node verify-sources.mjs
const SHOP = 'https://shoppation.com/api/shop-json/destiny2';
const REPORT = 'https://api.eververse.report/api/eververse/current';
const KYBER = 'https://kyberscorner.com/destiny2/eververse/';

const get = async (url, opts = {}) => {
  const r = await fetch(url, { cache: 'no-store', headers: { 'user-agent': 'Mozilla/5.0 (compatible; eververse-check)' }, ...opts });
  if (!r.ok) throw new Error(url + ' -> HTTP ' + r.status);
  return r;
};

async function fromShoppation() {
  const j = await (await get(SHOP)).json();
  const items = (j.items || [])
    .filter((i) => /Bright Dust Offers|Silver Offers/.test(i.category || ''))
    .map((i) => ({
      hash: String(i.itemHash),
      name: i.name,
      type: i.rarity,
      currency: i.category === 'Silver Offers' ? 'silver' : 'dust',
      cost: Number(String(i.price).replace(/[^0-9]/g, '')),
    }));
  return { source: 'shoppation', updatedAt: j.updatedAt, items };
}

async function fromReport() {
  const j = await (await get(REPORT)).json();
  const items = (j.sales || []).map((s) => ({
    hash: String(s.itemHash),
    name: s.name,
    type: s.itemType,
    currency: 'dust',
    cost: s.costQuantity,
  }));
  return { source: 'eververse.report', updatedAt: j.snapshotAt, items };
}

async function fromKyber() {
  const html = await (await get(KYBER)).text();
  const re = /<a\b([^>]*data-ke-item="[^"]*"[^>]*)>/g;
  const items = [];
  let m;
  while ((m = re.exec(html))) {
    const attrs = m[1];
    const hashM = /href="https:\/\/www\.light\.gg\/db\/items\/(\d+)\//.exec(attrs);
    const jsonM = /data-ke-item="([^"]*)"/.exec(attrs);
    if (!hashM || !jsonM) continue;
    let data;
    try { data = JSON.parse(jsonM[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&')); } catch { continue; }
    items.push({
      hash: hashM[1],
      name: data.name,
      type: data.itemType,
      currency: data.market === 'silver' ? 'silver' : 'dust',
      cost: Number(data.cost),
    });
  }
  const dateM = html.match(/CURRENT INVENTORY[\s\S]{0,400}?([A-Z][a-z]+ \d{1,2}, \d{4})/);
  return { source: 'kyberscorner', updatedAt: dateM ? dateM[1] : null, items };
}

const byCur = (list, cur) => list.filter((i) => i.currency === cur);
const uniq = (list) => [...new Map(list.map((i) => [i.hash, i])).values()];

function compare(base, other, cur) {
  const a = new Map(uniq(byCur(base.items, cur)).map((i) => [i.hash, i]));
  const b = new Map(uniq(byCur(other.items, cur)).map((i) => [i.hash, i]));
  const onlyA = [...a.keys()].filter((h) => !b.has(h)).map((h) => a.get(h));
  const onlyB = [...b.keys()].filter((h) => !a.has(h)).map((h) => b.get(h));
  const priceDiff = [...a.keys()].filter((h) => b.has(h) && a.get(h).cost !== b.get(h).cost)
    .map((h) => [a.get(h), b.get(h)]);
  return { cur, countA: a.size, countB: b.size, onlyA, onlyB, priceDiff };
}

function show(cmp, nameA, nameB) {
  const ok = !cmp.onlyA.length && !cmp.onlyB.length && !cmp.priceDiff.length;
  console.log(
    `  ${cmp.cur === 'dust' ? '光尘' : '银币'}: ${nameA} ${cmp.countA} 件 / ${nameB} ${cmp.countB} 件  ` +
    (ok ? '一致 ✓' : '不一致 ✗')
  );
  for (const i of cmp.onlyA) console.log(`    - 仅 ${nameA}: ${i.name} (${i.hash}) ${i.cost}`);
  for (const i of cmp.onlyB) console.log(`    - 仅 ${nameB}: ${i.name} (${i.hash}) ${i.cost}`);
  for (const [x, y] of cmp.priceDiff) console.log(`    - 价格不同: ${x.name}  ${nameA}=${x.cost}  ${nameB}=${y.cost}`);
  return ok;
}

const results = await Promise.allSettled([fromShoppation(), fromReport(), fromKyber()]);
const [shop, report, kyber] = results.map((r) => (r.status === 'fulfilled' ? r.value : null));
for (const [i, r] of results.entries()) {
  if (r.status === 'rejected') console.error(`  [失败] ${['shoppation', 'eververse.report', 'kyberscorner'][i]}: ${r.reason.message}`);
}
if (!shop) { console.error('主源 shoppation 不可用，终止'); process.exit(2); }

console.log(`shoppation      ${shop.items.length} 件  更新 ${shop.updatedAt}`);
if (report) console.log(`eververse.report ${report.items.length} 件  快照 ${report.updatedAt}`);
if (kyber) console.log(`kyberscorner    ${kyber.items.length} 件  日期 ${kyber.updatedAt}`);
console.log('');

let allOk = true;
if (report) allOk = show(compare(shop, report, 'dust'), 'shoppation', 'eververse.report') && allOk;
if (kyber) {
  allOk = show(compare(shop, kyber, 'dust'), 'shoppation', 'kyberscorner') && allOk;
  allOk = show(compare(shop, kyber, 'silver'), 'shoppation', 'kyberscorner') && allOk;
}

const ghosts = uniq(shop.items).filter((i) => /机灵|Ghost/i.test((i.type || '') + (i.name || '')));
console.log('\n机灵类（shoppation）:');
for (const g of ghosts) console.log(`  ${g.currency === 'dust' ? '光尘' : '银币'} ${g.cost} | ${g.name} | ${g.type} | ${g.hash}`);

console.log('\n结论: ' + (allOk ? '三源一致' : '存在差异，需要人工确认'));
process.exit(allOk ? 0 : 1);
