import { describe, expect, it } from "vitest";
import { BinaryWriter } from "../binary";
import {
  buildEditedWldBlob,
  createEmptyProperties,
  parseWldFile,
  serializeFooterBytes,
  serializeHeaderFlagsSection,
  serializeSectionHeaderBytes,
} from "../wld";
import { serializeSignsSection, type WldSign } from "../wldSections";
import {
  ANNOUNCEMENT_BOX_TILE_ID,
  classifyWorldSigns,
  compileExcludeRegex,
  evaluateTombstoneClearPlan,
  filterSignsAfterTombstoneClear,
  isOfficialDeathMessage,
  purifyWorldTilesSection,
  removeTombstonesFromTilesSection,
  scanWorldInfection,
  scanWorldTombstones,
  TATTERED_SIGN_TILE_ID,
  TOMBSTONE_TILE_ID,
  WOODEN_SIGN_TILE_ID,
} from "../wldTileTools";

function makeTfi(count: number, bits: number[]): Uint8Array {
  const out = new Uint8Array(2 + Math.ceil(count / 8));
  out[0] = count & 0xff;
  out[1] = (count >> 8) & 0xff;
  for (const b of bits) {
    if (b < count) out[2 + (b >> 3)] |= 1 << (b & 7);
  }
  return out;
}

function writeFramedTile(
  w: BinaryWriter,
  tileId: number,
  frameX: number,
  frameY: number,
  opts?: { wallId?: number; redWire?: boolean }
) {
  let f1 = 2; // active tile
  let f2 = 0;
  if (opts?.wallId) f1 |= 4;
  if (opts?.redWire) {
    f1 |= 1;
    f2 |= 2;
  }
  if (tileId > 255) {
    f1 |= 32;
  }
  w.writeUInt8(f1);
  if (f1 & 1) w.writeUInt8(f2);
  if (tileId > 255) {
    w.writeUInt16(tileId);
  } else {
    w.writeUInt8(tileId);
  }
  w.writeInt16(frameX);
  w.writeInt16(frameY);
  if (opts?.wallId) w.writeUInt8(opts.wallId);
}

describe("wldTileTools tombstone scanner & cleaner", () => {
  it("distinguishes official 1.4+/1.3 death messages from blank and custom tombstones", () => {
    expect(isOfficialDeathMessage("TestPlayer 被恶魔之眼杀死了。\n11/29/2026")).toBe(true);
    expect(isOfficialDeathMessage("TestPlayer was slain by Eye of Cthulhu.\n2026-11-29")).toBe(true);
    expect(isOfficialDeathMessage("Player 被史莱姆杀死了。")).toBe(true);
    expect(isOfficialDeathMessage("Player 溺死了。")).toBe(true);
    expect(isOfficialDeathMessage("Player 淹死了。")).toBe(true);
    expect(isOfficialDeathMessage("Player 试图在熔岩中游泳。")).toBe(true);
    expect(isOfficialDeathMessage("Player 被掏空了，凶手是克苏鲁之眼。")).toBe(true);
    expect(isOfficialDeathMessage("Player tried to swim in lava.")).toBe(true);
    expect(isOfficialDeathMessage("Player was buried alive.")).toBe(true);
    expect(isOfficialDeathMessage("Player was burnt to a crisp.")).toBe(true);
    expect(isOfficialDeathMessage("Player fell to his death.")).toBe(true);
    expect(isOfficialDeathMessage("Player was sent to Ocram's House by Skeletron.")).toBe(true);

    expect(isOfficialDeathMessage("")).toBe(false);
    expect(isOfficialDeathMessage("   \n  ")).toBe(false);
    expect(isOfficialDeathMessage("2026-11-29 地狱直通车入口")).toBe(false);
    expect(isOfficialDeathMessage("好友纪念碑：通往主基地")).toBe(false);
    expect(isOfficialDeathMessage("Boss Arena Entrance")).toBe(false);
  });

  it("scans, filters by regex, keeps non-death & wooden signs untouched, and removes targeted tombstones", () => {
    // 8 columns x 2 rows = 16 tiles:
    // col 0-1: Death tombstone #1 (at 0,0) with wall=1 & redWire
    // col 2-3: Excluded boss-death tombstone #2 (at 2,0, style=1 -> frameX=36)
    // col 4-5: Custom note tombstone #3 (at 4,0)
    // col 6-7: Wooden sign tileId=55 (at 6,0) with death-like text
    const height = 2;
    const tfi = makeTfi(100, [55, TOMBSTONE_TILE_ID]);
    const w = new BinaryWriter();

    // Tombstone #1 at (0,0)..(1,1)
    writeFramedTile(w, TOMBSTONE_TILE_ID, 0, 0, { wallId: 1, redWire: true });
    writeFramedTile(w, TOMBSTONE_TILE_ID, 0, 18, { wallId: 1 });
    writeFramedTile(w, TOMBSTONE_TILE_ID, 18, 0);
    writeFramedTile(w, TOMBSTONE_TILE_ID, 18, 18);

    // Tombstone #2 at (2,0)..(3,1) (style 1)
    writeFramedTile(w, TOMBSTONE_TILE_ID, 36, 0);
    writeFramedTile(w, TOMBSTONE_TILE_ID, 36, 18);
    writeFramedTile(w, TOMBSTONE_TILE_ID, 54, 0);
    writeFramedTile(w, TOMBSTONE_TILE_ID, 54, 18);

    // Tombstone #3 at (4,0)..(5,1)
    writeFramedTile(w, TOMBSTONE_TILE_ID, 0, 0);
    writeFramedTile(w, TOMBSTONE_TILE_ID, 0, 18);
    writeFramedTile(w, TOMBSTONE_TILE_ID, 18, 0);
    writeFramedTile(w, TOMBSTONE_TILE_ID, 18, 18);

    // Normal wooden sign (tile 55) at (6,0)..(7,1)
    writeFramedTile(w, 55, 0, 0);
    writeFramedTile(w, 55, 0, 18);
    writeFramedTile(w, 55, 18, 0);
    writeFramedTile(w, 55, 18, 18);

    const sec1Bytes = w.toUint8Array();
    const signs: WldSign[] = [
      { x: 0, y: 0, text: "TestPlayer 被蓝史莱姆杀死了。\n11/29/2026" },
      { x: 2, y: 0, text: "TestPlayer 被月球领主撕碎了。\n11/29/2026" },
      { x: 4, y: 0, text: "地狱直通车入口" },
      { x: 6, y: 0, text: "木牌记录：月球领主纪念碑。\n11/29/2026" },
    ];

    const scanned = scanWorldTombstones(sec1Bytes, tfi, height, signs);
    expect(scanned.tombstones.length).toBe(3);
    expect(scanned.nonTombstoneSignsCount).toBe(1);
    expect(scanned.orphanSignsCount).toBe(0);
    expect(scanned.tombstones[0].isDeathMessage).toBe(true);
    expect(scanned.tombstones[1].style).toBe(1);
    expect(scanned.tombstones[2].isDeathMessage).toBe(false);

    const { regex, error } = compileExcludeRegex("月球领主");
    expect(error).toBeNull();
    const plan = evaluateTombstoneClearPlan(scanned.tombstones, {
      includeNonDeath: false,
      excludeRegex: regex,
    });
    expect(plan.map((e) => e.reason)).toEqual(["clear", "regex_excluded", "custom_kept"]);

    const nonDeathOnly = evaluateTombstoneClearPlan(scanned.tombstones, {
      includeDeath: false,
      includeNonDeath: true,
      excludeRegex: null,
    });
    expect(nonDeathOnly.map((e) => e.willClear)).toEqual([false, false, true]);

    const targetKeys = new Set(plan.filter((e) => e.willClear).map((e) => e.item.key));
    expect(Array.from(targetKeys)).toEqual(["0,0"]);

    const cleanedSec1 = removeTombstonesFromTilesSection(sec1Bytes, tfi, height, targetKeys);
    expect(cleanedSec1.modified).toBe(true);
    expect(cleanedSec1.tilesCleared).toBe(4);

    // 已清理墓碑保留背景墙与电线
    expect(cleanedSec1.bytes[0]).toBe(1 | 4); // f2 | wall, active tile cleared
    expect(cleanedSec1.bytes[1]).toBe(2); // redWire kept
    expect(cleanedSec1.bytes[2]).toBe(1); // wall=1 kept

    const signRes = filterSignsAfterTombstoneClear(signs, targetKeys);
    expect(signRes.signsRemoved).toBe(1);
    expect(signRes.signs.map((s) => `${s.x},${s.y}`)).toEqual(["2,0", "4,0", "6,0"]);

    const rescan = scanWorldTombstones(cleanedSec1.bytes, tfi, height, signRes.signs);
    expect(rescan.tombstones.length).toBe(2);
    expect(rescan.nonTombstoneSignsCount).toBe(1);
  });

  it("rebuilds full .wld blob cleanly when overrideTilesBytes modifies Section 1 size", async () => {
    const tfi = makeTfi(693, [TOMBSTONE_TILE_ID, 55]);
    const props = createEmptyProperties();
    props.worldName = "GraveWorld";
    props.worldId = 424242;
    props.maxTilesX = 4;
    props.maxTilesY = 2;
    props.treeTopVariations = Array.from({ length: 13 }, (_, i) => i);
    props.killCount = new Array<number>(688).fill(0);

    const sec0 = serializeHeaderFlagsSection(props, 279);
    const w = new BinaryWriter();
    // (0,0)-(1,1): Death tombstone; (2,0)-(3,1): Wooden sign
    writeFramedTile(w, TOMBSTONE_TILE_ID, 0, 0, { wallId: 1 });
    writeFramedTile(w, TOMBSTONE_TILE_ID, 0, 18);
    writeFramedTile(w, TOMBSTONE_TILE_ID, 18, 0);
    writeFramedTile(w, TOMBSTONE_TILE_ID, 18, 18);
    writeFramedTile(w, 55, 0, 0);
    writeFramedTile(w, 55, 0, 18);
    writeFramedTile(w, 55, 18, 0);
    writeFramedTile(w, 55, 18, 18);
    const sec1 = w.toUint8Array();

    const sec2 = new Uint8Array(4); // 0 chests (int16=0, maxItems=40 -> 4 bytes)
    new DataView(sec2.buffer).setInt16(2, 40, true);
    const sec3 = serializeSignsSection([
      { x: 0, y: 0, text: "Player 被史莱姆杀死了。\n11/29/2026" },
      { x: 2, y: 0, text: "普通告示牌" },
    ]);
    const secEmpty = new Uint8Array(8);
    const secCp = new Uint8Array([0]);
    const secs = [sec0, sec1, sec2, sec3, secEmpty, secEmpty, secEmpty, secEmpty, secEmpty, secCp];
    const ptr0 = 26 + 11 * 4 + tfi.length;
    const ptrs = new Array<number>(11);
    ptrs[0] = ptr0;
    for (let i = 0; i < 10; i++) ptrs[i + 1] = ptrs[i] + secs[i].length;
    const header = serializeSectionHeaderBytes(279, "relogic", 2, 1, 0n, false, ptrs, tfi);
    const footer = serializeFooterBytes("GraveWorld", 424242);

    const origBlob = new Blob([header as BlobPart, ...(secs as BlobPart[]), footer as BlobPart]);
    const parsed = await parseWldFile(origBlob, "grave.wld");
    expect(parsed.editDisabledCode).toBeNull();
    expect(parsed.canEditProperties).toBe(true);
    expect(parsed.canEditSigns).toBe(true);

    const scanned = scanWorldTombstones(sec1, parsed.rawTileFrameImportant, 2, parsed.signs);
    expect(scanned.tombstones.length).toBe(1);
    expect(scanned.nonTombstoneSignsCount).toBe(1);

    const keys = new Set(["0,0"]);
    const cleaned = removeTombstonesFromTilesSection(sec1, parsed.rawTileFrameImportant, 2, keys);
    expect(cleaned.bytes.length).toBeLessThan(sec1.length);
    parsed.signs = filterSignsAfterTombstoneClear(parsed.signs, keys).signs;

    const outBlob = buildEditedWldBlob(origBlob, parsed, "relogic", cleaned.bytes);
    const reparsed = await parseWldFile(outBlob, "cleaned.wld");
    expect(reparsed.footerVerified).toBe(true);
    expect(reparsed.signs).toEqual([{ x: 2, y: 0, text: "普通告示牌" }]);

    const outBuf = new Uint8Array(await outBlob.arrayBuffer());
    const newSec1 = outBuf.subarray(reparsed.sectionPointers[1], reparsed.sectionPointers[2]);
    expect(newSec1.length).toBe(cleaned.bytes.length);
    const rescan = scanWorldTombstones(newSec1, reparsed.rawTileFrameImportant, 2, reparsed.signs);
    expect(rescan.tombstones.length).toBe(0);
    expect(rescan.nonTombstoneSignsCount).toBe(1);
  });

  it("classifies wooden signs, tattered signs, announcement boxes, tombstones, and orphan signs", () => {
    // 5 columns x 2 rows = 10 tiles:
    // (0,0): wooden sign (55)
    // (1,0): announcement box (425)
    // (2,0): tattered wood sign (573)
    // (3,0): tombstone (85, style 5 -> frameX=180 -> 金十字墓碑)
    // (4,0): empty / air
    const height = 2;
    const tfi = makeTfi(600, [
      WOODEN_SIGN_TILE_ID,
      TOMBSTONE_TILE_ID,
      ANNOUNCEMENT_BOX_TILE_ID,
      TATTERED_SIGN_TILE_ID,
    ]);
    const w = new BinaryWriter();

    writeFramedTile(w, WOODEN_SIGN_TILE_ID, 0, 0);
    w.writeUInt8(0); // (0,1) air
    writeFramedTile(w, ANNOUNCEMENT_BOX_TILE_ID, 0, 0);
    w.writeUInt8(0); // (1,1) air
    writeFramedTile(w, TATTERED_SIGN_TILE_ID, 0, 0);
    w.writeUInt8(0); // (2,1) air
    writeFramedTile(w, TOMBSTONE_TILE_ID, 180, 0);
    w.writeUInt8(0); // (3,1) air
    w.writeUInt8(0); // (4,0) air
    w.writeUInt8(0); // (4,1) air

    const sec1 = w.toUint8Array();
    // Deliberately unsorted order in signs array
    const signs: WldSign[] = [
      { x: 3, y: 0, text: "RIP" },
      { x: 4, y: 0, text: "orphan" },
      { x: 1, y: 0, text: "Boss Spawned!" },
      { x: 2, y: 0, text: "Old Sign" },
      { x: 0, y: 0, text: "Home" },
    ];

    const classified = classifyWorldSigns(sec1, tfi, height, signs);
    expect(classified.map((c) => c.kind)).toEqual([
      "tombstone",
      "unknown",
      "announcementBox",
      "tatteredSign",
      "sign",
    ]);
    expect(classified[0].style).toBe(5);
    expect(classified[0].filterGroup).toBe("tombstone");
    expect(classified[2].itemId).toBe(3617);
    expect(classified[3].itemId).toBe(4710);
    expect(classified[4].itemId).toBe(171);
  });

  it("scans and selectively purifies corruption, crimson, and hallow tiles and walls while preserving wiring, paint, bricks, and altars", () => {
    // 8 entries covering:
    // 1. CorruptJungleGrass (661, 2-byte tileId) x 3 (rle=2) with CorruptGrassEcho wall (264, wallHi=1) + tileColor=5
    // 2. CorruptThorns (32) x 1 with wall=EbonstoneUnsafe (3) + redWire
    // 3. CorruptPlants (24, framed) x 1
    // 4. Crimsand (234) x 2 (rle=1) + slope(halfBrick f2|=16) + CrimsonUnsafe1 wall (192)
    // 5. HallowedGrass (109) x 1 + HallowSandstoneEcho wall (307, wallHi=1)
    // 6. EbonstoneBrick (152, player brick) + Demon Altar (26, framed) -> untouched
    const tfi = makeTfi(700, [24, 26, 110, 113, 201]);
    const w = new BinaryWriter();

    const writeSimpleTile = (
      tileId: number | null,
      opts?: { wallId?: number; tileColor?: number; halfBrick?: boolean; redWire?: boolean; rle?: number }
    ) => {
      let f1 = 0;
      let f2 = 0;
      let f3 = 0;
      if (tileId !== null) {
        f1 |= 2;
        if (tileId > 255) f1 |= 32;
      }
      if (opts?.wallId) {
        f1 |= 4;
        if (opts.wallId > 255) f3 |= 64;
      }
      if (opts?.tileColor) f3 |= 8;
      if (opts?.halfBrick) f2 |= 16;
      if (opts?.redWire) f2 |= 2;
      const rle = opts?.rle ?? 0;
      if (rle > 0 && rle <= 255) f1 |= 64;

      if (f3 !== 0) f2 |= 1;
      if (f2 !== 0) f1 |= 1;

      w.writeUInt8(f1);
      if (f1 & 1) {
        w.writeUInt8(f2);
        if (f2 & 1) w.writeUInt8(f3);
      }
      if (tileId !== null) {
        if (tileId > 255) w.writeUInt16(tileId);
        else w.writeUInt8(tileId);
        if (opts?.tileColor) w.writeUInt8(opts.tileColor);
      }
      if (opts?.wallId) {
        w.writeUInt8(opts.wallId & 0xff);
      }
      if (opts?.wallId && opts.wallId > 255) {
        w.writeUInt8((opts.wallId >> 8) & 0xff);
      }
      if (rle > 0) w.writeUInt8(rle);
    };

    // 1. CorruptJungleGrass (661) x3 + CorruptGrassEcho (264) + tileColor=5
    writeSimpleTile(661, { wallId: 264, tileColor: 5, rle: 2 });
    // 2. CorruptThorns (32) x1 + EbonstoneUnsafe (3) + redWire
    writeSimpleTile(32, { wallId: 3, redWire: true });
    // 3. CorruptPlants (24, framed) x1
    writeFramedTile(w, 24, 18, 0);
    // 4. Crimsand (234) x2 + halfBrick + CrimsonUnsafe1 (192)
    writeSimpleTile(234, { wallId: 192, halfBrick: true, rle: 1 });
    // 5. HallowedGrass (109) x1 + HallowSandstoneEcho (307)
    writeSimpleTile(109, { wallId: 307 });
    // 6. EbonstoneBrick (152) x1 + Demon Altar (26) x1
    writeSimpleTile(152);
    writeFramedTile(w, 26, 0, 0);

    const sec1 = w.toUint8Array();
    const scan = scanWorldInfection(sec1, tfi);
    expect(scan).toEqual({
      totalTiles: 10,
      corruption: { tiles: 5, walls: 4 }, // 661*3 + 32*1 + 24*1; walls: 264*3 + 3*1
      crimson: { tiles: 2, walls: 2 },
      hallow: { tiles: 1, walls: 1 },
    });

    // Purify ONLY corruption + crimson (keep hallow untouched)
    const partial = purifyWorldTilesSection(sec1, tfi, {
      corruption: true,
      crimson: true,
      hallow: false,
    });
    expect(partial.modified).toBe(true);
    expect(partial.tilesConverted).toBe(5); // 661*3 -> 60*3, 234*2 -> 53*2
    expect(partial.tilesCleared).toBe(2); // 32*1 + 24*1
    expect(partial.wallsConverted).toBe(6); // 264*3 -> 66*3, 3*1 -> 1*1, 192*2 -> 212*2

    const afterPartial = scanWorldInfection(partial.bytes, tfi);
    expect(afterPartial).toEqual({
      totalTiles: 10,
      corruption: { tiles: 0, walls: 0 },
      crimson: { tiles: 0, walls: 0 },
      hallow: { tiles: 1, walls: 1 },
    });

    // Purify remaining hallow
    const full = purifyWorldTilesSection(partial.bytes, tfi, {
      corruption: true,
      crimson: true,
      hallow: true,
    });
    expect(full.modified).toBe(true);
    expect(full.tilesConverted).toBe(1); // 109 -> 2
    expect(full.wallsConverted).toBe(1); // 307 -> 275 (wallHi=1)

    const afterFull = scanWorldInfection(full.bytes, tfi);
    expect(afterFull).toEqual({
      totalTiles: 10,
      corruption: { tiles: 0, walls: 0 },
      crimson: { tiles: 0, walls: 0 },
      hallow: { tiles: 0, walls: 0 },
    });

    // No-op re-run stays unmodified
    const noop = purifyWorldTilesSection(full.bytes, tfi, {
      corruption: true,
      crimson: true,
      hallow: true,
    });
    expect(noop.modified).toBe(false);
  });
});
