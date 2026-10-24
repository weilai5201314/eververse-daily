# Eververse 每日机灵邮件

每天把《命运 2》Eververse 商店里所有**机灵**商品（机灵外壳 + 机灵投影）按「光尘 / 银币」分类，发到邮箱。

## 数据源

三个站点取**并集**，按 itemHash 去重，缺一件也不会漏发：

| 源 | 覆盖 | 形式 |
| --- | --- | --- |
| [shoppation.com](https://shoppation.com/api/shop-json/destiny2) | 光尘 + 银币 | JSON |
| [eververse.report](https://api.eververse.report/api/eververse/current) | 仅光尘 | JSON |
| [kyberscorner.com](https://kyberscorner.com/destiny2/eververse/) | 光尘 + 银币 | HTML |

中文名不靠这三个站，而是用 itemHash 查 Bungie 官方清单
（`/Platform/Destiny2/Manifest/DestinyInventoryItemDefinition/<hash>/?lc=zh-chs`），
只需 API Key，不需要用户 OAuth；每天只查机灵那几件，结果缓存在 `data/zh-cache.json`。

`IX Shell`（hash `3988979188`）单独处理：一旦出现在货架上，除日报外再发一封提醒邮件。

## 运行方式

通过 GitHub Actions 工作流（`workflow_dispatch`）触发运行。
当天已经发过就跳过，所以一封邮件不会重复发送；数据超过 36 小时不新鲜也跳过。

本地手动：

```bash
npm install
node eververse-daily.mjs          # 只生成预览，不发信
node eververse-daily.mjs --send   # 需要下面的环境变量
```

## 需要的 Secrets

Settings → Secrets and variables → Actions：

| Secret | 值 |
| --- | --- |
| `SMTP_HOST` | `smtp.qq.com` |
| `SMTP_PORT` | `465` |
| `SMTP_USER` | 发件邮箱 |
| `SMTP_PASS` | QQ 邮箱授权码（不是登录密码） |
| `MAIL_TO` | 收件邮箱，多个用逗号分隔 |
| `BUNGIE_API_KEY` | Bungie 应用页的 API 密钥，只用于查中文名 |

## 手动触发

Actions → `eververse-daily` → Run workflow。

## 目录

```
eververse-daily.mjs          主脚本（抓取 → 并集 → 中文名 → 发信）
verify-sources.mjs           三源交叉校验，单独跑：node verify-sources.mjs
data/state.json              去重状态（当天发过就不再发；IX 提醒单独记）
data/zh-cache.json           itemHash → 中文名 缓存
data/run.log                 运行日志
data/history/YYYY-MM-DD.json 每日数据快照
.github/workflows/eververse.yml
```
