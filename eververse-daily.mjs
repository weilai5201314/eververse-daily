// Eververse 每日机灵邮件
// 用法:
//   node eververse-daily.mjs          -> 只生成预览（不发信）
//   node eververse-daily.mjs --send   -> 检查状态后发送（需要 SMTP 环境变量）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const STARSIDE = 'https://starside.work/rotation/eververse.json';
const REPORT = 'https://api.eververse.report/api/eververse/current';

const outDir = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.join(outDir, 'data');
const histDir = path.join(dataDir, 'history');
const prevDir = path.join(dataDir, 'previews');
const stateFile = path.join(dataDir, 'state.json');
const logFile = path.join(dataDir, 'run.log');
fs.mkdirSync(histDir, { recursive: true });
fs.mkdirSync(prevDir, { recursive: true });

const pad = (n) => String(n).padStart(2, '0');
const now = new Date();
const todayFallback = now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate());
const bjDate = (iso) => {
  if (!iso) return todayFallback;
  const d = new Date(iso);
  const b = new Date(d.getTime() + 8 * 3600 * 1000);
  return b.getUTCFullYear() + '-' + pad(b.getUTCMonth() + 1) + '-' + pad(b.getUTCDate());
};
const isGhost = (it) => /机灵/.test(it.type + it.name);
const fmt = (n) => Number(n).toLocaleString('en-US');
const log = (m) => fs.appendFileSync(logFile, '[' + new Date().toISOString() + '] ' + m + '\n', 'utf8');
const readState = () => (fs.existsSync(stateFile) ? JSON.parse(fs.readFileSync(stateFile, 'utf8')) : {});

async function main() {
  const data = await (await fetch(STARSIDE)).json();
  const items = data.items || [];
  const today = bjDate(data.cycleStart);
  const ghosts = items.filter(isGhost);

  let checkNote = '';
  try {
    const report = await (await fetch(REPORT)).json();
    const sDust = new Set(items.filter((x) => x.currency === 'dust').map((x) => String(x.hash)));
    const rDust = new Set(report.sales.map((x) => String(x.itemHash)));
    const overlap = [...sDust].filter((h) => rDust.has(h)).length;
    if (sDust.size !== rDust.size || overlap !== sDust.size) {
      checkNote = '⚠️ 数据源不一致：starside 光尘 ' + sDust.size + ' 件 / eververse.report ' + rDust.size + ' 件';
    }
  } catch (e) {
    checkNote = '⚠️ 交叉校验失败：' + e.message;
  }

  const dust = ghosts.filter((g) => g.currency === 'dust');
  const silver = ghosts.filter((g) => g.currency === 'silver');
  const line = (g) => '• ' + g.name + '（' + g.type + '）— ' + fmt(g.cost);
  const bodyText =
    '【命运2】今日机灵 · ' + today + '\n\n' +
    '光尘（Bright Dust）\n' + (dust.length ? dust.map(line).join('\n') : '今天没有') + '\n\n' +
    '银币（Silver）\n' + (silver.length ? silver.map(line).join('\n') : '今天没有') + '\n' +
    (checkNote ? '\n' + checkNote + '\n' : '') +
    '\n数据更新：' + (data.updatedAt || '未知') + '\n来源：starside.work';

  const htmlRow = (g) =>
    '<tr><td style="padding:8px 12px;border-bottom:1px solid #eee">' +
    '<a href="' + g.icon + '"><img src="' + g.icon + '" width="42" height="42" style="vertical-align:middle;border-radius:4px"></a></td>' +
    '<td style="padding:8px 12px;border-bottom:1px solid #eee"><b>' + g.name + '</b><br><span style="color:#888;font-size:12px">' + g.type + '</span></td>' +
    '<td style="padding:8px 12px;border-bottom:1px solid #eee;text-align:right;white-space:nowrap">' + fmt(g.cost) + '</td></tr>';
  const section = (title, list, color) =>
    '<h3 style="margin:20px 0 8px;color:' + color + '">' + title + '</h3>' +
    (list.length
      ? '<table style="border-collapse:collapse;width:100%">' + list.map(htmlRow).join('') + '</table>'
      : '<p style="color:#888">今天没有</p>');
  const bodyHtml =
    '<div style="font-family:-apple-system,Segoe UI,Microsoft YaHei,sans-serif;max-width:600px;margin:0 auto;color:#222">' +
    '<h2 style="margin:0 0 4px">【命运2】今日机灵</h2>' +
    '<p style="color:#888;margin:0 0 12px">' + today + ' · Eververse</p>' +
    section('光尘（Bright Dust）', dust, '#c98a00') +
    section('银币（Silver）', silver, '#2f6fdb') +
    (checkNote ? '<p style="color:#c00;font-size:13px">' + checkNote + '</p>' : '') +
    '<p style="color:#aaa;font-size:12px;margin-top:20px">数据更新：' + (data.updatedAt || '未知') + ' · 来源 starside.work</p>' +
    '</div>';

  fs.writeFileSync(path.join(histDir, today + '.json'), JSON.stringify(data, null, 2), 'utf8');
  const previewTxt = path.join(prevDir, 'preview-' + today + '.txt');
  const previewHtml = path.join(prevDir, 'preview-' + today + '.html');
  fs.writeFileSync(previewTxt, bodyText, 'utf8');
  fs.writeFileSync(previewHtml, bodyHtml, 'utf8');
  console.log(bodyText);

  if (!process.argv.includes('--send')) return;

  const state = readState();
  const cycleAgeH = (Date.now() - new Date(data.cycleStart).getTime()) / 3600000;
  if (!Number.isFinite(cycleAgeH) || cycleAgeH > 36) {
    console.log('SKIP: 数据过旧（cycleStart=' + data.cycleStart + '，' + cycleAgeH.toFixed(1) + ' 小时前），不发送');
    log('STALE ' + today + ' cycleAge=' + cycleAgeH.toFixed(1) + 'h');
    return;
  }
  if (state.lastSentCycle === today) {
    console.log('SKIP: ' + today + ' 已发送过（' + (state.lastSentAt || '') + '），不再重复发送');
    log('SKIP ' + today + ' already sent');
    return;
  }

  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_TO } = process.env;
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS || !MAIL_TO) throw new Error('缺少 SMTP 环境变量');
  const nodemailer = await import('nodemailer');
  const transporter = nodemailer.default.createTransport({
    host: SMTP_HOST,
    port: Number(SMTP_PORT || 465),
    secure: Number(SMTP_PORT || 465) === 465,
    auth: { user: SMTP_USER, pass: SMTP_PASS },
  });

  let info;
  try {
    info = await transporter.sendMail({
      from: '"Eververse 日报" <' + SMTP_USER + '>',
      to: MAIL_TO,
      subject: '【命运2】今日机灵 · ' + today,
      text: bodyText,
      html: bodyHtml,
    });
  } catch (e) {
    log('SEND FAIL ' + today + ' ' + e.message);
    throw e;
  }

  const accepted = info.accepted || [];
  const rejected = info.rejected || [];
  const ok = accepted.length > 0 && rejected.length === 0 && String(info.response || '').startsWith('250');
  if (!ok) {
    log('SEND UNCONFIRMED ' + today + ' accepted=' + JSON.stringify(accepted) + ' rejected=' + JSON.stringify(rejected) + ' response=' + info.response);
    throw new Error('SMTP 未确认发送: ' + JSON.stringify({ accepted, rejected, response: info.response }));
  }

  fs.writeFileSync(stateFile, JSON.stringify({
    lastSentCycle: today,
    lastSentAt: new Date().toISOString(),
    lastResponse: info.response,
    lastMessageId: info.messageId,
  }, null, 2), 'utf8');
  log('SENT ' + today + ' to ' + MAIL_TO + ' response=' + info.response);
  console.log('mail sent to ' + MAIL_TO + ' (' + info.response + ')');
  fs.unlinkSync(previewTxt);
  fs.unlinkSync(previewHtml);
  console.log('previews removed (history kept)');
}

main().catch((e) => { console.error('ERROR', e); process.exit(1); });
