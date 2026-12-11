import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { BinaryWriter } from "../binary";
import type { MatchCandidate } from "../pixelArt";
import { buildConvertedWldBlob, parseWldFile } from "../wld";
import { lookupMapCellAt, renderWorldMap, type WldMapPalette } from "../wldMapRenderer";
import {
  filterContainersAfterStamp,
  findEmptySpotInTilesSection,
  inspectStampOverlaps,
  stampPixelArtIntoTilesSection,
} from "../wldStamp";

function makeTfi(count: number, bits: number[]): Uint8Array {
  const out = new Uint8Array(2 + Math.ceil(count / 8));
  out[0] = count & 0xff;
  out[1] = (count >> 8) & 0xff;
  for (const b of bits) {
    if (b < count) out[2 + (b >> 3)] |= 1 << (b & 7);
  }
  return out;
}

function makeCandidate(kind: "tile" | "wall", id: number, paintId = 0): MatchCandidate {
  return {
    material: {
      kind,
      id,
      name: `${kind}#${id}`,
      itemId: 1,
      baseHex: "#FFFFFF",
      tags: [],
      paintHexes: [],
    },
    paintId,
    paintName: paintId ? `漆#${paintId}` : "无",
    paintItemId: null,
    hex: "#FFFFFF",
    distance: 0,
    similarity: 100,
  };
}

const miniPalette: WldMapPalette = {
  t: Array.from({ length: 400 }, (_, i) => (i === 0 ? 0x976b4b : 0x808080)),
  w: Array.from({ length: 350 }, () => 0x444444),
  l: [0x093dbf, 0xfd2003, 0xfec214, 0xa17fff],
  bg: [0x325fff, 0x90b9ff, 0x583d2e, 0x254d7b, 0x4a423c, 0x354661, 0x322c46],
  tn: { "0": "土块", "19": "木平台", "300": "高ID方块" },
};

describe("wldStamp pixel art stamping engine", () => {
  it("stamps high-ID tiles, frameImportant platforms, high-ID walls, paint, and transparent skip accurately", () => {
    // 6x6 world initially filled with Dirt (0) + Wall #2 via single RLE per column
    const width = 6;
    const height = 6;
    const tfi = makeTfi(400, [19]); // Tile 19 (Wood Platform) is frameImportant
    const w = new BinaryWriter();
    for (let x = 0; x < width; x++) {
      // f1: hasTile(2) | hasWall(4) | rle1(64)
      w.writeUInt8(2 | 4 | 64);
      w.writeUInt8(0); // Dirt
      w.writeUInt8(2); // Wall 2
      w.writeUInt8(height - 1); // rle = 5 -> 6 tiles
    }
    const srcBytes = w.toUint8Array();

    // 2x2 pixel art at (2, 2):
    // (2,2) = Tile #300 (>255) with Red paint (1)
    // (3,2) = Tile #19 (frameImportant platform) with Blue paint (9)
    // (2,3) = Wall #300 (>255) with White paint (26)
    // (3,3) = null (transparent -> keep original Dirt+Wall2)
    const cells: Array<MatchCandidate | null> = [
      makeCandidate("tile", 300, 1),
      makeCandidate("tile", 19, 9),
      makeCandidate("wall", 300, 26),
      null,
    ];

    const stamped = stampPixelArtIntoTilesSection(
      srcBytes,
      tfi,
      width,
      height,
      cells,
      2,
      2,
      {
        originX: 2,
        originY: 2,
        clearWallsAndLiquids: true,
        clearTransparent: false,
        fullbright: true,
      }
    );

    expect(stamped.modified).toBe(true);
    expect(stamped.cellsWritten).toBe(3);
    expect(stamped.transparentCleared).toBe(0);
    expect(stamped.skippedOutOfVersion).toBe(0);

    // Decode stamped bytes using wldMapRenderer to verify binary stream integrity
    const rendered = renderWorldMap(stamped.bytes, tfi, width, height, 2, 4, miniPalette, {
      buildColumnIndex: true,
    });

    // Untouched cell (0,0) must still be Dirt + Wall 2
    const c00 = lookupMapCellAt(stamped.bytes, tfi, rendered.colOffsets, rendered.colSkips, width, height, 0, 0);
    expect(c00).toMatchObject({ hasTile: true, tileId: 0, hasWall: true, wallId: 2 });

    // (2,2): Tile 300, wall cleared
    const c22 = lookupMapCellAt(stamped.bytes, tfi, rendered.colOffsets, rendered.colSkips, width, height, 2, 2);
    expect(c22).toMatchObject({ hasTile: true, tileId: 300, hasWall: false });

    // (3,2): Platform Tile 19 with frame (0, 0), wall cleared
    const c32 = lookupMapCellAt(stamped.bytes, tfi, rendered.colOffsets, rendered.colSkips, width, height, 3, 2);
    expect(c32).toMatchObject({ hasTile: true, tileId: 19, frameX: 0, frameY: 0, hasWall: false });

    // (2,3): Tile cleared, Wall 300 (>255 wallHi!)
    const c23 = lookupMapCellAt(stamped.bytes, tfi, rendered.colOffsets, rendered.colSkips, width, height, 2, 3);
    expect(c23).toMatchObject({ hasTile: false, hasWall: true, wallId: 300 });

    // (3,3): Transparent cell kept untouched (Dirt + Wall 2)
    const c33 = lookupMapCellAt(stamped.bytes, tfi, rendered.colOffsets, rendered.colSkips, width, height, 3, 3);
    expect(c33).toMatchObject({ hasTile: true, tileId: 0, hasWall: true, wallId: 2 });
  });

  const realWldPath = path.resolve(import.meta.dirname, "fixtures/test1461.wld");
  it.skipIf(!fs.existsSync(realWldPath))("detects and removes overlapping chests/signs and round-trips a real .wld file cleanly", async () => {
    const wldPath = realWldPath;
    const raw = fs.readFileSync(wldPath);
    const file = new File([raw], "test1461.wld");
    const parsed = await parseWldFile(file);
    expect(parsed.props).not.toBeNull();
    const p = parsed.props!;
    const sec1 = new Uint8Array(raw.subarray(parsed.sectionPointers[1], parsed.sectionPointers[2]));

    // Stamp a 4x4 block of Gold Brick (45) + Gemspark Wall (155) at (100, 80)
    const cells: Array<MatchCandidate | null> = Array.from({ length: 16 }, (_, idx) =>
      idx % 2 === 0 ? makeCandidate("tile", 45, 26) : makeCandidate("wall", 155, 7)
    );

    const overlap = inspectStampOverlaps(
      cells,
      4,
      4,
      100,
      80,
      p.maxTilesX,
      p.maxTilesY,
      parsed.rawTileFrameImportant,
      [{ x: 101, y: 81, name: "HitChest", maxItems: 40, items: [] }, { x: 500, y: 500, name: "SafeChest", maxItems: 40, items: [] }],
      [{ x: 99, y: 79, text: "EdgeHitSign" }, { x: 200, y: 200, text: "SafeSign" }]
    );
    expect(overlap.chestIndices).toEqual([0]);
    expect(overlap.signIndices).toEqual([0]);

    const filtered = filterContainersAfterStamp(
      [{ x: 101, y: 81, name: "HitChest", maxItems: 40, items: [] }, { x: 500, y: 500, name: "SafeChest", maxItems: 40, items: [] }],
      [{ x: 99, y: 79, text: "EdgeHitSign" }, { x: 200, y: 200, text: "SafeSign" }],
      overlap
    );
    expect(filtered.removedChests).toBe(1);
    expect(filtered.removedSigns).toBe(1);
    expect(filtered.chests.length).toBe(1);
    expect(filtered.signs.length).toBe(1);

    const stamped = stampPixelArtIntoTilesSection(
      sec1,
      parsed.rawTileFrameImportant,
      p.maxTilesX,
      p.maxTilesY,
      cells,
      4,
      4,
      { originX: 100, originY: 80, clearWallsAndLiquids: true, fullbright: true }
    );
    expect(stamped.modified).toBe(true);
    expect(stamped.cellsWritten).toBe(16);

    // Rebuild full .wld blob and re-parse to prove 100% valid section pointers & footer!
    const { blob } = await buildConvertedWldBlob(
      file,
      parsed,
      parsed.edition,
      parsed.version,
      stamped.bytes
    );
    const reFile = new File([await blob.arrayBuffer()], "stamped.wld");
    const reParsed = await parseWldFile(reFile);
    expect(reParsed.canEditProperties).toBe(true);
    expect(reParsed.props?.maxTilesX).toBe(p.maxTilesX);
    expect(reParsed.props?.maxTilesY).toBe(p.maxTilesY);

    const reBuf = new Uint8Array(await blob.arrayBuffer());
    const reSec1 = reBuf.subarray(reParsed.sectionPointers[1], reParsed.sectionPointers[2]);
    const rendered = renderWorldMap(
      reSec1,
      reParsed.rawTileFrameImportant,
      p.maxTilesX,
      p.maxTilesY,
      p.surfaceLayer,
      p.rockLayer,
      miniPalette,
      { buildColumnIndex: true, downsample: 2 }
    );

    const cTile = lookupMapCellAt(
      reSec1,
      reParsed.rawTileFrameImportant,
      rendered.colOffsets,
      rendered.colSkips,
      p.maxTilesX,
      p.maxTilesY,
      100,
      80
    );
    expect(cTile).toMatchObject({ hasTile: true, tileId: 45, hasWall: false });

    const cWall = lookupMapCellAt(
      reSec1,
      reParsed.rawTileFrameImportant,
      rendered.colOffsets,
      rendered.colSkips,
      p.maxTilesX,
      p.maxTilesY,
      101,
      80
    );
    expect(cWall).toMatchObject({ hasTile: false, hasWall: true, wallId: 155 });
  });

  it("finds an empty spot with margin, falls back to exact fit, and returns null when none fits", () => {
    const width = 120;
    const height = 120;
    const tfi = makeTfi(10, []);
    const w = new BinaryWriter();
    for (let x = 0; x < width; x++) {
      for (let y = 0; y < height; y++) {
        const occ = x < 60 || y >= 70;
        if (occ) {
          w.writeUInt8(2);
          w.writeUInt8(1);
        } else {
          w.writeUInt8(0);
        }
      }
    }
    const sec1 = w.toUint8Array();

    const withMargin = findEmptySpotInTilesSection(sec1, tfi, width, height, 10, 10, {
      preferX: 50,
      surfaceLayer: 70,
    });
    expect(withMargin).not.toBeNull();
    expect(withMargin!.x).toBeGreaterThanOrEqual(62);
    expect(withMargin!.y).toBeGreaterThanOrEqual(44);

    const exact = findEmptySpotInTilesSection(sec1, tfi, width, height, 18, 28, {
      preferX: 50,
      surfaceLayer: 70,
    });
    expect(exact).toMatchObject({ x: 60, y: 42 });

    const none = findEmptySpotInTilesSection(sec1, tfi, width, height, 19, 28, {
      preferX: 50,
      surfaceLayer: 70,
    });
    expect(none).toBeNull();
  });
});
