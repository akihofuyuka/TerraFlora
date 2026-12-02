import { describe, expect, it } from "vitest";
import { BinaryWriter } from "../binary";
import {
  describeMapCell,
  renderWorldMap,
  type WldMapPalette,
} from "../wldMapRenderer";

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

    // (1,2) Red-painted dirt should shift R up and B down
    const paintIdx = (2 * width + 1) * 4;
    expect(res.pixels[paintIdx]).toBeGreaterThan(res.pixels[paintIdx + 2]);

    // Describer
    expect(describeMapCell(res.tileGrid[3 * width + 0], 3, height, 2, 3, miniPalette)).toEqual({
      name: "生命水晶",
      depthLabel: "洞穴",
    });
    expect(describeMapCell(res.tileGrid[1 * width + 1], 1, height, 2, 3, miniPalette).name).toBe("背景墙 #1");

    const fastRes = renderWorldMap(w.toUint8Array(), tfi, width, height, 2, 3, miniPalette, {
      skipTileGrid: true,
    });
    expect(fastRes.pixels).toEqual(res.pixels);
    expect(fastRes.tileGrid.length).toBe(0);
  });
});
