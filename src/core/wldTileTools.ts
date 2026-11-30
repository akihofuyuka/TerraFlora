import type { WldSign } from "./wldSections";

export const TOMBSTONE_TILE_ID = 85;
export const SIGN_TILE_IDS = new Set([55, 425, 573]);

export const TOMBSTONE_STYLE_NAMES: ReadonlyArray<string> = [
  "墓碑",
  "墓石碑",
  "墓石",
  "十字墓碑",
  "方尖碑",
  "金十字墓碑",
  "金墓石",
  "金墓石碑",
  "金方尖碑",
  "金墓碑",
  "金石碑",
];

export interface ScannedTombstone {
  key: string;
  x: number;
  y: number;
  style: number;
  styleName: string;
  tileCount: number;
  signIndex: number;
  text: string;
  isDeathMessage: boolean;
}

export interface TombstoneScanResult {
  tombstones: ScannedTombstone[];
  nonTombstoneSignsCount: number;
  orphanSignsCount: number;
}

export type TombstoneClearReason = "clear" | "regex_excluded" | "blank_kept" | "custom_kept";

export interface TombstoneClearEvaluation {
  item: ScannedTombstone;
  isEligible: boolean;
  excludedByRegex: boolean;
  willClear: boolean;
  reason: TombstoneClearReason;
}

const TRAILING_DATE_LINE_PATTERNS: RegExp[] = [
  /^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}$/,
  /^\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}$/,
  /^\d{4}\s*年\s*\d{1,2}\s*月\s*\d{1,2}\s*日$/,
  /^\d{4}\s*년\s*\d{1,2}\s*월\s*\d{1,2}\s*일$/,
  /^(?:[A-Za-z]+\s+\d{1,2},\s*\d{4}|\d{1,2}\s+[A-Za-z]+\s+\d{4})$/,
];

const OFFICIAL_DEATH_PHRASE_PATTERNS: RegExp[] = [
  /(?:被.+?(?:杀死了|撕碎了|摧毁了|压碎了|斩首了|切成两半|蒸发了|烧死了|冰冻了|电死了|融化了|砸死了|刺死了|碾碎了|吞噬了|拍扁了|打死了|击杀了|夺去了生命|终结了|炸死了)|摔死了|从高处坠落|淹死了|窒息而死|没能及时逃脱|试图在岩浆中游泳|变成了一堆肉泥|被自己的爆炸物炸得粉碎|被彻底抹除了|化为灰烬|失血过多|被诅咒夺去了生命|被地狱之火吞噬)/,
  /\b(?:was slain|was murdered|was torn in half|was chopped in half|was decapitated|was eviscerated|was crushed|was flattened|was pulverized|was vaporized|was incinerated|was melted|was electrocuted|was obliterated|was eradicated|was destroyed|fell to (?:their|his|her) death|didn't bounce|tried to swim in lava|drowned|suffocated|was burnt to crisp|forgot how to breathe|lost (?:their|his|her) head|exploded)\b/i,
];

/** 判断墓碑文本是否为泰拉瑞亚原生死亡记录（含 1.4+ 尾行日期或官方中英文死亡文案） */
export function isOfficialDeathMessage(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;

  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length >= 2) {
    const lastLine = lines[lines.length - 1];
    if (TRAILING_DATE_LINE_PATTERNS.some((re) => re.test(lastLine))) {
      return true;
    }
  }

  return OFFICIAL_DEATH_PHRASE_PATTERNS.some((re) => re.test(trimmed));
}

export function compileExcludeRegex(
  pattern: string,
  ignoreCase = true
): { regex: RegExp | null; error: string | null } {
  const trimmed = pattern.trim();
  if (!trimmed) return { regex: null, error: null };
  try {
    return {
      regex: new RegExp(trimmed, ignoreCase ? "i" : ""),
      error: null,
    };
  } catch (err: any) {
    return {
      regex: null,
      error: err?.message || "正则表达式语法无效",
    };
  }
}

export function evaluateTombstoneClearPlan(
  tombstones: ScannedTombstone[],
  opts: { includeNonDeath: boolean; excludeRegex: RegExp | null }
): TombstoneClearEvaluation[] {
  return tombstones.map((item) => {
    const isEligible = opts.includeNonDeath || item.isDeathMessage;
    const excludedByRegex = Boolean(isEligible && opts.excludeRegex && opts.excludeRegex.test(item.text));
    const willClear = isEligible && !excludedByRegex;

    let reason: TombstoneClearReason;
    if (willClear) {
      reason = "clear";
    } else if (excludedByRegex) {
      reason = "regex_excluded";
    } else if (!item.text.trim()) {
      reason = "blank_kept";
    } else {
      reason = "custom_kept";
    }

    return {
      item,
      isEligible,
      excludedByRegex,
      willClear,
      reason,
    };
  });
}

function getFurniture2x2Anchor(cx: number, cy: number, frameX: number, frameY: number) {
  const modX = ((frameX % 36) + 36) % 36;
  const modY = ((frameY % 36) + 36) % 36;
  const dx = Math.floor(modX / 18);
  const dy = Math.floor(modY / 18);
  return {
    ox: cx - dx,
    oy: cy - dy,
    style: frameX >= 0 ? Math.floor(frameX / 36) : 0,
  };
}

/** 扫描 Section 1 中的墓碑图格（TileID 85），并与标牌/墓碑/广播盒文字关联 */
export function scanWorldTombstones(
  srcBytes: Uint8Array,
  srcTfiRaw: Uint8Array,
  maxTilesY: number,
  signs: WldSign[]
): TombstoneScanResult {
  if (maxTilesY <= 0) {
    return { tombstones: [], nonTombstoneSignsCount: 0, orphanSignsCount: signs.length };
  }

  const tfiCount = srcTfiRaw.length >= 2 ? srcTfiRaw[0] | (srcTfiRaw[1] << 8) : 0;
  const tombMap = new Map<string, { x: number; y: number; style: number; tileCount: number }>();
  const signTileOrigins = new Set<string>();

  let p = 0;
  const len = srcBytes.length;
  let tileIdx = 0;

  while (p < len) {
    const f1 = srcBytes[p++];
    let f2 = 0;
    let f3 = 0;
    if (f1 & 1) {
      f2 = srcBytes[p++];
      if (f2 & 1) {
        f3 = srcBytes[p++];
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
        tileId = srcBytes[p] | (srcBytes[p + 1] << 8);
        p += 2;
      } else {
        tileId = srcBytes[p++];
      }
      if (tileId < tfiCount && (srcTfiRaw[2 + (tileId >> 3)] & (1 << (tileId & 7))) !== 0) {
        const rawFx = srcBytes[p] | (srcBytes[p + 1] << 8);
        const rawFy = srcBytes[p + 2] | (srcBytes[p + 3] << 8);
        frameX = (rawFx << 16) >> 16;
        frameY = (rawFy << 16) >> 16;
        p += 4;
      }
      if (f3 & 8) p++; // tileColor
    }

    const hasWall = (f1 & 4) !== 0;
    if (hasWall) {
      p++; // wallLo
      if (f3 & 16) p++; // wallColor
    }
    if (((f1 & 24) >> 3) !== 0) p++; // liquid
    if (f3 & 64) p++; // wallHi

    const rleType = (f1 & 192) >> 6;
    let rle = 0;
    if (rleType === 1) {
      rle = srcBytes[p++];
    } else if (rleType === 2) {
      rle = srcBytes[p] | (srcBytes[p + 1] << 8);
      p += 2;
    }

    const runCount = 1 + rle;
    if (hasTile && (tileId === TOMBSTONE_TILE_ID || SIGN_TILE_IDS.has(tileId))) {
      for (let k = 0; k < runCount; k++) {
        const cur = tileIdx + k;
        const cx = Math.floor(cur / maxTilesY);
        const cy = cur % maxTilesY;
        const { ox, oy, style } = getFurniture2x2Anchor(cx, cy, frameX, frameY);
        const key = `${ox},${oy}`;
        if (tileId === TOMBSTONE_TILE_ID) {
          const prev = tombMap.get(key);
          if (prev) {
            prev.tileCount++;
          } else {
            tombMap.set(key, { x: ox, y: oy, style, tileCount: 1 });
          }
        } else {
          signTileOrigins.add(key);
        }
      }
    }

    tileIdx += runCount;
  }

  const signByCoord = new Map<string, { index: number; text: string }>();
  for (let i = 0; i < signs.length; i++) {
    const s = signs[i];
    const key = `${s.x},${s.y}`;
    if (!signByCoord.has(key)) {
      signByCoord.set(key, { index: i, text: s.text ?? "" });
    }
  }

  const tombstones: ScannedTombstone[] = [];
  for (const [key, t] of tombMap.entries()) {
    const linked = signByCoord.get(key);
    const text = linked ? linked.text : "";
    const styleName = TOMBSTONE_STYLE_NAMES[t.style] ?? `墓碑样式 #${t.style}`;
    tombstones.push({
      key,
      x: t.x,
      y: t.y,
      style: t.style,
      styleName,
      tileCount: t.tileCount,
      signIndex: linked ? linked.index : -1,
      text,
      isDeathMessage: isOfficialDeathMessage(text),
    });
  }

  tombstones.sort((a, b) => (a.x !== b.x ? a.x - b.x : a.y - b.y));

  let nonTombstoneSignsCount = 0;
  let orphanSignsCount = 0;
  for (const s of signs) {
    const key = `${s.x},${s.y}`;
    if (tombMap.has(key)) continue;
    if (signTileOrigins.has(key)) {
      nonTombstoneSignsCount++;
    } else {
      orphanSignsCount++;
    }
  }

  return {
    tombstones,
    nonTombstoneSignsCount,
    orphanSignsCount,
  };
}

/** 从 Section 1 字节流中精准清除指定锚点集合的墓碑物块，完整保留背景墙、液体与电线 */
export function removeTombstonesFromTilesSection(
  srcBytes: Uint8Array,
  srcTfiRaw: Uint8Array,
  maxTilesY: number,
  targetOriginKeys: Set<string>
): {
  bytes: Uint8Array;
  tilesCleared: number;
  modified: boolean;
} {
  if (targetOriginKeys.size === 0 || maxTilesY <= 0) {
    return { bytes: srcBytes, tilesCleared: 0, modified: false };
  }

  const tfiCount = srcTfiRaw.length >= 2 ? srcTfiRaw[0] | (srcTfiRaw[1] << 8) : 0;
  let out = new Uint8Array(Math.max(256, srcBytes.length));
  let p = 0;
  let q = 0;
  const len = srcBytes.length;
  let tileIdx = 0;
  let tilesCleared = 0;

  const ensureCapacity = (need: number) => {
    if (q + need <= out.length) return;
    let nextLen = out.length * 2;
    while (nextLen < q + need) nextLen *= 2;
    const grown = new Uint8Array(nextLen);
    grown.set(out.subarray(0, q));
    out = grown;
  };

  const writeEncodedTile = (
    f1: number,
    f2: number,
    f3: number,
    f4: number,
    keepTile: boolean,
    tileIsHi: boolean,
    tileId: number,
    frameBytesStart: number,
    frameBytesLen: number,
    hasTileColor: boolean,
    tileColor: number,
    hasWall: boolean,
    wallLo: number,
    hasWallColor: boolean,
    wallColor: number,
    liqType: number,
    liqAmount: number,
    wallHi: number,
    rleType: number,
    rle: number
  ) => {
    ensureCapacity(24);
    f4 &= ~1;
    if (f4 === 0) f3 &= ~1;
    else f3 |= 1;

    if (f3 === 0) f2 &= ~1;
    else f2 |= 1;

    if (f2 === 0) f1 &= ~1;
    else f1 |= 1;

    out[q++] = f1;
    if (f1 & 1) {
      out[q++] = f2;
      if (f2 & 1) {
        out[q++] = f3;
        if (f3 & 1) {
          out[q++] = f4;
        }
      }
    }

    if (keepTile) {
      if (tileIsHi) {
        out[q++] = tileId & 0xff;
        out[q++] = (tileId >> 8) & 0xff;
      } else {
        out[q++] = tileId & 0xff;
      }
      if (frameBytesLen > 0) {
        out[q++] = srcBytes[frameBytesStart];
        out[q++] = srcBytes[frameBytesStart + 1];
        out[q++] = srcBytes[frameBytesStart + 2];
        out[q++] = srcBytes[frameBytesStart + 3];
      }
      if (hasTileColor) {
        out[q++] = tileColor;
      }
    }

    if (hasWall) {
      out[q++] = wallLo;
      if (hasWallColor) {
        out[q++] = wallColor;
      }
    }

    if (liqType !== 0) {
      out[q++] = liqAmount;
    }

    if (hasWall && (f3 & 64)) {
      out[q++] = wallHi;
    }

    if (rleType === 1) {
      out[q++] = rle & 0xff;
    } else if (rleType === 2) {
      out[q++] = rle & 0xff;
      out[q++] = (rle >> 8) & 0xff;
    }
  };

  while (p < len) {
    const entryStart = p;
    const f1 = srcBytes[p++];
    let f2 = 0;
    let f3 = 0;
    let f4 = 0;
    if (f1 & 1) {
      f2 = srcBytes[p++];
      if (f2 & 1) {
        f3 = srcBytes[p++];
        if (f3 & 1) {
          f4 = srcBytes[p++];
        }
      }
    }

    const origHasTile = (f1 & 2) !== 0;
    let tileId = 0;
    let tileIsHi = false;
    let frameBytesStart = 0;
    let frameBytesLen = 0;
    let frameX = 0;
    let frameY = 0;
    let hasTileColor = false;
    let tileColor = 0;

    if (origHasTile) {
      tileIsHi = (f1 & 32) !== 0;
      if (tileIsHi) {
        tileId = srcBytes[p] | (srcBytes[p + 1] << 8);
        p += 2;
      } else {
        tileId = srcBytes[p++];
      }
      if (tileId < tfiCount && (srcTfiRaw[2 + (tileId >> 3)] & (1 << (tileId & 7))) !== 0) {
        frameBytesStart = p;
        frameBytesLen = 4;
        const rawFx = srcBytes[p] | (srcBytes[p + 1] << 8);
        const rawFy = srcBytes[p + 2] | (srcBytes[p + 3] << 8);
        frameX = (rawFx << 16) >> 16;
        frameY = (rawFy << 16) >> 16;
        p += 4;
      }
      if (f3 & 8) {
        hasTileColor = true;
        tileColor = srcBytes[p++];
      }
    }

    const hasWall = (f1 & 4) !== 0;
    let wallLo = 0;
    let hasWallColor = false;
    let wallColor = 0;
    if (hasWall) {
      wallLo = srcBytes[p++];
      if (f3 & 16) {
        hasWallColor = true;
        wallColor = srcBytes[p++];
      }
    }

    const liqType = (f1 & 24) >> 3;
    let liqAmount = 0;
    if (liqType !== 0) {
      liqAmount = srcBytes[p++];
    }

    let wallHi = 0;
    if (f3 & 64) {
      wallHi = srcBytes[p++];
    }

    const rleType = (f1 & 192) >> 6;
    let rle = 0;
    if (rleType === 1) {
      rle = srcBytes[p++];
    } else if (rleType === 2) {
      rle = srcBytes[p] | (srcBytes[p + 1] << 8);
      p += 2;
    }

    const runCount = 1 + rle;
    if (!origHasTile || tileId !== TOMBSTONE_TILE_ID) {
      const sliceLen = p - entryStart;
      ensureCapacity(sliceLen);
      out.set(srcBytes.subarray(entryStart, p), q);
      q += sliceLen;
      tileIdx += runCount;
      continue;
    }

    for (let k = 0; k < runCount; k++) {
      const cur = tileIdx + k;
      const cx = Math.floor(cur / maxTilesY);
      const cy = cur % maxTilesY;
      const { ox, oy } = getFurniture2x2Anchor(cx, cy, frameX, frameY);
      const originKey = `${ox},${oy}`;
      if (targetOriginKeys.has(originKey)) {
        tilesCleared++;
        writeEncodedTile(
          f1 & ~(2 | 32 | 192),
          f2 & ~(16 | 32 | 64),
          f3 & ~(4 | 8),
          f4 & ~(2 | 8),
          false,
          false,
          0,
          0,
          0,
          false,
          0,
          hasWall,
          wallLo,
          hasWallColor,
          wallColor,
          liqType,
          liqAmount,
          wallHi,
          0,
          0
        );
      } else {
        writeEncodedTile(
          f1 & ~192,
          f2,
          f3,
          f4,
          true,
          tileIsHi,
          tileId,
          frameBytesStart,
          frameBytesLen,
          hasTileColor,
          tileColor,
          hasWall,
          wallLo,
          hasWallColor,
          wallColor,
          liqType,
          liqAmount,
          wallHi,
          0,
          0
        );
      }
    }

    tileIdx += runCount;
  }

  if (p !== len) {
    throw new Error(`物块区流式解码越界 (${p} !== ${len})`);
  }

  if (tilesCleared === 0) {
    return { bytes: srcBytes, tilesCleared: 0, modified: false };
  }

  return {
    bytes: out.subarray(0, q),
    tilesCleared,
    modified: true,
  };
}

/** 同步移除已清理墓碑对应的 signs 记录，不动普通告示牌/广播盒/其他坐标记录 */
export function filterSignsAfterTombstoneClear(
  signs: WldSign[],
  targetOriginKeys: Set<string>
): { signs: WldSign[]; signsRemoved: number } {
  if (targetOriginKeys.size === 0 || signs.length === 0) {
    return { signs, signsRemoved: 0 };
  }
  const kept: WldSign[] = [];
  let signsRemoved = 0;
  for (const s of signs) {
    if (targetOriginKeys.has(`${s.x},${s.y}`)) {
      signsRemoved++;
    } else {
      kept.push(s);
    }
  }
  return { signs: kept, signsRemoved };
}
