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

export interface WldMapRenderResult {
  width: number;
  height: number;
  pixels: Uint8ClampedArray;
  tileGrid: Uint16Array;
  renderMs: number;
}

export const LIQUID_NAMES = ["水", "岩浆", "蜂蜜", "微光"] as const;

const IS_LITTLE_ENDIAN = new Uint8Array(new Uint32Array([0x04030201]).buffer)[0] === 0x01;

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
export function getDepthLayerLabel(
  y: number,
  height: number,
  surfaceLayer: number,
  rockLayer: number
): string {
  const surf = surfaceLayer > 0 ? surfaceLayer : Math.round(height * 0.25);
  const rock = rockLayer > 0 ? rockLayer : Math.round(height * 0.35);
  const hellStart = Math.max(rock + 1, height - 200);
  if (y < Math.round(surf * 0.35)) return "太空";
  if (y < surf) return "地表";
  if (y < rock) return "地下";
  if (y < hellStart) return "洞穴";
  return "地狱";
}

/**
 * 解码单个像素编码（tileGrid[y * width + x]）为中文名称与层高描述
 */
export function describeMapCell(
  code: number,
  y: number,
  height: number,
  surfaceLayer: number,
  rockLayer: number,
  palette: WldMapPalette
): { name: string; depthLabel: string } {
  const depthLabel = getDepthLayerLabel(y, height, surfaceLayer, rockLayer);
  if (code === 0) {
    return { name: "空气", depthLabel };
  }
  if (code >= 1 && code < 2000) {
    const tid = code - 1;
    return {
      name: palette.tn[String(tid)] || `物块 #${tid}`,
      depthLabel,
    };
  }
  if (code >= 2000 && code <= 2003) {
    return {
      name: LIQUID_NAMES[code - 2000] || "液体",
      depthLabel,
    };
  }
  if (code >= 3000) {
    return {
      name: `背景墙 #${code - 3000}`,
      depthLabel,
    };
  }
  return { name: "未知", depthLabel };
}

/**
 * 流式解码 Section 1（物块区），输出与游戏小地图配色一致的全图 RGBA 像素与紧凑图格索引
 */
export function renderWorldMap(
  sec1Bytes: Uint8Array,
  tfiRaw: Uint8Array,
  width: number,
  height: number,
  surfaceLayer: number,
  rockLayer: number,
  palette: WldMapPalette,
  options?: { skipTileGrid?: boolean }
): WldMapRenderResult {
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
  const skipTileGrid = Boolean(options?.skipTileGrid);
  const total = width * height;
  const pixels = new Uint8ClampedArray(total * 4);
  const pix32 = new Uint32Array(pixels.buffer);
  const tileGrid = skipTileGrid ? new Uint16Array(0) : new Uint16Array(total);

  const rowBg = buildRowBackgroundColors(height, surfaceLayer, rockLayer, palette.bg);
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

  const tfiCount = tfiRaw.length >= 2 ? tfiRaw[0] | (tfiRaw[1] << 8) : 0;
  const len = sec1Bytes.length;
  let p = 0;
  let x = 0;
  let y = 0;

  while (p < len && x < width) {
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

    // 决定渲染颜色与索引编码
    let fixedAbgr = 0; // 0 表示使用按行渐变背景色
    let cellCode = 0;

    if (hasTile) {
      cellCode = 1 + tileId;
      const baseRgb = tileId < tileLen ? palette.t[tileId] : 0;
      if (baseRgb > 0) {
        const actuated = (f3 & 4) !== 0;
        if (tilePaint > 0 || actuated) {
          fixedAbgr = applyPaintAbgr(baseRgb, tilePaint, actuated);
        } else {
          fixedAbgr = tileAbgr[tileId];
        }
      } else if (liqIdx >= 0) {
        fixedAbgr = liqAbgr[liqIdx];
      } else if (hasWall) {
        const wRgb = wallId < wallLen ? palette.w[wallId] : 0;
        if (wRgb > 0) {
          fixedAbgr = wallPaint > 0 ? applyPaintAbgr(wRgb, wallPaint, false) : wallAbgr[wallId];
        }
      }
    } else if (liqIdx >= 0) {
      cellCode = 2000 + liqIdx;
      fixedAbgr = liqAbgr[liqIdx];
    } else if (hasWall) {
      cellCode = 3000 + wallId;
      const wRgb = wallId < wallLen ? palette.w[wallId] : 0;
      if (wRgb > 0) {
        fixedAbgr = wallPaint > 0 ? applyPaintAbgr(wRgb, wallPaint, false) : wallAbgr[wallId];
      }
    }

    let remaining = 1 + rle;
    if (fixedAbgr !== 0) {
      while (remaining > 0 && x < width) {
        const take = Math.min(remaining, height - y);
        let offset = y * width + x;
        if (skipTileGrid) {
          for (let k = 0; k < take; k++) {
            pix32[offset] = fixedAbgr;
            offset += width;
          }
        } else {
          for (let k = 0; k < take; k++) {
            pix32[offset] = fixedAbgr;
            tileGrid[offset] = cellCode;
            offset += width;
          }
        }
        remaining -= take;
        y += take;
        if (y === height) {
          y = 0;
          x++;
        }
      }
    } else {
      while (remaining > 0 && x < width) {
        const take = Math.min(remaining, height - y);
        let offset = y * width + x;
        if (skipTileGrid) {
          for (let k = 0; k < take; k++) {
            pix32[offset] = rowBg[y + k];
            offset += width;
          }
        } else {
          for (let k = 0; k < take; k++) {
            pix32[offset] = rowBg[y + k];
            tileGrid[offset] = cellCode;
            offset += width;
          }
        }
        remaining -= take;
        y += take;
        if (y === height) {
          y = 0;
          x++;
        }
      }
    }
  }

  const t1 = typeof performance !== "undefined" ? performance.now() : Date.now();
  return {
    width,
    height,
    pixels,
    tileGrid,
    renderMs: Math.round(t1 - t0),
  };
}
