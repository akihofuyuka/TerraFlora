<div align="center">

<img src="./public/logo.png" alt="TerraFlora Logo" width="88" height="88" />

# TerraFlora

纯本地运行的《泰拉瑞亚》（Terraria）网页玩家工具箱，集成角色存档（`.plr`）编辑、地图存档（`.wld`）编辑、像素画选色与存档向导。

[![License: AGPL-3.0](https://img.shields.io/badge/License-AGPL--3.0-lightgrey.svg)](LICENSE)
[![Vue 3](https://img.shields.io/badge/Vue-3.5-blue.svg)](https://vuejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-blue.svg)](https://www.typescriptlang.org/)
[![Cloudflare Pages](https://img.shields.io/badge/Deploy-Cloudflare_Pages-orange.svg)](https://terraflora-8cm.pages.dev/)

[在线访问](https://terraflora-8cm.pages.dev/) · [GitHub 仓库](https://github.com/akihofuyuka/TerraFlora) · [功能说明](#功能) · [存档路径](#默认存档路径) · [本地构建](#本地构建)

</div>

---

## 简介

TerraFlora 是一个直接在浏览器内运行的《泰拉瑞亚》玩家工具箱。所有加解密、二进制读写与图像匹配均在浏览器本地内存中完成，存档文件与图片不会上传至任何服务器。

在线站点：[https://terraflora-8cm.pages.dev/](https://terraflora-8cm.pages.dev/)

---

## 功能

- **纯本地与隐私安全**：依托浏览器原生 Web Crypto API（SubtleCrypto AES-128-CBC）与二进制流读写在前端内存完成解析与导出，支持离线使用（PWA）。
- **角色存档编辑（`.plr`）**：
  - 支持官方国际版（Re-Logic 签名）与心动国服（Xindong 签名）互转，以及 1.0 至 1.4.6 存档解析与跨版本导出。
  - **说明**：暂不支持心动国服专属物品的图标与纸娃娃外观预览，因为太麻烦了喵~
  - 基于 HTML5 Canvas 实时渲染角色全身像素外观（发型、发色、肤色、常服款式、护甲、饰品、染料着色与头像导出）。
  - 支持 3 套装备配置、常用背包/钱币/弹药/四大扩展仓库编辑、前缀修改、拼音检索、属性调节与旅途模式全图鉴研究。
  - 支持从零创建全新空白角色。
- **地图存档编辑（`.wld`）**：
  - 支持国际服与心动国服互转、UUID / 时间戳 / 种子（含 37 个秘密世界种子与完整可分享种子）与天顶种子联动配置。
  - 支持时间、天气与入侵、地下邪恶、出生点与队伍出生点、环境背景与月亮外观等属性编辑。
  - 支持 Boss 击败进度、事件进度、敌怪击杀数与旗帜记录、全图怪物图鉴（Bestiary）、受困 NPC / 渔夫任务鱼、城镇 NPC 解锁与微光状态、旅途模式世界权限，以及全图箱子物品与标牌类（告示牌 / 墓碑 / 广播盒）文字检索编辑。
  - 对 Section 1 物块与图格区保持零拷贝原样保留，安全不破坏地形。
- **像素画选色**：将图片按目标尺寸量化匹配为泰拉瑞亚方块/墙壁颜色方案，支持自定义方块过滤预设。
- **存档路径向导**：内置分平台存档路径引导与工具教程，支持构建单文件离线指南（`dist-single/terraria-guide.html`）。

---

## 默认存档路径

| 平台 | 角色路径（`.plr`） / 地图路径（`.wld`） |
| :--- | :--- |
| **Windows** | `%USERPROFILE%\Documents\My Games\Terraria\Players` / `Worlds` |
| **Android** | `Android/data/com.and.games505.TerrariaPaid/Players` / `Worlds` |
| **iOS / iPadOS** | `文件 App > 我的 iPhone / iPad > Terraria > Players` / `Worlds` |

---

## 本地构建

```bash
# 安装依赖
npm install

# 启动开发服务器
npm run dev

# 运行单元测试
npm test

# 打包生产版本
npm run build

# 打包单文件离线存档指南
npm run build:guide
```

---

## 致谢与参考

本项目的交互逻辑、数据结构与存档编解码参考了以下项目与社区文档：

- [Terrasavr](https://yal.cc/r/terrasavr/) — 网页端泰拉瑞亚角色编辑器（by YellowAfterlife）
- [TEdit](https://github.com/TEdit/Terraria-Map-Editor) — 开源泰拉瑞亚地图编辑器
- [Official Terraria Wiki](https://terraria.wiki.gg/) — 泰拉瑞亚官方 Wiki 社区文档
- 微信小程序：书呆子史莱姆的存档助手

---

## 第三方依赖

- **MIT**：`vue`、`radix-vue`、`tailwindcss`、`tailwindcss-animate`、`tailwind-merge`、`clsx`、`autoprefixer`、`postcss`、`vite`、`vitest`、`vite-plugin-pwa`、`@vitejs/plugin-vue`、`pinyin-pro`、`pngjs`
- **ISC**：`lucide-vue-next`
- **Apache-2.0**：`class-variance-authority`、`typescript`

---

## 开源协议

本项目原创源代码由 **akihofuyuka** 开发，基于 **[GNU Affero General Public License v3.0 (AGPL-3.0)](LICENSE)** 开源。

从游戏本体提取的《泰拉瑞亚》贴图、图标与游戏数据版权归原作者所有，**不适用**本项目的 AGPL-3.0 开源协议。

---

## 免责声明

- 本项目为非官方玩家自制工具，与 Re-Logic 或心动网络（XD）无任何从属、合作或授权关系。
- 仓库与页面中使用的《泰拉瑞亚》（Terraria）相关图标、贴图、名称及游戏数据版权均归原作者 [Re-Logic](https://re-logic.com/)（及中国大陆正版发行方心动网络）所有，仅供本地游戏存档查看与个人编辑辅助使用，请勿将相关素材用于任何商业用途。
- 本工具免费提供，**修改或转换任何 `.plr` / `.wld` 存档前请务必自行备份原文件**；作者不对因使用本工具导致的存档损坏、进度异常或数据丢失承担责任。
