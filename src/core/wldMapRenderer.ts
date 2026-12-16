export interface WldMapPalette {
  /** 各个 TileID 对应的 0xRRGGBB 小地图颜色（0 表示透明/无独立色） */
  t: number[];
  /** 各个 WallID 对应的 0xRRGGBB 小地图颜色 */
  w: number[];
  /** 液体颜色：[水, 岩浆, 蜂蜜, 微光] */
  l: [number, number, number, number];
  /** 背景渐变端点：[天顶, 天底, 地下顶, 地下底, 洞穴顶, 洞穴底, 地狱] */
  bg: [number, number, number, number, number, number, number];
  /** 各个 TileID 对应的中文名称 */
  tn: Record<string, string>;
}

export interface WldMapRenderOptions {
  skipTileGrid?: boolean;
  /** 整数降采样倍率（1=原尺寸，2=1/2 宽高 1/4 像素内存），默认 1 */
  downsample?: number;
  /** 是否构建每列字节偏移索引，用于 O(列高) 即时单格查询（约 50KB，替代 40MB tileGrid） */
  buildColumnIndex?: boolean;
  /** 是否在渲染时顺手统计全图各物块/液体/背景墙数量（用于自定义雷达候选） */
  collectCounts?: boolean;
}

export interface WldMapRenderResult {
  /** 输出图像宽度（原宽度 / downsample 向上取整） */
  width: number;
  /** 输出图像高度（原高度 / downsample 向上取整） */
  height: number;
  /** 世界原始图格宽度 */
  worldWidth: number;
  /** 世界原始图格高度 */
  worldHeight: number;
  /** 实际使用的降采样倍率 */
  downsample: number;
  pixels: Uint8ClampedArray;
  tileGrid: Uint16Array;
  /** 每列起始 RLE 条目在 sec1Bytes 中的字节偏移（长度 worldWidth，未开启为空） */
  colOffsets: Uint32Array;
  /** 每列起始像素在该 RLE 条目中的跳过偏移（长度 worldWidth，未开启为空） */
  colSkips: Uint16Array;
  /** 各 TileID 在全图中的出现格数（未开启为空） */
  tileCounts: Uint32Array;
  /** 4 种液体 [水, 岩浆, 蜂蜜, 微光] 的出现格数（未开启为空） */
  liquidCounts: Uint32Array;
  /** 各 WallID 的出现格数（未开启为空） */
  wallCounts: Uint32Array;
  renderMs: number;
}

export interface MapCellLookupResult {
  cellCode: number;
  hasTile: boolean;
  tileId: number;
  frameX: number;
  frameY: number;
  hasWall: boolean;
  wallId: number;
  liqIdx: number;
  actuated: boolean;
}

export const LIQUID_COUNT = 4;

const IS_LITTLE_ENDIAN = new Uint8Array(new Uint32Array([0x04030201]).buffer)[0] === 0x01;
const STRIP_COLS = 64;

function packRgba(r: number, g: number, b: number, a = 255): number {
  if (IS_LITTLE_ENDIAN) {
    return ((a & 0xff) << 24) | ((b & 0xff) << 16) | ((g & 0xff) << 8) | (r & 0xff);
  }
  return ((r & 0xff) << 24) | ((g & 0xff) << 16) | ((b & 0xff) << 8) | (a & 0xff);
}

function rgbToAbgr(rgb: number): number {
  return packRgba((rgb >> 16) & 0xff, (rgb >> 8) & 0xff, rgb & 0xff, 255);
}

function lerpChannel(a: number, b: number, t: number): number {
  return Math.round(a + (b - a) * t);
}

export function lerpRgb(c1: number, c2: number, t: number): number {
  const clamped = t < 0 ? 0 : t > 1 ? 1 : t;
  const r = lerpChannel((c1 >> 16) & 0xff, (c2 >> 16) & 0xff, clamped);
  const g = lerpChannel((c1 >> 8) & 0xff, (c2 >> 8) & 0xff, clamped);
  const b = lerpChannel(c1 & 0xff, c2 & 0xff, clamped);
  return packRgba(r, g, b, 255);
}

// 泰拉瑞亚 1..30 号油漆代表色（RGB），按明度染色
const PAINT_RGB: ReadonlyArray<number> = [
  0x000000, // 0: 无油漆
  0xff0000, // 1: 红
  0xff8000, // 2: 橙
  0xffff00, // 3: 黄
  0x80ff00, // 4: 黄绿
  0x00ff00, // 5: 绿
  0x00ff80, // 6: 青绿
  0x00ffff, // 7: 青
  0x0080ff, // 8: 天蓝
  0x0000ff, // 9: 蓝
  0x8000ff, // 10: 紫
  0xff00ff, // 11: 紫红
  0xff0080, // 12: 粉
  0xff0000, // 13: 深红
  0xff8000, // 14: 深橙
  0xffff00, // 15: 深黄
  0x80ff00, // 16: 深黄绿
  0x00ff00, // 17: 深绿
  0x00ff80, // 18: 深青绿
  0x00ffff, // 19: 深青
  0x0080ff, // 20: 深天蓝
  0x0000ff, // 21: 深蓝
  0x8000ff, // 22: 深紫
  0xff00ff, // 23: 深紫红
  0xff0080, // 24: 深粉
  0x4b4b4b, // 25: 黑
  0xffffff, // 26: 白
  0xafafaf, // 27: 灰
  0xb9855c, // 28: 棕
  0x222222, // 29: 暗影
  0x000000, // 30: 反色
];

export function applyPaintAbgr(baseRgb: number, paint: number, darkened: boolean): number {
  let r = (baseRgb >> 16) & 0xff;
  let g = (baseRgb >> 8) & 0xff;
  let b = baseRgb & 0xff;

  if (paint === 30) {
    r = 255 - r;
    g = 255 - g;
    b = 255 - b;
  } else if (paint === 29) {
    r = Math.round(r * 0.25);
    g = Math.round(g * 0.25);
    b = Math.round(b * 0.25);
  } else if (paint >= 1 && paint < PAINT_RGB.length) {
    const pRgb = PAINT_RGB[paint];
    const pr = (pRgb >> 16) & 0xff;
    const pg = (pRgb >> 8) & 0xff;
    const pb = pRgb & 0xff;
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    if (paint >= 13 && paint <= 24) {
      r = Math.min(255, Math.round(pr * (0.35 + lum * 0.65)));
      g = Math.min(255, Math.round(pg * (0.35 + lum * 0.65)));
      b = Math.min(255, Math.round(pb * (0.35 + lum * 0.65)));
    } else if (paint === 26) {
      r = Math.min(255, Math.round(140 + lum * 115));
      g = Math.min(255, Math.round(140 + lum * 115));
      b = Math.min(255, Math.round(140 + lum * 115));
    } else if (paint === 27) {
      const gray = Math.round(lum * 220);
      r = gray;
      g = gray;
      b = gray;
    } else {
      r = Math.min(255, Math.round(r * 0.35 + pr * lum * 0.65));
      g = Math.min(255, Math.round(g * 0.35 + pg * lum * 0.65));
      b = Math.min(255, Math.round(b * 0.35 + pb * lum * 0.65));
    }
  }

  if (darkened) {
    r = (r * 166) >> 8;
    g = (g * 166) >> 8;
    b = (b * 166) >> 8;
  }

  return packRgba(r, g, b, 255);
}

/**
 * 构建每行的世界背景渐变色（太空 -> 地表天空 -> 地下土层 -> 洞穴岩石 -> 地狱）
 */
export function buildRowBackgroundColors(
  height: number,
  surfaceLayer: number,
  rockLayer: number,
  bg: WldMapPalette["bg"]
): Uint32Array {
  const rowBg = new Uint32Array(height);
  const surf = Math.max(1, Math.min(height, surfaceLayer > 0 ? surfaceLayer : Math.round(height * 0.25)));
  const rock = Math.max(surf + 1, Math.min(height, rockLayer > 0 ? rockLayer : Math.round(height * 0.35)));
  const hellStart = Math.max(rock + 1, height - 200);

  for (let y = 0; y < height; y++) {
    if (y < surf) {
      rowBg[y] = lerpRgb(bg[0], bg[1], y / surf);
    } else if (y < rock) {
      rowBg[y] = lerpRgb(bg[2], bg[3], (y - surf) / (rock - surf));
    } else if (y < hellStart) {
      rowBg[y] = lerpRgb(bg[4], bg[5], (y - rock) / (hellStart - rock));
    } else {
      rowBg[y] = rgbToAbgr(bg[6]);
    }
  }
  return rowBg;
}

/**
 * 获取深度所在层名
 */
export type DepthLayerKey = "space" | "surface" | "underground" | "cavern" | "underworld";

export function getDepthLayerKey(
  y: number,
  height: number,
  surfaceLayer: number,
  rockLayer: number
): DepthLayerKey {
  const surf = surfaceLayer > 0 ? surfaceLayer : Math.round(height * 0.25);
  const rock = rockLayer > 0 ? rockLayer : Math.round(height * 0.35);
  const hellStart = Math.max(rock + 1, height - 200);
  if (y < Math.round(surf * 0.35)) return "space";
  if (y < surf) return "surface";
  if (y < rock) return "underground";
  if (y < hellStart) return "cavern";
  return "underworld";
}

export type MapCellDescription =
  | { kind: "air"; depthKey: DepthLayerKey }
  | { kind: "tile"; id: number; name: string | null; depthKey: DepthLayerKey }
  | { kind: "liquid"; id: number; depthKey: DepthLayerKey }
  | { kind: "wall"; id: number; depthKey: DepthLayerKey }
  | { kind: "unknown"; depthKey: DepthLayerKey };

/**
 * 解码单个像素编码（tileGrid 或 lookupMapCellAt 产出）为结构化类型与层高键名
 */
export function describeMapCell(
  code: number,
  y: number,
  height: number,
  surfaceLayer: number,
  rockLayer: number,
  palette: WldMapPalette
): MapCellDescription {
  const depthKey = getDepthLayerKey(y, height, surfaceLayer, rockLayer);
  if (code === 0) {
    return { kind: "air", depthKey };
  }
  if (code >= 1 && code < 2000) {
    const id = code - 1;
    return {
      kind: "tile",
      id,
      name: palette.tn[String(id)] ?? null,
      depthKey,
    };
  }
  if (code >= 2000 && code <= 2003) {
    return { kind: "liquid", id: code - 2000, depthKey };
  }
  if (code >= 3000) {
    return { kind: "wall", id: code - 3000, depthKey };
  }
  return { kind: "unknown", depthKey };
}

/**
 * 依托列偏移索引在单列内即时查询 (tx, ty) 处的精确图格信息（O(列高) ≈ <0.05ms，无需 40MB tileGrid）
 */
export function lookupMapCellAt(
  sec1Bytes: Uint8Array,
  tfiRaw: Uint8Array,
  colOffsets: Uint32Array,
  colSkips: Uint16Array,
  width: number,
  height: number,
  tx: number,
  ty: number
): MapCellLookupResult | null {
  if (tx < 0 || ty < 0 || tx >= width || ty >= height || tx >= colOffsets.length) {
    return null;
  }

  const tfiCount = tfiRaw.length >= 2 ? tfiRaw[0] | (tfiRaw[1] << 8) : 0;
  const len = sec1Bytes.length;
  let p = colOffsets[tx];
  let skip = tx < colSkips.length ? colSkips[tx] : 0;
  let y = 0;

  while (p < len && y <= ty) {
    const f1 = sec1Bytes[p++];
    let f2 = 0;
    let f3 = 0;
    if (f1 & 1) {
      f2 = sec1Bytes[p++];
      if (f2 & 1) {
        f3 = sec1Bytes[p++];
        if (f3 & 1) {
          p++; // f4
        }
      }
    }

    const hasTile = (f1 & 2) !== 0;
    let tileId = 0;
    let frameX = 0;
    let frameY = 0;
    if (hasTile) {
      if (f1 & 32) {
        tileId = sec1Bytes[p] | (sec1Bytes[p + 1] << 8);
        p += 2;
      } else {
        tileId = sec1Bytes[p++];
      }
      if (tileId < tfiCount && (tfiRaw[2 + (tileId >> 3)] & (1 << (tileId & 7))) !== 0) {
        const rawFx = sec1Bytes[p] | (sec1Bytes[p + 1] << 8);
        const rawFy = sec1Bytes[p + 2] | (sec1Bytes[p + 3] << 8);
        frameX = (rawFx << 16) >> 16;
        frameY = (rawFy << 16) >> 16;
        p += 4;
      }
      if (f3 & 8) p++; // tilePaint
    }

    const hasWall = (f1 & 4) !== 0;
    let wallLo = 0;
    if (hasWall) {
      wallLo = sec1Bytes[p++];
      if (f3 & 16) p++; // wallPaint
    }

    const liqType = (f1 & 24) >> 3;
    if (liqType !== 0) p++; // liquid amount

    let wallHi = 0;
    if (f3 & 64) {
      wallHi = sec1Bytes[p++];
    }
    const wallId = hasWall ? ((wallHi << 8) | wallLo) : 0;

    const rleType = (f1 & 192) >> 6;
    let rle = 0;
    if (rleType === 1) {
      rle = sec1Bytes[p++];
    } else if (rleType === 2) {
      rle = sec1Bytes[p] | (sec1Bytes[p + 1] << 8);
      p += 2;
    }

    const effectiveRun = 1 + rle - skip;
    skip = 0;

    if (effectiveRun > 0 && ty < y + effectiveRun) {
      let liqIdx = -1;
      if (liqType === 1) liqIdx = (f3 & 128) !== 0 ? 3 : 0;
      else if (liqType === 2) liqIdx = 1;
      else if (liqType === 3) liqIdx = 2;

      let cellCode = 0;
      if (hasTile) cellCode = 1 + tileId;
      else if (liqIdx >= 0) cellCode = 2000 + liqIdx;
      else if (hasWall) cellCode = 3000 + wallId;

      return {
        cellCode,
        hasTile,
        tileId,
        frameX,
        frameY,
        hasWall,
        wallId,
        liqIdx,
        actuated: (f3 & 4) !== 0,
      };
    }

    if (effectiveRun > 0) {
      y += effectiveRun;
    }
  }

  return null;
}

/**
 * 流式解码 Section 1（物块区），采用 64 列条带缓冲转置写入消除大地图跨步 Cache Miss，
 * 并可选输出降采样预览图、列偏移索引与全图物块计数。
 */
export function renderWorldMap(
  sec1Bytes: Uint8Array,
  tfiRaw: Uint8Array,
  width: number,
  height: number,
  surfaceLayer: number,
  rockLayer: number,
  palette: WldMapPalette,
  options?: WldMapRenderOptions
): WldMapRenderResult {
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
  const ds = Math.max(1, Math.floor(options?.downsample ?? 1));
  const outW = ds === 1 ? width : Math.ceil(width / ds);
  const outH = ds === 1 ? height : Math.ceil(height / ds);
  const skipTileGrid = Boolean(options?.skipTileGrid) || ds > 1;
  const buildColumnIndex = Boolean(options?.buildColumnIndex);
  const collectCounts = Boolean(options?.collectCounts);

  const outTotal = outW * outH;
  const pixels = new Uint8ClampedArray(outTotal * 4);
  const pix32 = new Uint32Array(pixels.buffer);
  const tileGrid = skipTileGrid ? new Uint16Array(0) : new Uint16Array(width * height);
  const colOffsets = buildColumnIndex ? new Uint32Array(width) : new Uint32Array(0);
  const colSkips = buildColumnIndex ? new Uint16Array(width) : new Uint16Array(0);
  const tileCounts = collectCounts ? new Uint32Array(Math.max(800, palette.t.length)) : new Uint32Array(0);
  const liquidCounts = collectCounts ? new Uint32Array(4) : new Uint32Array(0);
  const wallCounts = collectCounts ? new Uint32Array(Math.max(400, palette.w.length)) : new Uint32Array(0);

  const rowBg = buildRowBackgroundColors(height, surfaceLayer, rockLayer, palette.bg);
  const outRowBg =
    ds === 1
      ? rowBg
      : (() => {
          const arr = new Uint32Array(outH);
          for (let oy = 0; oy < outH; oy++) {
            arr[oy] = rowBg[Math.min(height - 1, oy * ds)];
          }
          return arr;
        })();

  const tileLen = palette.t.length;
  const tileAbgr = new Uint32Array(tileLen);
  for (let i = 0; i < tileLen; i++) {
    tileAbgr[i] = palette.t[i] > 0 ? rgbToAbgr(palette.t[i]) : 0;
  }
  const wallLen = palette.w.length;
  const wallAbgr = new Uint32Array(wallLen);
  for (let i = 0; i < wallLen; i++) {
    wallAbgr[i] = palette.w[i] > 0 ? rgbToAbgr(palette.w[i]) : 0;
  }
  const liqAbgr: [number, number, number, number] = [
    rgbToAbgr(palette.l[0]),
    rgbToAbgr(palette.l[1]),
    rgbToAbgr(palette.l[2]),
    rgbToAbgr(palette.l[3]),
  ];

  // 64 输出列条带缓冲：写步长从 33.6KB 降至 256B，flush 时按行连续 memcpy
  const stripPix = new Uint32Array(STRIP_COLS * outH);
  const stripGrid = skipTileGrid ? null : new Uint16Array(STRIP_COLS * height);
  // 降采样模式下记录每个输出像素已写入的优先级（0=背景, 1=墙, 2=液体, 3=物块），确保薄物块/矿脉不丢失
  const stripPrio = ds > 1 ? new Uint8Array(STRIP_COLS * outH) : null;

  let stripStartOutX = 0;

  const initStripBg = () => {
    if (!stripPrio) return;
    stripPrio.fill(0);
    for (let oy = 0; oy < outH; oy++) {
      stripPix.fill(outRowBg[oy], oy * STRIP_COLS, (oy + 1) * STRIP_COLS);
    }
  };
  initStripBg();

  const flushStrip = (validCols: number) => {
    if (validCols <= 0) return;
    const clampedCols = Math.min(validCols, outW - stripStartOutX);
    if (clampedCols <= 0) return;
    for (let oy = 0; oy < outH; oy++) {
      const srcBase = oy * STRIP_COLS;
      pix32.set(stripPix.subarray(srcBase, srcBase + clampedCols), oy * outW + stripStartOutX);
    }
    if (stripGrid) {
      for (let ry = 0; ry < height; ry++) {
        const srcBase = ry * STRIP_COLS;
        tileGrid.set(stripGrid.subarray(srcBase, srcBase + clampedCols), ry * width + stripStartOutX);
      }
    }
  };

  const tfiCount = tfiRaw.length >= 2 ? tfiRaw[0] | (tfiRaw[1] << 8) : 0;
  const len = sec1Bytes.length;
  let p = 0;
  let x = 0;
  let y = 0;

  while (p < len && x < width) {
    const entryOffset = p;
    const f1 = sec1Bytes[p++];
    let f2 = 0;
    let f3 = 0;
    if (f1 & 1) {
      f2 = sec1Bytes[p++];
      if (f2 & 1) {
        f3 = sec1Bytes[p++];
        if (f3 & 1) {
          p++; // f4
        }
      }
    }

    const hasTile = (f1 & 2) !== 0;
    let tileId = 0;
    let tilePaint = 0;
    if (hasTile) {
      if (f1 & 32) {
        tileId = sec1Bytes[p] | (sec1Bytes[p + 1] << 8);
        p += 2;
      } else {
        tileId = sec1Bytes[p++];
      }
      if (tileId < tfiCount && (tfiRaw[2 + (tileId >> 3)] & (1 << (tileId & 7))) !== 0) {
        p += 4; // frameX, frameY
      }
      if (f3 & 8) {
        tilePaint = sec1Bytes[p++];
      }
    }

    const hasWall = (f1 & 4) !== 0;
    let wallLo = 0;
    let wallPaint = 0;
    if (hasWall) {
      wallLo = sec1Bytes[p++];
      if (f3 & 16) {
        wallPaint = sec1Bytes[p++];
      }
    }

    const liqType = (f1 & 24) >> 3;
    if (liqType !== 0) {
      p++; // liquid amount
    }

    let wallHi = 0;
    if (f3 & 64) {
      wallHi = sec1Bytes[p++];
    }
    const wallId = hasWall ? ((wallHi << 8) | wallLo) : 0;

    const rleType = (f1 & 192) >> 6;
    let rle = 0;
    if (rleType === 1) {
      rle = sec1Bytes[p++];
    } else if (rleType === 2) {
      rle = sec1Bytes[p] | (sec1Bytes[p + 1] << 8);
      p += 2;
    }

    let liqIdx = -1;
    if (liqType === 1) {
      liqIdx = (f3 & 128) !== 0 ? 3 : 0; // Shimmer or Water
    } else if (liqType === 2) {
      liqIdx = 1; // Lava
    } else if (liqType === 3) {
      liqIdx = 2; // Honey
    }

    const totalRun = 1 + rle;
    if (collectCounts) {
      if (hasTile && tileId < tileCounts.length) {
        tileCounts[tileId] += totalRun;
      }
      if (liqIdx >= 0) {
        liquidCounts[liqIdx] += totalRun;
      }
      if (hasWall && wallId > 0 && wallId < wallCounts.length) {
        wallCounts[wallId] += totalRun;
      }
    }

    // 决定渲染颜色、索引编码与降采样优先级
    let fixedAbgr = 0; // 0 表示使用按行渐变背景色
    let cellCode = 0;
    let prio = 0;

    if (hasTile) {
      cellCode = 1 + tileId;
      const baseRgb = tileId < tileLen ? palette.t[tileId] : 0;
      if (baseRgb > 0) {
        prio = 3;
        const actuated = (f3 & 4) !== 0;
        if (tilePaint > 0 || actuated) {
          fixedAbgr = applyPaintAbgr(baseRgb, tilePaint, actuated);
        } else {
          fixedAbgr = tileAbgr[tileId];
        }
      } else if (liqIdx >= 0) {
        prio = 2;
        fixedAbgr = liqAbgr[liqIdx];
      } else if (hasWall) {
        const wRgb = wallId < wallLen ? palette.w[wallId] : 0;
        if (wRgb > 0) {
          prio = 1;
          fixedAbgr = wallPaint > 0 ? applyPaintAbgr(wRgb, wallPaint, false) : wallAbgr[wallId];
        }
      }
    } else if (liqIdx >= 0) {
      cellCode = 2000 + liqIdx;
      prio = 2;
      fixedAbgr = liqAbgr[liqIdx];
    } else if (hasWall) {
      cellCode = 3000 + wallId;
      const wRgb = wallId < wallLen ? palette.w[wallId] : 0;
      if (wRgb > 0) {
        prio = 1;
        fixedAbgr = wallPaint > 0 ? applyPaintAbgr(wRgb, wallPaint, false) : wallAbgr[wallId];
      }
    }

    let remaining = totalRun;
    let consumedInRun = 0;

    if (ds === 1) {
      while (remaining > 0 && x < width) {
        if (y === 0 && buildColumnIndex) {
          colOffsets[x] = entryOffset;
          colSkips[x] = consumedInRun;
        }
        const localX = x - stripStartOutX;
        const take = Math.min(remaining, height - y);
        let offset = y * STRIP_COLS + localX;
        if (fixedAbgr !== 0) {
          if (stripGrid) {
            for (let k = 0; k < take; k++) {
              stripPix[offset] = fixedAbgr;
              stripGrid[offset] = cellCode;
              offset += STRIP_COLS;
            }
          } else {
            for (let k = 0; k < take; k++) {
              stripPix[offset] = fixedAbgr;
              offset += STRIP_COLS;
            }
          }
        } else if (stripGrid) {
          for (let k = 0; k < take; k++) {
            stripPix[offset] = rowBg[y + k];
            stripGrid[offset] = cellCode;
            offset += STRIP_COLS;
          }
        } else {
          for (let k = 0; k < take; k++) {
            stripPix[offset] = rowBg[y + k];
            offset += STRIP_COLS;
          }
        }

        remaining -= take;
        consumedInRun += take;
        y += take;
        if (y === height) {
          y = 0;
          x++;
          if (x - stripStartOutX === STRIP_COLS) {
            flushStrip(STRIP_COLS);
            stripStartOutX = x;
          }
        }
      }
    } else {
      // 降采样渲染：只在 prio > 0 时按优先级覆盖条带像素，极大减少写入量并保留精细矿脉/建筑轮廓
      while (remaining > 0 && x < width) {
        if (y === 0 && buildColumnIndex) {
          colOffsets[x] = entryOffset;
          colSkips[x] = consumedInRun;
        }
        const take = Math.min(remaining, height - y);
        if (fixedAbgr !== 0 && stripPrio) {
          const outX = Math.floor(x / ds);
          const localX = outX - stripStartOutX;
          const oyStart = Math.floor(y / ds);
          const oyEnd = Math.floor((y + take - 1) / ds);
          let offset = oyStart * STRIP_COLS + localX;
          for (let oy = oyStart; oy <= oyEnd; oy++) {
            if (prio >= stripPrio[offset]) {
              stripPrio[offset] = prio;
              stripPix[offset] = fixedAbgr;
            }
            offset += STRIP_COLS;
          }
        }

        remaining -= take;
        consumedInRun += take;
        y += take;
        if (y === height) {
          y = 0;
          x++;
          const nextOutX = Math.floor(x / ds);
          if (nextOutX - stripStartOutX >= STRIP_COLS) {
            flushStrip(STRIP_COLS);
            stripStartOutX = nextOutX;
            initStripBg();
          }
        }
      }
    }
  }

  // 刷出末尾不足 64 列的残留条带
  const lastCols = outW - stripStartOutX;
  if (lastCols > 0) {
    flushStrip(lastCols);
  }

  const t1 = typeof performance !== "undefined" ? performance.now() : Date.now();
  return {
    width: outW,
    height: outH,
    worldWidth: width,
    worldHeight: height,
    downsample: ds,
    pixels,
    tileGrid,
    colOffsets,
    colSkips,
    tileCounts,
    liquidCounts,
    wallCounts,
    renderMs: Math.round(t1 - t0),
  };
}
