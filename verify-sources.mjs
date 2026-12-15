// 三源交叉校验（合集模式）：shoppation / eververse.report / kyberscorner
// 任一源缺失只警告；各源数量不同时取并集，重复的按 hash 合并
// 用法: node verify-sources.mjs
const SHOP = 'https://shoppation.com/api/shop-json/destiny2';
const REPORT = 'https://api.eververse.report/api/eververse/current';
const KYBER = 'https://kyberscorner.com/destiny2/eververse/';

const USER_AGENT = 'eververse-daily/1.0 (+https://github.com/weilai5201314/eververse-daily)';

const get = async (url) => {
  const r = await fetch(url, { cache: 'no-store', headers: { 'user-agent': USER_AGENT }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(url + ' -> HTTP ' + r.status);
  return r;
};

async function fromShoppation() {
  const j = await (await get(SHOP)).json();
  return {
    source: 'shoppation',
    updatedAt: j.updatedAt,
    items: (j.items || [])
      .filter((i) => /Bright Dust Offers|Silver Offers/.test(i.category || ''))
      .map((i) => ({
        hash: String(i.itemHash),
        name: i.name,
        type: i.rarity,
        currency: i.category === 'Silver Offers' ? 'silver' : 'dust',
        cost: Number(String(i.price).replace(/[^0-9]/g, '')),
        icon: i.icon || '',
      })),
  };
}

async function fromReport() {
  const j = await (await get(REPORT)).json();
  return {
    source: 'eververse.report',
    updatedAt: j.snapshotAt,
    items: (j.sales || []).map((s) => ({
      hash: String(s.itemHash),
      name: s.name,
      type: s.itemType,
      currency: 'dust',
      cost: s.costQuantity,
      icon: s.iconUrl || '',
    })),
  };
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
    const iconM = /<img[^>]*src="([^"]+)"/.exec(m[0]);
    items.push({
      hash: hashM[1],
      name: data.name,
      type: data.itemType,
      currency: data.market === 'silver' ? 'silver' : 'dust',
      cost: Number(data.cost),
      icon: iconM ? iconM[1].replace(/&#038;/g, '&') : '',
    });
  }
  const dateM = html.match(/CURRENT INVENTORY[\s\S]{0,400}?([A-Z][a-z]+ \d{1,2}, \d{4})/);
  return { source: 'kyberscorner', updatedAt: dateM ? dateM[1] : null, items };
}

const uniq = (list) => [...new Map(list.map((i) => [i.hash, i])).values()];
const byCur = (list, cur) => list.filter((i) => i.currency === cur);

/** 合并各源，返回 { items, conflicts }。cost 取最大值（0 通常代表缺失或不可购买）。 */
function unionOf(sources, cur) {
  const map = new Map();
  const conflicts = [];
  for (const s of sources) {
    if (!s) continue;
    for (const i of uniq(byCur(s.items, cur))) {
      const prev = map.get(i.hash);
      if (!prev) { map.set(i.hash, { ...i, from: [s.source] }); continue; }
      prev.from.push(s.source);
      if (!prev.icon && i.icon) prev.icon = i.icon;
      if (prev.cost !== i.cost) {
        conflicts.push({ name: prev.name, hash: i.hash, a: { src: prev.from[0], cost: prev.cost }, b: { src: s.source, cost: i.cost } });
        if (i.cost > prev.cost) prev.cost = i.cost;
      }
    }
  }
  return { items: [...map.values()], conflicts };
}

const results = await Promise.allSettled([fromShoppation(), fromReport(), fromKyber()]);
const names = ['shoppation', 'eververse.report', 'kyberscorner'];
const [shop, report, kyber] = results.map((r) => (r.status === 'fulfilled' ? r.value : null));
results.forEach((r, i) => { if (r.status === 'rejected') console.error(`  [失败] ${names[i]}: ${r.reason.message}`); });
if (!shop && !report && !kyber) { console.error('三个源全部不可用'); process.exit(2); }

console.log('各源条目:');
for (const [i, s] of [shop, report, kyber].entries()) {
  if (!s) continue;
  const d = uniq(byCur(s.items, 'dust')).length, v = uniq(byCur(s.items, 'silver')).length;
  console.log(`  ${names[i].padEnd(16)} 光尘 ${d} + 银币 ${v}   (${s.updatedAt || '-'})`);
}

const live = [shop, report, kyber].filter(Boolean);
const dust = unionOf(live, 'dust');
const silver = unionOf(live, 'silver');
console.log(`\n合集: 光尘 ${dust.items.length} 件 / 银币 ${silver.items.length} 件`);

const diffs = [];
if (shop && report) for (const cur of ['dust']) {
  const a = new Set(byCur(shop.items, cur).map((i) => i.hash));
  const b = new Set(byCur(report.items, cur).map((i) => i.hash));
  for (const h of a) if (!b.has(h)) diffs.push(`${cur}: 仅 shoppation ${shop.items.find((i) => i.hash === h).name}`);
  for (const h of b) if (!a.has(h)) diffs.push(`${cur}: 仅 eververse.report ${report.items.find((i) => i.hash === h).name}`);
}
if (shop && kyber) for (const cur of ['dust', 'silver']) {
  const a = new Map(uniq(byCur(shop.items, cur)).map((i) => [i.hash, i]));
  const b = new Map(uniq(byCur(kyber.items, cur)).map((i) => [i.hash, i]));
  for (const [h, i] of a) if (!b.has(h)) diffs.push(`${cur}: 仅 shoppation ${i.name} (${i.cost})`);
  for (const [h, i] of b) if (!a.has(h)) diffs.push(`${cur}: 仅 kyberscorner ${i.name} (${i.cost})`);
  for (const [h, i] of a) if (b.has(h) && b.get(h).cost !== i.cost) diffs.push(`${cur}: 价格不同 ${i.name}  shop=${i.cost}  kyber=${b.get(h).cost}`);
}
if (diffs.length) { console.log('\n差异（已按合集处理）:'); for (const d of diffs) console.log('  - ' + d); }
else console.log('\n差异: 无');

// kyberscorner 换档后会滞后 30~60 分钟，此时整页还是上一档：与主源完全无重合即判过期
if (kyber && (shop || report)) {
  const ref = new Set([...(shop ? shop.items : []), ...(report ? report.items : [])].map((i) => i.hash));
  const own = uniq(kyber.items);
  const hit = own.filter((i) => ref.has(i.hash)).length;
  if (ref.size && own.length && hit / own.length < 0.5) {
    console.log(`\n⚠ kyberscorner 疑似过期快照（与主源重合 ${hit}/${own.length}），主流程会自动丢弃该源`);
  }
}

const ghosts = [...dust.items, ...silver.items].filter((i) => /Ghost/i.test((i.type || '') + (i.name || '')));
console.log(`\n机灵类 ${ghosts.length} 件:`);
for (const g of ghosts) {
  console.log(`  ${g.currency === 'dust' ? '光尘' : '银币'} ${String(g.cost).padStart(5)} | ${g.name} | ${g.type} | ${g.icon ? '有图' : '无图'} | ${g.from.join('+')}`);
}
