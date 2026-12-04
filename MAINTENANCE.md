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
│   ├── wld.ts             # 地图存档（.wld）解析与写回
│   ├── wldConvert.ts      # 地图跨版本（1.4.4.9 ~ 1.4.6.2）与跨服清洗转换
│   ├── wldSections.ts     # 地图宝箱/标牌/NPC/图鉴各段读写
│   ├── wldMapRenderer.ts  # 世界全图色彩渲染器与 Worker 调度
│   ├── wldTileTools.ts    # 地图物块扫描与工具（墓碑清理等）
│   ├── worldMapFile.ts    # 小地图视野文件（.map）编解码（PC RLE + 心动分块 zlib）
│   └── pixel*.ts          # 像素画网格、选色与量化引擎
├── platform/
│   ├── saveStorage.ts     # 多端统一存档读写与备份入口
│   ├── androidAdapter.ts  # Android 原生适配（Shizuku / SAF / 导入接入）
│   ├── androidBrowser.ts  # 内置 Shizuku 文件与目录选择器状态桥接
│   ├── tauriAdapter.ts    # 桌面端（Tauri）文件系统适配
│   ├── webAdapter.ts      # 浏览器端适配
│   ├── playerLibrary.ts   # 角色存档列表与摘要扫描
│   └── worldLibrary.ts    # 地图存档列表与摘要扫描
├── data/                  # 词缀、种子、世界样式与 1.4.6 图格边界数据
├── store.ts               # 全局状态管理（角色/地图编辑态、国服文本覆层、导出）
├── utils/                 # Canvas 角色绘制、染料着色与雪碧图坐标
└── components/
    ├── player/            # 角色选择页、卡片、小地图管理弹窗等
    ├── world/             # 地图选择页、基础/环境/Boss/箱子/全图 .map 导出面板等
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

## 3. 角色图层绘制顺序 (`src/utils/avatar.ts`)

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

---

## 4. 染料着色公式

计算像素加权亮度，乘以染料 RGB：
```ts
lum = Math.min(1, ((r + g + b) / 3 / 255) * 1.6666666);
outR = lum * dyeR;
outG = lum * dyeG;
outB = lum * dyeB;
```

---

## 5. 静态图集规范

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

---

## 6. 游戏版本升级提取流程

从游戏本体（包含 `Terraria.exe` 与 `Content/Images/`）更新资源：

```bash
# 1. 导出贴图与本地化数据
cd tools/gamedump
dotnet run -- textures "<游戏路径>" ../../dump
dotnet run -- names    "<游戏路径>" ../../dump

# 2. 构建图集与数据文件
cd ../..
node scripts/extract/build-from-dump.mjs --dump dump

# 3. 生成拼音索引
npx tsx scripts/process-pinyin.ts

# 4. 递增应用与图集缓存版本号（自动同步关于页面与 ?v= 缓存参数）
npm run version -- patch
```

> **大版本跟进检查清单**：
> 1. 优先更新 [`src/core/versionConfig.ts`](src/core/versionConfig.ts) 中的当前区服指针、游戏版本号与 `RELOGIC_MAX_ITEM_ID` / `XINDONG_MAX_ITEM_ID` / `LATEST_MAX_BUFF_ID` / `LATEST_HAIR_COUNT` / `LATEST_TILE_LIMITS`。
> 2. 历史版本表是只增不删的：在 [`src/core/plr.ts`](src/core/plr.ts)（`VERSION_GROUPS`、`getMaxItemIdForVersion` 等）与 [`src/core/wldConvert.ts`](src/core/wldConvert.ts)（`WLD_TARGET_VERSIONS`、`getWldVersionLimits`）中**头部追加**新版本条目，保留原有历史版本（如 `329 / 1.4.6.2`、`326 / 1.4.5.8`）不被覆盖。
> 3. 若物品图集分片超过 5 张（`items-0.png` ~ `items-4.png`，上限 `5 × 1536 = 7680`），同步更新 `vite.config.ts` 的 PWA `includeAssets`。
> 4. 若 `.plr` / `.wld` / `.map` 新增二进制字段或国服零选项表，补充对应解析分支与 `src/core/__tests__/` 单测后运行 `npm test && npm run build`。

---

## 7. 开发注意细节

1. **体型与切片原点**：
   - 角色部件基准尺寸为 40x56 像素。
   - 躯干衣服贴图为 9 列 x 4 行（360x224）。男性躯干在 `(0,0)`，女性躯干下移至 `(0,2)`；前肩 `(0,1)` / 女 `(0,3)`，后肩 `(1,1)` / 女 `(1,3)`，前臂 `(2,0)`，后臂 `(2,2)`。
2. **头盔裁切**：
   - 普通头盔高度 52（裁切底部 4px），巫师帽等高顶款式高度 48（裁切底部 8px），避免下颌带入下一帧像素。
3. **机关箱贴图映射**：
   - 官方游戏没有为 62 个机关箱制作独立材质，运行时通过 `ItemID.Sets.TextureCopyLoad` 复用普通宝箱。构建脚本在 `scripts/extract/texture-copy-load.json` 中维护此映射。
4. **弹窗层级**：
   - 全屏弹窗必须使用 `<Teleport to="body">` 挂载，并使用 `z-[60]` 以上层级，避免被 `sticky` 侧边栏及背包高亮格子穿透。
5. **官方负面 Debuff 判定**：
   - 减益集合源自游戏引擎 `Terraria.Main.debuff`（`Main.cs:8860-8935`），官方共注册 76 个 Debuff ID。
   - `BuffView.vue` 中的减益分类筛选与一键清除功能严格遵循该官方列表，避免随意猜测或遗漏。

---

## 8. 区服与国服数据契约 (`src/core/versionConfig.ts` / `src/core/plr.ts`)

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

## 9. 小地图视野文件 `.map` 协议要点 (`src/core/worldMapFile.ts`)

- **国际服（`relogic`）**：使用原版基于 `version` 的全局 RLE 压缩正文。
- **心动国服（`xindong`）**：
  - 版本号带高位标志位：`0x8000 | baseVersion`（例如 `1.4.5.8` 的 `326 | 0x8000 = 33094`）；
  - 图格上限：`v >= 325` 时国服 `tileCount = 755`（国际服为 `754`），`wallCount = 367`；
  - 图格/墙体掩码头固定包含 17 项零选项紧凑表（6 种 tile `[127, 135, 210, 428, 504, 541]` 与 11 种 wall `[0, 21, 88..93, 168, 241, 318]`）；
  - 正文采用 `64×64` 稀疏分块 zlib 压缩，块内字段顺序为 `tileMask -> wallMask -> tileExtraCounts -> wallExtraCounts`，且 `MapTile.Type` 为 **1-based**（`0` 表示空格/背景）。
