# 配置与部署指南（SETUP）

本文档说明如何从零把本项目部署到你自己的 GitHub 账号，并搭配免费的 **Cloudflare Workers** 实现每天准点自动推送邮件。全程不需要购买服务器。

---

## 目录

1. [第一步：Fork 仓库并启用 Actions](#第一步fork-仓库并启用-actions)
2. [第二步：在 GitHub 页面配置 Secrets（必填）](#第二步在-github-页面配置-secrets必填)
3. [第三步：（可选）自定义单独监控的机灵商品](#第三步可选自定义单独监控的机灵商品)
4. [第四步：在 GitHub 页面手动测试发信](#第四步在-github-页面手动测试发信)
5. [第五步：配置 Cloudflare Workers 免费定时触发](#第五步配置-cloudflare-workers-免费定时触发)
6. [本地运行说明](#本地运行说明)
7. [常见问题排查](#常见问题排查)

---

## 第一步：Fork 仓库并启用 Actions

1. 点击本仓库右上角的 **Fork**，将其复制到你的 GitHub 账号下。
2. 进入你 Fork 后的仓库，点击顶部导航栏的 **Actions**。
3. GitHub 对 Fork 仓库默认会暂停工作流，点击绿色按钮 **I understand my workflows, go ahead and enable them** 启用它。
4. （可选检查）进入 **Settings → Actions → General → Workflow permissions**，确认未禁用工作流写入权限。工作流文件 [.github/workflows/eververse.yml](./.github/workflows/eververse.yml) 内已声明 `permissions: contents: write`，用于把 `data/state.json` 自动写回仓库实现去重。

> **如果希望立刻发今天的日报**：确认仓库里的 `data/state.json` 内容为 `{}`（如果里面已有今天的日期，把它改回 `{}` 并提交即可）。

---

## 第二步：在 GitHub 页面配置 Secrets（必填）

请**不要**把任何邮箱、授权码或 API Key 直接写进代码文件。所有敏感信息统一放在 GitHub Secrets 中：

打开你的仓库页面 → **Settings** → 左侧 **Secrets and variables** → **Actions** → 切换到 **Secrets** 标签 → 点击 **New repository secret**，逐个添加以下条目：

| Secret 名称 | 是否必填 | 说明 | 示例值 |
| --- | --- | --- | --- |
| `SMTP_HOST` | 必填 | 发件邮箱的 SMTP 服务器地址 | `smtp.qq.com` |
| `SMTP_PORT` | 必填 | SMTP 端口（SSL 通常为 `465`，STARTTLS 通常为 `587`） | `465` |
| `SMTP_USER` | 必填 | 发件邮箱完整地址 | `yourname@qq.com` |
| `SMTP_PASS` | 必填 | **邮箱授权码 / 应用专用密码**（不是邮箱登录密码） | `abcdefghijklmnop` |
| `MAIL_TO` | 必填 | 收件邮箱，支持多个收件人（用英文逗号 `,` 分隔） | `receiver@qq.com` |
| `BUNGIE_API_KEY` | 选填 | Bungie 开发者 API Key，**仅用于查询官方简体中文名**；不填也能运行，邮件将只显示英文名 | `32位十六进制字符串` |

### 常见邮箱 SMTP 参考

| 邮箱服务商 | `SMTP_HOST` | `SMTP_PORT` | `SMTP_PASS` 获取方式 |
| --- | --- | --- | --- |
| QQ 邮箱 | `smtp.qq.com` | `465` | 网页版 QQ 邮箱 → 设置 → 账号 → 开启 `POP3/SMTP服务` → 生成授权码 |
| 网易 163 邮箱 | `smtp.163.com` | `465` | 网页版 163 邮箱 → 设置 → POP3/SMTP/IMAP → 开启 `IMAP/SMTP服务` → 新增授权密码 |
| Gmail | `smtp.gmail.com` | `465` | 开启 Google 两步验证 → 账号安全 → 创建应用专用密码（App Password） |
| Outlook / Hotmail | `smtp.office365.com` | `587` | 使用支持 SMTP AUTH 的应用密码（端口 `587` 自动走 STARTTLS） |

### 如何申请 `BUNGIE_API_KEY`（可选）

1. 登录 [Bungie.net Application Portal](https://www.bungie.net/en/Application) 点击 **Create New App**。
2. 填写应用名称与简介，OAuth 类型选 **Not Applicable**（因为本项目只调用公开的 Manifest 接口查中文名，不需要用户 OAuth 登录），同意条款后创建。
3. 复制生成的 **API Key**，填入 GitHub Secret `BUNGIE_API_KEY` 即可。

---

## 第三步：（可选）自定义单独监控的机灵商品

脚本默认监控 `IX Shell`（hash `3988979188`），当它出现在当日货架时会额外发一封醒目的上架提醒邮件。如果你想换成自己蹲守的机灵，或者关闭这项提醒，无需改代码：

打开你的仓库 → **Settings → Secrets and variables → Actions** → 切换到 **Variables** 标签 → 点击 **New repository variable**：

| Variable 名称 | 说明 | 示例 |
| --- | --- | --- |
| `WATCH_ITEM_HASH` | 要单独提醒的机灵 `itemHash`（可在 [light.gg](https://www.light.gg/) 物品 URL 末尾找到数字 ID）；填 `none` 可关闭单独提醒 | `3988979188` 或 `none` |
| `WATCH_ITEM_NAME` | 提醒邮件标题里显示的默认名称（若命中中文名会优先显示中文） | `IX Shell` |

---

## 第四步：在 GitHub 页面手动测试发信

配置完 Secrets 后，建议先用测试模式跑一次：

1. 进入仓库 **Actions** → 左侧选择 **eververse-daily**。
2. 点击右侧 **Run workflow** 下拉按钮。
3. 将 `mode` 选为 **`test`**（只发一封标题带 `（测试）` 的邮件，不写入 `data/state.json`，也不触发单独上架提醒），点击 **Run workflow**。
4. 等待约 15~30 秒，确认运行变绿并检查邮箱是否收到测试邮件。
5. 测试无误后，可以再用 `mode: normal` 跑一次，确认 `eververse-bot` 能够成功把 `data/state.json` 写回仓库。

---

## 第五步：配置 Cloudflare Workers 免费定时触发

GitHub Actions 自带的 `schedule` 免费定时任务延迟波动极大（经常晚点 2~4 小时甚至整班丢失），因此本仓库默认去掉了内置定时，推荐使用 **Cloudflare Workers Cron Triggers**（免费额度每天 10 万次请求，本任务每天只用 2 次）来准点远程调用 GitHub Actions。

### 5.1 在 GitHub 创建细粒度访问令牌（Fine-grained PAT）

1. 点击 GitHub 页面右上角头像 → **Settings** → 左侧最底部 **Developer settings** → **Personal access tokens** → **Fine-grained tokens** → **Generate new token**。
2. 按以下最小权限原则填写：
   - **Token name**：随便起个好记的名字，如 `eververse-daily-cron`
   - **Expiration**：建议设为 1 年或自定义日期（到期前记得续期）
   - **Repository access**：选择 **Only select repositories**，只勾选你 Fork 的 `eververse-daily` 仓库
   - **Permissions → Repository permissions**：
     - **Actions**：选择 **Read and write**
     - **Metadata**：会自动勾选为 **Read-only**
     - 其他所有权限全部保持 **No access**
3. 点击 **Generate token**，**立即复制并妥善保存**该令牌（刷新页面后不可再查看）。

### 5.2 在 Cloudflare 创建并部署 Worker

1. 登录 [Cloudflare Dashboard](https://dash.cloudflare.com/)，左侧菜单进入 **计算（Workers 和 Pages）→ Workers 和 Pages → 创建应用程序 → 创建 Worker**。
2. 取名（例如 `eververse-daily-cron`）并点击部署，进入 Worker 详情页点击 **编辑代码**。
3. 将默认代码全部替换为以下模板（**把第 2 行的 `<你的GitHub用户名>` 和 `<你的仓库名>` 替换成你自己的**）：

```javascript
const DISPATCH_URL =
  'https://api.github.com/repos/<你的GitHub用户名>/<你的仓库名>/actions/workflows/eververse.yml/dispatches';

async function trigger(env) {
  const res = await fetch(DISPATCH_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.GH_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'eververse-daily-cron',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      ref: 'main',
      inputs: { mode: 'normal' },
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`GitHub dispatch failed: HTTP ${res.status} ${text}`);
  }
  console.log('GitHub workflow dispatched, HTTP', res.status);
}

export default {
  // Cron Triggers 定时入口
  async scheduled(controller, env, ctx) {
    await trigger(env);
  },

  // 浏览器/公网直接访问 Worker URL 时不触发任务，防止被路人乱刷
  async fetch() {
    return new Response('eververse-daily cron worker ok', { status: 200 });
  },
};
```

4. 点击右上角 **部署** 保存代码。

### 5.3 为 Worker 添加加密密钥 `GH_TOKEN`

1. 回到该 Worker 的详情页 → **设置 → 变量和机密 → 添加**。
2. 变量名填 **`GH_TOKEN`**，值粘贴你在 5.1 步生成的 GitHub Token，**务必勾选「加密 / 密钥（Secret）」**，然后点击 **添加变量并部署**。

### 5.4 添加 Cron 触发器

1. 在该 Worker 详情页 → **设置 → 触发事件（Triggers）→ Cron 触发器 → 添加 Cron 触发器**。
2. 商店每天在 **UTC 17:00（北京时间 01:00）** 换档，留出约 1 小时等待三方数据源刷新，推荐添加两条 **UTC** 表达式：
   - **`15 18 * * *`**（每天 UTC 18:15 = **北京时间 02:15**，主发送）
   - **`0 0 * * *`**（每天 UTC 00:00 = **北京时间 08:00**，兜底补发）
3. **为什么配两条不会重复发信？**
   02:15 那趟正常发信后，脚本会把当天周期写入仓库的 `data/state.json`；08:00 那趟触发时检测到当天已发过，会自动打印 `SKIP` 退出。只有当 02:15 时数据站尚未更新或偶发网络失败，08:00 才会自动补发。
4. 可在 Worker 代码编辑器的右侧测试栏切换到 **设定时间（Scheduled）** 点一下 **触发计划的事件**，控制台看到 `HTTP 204` 且 GitHub Actions 页面出现新运行即配置成功。

> **不想使用 Cloudflare？** 也可以用 [cron-job.org](https://cron-job.org/) 等支持自定义 Header 的外部定时服务向上述 `DISPATCH_URL` 发送 `POST`，或者自行在 `.github/workflows/eververse.yml` 的 `on:` 下加回 `schedule:`。请控制每天触发次数（建议 1~2 次），避免给免费社区数据站造成负担。

---

## 本地运行说明

需要安装 **Node.js >= 20**：

```bash
git clone https://github.com/<你的GitHub用户名>/<你的仓库名>.git
cd eververse-daily
npm install

# 1) 本地抓数预览（不发信，预览 HTML/TXT 生成在 data/previews/）
npm run preview

# 2) 仅核对三个数据源是否一致
npm run verify

# 3) 本地真实发信（PowerShell 示例）
$env:SMTP_HOST="smtp.qq.com"
$env:SMTP_PORT="465"
$env:SMTP_USER="你的发件邮箱"
$env:SMTP_PASS="你的邮箱授权码"
$env:MAIL_TO="你的收件邮箱"
$env:BUNGIE_API_KEY="你的Bungie_API_Key"   # 可选
npm run send
```

---

## 常见问题排查

| 现象 / 报错 | 常见原因 | 解决方法 |
| --- | --- | --- |
| `SMTP 发送失败 (EAUTH / SMTP 535)` | `SMTP_PASS` 填了登录密码，或授权码过期/被重置 | 重新生成邮箱授权码并更新 GitHub Secret `SMTP_PASS` |
| 日志显示 `SKIP: YYYY-MM-DD 已发送过` | 该周期已经成功发过邮件 | 正常现象；如需测试请改用 `mode: test` |
| 日志显示 `SKIP: 数据未随本周期刷新` | 主源 `shoppation.com` 尚未同步今日轮换 | 正常保护机制，等待 08:00 兜底班次自动补发即可 |
| 邮件里只有英文名并提示 `未配置 BUNGIE_API_KEY` | 未配置 `BUNGIE_API_KEY` Secret | 按第二步补充即可，或忽略（不影响英文名与价格） |
| `Persist state / history` 步骤 `git push` 403 报错 | 仓库 Actions 权限被全局策略限制 | 检查 **Settings → Actions → General → Workflow permissions** 是否允许 `Read and write permissions` |
| Cloudflare 触发返回 `HTTP 403` / `HTTP 404` | Token 权限不足、过期，或 `DISPATCH_URL` 用户名/仓库名拼错 | 核对 Worker 第 2 行仓库路径，并确认 Fine-grained Token 勾选了该仓库的 `Actions: Read and write` |
| 开源后想避免提交暴露个人真实邮箱 | 本地 Git 配置了真实邮箱 | 在 GitHub **Settings → Emails** 勾选隐藏邮箱，并将本地 `git config user.email` 设为 GitHub 分配的 `<ID>+<username>@users.noreply.github.com` |
