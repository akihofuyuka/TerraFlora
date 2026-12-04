<div align="center">

<img src="./public/logo.png" alt="TerraFlora Logo" width="88" height="88" />

# TerraFlora

纯本地运行的《泰拉瑞亚》（Terraria）全平台玩家工具箱（网页 PWA / 桌面 Tauri / 安卓 Capacitor），集成角色存档（`.plr`）、地图存档（`.wld`）、小地图视野（`.map`）、像素画选色与存档向导。

[![License: AGPL-3.0](https://img.shields.io/badge/License-AGPL--3.0-lightgrey.svg)](LICENSE)
[![Vue 3](https://img.shields.io/badge/Vue-3.5-blue.svg)](https://vuejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-7.x-blue.svg)](https://www.typescriptlang.org/)
[![Cloudflare Pages](https://img.shields.io/badge/Deploy-Cloudflare_Pages-orange.svg)](https://terraflora-8cm.pages.dev/)

[在线访问](https://terraflora-8cm.pages.dev/) · [GitHub 仓库](https://github.com/akihofuyuka/TerraFlora) · [功能说明](#功能) · [存档路径](#默认存档路径) · [本地构建](#本地构建)

</div>

---

## 简介

TerraFlora 是一个完全离线本地运行的《泰拉瑞亚》玩家工具箱（支持浏览器 PWA、Windows 桌面端与 Android 原生应用）。所有加解密、二进制读写与图像匹配均在本地完成，存档文件与图片不会上传至任何服务器。

在线站点：[https://terraflora-8cm.pages.dev/](https://terraflora-8cm.pages.dev/)

---

## 功能

- **纯本地与隐私安全**：依托 Web Crypto API（SubtleCrypto AES-128-CBC，含尾部异常容错回退）与二进制流读写在本地完成解析与导出，支持离线使用（PWA）与跨端原生运行。
- **角色存档编辑（`.plr`）**：
  - **双服与版本支持**：支持国际服（`relogic`，1.0 至 1.4.6.2 多版本向下兼容与跨版本清洗）与心动国服（`xindong`，支持国服文本数据覆层，新建与转区自动对齐当前国服线上版本 `1.4.5.8 / v326`，并支持国际服高版本自动降级转入）。
  - **说明**：暂不支持心动国服专属物品的图标与纸娃娃外观预览，因为太麻烦了喵~
  - 基于 HTML5 Canvas 实时渲染角色全身像素外观（发型、发色、肤色、常服款式、护甲、饰品、染料着色与头像导出）。
  - 支持 3 套装备配置、常用背包/钱币/弹药/四大扩展仓库编辑、前缀修改、拼音检索、属性调节与旅途模式全图鉴研究。
  - 支持从零创建全新空白角色。
- **地图存档编辑（`.wld`）**：
  - 支持国际服（1.4.4.9 ~ 1.4.6.2 互转）与心动国服（支持跨服转换及超版本物块/宝箱/NPC 自动清洗）、UUID / 时间戳 / 种子（含 37 个秘密世界种子与完整可分享种子）与天顶种子联动配置。
  - 支持全图小地图可视化预览与选点辅助、时间、天气与入侵、地下邪恶、出生点与队伍出生点、环境背景与月亮外观等属性编辑。
  - 支持 Boss 击败进度、事件进度、敌怪击杀数与旗帜记录、全图怪物图鉴（Bestiary）、受困 NPC / 渔夫任务鱼、城镇 NPC 解锁与微光状态、旅途模式世界权限，以及全图箱子物品与标牌类（告示牌 / 墓碑 / 广播盒）文字检索编辑。
- **小地图视野（`.map`）预览、转换与全图导出**：
  - 支持读取预览、管理与批量导入国际服（PC RLE）及心动国服（`0x8000 | baseVersion` + `64×64` 稀疏 zlib 分块）`.map` 文件；
  - 支持基于 `.wld` 一键生成“全图探索视野”`.map` 并批量写入多个角色的对应存档目录；
  - 支持 `.map` 区服互转（`relogic ↔ xindong`）、国际服多版本转换，以及一键同步匹配角色版本。
- **安卓原生目录接入（Shizuku）**：
  - Android 端支持通过 **Shizuku** 直连访问国服与国际服 `Android/data` 游戏存档目录，并内置 Shizuku 文件与目录浏览器（添加自定义目录、打开存档、批量导入 `.map` 均无需跳出应用）；
  - 支持从外部应用分享/打开 `.plr` 与 `.wld` 并自动完成跨服签名与国服版本对齐导入（覆盖前自动备份）。
- **像素画选色**：将图片按目标尺寸量化匹配为泰拉瑞亚方块/墙壁颜色方案，支持自定义方块过滤预设。
- **存档路径向导**：内置分平台存档路径引导与工具教程，支持构建单文件离线指南（`dist-single/terraria-guide.html`）。

---

## 默认存档路径

| 平台 | 角色路径（`.plr`） / 地图路径（`.wld`） |
| :--- | :--- |
| **Windows** | `文档\My Games\Terraria\Players` / `Worlds`（`Win + R` 输入 `shell:Personal` 直达真实文档目录） |
| **Android（国际版）** | `Android/data/com.and.games505.TerrariaPaid/Players` / `Worlds` |
| **Android（心动国服）** | `Android/data/com.xd.terraria/[数字ID]/Players` / `Worlds` |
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

# 打包 Web 生产版本
npm run build

# 打包单文件离线存档指南
npm run build:guide

# 同步静态资源到 Android (Capacitor) 工程
npm run mobile:sync

# 桌面端 (Tauri) 开发 / 打包
npm run desktop:dev
npm run desktop:build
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
