# 项目维护手册

开发与资源维护备忘。

---

## 1. 目录结构

```
src/
├── core/
│   ├── versionConfig.ts   # 游戏版本号、区服与物品/图格/墙体上限单一数据源
│   ├── binary.ts          # 二进制读取/写入（小端序、7 位变长整数、字符串流）
│   ├── crypto.ts          # 存档 AES-128-CBC 加密/解密（含尾部异常纯 TS 容错回退）
│   ├── errors.ts          # 统一错误分类与诊断结构
│   ├── plr.ts             # 角色存档（.plr）解析、清洗与序列化 + 区服/国服版本常量
│   ├── wld.ts             # 地图存档（.wld）聚合出口（子模块位于 core/wld/{types,helpers,header,io}.ts）
│   ├── wldConvert.ts      # 地图跨版本（1.4.4.9 ~ 1.4.6.2）与跨服清洗转换
│   ├── wldSections.ts     # 地图宝箱/标牌/NPC/图鉴各段读写
│   ├── wldMapRenderer.ts  # 世界全图色彩渲染器与 Worker 调度
│   ├── wldTileTools.ts    # 地图物块扫描与工具（墓碑清理等）
│   ├── worldMapFile.ts    # 小地图视野文件（.map）编解码（PC RLE + 心动分块 zlib）
│   ├── gameConfig.ts      # config.json 读写、常用设置映射与未知字段无损透传
│   ├── achievements.ts    # achievements.dat / achievements-steam.dat 编解码与加密
│   ├── favoritesJson.ts   # favorites.json 角色/世界星标读写
│   ├── serversDat.ts      # PC/移动端服务器列表（dedServers.dat / servers.dat）编解码
│   ├── inputProfiles.ts   # input profiles.json 键位方案读写
│   └── pixel*.ts          # 像素画网格、选色与量化引擎
├── platform/
│   ├── saveStorage.ts     # 多端统一存档读写与备份入口
│   ├── androidAdapter.ts  # Android 原生适配（Shizuku / SAF / 导入接入）
│   ├── androidBrowser.ts  # 内置 Shizuku 文件与目录选择器状态桥接
│   ├── tauriAdapter.ts    # 桌面端（Tauri）文件系统适配
│   ├── webAdapter.ts      # 浏览器端适配
│   ├── gameRoot.ts        # 游戏根目录（本地/Steam 云/移动端）发现与读写封装
│   ├── resourcePacks.ts   # 本地与 Steam 创意工坊资源包扫描与 pack.json 解析
│   ├── playerLibrary.ts   # 角色存档列表与摘要扫描
│   └── worldLibrary.ts    # 地图存档列表与摘要扫描
├── data/                  # 词缀、种子、成就元数据、config 字段标签与 1.4.6 图格边界数据
├── store.ts               # 全局状态聚合出口（子模块位于 store/{state,dataLoader,playerActions,worldActions,gameActions}.ts）
├── utils/                 # Canvas 角色绘制（avatar/{types,dye,layers,render}.ts）、主题管理（theme.ts）、染料着色、格式化与雪碧图坐标
└── components/
    ├── player/            # 角色选择页、卡片、小地图管理弹窗等
    ├── world/             # 地图选择页、基础/环境/Boss/箱子/秘密种子/全图 .map 导出面板等
    ├── game/              # 游戏配置页（设置/秘密种子/原始字段/成就/星标/服务器/键位/资源包）
    ├── pixelart/          # 像素画选色工具视图
    ├── guide/             # 存档路径向导与独立离线 HTML 指南
    ├── AndroidFolderPickerModal.vue # 内置 Shizuku 目录/单文件/多选 .map 浏览器
    ├── IncomingSaveModal.vue        # 外部打开/分享存档的快速导入弹窗
    └── ...                # 角色各编辑子视图与通用 UI 组件

android/                   # Capacitor Android 工程
└── app/src/main/java/com/akihofuyuka/terraflora/
    ├── MainActivity.java        # Intent 导入入口与 WebView 配置
    ├── SaveStoragePlugin.java   # 原生文件读写、SAF 与 Shizuku 目录列举插件
    └── ShizukuFileService.java  # Shizuku 服务端文件访问实现
```

---

## 2. 存档加解密 (`src/core/crypto.ts`)

- **密钥与初始向量（IV）**：均为 ASCII 字符串 `"h3y_gUyZ"` 的 UTF-16LE 16 字节数组：
  `[0x68, 0x00, 0x33, 0x00, 0x79, 0x00, 0x5f, 0x00, 0x67, 0x00, 0x55, 0x00, 0x79, 0x00, 0x5a, 0x00]`。
- **算法与兼容策略**：使用 AES-128-CBC；优先调用 Web Crypto API，遇到非标准填充或心动版尾部零填充对齐数据时，自动回退至纯 TypeScript 解密器并裁剪尾部填充。
- **解密后头部**：前 4 字节为 `int32` 协议版本号（如 `329` / `326`），其后在 `v135+` 为 7 字节平台签名（国际版 `relogic`，国服 `xindong`）与 `fileType` 等字段。

---

## 3. 角色图层绘制顺序 (`src/utils/avatar/`)

从底到顶绘制顺序：
1. Layer 08~10: 背包 / 尾巴 / 站立翅膀与斗篷 / 背部饰品 / 双层头饰背片 / 气球
2. Layer 12: 躯干下层、后臂与后肩
3. Layer 13 ↔ Layer 14: 护腿 / 裤装与鞋履饰品（穿戴连体裙袍且非和服时鞋履位于护腿下方）
4. Layer 17: 躯干护甲 / 衣服
5. Layer 18: 副手拿持饰品
6. Layer 19: 腰部饰品
7. Layer 20: 颈部饰品
8. Layer 21: 头部（皮肤、瞳孔、发型/压帽发型、头盔）
9. Layer 22: 面部饰品与天使光环
10. Layer 25: 盾牌
11. Layer 28: 前肩甲与前臂
12. Layer 29: 主手佩戴饰品
13. Layer 32: 胸挂 / 披风前片饰品

> 染料着色管线位于 `src/utils/dyeShader.ts`（WebGL2 着色器实现）。

---

## 4. 静态图集规范

| 文件 | 尺寸 | 单格 | 说明 |
|---|---|---|---|
| `public/atlas/items-[0..4].png` | 1280x变长 | 40x40 | 物品图集，32 列，单张上限 1536 个物品 |
| `public/atlas/player_base.png` | 1280x168 | 40x56 | 基础体型与皮肤（12 种体型切片） |
| `public/atlas/player_hairs.png` | 640x变长 | 40x56 | 发型灰度图（16 列） |
| `public/atlas/player_hairs_alt.png` | 640x变长 | 40x56 | 压帽发型灰度图 |
| `public/atlas/hairs.png` | 640x变长 | 40x40 | 发型选择器预览图标 |
| `public/atlas/armor.png` | 1280x变长 | 40x56 | 头部、腿部、躯干与手臂装备切片 |
| `public/atlas/accessories.png` | 640x变长 | 40x56 | 可见饰品站立帧 |
| `public/atlas/buffs.png` | 640x640 | 32x32 | Buff 状态图标（20 列） |
| `public/atlas/achievements.png` | 原图直出 | 64x64 | 官方成就图标雪碧图（完成/未完成双列） |
| `public/atlas/achievement_categories.png` | 原图直出 | 32x32 | 官方成就分类徽章雪碧图 |

---

## 5. 游戏大版本跟进检查清单

1. 更新 [`src/core/versionConfig.ts`](src/core/versionConfig.ts) 中的区服版本号与 `RELOGIC_MAX_ITEM_ID` / `XINDONG_MAX_ITEM_ID` / `LATEST_MAX_BUFF_ID` / `LATEST_HAIR_COUNT` / `LATEST_TILE_LIMITS`。
2. 历史版本表只增不删：在 [`src/core/plr.ts`](src/core/plr.ts) 与 [`src/core/wldConvert.ts`](src/core/wldConvert.ts) 头部追加新版本条目，保留原有历史版本。
3. 若物品图集超过 5 张（`items-0..4.png`），同步更新 `vite.config.ts` 的 PWA `includeAssets`，并运行 `npm run version -- patch` 同步缓存版本号。
4. 同步检查成就与配置项更新：更新 `public/data/achievements-meta.json`、`public/data/achievements/*.json` 及 `public/atlas/achievement*.png`；核对 [`src/data/worldSeeds.ts`](src/data/worldSeeds.ts) 新增秘密种子、[`src/core/gameConfig.ts`](src/core/gameConfig.ts) / [`src/data/configFieldLabels.ts`](src/data/configFieldLabels.ts) 新增配置项与 [`src/core/inputProfiles.ts`](src/core/inputProfiles.ts) 新增键位动作。
5. 若存档格式有新增字段，补充解析分支与单测后运行 `npm test && npm run i18n:check && npm run build`。

---

## 6. 开发注意细节

1. **体型与切片原点**：
   - 角色部件基准尺寸为 40x56 像素。
   - 躯干衣服贴图为 9 列 x 4 行（360x224）。男性躯干在 `(0,0)`，女性躯干下移至 `(0,2)`；前肩 `(0,1)` / 女 `(0,3)`，后肩 `(1,1)` / 女 `(1,3)`，前臂 `(2,0)`，后臂 `(2,2)`。
2. **头盔裁切**：
   - 普通头盔高度 52（裁切底部 4px），巫师帽等高顶款式高度 48（裁切底部 8px），避免下颌带入下一帧像素。
3. **机关箱贴图映射**：
   - 官方未为 62 个机关箱制作独立材质，图集复用对应普通宝箱贴图。
4. **弹窗层级**：
   - 全屏弹窗必须使用 `<Teleport to="body">` 挂载，并使用 `z-[60]` 以上层级，避免被 `sticky` 侧边栏及背包高亮格子穿透。
5. **官方负面 Debuff 判定**：
   - 减益集合对应游戏官方注册的 76 个 Debuff ID，`BuffView.vue` 的减益筛选与一键清除严格遵循该列表。
6. **语义颜色 Token 与主题系统**：
   - UI 组件与样式统一使用 `src/style.css` 的 `--tf-*` RGB 通道变量及 `tailwind.config.js` 映射的语义类（`background` / `card` / `surface` / `muted` / `border` / `foreground` / `foreground-soft` / `muted-foreground` / `ink-subtle` / `primary` / `primary-hover` / `secondary` / `highlight` / `info-*` / `danger-*`），卡片/弹窗/输入框底色使用 `bg-card` 而非 `bg-white`；主题运行时与 `readThemeRgb` 辅助函数位于 `src/utils/theme.ts`，支持浅色/深色/跟随系统及经典/樱花/海风/森境/神圣 5 套配色。

---

## 7. 区服与国服数据契约 (`src/core/versionConfig.ts` / `src/core/plr.ts`)

- **国际服（`relogic`）**：存在多版本并存需求（`1.4.4.9 / v279` ~ `1.4.6.2 / v329`，如 TML 常驻旧版），保留完整历史版本选择与降级清洗能力。
- **国服（`xindong`）**：存在强制更新且版本通常滞后于国际服，当前主线常量集中在 [`src/core/versionConfig.ts`](src/core/versionConfig.ts) 的 `XINDONG_CURRENT_VERSION`（`326` / `1.4.5.8`）与 `XINDONG_MAX_ITEM_ID`（`6314`）。
  - 通过 `resolveEditionTargetVersion` 对新建国服角色、编辑器切国服、`.map` 转国服与外部文件导入国服自动对齐该版本（并将国际服高版本自动降级清洗）；
  - 底层仍保留极简的旧版国服读取映射（如 `.plr` 中 `version === 280 && magic === 'xindong'` 与 `.map` 中 `280 <-> 1.4.4.9`），确保老本地备份可读入；
  - 未来国服大版本跟进时，更新 [`src/core/versionConfig.ts`](src/core/versionConfig.ts) 中的对应常量并核对 `getMaxItemIdForVersion` / `getWldVersionLimits` / `getMapVersionLimits` 的版本分支即可。
- **国服专属物品覆层契约（`public/data/xd-items.json`）**：
  - 由 [`src/store.ts`](src/store.ts) 的 `applyXdOverlay()` 动态加载，仅收录 `id > RELOGIC_MAX_ITEM_ID` 的国服专属物品；
  - 字段结构与 `items.min.json` 一致：`{ id, name, en, py, pys, cat, stack, rarity }`；
  - 图集渲染层（[`src/utils/sprite.ts`](src/utils/sprite.ts)）对 `itemId > RELOGIC_MAX_ITEM_ID` 自动展示统一的 `XD` 占位图标，避免误伤国际服后续版本新增物品。

---

## 8. 小地图视野文件 `.map` 协议要点 (`src/core/worldMapFile.ts`)

- **国际服（`relogic`）**：使用原版基于 `version` 的全局 RLE 压缩正文。
- **心动国服（`xindong`）**：
  - 版本号带高位标志位：`0x8000 | baseVersion`（例如 `1.4.5.8` 的 `326 | 0x8000 = 33094`）；
  - 图格上限：`v >= 325` 时国服 `tileCount = 755`（国际服为 `754`），`wallCount = 367`；
  - 图格/墙体掩码头固定包含 17 项零选项紧凑表（6 种 tile `[127, 135, 210, 428, 504, 541]` 与 11 种 wall `[0, 21, 88..93, 168, 241, 318]`）；
  - 正文采用 `64×64` 稀疏分块 zlib 压缩，块内字段顺序为 `tileMask -> wallMask -> tileExtraCounts -> wallExtraCounts`，且 `MapTile.Type` 为 **1-based**（`0` 表示空格/背景）。
