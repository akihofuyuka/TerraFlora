import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  MaterialsRepository,
  PixelArtColorIndex,
  PixelArtMatcher,
  batchConvertRgba,
  samplePixelGridFromRgba,
  type MatchOptions,
  type RawMaterialsDatabase,
} from '../pixelArt';

function loadRepo(): MaterialsRepository {
  const filePath = path.resolve(__dirname, '../../../public/data/materials.json');
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as RawMaterialsDatabase;
  return MaterialsRepository.fromRaw(raw);
}

describe('pixelArt core behaviors', () => {
  it('filters materials by kind, paint, falling tier, blacklist, and include whitelist', () => {
    const repo = loadRepo();
    const matcher = new PixelArtMatcher(repo);

    const paintHits = matcher.matchCandidates('970000', {
      filter: 'tile',
      includePaint: true,
      algorithm: 'lab',
      topN: 12,
    });
    expect(paintHits.length).toBe(12);
    expect(paintHits.some((c) => c.material.id === 0 && c.paintId === 1 && c.similarity === 1)).toBe(true);

    const withoutFalling = matcher.matchCandidates('D3C66E', {
      filter: 'tile',
      includePaint: false,
      algorithm: 'lab',
      topN: 50,
    });
    expect(withoutFalling.some((c) => c.material.tags.includes('falling'))).toBe(false);

    const top1 = withoutFalling[0];
    const afterExclude = matcher.matchCandidates('D3C66E', {
      filter: 'tile',
      includePaint: false,
      algorithm: 'lab',
      topN: 10,
      excludedMaterialKeys: [`${top1.material.kind}:${top1.material.id}`],
    });
    expect(afterExclude[0].material.id).not.toBe(top1.material.id);

    const wallNoPaint = matcher.matchCandidates('4A90E2', {
      filter: 'wall',
      includePaint: false,
      algorithm: 'rgb',
      topN: 10,
    });
    expect(wallNoPaint.every((c) => c.material.kind === 'wall' && c.paintId === 0)).toBe(true);

    const whitelistHits = matcher.matchCandidates('976B4B', {
      filter: 'all',
      includePaint: false,
      algorithm: 'lab',
      topN: 12,
      filterMode: 'include',
      includedMaterialKeys: ['tile:0', 'tile:1'],
    });
    expect(whitelistHits).toHaveLength(2);
  });

  it('matches KD-Tree to brute-force top-1 and batch converts RGBA grids with dithering and BOM', () => {
    const repo = loadRepo();
    const matcher = new PixelArtMatcher(repo);
    const opts: MatchOptions = {
      filter: 'all',
      includePaint: true,
      algorithm: 'lab',
      topN: 1,
    };
    const index = new PixelArtColorIndex(repo, opts);
    for (const [r, g, b] of [
      [0x4a, 0x90, 0xe2],
      [0x97, 0x6b, 0x4b],
      [0xff, 0x20, 0x40],
      [0x12, 0x34, 0x56],
    ] as Array<[number, number, number]>) {
      const hex = ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1).toUpperCase();
      expect(index.findClosestRgb(r, g, b)?.candidate.hex).toBe(matcher.matchCandidates(hex, opts)[0].hex);
    }

    const rgba = new Uint8ClampedArray([
      0x97, 0x6b, 0x4b, 255,
      0x97, 0x00, 0x00, 255,
      0x00, 0x00, 0x00, 0,
      0xff, 0xff, 0xff, 255,
    ]);
    const res = batchConvertRgba(
      repo,
      rgba,
      2,
      2,
      { filter: 'tile', includePaint: true, algorithm: 'lab', topN: 12 },
      { dithering: true, skipTransparent: true }
    );
    expect(res.totalCells).toBe(4);
    expect(res.filledCells).toBe(3);
    expect(res.skippedCells).toBe(1);
    expect(res.cells[2]).toBeNull();
    expect(res.bom.reduce((acc, e) => acc + e.count, 0)).toBe(3);
  });

  it('skips divider lines and anti-aliased boundary blending when sampling pixel grids', () => {
    const palette: Array<[number, number, number]> = [
      [220, 48, 48],
      [40, 140, 230],
      [48, 185, 92],
      [240, 195, 40],
    ];
    const cols = 8;
    const rows = 6;
    const cell = 16;
    const w = cols * cell;
    const h = rows * cell;
    const rgba = new Uint8ClampedArray(w * h * 4);
    const cellRgb = (c: number, r: number) => palette[(c * 5 + r * 3) % palette.length];

    for (let y = 0; y < h; y++) {
      const r = Math.floor(y / cell);
      const inY = y % cell;
      for (let x = 0; x < w; x++) {
        const c = Math.floor(x / cell);
        const inX = x % cell;
        const [cr, cg, cb] = cellRgb(c, r);
        const idx = (y * w + x) * 4;
        if (inX === 0 || inY === 0) {
          rgba[idx] = Math.round((cr + 255) / 2);
          rgba[idx + 1] = Math.round((cg + 255) / 2);
          rgba[idx + 2] = Math.round((cb + 255) / 2);
          rgba[idx + 3] = 255;
        } else {
          rgba[idx] = cr;
          rgba[idx + 1] = cg;
          rgba[idx + 2] = cb;
          rgba[idx + 3] = 255;
        }
      }
    }

    const sampled = samplePixelGridFromRgba(rgba, w, h, cols, rows);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const [er, eg, eb] = cellRgb(c, r);
        const o = (r * cols + c) * 4;
        expect([sampled[o], sampled[o + 1], sampled[o + 2]]).toEqual([er, eg, eb]);
      }
    }
  });

  it('pins user colorOverrides on top and shields locked pixels from dithering bleed', () => {
    const repo = loadRepo();
    const stone = repo.findByKey('tile:1')!;
    const gemWall = repo.findByKey('wall:155')!;
    const stoneHex = repo.hexOfPaint(stone, 1);

    const matcher = new PixelArtMatcher(repo);
    const pinnedOnly = matcher.matchCandidates('#ff3366', {
      filter: 'wall',
      includePaint: false,
      algorithm: 'lab',
      topN: 12,
      filterMode: 'include',
      includedMaterialKeys: [],
      colorOverrides: { FF3366: { materialKey: 'tile:0', paintId: 1 } },
    });
    expect(pinnedOnly).toHaveLength(1);
    expect(pinnedOnly[0].material.id).toBe(0);
    expect(pinnedOnly[0].paintId).toBe(1);

    const rgba = new Uint8ClampedArray([
      0x12, 0x34, 0x56, 255,
      0xff, 0xff, 0xff, 255,
    ]);
    const res = batchConvertRgba(
      repo,
      rgba,
      2,
      1,
      {
        filter: 'all',
        includePaint: false,
        algorithm: 'lab',
        topN: 12,
        filterMode: 'include',
        includedMaterialKeys: ['wall:155'],
        colorOverrides: { '123456': { materialKey: 'tile:1', paintId: 1 } },
      },
      { dithering: true, skipTransparent: true }
    );
    expect(res.cells[0]?.material.id).toBe(1);
    expect(res.cells[0]?.paintId).toBe(1);
    expect(res.cells[0]?.hex).toBe(stoneHex);
    expect(res.cells[1]?.material.kind).toBe(gemWall.kind);
    expect(res.cells[1]?.material.id).toBe(155);
  });
});
