<div align="center">

<img src="./public/logo.png" alt="TerraFlora Logo" width="88" height="88" />

# TerraFlora

**轻快、纯本地运行的《泰拉瑞亚》玩家工具箱**  
改角色、查全图、离线查指令与 ID、像素画直写 `.wld` 存档、多端备份恢复，支持 **网页 / Windows / macOS / Linux / Android**。

[English](./README.md) | **简体中文**

[![在线使用](https://img.shields.io/badge/在线打开-terraflora.top-739CBF?style=flat-square)](https://terraflora.top/)
[![最新版本](https://img.shields.io/github/v/release/akihofuyuka/TerraFlora?style=flat-square&color=E598A3)](https://github.com/akihofuyuka/TerraFlora/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/akihofuyuka/TerraFlora/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/akihofuyuka/TerraFlora/actions/workflows/ci.yml)
[![支持平台](https://img.shields.io/badge/平台-Web%20%7C%20Win%20%7C%20macOS%20%7C%20Linux%20%7C%20Android-739CBF?style=flat-square)](#平台支持)
[![License: AGPL-3.0](https://img.shields.io/badge/License-AGPL--3.0-lightgrey?style=flat-square)](LICENSE)

[在线访问](https://terraflora.top/) · [下载客户端](https://github.com/akihofuyuka/TerraFlora/releases) · [平台支持](#平台支持) · [功能一览](#功能一览) · [默认存档路径](#默认存档路径)

</div>

---

## 核心亮点

- **纯本地离线** — 所有存档读写、版本转换、全局速查与像素画计算均在设备本地完成，默认不上传任何服务器（仅在你主动配置并使用 WebDAV 云备份时连接你自己的网盘）；网页版支持 PWA 离线使用。
- **全平台直连** — 浏览器打开即用，提供 Windows / macOS / Linux 轻量桌面端及 Android 原生版；安卓端支持 **Shizuku**，免 Root 直连读写 `Android/data` 存档。
- **11 语种 & 5 套主题** — 内置简体中文、English、Deutsch、Español、Français、Italiano、Polski、Português (Brasil)、Русский、日本語、한국어 界面与官方游戏译名，支持浅色 / 深色 / 跟随系统及 5 套配色方案。

---

## 平台支持

| 能力 | 网页端 (PWA) | 桌面端 (Win / macOS / Linux) | Android (APK) |
| :--- | :---: | :---: | :---: |
| 角色 / 世界 / 像素画 / 速查 / 游戏配置全功能 | ✓ | ✓ | ✓ |
| 离线可用 | PWA | 原生 | 原生 |
| 存档直接写回与 `.bak` 自动备份 | 导入 / 导出 | ✓ | ✓（Shizuku / SAF） |
| 自动识别存档、Steam 云存档、MOD 与材质包 | 路径向导 | ✓ | ✓（存档 / 补丁，Shizuku） |
| 本地 ZIP & WebDAV 云备份恢复 | ✓ | ✓ | ✓ |

> [!TIP]
> - 任意页面按 **`Ctrl / Cmd + K`** 可唤起离线**全局速查**（TShock 指令/权限 + 泰拉瑞亚 ID）。
> - **macOS 提示**：安装包未经苹果付费公证，首次打开若提示「无法验证开发者 / 已损坏」，在终端执行一次 `xattr -cr /Applications/TerraFlora.app` 即可正常使用。
> - **Android 提示**：开启 **Shizuku** 后可内置直连浏览并写回 `Android/data`，也支持通过系统「打开方式」交由第三方文件管理器定位。

---

## 功能一览

### 角色存档编辑（`.plr`）与部分数据导入/导出
- **纸娃娃实时染色换装** — 发型、肤色、护甲、时装、饰品与染料实时渲染预览，支持导出透明底角色头像。
- **背包、配装与储物全覆盖** — 完整编辑主背包、钱币、弹药、3 套装备配置，以及猪猪存钱罐、保险箱、护卫熔炉和虚空袋。
- **部分数据导入 / 导出与合并** — 可从本地其他 `.plr` 存档或 `.json` 预设中按模块勾选（外观、生命魔力、永久增益、3 套配装、背包仓库、Buff、研究、出生点、统计等），支持**覆盖**、**合并（保留当前）**、**合并（优先来源）**三种策略并实时预览改动。
- **常用快捷功能** — **一键毕业词缀**（按武器真实伤害职业自动匹配传奇/虚幻/神话/无情）、整包**一键满堆叠**、拼音/英文双语秒搜物品、Buff 与属性调整、旅途模式全图鉴解锁，以及从零新建角色。

### 地图探索与世界工具（`.wld`）
- **2D 全图预览与交互雷达** — 秒开整张世界预览图，一键雷达定位 **微光湖**、**世纪之花球茎**、**附魔剑冢**，或搜索全图任意方块、矿石、背景墙与液体。
- **一键净化与智能清墓碑** — 彻底清除树妖提示的最后 1% 腐化/猩红/神圣；精准清理**死亡墓碑**同时保护玩家手写路标（支持正则排除），并全部支持**一键撤销**。
- **完整世界编辑** — 调整时间、天气、入侵、出生点、月相与背景外观、Boss 与事件进度、怪物图鉴、城镇 NPC 与渔夫任务鱼、旅途权限、37 个秘密世界种子图鉴，以及**全图箱子与标牌跨图搜索编辑**。

### 双服互通、升降版与全图点亮（`.map`）
- **国际服 ↔ 心动国服 & 多版本互转** — 支持地图 `1.4.4.9 ~ 1.4.6.2` 互转、角色 `1.0 ~ 1.4.6.2` 向下兼容，以及国际服与心动国服双向转换（自动清理不兼容方块/物品，防止进游戏报错）。
- **一键点亮全图视野** — 直接基于 `.wld` 地图生成全探索 `.map` 小地图视野并批量写入多个角色，也支持管理与转换已有 `.map` 文件。

### 像素画选色 & 直接写入地图
- **精准方块/油漆匹配** — 将任意图片匹配为泰拉瑞亚方块或背景墙（内置晶莹宝石墙全套预设，支持单色手动替换），自动生成完整材料清单。
- **一键盖章进真实 `.wld` 世界** — 在 2D 地图预览上拖拽选点，直接将像素画写入地图存档，自动提示重叠箱子/标牌并支持一键撤销。

### 离线全局速查（`Ctrl / Cmd + K`）
- **TShock 指令与权限速查** — 离线检索指令与权限节点，内置交互式参数生成器。
- **多语种泰拉瑞亚 ID 库** — 统一检索物品、方块、NPC、Buff 与词缀 ID，附带官方贴图与词缀属性效果说明。

### 游戏配置、成就与资源包
- **游戏设置与秘密种子（`config.json`）** — 修改画面、音量、界面与隐藏设置，管理秘密种子解锁，支持全部原始字段无损编辑。
- **成就管理（`achievements.dat` / `achievements-steam.dat`）** — 内置官方图标与 11 语种译名，支持逐项/批量解锁与重置，兼容本地与 Steam 云端成就。
- **星标、服务器、键位与资源包** — 管理角色/世界星标（`favorites.json`）、联机服务器（`dedServers.dat` / `servers.dat`）、键位绑定（`input profiles.json`）以及本地与 Steam 创意工坊资源包顺序（`pack.json`）。

### 存档库、备份恢复与路径向导
- **统一存档库** — 桌面与安卓端以卡片视图汇总本地目录与 **Steam 云存档**，支持搜索、星标、重命名（同步 `.map` 文件夹）、复制、分享及孤儿备份恢复。
- **本地 ZIP & WebDAV 云备份恢复** — 一键打包导出或恢复存档备份，支持自建 **WebDAV** 网盘同步，配合写回自动 `.bak` 快照降低误操作风险。
- **存档路径向导** — 自动探测本机存档、**Steam 云存档目录**、**tModLoader MOD** 与 **材质包**（本地与 Steam 创意工坊双路径）。

> [!NOTE]
> 暂不支持心动国服专属物品的图标与纸娃娃外观预览，因为太麻烦了喵~

---

## 默认存档路径

| 平台 | 角色（`.plr`）与地图（`.wld`）目录 |
| :--- | :--- |
| **Windows（Steam）** | `文档\My Games\Terraria\Players` 与 `Worlds`（或按 `Win + R` 输入 `shell:Personal`） |
| **macOS（Steam）** | `~/Library/Application Support/Terraria/Players` 与 `Worlds`（访达按 `⌘⇧G` 前往） |
| **Linux（Steam）** | `~/.local/share/Terraria/Players` 与 `Worlds` |
| **Android（国际版）** | `Android/data/com.and.games505.TerrariaPaid/Players` 与 `Worlds` |
| **Android（心动国服）** | `Android/data/com.xd.terraria/[数字ID]/Players` 与 `Worlds` |
| **iOS / iPadOS** | `文件 App > 我的 iPhone / iPad > Terraria > Players` 与 `Worlds` |

---

<details>
<summary><strong>开发者指南（技术栈、本地构建与第三方许可）</strong></summary>

### 技术栈

`Vue 3` · `TypeScript` · `Tailwind CSS` · `Tauri v2` · `Capacitor` · `Vitest`

### 本地构建

```bash
npm install
npm run dev           # 启动网页开发服务器
npm test              # 运行单元测试
npm run i18n:check    # 校验多语言词条一致性（加 --strict 可将缺失 key 视为错误）
npm run build         # 打包 Web 生产产物
npm run desktop:build # 构建桌面端 (Tauri: Windows / macOS / Linux)
npm run mobile:sync   # 构建并同步 Android 工程 (Capacitor)
```

### 第三方依赖许可

- **MIT**：`vue`、`vue-i18n`、`radix-vue`、`tailwindcss`、`tailwindcss-animate`、`tailwind-merge`、`clsx`、`autoprefixer`、`postcss`、`vite`、`vitest`、`vite-plugin-pwa`、`@vitejs/plugin-vue`、`pinyin-pro`、`pngjs`
- **ISC**：`lucide-vue-next`
- **Apache-2.0**：`class-variance-authority`、`typescript`
- **GPL-3.0**：TShock 指令与权限速查数据（`public/data/tshock-ref.min.json`，提取自 [Pryaxis/TShock](https://github.com/Pryaxis/TShock)，详见 [LICENSES/GPL-3.0.txt](LICENSES/GPL-3.0.txt)）

</details>

---

## 致谢与参考

本项目的交互与存档读写参考了以下社区项目与文档：
- [Terrasavr](https://yal.cc/r/terrasavr/)（by YellowAfterlife）
- [TEdit](https://github.com/TEdit/Terraria-Map-Editor)
- [TShock](https://github.com/Pryaxis/TShock)（GPL-3.0）
- [Official Terraria Wiki](https://terraria.wiki.gg/)
- 微信小程序：书呆子史莱姆的存档助手

## 开源协议与免责声明

> [!WARNING]
> 非官方玩家自制工具，与 Re-Logic 或心动网络无关。**修改或转换任何 `.plr` / `.wld` 存档前请务必先备份。**

- 本项目原创源代码由 **akihofuyuka** 开发，基于 **[AGPL-3.0](LICENSE)** 开源。
- TShock 指令与权限速查数据（`public/data/tshock-ref.min.json`）提取自 **[TShock](https://github.com/Pryaxis/TShock)**（`Copyright (c) TShock Contributors 2011-2026`），遵循 **[GPL-3.0](LICENSES/GPL-3.0.txt)** 协议（依据 GPL-3.0 / AGPL-3.0 第 13 条兼容组合）。
- 《泰拉瑞亚》贴图、图标、名称与游戏数据版权归 **[Re-Logic](https://re-logic.com/)**（及中国大陆发行方心动网络）所有，**不适用** AGPL-3.0 或 GPL-3.0，仅供个人非商业使用。详见 **[NOTICE](NOTICE)**。
