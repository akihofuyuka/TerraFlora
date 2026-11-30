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
  compileExcludeRegex,
  evaluateTombstoneClearPlan,
  filterSignsAfterTombstoneClear,
  isOfficialDeathMessage,
  removeTombstonesFromTilesSection,
  scanWorldTombstones,
  TOMBSTONE_TILE_ID,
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
  w.writeUInt8(f1);
  if (f1 & 1) w.writeUInt8(f2);
  w.writeUInt8(tileId);
  w.writeInt16(frameX);
  w.writeInt16(frameY);
  if (opts?.wallId) w.writeUInt8(opts.wallId);
}

describe("wldTileTools tombstone scanner & cleaner", () => {
  it("distinguishes official 1.4+/1.3 death messages from blank and custom tombstones", () => {
    expect(isOfficialDeathMessage("TestPlayer 被恶魔之眼杀死了。\n11/29/2026")).toBe(true);
    expect(isOfficialDeathMessage("TestPlayer was slain by Eye of Cthulhu.\n2026-11-29")).toBe(true);
    expect(isOfficialDeathMessage("Player 被史莱姆杀死了。")).toBe(true);
    expect(isOfficialDeathMessage("Player tried to swim in lava.")).toBe(true);

    expect(isOfficialDeathMessage("")).toBe(false);
    expect(isOfficialDeathMessage("   \n  ")).toBe(false);
    expect(isOfficialDeathMessage("2026-11-29 地狱直通车入口")).toBe(false);
    expect(isOfficialDeathMessage("好友纪念碑：通往主基地")).toBe(false);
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
    expect(parsed.editDisabledReason).toBeNull();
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
});
