import { describe, expect, it } from "vitest";
import { BinaryReader, BinaryWriter } from "../binary";
import { VANILLA_1461_TILE_FRAME_BOUNDS } from "../../data/wldTileBounds";
import {
  buildTargetTileFrameImportant,
  getWldVersionLimits,
  sanitizeChestsForVersion,
  sanitizeHeaderForVersion,
  sanitizeNpcsForVersion,
  sanitizeTileEntitiesSection,
  sanitizeTilesSection,
  sanitizeTownManagerSection,
  verifyTileEntitiesSection,
} from "../wldConvert";

function makeTfi(count: number, importantBits: number[]): Uint8Array {
  const byteLen = Math.ceil(count / 8);
  const out = new Uint8Array(2 + byteLen);
  out[0] = count & 0xff;
  out[1] = (count >> 8) & 0xff;
  for (const b of importantBits) {
    if (b < count) out[2 + (b >> 3)] |= 1 << (b & 7);
  }
  return out;
}

function countTilesInRleSection(bytes: Uint8Array, tfiRaw: Uint8Array, maxAllowedTile: number, maxAllowedWall: number) {
  const tfiCount = tfiRaw[0] | (tfiRaw[1] << 8);
  let p = 0;
  let totalTiles = 0;
  let maxTile = -1;
  let maxWall = -1;

  while (p < bytes.length) {
    const f1 = bytes[p++];
    let f2 = 0;
    let f3 = 0;
    if (f1 & 1) {
      f2 = bytes[p++];
      if (f2 & 1) {
        f3 = bytes[p++];
        if (f3 & 1) p++;
      }
    }
    if (f1 & 2) {
      const tileId = (f1 & 32) !== 0 ? (bytes[p++] | (bytes[p++] << 8)) : bytes[p++];
      if (tileId > maxTile) maxTile = tileId;
      if (tileId >= maxAllowedTile) throw new Error(`Out-of-range tileId=${tileId} >= ${maxAllowedTile}`);
      if (tileId < tfiCount && (tfiRaw[2 + (tileId >> 3)] & (1 << (tileId & 7))) !== 0) {
        p += 4;
      }
      if (f3 & 8) p++;
    }
    let wallLo = 0;
    const hasWall = (f1 & 4) !== 0;
    if (hasWall) {
      wallLo = bytes[p++];
      if (f3 & 16) p++;
    }
    if (((f1 & 24) >> 3) !== 0) p++;
    let wallHi = 0;
    if (f3 & 64) wallHi = bytes[p++];
    if (hasWall) {
      const wallId = (wallHi << 8) | wallLo;
      if (wallId > maxWall) maxWall = wallId;
      if (wallId >= maxAllowedWall) throw new Error(`Out-of-range wallId=${wallId} >= ${maxAllowedWall}`);
    }
    const rleType = (f1 & 192) >> 6;
    let rle = 0;
    if (rleType === 1) rle = bytes[p++];
    else if (rleType === 2) rle = bytes[p++] | (bytes[p++] << 8);
    totalTiles += 1 + rle;
  }

  expect(p).toBe(bytes.length);
  return { totalTiles, maxTile, maxWall };
}

describe("wld cross-version converter (1.4.4.9 <-> 1.4.6.1)", () => {
  it("resizes tileFrameImportant bitsets accurately for upgrade and downgrade", () => {
    const src1449 = makeTfi(693, [10, 21, 665]);
    const upRelogic = buildTargetTileFrameImportant(src1449, 329, "relogic");
    expect(upRelogic[0] | (upRelogic[1] << 8)).toBe(754);
    expect(upRelogic.length).toBe(2 + Math.ceil(754 / 8));
    // Preserves 1.4.4.9 bits and adds 1.4.5+ FrameImportant bit 723
    expect((upRelogic[2 + (665 >> 3)] & (1 << (665 & 7))) !== 0).toBe(true);
    expect((upRelogic[2 + (723 >> 3)] & (1 << (723 & 7))) !== 0).toBe(true);
    // Bit 754 should NOT exist in 754-length bitset (0..753)
    expect(upRelogic[upRelogic.length - 1] & ~0x03).toBe(0);

    const upXd = buildTargetTileFrameImportant(src1449, 326, "xindong");
    expect(upXd[0] | (upXd[1] << 8)).toBe(755);
    expect((upXd[2 + (754 >> 3)] & (1 << (754 & 7))) !== 0).toBe(true);

    const down1449 = buildTargetTileFrameImportant(upXd, 279, "relogic");
    expect(down1449[0] | (down1449[1] << 8)).toBe(693);
    expect((down1449[2 + (665 >> 3)] & (1 << (665 & 7))) !== 0).toBe(true);
    expect((down1449[down1449.length - 1] & ~0x1f)).toBe(0);
  });

  it("streams and sanitizes Section 1 tiles & walls while preserving liquids, wires, and RLE counts", () => {
    const tfi = makeTfi(755, [698, 723]);
    const w = new BinaryWriter();

    // Tile 1: valid Dirt (tile=0) + valid wall (wall=1) + rle=4
    w.writeUInt8(0x40 | 0x04 | 0x02); // rleByte, wall, tile
    w.writeUInt8(0);
    w.writeUInt8(1);
    w.writeUInt8(4);

    // Tile 2: 1.4.5 FrameImportant tile (tile=723) + tile paint + wall=360 (>347) + wallHi + red wire + shimmer liquid + echo coating + rle=2
    // f1: ext|tile|wall|water|tileHi|rleByte = 1|2|4|8|32|64 = 0x6F
    // f2: ext|redWire|halfBrick = 1|2|16 = 0x13
    // f3: ext|tilePaint|wallPaint|wallHi|shimmer = 1|8|16|64|128 = 0xD9
    // f4: echoBlock|fullbrightWall = 2|16 = 0x12
    w.writeUInt8(0x6f);
    w.writeUInt8(0x13);
    w.writeUInt8(0xd9);
    w.writeUInt8(0x12);
    w.writeUInt16(723);
    w.writeInt16(18);
    w.writeInt16(36);
    w.writeUInt8(13); // tileColor
    w.writeUInt8(360 & 0xff); // wallLo
    w.writeUInt8(5); // wallColor
    w.writeUInt8(255); // shimmer amount
    w.writeUInt8(360 >> 8); // wallHi
    w.writeUInt8(2); // rle = 2

    // Tile 3: valid Stone (1) + out-of-range wall (350) + rle=0
    w.writeUInt8(0x01 | 0x04 | 0x02); // f2, wall, tile
    w.writeUInt8(0x01); // f3
    w.writeUInt8(0x40); // wallHi
    w.writeUInt8(1); // tile=1
    w.writeUInt8(350 & 0xff); // wallLo
    w.writeUInt8(350 >> 8); // wallHi

    const rawSec1 = w.toUint8Array();
    const res = sanitizeTilesSection(rawSec1, tfi, 693, 347);
    expect(res.modified).toBe(true);
    expect(res.tilesCleared).toBe(3); // Tile 2 (1 + rle=2)
    expect(res.wallsCleared).toBe(4); // Tile 2 (3) + Tile 3 (1)

    const checked = countTilesInRleSection(res.bytes, makeTfi(693, []), 693, 347);
    expect(checked.totalTiles).toBe(5 + 3 + 1);
    expect(checked.maxTile).toBe(1);
    expect(checked.maxWall).toBe(1);

    // Ensure Tile 2 retained red wire + shimmer liquid without active tile/wall
    const r = new BinaryReader(res.bytes);
    // Skip Tile 1 (4 bytes: f1, tile, wall, rle)
    r.readUInt8(); r.readUInt8(); r.readUInt8(); r.readUInt8();
    const t2f1 = r.readUInt8();
    expect(t2f1 & 2).toBe(0); // tile cleared
    expect(t2f1 & 4).toBe(0); // wall cleared
    expect((t2f1 & 24) >> 3).toBe(1); // liquid preserved
    expect(t2f1 & 1).toBe(1); // f2 present (red wire)
    const t2f2 = r.readUInt8();
    expect(t2f2 & 2).toBe(2); // red wire kept
    expect(t2f2 & 16).toBe(0); // halfBrick cleared
    expect(t2f2 & 1).toBe(1); // f3 present (shimmer)
    const t2f3 = r.readUInt8();
    expect(t2f3 & 128).toBe(128); // shimmer kept
    expect(t2f3 & 1).toBe(0); // f4 stripped since both echoBlock & fullbrightWall cleared!
    expect(r.readUInt8()).toBe(255); // shimmer liquid amount
    expect(r.readUInt8()).toBe(2); // rle=2
  });

  it("sanitizes TileEntities bidirectionally (TEDisplayDoll v329 <-> v279, DeadCellsJar, Anchors)", () => {
    const limits1449 = getWldVersionLimits(279, "relogic");
    const limits1461 = getWldVersionLimits(329, "relogic");

    // Construct v329 TileEntities section: DisplayDoll + DeadCellsJar + CritterAnchor
    const w = new BinaryWriter();
    w.writeInt32(3);

    // 1. TEDisplayDoll (type=3, id=1, x=10, y=20): equip[0]=100, equip[8]=5600, dyes[0]=1000, dyes[8]=1001, misc[0]=5500, pose=4
    w.writeUInt8(3);
    w.writeInt32(1);
    w.writeInt16(10);
    w.writeInt16(20);
    w.writeUInt8(0x01); // b0: equip[0]
    w.writeUInt8(0x01); // b1: dyes[0]
    w.writeUInt8(4); // pose
    w.writeUInt8(0x07); // b3: misc0 + equip8 + dyes8
    w.writeInt16(100); w.writeUInt8(81); w.writeInt16(1); // equip[0]
    w.writeInt16(5600); w.writeUInt8(0); w.writeInt16(1); // equip[8]
    w.writeInt16(1000); w.writeUInt8(0); w.writeInt16(1); // dyes[0]
    w.writeInt16(1001); w.writeUInt8(0); w.writeInt16(1); // dyes[8]
    w.writeInt16(5500); w.writeUInt8(0); w.writeInt16(1); // misc[0]

    // 2. TEDeadCellsDisplayJar (type=8, id=2, x=12, y=20)
    w.writeUInt8(8);
    w.writeInt32(2);
    w.writeInt16(12);
    w.writeInt16(20);
    w.writeInt16(29); w.writeUInt8(0); w.writeInt16(1);

    // 3. TECritterAnchor (type=10, id=3, x=14, y=20)
    w.writeUInt8(10);
    w.writeInt32(3);
    w.writeInt16(14);
    w.writeInt16(20);
    w.writeInt16(2002);

    const v329Te = w.toUint8Array();
    expect(verifyTileEntitiesSection(v329Te, 329)).toBe(3);

    // Downgrade v329 -> v279
    const down = sanitizeTileEntitiesSection(v329Te, 329, 279, limits1449);
    expect(down.entitiesRemoved).toBe(2); // type 8 & type 10 removed
    expect(down.itemsCleared).toBe(3); // equip[8], dyes[8], misc[0] dropped
    expect(verifyTileEntitiesSection(down.bytes, 279)).toBe(1);

    // Upgrade v279 -> v329: adds pose=0 + b3=0 cleanly
    const up = sanitizeTileEntitiesSection(down.bytes, 279, 329, limits1461);
    expect(up.entitiesRemoved).toBe(0);
    expect(verifyTileEntitiesSection(up.bytes, 329)).toBe(1);
  });

  it("filters TownManager rooms, chests, NPCs, and converts killCount across v289 boundary", () => {
    const limits1449 = getWldVersionLimits(279, "relogic");

    const tmW = new BinaryWriter();
    tmW.writeInt32(2);
    tmW.writeInt32(22); tmW.writeInt32(100); tmW.writeInt32(200); // Guide
    tmW.writeInt32(693); tmW.writeInt32(110); tmW.writeInt32(200); // 1.4.5+ NPC
    const tmRes = sanitizeTownManagerSection(tmW.toUint8Array(), limits1449);
    expect(tmRes.roomsRemoved).toBe(1);

    const chestRes = sanitizeChestsForVersion(
      {
        legacyMaxItems: 40,
        chests: [
          {
            x: 10,
            y: 20,
            name: "测试箱",
            maxItems: 40,
            items: [
              { id: 4956, stack: 1, prefix: 81 }, // Zenith + Legendary (valid)
              { id: 6000, stack: 1, prefix: 90 }, // 1.4.5 item -> cleared
              { id: 29, stack: 5, prefix: 92 }, // valid item + 1.4.5 prefix -> prefix reset
            ],
          },
        ],
      },
      limits1449
    );
    expect(chestRes.itemsCleared).toBe(1);
    expect(chestRes.prefixesReset).toBe(1);
    expect(chestRes.chests.chests[0].items[2]).toEqual({ id: 29, stack: 5, prefix: 0 });

    const npcRes = sanitizeNpcsForVersion(
      {
        shimmeredTownNpcs: [22, 695],
        townNpcs: [
          {
            spriteId: 22,
            rawTypeName: null,
            displayName: "向导",
            posX: 100,
            posY: 100,
            isHomeless: false,
            homeX: 10,
            homeY: 20,
            variationBits: 0,
            variationIndex: 0,
            homelessDespawn: false,
          },
          {
            spriteId: 695,
            rawTypeName: null,
            displayName: "超版本",
            posX: 100,
            posY: 100,
            isHomeless: true,
            homeX: 0,
            homeY: 0,
            variationBits: 0,
            variationIndex: 0,
            homelessDespawn: false,
          },
        ],
        mobs: [
          { spriteId: 1, rawTypeName: null, posX: 0, posY: 0 },
          { spriteId: 690, rawTypeName: null, posX: 0, posY: 0 },
        ],
      },
      limits1449
    );
    expect(npcRes.npcsRemoved).toBe(1);
    expect(npcRes.mobsRemoved).toBe(1);
    expect(npcRes.npcs.shimmeredTownNpcs).toEqual([22]);

    // Test killCount conversion v279 (NPCID 1 = Blue Slime) -> v329 (Banner 69 = Slime) -> v279
    const baseKills = new Array<number>(688).fill(0);
    baseKills[1] = 123;
    const mockHeader: any = {
      uuid: new Uint8Array(16),
      teamSpawns: [],
      partyingNpcs: [],
      anglerWhoFinishedToday: [],
      killCount: baseKills,
      claimableBanners: [],
      deprecatedManifestUint: null,
      worldManifestData: "",
      unknownHeaderTail: new Uint8Array(0),
      skyblockWorld: true,
      fastForwardTimeToDusk: true,
      moondialCooldown: 3,
    };
    const limits1461 = getWldVersionLimits(329, "relogic");
    const upHeader = sanitizeHeaderForVersion(mockHeader, 279, 329, limits1461);
    expect(upHeader.killCount.length).toBe(293);
    expect(upHeader.claimableBanners.length).toBe(293);
    expect(upHeader.killCount[69]).toBe(123);

    const downHeader = sanitizeHeaderForVersion(upHeader, 329, 279, limits1449);
    expect(downHeader.killCount.length).toBe(688);
    expect(downHeader.claimableBanners.length).toBe(0);
    expect(downHeader.killCount[1]).toBe(123);
    expect(downHeader.skyblockWorld).toBe(false);
    expect(downHeader.fastForwardTimeToDusk).toBe(false);
  });

  it("clears out-of-bounds Xindong furniture frames and removes orphaned container chests", () => {
    const tfi = makeTfi(755, [21, 88, 139]);
    const w = new BinaryWriter();

    // Index 0 (x=0,y=0): valid Chest (21) with valid fx=0, fy=0
    w.writeUInt8(0x02);
    w.writeUInt8(21);
    w.writeInt16(0);
    w.writeInt16(0);

    // Index 1 (x=0,y=1): Xindong Dresser (88) at (0, 1) with fx=3510 (>=1996)
    w.writeUInt8(0x02);
    w.writeUInt8(88);
    w.writeInt16(3510);
    w.writeInt16(0);

    // Index 2 (x=0,y=2): Xindong MusicBox (139) with fy=3636 (>=2016)
    w.writeUInt8(0x02);
    w.writeUInt8(139);
    w.writeInt16(36);
    w.writeInt16(3636);

    const res = sanitizeTilesSection(
      w.toUint8Array(),
      tfi,
      754,
      367,
      10,
      VANILLA_1461_TILE_FRAME_BOUNDS
    );
    expect(res.modified).toBe(true);
    expect(res.tilesCleared).toBe(2);
    expect(res.frameTilesCleared).toBe(2);
    expect(res.clearedContainerCoords.has("0,1")).toBe(true);
    expect(res.clearedContainerCoords.has("0,0")).toBe(false);

    const chestClean = sanitizeChestsForVersion(
      {
        legacyMaxItems: 40,
        chests: [
          { x: 0, y: 0, name: "合法箱", maxItems: 40, items: [] },
          { x: 0, y: 1, name: "国服梳妆台", maxItems: 40, items: [] },
        ],
      },
      getWldVersionLimits(329, "relogic"),
      res.clearedContainerCoords
    );
    expect(chestClean.orphanChestsRemoved).toBe(1);
    expect(chestClean.chests.chests.map((c) => c.name)).toEqual(["合法箱"]);
  });

  it("migrates chest overflowItems into legacy slots when downgrading below v294 and counts unplaceable overflow", () => {
    const fullItems = Array.from({ length: 40 }, () => ({ stack: 1, id: 1, prefix: 0 }));
    const partialItems = [
      { stack: 1, id: 75, prefix: 0 },
      ...Array.from({ length: 39 }, () => ({ stack: 0, id: 0, prefix: 0 })),
    ];
    const res = sanitizeChestsForVersion(
      {
        legacyMaxItems: 40,
        chests: [
          {
            x: 10,
            y: 20,
            name: "HasRoom",
            maxItems: 32767,
            items: partialItems,
            overflowItems: [{ slot: 5000, stack: 5, id: 29, prefix: 0 }],
          },
          {
            x: 12,
            y: 20,
            name: "FullChest",
            maxItems: 32767,
            items: fullItems,
            overflowItems: [{ slot: 5001, stack: 2, id: 29, prefix: 0 }],
          },
        ],
      },
      getWldVersionLimits(279, "xindong"),
      undefined,
      279
    );

    expect(res.chests.chests[0].maxItems).toBe(40);
    expect(res.chests.chests[0].overflowItems).toBeUndefined();
    expect(res.chests.chests[0].items[1]).toEqual({ stack: 5, id: 29, prefix: 0 });
    expect(res.chests.chests[1].maxItems).toBe(40);
    expect(res.chests.chests[1].overflowItems).toBeUndefined();
    expect(res.itemsCleared).toBe(1);
  });
});
