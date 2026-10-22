# Eververse 每日机灵邮件

每天把《命运 2》Eververse 商店里所有**机灵**商品（机灵外壳 + 机灵投影）按「光尘 / 银币」分类，发到邮箱。

## 数据源

- 主源：[starside.work](https://starside.work/rotation/eververse.json)（中文、光尘+银币、每天 01:03 前后更新）
- 校验：[eververse.report](https://api.eververse.report/api/eververse/current)（只覆盖光尘，hash 对不上会在邮件里加 ⚠️）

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

## 手动触发

Actions → `eververse-daily` → Run workflow。

## 目录

```
eververse-daily.mjs          主脚本
data/state.json              去重状态（当天发过就不再发）
data/run.log                 运行日志
data/history/YYYY-MM-DD.json 每日原始数据快照
.github/workflows/eververse.yml
```
