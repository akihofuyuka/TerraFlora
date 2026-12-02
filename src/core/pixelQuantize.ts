/*! @license AGPL-3.0 | Author: akihofuyuka */

import {
  rgbToLab,
  type MatchAlgorithm,
  type MatchCandidate,
  type PixelArtColorIndex,
  type RgbTuple,
} from './pixelArt';

export function candidateBomKey(candidate: MatchCandidate): string {
  return `${candidate.material.kind}:${candidate.material.id}:${candidate.paintId}`;
}

/**
 * 将全图非透明、非锁定像素聚合到 Lab/RGB 直方图并聚为 <= maxColors 个代表色，
 * 确定性地映射到当前材料池中最接近的泰拉材料组合并去重补齐。
 */
export function quantizeTerrariaPalette(
  workRgb: Float32Array,
  origRgbInt: Int32Array,
  isTransparent: Uint8Array,
  totalCells: number,
  overrideByRgbInt: Map<number, { candidate: MatchCandidate; rgb: RgbTuple }>,
  index: PixelArtColorIndex,
  algorithm: MatchAlgorithm,
  maxColors: number
): MatchCandidate[] {
  if (totalCells === 0 || index.size === 0) return [];

  const bins5 = 32768;
  const counts5 = new Uint32Array(bins5);
  const sumR5 = new Float64Array(bins5);
  const sumG5 = new Float64Array(bins5);
  const sumB5 = new Float64Array(bins5);
  const used5: number[] = [];

  for (let i = 0; i < totalCells; i++) {
    if (isTransparent[i]) continue;
    if (overrideByRgbInt.size > 0 && overrideByRgbInt.has(origRgbInt[i])) continue;

    const d = i * 3;
    const r = Math.max(0, Math.min(255, Math.round(workRgb[d])));
    const g = Math.max(0, Math.min(255, Math.round(workRgb[d + 1])));
    const b = Math.max(0, Math.min(255, Math.round(workRgb[d + 2])));
    const bin = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    if (counts5[bin] === 0) {
      used5.push(bin);
    }
    counts5[bin]++;
    sumR5[bin] += r;
    sumG5[bin] += g;
    sumB5[bin] += b;
  }

  if (used5.length === 0) return [];

  // 色桶过多时归并到 4-bit RGB（最多 4096 桶），保证聚类耗时恒定在毫秒级
  let activeBins: number[] = used5;
  let activeCounts: Uint32Array = counts5;
  let activeSumR: Float64Array = sumR5;
  let activeSumG: Float64Array = sumG5;
  let activeSumB: Float64Array = sumB5;

  if (used5.length > 4096) {
    const bins4 = 4096;
    const counts4 = new Uint32Array(bins4);
    const sumR4 = new Float64Array(bins4);
    const sumG4 = new Float64Array(bins4);
    const sumB4 = new Float64Array(bins4);
    const used4: number[] = [];

    for (let u = 0; u < used5.length; u++) {
      const b5 = used5[u];
      const r4 = (b5 >> 11) & 0xf;
      const g4 = (b5 >> 6) & 0xf;
      const b4 = (b5 >> 1) & 0xf;
      const b4Idx = (r4 << 8) | (g4 << 4) | b4;
      if (counts4[b4Idx] === 0) {
        used4.push(b4Idx);
      }
      counts4[b4Idx] += counts5[b5];
      sumR4[b4Idx] += sumR5[b5];
      sumG4[b4Idx] += sumG5[b5];
      sumB4[b4Idx] += sumB5[b5];
    }

    activeBins = used4;
    activeCounts = counts4;
    activeSumR = sumR4;
    activeSumG = sumG4;
    activeSumB = sumB4;
  }

  const bucketCount = activeBins.length;
  const b0 = new Float32Array(bucketCount);
  const b1 = new Float32Array(bucketCount);
  const b2 = new Float32Array(bucketCount);
  const bWeight = new Float32Array(bucketCount);
  const useLab = algorithm === 'lab';

  let maxCount = 0;
  let seedBucket = 0;

  for (let i = 0; i < bucketCount; i++) {
    const bin = activeBins[i];
    const cnt = activeCounts[bin];
    const mr = activeSumR[bin] / cnt;
    const mg = activeSumG[bin] / cnt;
    const mb = activeSumB[bin] / cnt;
    if (useLab) {
      const lab = rgbToLab([mr, mg, mb]);
      b0[i] = lab[0];
      b1[i] = lab[1];
      b2[i] = lab[2];
    } else {
      b0[i] = mr;
      b1[i] = mg;
      b2[i] = mb;
    }
    // 次线性权重：避免大面积背景吞掉眼睛、高光等小面积高对比色
    bWeight[i] = Math.pow(cnt, 0.55);
    if (cnt > maxCount) {
      maxCount = cnt;
      seedBucket = i;
    }
  }

  const targetK = Math.min(Math.max(2, Math.floor(maxColors)), bucketCount, index.size);
  let c0: Float32Array;
  let c1: Float32Array;
  let c2: Float32Array;

  if (bucketCount <= targetK) {
    c0 = b0;
    c1 = b1;
    c2 = b2;
  } else {
    c0 = new Float32Array(targetK);
    c1 = new Float32Array(targetK);
    c2 = new Float32Array(targetK);

    c0[0] = b0[seedBucket];
    c1[0] = b1[seedBucket];
    c2[0] = b2[seedBucket];

    const minDistSq = new Float32Array(bucketCount);
    for (let i = 0; i < bucketCount; i++) {
      const d0 = b0[i] - c0[0];
      const d1 = b1[i] - c1[0];
      const d2 = b2[i] - c2[0];
      minDistSq[i] = d0 * d0 + d1 * d1 + d2 * d2;
    }

    for (let k = 1; k < targetK; k++) {
      let bestIdx = 0;
      let bestScore = -1;
      for (let i = 0; i < bucketCount; i++) {
        const score = minDistSq[i] * bWeight[i];
        if (score > bestScore) {
          bestScore = score;
          bestIdx = i;
        }
      }
      const p0 = b0[bestIdx];
      const p1 = b1[bestIdx];
      const p2 = b2[bestIdx];
      c0[k] = p0;
      c1[k] = p1;
      c2[k] = p2;

      for (let i = 0; i < bucketCount; i++) {
        const d0 = b0[i] - p0;
        const d1 = b1[i] - p1;
        const d2 = b2[i] - p2;
        const distSq = d0 * d0 + d1 * d1 + d2 * d2;
        if (distSq < minDistSq[i]) {
          minDistSq[i] = distSq;
        }
      }
    }

    const assign = new Int32Array(bucketCount).fill(-1);
    const accW = new Float64Array(targetK);
    const acc0 = new Float64Array(targetK);
    const acc1 = new Float64Array(targetK);
    const acc2 = new Float64Array(targetK);

    for (let iter = 0; iter < 8; iter++) {
      let changed = false;
      accW.fill(0);
      acc0.fill(0);
      acc1.fill(0);
      acc2.fill(0);

      for (let i = 0; i < bucketCount; i++) {
        const p0 = b0[i];
        const p1 = b1[i];
        const p2 = b2[i];
        let bestCluster = 0;
        let bestDist = Infinity;
        for (let k = 0; k < targetK; k++) {
          const d0 = p0 - c0[k];
          const d1 = p1 - c1[k];
          const d2 = p2 - c2[k];
          const dSq = d0 * d0 + d1 * d1 + d2 * d2;
          if (dSq < bestDist) {
            bestDist = dSq;
            bestCluster = k;
          }
        }
        if (assign[i] !== bestCluster) {
          assign[i] = bestCluster;
          changed = true;
        }
        const w = bWeight[i];
        accW[bestCluster] += w;
        acc0[bestCluster] += p0 * w;
        acc1[bestCluster] += p1 * w;
        acc2[bestCluster] += p2 * w;
      }

      for (let k = 0; k < targetK; k++) {
        const w = accW[k];
        if (w > 0) {
          c0[k] = acc0[k] / w;
          c1[k] = acc1[k] / w;
          c2[k] = acc2[k] / w;
        }
      }

      if (!changed) break;
    }
  }

  const selected: MatchCandidate[] = [];
  const selectedPts: Array<[number, number, number]> = [];
  const seenKeys = new Set<string>();

  const tryAddCandidate = (hit: { candidate: MatchCandidate; rgb: RgbTuple } | null): [number, number, number] | null => {
    if (!hit) return null;
    const key = candidateBomKey(hit.candidate);
    if (seenKeys.has(key)) return null;
    seenKeys.add(key);
    selected.push(hit.candidate);
    const pt: [number, number, number] = useLab ? rgbToLab(hit.rgb) : hit.rgb;
    selectedPts.push(pt);
    return pt;
  };

  for (let k = 0; k < c0.length; k++) {
    tryAddCandidate(index.findClosestPoint(c0[k], c1[k], c2[k]));
  }

  // 多中心碰撞到同一种泰拉材料时，按最大加权残差从色桶补齐到 targetK
  if (selected.length < targetK && selectedPts.length > 0) {
    const resDistSq = new Float32Array(bucketCount);
    for (let i = 0; i < bucketCount; i++) {
      const p0 = b0[i];
      const p1 = b1[i];
      const p2 = b2[i];
      let minD = Infinity;
      for (let s = 0; s < selectedPts.length; s++) {
        const sp = selectedPts[s];
        const d0 = p0 - sp[0];
        const d1 = p1 - sp[1];
        const d2 = p2 - sp[2];
        const dSq = d0 * d0 + d1 * d1 + d2 * d2;
        if (dSq < minD) minD = dSq;
      }
      resDistSq[i] = minD;
    }

    const tried = new Uint8Array(bucketCount);
    const maxPicks = Math.min(bucketCount, targetK * 4);
    for (let pick = 0; pick < maxPicks && selected.length < targetK; pick++) {
      let bestIdx = -1;
      let bestScore = -1;
      for (let i = 0; i < bucketCount; i++) {
        if (tried[i]) continue;
        const score = resDistSq[i] * bWeight[i];
        if (score > bestScore) {
          bestScore = score;
          bestIdx = i;
        }
      }
      if (bestIdx < 0) break;
      tried[bestIdx] = 1;

      const addedPt = tryAddCandidate(index.findClosestPoint(b0[bestIdx], b1[bestIdx], b2[bestIdx]));
      if (addedPt) {
        const [a0, a1, a2] = addedPt;
        for (let i = 0; i < bucketCount; i++) {
          const d0 = b0[i] - a0;
          const d1 = b1[i] - a1;
          const d2 = b2[i] - a2;
          const dSq = d0 * d0 + d1 * d1 + d2 * d2;
          if (dSq < resDistSq[i]) {
            resDistSq[i] = dSq;
          }
        }
      }
    }
  }

  return selected;
}

/**
 * 去除 8 邻域孤立的 1×1 单格杂点（保留 45° 斜线等连续像素，且不修改锁定映射格）。
 * 仅当正交 4 邻域中出现 >=2 次且严格占优的邻色时同化，平局不改。
 */
export function despeckleCells(
  cells: Array<MatchCandidate | null>,
  isLocked: Uint8Array,
  columns: number,
  rows: number
): void {
  if (columns <= 0 || rows <= 0) return;
  const orig = cells.slice();

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < columns; col++) {
      const idx = row * columns + col;
      const me = orig[idx];
      if (!me || isLocked[idx]) continue;

      const myKey = candidateBomKey(me);
      let hasSameNeighbor = false;
      for (let dr = -1; dr <= 1 && !hasSameNeighbor; dr++) {
        const nr = row + dr;
        if (nr < 0 || nr >= rows) continue;
        for (let dc = -1; dc <= 1; dc++) {
          if (dr === 0 && dc === 0) continue;
          const nc = col + dc;
          if (nc < 0 || nc >= columns) continue;
          const nb = orig[nr * columns + nc];
          if (nb && candidateBomKey(nb) === myKey) {
            hasSameNeighbor = true;
            break;
          }
        }
      }
      if (hasSameNeighbor) continue;

      const ortho: Array<{ cand: MatchCandidate; key: string; count: number }> = [];
      const checkOrtho = (nr: number, nc: number) => {
        if (nr < 0 || nr >= rows || nc < 0 || nc >= columns) return;
        const nb = orig[nr * columns + nc];
        if (!nb) return;
        const key = candidateBomKey(nb);
        for (let i = 0; i < ortho.length; i++) {
          if (ortho[i].key === key) {
            ortho[i].count++;
            return;
          }
        }
        ortho.push({ cand: nb, key, count: 1 });
      };

      checkOrtho(row - 1, col);
      checkOrtho(row + 1, col);
      checkOrtho(row, col - 1);
      checkOrtho(row, col + 1);

      if (ortho.length === 0) continue;
      let top1Count = 0;
      let top2Count = 0;
      let top1Cand: MatchCandidate | null = null;
      for (let i = 0; i < ortho.length; i++) {
        const cnt = ortho[i].count;
        if (cnt > top1Count) {
          top2Count = top1Count;
          top1Count = cnt;
          top1Cand = ortho[i].cand;
        } else if (cnt > top2Count) {
          top2Count = cnt;
        }
      }

      if (top1Cand && top1Count >= 2 && top1Count > top2Count) {
        cells[idx] = top1Cand;
      }
    }
  }
}
