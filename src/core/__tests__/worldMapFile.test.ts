import { describe, expect, it } from 'vitest';
import { BinaryWriter } from '../binary';
import type { WldMapPalette } from '../wldMapRenderer';
import {
  buildWorldMapFile,
  convertMapFile,
  decodeMapPreview,
  formatMapGameVersion,
  normalizeMapBaseVersion,
  parseMapHeader,
  patchMapEdition,
  resolveWorldMapFileName,
} from '../worldMapFile';

function makeTfi(count: number, bits: number[]): Uint8Array {
  const out = new Uint8Array(2 + Math.ceil(count / 8));
  out[0] = count & 0xff;
  out[1] = (count >> 8) & 0xff;
  for (const b of bits) {
    if (b < count) out[2 + (b >> 3)] |= 1 << (b & 7);
  }
  return out;
}

describe('worldMapFile (.map codec)', () => {
  const miniPalette: WldMapPalette = {
    t: Array.from({ length: 305 }, (_, idx) => {
      if (idx === 0) return 0x976b4b;
      if (idx === 1) return 0x808080;
      if (idx === 300) return 0x33aa77;
      return 0x444444;
    }),
    w: Array.from({ length: 305 }, (_, idx) => (idx === 1 ? 0x343434 : 0x552266)),
    l: [0x093dbf, 0xfd2003, 0xfec214, 0xa17fff],
    bg: [0x325fff, 0x90b9ff, 0x583d2e, 0x254d7b, 0x4a423c, 0x354661, 0x322c46],
    tn: {},
  };

  it('builds a full-explored .map from column-major section 1 and decodes row-major preview accurately', async () => {
    expect(
      resolveWorldMapFileName({
        props: {
          uuid: new Uint8Array([
            0x42, 0x26, 0x12, 0xbb, 0xc9, 0x3c, 0xb8, 0x4b, 0xa8, 0x6b, 0xf2, 0xc1, 0x49, 0x21, 0x17, 0x0f,
          ]),
          worldId: 123456,
        } as never,
      })
    ).toMatch(/^[0-9a-f-]{36}\.map$/);
    expect(
      resolveWorldMapFileName({
        props: { uuid: new Uint8Array(16), worldId: 987654 } as never,
      })
    ).toBe('987654.map');

    const width = 4;
    const height = 4;
    const tfi = makeTfi(305, [12]);

    // 4x4 column-major section 1:
    // x=0: (0,0) sky air, (0,1) dirt(0), (0,2) water, (0,3) lava
    // x=1: (1,0) honey, (1,1) tile300 (2-byte), (1,2) wall300 (f3&64), (1,3) rock air
    // x=2: (2,0..3) tile1 + red paint (tileColor=1)
    // x=3: (3,0..3) frameImportant tile12, then 3 air tiles
    const w = new BinaryWriter();

    // x=0
    w.writeUInt8(0x00); // sky air
    w.writeUInt8(0x02);
    w.writeUInt8(0); // dirt(0)
    w.writeUInt8(0x08);
    w.writeUInt8(180); // water
    w.writeUInt8(0x10);
    w.writeUInt8(200); // lava

    // x=1
    w.writeUInt8(0x18);
    w.writeUInt8(150); // honey
    w.writeUInt8(0x02 | 0x20); // tileId >= 256
    w.writeUInt16(300);
    w.writeUInt8(0x01 | 0x04); // f1: hasF2 + wall
    w.writeUInt8(0x01); // f2: hasF3
    w.writeUInt8(0x40); // f3: wallHi
    w.writeUInt8(300 & 0xff); // wallLo
    w.writeUInt8(300 >> 8); // wallHi
    w.writeUInt8(0x00); // air

    // x=2: 4x tile(1) painted red(1) via rle=3
    w.writeUInt8(0x01 | 0x02 | 0x40); // hasF2 + hasTile + rle1
    w.writeUInt8(0x01); // f2: hasF3
    w.writeUInt8(0x08); // f3: hasTileColor
    w.writeUInt8(1); // tile 1
    w.writeUInt8(1); // paint 1 (red)
    w.writeUInt8(3); // rle = 3 (4 cells)

    // x=3: frameImportant tile(12), then 3x empty air
    w.writeUInt8(0x02);
    w.writeUInt8(12);
    w.writeInt16(0);
    w.writeInt16(0);
    w.writeUInt8(0x40); // air + rle1
    w.writeUInt8(2); // rle = 2 (3 cells)

    const mapBytes = await buildWorldMapFile(
      {
        version: 319,
        edition: 'relogic',
        rawTileFrameImportant: tfi,
        props: {
          worldName: 'TestMapWorld',
          worldId: 424242,
          maxTilesX: width,
          maxTilesY: height,
          surfaceLayer: 1,
          rockLayer: 2,
          uuid: new Uint8Array(16),
        } as never,
      },
      w.toUint8Array(),
      { edition: 'xindong' }
    );

    const header = parseMapHeader(mapBytes);
    expect(header.version).toBe(33087);
    expect(normalizeMapBaseVersion(header.version, header.edition)).toBe(319);
    expect(header.edition).toBe('xindong');
    expect(header.fileType).toBe(1);
    expect(header.worldName).toBe('TestMapWorld');
    expect(header.worldId).toBe(424242);
    expect(header.maxTilesX).toBe(4);
    expect(header.maxTilesY).toBe(4);

    const preview = await decodeMapPreview(mapBytes, miniPalette, 512);
    expect(preview.width).toBe(4);
    expect(preview.height).toBe(4);
    expect(preview.totalPixels).toBe(16);
    expect(preview.exploredCount).toBe(16);

    const rgbAt = (px: number, py: number) => {
      const off = (py * preview.width + px) * 4;
      return [preview.rgba[off], preview.rgba[off + 1], preview.rgba[off + 2]];
    };

    // (0,0) sky background (bg[0]=0x325fff -> blue dominant, NOT red-orange)
    const [skyR, skyG, skyB] = rgbAt(0, 0);
    expect(skyB).toBeGreaterThan(skyR);
    expect(skyR).toBe(0x32);
    // (0,1) dirt(0) = 0x976b4b -> [151, 107, 75]
    expect(rgbAt(0, 1)).toEqual([0x97, 0x6b, 0x4b]);
    // (0,2) water = 0x093dbf
    expect(rgbAt(0, 2)).toEqual([0x09, 0x3d, 0xbf]);
    // (0,3) lava = 0xfd2003
    expect(rgbAt(0, 3)).toEqual([0xfd, 0x20, 0x03]);
    // (1,0) honey = 0xfec214
    expect(rgbAt(1, 0)).toEqual([0xfe, 0xc2, 0x14]);
    // (1,1) tile300 = 0x33aa77
    expect(rgbAt(1, 1)).toEqual([0x33, 0xaa, 0x77]);
    // (1,2) wall300 = 0x552266
    expect(rgbAt(1, 2)).toEqual([0x55, 0x22, 0x66]);
    // (2,0) red painted tile -> R dominant
    const [pr, pg, pb] = rgbAt(2, 0);
    expect(pr).toBeGreaterThan(pg);
    expect(pr).toBeGreaterThan(pb);

    // Patch edition back to relogic
    const patched = patchMapEdition(mapBytes, 'relogic');
    const patchedHeader = parseMapHeader(patched);
    expect(patchedHeader.edition).toBe('relogic');
    expect(parseMapHeader(mapBytes).edition).toBe('xindong');
  });

  it('converts .map versions (1.4.6.2 -> 1.4.5.8 -> 1.4.4.9) and sanitizes out-of-range tiles', async () => {
    const tfi = makeTfi(754, []);
    const w = new BinaryWriter();
    // 2x2: (0,0) high-version tile 740, (0,1) stone 1, (1,0) air, (1,1) air
    w.writeUInt8(0x02 | 0x20);
    w.writeUInt16(740);
    w.writeUInt8(0x02);
    w.writeUInt8(1);
    w.writeUInt8(0x40);
    w.writeUInt8(1);

    const map1462 = await buildWorldMapFile(
      {
        version: 329,
        edition: 'relogic',
        rawTileFrameImportant: tfi,
        props: {
          worldName: 'VerTest',
          worldId: 77,
          maxTilesX: 2,
          maxTilesY: 2,
          surfaceLayer: 1,
          rockLayer: 2,
          uuid: new Uint8Array(16),
        } as never,
      },
      w.toUint8Array()
    );
    const h1462 = parseMapHeader(map1462);
    expect(h1462.version).toBe(329);
    expect(h1462.tileTypeCount).toBe(754);
    expect(formatMapGameVersion(h1462.version, h1462.edition)).toBe('1.4.6.2');

    // Downgrade 1.4.6.2 (329) -> 1.4.5.8 (326)
    const map1458 = await convertMapFile(map1462, { targetVersion: 326 });
    const h1458 = parseMapHeader(map1458);
    expect(h1458.version).toBe(326);
    expect(h1458.tileTypeCount).toBe(754);
    expect(formatMapGameVersion(h1458.version, h1458.edition)).toBe('1.4.5.8');

    // Downgrade 1.4.6.2 (329) -> 1.4.4.9 (279): clamps tileTypeCount=693, wallTypeCount=347, strips tile 740
    const map1449 = await convertMapFile(map1462, { targetVersion: 279 });
    const h1449 = parseMapHeader(map1449);
    expect(h1449.version).toBe(279);
    expect(h1449.tileTypeCount).toBe(693);
    expect(h1449.wallTypeCount).toBe(347);
    expect(formatMapGameVersion(h1449.version, h1449.edition)).toBe('1.4.4.9');

    const preview1449 = await decodeMapPreview(map1449, miniPalette, 64);
    expect(preview1449.exploredCount).toBe(4);

    // Cross-edition conversion: relogic 1.4.5.8 (326) -> xindong 1.4.5.8 (33094, 64x64 chunked zlib) -> relogic
    const xindong1458 = await convertMapFile(map1458, { edition: 'xindong', targetVersion: 326 });
    const hx = parseMapHeader(xindong1458);
    expect(hx.edition).toBe('xindong');
    expect(hx.version).toBe(33094);
    expect(hx.tileTypeCount).toBe(755);
    expect(formatMapGameVersion(hx.version, hx.edition)).toBe('1.4.5.8');

    const previewXindong = await decodeMapPreview(xindong1458, miniPalette, 64);
    expect(previewXindong.exploredCount).toBe(4);

    const backRelogic = await convertMapFile(xindong1458, { edition: 'relogic', targetVersion: 326 });
    const hr = parseMapHeader(backRelogic);
    expect(hr.edition).toBe('relogic');
    expect(hr.version).toBe(326);
    const previewBack = await decodeMapPreview(backRelogic, miniPalette, 64);
    expect(previewBack.exploredCount).toBe(4);
  });
});
