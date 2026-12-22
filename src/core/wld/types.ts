import type { EditionType } from "../plr";
import type {
  WldBestiary,
  WldChestsSection,
  WldNpcsSection,
  WldSign,
} from "../wldSections";

export const WLD_HEADER_SLICE_BYTES = 65536;

export const SIG_GLOBAL_BYTES = new Uint8Array([0x72, 0x65, 0x6c, 0x6f, 0x67, 0x69, 0x63]); // relogic
export const SIG_CHINA_BYTES = new Uint8Array([0x78, 0x69, 0x6e, 0x64, 0x6f, 0x6e, 0x67]); // xindong

export interface WldTeamSpawn {
  x: number;
  y: number;
}

export interface WldCreativePowerEntry {
  id: number;
  kind: "bool" | "float";
  value: boolean | number;
}

export interface WldWorldProperties {
  // 基础元数据
  worldName: string;
  seed: string;
  worldGenVersion: bigint;
  uuid: Uint8Array;
  worldId: number;
  leftWorld: number;
  rightWorld: number;
  topWorld: number;
  bottomWorld: number;
  maxTilesY: number;
  maxTilesX: number;
  gameMode: number;

  // 秘密种子标记
  drunkWorld: boolean;
  getGoodWorld: boolean;
  tenthAnniversaryWorld: boolean;
  dontStarveWorld: boolean;
  notTheBeesWorld: boolean;
  remixWorld: boolean;
  noTrapsWorld: boolean;
  zenithWorld: boolean;
  skyblockWorld: boolean;
  vampireSeed: boolean;
  infectedSeed: boolean;
  teamBasedSpawnsSeed: boolean;
  teamSpawns: WldTeamSpawn[];
  dualDungeonsSeed: boolean;
  moreLightningSeed: boolean;
  noLightningSeed: boolean;
  noSpidersSeed: boolean;

  // 时间戳与外观样式（样式字段保留原值避免破坏视觉）
  creationTime: bigint;
  lastPlayed: bigint;
  moonType: number;
  treeX: [number, number, number];
  treeStyle: [number, number, number, number];
  caveBackX: [number, number, number];
  caveBackStyle: [number, number, number, number];
  iceBackStyle: number;
  jungleBackStyle: number;
  hellBackStyle: number;
  bgStyles: [number, number, number, number, number, number, number, number];
  mushroomBg: number;
  underworldBg: number;
  bgTree2: number;
  bgTree3: number;
  bgTree4: number;
  treeTopVariations: number[];
  cloudBgActive: number;
  numClouds: number;
  windSpeedTarget: number;

  // 坐标与层高
  spawnX: number;
  spawnY: number;
  surfaceLayer: number;
  rockLayer: number;
  dungeonX: number;
  dungeonY: number;

  // 时间与月相
  time: number;
  dayTime: boolean;
  moonPhase: number;
  bloodMoon: boolean;
  eclipse: boolean;
  sundialCooldown: number;
  fastForwardTimeToDawn: boolean;
  fastForwardTimeToDusk: boolean;
  moondialCooldown: number;

  // 邪恶地形、困难模式与世界进度
  isCrimson: boolean;
  hardMode: boolean;
  afterPartyOfDoom: boolean;
  shadowOrbSmashed: boolean;
  spawnMeteor: boolean;
  shadowOrbCount: number;
  altarCount: number;
  cultistDelay: number;

  // Boss 击败标记：肉山前
  downedSlimeKing: boolean;
  downedBoss1: boolean;
  downedBoss2: boolean;
  downedQueenBee: boolean;
  downedBoss3: boolean;
  downedDeerclops: boolean;

  // Boss 击败标记：肉山后
  downedQueenSlime: boolean;
  downedMechBoss1: boolean;
  downedMechBoss2: boolean;
  downedMechBoss3: boolean;
  downedMechBossAny: boolean;
  downedPlantBoss: boolean;
  downedGolemBoss: boolean;
  downedFishron: boolean;
  downedEmpressOfLight: boolean;
  downedAncientCultist: boolean;
  downedMoonlord: boolean;

  // 入侵与节日事件击败标记
  downedGoblins: boolean;
  downedClown: boolean;
  downedFrost: boolean;
  downedPirates: boolean;
  downedMartians: boolean;
  downedHalloweenTree: boolean;
  downedHalloweenKing: boolean;
  downedChristmasTree: boolean;
  downedChristmasSantank: boolean;
  downedChristmasIceQueen: boolean;
  downedDD2InvasionT1: boolean;
  downedDD2InvasionT2: boolean;
  downedDD2InvasionT3: boolean;

  // 天界柱与月亮事件
  downedTowerSolar: boolean;
  downedTowerVortex: boolean;
  downedTowerNebula: boolean;
  downedTowerStardust: boolean;
  towerActiveSolar: boolean;
  towerActiveVortex: boolean;
  towerActiveNebula: boolean;
  towerActiveStardust: boolean;
  lunarApocalypseIsUp: boolean;

  // 受困 NPC
  savedGoblin: boolean;
  savedWizard: boolean;
  savedMech: boolean;
  savedAngler: boolean;
  savedStylist: boolean;
  savedTaxCollector: boolean;
  savedGolfer: boolean;
  savedBartender: boolean;

  // 世界增益、宠物与城镇解锁
  combatBookWasUsed: boolean;
  combatBookVolumeTwoWasUsed: boolean;
  peddlersSatchelWasUsed: boolean;
  boughtCat: boolean;
  boughtDog: boolean;
  boughtBunny: boolean;

  unlockedMerchantSpawn: boolean;
  unlockedDemolitionistSpawn: boolean;
  unlockedPartyGirlSpawn: boolean;
  unlockedDyeTraderSpawn: boolean;
  unlockedTruffleSpawn: boolean;
  unlockedArmsDealerSpawn: boolean;
  unlockedNurseSpawn: boolean;
  unlockedPrincessSpawn: boolean;

  unlockedSlimeBlueSpawn: boolean;
  unlockedSlimeGreenSpawn: boolean;
  unlockedSlimeOldSpawn: boolean;
  unlockedSlimePurpleSpawn: boolean;
  unlockedSlimeRainbowSpawn: boolean;
  unlockedSlimeRedSpawn: boolean;
  unlockedSlimeYellowSpawn: boolean;
  unlockedSlimeCopperSpawn: boolean;

  // 渔夫
  anglerWhoFinishedToday: string[];
  anglerQuest: number;

  // 天气与事件状态
  raining: boolean;
  rainTime: number;
  maxRain: number;
  slimeRainTime: number;
  invasionDelay: number;
  invasionSize: number;
  invasionSizeStart: number;
  invasionType: number;
  invasionX: number;
  partyManual: boolean;
  partyGenuine: boolean;
  partyCooldown: number;
  partyingNpcs: number[];
  sandstormHappening: boolean;
  sandstormTimeLeft: number;
  sandstormSeverity: number;
  sandstormIntendedSeverity: number;
  lanternNightCooldown: number;
  lanternNightGenuine: boolean;
  lanternNightManual: boolean;
  lanternNightNextNightIsGenuine: boolean;
  forceHalloweenForToday: boolean;
  forceXMasForToday: boolean;
  forceHalloweenForever: boolean;
  forceXMasForever: boolean;
  tempMeteorShowerCount: number;
  tempCoinRain: number;

  // 矿物档位
  savedOreTiersCopper: number;
  savedOreTiersIron: number;
  savedOreTiersSilver: number;
  savedOreTiersGold: number;
  savedOreTiersCobalt: number;
  savedOreTiersMythril: number;
  savedOreTiersAdamantite: number;

  // 原始保留字段（确保零丢失）
  killCount: number[];
  claimableBanners: number[];
  deprecatedManifestUint: number | null;
  worldManifestData: string;
  unknownHeaderTail: Uint8Array;
}

export type WorldSizeKind = "small" | "medium" | "large" | "custom";

export interface WldHeaderInfo {
  fileName: string;
  fileSize: number;
  version: number;
  edition: EditionType | "unknown";
  magicOffset: number;
  rawMagic: string;
  fileType: number;
  revision: number;
  isFavorite: boolean;
  sectionCount: number;
  worldName: string | null;
  seed: string | null;
  worldId: number | null;
  maxTilesX: number | null;
  maxTilesY: number | null;
  sizeKind: WorldSizeKind | null;
  gameMode: number | null;
  isCrimson?: boolean;
  hardMode?: boolean;
  drunkWorld?: boolean;
  getGoodWorld?: boolean;
  tenthAnniversaryWorld?: boolean;
  dontStarveWorld?: boolean;
  notTheBeesWorld?: boolean;
  remixWorld?: boolean;
  noTrapsWorld?: boolean;
  zenithWorld?: boolean;
}

export type WldEditDisabledCode =
  | "unsupportedVersion"
  | "invalidSections"
  | "truncatedHeader"
  | "invalidOffsets"
  | "headerVerifyFailed"
  | "incompatibleHeader"
  | "invalidFooterOffset"
  | "footerMismatch";

export interface WldWorldData extends WldHeaderInfo {
  rawFlags: bigint;
  sectionPointers: number[];
  rawTileFrameImportant: Uint8Array;
  canEditProperties: boolean;
  editDisabledCode: WldEditDisabledCode | null;
  props: WldWorldProperties | null;
  canEditChests: boolean;
  chests: WldChestsSection | null;
  canEditSigns: boolean;
  signs: WldSign[];
  canEditNpcs: boolean;
  npcs: WldNpcsSection | null;
  canEditBestiary: boolean;
  bestiary: WldBestiary | null;
  hasCreativePowers: boolean;
  creativePowers: WldCreativePowerEntry[];
  footerVerified: boolean;
  footerStart: number;
  footerEnd: number;
}

export const WORLD_TIME_PRESETS = [
  { id: "dawn", dayTime: true, time: 0 },
  { id: "noon", dayTime: true, time: 27000 },
  { id: "dusk", dayTime: false, time: 0 },
  { id: "midnight", dayTime: false, time: 16200 },
] as const;

export const MOON_PHASE_COUNT = 8;
export const MOON_STYLE_COUNT = 9;

export const ANGLER_QUEST_FISH = [
  { questId: 0, itemId: 2450 },
  { questId: 1, itemId: 2451 },
  { questId: 2, itemId: 2452 },
  { questId: 3, itemId: 2453 },
  { questId: 4, itemId: 2454 },
  { questId: 5, itemId: 2455 },
  { questId: 6, itemId: 2456 },
  { questId: 7, itemId: 2457 },
  { questId: 8, itemId: 2458 },
  { questId: 9, itemId: 2459 },
  { questId: 10, itemId: 2460 },
  { questId: 11, itemId: 2461 },
  { questId: 12, itemId: 2462 },
  { questId: 13, itemId: 2463 },
  { questId: 14, itemId: 2464 },
  { questId: 15, itemId: 2465 },
  { questId: 16, itemId: 2466 },
  { questId: 17, itemId: 2467 },
  { questId: 18, itemId: 2468 },
  { questId: 19, itemId: 2469 },
  { questId: 20, itemId: 2470 },
  { questId: 21, itemId: 2471 },
  { questId: 22, itemId: 2472 },
  { questId: 23, itemId: 2473 },
  { questId: 24, itemId: 2474 },
  { questId: 25, itemId: 2475 },
  { questId: 26, itemId: 2476 },
  { questId: 27, itemId: 2477 },
  { questId: 28, itemId: 2478 },
  { questId: 29, itemId: 2479 },
  { questId: 30, itemId: 2480 },
  { questId: 31, itemId: 2481 },
  { questId: 32, itemId: 2482 },
  { questId: 33, itemId: 2483 },
  { questId: 34, itemId: 2484 },
  { questId: 35, itemId: 2485 },
  { questId: 36, itemId: 2486 },
  { questId: 37, itemId: 2487 },
  { questId: 38, itemId: 2488 },
  { questId: 39, itemId: 4393 },
  { questId: 40, itemId: 4394 },
] as const;

export const INVASION_TYPE_OPTIONS = [
  { val: 0, itemId: 0 },
  { val: 1, itemId: 361 },
  { val: 2, itemId: 602 },
  { val: 3, itemId: 1315 },
  { val: 4, itemId: 3358 },
] as const;

export const PRE_HARDMODE_ORE_TIERS = [
  {
    key: "savedOreTiersCopper" as const,
    options: [
      { tileId: 7, itemId: 12 },
      { tileId: 166, itemId: 699 },
    ],
  },
  {
    key: "savedOreTiersIron" as const,
    options: [
      { tileId: 6, itemId: 11 },
      { tileId: 167, itemId: 700 },
    ],
  },
  {
    key: "savedOreTiersSilver" as const,
    options: [
      { tileId: 9, itemId: 14 },
      { tileId: 168, itemId: 701 },
    ],
  },
  {
    key: "savedOreTiersGold" as const,
    options: [
      { tileId: 8, itemId: 13 },
      { tileId: 169, itemId: 702 },
    ],
  },
] as const;

export const HARDMODE_ORE_TIERS = [
  {
    key: "savedOreTiersCobalt" as const,
    options: [
      { tileId: -1, itemId: 0 },
      { tileId: 107, itemId: 364 },
      { tileId: 221, itemId: 1104 },
    ],
  },
  {
    key: "savedOreTiersMythril" as const,
    options: [
      { tileId: -1, itemId: 0 },
      { tileId: 108, itemId: 365 },
      { tileId: 222, itemId: 1105 },
    ],
  },
  {
    key: "savedOreTiersAdamantite" as const,
    options: [
      { tileId: -1, itemId: 0 },
      { tileId: 111, itemId: 366 },
      { tileId: 223, itemId: 1106 },
    ],
  },
] as const;

export const CREATIVE_POWER_IDS = {
  time_setfrozen: 0,
  godmode: 5,
  time_setspeed: 8,
  rain_setfrozen: 9,
  wind_setfrozen: 10,
  increaseplacementrange: 11,
  setdifficulty: 12,
  biomespread_setfrozen: 13,
  setspawnrate: 14,
} as const;

export function createEmptyProperties(): WldWorldProperties {
  return {
    worldName: "",
    seed: "",
    worldGenVersion: 0n,
    uuid: new Uint8Array(16),
    worldId: 0,
    leftWorld: 0,
    rightWorld: 0,
    topWorld: 0,
    bottomWorld: 0,
    maxTilesY: 0,
    maxTilesX: 0,
    gameMode: 0,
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
    teamSpawns: [],
    dualDungeonsSeed: false,
    moreLightningSeed: false,
    noLightningSeed: false,
    noSpidersSeed: false,
    creationTime: 0n,
    lastPlayed: 0n,
    moonType: 0,
    treeX: [0, 0, 0],
    treeStyle: [0, 0, 0, 0],
    caveBackX: [0, 0, 0],
    caveBackStyle: [0, 0, 0, 0],
    iceBackStyle: 0,
    jungleBackStyle: 0,
    hellBackStyle: 0,
    bgStyles: [0, 0, 0, 0, 0, 0, 0, 0],
    mushroomBg: 0,
    underworldBg: 0,
    bgTree2: 0,
    bgTree3: 0,
    bgTree4: 0,
    treeTopVariations: [],
    cloudBgActive: 0,
    numClouds: 0,
    windSpeedTarget: 0,
    spawnX: 0,
    spawnY: 0,
    surfaceLayer: 0,
    rockLayer: 0,
    dungeonX: 0,
    dungeonY: 0,
    time: 13500,
    dayTime: true,
    moonPhase: 0,
    bloodMoon: false,
    eclipse: false,
    sundialCooldown: 0,
    fastForwardTimeToDawn: false,
    fastForwardTimeToDusk: false,
    moondialCooldown: 0,
    isCrimson: false,
    hardMode: false,
    afterPartyOfDoom: false,
    shadowOrbSmashed: false,
    spawnMeteor: false,
    shadowOrbCount: 0,
    altarCount: 0,
    cultistDelay: 86400,
    downedSlimeKing: false,
    downedBoss1: false,
    downedBoss2: false,
    downedQueenBee: false,
    downedBoss3: false,
    downedDeerclops: false,
    downedQueenSlime: false,
    downedMechBoss1: false,
    downedMechBoss2: false,
    downedMechBoss3: false,
    downedMechBossAny: false,
    downedPlantBoss: false,
    downedGolemBoss: false,
    downedFishron: false,
    downedEmpressOfLight: false,
    downedAncientCultist: false,
    downedMoonlord: false,
    downedGoblins: false,
    downedClown: false,
    downedFrost: false,
    downedPirates: false,
    downedMartians: false,
    downedHalloweenTree: false,
    downedHalloweenKing: false,
    downedChristmasTree: false,
    downedChristmasSantank: false,
    downedChristmasIceQueen: false,
    downedDD2InvasionT1: false,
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
    savedGoblin: false,
    savedWizard: false,
    savedMech: false,
    savedAngler: false,
    savedStylist: false,
    savedTaxCollector: false,
    savedGolfer: false,
    savedBartender: false,
    combatBookWasUsed: false,
    combatBookVolumeTwoWasUsed: false,
    peddlersSatchelWasUsed: false,
    boughtCat: false,
    boughtDog: false,
    boughtBunny: false,
    unlockedMerchantSpawn: false,
    unlockedDemolitionistSpawn: false,
    unlockedPartyGirlSpawn: false,
    unlockedDyeTraderSpawn: false,
    unlockedTruffleSpawn: false,
    unlockedArmsDealerSpawn: false,
    unlockedNurseSpawn: false,
    unlockedPrincessSpawn: false,
    unlockedSlimeBlueSpawn: false,
    unlockedSlimeGreenSpawn: false,
    unlockedSlimeOldSpawn: false,
    unlockedSlimePurpleSpawn: false,
    unlockedSlimeRainbowSpawn: false,
    unlockedSlimeRedSpawn: false,
    unlockedSlimeYellowSpawn: false,
    unlockedSlimeCopperSpawn: false,
    anglerWhoFinishedToday: [],
    anglerQuest: 0,
    raining: false,
    rainTime: 0,
    maxRain: 0,
    slimeRainTime: 0,
    invasionDelay: 0,
    invasionSize: 0,
    invasionSizeStart: 0,
    invasionType: 0,
    invasionX: 0,
    partyManual: false,
    partyGenuine: false,
    partyCooldown: 0,
    partyingNpcs: [],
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
    tempMeteorShowerCount: 0,
    tempCoinRain: 0,
    savedOreTiersCopper: -1,
    savedOreTiersIron: -1,
    savedOreTiersSilver: -1,
    savedOreTiersGold: -1,
    savedOreTiersCobalt: -1,
    savedOreTiersMythril: -1,
    savedOreTiersAdamantite: -1,
    killCount: [],
    claimableBanners: [],
    deprecatedManifestUint: null,
    worldManifestData: "",
    unknownHeaderTail: new Uint8Array(0),
  };
}
