import { describe, expect, it } from "vitest";
import { BinaryWriter } from "../binary";
import { AppError } from "../errors";
import type { EditionType } from "../plr";
import {
  ANGLER_QUEST_FISH,
  CREATIVE_POWER_IDS,
  MOON_STYLE_LABELS,
  buildEditedWldBlob,
  buildPatchedWldBlob,
  dotNetTimestampToLocalInput,
  formatDotNetTimestamp,
  formatFileSize,
  formatFullWorldSeed,
  formatWorldClock,
  formatWorldUuid,
  generateRandomWorldUuid,
  getCreativePowerBool,
  getCreativePowerFloat,
  localInputToDotNetTimestamp,
  parseWldFile,
  parseWldHeader,
  parseWorldUuid,
  serializeCreativePowersSection,
  serializeHeaderFlagsSection,
  setCreativePowerBool,
  setCreativePowerFloat,
  type WldCreativePowerEntry,
  type WldWorldProperties,
} from "../wld";
import {
  parseBestiarySection,
  parseChestsSection,
  parseNpcsSection,
  parseSignsSection,
  serializeBestiarySection,
  serializeChestsSection,
  serializeNpcsSection,
  serializeSignsSection,
  type WldChestsSection,
  type WldNpcsSection,
} from "../wldSections";

function buildMockWldBytes(opts: {
  version: number;
  edition: EditionType;
  fileType?: number;
  revision?: number;
  isFavorite?: boolean;
  worldName: string;
  seed?: string;
  worldId?: number;
  maxTilesX: number;
  maxTilesY: number;
  gameMode: number;
}): Uint8Array {
  const headerWriter = new BinaryWriter();
  headerWriter.writeString(opts.worldName);
  if (opts.version >= 179) {
    headerWriter.writeString(opts.seed ?? "");
    headerWriter.writeUInt64(0x0001000400040009n);
  }
  if (opts.version >= 181) {
    headerWriter.writeBytes(new Uint8Array(16).fill(0xab));
  }
  headerWriter.writeInt32(opts.worldId ?? 123456789);
  headerWriter.writeInt32(0);
  headerWriter.writeInt32(opts.maxTilesX * 16);
  headerWriter.writeInt32(0);
  headerWriter.writeInt32(opts.maxTilesY * 16);
  headerWriter.writeInt32(opts.maxTilesY);
  headerWriter.writeInt32(opts.maxTilesX);
  if (opts.version >= 209) {
    headerWriter.writeInt32(opts.gameMode);
  } else if (opts.version >= 112) {
    headerWriter.writeBoolean(opts.gameMode === 1);
  }
  const section1 = headerWriter.toUint8Array();

  const sectionCount = 11;
  const section1Offset = 26 + sectionCount * 4;

  const w = new BinaryWriter();
  w.writeInt32(opts.version);
  w.writeBytes(new TextEncoder().encode(opts.edition));
  w.writeUInt8(opts.fileType ?? 2);
  w.writeUInt32(opts.revision ?? 5);
  w.writeUInt64(opts.isFavorite ? 1n : 0n);
  w.writeInt16(sectionCount);
  w.writeInt32(section1Offset);
  for (let i = 1; i < sectionCount; i++) {
    w.writeInt32(section1Offset + section1.length + i * 4);
  }
  w.writeBytes(section1);
  w.writeBytes(new Uint8Array([0xde, 0xad, 0xbe, 0xef]));
  return w.toUint8Array();
}

function buildFullMockWld(opts: {
  version: number;
  edition: EditionType;
  worldName?: string;
  seed?: string;
  worldId?: number;
  gameMode?: number;
  isFavorite?: boolean;
  isCrimson?: boolean;
  hardMode?: boolean;
  creativePowers?: WldCreativePowerEntry[];
  unknownHeaderTail?: Uint8Array;
}): {
  bytes: Uint8Array;
  middlePayload: Uint8Array;
  sectionCount: number;
} {
  const version = opts.version;
  const worldName = opts.worldName ?? "TestWorld";
  const worldId = opts.worldId ?? 778899;

  const props: WldWorldProperties = {
    worldName,
    seed: opts.seed ?? "5162020",
    worldGenVersion: 0x0001000400050000n,
    uuid: new Uint8Array(16).fill(0x42),
    worldId,
    leftWorld: 0,
    rightWorld: 4200 * 16,
    topWorld: 0,
    bottomWorld: 1200 * 16,
    maxTilesY: 1200,
    maxTilesX: 4200,
    gameMode: opts.gameMode ?? 2,
    drunkWorld: false,
    getGoodWorld: false,
    tenthAnniversaryWorld: false,
    dontStarveWorld: false,
    notTheBeesWorld: false,
    remixWorld: false,
    noTrapsWorld: false,
    zenithWorld: false,
    skyblockWorld: false,
    vampireSeed: false,
    infectedSeed: false,
    teamBasedSpawnsSeed: false,
    teamSpawns: version >= 297 ? [{ x: 100, y: 200 }] : [],
    dualDungeonsSeed: false,
    moreLightningSeed: false,
    noLightningSeed: false,
    noSpidersSeed: false,
    creationTime: 638000000000000000n,
    lastPlayed: 638100000000000000n,
    moonType: 2,
    treeX: [1000, 2000, 3000],
    treeStyle: [1, 2, 3, 4],
    caveBackX: [900, 1800, 2700],
    caveBackStyle: [0, 1, 2, 3],
    iceBackStyle: 1,
    jungleBackStyle: 2,
    hellBackStyle: 0,
    bgStyles: [1, 2, 3, 4, 5, 6, 7, 8],
    mushroomBg: 1,
    underworldBg: 2,
    bgTree2: 1,
    bgTree3: 2,
    bgTree4: 3,
    treeTopVariations: Array.from({ length: 13 }, (_, i) => i),
    cloudBgActive: 0,
    numClouds: 120,
    windSpeedTarget: 0.25,
    spawnX: 2100,
    spawnY: 320,
    surfaceLayer: 340.5,
    rockLayer: 520.25,
    dungeonX: 450,
    dungeonY: 310,
    time: 13500,
    dayTime: true,
    moonPhase: 3,
    bloodMoon: false,
    eclipse: false,
    sundialCooldown: 1,
    fastForwardTimeToDawn: false,
    fastForwardTimeToDusk: false,
    moondialCooldown: 2,
    isCrimson: opts.isCrimson ?? true,
    hardMode: opts.hardMode ?? true,
    afterPartyOfDoom: false,
    shadowOrbSmashed: true,
    spawnMeteor: false,
    shadowOrbCount: 2,
    altarCount: 3,
    cultistDelay: 86400,
    downedSlimeKing: true,
    downedBoss1: true,
    downedBoss2: true,
    downedQueenBee: false,
    downedBoss3: true,
    downedDeerclops: false,
    downedQueenSlime: false,
    downedMechBoss1: true,
    downedMechBoss2: false,
    downedMechBoss3: false,
    downedMechBossAny: true,
    downedPlantBoss: false,
    downedGolemBoss: false,
    downedFishron: false,
    downedEmpressOfLight: false,
    downedAncientCultist: false,
    downedMoonlord: false,
    downedGoblins: true,
    downedClown: false,
    downedFrost: false,
    downedPirates: false,
    downedMartians: false,
    downedHalloweenTree: false,
    downedHalloweenKing: false,
    downedChristmasTree: false,
    downedChristmasSantank: false,
    downedChristmasIceQueen: false,
    downedDD2InvasionT1: true,
    downedDD2InvasionT2: false,
    downedDD2InvasionT3: false,
    downedTowerSolar: false,
    downedTowerVortex: false,
    downedTowerNebula: false,
    downedTowerStardust: false,
    towerActiveSolar: false,
    towerActiveVortex: false,
    towerActiveNebula: false,
    towerActiveStardust: false,
    lunarApocalypseIsUp: false,
    savedGoblin: true,
    savedWizard: true,
    savedMech: true,
    savedAngler: true,
    savedStylist: false,
    savedTaxCollector: false,
    savedGolfer: false,
    savedBartender: true,
    combatBookWasUsed: true,
    combatBookVolumeTwoWasUsed: false,
    peddlersSatchelWasUsed: true,
    boughtCat: true,
    boughtDog: false,
    boughtBunny: false,
    unlockedMerchantSpawn: true,
    unlockedDemolitionistSpawn: true,
    unlockedPartyGirlSpawn: false,
    unlockedDyeTraderSpawn: true,
    unlockedTruffleSpawn: false,
    unlockedArmsDealerSpawn: true,
    unlockedNurseSpawn: true,
    unlockedPrincessSpawn: false,
    unlockedSlimeBlueSpawn: true,
    unlockedSlimeGreenSpawn: false,
    unlockedSlimeOldSpawn: false,
    unlockedSlimePurpleSpawn: false,
    unlockedSlimeRainbowSpawn: false,
    unlockedSlimeRedSpawn: false,
    unlockedSlimeYellowSpawn: false,
    unlockedSlimeCopperSpawn: false,
    anglerWhoFinishedToday: ["Alice", "Bob"],
    anglerQuest: 12,
    raining: false,
    rainTime: 0,
    maxRain: 0,
    slimeRainTime: 0,
    invasionDelay: 0,
    invasionSize: 0,
    invasionSizeStart: 0,
    invasionType: 0,
    invasionX: 2100,
    partyManual: false,
    partyGenuine: false,
    partyCooldown: 0,
    partyingNpcs: [17, 19],
    sandstormHappening: false,
    sandstormTimeLeft: 0,
    sandstormSeverity: 0,
    sandstormIntendedSeverity: 0,
    lanternNightCooldown: 0,
    lanternNightGenuine: false,
    lanternNightManual: false,
    lanternNightNextNightIsGenuine: false,
    forceHalloweenForToday: false,
    forceXMasForToday: false,
    forceHalloweenForever: false,
    forceXMasForever: false,
    tempMeteorShowerCount: 1,
    tempCoinRain: 2,
    savedOreTiersCopper: 7,
    savedOreTiersIron: 167,
    savedOreTiersSilver: 9,
    savedOreTiersGold: 169,
    savedOreTiersCobalt: 107,
    savedOreTiersMythril: 222,
    savedOreTiersAdamantite: 111,
    killCount: [10, 20, 30],
    claimableBanners: version >= 289 ? [1, 0, 2] : [],
    deprecatedManifestUint: version >= 299 && version < 313 ? 0 : null,
    worldManifestData: version >= 299 ? "{}" : "",
    unknownHeaderTail: opts.unknownHeaderTail ?? new Uint8Array(0),
  };

  const headerFlagsBytes = serializeHeaderFlagsSection(props, version);
  const rawTileFrameImportant = new Uint8Array([0x02, 0x00, 0xaa, 0x55]);
  const sectionCount = version >= 220 ? 11 : 10;

  // 模拟中间区块（Tiles + Chests + Signs + NPCs + TileEntities + PressurePlates + TownManager + Bestiary）
  const chunkSizes = [64, 16, 12, 24, 18, 8, 10, 20];
  const middleChunks = chunkSizes.map((sz, idx) =>
    new Uint8Array(sz).map((_, j) => (idx * 31 + j * 7) & 0xff)
  );
  const middleWriter = new BinaryWriter();
  for (const c of middleChunks) middleWriter.writeBytes(c);
  const middlePayload = middleWriter.toUint8Array();

  const cpBytes =
    version >= 220
      ? serializeCreativePowersSection(
          opts.creativePowers ?? [
            { id: CREATIVE_POWER_IDS.time_setfrozen, kind: "bool", value: false },
            { id: CREATIVE_POWER_IDS.time_setspeed, kind: "float", value: 0.5 },
            { id: CREATIVE_POWER_IDS.biomespread_setfrozen, kind: "bool", value: true },
          ]
        )
      : new Uint8Array(0);

  const footerWriter = new BinaryWriter();
  footerWriter.writeBoolean(true);
  footerWriter.writeString(worldName);
  footerWriter.writeInt32(worldId);
  const footerBytes = footerWriter.toUint8Array();

  const sec0 = 26 + sectionCount * 4 + rawTileFrameImportant.length;
  const sec1 = sec0 + headerFlagsBytes.length;

  const ptrs: number[] = [sec0, sec1];
  let cursor = sec1;
  for (const c of middleChunks) {
    cursor += c.length;
    ptrs.push(cursor);
  }
  if (version >= 220) {
    cursor += cpBytes.length;
    ptrs.push(cursor); // sectionPointers[10] == footerStart
  }

  const out = new BinaryWriter();
  out.writeInt32(version);
  out.writeBytes(new TextEncoder().encode(opts.edition));
  out.writeUInt8(2);
  out.writeUInt32(7);
  out.writeUInt64(opts.isFavorite ? 1n : 0n);
  out.writeInt16(sectionCount);
  for (const ptr of ptrs) out.writeInt32(ptr);
  out.writeBytes(rawTileFrameImportant);
  out.writeBytes(headerFlagsBytes);
  out.writeBytes(middlePayload);
  if (version >= 220) {
    out.writeBytes(cpBytes);
  }
  out.writeBytes(footerBytes);

  return {
    bytes: out.toUint8Array(),
    middlePayload,
    sectionCount,
  };
}

describe("wld header parser & signature patcher", () => {
  it("parses v279 relogic medium master world header correctly", () => {
    const bytes = buildMockWldBytes({
      version: 279,
      edition: "relogic",
      revision: 12,
      isFavorite: true,
      worldName: "Sakura Haven",
      seed: "for the worthy",
      worldId: 987654,
      maxTilesX: 6400,
      maxTilesY: 1800,
      gameMode: 2,
    });

    const info = parseWldHeader(bytes, "Sakura_Haven.wld", bytes.length);
    expect(info.version).toBe(279);
    expect(info.edition).toBe("relogic");
    expect(info.magicOffset).toBe(4);
    expect(info.fileType).toBe(2);
    expect(info.revision).toBe(12);
    expect(info.isFavorite).toBe(true);
    expect(info.worldName).toBe("Sakura Haven");
    expect(info.seed).toBe("for the worthy");
    expect(info.worldId).toBe(987654);
    expect(info.maxTilesX).toBe(6400);
    expect(info.maxTilesY).toBe(1800);
    expect(info.sizeLabel).toBe("中世界");
    expect(info.gameMode).toBe(2);
    expect(info.gameModeLabel).toBe("大师模式");
  });

  it("parses v329 xindong large journey world and v194 small expert world", () => {
    const v329 = buildMockWldBytes({
      version: 329,
      edition: "xindong",
      worldName: "心动大世界",
      seed: "celebrationmk10",
      maxTilesX: 8400,
      maxTilesY: 2400,
      gameMode: 3,
    });
    const info329 = parseWldHeader(v329, "xd.wld", v329.length);
    expect(info329.version).toBe(329);
    expect(info329.edition).toBe("xindong");
    expect(info329.worldName).toBe("心动大世界");
    expect(info329.sizeLabel).toBe("大世界");
    expect(info329.gameModeLabel).toBe("旅途模式");

    const v194 = buildMockWldBytes({
      version: 194,
      edition: "relogic",
      worldName: "Classic135",
      seed: "12345",
      maxTilesX: 4200,
      maxTilesY: 1200,
      gameMode: 1,
    });
    const info194 = parseWldHeader(v194, "c135.wld", v194.length);
    expect(info194.version).toBe(194);
    expect(info194.sizeLabel).toBe("小世界");
    expect(info194.gameMode).toBe(1);
    expect(info194.gameModeLabel).toBe("专家模式");
  });

  it("rejects .plr files and invalid buffers", () => {
    const plrLike = buildMockWldBytes({
      version: 279,
      edition: "relogic",
      fileType: 3,
      worldName: "NotAWorld",
      maxTilesX: 4200,
      maxTilesY: 1200,
      gameMode: 0,
    });
    expect(() => parseWldHeader(plrLike, "char.plr", plrLike.length)).toThrowError(AppError);

    const garbage = new Uint8Array(64).fill(0xaa);
    expect(() => parseWldHeader(garbage, "bad.wld", garbage.length)).toThrowError(AppError);
  });

  it("patches only the 7-byte magic signature while keeping exact byte length and payload", async () => {
    const orig = buildMockWldBytes({
      version: 279,
      edition: "relogic",
      worldName: "Bridge World",
      seed: "5162020",
      maxTilesX: 4200,
      maxTilesY: 1200,
      gameMode: 0,
    });
    const origBlob = new Blob([orig.slice().buffer], { type: "application/octet-stream" });

    const toChina = buildPatchedWldBlob(origBlob, 4, "xindong");
    const chinaBytes = new Uint8Array(await toChina.arrayBuffer());
    expect(chinaBytes.length).toBe(orig.length);
    expect(new TextDecoder().decode(chinaBytes.subarray(4, 11))).toBe("xindong");
    expect(chinaBytes.subarray(0, 4)).toEqual(orig.subarray(0, 4));
    expect(chinaBytes.subarray(11)).toEqual(orig.subarray(11));

    const chinaParsed = parseWldHeader(chinaBytes, "Bridge.wld", chinaBytes.length);
    expect(chinaParsed.edition).toBe("xindong");
    expect(chinaParsed.worldName).toBe("Bridge World");

    const backToGlobal = buildPatchedWldBlob(toChina, 4, "relogic");
    const globalBytes = new Uint8Array(await backToGlobal.arrayBuffer());
    expect(globalBytes).toEqual(orig);
  });

  it("round-trips full world properties across v194, v248, v279, v318, and v329 byte-for-byte", async () => {
    const versions = [194, 248, 279, 318, 329];
    for (const ver of versions) {
      const { bytes } = buildFullMockWld({
        version: ver,
        edition: ver === 329 ? "xindong" : "relogic",
        worldName: `World-${ver}`,
        gameMode: ver >= 209 ? 3 : 1,
        isFavorite: ver % 2 === 1,
      });
      const blob = new Blob([bytes.slice().buffer], { type: "application/octet-stream" });
      const parsed = await parseWldFile(blob, `v${ver}.wld`);
      expect(parsed.canEditProperties).toBe(true);
      expect(parsed.footerVerified).toBe(true);

      const exported = buildEditedWldBlob(
        blob,
        parsed,
        parsed.edition === "xindong" ? "xindong" : "relogic"
      );
      const outBytes = new Uint8Array(await exported.arrayBuffer());
      expect(outBytes).toEqual(bytes);
    }
  });

  it("edits variable-length fields, recalculates pointers, syncs footer, and preserves middle payload", async () => {
    const { bytes, middlePayload } = buildFullMockWld({
      version: 329,
      edition: "relogic",
      worldName: "OldName",
      seed: "12345",
      worldId: 1001,
      gameMode: 0,
      isFavorite: false,
      isCrimson: false,
      hardMode: false,
    });
    const origBlob = new Blob([bytes.slice().buffer], { type: "application/octet-stream" });
    const data = await parseWldFile(origBlob, "test329.wld");
    expect(data.canEditProperties).toBe(true);
    expect(data.hasCreativePowers).toBe(true);

    const oldSec1 = data.sectionPointers[1];
    const oldSec9 = data.sectionPointers[9];
    const oldSec10 = data.sectionPointers[10];

    // 修改变长字段（中文名称、种子）、开关与创意权限
    data.isFavorite = true;
    data.props!.worldName = "樱花樱桃小世界";
    data.props!.worldId = 999888;
    data.props!.seed = "getfixedboi|for the worthy";
    data.props!.gameMode = 3;
    data.props!.isCrimson = true;
    data.props!.hardMode = true;
    data.props!.downedMoonlord = true;
    data.props!.unlockedPrincessSpawn = true;
    data.props!.savedOreTiersCobalt = 221;
    data.props!.anglerWhoFinishedToday = [];

    // 修改并新增 CreativePower 条目（改变 section 9 长度）
    setCreativePowerBool(data.creativePowers, CREATIVE_POWER_IDS.rain_setfrozen, true);
    setCreativePowerFloat(data.creativePowers, CREATIVE_POWER_IDS.setdifficulty, 1);

    const editedBlob = buildEditedWldBlob(origBlob, data, "xindong");
    const editedBytes = new Uint8Array(await editedBlob.arrayBuffer());
    const reparsed = await parseWldFile(editedBlob, "test329.wld");

    expect(reparsed.canEditProperties).toBe(true);
    expect(reparsed.edition).toBe("xindong");
    expect(reparsed.isFavorite).toBe(true);
    expect(reparsed.worldName).toBe("樱花樱桃小世界");
    expect(reparsed.worldId).toBe(999888);
    expect(reparsed.props!.seed).toBe("getfixedboi|for the worthy");
    expect(reparsed.props!.gameMode).toBe(3);
    expect(reparsed.props!.isCrimson).toBe(true);
    expect(reparsed.props!.hardMode).toBe(true);
    expect(reparsed.props!.downedMoonlord).toBe(true);
    expect(reparsed.props!.unlockedPrincessSpawn).toBe(true);
    expect(reparsed.props!.savedOreTiersCobalt).toBe(221);
    expect(reparsed.props!.anglerWhoFinishedToday).toEqual([]);

    expect(getCreativePowerBool(reparsed.creativePowers, CREATIVE_POWER_IDS.rain_setfrozen)).toBe(true);
    expect(getCreativePowerFloat(reparsed.creativePowers, CREATIVE_POWER_IDS.setdifficulty)).toBe(1);

    // 验证指针精确偏移
    const headerDelta = reparsed.sectionPointers[1] - oldSec1;
    const cpDelta = (reparsed.sectionPointers[10] - reparsed.sectionPointers[9]) - (oldSec10 - oldSec9);
    expect(reparsed.sectionPointers[9]).toBe(oldSec9 + headerDelta);
    expect(reparsed.sectionPointers[10]).toBe(oldSec10 + headerDelta + cpDelta);

    // 验证中间物块/宝箱/NPC/图鉴原始字节序列 100% 保持不变
    const newMiddle = editedBytes.subarray(reparsed.sectionPointers[1], reparsed.sectionPointers[9]);
    expect(newMiddle).toEqual(middlePayload);
  });

  it("preserves unknown header tail bytes and falls back safely on malformed headers", async () => {
    const unknownTail = new Uint8Array([0x01, 0x02, 0xaa, 0xbb]);
    const { bytes } = buildFullMockWld({
      version: 329,
      edition: "relogic",
      worldName: "FutureProof",
      unknownHeaderTail: unknownTail,
    });
    const blob = new Blob([bytes.slice().buffer], { type: "application/octet-stream" });
    const parsed = await parseWldFile(blob, "future.wld");
    expect(parsed.canEditProperties).toBe(true);
    expect(parsed.props!.unknownHeaderTail).toEqual(unknownTail);

    parsed.props!.worldName = "FutureEdited";
    const edited = buildEditedWldBlob(blob, parsed, "relogic");
    const reparsed = await parseWldFile(edited, "future.wld");
    expect(reparsed.props!.worldName).toBe("FutureEdited");
    expect(reparsed.props!.unknownHeaderTail).toEqual(unknownTail);

    // 截断头部仅保留 mock 简版文件：应降级为 canEditProperties=false 但仍可签名互转
    const mockShort = buildMockWldBytes({
      version: 279,
      edition: "relogic",
      worldName: "ShortMock",
      maxTilesX: 4200,
      maxTilesY: 1200,
      gameMode: 0,
    });
    const shortBlob = new Blob([mockShort.slice().buffer], { type: "application/octet-stream" });
    const fallback = await parseWldFile(shortBlob, "short.wld");
    expect(fallback.canEditProperties).toBe(false);
    expect(fallback.editDisabledReason).toBeTruthy();

    const converted = buildEditedWldBlob(shortBlob, fallback, "xindong");
    const convBytes = new Uint8Array(await converted.arrayBuffer());
    expect(new TextDecoder().decode(convBytes.subarray(4, 11))).toBe("xindong");
  });

  it("formats file sizes, clocks, UUIDs, timestamps, and angler quest tables cleanly", () => {
    expect(formatFileSize(512)).toBe("512 B");
    expect(formatFileSize(2048)).toBe("2.0 KB");
    expect(formatFileSize(15 * 1024 * 1024)).toBe("15.00 MB");
    expect(formatWorldClock(0, true)).toBe("04:30");
    expect(formatWorldClock(27000, true)).toBe("12:00");
    expect(formatWorldClock(0, false)).toBe("19:30");
    expect(formatWorldClock(16200, false)).toBe("00:00");

    // .NET Guid 字节序验证
    const guidBytes = new Uint8Array([
      0x78, 0x56, 0x34, 0x12,
      0xbc, 0x9a,
      0xf0, 0xde,
      0x11, 0x22,
      0x33, 0x44, 0x55, 0x66, 0x77, 0x88,
    ]);
    expect(formatWorldUuid(guidBytes)).toBe("12345678-9abc-def0-1122-334455667788");
    expect(formatDotNetTimestamp(0n)).toBe("-");
    expect(formatDotNetTimestamp(638000000000000000n)).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);

    expect(ANGLER_QUEST_FISH.length).toBe(41);
    expect(ANGLER_QUEST_FISH[0]).toEqual({ questId: 0, itemId: 2450, name: "蝙蝠鱼" });
    expect(ANGLER_QUEST_FISH[40]).toEqual({ questId: 40, itemId: 4394, name: "蝎子鱼" });
    expect(MOON_STYLE_LABELS.length).toBe(9);
  });

  it("sanitizes NaN or out-of-range numeric inputs safely during export", async () => {
    const { bytes } = buildFullMockWld({
      version: 329,
      edition: "relogic",
      worldName: "SanitizeTest",
    });
    const blob = new Blob([bytes.slice().buffer], { type: "application/octet-stream" });
    const parsed = await parseWldFile(blob, "sanitize.wld");
    expect(parsed.canEditProperties).toBe(true);

    // 模拟输入框被清空后 Vue v-model 产生 NaN 或空串
    parsed.props!.worldId = Number.NaN;
    parsed.props!.altarCount = Number.NaN;
    parsed.props!.sundialCooldown = 999;
    parsed.props!.shadowOrbCount = -5;
    parsed.props!.time = Number.NaN;

    const edited = buildEditedWldBlob(blob, parsed, "relogic");
    const reparsed = await parseWldFile(edited, "sanitize.wld");
    expect(reparsed.canEditProperties).toBe(true);
    expect(reparsed.worldId).toBe(0);
    expect(reparsed.props!.altarCount).toBe(0);
    expect(reparsed.props!.sundialCooldown).toBe(255);
    expect(reparsed.props!.shadowOrbCount).toBe(0);
    expect(reparsed.props!.time).toBe(0);
  });

  it("round-trips Chests, Signs, NPCs, and Bestiary sections across v279 and v329", () => {
    const sampleChests: WldChestsSection = {
      legacyMaxItems: 40,
      chests: [
        {
          x: 420,
          y: 180,
          name: "主武器箱",
          maxItems: 40,
          items: Array.from({ length: 40 }, (_, i) =>
            i === 0 ? { id: 4956, stack: 1, prefix: 81 } : i === 39 ? { id: 29, stack: 5, prefix: 0 } : { id: 0, stack: 0, prefix: 0 }
          ),
        },
        {
          x: 500,
          y: 220,
          name: "",
          maxItems: 40,
          items: Array.from({ length: 40 }, () => ({ id: 0, stack: 0, prefix: 0 })),
        },
      ],
    };

    for (const ver of [279, 329]) {
      const bytes = serializeChestsSection(sampleChests, ver);
      const parsed = parseChestsSection(bytes, ver);
      expect(parsed.chests.length).toBe(2);
      expect(parsed.chests[0].name).toBe("主武器箱");
      expect(parsed.chests[0].items[0]).toEqual({ id: 4956, stack: 1, prefix: 81 });
      expect(parsed.chests[0].items[39]).toEqual({ id: 29, stack: 5, prefix: 0 });
      expect(serializeChestsSection(parsed, ver)).toEqual(bytes);
    }

    const signs = [
      { text: "欢迎来到星露世界\n注意陷阱", x: 100, y: 200 },
      { text: "", x: 120, y: 210 },
    ];
    const signsBytes = serializeSignsSection(signs);
    expect(parseSignsSection(signsBytes)).toEqual(signs);

    const npcs: WldNpcsSection = {
      shimmeredTownNpcs: [22, 18],
      townNpcs: [
        {
          spriteId: 22,
          rawTypeName: null,
          displayName: "向导小明",
          posX: 67200.5,
          posY: 6624.25,
          isHomeless: false,
          homeX: 4200,
          homeY: 414,
          variationBits: 1,
          variationIndex: 2,
          homelessDespawn: true,
        },
      ],
      mobs: [{ spriteId: 1, rawTypeName: null, posX: 1200, posY: 800 }],
    };
    const npcs279Bytes = serializeNpcsSection({ ...npcs, shimmeredTownNpcs: [] }, 279);
    const parsedNpcs279 = parseNpcsSection(npcs279Bytes, 279);
    expect(parsedNpcs279.townNpcs[0].displayName).toBe("向导小明");
    expect(parsedNpcs279.townNpcs[0].homelessDespawn).toBe(false);
    expect(serializeNpcsSection(parsedNpcs279, 279)).toEqual(npcs279Bytes);

    const npcs329Bytes = serializeNpcsSection(npcs, 329);
    const parsedNpcs329 = parseNpcsSection(npcs329Bytes, 329);
    expect(parsedNpcs329).toEqual(npcs);

    const bestiary = {
      kills: [
        { key: "TorchGod", count: 1 },
        { key: "GreenSlime", count: 50 },
      ],
      sightings: ["TorchGod", "GreenSlime", "Guide"],
      chats: ["Guide"],
    };
    const bestiaryBytes = serializeBestiarySection(bestiary);
    expect(parseBestiarySection(bestiaryBytes)).toEqual(bestiary);
  });

  it("edits Chests, Signs, NPCs, and Bestiary together inside a full .wld blob losslessly", async () => {
    const ver = 329;
    const chestsSec: WldChestsSection = {
      legacyMaxItems: 40,
      chests: [
        {
          x: 300,
          y: 250,
          name: "初始箱",
          maxItems: 40,
          items: Array.from({ length: 40 }, () => ({ id: 0, stack: 0, prefix: 0 })),
        },
      ],
    };
    const signsSec = [{ text: "原始告示", x: 310, y: 250 }];
    const npcsSec: WldNpcsSection = {
      shimmeredTownNpcs: [],
      townNpcs: [
        {
          spriteId: 22,
          rawTypeName: null,
          displayName: "Cole",
          posX: 64000,
          posY: 6400,
          isHomeless: false,
          homeX: 4000,
          homeY: 400,
          variationBits: 1,
          variationIndex: 0,
          homelessDespawn: false,
        },
      ],
      mobs: [],
    };
    const bestiarySec = { kills: [], sightings: [], chats: [] };

    const { bytes: baseBytes } = buildFullMockWld({ version: ver, edition: "relogic", worldName: "MultiSec" });
    const baseParsed = await parseWldFile(new Blob([baseBytes.slice().buffer]), "base.wld");

    // 替换 Section 2, 3, 4, 8 为真实二进制结构并重算指针
    const s2 = serializeChestsSection(chestsSec, ver);
    const s3 = serializeSignsSection(signsSec);
    const s4 = serializeNpcsSection(npcsSec, ver);
    const s8 = serializeBestiarySection(bestiarySec);
    const pOld = baseParsed.sectionPointers;
    const s0 = baseBytes.subarray(pOld[0], pOld[1]);
    const s1Tiles = baseBytes.subarray(pOld[1], pOld[2]);
    const s5to7 = baseBytes.subarray(pOld[5], pOld[8]);
    const s9Cp = baseBytes.subarray(pOld[9], pOld[10]);
    const footer = baseBytes.subarray(pOld[10]);

    const rawTfi = baseParsed.rawTileFrameImportant;
    const sec0 = 26 + 11 * 4 + rawTfi.length;
    const ptrs = [sec0];
    for (const part of [s0, s1Tiles, s2, s3, s4, s5to7, s8, s9Cp]) {
      if (part === s5to7) {
        // S5, S6, S7 均等保留旧偏移间距
        const d5 = pOld[6] - pOld[5];
        const d6 = pOld[7] - pOld[6];
        const cur = ptrs[ptrs.length - 1];
        ptrs.push(cur + d5, cur + d5 + d6, cur + s5to7.length);
      } else {
        ptrs.push(ptrs[ptrs.length - 1] + part.length);
      }
    }

    const w = new BinaryWriter();
    w.writeInt32(ver);
    w.writeBytes(new TextEncoder().encode("relogic"));
    w.writeUInt8(2);
    w.writeUInt32(1);
    w.writeUInt64(0n);
    w.writeInt16(11);
    for (const ptr of ptrs) w.writeInt32(ptr);
    w.writeBytes(rawTfi);
    for (const part of [s0, s1Tiles, s2, s3, s4, s5to7, s8, s9Cp, footer]) w.writeBytes(part);

    const validWorld = w.toUint8Array();
    const origBlob = new Blob([validWorld.slice().buffer], { type: "application/octet-stream" });
    const parsed = await parseWldFile(origBlob, "multi.wld");

    expect(parsed.canEditChests).toBe(true);
    expect(parsed.canEditSigns).toBe(true);
    expect(parsed.canEditNpcs).toBe(true);
    expect(parsed.canEditBestiary).toBe(true);

    parsed.chests!.chests[0].name = "宝石箱";
    parsed.chests!.chests[0].items[2] = { id: 3458, stack: 10, prefix: 0 };
    parsed.signs[0].text = "已更新告示";
    parsed.npcs!.townNpcs[0].displayName = "微光向导";
    parsed.npcs!.shimmeredTownNpcs.push(22);
    parsed.bestiary!.kills.push({ key: "GreenSlime", count: 50 });
    parsed.bestiary!.sightings.push("GreenSlime");

    const editedBlob = buildEditedWldBlob(origBlob, parsed, "xindong");
    const editedBytes = new Uint8Array(await editedBlob.arrayBuffer());
    const reparsed = await parseWldFile(editedBlob, "multi.wld");

    expect(reparsed.edition).toBe("xindong");
    expect(reparsed.chests!.chests[0].name).toBe("宝石箱");
    expect(reparsed.chests!.chests[0].items[2]).toEqual({ id: 3458, stack: 10, prefix: 0 });
    expect(reparsed.signs[0].text).toBe("已更新告示");
    expect(reparsed.npcs!.townNpcs[0].displayName).toBe("微光向导");
    expect(reparsed.npcs!.shimmeredTownNpcs).toEqual([22]);
    expect(reparsed.bestiary!.kills).toEqual([{ key: "GreenSlime", count: 50 }]);

    // S1 物块区与 S5..S7 保持 100% 字节完全一致
    expect(editedBytes.subarray(reparsed.sectionPointers[1], reparsed.sectionPointers[2])).toEqual(s1Tiles);
    expect(editedBytes.subarray(reparsed.sectionPointers[5], reparsed.sectionPointers[8])).toEqual(s5to7);
  });

  it("parses, generates, and round-trips .NET GUIDs and timestamps cleanly", () => {
    const sampleStr = "12345678-9abc-def0-1122-334455667788";
    const parsed = parseWorldUuid(sampleStr);
    expect(parsed).not.toBeNull();
    expect(formatWorldUuid(parsed!)).toBe(sampleStr);
    expect(parseWorldUuid(`{${sampleStr.toUpperCase()}}`)).toEqual(parsed);
    expect(parseWorldUuid("not-a-guid")).toBeNull();

    const rand = generateRandomWorldUuid();
    expect(rand.length).toBe(16);
    expect(parseWorldUuid(formatWorldUuid(rand))).toEqual(rand);

    const localStr = "2026-11-29T15:30";
    const kind2 = 2n << 62n; // .NET DateTimeKind.Local
    const encoded = localInputToDotNetTimestamp(localStr, kind2);
    expect(encoded >> 62n).toBe(2n);
    expect(dotNetTimestampToLocalInput(encoded)).toBe(localStr);
    expect(dotNetTimestampToLocalInput(0n)).toBe("");
    expect(localInputToDotNetTimestamp("")).toBe(0n);
  });

  it("formats 4-part (v179-288) and 5-part (v289+) shareable world seeds accurately", async () => {
    const { bytes } = buildFullMockWld({
      version: 329,
      edition: "relogic",
      worldName: "SeedTest",
      seed: "night of the living dead|1399440699",
      gameMode: 0,
      isCrimson: true,
    });
    const parsed = await parseWldFile(new Blob([bytes.slice().buffer]), "seed329.wld");
    const p = parsed.props!;
    p.maxTilesX = 8400;
    p.maxTilesY = 2400;
    p.drunkWorld = false;
    p.notTheBeesWorld = false;
    p.getGoodWorld = false;
    p.tenthAnniversaryWorld = false;
    p.dontStarveWorld = false;
    p.remixWorld = false;
    p.noTrapsWorld = false;
    p.zenithWorld = false;
    p.skyblockWorld = false;

    p.drunkWorld = true;
    p.tenthAnniversaryWorld = true;
    p.noTrapsWorld = true;
    expect(formatFullWorldSeed(p, 329)).toBe("3.1.2.73.night of the living dead|1399440699");

    p.zenithWorld = true;
    expect(formatFullWorldSeed(p, 329)).toBe("3.1.2.255.night of the living dead|1399440699");

    p.skyblockWorld = true;
    expect(formatFullWorldSeed(p, 329)).toBe("3.1.2.511.night of the living dead|1399440699");

    p.seed = "1674716228";
    p.gameMode = 2;
    p.isCrimson = false;
    expect(formatFullWorldSeed(p, 279)).toBe("3.3.1.1674716228");
  });
});
