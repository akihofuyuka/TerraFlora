import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { BinaryWriter } from "../binary";
import { parseWldFile } from "../wld";
import {
  applyPaintAbgr,
  describeMapCell,
  lookupMapCellAt,
  renderWorldMap,
  type WldMapPalette,
} from "../wldMapRenderer";
import { scanWorldRadar } from "../wldRadar";

function makeTfi(count: number, bits: number[]): Uint8Array {
  const out = new Uint8Array(2 + Math.ceil(count / 8));
  out[0] = count & 0xff;
  out[1] = (count >> 8) & 0xff;
  for (const b of bits) {
    if (b < count) out[2 + (b >> 3)] |= 1 << (b & 7);
  }
  return out;
}

describe("wld 2D map preview renderer", () => {
  const miniPalette: WldMapPalette = {
    t: [0x976b4b, 0x808080, 0x000000, 0x000000, 0x000000, 0x000000, 0x000000, 0x000000, 0x000000, 0x000000, 0x000000, 0x000000, 0xae1845],
    w: [0x000000, 0x343434],
    l: [0x093dbf, 0xfd2003, 0xfec214, 0xa17fff],
    bg: [0x325fff, 0x90b9ff, 0x583d2e, 0x254d7b, 0x4a423c, 0x354661, 0x322c46],
    tn: { "0": "土块", "1": "石块", "12": "生命水晶" },
  };

  it("renders synthetic column-major RLE tiles, walls, liquids, paint, and actuated states accurately", () => {
    // 2 cols x 4 rows = 8 tiles (col0: air, dirt, shimmer, lifeCrystal; col1: stone+actuated, wall1, red-painted dirt, rle=1 air)
    const width = 2;
    const height = 4;
    const tfi = makeTfi(16, [12]);
    const w = new BinaryWriter();

    // (0,0): empty air
    w.writeUInt8(0x00);
    // (0,1): Dirt (0)
    w.writeUInt8(0x02);
    w.writeUInt8(0);
    // (0,2): Shimmer liquid (liq=1, f3=128)
    w.writeUInt8(0x01 | 0x08); // f2 + water
    w.writeUInt8(0x01); // f3
    w.writeUInt8(0x80); // shimmer
    w.writeUInt8(200); // liqAmount
    // (0,3): Life Crystal (12, frameImportant)
    w.writeUInt8(0x02);
    w.writeUInt8(12);
    w.writeInt16(0);
    w.writeInt16(0);

    // (1,0): Stone (1) + actuated (f3 & 4)
    w.writeUInt8(0x01 | 0x02);
    w.writeUInt8(0x01);
    w.writeUInt8(0x04);
    w.writeUInt8(1);
    // (1,1): Wall #1 only
    w.writeUInt8(0x04);
    w.writeUInt8(1);
    // (1,2): Dirt (0) with Red paint (1)
    w.writeUInt8(0x01 | 0x02);
    w.writeUInt8(0x01);
    w.writeUInt8(0x08); // tilePaint
    w.writeUInt8(0);
    w.writeUInt8(1); // paint=red
    // (1,3): empty air
    w.writeUInt8(0x00);

    const res = renderWorldMap(w.toUint8Array(), tfi, width, height, 2, 3, miniPalette);
    expect(res.width).toBe(2);
    expect(res.height).toBe(4);
    expect(res.pixels.length).toBe(width * height * 4);
    expect(res.tileGrid.length).toBe(width * height);

    // (0,1) Dirt = 0x97, 0x6b, 0x4b
    const dirtIdx = (1 * width + 0) * 4;
    expect([res.pixels[dirtIdx], res.pixels[dirtIdx + 1], res.pixels[dirtIdx + 2]]).toEqual([0x97, 0x6b, 0x4b]);

    // (0,2) Shimmer = 0xa1, 0x7f, 0xff
    const shimIdx = (2 * width + 0) * 4;
    expect([res.pixels[shimIdx], res.pixels[shimIdx + 1], res.pixels[shimIdx + 2]]).toEqual([0xa1, 0x7f, 0xff]);
    expect(res.tileGrid[2 * width + 0]).toBe(2003);

    // (1,0) Actuated Stone should be darker than 0x80
    const actIdx = (0 * width + 1) * 4;
    expect(res.pixels[actIdx]).toBeLessThan(0x80);

    // (1,2) Red-painted dirt must match applyPaintAbgr and differ from unpainted dirt [0x97, 0x6b, 0x4b]
    const paintIdx = (2 * width + 1) * 4;
    const expectedPaintAbgr = applyPaintAbgr(0x976b4b, 1, false);
    const paintedRgb = [res.pixels[paintIdx], res.pixels[paintIdx + 1], res.pixels[paintIdx + 2]];
    expect(paintedRgb).toEqual([
      expectedPaintAbgr & 0xff,
      (expectedPaintAbgr >> 8) & 0xff,
      (expectedPaintAbgr >> 16) & 0xff,
    ]);
    expect(paintedRgb).not.toEqual([0x97, 0x6b, 0x4b]);

    // Describer
    expect(describeMapCell(res.tileGrid[3 * width + 0], 3, height, 2, 3, miniPalette)).toEqual({
      kind: "tile",
      id: 12,
      name: "生命水晶",
      depthKey: "cavern",
    });
    expect(describeMapCell(res.tileGrid[1 * width + 1], 1, height, 2, 3, miniPalette)).toEqual({
      kind: "wall",
      id: 1,
      depthKey: "surface",
    });

    const fastRes = renderWorldMap(w.toUint8Array(), tfi, width, height, 2, 3, miniPalette, {
      skipTileGrid: true,
    });
    expect(fastRes.pixels).toEqual(res.pixels);
    expect(fastRes.tileGrid.length).toBe(0);
  });

  it("supports 64-col strip flush, downsample=2, column index lookup, and counts across strip boundaries", () => {
    const width = 130; // spans 3 strips (64 + 64 + 2)
    const height = 8;
    const tfi = makeTfi(200, [12, 187]);
    const w = new BinaryWriter();

    for (let x = 0; x < width; x++) {
      // (x, 0..1): 2 air tiles via RLE
      w.writeUInt8(0x40); // rleType=1
      w.writeUInt8(1); // rle=1 => 2 tiles
      // (x, 2): Dirt (0)
      w.writeUInt8(0x02);
      w.writeUInt8(0);
      // (x, 3): Life Crystal on x=70, Enchanted Sword Shrine on x=129, else Stone (1)
      if (x === 70) {
        w.writeUInt8(0x02);
        w.writeUInt8(12);
        w.writeInt16(0);
        w.writeInt16(0);
      } else if (x === 129) {
        w.writeUInt8(0x02);
        w.writeUInt8(187);
        w.writeInt16(918);
        w.writeInt16(0);
      } else {
        w.writeUInt8(0x02);
        w.writeUInt8(1);
      }
      // (x, 4): Shimmer on x=64..65, else Wall #1
      if (x === 64 || x === 65) {
        w.writeUInt8(0x01 | 0x08);
        w.writeUInt8(0x01);
        w.writeUInt8(0x80);
        w.writeUInt8(255);
      } else {
        w.writeUInt8(0x04);
        w.writeUInt8(1);
      }
      // (x, 5..7): 3 air tiles via RLE
      w.writeUInt8(0x40);
      w.writeUInt8(2);
    }

    const sec1 = w.toUint8Array();
    const full = renderWorldMap(sec1, tfi, width, height, 3, 5, miniPalette, {
      buildColumnIndex: true,
      collectCounts: true,
    });

    expect(full.width).toBe(width);
    expect(full.height).toBe(height);
    expect(full.colOffsets.length).toBe(width);
    expect(full.tileCounts[0]).toBe(width);
    expect(full.tileCounts[12]).toBe(1);
    expect(full.tileCounts[187]).toBe(1);
    expect(full.liquidCounts[3]).toBe(2);
    expect(full.wallCounts[1]).toBe(width - 2);

    // Every cell queried via 50KB column index must match 40MB tileGrid identically
    for (const [cx, cy] of [
      [0, 0],
      [0, 2],
      [64, 4],
      [65, 4],
      [70, 3],
      [129, 3],
      [129, 7],
    ]) {
      const cell = lookupMapCellAt(sec1, tfi, full.colOffsets, full.colSkips, width, height, cx, cy);
      expect(cell).not.toBeNull();
      expect(cell!.cellCode).toBe(full.tileGrid[cy * width + cx]);
    }

    // Downsample = 2 reduces pixel buffer to 1/4 while preserving Life Crystal / Dirt
    const half = renderWorldMap(sec1, tfi, width, height, 3, 5, miniPalette, {
      downsample: 2,
      buildColumnIndex: true,
      collectCounts: true,
    });
    expect(half.width).toBe(Math.ceil(width / 2));
    expect(half.height).toBe(Math.ceil(height / 2));
    expect(half.tileGrid.length).toBe(0);
    expect(half.colOffsets.length).toBe(width);
    expect(half.tileCounts[12]).toBe(1);

    // Radar: Enchanted Sword Shrine frameX=918 exact match
    const swordRes = scanWorldRadar(
      sec1,
      tfi,
      width,
      height,
      { kind: "tile", tileIds: [187, 706], frameMatcher: "enchantedSword" },
      { spawnX: 65, spawnY: 2, bucketSize: 8, maskScale: 1 }
    );
    expect(swordRes.totalMatches).toBe(1);
    expect(swordRes.clusters.length).toBe(1);
    expect(swordRes.clusters[0]).toMatchObject({ x: 129, y: 3, count: 1 });
    expect(swordRes.mask[3 * width + 129]).toBe(1);

    // Radar: Shimmer liquid merges adjacent tiles (64,4) & (65,4) into 1 cluster
    const shimmerRes = scanWorldRadar(
      sec1,
      tfi,
      width,
      height,
      { kind: "liquid", liquidIndex: 3 },
      { spawnX: 0, spawnY: 0, bucketSize: 8, maskScale: 1 }
    );
    expect(shimmerRes.totalMatches).toBe(2);
    expect(shimmerRes.clusters.length).toBe(1);
    expect(shimmerRes.clusters[0].count).toBe(2);
    expect(shimmerRes.clusters[0].minX).toBe(64);
    expect(shimmerRes.clusters[0].maxX).toBe(65);

    // Radar: Custom tile ID search (Life Crystal = 12)
    const crystalRes = scanWorldRadar(
      sec1,
      tfi,
      width,
      height,
      { kind: "tile", tileIds: [12] },
      { spawnX: 0, spawnY: 0, bucketSize: 8, maskScale: 2 }
    );
    expect(crystalRes.totalMatches).toBe(1);
    expect(crystalRes.clusters[0]).toMatchObject({ x: 70, y: 3, count: 1 });
    expect(crystalRes.mask[Math.floor(3 / 2) * crystalRes.maskWidth + Math.floor(70 / 2)]).toBe(1);
  });

  it("handles cross-column RLE seamlessly in column index lookup and infection radar", () => {
    const width = 4;
    const height = 4;
    const tfi = makeTfi(300, []);
    const w = new BinaryWriter();

    // 10 tiles of Corruption stone (TileID 25) crossing col 0 -> col 1 -> col 2
    w.writeUInt8(0x02 | 0x40);
    w.writeUInt8(25);
    w.writeUInt8(9); // runCount = 10 -> (0,0..3), (1,0..3), (2,0..1)
    // 6 tiles of air
    w.writeUInt8(0x40);
    w.writeUInt8(5); // runCount = 6 -> (2,2..3), (3,0..3)

    const sec1 = w.toUint8Array();
    const res = renderWorldMap(sec1, tfi, width, height, 1, 2, miniPalette, {
      buildColumnIndex: true,
    });

    for (let x = 0; x < width; x++) {
      for (let y = 0; y < height; y++) {
        const cell = lookupMapCellAt(sec1, tfi, res.colOffsets, res.colSkips, width, height, x, y);
        expect(cell?.cellCode).toBe(res.tileGrid[y * width + x]);
      }
    }

    const corruptRadar = scanWorldRadar(
      sec1,
      tfi,
      width,
      height,
      { kind: "infection", biome: "corruption" },
      { bucketSize: 4, maskScale: 1 }
    );
    expect(corruptRadar.totalMatches).toBe(10);
    expect(corruptRadar.clusters.length).toBe(1);
  });

  const realWldPath = path.resolve(import.meta.dirname, "fixtures/test1461.wld");
  it.skipIf(!fs.existsSync(realWldPath))("matches real .wld fixture (test1461.wld) on column lookup, tile counts, and custom radar", async () => {
    const wldPath = realWldPath;
    const palPath = path.resolve(import.meta.dirname, "../../../public/data/map-palette.min.json");
    const raw = fs.readFileSync(wldPath);
    const pal = JSON.parse(fs.readFileSync(palPath, "utf8")) as WldMapPalette;
    const file = new File([raw], "test1461.wld");
    const parsed = await parseWldFile(file);
    expect(parsed.props).not.toBeNull();

    const p = parsed.props!;
    const sec1 = new Uint8Array(raw.subarray(parsed.sectionPointers[1], parsed.sectionPointers[2]));

    const full = renderWorldMap(sec1, parsed.rawTileFrameImportant, p.maxTilesX, p.maxTilesY, p.surfaceLayer, p.rockLayer, pal, {
      buildColumnIndex: true,
      collectCounts: true,
    });

    // Spot-check 25 spread-out coordinates against tileGrid to prove 100% column index fidelity on real save
    for (let xi = 0; xi < 5; xi++) {
      for (let yi = 0; yi < 5; yi++) {
        const tx = Math.floor(((xi + 0.5) * p.maxTilesX) / 5);
        const ty = Math.floor(((yi + 0.5) * p.maxTilesY) / 5);
        const cell = lookupMapCellAt(
          sec1,
          parsed.rawTileFrameImportant,
          full.colOffsets,
          full.colSkips,
          p.maxTilesX,
          p.maxTilesY,
          tx,
          ty
        );
        expect(cell).not.toBeNull();
        expect(cell!.cellCode).toBe(full.tileGrid[ty * p.maxTilesX + tx]);
      }
    }

    // Radar scan for Life Crystals (TileID 12) must match tileCounts[12]
    const crystalRadar = scanWorldRadar(
      sec1,
      parsed.rawTileFrameImportant,
      p.maxTilesX,
      p.maxTilesY,
      { kind: "tile", tileIds: [12] },
      { spawnX: p.spawnX, spawnY: p.spawnY, bucketSize: 8 }
    );
    expect(crystalRadar.totalMatches).toBe(full.tileCounts[12]);

    // Radar scan for Shimmer liquid (liquidIndex 3) must match liquidCounts[3]
    const shimmerRadar = scanWorldRadar(
      sec1,
      parsed.rawTileFrameImportant,
      p.maxTilesX,
      p.maxTilesY,
      { kind: "liquid", liquidIndex: 3 },
      { spawnX: p.spawnX, spawnY: p.spawnY, bucketSize: 28 }
    );
    expect(shimmerRadar.totalMatches).toBe(full.liquidCounts[3]);
    if (shimmerRadar.totalMatches > 0) {
      expect(shimmerRadar.clusters.length).toBeGreaterThanOrEqual(1);
    }
  });
});
