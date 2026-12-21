// Eververse 每日机灵邮件（三站合集）
// 用法:
//   node eververse-daily.mjs          -> 只生成预览，不发信
//   node eververse-daily.mjs --send   -> 检查状态后发送（需要 SMTP 环境变量）
// 环境变量: SMTP_HOST/SMTP_PORT/SMTP_USER/SMTP_PASS/MAIL_TO
// 可选变量: BUNGIE_API_KEY（用于中文名）、WATCH_ITEM_HASH（默认 IX Shell，填 none 关闭）、WATCH_ITEM_NAME
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SHOP = 'https://shoppation.com/api/shop-json/destiny2';
const REPORT = 'https://api.eververse.report/api/eververse/current';
const KYBER = 'https://kyberscorner.com/destiny2/eververse/';
const BUNGIE_ITEM = 'https://www.bungie.net/Platform/Destiny2/Manifest/DestinyInventoryItemDefinition/';
const USER_AGENT = 'eververse-daily/1.0 (+https://github.com/weilai5201314/eververse-daily)';

const rawWatchHash = (process.env.WATCH_ITEM_HASH ?? '').trim();
const WATCH_HASH = /^none$/i.test(rawWatchHash) ? '' : (rawWatchHash || '3988979188');
const WATCH_NAME = (process.env.WATCH_ITEM_NAME || '').trim() || 'IX Shell';

const outDir = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.join(outDir, 'data');
const histDir = path.join(dataDir, 'history');
const prevDir = path.join(dataDir, 'previews');
const stateFile = path.join(dataDir, 'state.json');
const cacheFile = path.join(dataDir, 'zh-cache.json');
const logFile = path.join(dataDir, 'run.log');
fs.mkdirSync(histDir, { recursive: true });
fs.mkdirSync(prevDir, { recursive: true });

const pad = (n) => String(n).padStart(2, '0');
const bjDate = (iso) => {
  const b = new Date(new Date(iso).getTime() + 8 * 3600 * 1000);
  return b.getUTCFullYear() + '-' + pad(b.getUTCMonth() + 1) + '-' + pad(b.getUTCDate());
};
const fmt = (n) => Number(n).toLocaleString('en-US');
const log = (m) => fs.appendFileSync(logFile, '[' + new Date().toISOString() + '] ' + m + '\n', 'utf8');
const readJson = (file) => {
  if (!fs.existsSync(file)) return {};
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return {}; }
};
const readState = () => readJson(stateFile);
const readCache = () => readJson(cacheFile);

// 对日志和异常消息中的邮箱地址做脱敏，防止在公开仓库 Actions 日志中泄露收发件人地址
const redact = (s) => String(s ?? '').replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '***@***');
const escHtml = (s) => String(s ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');
const safeUrl = (u) => (typeof u === 'string' && /^https:\/\//i.test(u) ? escHtml(u) : '');
const wrapEmailHtml = (inner) =>
  '<!DOCTYPE html>' +
  '<html lang="zh-CN">' +
  '<head>' +
  '<meta charset="utf-8">' +
  '<meta name="viewport" content="width=device-width,initial-scale=1">' +
  '<meta name="color-scheme" content="light dark">' +
  '<meta name="supported-color-schemes" content="light dark">' +
  '<style>' +
  ':root { color-scheme: light dark; supported-color-schemes: light dark; }' +
  'html, body { margin: 0; padding: 0; background-color: #ffffff; color: #222222; }' +
  '@media (prefers-color-scheme: dark) {' +
  'html, body, .ev-bg { background-color: #000000 !important; color: #f2f2f2 !important; }' +
  '.ev-title { color: #f2f2f2 !important; }' +
  '.ev-sub { color: #a1a1a6 !important; }' +
  '.ev-muted { color: #8e8e93 !important; }' +
  '.ev-foot { color: #7c7c80 !important; }' +
  '.ev-cell { border-bottom-color: #2c2c2e !important; color: #f2f2f2 !important; }' +
  '.ev-dust { color: #f0b429 !important; }' +
  '.ev-silver { color: #5b9bff !important; }' +
  '}' +
  '</style>' +
  '</head>' +
  '<body class="ev-bg" style="margin:0;padding:0;background-color:#ffffff;color:#222222">' +
  '<div class="ev-bg" style="background-color:#ffffff;padding:12px 16px">' +
  inner +
  '</div>' +
  '</body>' +
  '</html>';

// 单个请求 20 秒上限：源吊死时只让那一个源失败，不要拖到 workflow 的 10 分钟上限把整轮 cancel 掉。
const FETCH_TIMEOUT_MS = 20000;

const getText = async (url) => {
  const r = await fetch(url, {
    cache: 'no-store',
    headers: { 'user-agent': USER_AGENT },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!r.ok) throw new Error(url + ' -> HTTP ' + r.status);
  return r.text();
};

async function fromShoppation() {
  const j = JSON.parse(await getText(SHOP));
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
  const j = JSON.parse(await getText(REPORT));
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
  const html = await getText(KYBER);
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
  return { source: 'kyberscorner', updatedAt: null, items };
}

const uniq = (list) => [...new Map(list.map((i) => [i.hash, i])).values()];
const byCur = (list, cur) => list.filter((i) => i.currency === cur);

function unionOf(sources, cur) {
  const map = new Map();
  for (const s of sources) {
    if (!s) continue;
    for (const i of uniq(byCur(s.items, cur))) {
      const prev = map.get(i.hash);
      if (!prev) { map.set(i.hash, { ...i, from: [s.source] }); continue; }
      prev.from.push(s.source);
      if (!prev.icon && i.icon) prev.icon = i.icon;
      if (i.cost > prev.cost) prev.cost = i.cost;
    }
  }
  return [...map.values()];
}

const isGhost = (i) => /Ghost Shell|Ghost Projection/i.test(i.type || '');
const TYPE_ZH = { 'Ghost Shell': '机灵外壳', 'Ghost Projection': '机灵投影' };
const typeLabel = (i) => TYPE_ZH[i.type] || i.type;

async function zhNames(hashes) {
  const key = process.env.BUNGIE_API_KEY;
  const cache = readCache();
  const warning = key ? '' : '未配置 BUNGIE_API_KEY，跳过中文名';
  if (!key) return { names: cache, warning };
  for (const h of hashes.filter((x) => !cache[x])) {
    try {
      const r = await fetch(BUNGIE_ITEM + h + '/?lc=zh-chs', {
        headers: { 'X-API-Key': key, 'user-agent': USER_AGENT },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      const j = await r.json();
      const n = j.Response && j.Response.displayProperties ? j.Response.displayProperties.name : '';
      if (n) cache[h] = n;
    } catch { /* 单件失败不影响整体 */ }
  }
  fs.writeFileSync(cacheFile, JSON.stringify(cache, null, 2), 'utf8');
  return { names: cache, warning };
}

async function main() {
  const now = new Date();
  const cycleStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 17, 0, 0));
  if (cycleStart > now) cycleStart.setUTCDate(cycleStart.getUTCDate() - 1);
  const today = bjDate(cycleStart.toISOString());

  const sourceNames = ['shoppation', 'eververse.report', 'kyberscorner'];
  const loaded = await Promise.allSettled([fromShoppation(), fromReport(), fromKyber()]);
  const sources = loaded.filter((r) => r.status === 'fulfilled').map((r) => r.value);
  loaded.forEach((r, idx) => {
    if (r.status === 'rejected') {
      const msg = r.reason && r.reason.message ? r.reason.message : r.reason;
      const cause = r.reason && r.reason.cause && (r.reason.cause.code || r.reason.cause.message);
      console.error('source failed (' + sourceNames[idx] + '):', redact(msg) + (cause ? ' (' + redact(cause) + ')' : ''));
    }
  });
  if (!sources.length) throw new Error('三个数据源全部不可用');

  const anchor = sources.find((s) => s.source === 'shoppation');
  if (anchor && anchor.updatedAt) {
    const ageMin = (now - new Date(anchor.updatedAt)) / 60000;
    const lagMin = (cycleStart - new Date(anchor.updatedAt)) / 60000;
    if (lagMin > 120 || ageMin > 36 * 60) {
      console.log('SKIP: 数据未随本周期刷新（shoppation updatedAt=' + anchor.updatedAt + '）');
      log('STALE ' + today + ' anchor=' + anchor.updatedAt);
      return;
    }
  }

  // 换档后各源刷新有先后：kyberscorner 会滞后 30~60 分钟整页仍是上一档，
  // eververse.report 的整点快照也可能慢一拍。直接取并集会把昨天的机灵混进今天的邮件。
  // 规则：多数表决挑锚点（与最多其他源重合 >= 50% 的那个源），再丢掉与锚点重合 < 50% 的源。
  // 不用单纯比时间戳：report 可能时间新、内容旧，那样会把唯一覆盖银币的 shoppation 误杀。
  const overlapRatio = (a, b) => {
    const bs = new Set(b.items.map((i) => i.hash));
    const own = uniq(a.items);
    return own.length ? own.filter((i) => bs.has(i.hash)).length / own.length : 0;
  };
  if (sources.length > 1) {
    const support = sources.map((s) => sources.filter((o) => o !== s && overlapRatio(s, o) >= 0.5).length);
    const anchorSrc = sources[support.indexOf(Math.max(...support))];
    const ref = new Set(anchorSrc.items.map((i) => i.hash));
    for (const s of sources.slice()) {
      if (s === anchorSrc) continue;
      const own = uniq(s.items);
      if (!own.length) continue;
      const hit = own.filter((i) => ref.has(i.hash)).length;
      if (hit / own.length < 0.5) {
        console.warn(s.source + ' 判定为过期快照（与 ' + anchorSrc.source + ' 重合 ' + hit + '/' + own.length + '），本轮丢弃该源');
        log('STALE-SRC ' + s.source + ' ' + today + ' overlap=' + hit + '/' + own.length + ' ref=' + anchorSrc.source);
        sources.splice(sources.indexOf(s), 1);
      }
    }
  }

  const dust = unionOf(sources, 'dust');
  const silver = unionOf(sources, 'silver');
  const ghostsDust = dust.filter(isGhost);
  const ghostsSilver = silver.filter(isGhost);
  const allGhosts = [...ghostsDust, ...ghostsSilver];

  const { names, warning } = await zhNames(allGhosts.map((g) => g.hash));
  for (const g of allGhosts) g.zh = names[g.hash] || '';

  const counts = sources.map((s) => s.source + '(光尘' + uniq(byCur(s.items, 'dust')).length + '/银币' + uniq(byCur(s.items, 'silver')).length + ')');
  const unionNote = '数据源：' + counts.join(' + ') + '，取并集';

  const line = (g) => '• ' + (g.zh ? g.zh + '（' + g.name + '）' : g.name) + ' — ' + typeLabel(g) + ' — ' + fmt(g.cost);
  const bodyText =
    '【命运2】今日机灵 · ' + today + '\n\n' +
    '光尘（Bright Dust）\n' + (ghostsDust.length ? ghostsDust.map(line).join('\n') : '今天没有') + '\n\n' +
    '银币（Silver）\n' + (ghostsSilver.length ? ghostsSilver.map(line).join('\n') : '今天没有') + '\n\n' +
    unionNote + '\n' +
    (warning ? warning + '\n' : '');

  const iconCell = (g) => {
    const url = safeUrl(g.icon);
    return url ? '<img src="' + url + '" width="48" height="48" style="border-radius:6px;display:block">' : '';
  };
  const htmlRow = (g) =>
    '<tr>' +
    '<td class="ev-cell" style="padding:8px 10px;border-bottom:1px solid #eee;width:56px">' + iconCell(g) + '</td>' +
    '<td class="ev-cell" style="padding:8px 10px;border-bottom:1px solid #eee"><b>' + escHtml(g.zh || g.name) + '</b>' +
    (g.zh ? '<br><span class="ev-sub" style="color:#888;font-size:12px">' + escHtml(g.name) + '</span>' : '') +
    '<br><span class="ev-muted" style="color:#aaa;font-size:12px">' + escHtml(typeLabel(g)) + '</span></td>' +
    '<td class="ev-cell" style="padding:8px 10px;border-bottom:1px solid #eee;text-align:right;white-space:nowrap"><b>' + escHtml(fmt(g.cost)) + '</b></td>' +
    '</tr>';
  const section = (title, list, color, cls) =>
    '<h3 class="' + cls + '" style="margin:22px 0 8px;color:' + color + '">' + escHtml(title) + '</h3>' +
    (list.length
      ? '<table style="border-collapse:collapse;width:100%">' + list.map(htmlRow).join('') + '</table>'
      : '<p class="ev-sub" style="color:#888">今天没有</p>');
  const bodyHtml = wrapEmailHtml(
    '<div class="ev-title" style="font-family:-apple-system,Segoe UI,Microsoft YaHei,sans-serif;max-width:600px;margin:0 auto;color:#222">' +
    '<h2 style="margin:0 0 4px">【命运2】今日机灵</h2>' +
    '<p class="ev-sub" style="color:#888;margin:0 0 12px">' + escHtml(today) + ' · Eververse</p>' +
    section('光尘（Bright Dust）', ghostsDust, '#c98a00', 'ev-dust') +
    section('银币（Silver）', ghostsSilver, '#2f6fdb', 'ev-silver') +
    '<p class="ev-foot" style="color:#bbb;font-size:12px;margin-top:22px">' + escHtml(unionNote) + '</p>' +
    '</div>'
  );

  fs.writeFileSync(path.join(histDir, today + '.json'), JSON.stringify({ cycleStart, sources: counts, dust, silver, ghosts: allGhosts }, null, 2), 'utf8');
  const previewTxt = path.join(prevDir, 'preview-' + today + '.txt');
  const previewHtml = path.join(prevDir, 'preview-' + today + '.html');
  fs.writeFileSync(previewTxt, bodyText, 'utf8');
  fs.writeFileSync(previewHtml, bodyHtml, 'utf8');
  console.log(bodyText);

  if (!process.argv.includes('--send')) return;

  const state = readState();

  // --test：只发一封测试信，不写 state、不发关注商品提醒，明天的定时照常发。
  if (process.argv.includes('--test')) {
    await send('【命运2】今日机灵 · ' + today + '（测试）', bodyText, bodyHtml);
    log('TEST ' + today);
    fs.rmSync(previewTxt, { force: true });
    fs.rmSync(previewHtml, { force: true });
    console.log('test mail sent, state untouched');
    return;
  }

  if (state.lastSentCycle === today) {
    console.log('SKIP: ' + today + ' 已发送过，不重复发送');
    log('SKIP ' + today + ' already sent');
  } else {
    await send('【命运2】今日机灵 · ' + today, bodyText, bodyHtml);
    state.lastSentCycle = today;
    state.lastSentAt = new Date().toISOString();
    fs.writeFileSync(stateFile, JSON.stringify(state, null, 2), 'utf8');
    log('SENT ' + today);
  }

  const watched = WATCH_HASH ? allGhosts.find((g) => g.hash === WATCH_HASH) : null;
  if (watched && state.ixAlertedCycle !== today) {
    const watchZh = watched.zh || watched.name || WATCH_NAME;
    const watchEn = watched.name || WATCH_NAME;
    const watchCur = watched.currency === 'dust' ? '光尘' : '银币';
    const watchIcon = safeUrl(watched.icon);
    const ixText = '【命运2】' + watchEn + ' 上架提醒 · ' + today + '\n\n' +
      watchZh + '（' + watchEn + '）— ' + typeLabel(watched) + ' — ' + fmt(watched.cost) + '（' + watchCur + '）\n\n' +
      '轮换结束时间以游戏内为准。';
    const ixHtml = wrapEmailHtml(
      '<div class="ev-title" style="font-family:-apple-system,Segoe UI,Microsoft YaHei,sans-serif;max-width:520px;margin:0 auto;color:#222">' +
      '<h2 class="ev-dust" style="color:#c98a00">⭐ ' + escHtml(watchEn) + ' 上架了</h2>' +
      '<p class="ev-sub" style="color:#888">' + escHtml(today) + '</p>' +
      '<table style="border-collapse:collapse"><tr>' +
      '<td style="padding:10px">' + (watchIcon ? '<img src="' + watchIcon + '" width="72" height="72" style="border-radius:8px;display:block">' : '') + '</td>' +
      '<td class="ev-title" style="padding:10px;color:#222"><b style="font-size:18px">' + escHtml(watchZh) + '</b><br><span class="ev-sub" style="color:#888">' + escHtml(watchEn) + ' · ' + escHtml(typeLabel(watched)) + '</span><br><b>' + escHtml(fmt(watched.cost)) + '</b> ' + watchCur + '</td>' +
      '</tr></table></div>'
    );
    await send('⭐ ' + watchEn + ' 上架 · ' + today, ixText, ixHtml);
    state.ixAlertedCycle = today;
    fs.writeFileSync(stateFile, JSON.stringify(state, null, 2), 'utf8');
    log('WATCH ALERT ' + today + ' hash=' + WATCH_HASH);
  }

  fs.rmSync(previewTxt, { force: true });
  fs.rmSync(previewHtml, { force: true });
  console.log('done');
}

async function send(subject, text, html) {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_TO } = process.env;
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS || !MAIL_TO) throw new Error('缺少 SMTP 环境变量');
  const nodemailer = (await import('nodemailer')).default;
  const transporter = nodemailer.createTransport({
    host: SMTP_HOST,
    port: Number(SMTP_PORT || 465),
    secure: Number(SMTP_PORT || 465) === 465,
    auth: { user: SMTP_USER, pass: SMTP_PASS },
  });
  let info;
  try {
    info = await transporter.sendMail({ from: '"Eververse 日报" <' + SMTP_USER + '>', to: MAIL_TO, subject, text, html });
  } catch (err) {
    // 仅提取安全诊断字段并脱敏邮箱，避免 Nodemailer 异常对象的 envelope/rejected 字段把收发件人地址打印进公开日志
    const meta = [err && err.code, err && err.responseCode ? 'SMTP ' + err.responseCode : '', err && err.command]
      .filter(Boolean)
      .join(' / ');
    throw new Error('SMTP 发送失败' + (meta ? ' (' + meta + ')' : '') + ': ' + redact(err && err.message ? err.message : err));
  }
  const acceptedCount = (info.accepted || []).length;
  const rejectedCount = (info.rejected || []).length;
  const response = redact(info.response);
  const ok = acceptedCount > 0 && rejectedCount === 0 && String(info.response || '').startsWith('250');
  if (!ok) {
    throw new Error('SMTP 未确认发送: ' + JSON.stringify({ acceptedCount, rejectedCount, response }));
  }
  console.log('mail sent: ' + subject + ' (' + response + ')');
}

main().catch((e) => {
  console.error('ERROR:', redact(e && e.message ? e.message : e));
  process.exit(1);
});
