# Eververse Daily · 《命运 2》每日机灵邮件

[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](./LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D20-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![GitHub Actions](https://img.shields.io/badge/GitHub_Actions-Auto_Notify-2088FF?logo=github-actions&logoColor=white)](./.github/workflows/eververse.yml)
[![Non-Commercial Fan Project](https://img.shields.io/badge/Destiny_2-Non--Commercial_Fan_Project-blue)](#版权与免责说明)

一个给《命运 2》玩家用的小工具：每天自动看看永恒之诗商店今天上了哪些**机灵外壳**和**机灵投影**，把光尘、银币价格连同中文名和图标整理好发到你邮箱里，省得天天为了逛商店专门上号。

如果你也在蹲某一款特定机灵（默认是 `IX Shell`），上架那天还会额外发一封提醒邮件，不怕错过。

## 怎么用？

不用买服务器，靠 GitHub + Cloudflare 的免费额度就能每天自动跑。

一步步的配置方法（在 GitHub 网页填什么、怎么配定时）都写在 **[配置指南 SETUP.md](./SETUP.md)** 里了，照着点就行。

## 数据来源

商店数据来自下面三个社区网站，中文名通过 Bungie 官方接口查询：

- [shoppation.com](https://shoppation.com/)
- [eververse.report](https://eververse.report/)
- [kyberscorner.com](https://kyberscorner.com/)

这几个站都是玩家免费维护的，自己用的时候别把运行频率调太高，每天跑一两次就够了。

## 版权与免责说明

- 本项目是个人做的**免费开源小工具**，和 Bungie 官方没有任何关系。
- 《命运 2》（Destiny 2）、Eververse 以及相关物品名称和图标的版权都归 **Bungie, Inc.** 所有，仓库里没有打包游戏素材。
- 请遵守 Bungie 的相关规定，**不要拿这个项目去做任何商业或收费用途**，也不要把自己的 Bungie API Key 分享给别人。

## 开源协议

基于 [MIT License](./LICENSE) 开源，随便 Fork、随便改。
