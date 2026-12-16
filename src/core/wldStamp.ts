import type { MatchCandidate } from "./pixelArt";
import type { WldChest, WldSign } from "./wldSections";

export interface StampPixelArtOptions {
  originX: number;
  originY: number;
  clearWallsAndLiquids?: boolean;
  clearTransparent?: boolean;
  fullbright?: boolean;
  maxTileId?: number;
  maxWallId?: number;
}

export interface StampPixelArtResult {
  bytes: Uint8Array;
  cellsWritten: number;
  transparentCleared: number;
  skippedOutOfVersion: number;
  modified: boolean;
  stampMs: number;
}

export interface StampOverlapReport {
  chestIndices: number[];
  signIndices: number[];
  outOfVersionCells: number;
  touchesWorldEdgeBorder: boolean;
}

/** 泰拉瑞亚游戏中不可见边界宽度（四周约 41 格） */
export const WORLD_PLAYABLE_BORDER = 42;

function isCandidateInVersion(
  cell: MatchCandidate,
  maxTileId: number,
  maxWallId: number
): boolean {
  if (cell.material.kind === "tile") {
    return cell.material.id >= 0 && cell.material.id <= maxTileId;
  }
  return cell.material.id > 0 && cell.material.id <= maxWallId;
}

function isCellTouched(
  cells: ReadonlyArray<MatchCandidate | null>,
  cols: number,
  rows: number,
  originX: number,
  originY: number,
  wx: number,
  wy: number,
  clearTransparent: boolean,
  maxTileId: number,
  maxWallId: number
): boolean {
  const lx = wx - originX;
  const ly = wy - originY;
  if (lx < 0 || ly < 0 || lx >= cols || ly >= rows) return false;
  const cell = cells[ly * cols + lx];
  if (cell === null) return clearTransparent;
  return isCandidateInVersion(cell, maxTileId, maxWallId);
}

/** 预检像素画落点范围内命中的箱子、标牌与版本越界物块数量 */
export function inspectStampOverlaps(
  cells: ReadonlyArray<MatchCandidate | null>,
  cols: number,
  rows: number,
  originX: number,
  originY: number,
  maxTilesX: number,
  maxTilesY: number,
  tfiRaw: Uint8Array,
  chests: ReadonlyArray<WldChest>,
  signs: ReadonlyArray<WldSign>,
  options?: { clearTransparent?: boolean; maxTileId?: number; maxWallId?: number }
): StampOverlapReport {
  const clearTransparent = Boolean(options?.clearTransparent);
  const tfiCount = tfiRaw.length >= 2 ? tfiRaw[0] | (tfiRaw[1] << 8) : 0;
  const srcMaxTileId = tfiCount > 0 ? tfiCount - 1 : 65535;
  const maxTileId =
    options?.maxTileId !== undefined ? Math.min(srcMaxTileId, options.maxTileId) : srcMaxTileId;
  const maxWallId = options?.maxWallId ?? 65535;

  let outOfVersionCells = 0;
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    if (!c) continue;
    if (!isCandidateInVersion(c, maxTileId, maxWallId)) {
      outOfVersionCells++;
    }
  }

  const chestIndices: number[] = [];
  for (let i = 0; i < chests.length; i++) {
    const ch = chests[i];
    if (
      isCellTouched(cells, cols, rows, originX, originY, ch.x, ch.y, clearTransparent, maxTileId, maxWallId) ||
      isCellTouched(cells, cols, rows, originX, originY, ch.x + 1, ch.y, clearTransparent, maxTileId, maxWallId) ||
      isCellTouched(cells, cols, rows, originX, originY, ch.x, ch.y + 1, clearTransparent, maxTileId, maxWallId) ||
      isCellTouched(cells, cols, rows, originX, originY, ch.x + 1, ch.y + 1, clearTransparent, maxTileId, maxWallId)
    ) {
      chestIndices.push(i);
    }
  }

  const signIndices: number[] = [];
  for (let i = 0; i < signs.length; i++) {
    const s = signs[i];
    if (
      isCellTouched(cells, cols, rows, originX, originY, s.x, s.y, clearTransparent, maxTileId, maxWallId) ||
      isCellTouched(cells, cols, rows, originX, originY, s.x + 1, s.y, clearTransparent, maxTileId, maxWallId) ||
      isCellTouched(cells, cols, rows, originX, originY, s.x, s.y + 1, clearTransparent, maxTileId, maxWallId) ||
      isCellTouched(cells, cols, rows, originX, originY, s.x + 1, s.y + 1, clearTransparent, maxTileId, maxWallId)
    ) {
      signIndices.push(i);
    }
  }

  const touchesWorldEdgeBorder =
    originX < WORLD_PLAYABLE_BORDER ||
    originY < WORLD_PLAYABLE_BORDER ||
    originX + cols > maxTilesX - WORLD_PLAYABLE_BORDER ||
    originY + rows > maxTilesY - WORLD_PLAYABLE_BORDER;

  return {
    chestIndices,
    signIndices,
    outOfVersionCells,
    touchesWorldEdgeBorder,
  };
}

/** 同步移除被像素画覆盖的箱子与标牌记录 */
export function filterContainersAfterStamp(
  chests: ReadonlyArray<WldChest>,
  signs: ReadonlyArray<WldSign>,
  overlap: Pick<StampOverlapReport, "chestIndices" | "signIndices">
): {
  chests: WldChest[];
  signs: WldSign[];
  removedChests: number;
  removedSigns: number;
} {
  const chestDrop = new Set(overlap.chestIndices);
  const signDrop = new Set(overlap.signIndices);

  const keptChests =
    chestDrop.size === 0 ? chests.slice() : chests.filter((_, idx) => !chestDrop.has(idx));
  const keptSigns =
    signDrop.size === 0 ? signs.slice() : signs.filter((_, idx) => !signDrop.has(idx));

  return {
    chests: keptChests,
    signs: keptSigns,
    removedChests: chests.length - keptChests.length,
    removedSigns: signs.length - keptSigns.length,
  };
}

/**
 * 流式重写 Section 1（物块区），将像素画方块/背景墙/油漆直接写入指定矩形区域。
 * 覆盖区之外的列直接整段内存拷贝（零拆包），大地图写入通常仅需 20~60ms。
 */
export function stampPixelArtIntoTilesSection(
  srcBytes: Uint8Array,
  srcTfiRaw: Uint8Array,
  maxTilesX: number,
  maxTilesY: number,
  cells: ReadonlyArray<MatchCandidate | null>,
  cols: number,
  rows: number,
  options: StampPixelArtOptions
): StampPixelArtResult {
  const t0 = performance.now();
  const originX = Math.floor(options.originX);
  const originY = Math.floor(options.originY);
  const clearWallsAndLiquids = options.clearWallsAndLiquids ?? true;
  const clearTransparent = Boolean(options.clearTransparent);
  const fullbright = Boolean(options.fullbright);
  const maxWallId = options.maxWallId ?? 65535;

  if (
    maxTilesX <= 0 ||
    maxTilesY <= 0 ||
    cols <= 0 ||
    rows <= 0 ||
    cells.length < cols * rows ||
    originX >= maxTilesX ||
    originY >= maxTilesY ||
    originX + cols <= 0 ||
    originY + rows <= 0
  ) {
    return {
      bytes: srcBytes,
      cellsWritten: 0,
      transparentCleared: 0,
      skippedOutOfVersion: 0,
      modified: false,
      stampMs: 0,
    };
  }

  const stampX0 = Math.max(0, originX);
  const stampX1 = Math.min(maxTilesX, originX + cols);
  const stampY0 = Math.max(0, originY);
  const stampY1 = Math.min(maxTilesY, originY + rows);

  const tfiCount = srcTfiRaw.length >= 2 ? srcTfiRaw[0] | (srcTfiRaw[1] << 8) : 0;
  const srcMaxTileId = tfiCount > 0 ? tfiCount - 1 : 65535;
  const maxTileId =
    options.maxTileId !== undefined ? Math.min(srcMaxTileId, options.maxTileId) : srcMaxTileId;
  let out = new Uint8Array(Math.max(256, srcBytes.length + cols * rows * 4));
  let p = 0;
  let q = 0;
  const len = srcBytes.length;
  let tileIdx = 0;

  let cellsWritten = 0;
  let transparentCleared = 0;
  let skippedOutOfVersion = 0;

  const ensureCapacity = (need: number) => {
    if (q + need <= out.length) return;
    let nextLen = out.length * 2;
    while (nextLen < q + need) nextLen *= 2;
    const grown = new Uint8Array(nextLen);
    grown.set(out.subarray(0, q));
    out = grown;
  };

  const writeTileRecord = (
    f1Base: number,
    f2Base: number,
    f3Base: number,
    f4Base: number,
    hasTile: boolean,
    tileId: number,
    hasFrame: boolean,
    frameBytesStart: number,
    useZeroFrame: boolean,
    hasTileColor: boolean,
    tileColor: number,
    hasWall: boolean,
    wallId: number,
    hasWallColor: boolean,
    wallColor: number,
    liqType: number,
    liqAmount: number,
    runCount: number
  ) => {
    if (runCount <= 0) return;
    let left = runCount;
    while (left > 0) {
      const chunk = Math.min(left, 65536);
      const rle = chunk - 1;
      const rleType = rle === 0 ? 0 : rle <= 255 ? 1 : 2;

      ensureCapacity(24);

      let f1 = (f1Base & ~(2 | 4 | 24 | 32 | 192)) | (rleType << 6);
      let f2 = f2Base;
      let f3 = f3Base & ~(8 | 16 | 64 | 128);
      let f4 = f4Base & ~1;

      const tileIsHi = hasTile && tileId > 255;
      if (hasTile) {
        f1 |= 2;
        if (tileIsHi) f1 |= 32;
        if (hasTileColor) f3 |= 8;
      }

      const wallIsHi = hasWall && wallId > 255;
      if (hasWall) {
        f1 |= 4;
        if (hasWallColor) f3 |= 16;
        if (wallIsHi) f3 |= 64;
      }

      if (liqType !== 0) {
        f1 |= (liqType & 3) << 3;
        if (f3Base & 128) f3 |= 128;
      }

      if (f4 !== 0) f3 |= 1;
      else f3 &= ~1;

      if (f3 !== 0) f2 |= 1;
      else f2 &= ~1;

      if (f2 !== 0) f1 |= 1;
      else f1 &= ~1;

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

      if (hasTile) {
        if (tileIsHi) {
          out[q++] = tileId & 0xff;
          out[q++] = (tileId >> 8) & 0xff;
        } else {
          out[q++] = tileId & 0xff;
        }
        if (hasFrame) {
          if (useZeroFrame) {
            out[q++] = 0;
            out[q++] = 0;
            out[q++] = 0;
            out[q++] = 0;
          } else {
            out[q++] = srcBytes[frameBytesStart];
            out[q++] = srcBytes[frameBytesStart + 1];
            out[q++] = srcBytes[frameBytesStart + 2];
            out[q++] = srcBytes[frameBytesStart + 3];
          }
        }
        if (hasTileColor) {
          out[q++] = tileColor;
        }
      }

      if (hasWall) {
        out[q++] = wallId & 0xff;
        if (hasWallColor) {
          out[q++] = wallColor;
        }
      }

      if (liqType !== 0) {
        out[q++] = liqAmount;
      }

      if (wallIsHi) {
        out[q++] = (wallId >> 8) & 0xff;
      }

      if (rleType === 1) {
        out[q++] = rle & 0xff;
      } else if (rleType === 2) {
        out[q++] = rle & 0xff;
        out[q++] = (rle >> 8) & 0xff;
      }

      left -= chunk;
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
    let origTileId = 0;
    let origHasFrame = false;
    let origFrameStart = 0;
    let origHasTileColor = false;
    let origTileColor = 0;

    if (origHasTile) {
      if (f1 & 32) {
        origTileId = srcBytes[p] | (srcBytes[p + 1] << 8);
        p += 2;
      } else {
        origTileId = srcBytes[p++];
      }
      if (
        origTileId < tfiCount &&
        (srcTfiRaw[2 + (origTileId >> 3)] & (1 << (origTileId & 7))) !== 0
      ) {
        origHasFrame = true;
        origFrameStart = p;
        p += 4;
      }
      if (f3 & 8) {
        origHasTileColor = true;
        origTileColor = srcBytes[p++];
      }
    }

    const origHasWall = (f1 & 4) !== 0;
    let origWallLo = 0;
    let origHasWallColor = false;
    let origWallColor = 0;
    if (origHasWall) {
      origWallLo = srcBytes[p++];
      if (f3 & 16) {
        origHasWallColor = true;
        origWallColor = srcBytes[p++];
      }
    }

    const origLiqType = (f1 & 24) >> 3;
    let origLiqAmount = 0;
    if (origLiqType !== 0) {
      origLiqAmount = srcBytes[p++];
    }

    let origWallHi = 0;
    if (f3 & 64) {
      origWallHi = srcBytes[p++];
    }
    const origWallId = origHasWall ? ((origWallHi << 8) | origWallLo) : 0;

    const rleType = (f1 & 192) >> 6;
    let rle = 0;
    if (rleType === 1) {
      rle = srcBytes[p++];
    } else if (rleType === 2) {
      rle = srcBytes[p] | (srcBytes[p + 1] << 8);
      p += 2;
    }

    const runCount = 1 + rle;
    const startX = Math.floor(tileIdx / maxTilesY);
    const endIdx = tileIdx + runCount - 1;
    const endX = Math.floor(endIdx / maxTilesY);

    // 1. 整段完全不在像素画 X 区间内：零解析直接拷贝
    if (endX < stampX0 || startX >= stampX1) {
      const sliceLen = p - entryStart;
      ensureCapacity(sliceLen);
      out.set(srcBytes.subarray(entryStart, p), q);
      q += sliceLen;
      tileIdx += runCount;
      continue;
    }

    // 2. 单列内整段完全不在像素画 Y 区间内：零解析直接拷贝
    if (startX === endX) {
      const startY = tileIdx % maxTilesY;
      const endY = startY + runCount - 1;
      if (endY < stampY0 || startY >= stampY1) {
        const sliceLen = p - entryStart;
        ensureCapacity(sliceLen);
        out.set(srcBytes.subarray(entryStart, p), q);
        q += sliceLen;
        tileIdx += runCount;
        continue;
      }
    }

    // 3. 与像素画矩形相交：逐格展开并合并连续未改动片段
    let unchangedPending = 0;
    const flushUnchanged = () => {
      if (unchangedPending <= 0) return;
      writeTileRecord(
        f1,
        f2,
        f3,
        f4,
        origHasTile,
        origTileId,
        origHasFrame,
        origFrameStart,
        false,
        origHasTileColor,
        origTileColor,
        origHasWall,
        origWallId,
        origHasWallColor,
        origWallColor,
        origLiqType,
        origLiqAmount,
        unchangedPending
      );
      unchangedPending = 0;
    };

    for (let k = 0; k < runCount; k++) {
      const cur = tileIdx + k;
      const cx = Math.floor(cur / maxTilesY);
      const cy = cur % maxTilesY;

      if (cx < stampX0 || cx >= stampX1 || cy < stampY0 || cy >= stampY1) {
        unchangedPending++;
        continue;
      }

      const cell = cells[(cy - originY) * cols + (cx - originX)];
      if (cell === null) {
        if (!clearTransparent) {
          unchangedPending++;
          continue;
        }
        flushUnchanged();
        transparentCleared++;
        if (clearWallsAndLiquids) {
          writeTileRecord(0, 0, 0, 0, false, 0, false, 0, false, false, 0, false, 0, false, 0, 0, 0, 1);
        } else {
          writeTileRecord(
            0,
            0,
            f3 & 128,
            f4 & (4 | 16),
            false,
            0,
            false,
            0,
            false,
            false,
            0,
            origHasWall,
            origWallId,
            origHasWallColor,
            origWallColor,
            origLiqType,
            origLiqAmount,
            1
          );
        }
        continue;
      }

      const kind = cell.material.kind;
      const matId = cell.material.id;
      const paint = cell.paintId > 0 && cell.paintId <= 30 ? cell.paintId : 0;

      if (kind === "tile") {
        if (matId < 0 || matId > maxTileId) {
          skippedOutOfVersion++;
          unchangedPending++;
          continue;
        }
        flushUnchanged();
        cellsWritten++;
        const needZeroFrame =
          matId < tfiCount && (srcTfiRaw[2 + (matId >> 3)] & (1 << (matId & 7))) !== 0;

        if (clearWallsAndLiquids) {
          writeTileRecord(
            0,
            0,
            0,
            fullbright ? 8 : 0,
            true,
            matId,
            needZeroFrame,
            0,
            true,
            paint > 0,
            paint,
            false,
            0,
            false,
            0,
            0,
            0,
            1
          );
        } else {
          writeTileRecord(
            0,
            0,
            f3 & 128,
            (f4 & (4 | 16)) | (fullbright ? 8 : 0),
            true,
            matId,
            needZeroFrame,
            0,
            true,
            paint > 0,
            paint,
            origHasWall,
            origWallId,
            origHasWallColor,
            origWallColor,
            origLiqType,
            origLiqAmount,
            1
          );
        }
      } else {
        if (matId <= 0 || matId > maxWallId) {
          skippedOutOfVersion++;
          unchangedPending++;
          continue;
        }
        flushUnchanged();
        cellsWritten++;
        writeTileRecord(
          0,
          0,
          0,
          fullbright ? 16 : 0,
          false,
          0,
          false,
          0,
          false,
          false,
          0,
          true,
          matId,
          paint > 0,
          paint,
          clearWallsAndLiquids ? 0 : origLiqType,
          clearWallsAndLiquids ? 0 : origLiqAmount,
          1
        );
      }
    }

    flushUnchanged();
    tileIdx += runCount;
  }

  if (p !== len) {
    throw new Error(`[TF_ERR:CORE_WLD_TILE_OOB|${p}|${len}]`);
  }

  const modified = cellsWritten > 0 || transparentCleared > 0;
  const t1 = performance.now();
  return {
    bytes: modified ? out.subarray(0, q) : srcBytes,
    cellsWritten,
    transparentCleared,
    skippedOutOfVersion,
    modified,
    stampMs: Math.round(t1 - t0),
  };
}

export interface FindEmptySpotOptions {
  preferX?: number;
  surfaceLayer?: number;
  preferredMargin?: number;
}

export interface EmptySpotResult {
  x: number;
  y: number;
  searchMs: number;
}

/**
 * 流式扫描 Section 1（物块区），在可玩边界内精确寻找一块完全空闲（无方块、无背景墙、无液体）的矩形区域。
 * 优先选择地表/天空层且靠近出生点的区域，并优先留出四周空气边距；若全图均无足够空地则返回 null。
 */
export function findEmptySpotInTilesSection(
  srcBytes: Uint8Array,
  srcTfiRaw: Uint8Array,
  maxTilesX: number,
  maxTilesY: number,
  cols: number,
  rows: number,
  options?: FindEmptySpotOptions
): EmptySpotResult | null {
  const t0 = performance.now();
  const minX = WORLD_PLAYABLE_BORDER;
  const maxX = maxTilesX - WORLD_PLAYABLE_BORDER;
  const minY = WORLD_PLAYABLE_BORDER;
  const maxY = maxTilesY - WORLD_PLAYABLE_BORDER;

  if (
    cols <= 0 ||
    rows <= 0 ||
    maxX - minX < cols ||
    maxY - minY < rows
  ) {
    return null;
  }

  const preferX = options?.preferX ?? Math.floor(maxTilesX / 2);
  const surfaceLayer = options?.surfaceLayer ?? Math.floor(maxTilesY * 0.25);
  const margin = Math.max(0, Math.floor(options?.preferredMargin ?? 2));
  const paddedCols = cols + margin * 2;
  const paddedRows = rows + margin * 2;
  const checkMargin = margin > 0 && maxX - minX >= paddedCols && maxY - minY >= paddedRows;

  // 偏好像素画底边靠近地表上方约 25 格处（天空下半区，方便到达且不贴顶）
  const idealBottomY = Math.max(minY + rows + margin, Math.min(maxY, surfaceLayer - 25));

  const tfiCount = srcTfiRaw.length >= 2 ? srcTfiRaw[0] | (srcTfiRaw[1] << 8) : 0;
  const colOccupied = new Uint8Array(maxTilesY);
  const consecEmptyCols = new Int32Array(maxTilesY);

  let bestMarginX = -1;
  let bestMarginY = -1;
  let bestMarginScore = Infinity;

  let bestExactX = -1;
  let bestExactY = -1;
  let bestExactScore = Infinity;

  const scoreCandidate = (candX: number, candY: number): number => {
    const centerX = candX + cols * 0.5;
    const bottomY = candY + rows;
    const dx = Math.abs(centerX - preferX);
    if (bottomY <= surfaceLayer + 16) {
      // 天空/地表层最优先：离出生点越近、高度越舒适分数越低
      return dx + Math.abs(bottomY - idealBottomY) * 0.6;
    }
    // 地下/洞穴空腔作为兜底：保证只要地表天空有空地就不会下沉
    return 1_000_000 + dx + Math.abs(candY - surfaceLayer) * 1.2;
  };

  const finishColumn = (x: number) => {
    let runExact = 0;
    let runMargin = 0;
    for (let y = minY; y < maxY; y++) {
      const w = colOccupied[y] === 0 ? consecEmptyCols[y] + 1 : 0;
      consecEmptyCols[y] = w;

      if (w >= cols) {
        runExact++;
        if (runExact >= rows) {
          const candX = x - cols + 1;
          const candY = y - rows + 1;
          const s = scoreCandidate(candX, candY);
          if (s < bestExactScore) {
            bestExactScore = s;
            bestExactX = candX;
            bestExactY = candY;
          }
        }
      } else {
        runExact = 0;
      }

      if (checkMargin) {
        if (w >= paddedCols) {
          runMargin++;
          if (runMargin >= paddedRows) {
            const candX = x - paddedCols + 1 + margin;
            const candY = y - paddedRows + 1 + margin;
            const s = scoreCandidate(candX, candY);
            if (s < bestMarginScore) {
              bestMarginScore = s;
              bestMarginX = candX;
              bestMarginY = candY;
            }
          }
        } else {
          runMargin = 0;
        }
      }
    }
  };

  let p = 0;
  const len = srcBytes.length;
  let curX = 0;
  let curY = 0;

  while (p < len && curX < maxX) {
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
    if (hasTile) {
      let tileId: number;
      if (f1 & 32) {
        tileId = srcBytes[p] | (srcBytes[p + 1] << 8);
        p += 2;
      } else {
        tileId = srcBytes[p++];
      }
      if (
        tileId < tfiCount &&
        (srcTfiRaw[2 + (tileId >> 3)] & (1 << (tileId & 7))) !== 0
      ) {
        p += 4;
      }
      if (f3 & 8) {
        p++;
      }
    }

    const hasWall = (f1 & 4) !== 0;
    if (hasWall) {
      p++;
      if (f3 & 16) {
        p++;
      }
    }

    const hasLiquid = (f1 & 24) !== 0;
    if (hasLiquid) {
      p++;
    }

    if (f3 & 64) {
      p++;
    }

    const rleType = (f1 & 192) >> 6;
    let rle = 0;
    if (rleType === 1) {
      rle = srcBytes[p++];
    } else if (rleType === 2) {
      rle = srcBytes[p] | (srcBytes[p + 1] << 8);
      p += 2;
    }

    const occupied = hasTile || hasWall || hasLiquid;
    let rem = 1 + rle;

    while (rem > 0) {
      const colLeft = maxTilesY - curY;
      const take = rem < colLeft ? rem : colLeft;
      if (occupied && curX >= minX && curX < maxX) {
        const y0 = curY < minY ? minY : curY;
        const y1 = curY + take > maxY ? maxY : curY + take;
        if (y0 < y1) {
          colOccupied.fill(1, y0, y1);
        }
      }
      curY += take;
      rem -= take;

      if (curY === maxTilesY) {
        if (curX >= minX && curX < maxX) {
          finishColumn(curX);
        }
        curX++;
        curY = 0;
        if (curX >= maxX) {
          break;
        }
        if (curX >= minX) {
          colOccupied.fill(0, minY, maxY);
        }
      }
    }
  }

  const t1 = performance.now();
  const searchMs = Math.round(t1 - t0);

  if (bestMarginX >= 0) {
    return { x: bestMarginX, y: bestMarginY, searchMs };
  }
  if (bestExactX >= 0) {
    return { x: bestExactX, y: bestExactY, searchMs };
  }
  return null;
}
