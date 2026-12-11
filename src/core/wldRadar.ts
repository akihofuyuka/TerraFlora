import { INFECTED_TILE_RULES, INFECTED_WALL_RULES, type InfectionBiome } from "./wldTileTools";

export type RadarFrameMatcher =
  | "enchantedSword"
  | "shadowOrb"
  | "crimsonHeart"
  | "demonAltar"
  | "crimsonAltar";

export type RadarTargetSpec =
  | {
      kind: "tile";
      tileIds: number[];
      frameMatcher?: RadarFrameMatcher;
    }
  | {
      kind: "liquid";
      liquidIndex: 0 | 1 | 2 | 3; // 0=水, 1=岩浆, 2=蜂蜜, 3=微光
    }
  | {
      kind: "wall";
      wallIds: number[];
    }
  | {
      kind: "infection";
      biome: InfectionBiome | "allEvil";
      includeWalls?: boolean;
    };

export interface RadarPresetDef {
  id: string;
  label: string;
  category: "landmark" | "ore" | "infection";
  color: string;
  itemId: number;
  bucketSize: number;
  target: RadarTargetSpec;
}

/** 雷达栏默认展示的精简快捷芯片（仅保留最高频刚需：微光湖、世纪之花球茎） */
export const RADAR_PRESETS: ReadonlyArray<RadarPresetDef> = [
  {
    id: "shimmer",
    label: "微光湖",
    category: "landmark",
    color: "#E879F9",
    itemId: 5340,
    bucketSize: 28,
    target: { kind: "liquid", liquidIndex: 3 },
  },
  {
    id: "planteraBulb",
    label: "世纪之花球茎",
    category: "landmark",
    color: "#F472B6",
    itemId: 2109,
    bucketSize: 8,
    target: { kind: "tile", tileIds: [238] },
  },
];

/** 供自定义搜索下拉 & 净化面板联动使用的复合目标（不占用快捷栏位置） */
export const RADAR_SPECIAL_TARGETS: ReadonlyArray<RadarPresetDef> = [
  {
    id: "swordShrine",
    label: "附魔剑冢（精确帧识别）",
    category: "landmark",
    color: "#38BDF8",
    itemId: 989,
    bucketSize: 10,
    target: { kind: "tile", tileIds: [187, 706], frameMatcher: "enchantedSword" },
  },
  {
    id: "corruption",
    label: "腐化残留（全部腐化方块）",
    category: "infection",
    color: "#A855F7",
    itemId: 61,
    bucketSize: 24,
    target: { kind: "infection", biome: "corruption", includeWalls: false },
  },
  {
    id: "crimson",
    label: "猩红残留（全部猩红方块）",
    category: "infection",
    color: "#EF4444",
    itemId: 836,
    bucketSize: 24,
    target: { kind: "infection", biome: "crimson", includeWalls: false },
  },
  {
    id: "hallow",
    label: "神圣残留（全部神圣方块）",
    category: "infection",
    color: "#38BDF8",
    itemId: 409,
    bucketSize: 24,
    target: { kind: "infection", biome: "hallow", includeWalls: false },
  },
];

export function findRadarPresetById(id: string): RadarPresetDef | undefined {
  return (
    RADAR_PRESETS.find((r) => r.id === id) ??
    RADAR_SPECIAL_TARGETS.find((r) => r.id === id)
  );
}

export interface RadarCluster {
  x: number;
  y: number;
  count: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export interface WldRadarScanOptions {
  spawnX?: number;
  spawnY?: number;
  /** 聚类网格大小（默认 16） */
  bucketSize?: number;
  /** 掩码降采样倍率（默认按世界宽度自动取 2 或 4） */
  maskScale?: number;
  /** 最大返回的聚类列表长度（默认 300） */
  maxClusters?: number;
}

export interface WldRadarScanResult {
  totalMatches: number;
  clusters: RadarCluster[];
  clustersTruncated: boolean;
  maskScale: number;
  maskWidth: number;
  maskHeight: number;
  /** 1=命中, 0=未命中（行优先，尺寸 maskWidth * maskHeight） */
  mask: Uint8Array;
  scanMs: number;
}

interface BucketAcc {
  bx: number;
  by: number;
  sumX: number;
  sumY: number;
  count: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

function buildLookupFlags(ids: number[], maxLen: number): Uint8Array {
  let cap = maxLen;
  for (const id of ids) {
    if (id + 1 > cap) cap = id + 1;
  }
  const flags = new Uint8Array(cap);
  for (const id of ids) {
    if (id >= 0) flags[id] = 1;
  }
  return flags;
}

function matchFrame(matcher: RadarFrameMatcher, tileId: number, frameX: number, frameY: number): boolean {
  switch (matcher) {
    case "enchantedSword":
      // 1.4.5+ 回声剑冢 (706) 全部匹配；TileID 187 (LargePiles2) 风格 17 为石中剑 (frameX 918..971, frameY 0..35)
      if (tileId === 706) return true;
      return tileId === 187 && frameX >= 918 && frameX < 972 && frameY >= 0 && frameY < 36;
    case "shadowOrb":
      return tileId === 31 && frameX < 36;
    case "crimsonHeart":
      return tileId === 31 && frameX >= 36;
    case "demonAltar":
      return tileId === 26 && frameX < 54;
    case "crimsonAltar":
      return tileId === 26 && frameX >= 54;
    default:
      return true;
  }
}

/**
 * 流式扫描 Section 1 执行自定义物块/液体/背景墙/邪恶残留雷达。
 * 不分配像素缓冲或 tileGrid，大地图通常耗时 25~50ms，输出轻量高亮掩码 + 邻接合并后的精准点位簇。
 */
export function scanWorldRadar(
  sec1Bytes: Uint8Array,
  tfiRaw: Uint8Array,
  width: number,
  height: number,
  target: RadarTargetSpec,
  options?: WldRadarScanOptions
): WldRadarScanResult {
  const t0 = performance.now();
  const bucketSize = Math.max(4, Math.floor(options?.bucketSize ?? 16));
  const maxClusters = Math.max(10, Math.floor(options?.maxClusters ?? 300));
  const maskScale = Math.max(
    1,
    Math.floor(options?.maskScale ?? (width >= 6000 ? 4 : width >= 3000 ? 2 : 1))
  );
  const maskWidth = Math.max(1, Math.ceil(width / maskScale));
  const maskHeight = Math.max(1, Math.ceil(height / maskScale));
  const mask = new Uint8Array(maskWidth * maskHeight);

  if (width <= 0 || height <= 0 || sec1Bytes.length === 0) {
    return {
      totalMatches: 0,
      clusters: [],
      clustersTruncated: false,
      maskScale,
      maskWidth,
      maskHeight,
      mask,
      scanMs: 0,
    };
  }

  let tileFlags: Uint8Array | null = null;
  let wallFlags: Uint8Array | null = null;
  let wantLiquid = -1;
  let frameMatcher: RadarFrameMatcher | undefined;

  if (target.kind === "tile") {
    tileFlags = buildLookupFlags(target.tileIds, 800);
    frameMatcher = target.frameMatcher;
  } else if (target.kind === "liquid") {
    wantLiquid = target.liquidIndex;
  } else if (target.kind === "wall") {
    wallFlags = buildLookupFlags(target.wallIds, 400);
  } else if (target.kind === "infection") {
    const tIds: number[] = [];
    for (const [id, rule] of INFECTED_TILE_RULES.entries()) {
      if (
        target.biome === rule.biome ||
        (target.biome === "allEvil" && (rule.biome === "corruption" || rule.biome === "crimson"))
      ) {
        tIds.push(id);
      }
    }
    tileFlags = buildLookupFlags(tIds, 800);
    if (target.includeWalls) {
      const wIds: number[] = [];
      for (const [id, rule] of INFECTED_WALL_RULES.entries()) {
        if (
          target.biome === rule.biome ||
          (target.biome === "allEvil" && (rule.biome === "corruption" || rule.biome === "crimson"))
        ) {
          wIds.push(id);
        }
      }
      wallFlags = buildLookupFlags(wIds, 400);
    }
  }

  const bucketGridW = Math.ceil(width / bucketSize);
  const MAX_RAW_BUCKETS = 2500;
  const buckets = new Map<number, BucketAcc>();
  let bucketsOverflowed = false;
  let totalMatches = 0;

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
        if (frameMatcher && tileFlags && tileId < tileFlags.length && tileFlags[tileId]) {
          const rawFx = sec1Bytes[p] | (sec1Bytes[p + 1] << 8);
          const rawFy = sec1Bytes[p + 2] | (sec1Bytes[p + 3] << 8);
          frameX = (rawFx << 16) >> 16;
          frameY = (rawFy << 16) >> 16;
        }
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

    let matched = false;
    if (tileFlags && hasTile && tileId < tileFlags.length && tileFlags[tileId]) {
      matched = frameMatcher ? matchFrame(frameMatcher, tileId, frameX, frameY) : true;
    }
    if (!matched && wallFlags && hasWall && wallId < wallFlags.length && wallFlags[wallId]) {
      matched = true;
    }
    if (!matched && wantLiquid >= 0 && liqType !== 0) {
      let liqIdx = -1;
      if (liqType === 1) liqIdx = (f3 & 128) !== 0 ? 3 : 0;
      else if (liqType === 2) liqIdx = 1;
      else if (liqType === 3) liqIdx = 2;
      if (liqIdx === wantLiquid) matched = true;
    }

    let remaining = 1 + rle;
    if (!matched) {
      // 快速跳过整段未命中 RLE
      const nextY = y + remaining;
      if (nextY < height) {
        y = nextY;
      } else {
        const total = x * height + nextY;
        x = Math.floor(total / height);
        y = total % height;
      }
      continue;
    }

    while (remaining > 0 && x < width) {
      const take = Math.min(remaining, height - y);
      totalMatches += take;

      // 1. 写入降采样掩码
      const mx = Math.floor(x / maskScale);
      const myStart = Math.floor(y / maskScale);
      const myEnd = Math.floor((y + take - 1) / maskScale);
      let mOff = myStart * maskWidth + mx;
      for (let my = myStart; my <= myEnd; my++) {
        mask[mOff] = 1;
        mOff += maskWidth;
      }

      // 2. 写入稀疏聚类桶（达到上限后停止新增桶，避免搜“石块”等海量物块浪费内存）
      const bx = Math.floor(x / bucketSize);
      let curY = y;
      const segEndY = y + take;
      while (curY < segEndY) {
        const by = Math.floor(curY / bucketSize);
        const nextBoundary = Math.min(segEndY, (by + 1) * bucketSize);
        const cnt = nextBoundary - curY;
        const bKey = by * bucketGridW + bx;
        const acc = buckets.get(bKey);
        if (acc) {
          acc.count += cnt;
          acc.sumX += x * cnt;
          // 等差数列求和: curY + (curY+1) + ... + (nextBoundary-1)
          acc.sumY += ((curY + nextBoundary - 1) * cnt) / 2;
          if (x < acc.minX) acc.minX = x;
          if (x > acc.maxX) acc.maxX = x;
          if (curY < acc.minY) acc.minY = curY;
          if (nextBoundary - 1 > acc.maxY) acc.maxY = nextBoundary - 1;
        } else if (!bucketsOverflowed) {
          if (buckets.size >= MAX_RAW_BUCKETS) {
            bucketsOverflowed = true;
          } else {
            buckets.set(bKey, {
              bx,
              by,
              sumX: x * cnt,
              sumY: ((curY + nextBoundary - 1) * cnt) / 2,
              count: cnt,
              minX: x,
              maxX: x,
              minY: curY,
              maxY: nextBoundary - 1,
            });
          }
        }
        curY = nextBoundary;
      }

      remaining -= take;
      y += take;
      if (y === height) {
        y = 0;
        x++;
      }
    }
  }

  // 8 邻域合并相邻稀疏桶，使跨越网格线的单个物件/微光湖合并为 1 个干净点位
  const visited = new Set<number>();
  const clusters: RadarCluster[] = [];

  for (const [startKey, startBucket] of buckets.entries()) {
    if (visited.has(startKey)) continue;
    visited.add(startKey);
    const queue: BucketAcc[] = [startBucket];
    let sumX = 0;
    let sumY = 0;
    let count = 0;
    let minX = startBucket.minX;
    let maxX = startBucket.maxX;
    let minY = startBucket.minY;
    let maxY = startBucket.maxY;

    for (let head = 0; head < queue.length; head++) {
      const cur = queue[head];
      sumX += cur.sumX;
      sumY += cur.sumY;
      count += cur.count;
      if (cur.minX < minX) minX = cur.minX;
      if (cur.maxX > maxX) maxX = cur.maxX;
      if (cur.minY < minY) minY = cur.minY;
      if (cur.maxY > maxY) maxY = cur.maxY;

      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nbx = cur.bx + dx;
          const nby = cur.by + dy;
          if (nbx < 0 || nby < 0 || nbx >= bucketGridW) continue;
          const nKey = nby * bucketGridW + nbx;
          if (visited.has(nKey)) continue;
          const neighbor = buckets.get(nKey);
          if (neighbor) {
            visited.add(nKey);
            queue.push(neighbor);
          }
        }
      }
    }

    clusters.push({
      x: Math.round(sumX / count),
      y: Math.round(sumY / count),
      count,
      minX,
      maxX,
      minY,
      maxY,
    });
  }

  const refX = options?.spawnX ?? Math.floor(width / 2);
  const refY = options?.spawnY ?? Math.floor(height / 3);
  clusters.sort((a, b) => {
    const da = (a.x - refX) * (a.x - refX) + (a.y - refY) * (a.y - refY);
    const db = (b.x - refX) * (b.x - refX) + (b.y - refY) * (b.y - refY);
    return da - db;
  });

  const clustersTruncated = bucketsOverflowed || clusters.length > maxClusters;
  const trimmedClusters = clusters.length > maxClusters ? clusters.slice(0, maxClusters) : clusters;

  const t1 = performance.now();
  return {
    totalMatches,
    clusters: trimmedClusters,
    clustersTruncated,
    maskScale,
    maskWidth,
    maskHeight,
    mask,
    scanMs: Math.round(t1 - t0),
  };
}
