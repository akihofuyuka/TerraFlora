/**
 * 从 dump/ 目录构建编辑器所需的图集与数据文件。
 *
 * 输入目录由 tools/gamedump 工具生成，标准契约见 README.md。
 *
 * 用法：
 *   node scripts/extract/build-from-dump.mjs --dump dump
 *   node scripts/extract/build-from-dump.mjs --dump dump --only items
 *   node scripts/extract/build-from-dump.mjs --dump dump --premultiplied
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { PNG } = require(process.env.PNGJS_PATH || 'pngjs');

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');

const argv = process.argv.slice(2);
const arg = (name, fallback = null) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? (argv[i + 1] ?? true) : fallback;
};
const flag = (name) => argv.includes(`--${name}`);

const DUMP = path.resolve(ROOT, String(arg('dump', 'dump')));
const ONLY = String(arg('only', 'items,avatar,hair')).split(',').map((s) => s.trim());
const UNPREMULTIPLY = flag('premultiplied');

const ATLAS = path.join(ROOT, 'public', 'atlas');
const DATA = path.join(ROOT, 'public', 'data');

/* ------------------------------------------------------------------ */
/* 基础工具                                                            */
/* ------------------------------------------------------------------ */

const ITEM_INNER = 40; // 物品实际内容盒
const ITEM_PAD = 2;    // 四周 2px 透明留白，防止缩小线性过滤时邻格串边
const ITEM_CELL = ITEM_INNER + ITEM_PAD * 2; // 44x44
const ITEM_COLS = 32;   // 与 src/utils/sprite.ts 保持硬一致
const ITEM_ROWS = 48;
const ITEMS_PER_SHEET = ITEM_COLS * ITEM_ROWS; // 1536

const PW = 40;   // 人物切片
const PH = 56;

const pngCache = new Map();
function readPng(file) {
  if (!pngCache.has(file)) pngCache.set(file, PNG.sync.read(fs.readFileSync(file)));
  return pngCache.get(file);
}
const has = (file) => fs.existsSync(file);

/** 取 40x56 切片；超出边界的部分留透明，支持 X 轴偏移 */
function sliceCell(png, cx, cy, offsetX = 0) {
  const out = Buffer.alloc(PW * PH * 4);
  for (let y = 0; y < PH; y++) {
    const sy = cy * PH + y;
    if (sy >= png.height) break;
    for (let x = 0; x < PW; x++) {
      const sx = cx * PW + x + offsetX;
      if (sx < 0 || sx >= png.width) continue;
      const s = (sy * png.width + sx) * 4;
      const d = (y * PW + x) * 4;
      out[d] = png.data[s];
      out[d + 1] = png.data[s + 1];
      out[d + 2] = png.data[s + 2];
      out[d + 3] = png.data[s + 3];
    }
  }
  return out;
}

/** 内容寻址的贴图打包器：同样像素只存一次 */
function makePacker(cols) {
  const cells = [];
  const byHash = new Map();
  return {
    cells,
    put(buf) {
      const h = crypto.createHash('sha1').update(buf).digest('hex');
      if (byHash.has(h)) return byHash.get(h);
      const c = [cells.length % cols, Math.floor(cells.length / cols)];
      cells.push({ buf, c });
      byHash.set(h, c);
      return c;
    },
  };
}

/** 变尺寸紧致裁剪行打包器：先裁掉透明外框、内容寻址去重、再按行打包进图集 */
function makeShelfPacker(maxWidth = 1024) {
  const entries = [];
  const byHash = new Map();
  let curX = 0;
  let curY = 0;
  let shelfH = 0;
  let usedW = 0;

  return {
    entries,
    get width() { return Math.max(1, usedW); },
    get height() { return Math.max(1, curY + shelfH); },
    trimAndPack(png, sx, sy, sw, sh, baseRx = 0, baseRy = 0) {
      const x0 = Math.max(0, sx | 0);
      const y0 = Math.max(0, sy | 0);
      const x1 = Math.min(png.width, (sx + sw) | 0);
      const y1 = Math.min(png.height, (sy + sh) | 0);
      if (x1 <= x0 || y1 <= y0) return null;

      let minX = x1, maxX = -1, minY = y1, maxY = -1;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          if (png.data[(y * png.width + x) * 4 + 3] > 4) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
      if (maxX < minX || maxY < minY) return null;

      const tw = maxX - minX + 1;
      const th = maxY - minY + 1;
      const buf = Buffer.alloc(tw * th * 4);
      for (let y = 0; y < th; y++) {
        for (let x = 0; x < tw; x++) {
          const s = ((minY + y) * png.width + (minX + x)) * 4;
          const d = (y * tw + x) * 4;
          buf[d] = png.data[s];
          buf[d + 1] = png.data[s + 1];
          buf[d + 2] = png.data[s + 2];
          buf[d + 3] = png.data[s + 3];
        }
      }

      const tx = minX - x0;
      const ty = minY - y0;
      const hash = crypto.createHash('sha1').update(`${tw}x${th}:`).update(buf).digest('hex');
      let placed = byHash.get(hash);
      if (!placed) {
        if (curX > 0 && curX + tw > maxWidth) {
          curX = 0;
          curY += shelfH + 1;
          shelfH = 0;
        }
        placed = [curX, curY, tw, th];
        entries.push({ x: curX, y: curY, w: tw, h: th, buf });
        byHash.set(hash, placed);
        curX += tw + 1;
        if (curX - 1 > usedW) usedW = curX - 1;
        if (th > shelfH) shelfH = th;
      }

      return [placed[0], placed[1], placed[2], placed[3], baseRx + tx, baseRy + ty];
    },
  };
}

function writeShelfAtlas(packer, file) {
  const atlas = new PNG({ width: packer.width, height: packer.height });
  atlas.data.fill(0);
  for (const e of packer.entries) {
    for (let y = 0; y < e.h; y++) {
      for (let x = 0; x < e.w; x++) {
        const s = (y * e.w + x) * 4;
        const d = ((e.y + y) * atlas.width + (e.x + x)) * 4;
        atlas.data[d] = e.buf[s];
        atlas.data[d + 1] = e.buf[s + 1];
        atlas.data[d + 2] = e.buf[s + 2];
        atlas.data[d + 3] = e.buf[s + 3];
      }
    }
  }
  fs.writeFileSync(file, PNG.sync.write(atlas, { colorType: 6 }));
  return `${atlas.width}x${atlas.height}`;
}

function writeAtlas(cells, file, cellW, cellH, cols) {
  const rows = Math.max(1, Math.ceil(cells.length / cols));
  const atlas = new PNG({ width: cols * cellW, height: rows * cellH });
  atlas.data.fill(0);
  for (const { buf, c } of cells) {
    const ox = c[0] * cellW;
    const oy = c[1] * cellH;
    for (let y = 0; y < cellH; y++) {
      for (let x = 0; x < cellW; x++) {
        const s = (y * cellW + x) * 4;
        const d = ((oy + y) * atlas.width + (ox + x)) * 4;
        atlas.data[d] = buf[s];
        atlas.data[d + 1] = buf[s + 1];
        atlas.data[d + 2] = buf[s + 2];
        atlas.data[d + 3] = buf[s + 3];
      }
    }
  }
  fs.writeFileSync(file, PNG.sync.write(atlas, { colorType: 6 }));
  return `${atlas.width}x${atlas.height}`;
}

/**
 * 检测纵向动画条带的帧高：找到最小的周期 p（高度整除 p、至少 2 帧），
 * 使每个「非透明内容块」都完整落在某个帧区间内。
 * 例：占卜球 24x232（9 帧、帧距 26）、清酒 18x96（3 帧、帧距 32）。
 * 检测不到（真正的高个单帧贴图，如长矛）返回 null。
 */
function detectStripFrameHeight(png) {
  const { width: w, height: h } = png;
  if (h < 8 || h <= w) return null;

  const rowEmpty = new Array(h).fill(true);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (png.data[(y * w + x) * 4 + 3] > 8) { rowEmpty[y] = false; break; }
    }
  }

  // 内容块 [start,end]
  const blocks = [];
  let start = -1;
  for (let y = 0; y < h; y++) {
    if (!rowEmpty[y] && start < 0) start = y;
    if ((rowEmpty[y] || y === h - 1) && start >= 0) {
      const end = rowEmpty[y] ? y - 1 : y;
      if (end >= start) blocks.push([start, end]);
      start = -1;
    }
  }
  if (blocks.length < 2) return null;

  const fits = (p) => {
    if (h % p !== 0 || Math.floor(h / p) < 2) return false;
    return blocks.every(([a, b]) => Math.floor(a / p) === Math.floor(b / p));
  };

  const minBlock = Math.min(...blocks.map(([a, b]) => b - a + 1));
  for (let p = Math.max(4, minBlock); p <= h / 2; p++) {
    if (fits(p)) return p;
  }
  return null;
}

/** 取动画条带的第一帧（原地裁剪出新的 RGBA） */
function firstFrame(png, frameHeight) {
  const { width: w } = png;
  const out = new PNG({ width: w, height: frameHeight });
  png.data.copy(out.data, 0, 0, w * frameHeight * 4);
  return out;
}

/** 只要 alpha>0 的像素就算「有内容」 */
function isBlank(buf) {
  for (let i = 3; i < buf.length; i += 4) if (buf[i] > 8) return false;
  return true;
}

/* ------------------------------------------------------------------ */
/* 物品格：40x40，原图更小则居中，更大则按面积平均缩到框内            */
/* ------------------------------------------------------------------ */

function fitItemCell(png) {
  // 动画条带（火把/药水/水晶等）只取第一帧，否则整条塞进 40x40 会变成细长条
  const frameHeight = detectStripFrameHeight(png);
  if (frameHeight && frameHeight < png.height) {
    png = firstFrame(png, frameHeight);
  }

  const cell = Buffer.alloc(ITEM_INNER * ITEM_INNER * 4);
  const { width: sw, height: sh } = png;

  // 直接放，避免任何重采样污染像素艺术
  if (sw <= ITEM_INNER && sh <= ITEM_INNER) {
    const ox = Math.floor((ITEM_INNER - sw) / 2);
    const oy = Math.floor((ITEM_INNER - sh) / 2);
    for (let y = 0; y < sh; y++) {
      for (let x = 0; x < sw; x++) {
        const s = (y * sw + x) * 4;
        const d = ((oy + y) * ITEM_INNER + (ox + x)) * 4;
        cell[d] = png.data[s];
        cell[d + 1] = png.data[s + 1];
        cell[d + 2] = png.data[s + 2];
        cell[d + 3] = png.data[s + 3];
      }
    }
    return cell;
  }

  // 缩图：alpha 加权的面积平均，防止半透明边缘发黑
  const scale = Math.min(ITEM_INNER / sw, ITEM_INNER / sh);
  const dw = Math.max(1, Math.min(ITEM_INNER, Math.round(sw * scale)));
  const dh = Math.max(1, Math.min(ITEM_INNER, Math.round(sh * scale)));
  const ox = Math.floor((ITEM_INNER - dw) / 2);
  const oy = Math.floor((ITEM_INNER - dh) / 2);
  for (let dy = 0; dy < dh; dy++) {
    const y0 = Math.floor((dy * sh) / dh);
    const y1 = Math.max(y0 + 1, Math.floor(((dy + 1) * sh) / dh));
    for (let dx = 0; dx < dw; dx++) {
      const x0 = Math.floor((dx * sw) / dw);
      const x1 = Math.max(x0 + 1, Math.floor(((dx + 1) * sw) / dw));
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const s = (y * sw + x) * 4;
          const sa = png.data[s + 3];
          r += png.data[s] * sa;
          g += png.data[s + 1] * sa;
          b += png.data[s + 2] * sa;
          a += sa;
          n++;
        }
      }
      const d = ((oy + dy) * ITEM_INNER + (ox + dx)) * 4;
      if (a > 0) {
        cell[d] = Math.round(r / a);
        cell[d + 1] = Math.round(g / a);
        cell[d + 2] = Math.round(b / a);
        cell[d + 3] = Math.round(a / n);
      }
    }
  }
  return cell;
}

/* ------------------------------------------------------------------ */
/* 载入 dump                                                           */
/* ------------------------------------------------------------------ */

function loadJson(file, fallback) {
  if (!has(file)) {
    console.warn(`! 缺少 ${path.relative(ROOT, file)}`);
    return fallback;
  }
  return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
}

const items = loadJson(path.join(DUMP, 'items.json'), []);
const sets = loadJson(path.join(DUMP, 'sets.json'), {});
const meta = loadJson(path.join(DUMP, 'meta.json'), {});
// 覆盖表：对于未在官方本地化字典中收录的废案/开发中物品（如第一分形），补充中文名与官方内部变量名英文（如 ItemName.FirstFractal）
const overrides = loadJson(path.join(HERE, 'name-overrides.json'), {});
const copyLoad = loadJson(path.join(HERE, 'texture-copy-load.json'), {});
const itemStats = Object.fromEntries(
  loadJson(path.join(DUMP, 'item-stats.json'), []).map((x) => [x.id, x])
);

for (const it of items) {
  const o = overrides[String(it.id)];
  const st = itemStats[it.id];
  if (o) {
    if (o.name) it.name = o.name;
    if (o.en) it.en = o.en;
    if (o.cat) it.cat = o.cat;
  } else if (!it.name || it.name === it.key) {
    it.en = `ItemName.${it.key}`;
  }
  it.cat ??= st?.cat ?? 'misc';
  it.stack ??= st?.stack ?? ((it.cat === 'armor' || it.cat === 'accessory' || it.cat === 'tool' || it.cat === 'weapon') ? 1 : 9999);
  it.rare ??= st?.rare ?? 0;
  if (st?.dmg != null) it.dmg ??= st.dmg;
  if (st?.sacrifice != null) it.sacrifice ??= st.sacrifice;
}

if (items.length) {
  console.log(`dump: ${items.length} items, ${items.filter((i) => i.deprecated).length} deprecated, gameVersion=${meta.gameVersion ?? '?'}`);
}

/* ------------------------------------------------------------------ */
/* 1) 物品图集 + items-raw.json + item-keys.json                       */
/* ------------------------------------------------------------------ */

if (ONLY.includes('items')) {
  if (!items.length) throw new Error('dump/items.json 不存在，无法构建物品图集');

  const maxId = Math.max(...items.map((i) => i.id));
  const sheetCount = Math.floor(maxId / ITEMS_PER_SHEET) + 1;
  const sheets = Array.from({ length: sheetCount }, () => {
    const p = new PNG({ width: ITEM_COLS * ITEM_CELL, height: ITEM_ROWS * ITEM_CELL });
    p.data.fill(0);
    return p;
  });

  let placed = 0;
  const missing = [];
  for (const it of items) {
    let sprite = path.join(DUMP, 'items', `Item_${it.id}.png`);
    if (!has(sprite)) {
      const copyId = copyLoad[it.id];
      if (copyId && has(path.join(DUMP, 'items', `Item_${copyId}.png`))) {
        sprite = path.join(DUMP, 'items', `Item_${copyId}.png`);
      } else {
        missing.push(it.id);
        continue;
      }
    }
    const cellBuf = fitItemCell(readPng(sprite));
    const sheet = sheets[Math.floor(it.id / ITEMS_PER_SHEET)];
    const local = it.id % ITEMS_PER_SHEET;
    const ox = (local % ITEM_COLS) * ITEM_CELL + ITEM_PAD;
    const oy = Math.floor(local / ITEM_COLS) * ITEM_CELL + ITEM_PAD;
    for (let y = 0; y < ITEM_INNER; y++) {
      for (let x = 0; x < ITEM_INNER; x++) {
        const s = (y * ITEM_INNER + x) * 4;
        const d = ((oy + y) * sheet.width + (ox + x)) * 4;
        sheet.data[d] = cellBuf[s];
        sheet.data[d + 1] = cellBuf[s + 1];
        sheet.data[d + 2] = cellBuf[s + 2];
        sheet.data[d + 3] = cellBuf[s + 3];
      }
    }
    placed++;
  }

  // 最后一张只保留实际用到的行，别留大片空白
  const lastLocal = maxId % ITEMS_PER_SHEET;
  const lastRows = Math.min(ITEM_ROWS, Math.floor(lastLocal / ITEM_COLS) + 1);
  for (let i = 0; i < sheets.length; i++) {
    const rows = i === sheets.length - 1 ? lastRows : ITEM_ROWS;
    const src = sheets[i];
    let out = src;
    if (rows < ITEM_ROWS) {
      out = new PNG({ width: src.width, height: rows * ITEM_CELL });
      src.data.copy(out.data, 0, 0, rows * ITEM_CELL * src.width * 4);
    }
    fs.writeFileSync(path.join(ATLAS, `items-${i}.png`), PNG.sync.write(out, { colorType: 6 }));
  }
  console.log(`items: ${placed} sprites -> ${sheets.length} sheets (${ITEM_COLS * ITEM_CELL}xpng, pad=${ITEM_PAD})${missing.length ? `, ${missing.length} 无贴图` : ''}`);

  const raw = items
    .filter((i) => i.id > 0)
    .sort((a, b) => a.id - b.id)
    .map((i) => ({
      id: i.id,
      name: i.name,
      en: i.en,
      cat: i.cat,
      stack: i.stack,
      rarity: i.rare,
      ...(i.dmg != null ? { dmg: i.dmg } : {}),
      ...(i.sacrifice != null ? { sacrifice: i.sacrifice } : {}),
    }));
  fs.writeFileSync(path.join(HERE, '..', 'items-raw.json'), JSON.stringify(raw, null, 0));
  console.log(`items-raw.json: ${raw.length} 条`);

  const keys = {};
  for (const i of items) if (i.key) keys[i.id] = i.key;
  fs.writeFileSync(path.join(DATA, 'item-keys.json'), JSON.stringify(keys));
  console.log(`item-keys.json: ${Object.keys(keys).length} 条`);
}

/* ------------------------------------------------------------------ */
/* 2) 人物图集：player_base + armor + accessories                      */
/* ------------------------------------------------------------------ */

const PART_KEYS = {
  0: 'head', 1: 'eyeWhites', 2: 'eyes', 3: 'torsoSkin', 4: 'undershirt',
  5: 'hands', 6: 'shirt', 7: 'armSkin', 8: 'armUndershirt', 9: 'armHand',
  10: 'legSkin', 11: 'pants', 12: 'shoes', 13: 'armShirt', 15: 'eyeBlink',
};
const ARM_PARTS = [4, 5, 6, 7, 8, 13];
// 女性体型把站立帧放在第 2 行（游戏里 CreateCompositeData 对 !Male 做 pt.Y += 2）
const FEMALE_VARIANTS = new Set([4, 5, 6, 7, 9, 11]);
const BODY_ROW_PARTS = new Set([3, 4, 5, 6, 7, 8, 9, 13]);

function findPlayerPart(dir, v, pid) {
  // 兼容两种切片命名：Player_{v}_{p}.png 或 P{v}_{pid}.png
  for (const f of [`Player_${v}_${pid}.png`, `P${v}_${pid}.png`]) {
    const p = path.join(dir, f);
    if (has(p)) return p;
  }
  return null;
}

if (ONLY.includes('avatar')) {
  const dir = path.join(DUMP, 'avatar');
  if (!fs.existsSync(dir)) {
    console.warn('! 缺少 dump/avatar，跳过人物图集');
  } else {
    /* ---- player_base ---- */
    const basePacker = makePacker(ITEM_COLS);
    const variants = {};
    const variantArms = {};
    for (let v = 0; v < 12; v++) {
      const torsoCoords = {};
      const armCoords = {};
      const rowOff = FEMALE_VARIANTS.has(v) ? 2 : 0;
      for (const [pidStr, key] of Object.entries(PART_KEYS)) {
        const pid = +pidStr;
        // 游戏里 variant v 会先复制 variant 0 再覆盖，这里复刻同样的回退
        const file = findPlayerPart(dir, v, pid) || findPlayerPart(dir, 0, pid);
        if (!file) continue;
        const png = readPng(file);
        const cy = BODY_ROW_PARTS.has(pid) ? rowOff : 0;
        torsoCoords[key] = basePacker.put(sliceCell(png, 0, cy));
        if (ARM_PARTS.includes(pid) && png.width >= PW * 3) {
          armCoords[key] = {
            front: basePacker.put(sliceCell(png, 2, 0)),
            back: basePacker.put(sliceCell(png, 2, 2)),
          };
        }
      }
      variants[v] = torsoCoords;
      variantArms[v] = armCoords;
    }
    const baseSize = writeAtlas(basePacker.cells, path.join(ATLAS, 'player_base.png'), PW, PH, ITEM_COLS);
    console.log(`player_base: ${baseSize} cells=${basePacker.cells.length}`);

    /* ---- armor ---- */
    const armorPacker = makePacker(ITEM_COLS);
    const heads = {};
    const legs = {};
    const bodies = {};
    const files = fs.readdirSync(dir);

    for (const f of files) {
      const m = f.match(/^(?:Armor_Head|AH)_(\d+)\.png$/);
      if (m) heads[m[1]] = armorPacker.put(sliceCell(readPng(path.join(dir, f)), 0, 0));
    }
    for (const f of files) {
      const m = f.match(/^(?:Armor_Legs|AL)_(\d+)\.png$/);
      if (m) legs[m[1]] = armorPacker.put(sliceCell(readPng(path.join(dir, f)), 0, 0));
    }

    const MAP = {
      torsoM: [0, 0], fsM: [0, 1], bsM: [1, 1],
      torsoF: [0, 2], fsF: [0, 3], bsF: [1, 3],
      frontArm: [2, 0], backArm: [2, 2],
    };
    for (const f of files) {
      const m = f.match(/^(?:Armor|AB)_(\d+)\.png$/);
      if (!m) continue;
      const png = readPng(path.join(dir, f));
      const e = {};
      for (const [k, [cx, cy]] of Object.entries(MAP)) e[k] = armorPacker.put(sliceCell(png, cx, cy));
      bodies[m[1]] = {
        male: e.torsoM,
        female: e.torsoF,
        maleParts: { frontShoulder: e.fsM, backShoulder: e.bsM },
        femaleParts: { frontShoulder: e.fsF, backShoulder: e.bsF },
        frontArm: e.frontArm,
        backArm: e.backArm,
      };
    }
    const armorSize = writeAtlas(armorPacker.cells, path.join(ATLAS, 'armor.png'), PW, PH, ITEM_COLS);
    console.log(`armor: ${armorSize} cells=${armorPacker.cells.length} heads=${Object.keys(heads).length} legs=${Object.keys(legs).length} bodies=${Object.keys(bodies).length}`);

    /* ---- accessories ---- */
    const avatarMeta = loadJson(path.join(DUMP, 'avatar-meta.json'), null);
    const GROUPS = {
      back: 'Acc_Back',
      face: 'Acc_Face',
      neck: 'Acc_Neck',
      waist: 'Acc_Waist',
      shield: 'Acc_Shield',
      shoes: 'Acc_Shoes',
      handOn: 'Acc_HandsOn',
      handOff: 'Acc_HandsOff',
      front: 'Acc_Front',
      beard: 'Acc_Beard',
    };
    const accPacker = makePacker(16);
    const accCoords = {};
    let empty = 0;
    for (const [key, prefix] of Object.entries(GROUPS)) {
      accCoords[key] = {};
      const list = files
        .map((f) => {
          const m = f.match(new RegExp(`^${prefix}_(\\d+)\\.png$`));
          return m ? [m[1], f] : null;
        })
        .filter(Boolean)
        .sort((a, b) => +a[0] - +b[0]);
      for (const [id, f] of list) {
        const png = readPng(path.join(dir, f));
        // 1.4+ 复合手部饰品 (360x224) 的站立前臂在 (2,0)，后臂在 (2,2)
        let cx = 0, cy = 0;
        if (png.width >= PW * 3) {
          if (key === 'handOn') { cx = 2; cy = 0; }
          else if (key === 'handOff') { cx = 2; cy = 2; }
        }
        const buf = sliceCell(png, cx, cy, 0);
        if (isBlank(buf)) { empty++; continue; }
        accCoords[key][id] = accPacker.put(buf);
      }
    }
    const accSize = writeAtlas(accPacker.cells, path.join(ATLAS, 'accessories.png'), PW, PH, 16);
    console.log(`accessories: ${accSize} cells=${accPacker.cells.length} skippedEmpty=${empty}`);

    /* ---- avatar_wide.png (wings, balloons, wide armor/shields, GlowMasks) ---- */
    const widePacker = makeShelfPacker(1024);
    const wideSprites = { wings: {}, balloons: {}, heads: {}, legs: {}, shields: {} };
    const glow = { head: {}, body: {}, legs: {}, back: {} };

    // Wide heads (>40px)
    for (const f of files) {
      const m = f.match(/^Armor_Head_(\d+)\.png$/);
      if (!m) continue;
      const png = readPng(path.join(dir, f));
      if (png.width <= PW) continue;
      const fh = png.height === 1080 ? 40 : Math.min(PH, png.height);
      const rx = Math.floor((PW - png.width) / 2);
      const rect = widePacker.trimAndPack(png, 0, 0, png.width, fh, rx, 0);
      if (rect) wideSprites.heads[m[1]] = rect;
    }

    // Wide legs (>40px)
    for (const f of files) {
      const m = f.match(/^Armor_Legs_(\d+)\.png$/);
      if (!m) continue;
      const png = readPng(path.join(dir, f));
      if (png.width <= PW) continue;
      const rx = Math.floor((PW - png.width) / 2);
      const rect = widePacker.trimAndPack(png, 0, 0, png.width, Math.min(PH, png.height), rx, 0);
      if (rect) wideSprites.legs[m[1]] = rect;
    }

    // Wide shields (>40px)
    for (const f of files) {
      const m = f.match(/^Acc_Shield_(\d+)\.png$/);
      if (!m) continue;
      const png = readPng(path.join(dir, f));
      if (png.width <= PW) continue;
      const rx = Math.floor((PW - png.width) / 2);
      const rect = widePacker.trimAndPack(png, 0, 0, png.width, Math.min(PH, png.height), rx, 0);
      if (rect) wideSprites.shields[m[1]] = rect;
    }

    const glowDir = path.join(DUMP, 'glow');
    if (avatarMeta) {
      // Balloons (uncropped)
      for (const [bid, info] of Object.entries(avatarMeta.balloons || {})) {
        const f = path.join(dir, `Acc_Balloon_${bid}.png`);
        if (!has(f)) continue;
        const rect = widePacker.trimAndPack(readPng(f), info.sx, info.sy, info.sw, info.sh, info.rx, info.ry);
        if (rect) {
          wideSprites.balloons[bid] = { rect, front: Boolean(info.front), torso: Boolean(info.torso) };
        }
      }

      // Wings & wing flame/glow layers (uncropped)
      for (const [wid, layers] of Object.entries(avatarMeta.wingsLayers || {})) {
        const packedLayers = [];
        for (const lyr of layers) {
          let file;
          if (lyr.tex === 'Wings') file = path.join(dir, `Wings_${lyr.id}.png`);
          else if (lyr.tex === 'GlowMask') file = path.join(glowDir, `Glow_${lyr.id}.png`);
          else if (lyr.tex === 'Flame' || lyr.tex === 'Flames') file = path.join(glowDir, `Flame_${lyr.id}.png`);
          if (!file || !has(file)) continue;
          const rect = widePacker.trimAndPack(readPng(file), lyr.sx, lyr.sy, lyr.sw, lyr.sh, lyr.rx, lyr.ry);
          if (rect) {
            packedLayers.push({ rect, color: lyr.color, isGlow: lyr.tex !== 'Wings' });
          }
        }
        if (packedLayers.length) wideSprites.wings[wid] = packedLayers;
      }

      // Equipment GlowMasks
      const gm = avatarMeta.glowMasks || {};
      for (const [hid, rec] of Object.entries(gm.head || {})) {
        const f = path.join(glowDir, `Glow_${rec.id}.png`);
        if (!has(f)) continue;
        const png = readPng(f);
        const rx = Math.floor((PW - png.width) / 2);
        const rect = widePacker.trimAndPack(png, 0, 0, png.width, Math.min(PH, png.height), rx, 0);
        if (rect) glow.head[hid] = { rect, color: rec.color };
      }

      for (const [lid, rec] of Object.entries(gm.legs || {})) {
        const f = path.join(glowDir, `Glow_${rec.id}.png`);
        if (!has(f)) continue;
        const png = readPng(f);
        const rx = Math.floor((PW - png.width) / 2);
        const rect = widePacker.trimAndPack(png, 0, 0, png.width, Math.min(PH, png.height), rx, 0);
        if (rect) glow.legs[lid] = { rect, color: rec.color };
      }

      for (const [bkId, entries] of Object.entries(gm.back || {})) {
        if (!Array.isArray(entries) || !entries.length) continue;
        const primary = entries.find((e) => e.rx === 0 && e.ry === 0) || entries[0];
        const f = path.join(glowDir, `Glow_${primary.id}.png`);
        if (!has(f)) continue;
        const png = readPng(f);
        const rect = widePacker.trimAndPack(png, 0, 0, png.width, Math.min(PH, png.height), primary.rx || 0, primary.ry || 0);
        if (rect) glow.back[bkId] = [{ rect, color: primary.color }];
      }

      for (const [bid, rec] of Object.entries(gm.body || {})) {
        const bGlow = { color: rec.color };
        if (rec.armColor) bGlow.armColor = rec.armColor;

        const packBodySheet = (gid, isFemale) => {
          if (gid === undefined || gid === null) return undefined;
          const f = path.join(glowDir, `Glow_${gid}.png`);
          if (!has(f)) return undefined;
          const png = readPng(f);
          if (png.width >= PW * 3) {
            return widePacker.trimAndPack(png, 0, isFemale ? PH * 2 : 0, PW, PH, 0, 0);
          }
          return widePacker.trimAndPack(png, 0, 0, png.width, Math.min(PH, png.height), Math.floor((PW - png.width) / 2), 0);
        };

        const mr = packBodySheet(rec.male, false);
        const fr = packBodySheet(rec.female, true);
        if (mr) bGlow.male = mr;
        if (fr) bGlow.female = fr;

        if (rec.arm !== undefined && rec.arm !== null) {
          const af = path.join(glowDir, `Glow_${rec.arm}.png`);
          if (has(af)) {
            const apng = readPng(af);
            const armEntry = {};
            if (apng.width >= PW * 3) {
              const front = widePacker.trimAndPack(apng, 2 * PW, 0, PW, PH, 0, 0);
              const back = widePacker.trimAndPack(apng, 2 * PW, 2 * PH, PW, PH, 0, 0);
              const mfs = widePacker.trimAndPack(apng, 0, PH, PW, PH, 0, 0);
              const mbs = widePacker.trimAndPack(apng, PW, PH, PW, PH, 0, 0);
              const ffs = widePacker.trimAndPack(apng, 0, 3 * PH, PW, PH, 0, 0);
              const fbs = widePacker.trimAndPack(apng, PW, 3 * PH, PW, PH, 0, 0);
              if (front) armEntry.front = front;
              if (back) armEntry.back = back;
              if (mfs) armEntry.mfs = mfs;
              if (mbs) armEntry.mbs = mbs;
              if (ffs) armEntry.ffs = ffs;
              if (fbs) armEntry.fbs = fbs;
            } else {
              const front = widePacker.trimAndPack(apng, 0, 0, apng.width, Math.min(PH, apng.height), Math.floor((PW - apng.width) / 2), 0);
              if (front) armEntry.front = front;
            }
            if (Object.keys(armEntry).length) bGlow.arm = armEntry;
          }
        }

        if (bGlow.male || bGlow.female || bGlow.arm) {
          glow.body[bid] = bGlow;
        }
      }
    }

    const wideSize = writeShelfAtlas(widePacker, path.join(ATLAS, 'avatar_wide.png'));
    console.log(`avatar_wide: ${wideSize} entries=${widePacker.entries.length} wings=${Object.keys(wideSprites.wings).length} balloons=${Object.keys(wideSprites.balloons).length} glowH=${Object.keys(glow.head).length} glowB=${Object.keys(glow.body).length} glowL=${Object.keys(glow.legs).length}`);

    /* ---- 染料辅助纹理 ---- */
    const miscDir = path.join(DUMP, 'misc');
    for (const [srcName, dstName] of [['noise.png', 'dye_noise.png'], ['Extra_156.png', 'dye_prismatic.png']]) {
      const sp = path.join(miscDir, srcName);
      if (has(sp)) {
        fs.copyFileSync(sp, path.join(ATLAS, dstName));
      } else {
        console.warn(`! 缺少 ${path.relative(ROOT, sp)}`);
      }
    }

    /* ---- armor-data.json ---- */
    const jsonPath = path.join(DATA, 'armor-data.json');
    const prev = loadJson(jsonPath, {});
    const next = {
      ...prev,
      variants,
      variantArms,
      heads,
      legs,
      bodies,
      accCoords,
      wideSprites,
      glow,
      slotWidth: PW,
      slotHeight: PH,
      cols: ITEM_COLS,
    };

    if (avatarMeta) {
      next.items = avatarMeta.items;
      next.accItems = avatarMeta.accItems;
      next.fullHairHeads = avatarMeta.fullHairHeads;
      next.hatHairHeads = avatarMeta.hatHairHeads;
      next.hideHairHeads = avatarMeta.hideHairHeads;
      next.sets = avatarMeta.sets;
      next.setMatch = avatarMeta.setMatch;
      console.log(`armor-data (avatar-meta): items=${Object.keys(next.items).length} accItems=${Object.keys(next.accItems).length}`);
    } else if (items.length) {
      const prevItems = prev.items || {};
      const prevAcc = prev.accItems || {};
      const itemMap = {};
      const accMap = {};
      for (const it of items) {
        const slots = {};
        if (it.head > 0) slots.head = it.head;
        if (it.body > 0) slots.body = it.body;
        if (it.leg > 0) slots.leg = it.leg;
        if (!Object.keys(slots).length && prevItems[it.id]) Object.assign(slots, prevItems[it.id]);
        if (Object.keys(slots).length) itemMap[it.id] = slots;

        const acc = {};
        const a = it.acc || {};
        for (const k of ['wings', 'shoe', 'back', 'front', 'waist', 'neck', 'face', 'handOn', 'handOff', 'shield', 'balloon', 'beard']) {
          if (a[k] > 0) acc[k] = a[k];
        }
        if (!Object.keys(acc).length && prevAcc[it.id]) Object.assign(acc, prevAcc[it.id]);
        if (Object.keys(acc).length) accMap[it.id] = acc;
      }
      next.items = itemMap;
      next.accItems = accMap;
      if (sets.fullHairHeads) next.fullHairHeads = sets.fullHairHeads;
      if (sets.hatHairHeads) next.hatHairHeads = sets.hatHairHeads;
      console.log(`armor-data: items=${Object.keys(itemMap).length} accItems=${Object.keys(accMap).length}`);
    } else {
      console.warn('! 没有 avatar-meta.json 或 items.json，items/accItems 保持当前配置');
    }

    if (sets.hairCount) next.hairCount = sets.hairCount;

    fs.writeFileSync(jsonPath, JSON.stringify(next));
    console.log(`armor-data.json: ${(fs.statSync(jsonPath).size / 1024).toFixed(0)} KB`);
  }
}

/* ------------------------------------------------------------------ */
/* 3) 发型图集                                                         */
/* ------------------------------------------------------------------ */

if (ONLY.includes('hair')) {
  const hairDir = path.join(DUMP, 'hair');
  if (!fs.existsSync(hairDir)) {
    console.warn('! 缺少 dump/hair，跳过发型图集');
  } else {
    const collect = (prefix) => {
      const list = fs
        .readdirSync(hairDir)
        .map((f) => {
          const m = f.match(new RegExp(`^${prefix}_(\\d+)\\.png$`));
          return m ? [+m[1], f] : null;
        })
        .filter(Boolean)
        .sort((a, b) => a[0] - b[0]);
      return list;
    };

    for (const [prefix, outName] of [['Player_Hair', 'player_hairs'], ['Player_HairAlt', 'player_hairs_alt']]) {
      const list = collect(prefix);
      const cols = 16;
      const rows = Math.max(1, Math.ceil(list.length / cols));
      const full = new PNG({ width: cols * PW, height: rows * PH });
      const mini = new PNG({ width: cols * ITEM_CELL, height: rows * ITEM_CELL });
      full.data.fill(0);
      mini.data.fill(0);
      list.forEach(([, f], idx) => {
        const png = readPng(path.join(hairDir, f));
        const cell = sliceCell(png, 0, 0); // 第 0 帧
        const cx = idx % cols;
        const cy = Math.floor(idx / cols);
        for (let y = 0; y < PH; y++) {
          for (let x = 0; x < PW; x++) {
            const s = (y * PW + x) * 4;
            const d = ((cy * PH + y) * full.width + (cx * PW + x)) * 4;
            full.data[d] = cell[s];
            full.data[d + 1] = cell[s + 1];
            full.data[d + 2] = cell[s + 2];
            full.data[d + 3] = cell[s + 3];
            if (x < ITEM_CELL && y < ITEM_CELL) {
              const md = ((cy * ITEM_CELL + y) * mini.width + (cx * ITEM_CELL + x)) * 4;
              mini.data[md] = cell[s];
              mini.data[md + 1] = cell[s + 1];
              mini.data[md + 2] = cell[s + 2];
              mini.data[md + 3] = cell[s + 3];
            }
          }
        }
      });
      fs.writeFileSync(path.join(ATLAS, `${outName}.png`), PNG.sync.write(full, { colorType: 6 }));
      console.log(`${outName}: ${full.width}x${full.height} (${list.length} 款)`);
      if (prefix === 'Player_Hair') {
        fs.writeFileSync(path.join(ATLAS, 'hairs.png'), PNG.sync.write(mini, { colorType: 6 }));
        console.log(`hairs: ${mini.width}x${mini.height} (选择器用 40x40 版)`);
        // 发型数量写回 armor-data.json，渲染与选择器都以它为准
        const jsonPath = path.join(DATA, 'armor-data.json');
        const prev = loadJson(jsonPath, {});
        fs.writeFileSync(jsonPath, JSON.stringify({ ...prev, hairCount: list.length }));
        console.log(`armor-data.json hairCount = ${list.length}`);
      }
    }
  }
}

/* ------------------------------------------------------------------ */
/* 4) 反预乘（可选）                                                   */
/* ------------------------------------------------------------------ */

if (UNPREMULTIPLY) {
  console.log('! 反预乘模式：游戏贴图是预乘 alpha，这里还原成直通 alpha');
  for (const f of fs.readdirSync(ATLAS).filter((f) => f.endsWith('.png'))) {
    const p = path.join(ATLAS, f);
    const png = PNG.sync.read(fs.readFileSync(p));
    for (let i = 0; i < png.data.length; i += 4) {
      const a = png.data[i + 3];
      if (a === 0 || a === 255) continue;
      png.data[i] = Math.min(255, Math.round((png.data[i] * 255) / a));
      png.data[i + 1] = Math.min(255, Math.round((png.data[i + 1] * 255) / a));
      png.data[i + 2] = Math.min(255, Math.round((png.data[i + 2] * 255) / a));
    }
    fs.writeFileSync(p, PNG.sync.write(png, { colorType: 6 }));
  }
  console.log('反预乘完成');
}

console.log('\n下一步：');
console.log('  npx tsx scripts/process-pinyin.ts        # 生成 items.min.json / prefixes.min.json');
console.log('  python scripts/extract/to-webp.py        # PNG -> 无损 WebP（需要 Pillow）');
console.log('  然后运行 npm version patch --no-git-tag-version 递增版本号');
