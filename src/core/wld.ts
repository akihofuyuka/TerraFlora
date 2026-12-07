import { BinaryReader, BinaryWriter } from "./binary";
import { AppError, toAppError } from "./errors";
import type { EditionType } from "./plr";
import {
  type WldBestiary,
  type WldChestsSection,
  type WldNpcsSection,
  type WldSign,
  parseBestiarySection,
  parseChestsSection,
  parseNpcsSection,
  parseSignsSection,
  serializeBestiarySection,
  serializeChestsSection,
  serializeNpcsSection,
  serializeSignsSection,
} from "./wldSections";

export {
  STANDARD_CHEST_SLOTS,
  inspectOversizedChests,
  repairOversizedChests,
} from "./wldSections";

export type {
  OversizedChestsReport,
  RepairOversizedChestsResult,
  WldBestiary,
  WldBestiaryKill,
  WldChest,
  WldChestItem,
  WldChestOverflowItem,
  WldChestsSection,
  WldMob,
  WldNpcsSection,
  WldSign,
  WldTownNpc,
} from "./wldSections";
import {
  buildTargetTileFrameImportant,
  getWldVersionLimits,
  isWldConvertibleVersion,
  sanitizeChestsForVersion,
  sanitizeHeaderForVersion,
  sanitizeNpcsForVersion,
  sanitizeTileEntitiesSection,
  sanitizeTilesSection,
  sanitizeTownManagerSection,
  verifyTileEntitiesSection,
  type WldConvertReport,
} from "./wldConvert";
import { VANILLA_1461_TILE_FRAME_BOUNDS } from "../data/wldTileBounds";
import {
  LATEST_TILE_LIMITS,
  WLD_CONVERT_MAX_GAME_VERSION,
  WLD_CONVERT_MAX_VERSION,
  WLD_CONVERT_MIN_GAME_VERSION,
  WLD_CONVERT_MIN_VERSION,
} from "./versionConfig";

export {
  WLD_TARGET_VERSIONS,
  getWldVersionCompatHints,
  isWldConvertibleVersion,
  type WldConvertReport,
  type WldVersionItem,
} from "./wldConvert";
export {
  WLD_CONVERT_MAX_GAME_VERSION,
  WLD_CONVERT_MIN_GAME_VERSION,
} from "./versionConfig";
export {
  XINDONG_CURRENT_VERSION,
  resolveEditionTargetVersion,
} from "./plr";

const WLD_HEADER_SLICE_BYTES = 65536;

const SIG_GLOBAL_BYTES = new Uint8Array([0x72, 0x65, 0x6c, 0x6f, 0x67, 0x69, 0x63]); // relogic
const SIG_CHINA_BYTES = new Uint8Array([0x78, 0x69, 0x6e, 0x64, 0x6f, 0x6e, 0x67]); // xindong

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
  sizeLabel: string | null;
  gameMode: number | null;
  gameModeLabel: string | null;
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

export interface WldWorldData extends WldHeaderInfo {
  rawFlags: bigint;
  sectionPointers: number[];
  rawTileFrameImportant: Uint8Array;
  canEditProperties: boolean;
  editDisabledReason: string | null;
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
  { id: "dawn", label: "黎明 04:30", dayTime: true, time: 0 },
  { id: "noon", label: "正午 12:00", dayTime: true, time: 27000 },
  { id: "dusk", label: "黄昏 19:30", dayTime: false, time: 0 },
  { id: "midnight", label: "午夜 00:00", dayTime: false, time: 16200 },
] as const;

export const MOON_PHASE_LABELS = [
  "满月",
  "亏凸月",
  "下弦月",
  "残月",
  "新月",
  "蛾眉月",
  "上弦月",
  "盈凸月",
] as const;

export const MOON_STYLE_LABELS = [
  "经典灰月",
  "棕红月球",
  "光环行星",
  "蓝色大理石",
  "白冰月球",
  "绿气行星",
  "粉色月球",
  "橙色金星",
  "三重紫月",
] as const;

export const ANGLER_QUEST_FISH = [
  { questId: 0, itemId: 2450, name: "蝙蝠鱼" },
  { questId: 1, itemId: 2451, name: "大黄蜂金枪鱼" },
  { questId: 2, itemId: 2452, name: "猫鱼" },
  { questId: 3, itemId: 2453, name: "云鱼" },
  { questId: 4, itemId: 2454, name: "诅咒鱼" },
  { questId: 5, itemId: 2455, name: "土鱼" },
  { questId: 6, itemId: 2456, name: "雷管鱼" },
  { questId: 7, itemId: 2457, name: "浮游噬鱼" },
  { questId: 8, itemId: 2458, name: "坠落星鱼" },
  { questId: 9, itemId: 2459, name: "克苏鲁鱼" },
  { questId: 10, itemId: 2460, name: "骷髅王鱼" },
  { questId: 11, itemId: 2461, name: "鸟妖鱼" },
  { questId: 12, itemId: 2462, name: "饿鬼鱼" },
  { questId: 13, itemId: 2463, name: "灵液鱼" },
  { questId: 14, itemId: 2464, name: "珠宝鱼" },
  { questId: 15, itemId: 2465, name: "幻象鱼" },
  { questId: 16, itemId: 2466, name: "突变雪怪鱼" },
  { questId: 17, itemId: 2467, name: "企鹅鱼" },
  { questId: 18, itemId: 2468, name: "妖精鱼" },
  { questId: 19, itemId: 2469, name: "蜘蛛鱼" },
  { questId: 20, itemId: 2470, name: "苔原鳟鱼" },
  { questId: 21, itemId: 2471, name: "独角兽鱼" },
  { questId: 22, itemId: 2472, name: "向导巫毒鱼" },
  { questId: 23, itemId: 2473, name: "飞龙尾" },
  { questId: 24, itemId: 2474, name: "僵尸鱼" },
  { questId: 25, itemId: 2475, name: "毒菌鱼" },
  { questId: 26, itemId: 2476, name: "天使鱼" },
  { questId: 27, itemId: 2477, name: "血腥战神" },
  { questId: 28, itemId: 2478, name: "骷髅鱼" },
  { questId: 29, itemId: 2479, name: "兔兔鱼" },
  { questId: 30, itemId: 2480, name: "金枪鱼须船长" },
  { questId: 31, itemId: 2481, name: "小丑鱼" },
  { questId: 32, itemId: 2482, name: "恶魔地狱鱼" },
  { questId: 33, itemId: 2483, name: "跳跳鱼" },
  { questId: 34, itemId: 2484, name: "猪龙鱼" },
  { questId: 35, itemId: 2485, name: "染病鞘鱼" },
  { questId: 36, itemId: 2486, name: "泥鱼" },
  { questId: 37, itemId: 2487, name: "史莱姆鱼" },
  { questId: 38, itemId: 2488, name: "热带梭鱼" },
  { questId: 39, itemId: 4393, name: "甲虫鱼" },
  { questId: 40, itemId: 4394, name: "蝎子鱼" },
] as const;

export const INVASION_TYPE_OPTIONS = [
  { val: 0, label: "无入侵", itemId: 0 },
  { val: 1, label: "哥布林军队", itemId: 361 },
  { val: 2, label: "雪人军团", itemId: 602 },
  { val: 3, label: "海盗入侵", itemId: 1315 },
  { val: 4, label: "火星暴乱", itemId: 3358 },
] as const;

export const PRE_HARDMODE_ORE_TIERS = [
  {
    key: "savedOreTiersCopper" as const,
    label: "初级矿",
    options: [
      { tileId: 7, label: "铜矿", itemId: 12 },
      { tileId: 166, label: "锡矿", itemId: 699 },
    ],
  },
  {
    key: "savedOreTiersIron" as const,
    label: "铁铅矿",
    options: [
      { tileId: 6, label: "铁矿", itemId: 11 },
      { tileId: 167, label: "铅矿", itemId: 700 },
    ],
  },
  {
    key: "savedOreTiersSilver" as const,
    label: "银钨矿",
    options: [
      { tileId: 9, label: "银矿", itemId: 14 },
      { tileId: 168, label: "钨矿", itemId: 701 },
    ],
  },
  {
    key: "savedOreTiersGold" as const,
    label: "金铂矿",
    options: [
      { tileId: 8, label: "金矿", itemId: 13 },
      { tileId: 169, label: "铂金矿", itemId: 702 },
    ],
  },
] as const;

export const HARDMODE_ORE_TIERS = [
  {
    key: "savedOreTiersCobalt" as const,
    label: "肉后一阶",
    options: [
      { tileId: -1, label: "未生成", itemId: 0 },
      { tileId: 107, label: "钴矿", itemId: 364 },
      { tileId: 221, label: "钯金矿", itemId: 1104 },
    ],
  },
  {
    key: "savedOreTiersMythril" as const,
    label: "肉后二阶",
    options: [
      { tileId: -1, label: "未生成", itemId: 0 },
      { tileId: 108, label: "秘银矿", itemId: 365 },
      { tileId: 222, label: "山铜矿", itemId: 1105 },
    ],
  },
  {
    key: "savedOreTiersAdamantite" as const,
    label: "肉后三阶",
    options: [
      { tileId: -1, label: "未生成", itemId: 0 },
      { tileId: 111, label: "精金矿", itemId: 366 },
      { tileId: 223, label: "钛金矿", itemId: 1106 },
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

function matchSequenceAt(source: Uint8Array, target: Uint8Array, offset: number): boolean {
  if (offset < 0 || offset + target.length > source.length) return false;
  for (let i = 0; i < target.length; i++) {
    if (source[offset + i] !== target[i]) return false;
  }
  return true;
}

function indexOfSequence(source: Uint8Array, target: Uint8Array, maxStart: number): number {
  const limit = Math.min(source.length - target.length, maxStart);
  for (let i = 0; i <= limit; i++) {
    if (matchSequenceAt(source, target, i)) return i;
  }
  return -1;
}

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function toInt(val: unknown, min = -2147483648, max = 2147483647, fallback = 0): number {
  const n = typeof val === "number" ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  const truncated = Math.trunc(n);
  return Math.max(min, Math.min(max, truncated));
}

function toFloat(val: unknown, fallback = 0): number {
  const n = typeof val === "number" ? val : Number(val);
  return Number.isFinite(n) ? n : fallback;
}

export function formatWorldUuid(uuid: Uint8Array): string {
  if (!uuid || uuid.length !== 16) return "-";
  const hex = (b: number) => b.toString(16).padStart(2, "0");
  // .NET Guid: 前 4、2、2 字节为小端序，后 8 字节为大端序
  const p1 = `${hex(uuid[3])}${hex(uuid[2])}${hex(uuid[1])}${hex(uuid[0])}`;
  const p2 = `${hex(uuid[5])}${hex(uuid[4])}`;
  const p3 = `${hex(uuid[7])}${hex(uuid[6])}`;
  const p4 = `${hex(uuid[8])}${hex(uuid[9])}`;
  const p5 = `${hex(uuid[10])}${hex(uuid[11])}${hex(uuid[12])}${hex(uuid[13])}${hex(uuid[14])}${hex(uuid[15])}`;
  return `${p1}-${p2}-${p3}-${p4}-${p5}`;
}

export function parseWorldUuid(input: string): Uint8Array | null {
  const cleaned = input.trim().replace(/^\{|\}$/g, "").replace(/-/g, "");
  if (!/^[0-9a-fA-F]{32}$/.test(cleaned)) return null;
  const raw = new Uint8Array(16);
  for (let i = 0; i < 16; i++) {
    raw[i] = Number.parseInt(cleaned.slice(i * 2, i * 2 + 2), 16);
  }
  const out = new Uint8Array(16);
  out[0] = raw[3];
  out[1] = raw[2];
  out[2] = raw[1];
  out[3] = raw[0];
  out[4] = raw[5];
  out[5] = raw[4];
  out[6] = raw[7];
  out[7] = raw[6];
  for (let i = 8; i < 16; i++) {
    out[i] = raw[i];
  }
  return out;
}

export function generateRandomWorldUuid(): Uint8Array {
  let uuidStr = "";
  if (typeof globalThis.crypto?.randomUUID === "function") {
    uuidStr = globalThis.crypto.randomUUID();
  } else {
    const bytes = new Uint8Array(16);
    if (typeof globalThis.crypto?.getRandomValues === "function") {
      globalThis.crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const h = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    uuidStr = `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  }
  return parseWorldUuid(uuidStr)!;
}

export function formatDotNetTimestamp(binary: bigint): string {
  if (!binary || binary === 0n) return "-";
  // .NET DateTime.ToBinary() 低 62 位为自 0001-01-01 00:00:00 起的 ticks (100ns)
  const ticks = binary & ((1n << 62n) - 1n);
  const unixEpochTicks = 621355968000000000n;
  const ms = Number((ticks - unixEpochTicks) / 10000n);
  if (!Number.isFinite(ms)) return "-";
  const date = new Date(ms);
  if (Number.isNaN(date.getTime()) || date.getUTCFullYear() < 2000 || date.getUTCFullYear() > 2100) {
    return "-";
  }
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  return `${y}-${m}-${d} ${hh}:${mm}`;
}

export function dotNetTimestampToLocalInput(binary: bigint): string {
  const text = formatDotNetTimestamp(binary);
  return text === "-" ? "" : text.replace(" ", "T");
}

export function localInputToDotNetTimestamp(value: string, prevBinary: bigint = 0n): bigint {
  const trimmed = value.trim();
  if (!trimmed) return 0n;
  const date = new Date(trimmed);
  const ms = date.getTime();
  if (Number.isNaN(ms)) return prevBinary;
  const unixEpochTicks = 621355968000000000n;
  const ticks = BigInt(ms) * 10000n + unixEpochTicks;
  const kindBits = prevBinary !== 0n ? prevBinary & (3n << 62n) : 1n << 62n;
  return kindBits | (ticks & ((1n << 62n) - 1n));
}

function getWorldSizeLabel(maxTilesX: number | null, maxTilesY: number | null): string | null {
  if (!maxTilesX || !maxTilesY || maxTilesX <= 0 || maxTilesY <= 0) return null;
  if (maxTilesX === 4200 && maxTilesY === 1200) return "小世界";
  if (maxTilesX === 6400 && maxTilesY === 1800) return "中世界";
  if (maxTilesX === 8400 && maxTilesY === 2400) return "大世界";
  return "自定义尺寸";
}

export function formatFullWorldSeed(props: WldWorldProperties, version: number): string | null {
  if (version < 179 || !props.seed) return null;
  let sizeCode = 0;
  if (props.maxTilesX === 4200 && props.maxTilesY === 1200) sizeCode = 1;
  else if (props.maxTilesX === 6400 && props.maxTilesY === 1800) sizeCode = 2;
  else if (props.maxTilesX === 8400 && props.maxTilesY === 2400) sizeCode = 3;
  if (sizeCode === 0) return null;

  const diffCode = Math.max(1, Math.min(4, toInt(props.gameMode) + 1));
  const evilCode = props.isCrimson ? 2 : 1;

  if (version >= 289) {
    let mask = 0;
    if (props.drunkWorld) mask |= 1;
    if (props.notTheBeesWorld) mask |= 2;
    if (props.getGoodWorld) mask |= 4;
    if (props.tenthAnniversaryWorld) mask |= 8;
    if (props.dontStarveWorld) mask |= 16;
    if (props.remixWorld) mask |= 32;
    if (props.noTrapsWorld) mask |= 64;
    if (props.zenithWorld) mask |= 255;
    if (props.skyblockWorld) mask |= 256;
    return `${sizeCode}.${diffCode}.${evilCode}.${mask}.${props.seed}`;
  }
  return `${sizeCode}.${diffCode}.${evilCode}.${props.seed}`;
}

export function getGameModeLabel(gameMode: number | null): string | null {
  switch (gameMode) {
    case 0:
      return "经典模式";
    case 1:
      return "专家模式";
    case 2:
      return "大师模式";
    case 3:
      return "旅途模式";
    default:
      return null;
  }
}

export function formatWorldClock(time: number, dayTime: boolean): string {
  const baseSeconds = dayTime ? 4.5 * 3600 : 19.5 * 3600;
  const maxTime = dayTime ? 54000 : 32400;
  const clamped = Math.max(0, Math.min(maxTime, Number.isFinite(time) ? time : 0));
  const totalSeconds = Math.floor(baseSeconds + clamped) % 86400;
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

export function getCreativePowerBool(entries: WldCreativePowerEntry[], id: number): boolean {
  const entry = entries.find((e) => e.id === id && e.kind === "bool");
  return entry ? Boolean(entry.value) : false;
}

export function setCreativePowerBool(entries: WldCreativePowerEntry[], id: number, val: boolean): void {
  const existing = entries.find((e) => e.id === id && e.kind === "bool");
  if (existing) {
    existing.value = val;
  } else {
    entries.push({ id, kind: "bool", value: val });
  }
}

export function getCreativePowerFloat(entries: WldCreativePowerEntry[], id: number, fallback = 0): number {
  const entry = entries.find((e) => e.id === id && e.kind === "float");
  return entry && typeof entry.value === "number" ? entry.value : fallback;
}

export function setCreativePowerFloat(entries: WldCreativePowerEntry[], id: number, val: number): void {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(val) ? val : 0));
  const existing = entries.find((e) => e.id === id && e.kind === "float");
  if (existing) {
    existing.value = clamped;
  } else {
    entries.push({ id, kind: "float", value: clamped });
  }
}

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

function parseHeaderFlagsSection(
  sectionBytes: Uint8Array,
  version: number
): WldWorldProperties {
  const r = new BinaryReader(sectionBytes);
  const p = createEmptyProperties();

  p.worldName = r.readString();
  if (version >= 179) {
    p.seed = version === 179 ? String(r.readInt32()) : r.readString();
    p.worldGenVersion = r.readUInt64();
  }
  if (version >= 181) {
    p.uuid = r.readBytes(16);
  }
  p.worldId = r.readInt32();
  p.leftWorld = r.readInt32();
  p.rightWorld = r.readInt32();
  p.topWorld = r.readInt32();
  p.bottomWorld = r.readInt32();
  p.maxTilesY = r.readInt32();
  p.maxTilesX = r.readInt32();

  if (version >= 209) {
    p.gameMode = r.readInt32();
    if (version >= 222) p.drunkWorld = r.readBoolean();
    if (version >= 227) p.getGoodWorld = r.readBoolean();
    if (version >= 238) p.tenthAnniversaryWorld = r.readBoolean();
    if (version >= 239) p.dontStarveWorld = r.readBoolean();
    if (version >= 241) p.notTheBeesWorld = r.readBoolean();
    if (version >= 249) p.remixWorld = r.readBoolean();
    if (version >= 266) p.noTrapsWorld = r.readBoolean();
    if (version >= 267) {
      p.zenithWorld = r.readBoolean();
    } else {
      p.zenithWorld = p.remixWorld && p.drunkWorld;
    }
    if (version >= 302) p.skyblockWorld = r.readBoolean();
  } else if (version === 208) {
    p.gameMode = r.readBoolean() ? 2 : 0;
  } else if (version >= 112) {
    p.gameMode = r.readBoolean() ? 1 : 0;
  } else {
    p.gameMode = 0;
  }

  if (version >= 141) p.creationTime = r.readInt64();
  if (version >= 284) p.lastPlayed = r.readInt64();

  p.moonType = r.readUInt8();
  p.treeX = [r.readInt32(), r.readInt32(), r.readInt32()];
  p.treeStyle = [r.readInt32(), r.readInt32(), r.readInt32(), r.readInt32()];
  p.caveBackX = [r.readInt32(), r.readInt32(), r.readInt32()];
  p.caveBackStyle = [r.readInt32(), r.readInt32(), r.readInt32(), r.readInt32()];
  p.iceBackStyle = r.readInt32();
  p.jungleBackStyle = r.readInt32();
  p.hellBackStyle = r.readInt32();

  p.spawnX = r.readInt32();
  p.spawnY = r.readInt32();
  p.surfaceLayer = r.readDouble();
  p.rockLayer = r.readDouble();
  p.time = r.readDouble();
  p.dayTime = r.readBoolean();
  p.moonPhase = r.readInt32();
  p.bloodMoon = r.readBoolean();
  p.eclipse = r.readBoolean();
  p.dungeonX = r.readInt32();
  p.dungeonY = r.readInt32();
  p.isCrimson = r.readBoolean();

  p.downedBoss1 = r.readBoolean();
  p.downedBoss2 = r.readBoolean();
  p.downedBoss3 = r.readBoolean();
  p.downedQueenBee = r.readBoolean();
  p.downedMechBoss1 = r.readBoolean();
  p.downedMechBoss2 = r.readBoolean();
  p.downedMechBoss3 = r.readBoolean();
  p.downedMechBossAny = r.readBoolean();
  p.downedPlantBoss = r.readBoolean();
  p.downedGolemBoss = r.readBoolean();
  if (version >= 118) p.downedSlimeKing = r.readBoolean();

  p.savedGoblin = r.readBoolean();
  p.savedWizard = r.readBoolean();
  p.savedMech = r.readBoolean();
  p.downedGoblins = r.readBoolean();
  p.downedClown = r.readBoolean();
  p.downedFrost = r.readBoolean();
  p.downedPirates = r.readBoolean();
  p.shadowOrbSmashed = r.readBoolean();
  p.spawnMeteor = r.readBoolean();
  p.shadowOrbCount = r.readUInt8();
  p.altarCount = r.readInt32();
  p.hardMode = r.readBoolean();
  if (version >= 257) p.afterPartyOfDoom = r.readBoolean();

  p.invasionDelay = r.readInt32();
  p.invasionSize = r.readInt32();
  p.invasionType = r.readInt32();
  p.invasionX = r.readDouble();
  if (version >= 118) p.slimeRainTime = r.readDouble();
  if (version >= 113) p.sundialCooldown = r.readUInt8();

  p.raining = r.readBoolean();
  p.rainTime = r.readInt32();
  p.maxRain = r.readFloat();
  p.savedOreTiersCobalt = r.readInt32();
  p.savedOreTiersMythril = r.readInt32();
  p.savedOreTiersAdamantite = r.readInt32();

  p.bgStyles = [
    r.readUInt8(),
    r.readUInt8(),
    r.readUInt8(),
    r.readUInt8(),
    r.readUInt8(),
    r.readUInt8(),
    r.readUInt8(),
    r.readUInt8(),
  ];
  p.cloudBgActive = r.readInt32();
  p.numClouds = r.readInt16();
  p.windSpeedTarget = r.readFloat();

  if (version < 95) {
    p.unknownHeaderTail = r.remainingBytes();
    return p;
  }

  const anglerCount = r.readInt32();
  for (let i = 0; i < anglerCount; i++) {
    p.anglerWhoFinishedToday.push(r.readString());
  }

  if (version < 99) {
    p.unknownHeaderTail = r.remainingBytes();
    return p;
  }
  p.savedAngler = r.readBoolean();

  if (version < 101) {
    p.unknownHeaderTail = r.remainingBytes();
    return p;
  }
  p.anglerQuest = r.readInt32();

  if (version < 104) {
    p.unknownHeaderTail = r.remainingBytes();
    return p;
  }
  if (version > 104) p.savedStylist = r.readBoolean();
  if (version >= 129) p.savedTaxCollector = r.readBoolean();
  if (version >= 201) p.savedGolfer = r.readBoolean();
  if (version >= 107) p.invasionSizeStart = r.readInt32();
  if (version >= 108) p.cultistDelay = r.readInt32();

  if (version < 109) {
    p.unknownHeaderTail = r.remainingBytes();
    return p;
  }

  const mobCount = r.readInt16();
  for (let i = 0; i < mobCount; i++) {
    p.killCount.push(r.readInt32());
  }
  if (version >= 289) {
    const bannerCount = r.readInt16();
    for (let i = 0; i < bannerCount; i++) {
      p.claimableBanners.push(r.readUInt16());
    }
  }

  if (version < 128) {
    p.unknownHeaderTail = r.remainingBytes();
    return p;
  }
  if (version >= 140) p.fastForwardTimeToDawn = r.readBoolean();

  if (version < 131) {
    p.unknownHeaderTail = r.remainingBytes();
    return p;
  }
  p.downedFishron = r.readBoolean();
  if (version >= 140) {
    p.downedMartians = r.readBoolean();
    p.downedAncientCultist = r.readBoolean();
    p.downedMoonlord = r.readBoolean();
  }
  p.downedHalloweenKing = r.readBoolean();
  p.downedHalloweenTree = r.readBoolean();
  p.downedChristmasIceQueen = r.readBoolean();

  if (version < 140) {
    p.unknownHeaderTail = r.remainingBytes();
    return p;
  }
  p.downedChristmasSantank = r.readBoolean();
  p.downedChristmasTree = r.readBoolean();

  p.downedTowerSolar = r.readBoolean();
  p.downedTowerVortex = r.readBoolean();
  p.downedTowerNebula = r.readBoolean();
  p.downedTowerStardust = r.readBoolean();
  p.towerActiveSolar = r.readBoolean();
  p.towerActiveVortex = r.readBoolean();
  p.towerActiveNebula = r.readBoolean();
  p.towerActiveStardust = r.readBoolean();
  p.lunarApocalypseIsUp = r.readBoolean();

  if (version >= 170) {
    p.partyManual = r.readBoolean();
    p.partyGenuine = r.readBoolean();
    p.partyCooldown = r.readInt32();
    const partyCount = r.readInt32();
    for (let i = 0; i < partyCount; i++) {
      p.partyingNpcs.push(r.readInt32());
    }
  }

  if (version >= 174) {
    p.sandstormHappening = r.readBoolean();
    p.sandstormTimeLeft = r.readInt32();
    p.sandstormSeverity = r.readFloat();
    p.sandstormIntendedSeverity = r.readFloat();
  }

  if (version >= 178) {
    p.savedBartender = r.readBoolean();
    p.downedDD2InvasionT1 = r.readBoolean();
    p.downedDD2InvasionT2 = r.readBoolean();
    p.downedDD2InvasionT3 = r.readBoolean();
  }

  if (version > 194) p.mushroomBg = r.readUInt8();
  if (version >= 215) p.underworldBg = r.readUInt8();
  if (version >= 195) {
    p.bgTree2 = r.readUInt8();
    p.bgTree3 = r.readUInt8();
    p.bgTree4 = r.readUInt8();
  }
  if (version >= 204) p.combatBookWasUsed = r.readBoolean();
  if (version >= 207) {
    p.lanternNightCooldown = r.readInt32();
    p.lanternNightGenuine = r.readBoolean();
    p.lanternNightManual = r.readBoolean();
    p.lanternNightNextNightIsGenuine = r.readBoolean();
  }
  if (version >= 211) {
    const treeTopCount = r.readInt32();
    for (let i = 0; i < treeTopCount; i++) {
      p.treeTopVariations.push(r.readInt32());
    }
  }
  if (version >= 212) {
    p.forceHalloweenForToday = r.readBoolean();
    p.forceXMasForToday = r.readBoolean();
  }
  if (version >= 216) {
    p.savedOreTiersCopper = r.readInt32();
    p.savedOreTiersIron = r.readInt32();
    p.savedOreTiersSilver = r.readInt32();
    p.savedOreTiersGold = r.readInt32();
  }
  if (version >= 217) {
    p.boughtCat = r.readBoolean();
    p.boughtDog = r.readBoolean();
    p.boughtBunny = r.readBoolean();
  }
  if (version >= 223) {
    p.downedEmpressOfLight = r.readBoolean();
    p.downedQueenSlime = r.readBoolean();
  }
  if (version >= 240) {
    p.downedDeerclops = r.readBoolean();
  }
  if (version >= 250) {
    p.unlockedSlimeBlueSpawn = r.readBoolean();
  }
  if (version >= 251) {
    p.unlockedMerchantSpawn = r.readBoolean();
    p.unlockedDemolitionistSpawn = r.readBoolean();
    p.unlockedPartyGirlSpawn = r.readBoolean();
    p.unlockedDyeTraderSpawn = r.readBoolean();
    p.unlockedTruffleSpawn = r.readBoolean();
    p.unlockedArmsDealerSpawn = r.readBoolean();
    p.unlockedNurseSpawn = r.readBoolean();
    p.unlockedPrincessSpawn = r.readBoolean();
  }
  if (version >= 259) {
    p.combatBookVolumeTwoWasUsed = r.readBoolean();
  }
  if (version >= 260) {
    p.peddlersSatchelWasUsed = r.readBoolean();
  }
  if (version >= 261) {
    p.unlockedSlimeGreenSpawn = r.readBoolean();
    p.unlockedSlimeOldSpawn = r.readBoolean();
    p.unlockedSlimePurpleSpawn = r.readBoolean();
    p.unlockedSlimeRainbowSpawn = r.readBoolean();
    p.unlockedSlimeRedSpawn = r.readBoolean();
    p.unlockedSlimeYellowSpawn = r.readBoolean();
    p.unlockedSlimeCopperSpawn = r.readBoolean();
  }
  if (version >= 264) {
    p.fastForwardTimeToDusk = r.readBoolean();
    p.moondialCooldown = r.readUInt8();
  }
  if (version >= 287) {
    p.forceHalloweenForever = r.readBoolean();
    p.forceXMasForever = r.readBoolean();
  }
  if (version >= 288) {
    p.vampireSeed = r.readBoolean();
  }
  if (version >= 296) {
    p.infectedSeed = r.readBoolean();
  }
  if (version >= 291) {
    p.tempMeteorShowerCount = r.readInt32();
    p.tempCoinRain = r.readInt32();
  }
  if (version >= 297) {
    p.teamBasedSpawnsSeed = r.readBoolean();
    const spawnCount = r.readUInt8();
    for (let i = 0; i < spawnCount; i++) {
      p.teamSpawns.push({ x: r.readInt16(), y: r.readInt16() });
    }
  }
  if (version >= 304) {
    p.dualDungeonsSeed = r.readBoolean();
  }
  if (version >= 323) {
    p.moreLightningSeed = r.readBoolean();
    p.noLightningSeed = r.readBoolean();
  }
  if (version >= 328) {
    p.noSpidersSeed = r.readBoolean();
  }
  if (version >= 299 && version < 313) {
    p.deprecatedManifestUint = r.readUInt32();
  }
  if (version >= 299) {
    p.worldManifestData = r.readString();
  }

  p.unknownHeaderTail = r.remainingBytes();
  return p;
}

export function serializeHeaderFlagsSection(
  p: WldWorldProperties,
  version: number
): Uint8Array {
  const w = new BinaryWriter();

  w.writeString(p.worldName);
  if (version >= 179) {
    if (version === 179) {
      w.writeInt32(parseInt(p.seed, 10) || 0);
    } else {
      w.writeString(p.seed ?? "");
    }
    w.writeUInt64(p.worldGenVersion);
  }
  if (version >= 181) {
    const uuid = p.uuid.length === 16 ? p.uuid : new Uint8Array(16);
    w.writeBytes(uuid);
  }
  w.writeInt32(toInt(p.worldId));
  w.writeInt32(toInt(p.leftWorld));
  w.writeInt32(toInt(p.rightWorld));
  w.writeInt32(toInt(p.topWorld));
  w.writeInt32(toInt(p.bottomWorld));
  w.writeInt32(toInt(p.maxTilesY));
  w.writeInt32(toInt(p.maxTilesX));

  if (version >= 209) {
    w.writeInt32(toInt(p.gameMode));
    if (version >= 222) w.writeBoolean(p.drunkWorld);
    if (version >= 227) w.writeBoolean(p.getGoodWorld);
    if (version >= 238) w.writeBoolean(p.tenthAnniversaryWorld);
    if (version >= 239) w.writeBoolean(p.dontStarveWorld);
    if (version >= 241) w.writeBoolean(p.notTheBeesWorld);
    if (version >= 249) w.writeBoolean(p.remixWorld);
    if (version >= 266) w.writeBoolean(p.noTrapsWorld);
    if (version >= 267) w.writeBoolean(p.zenithWorld);
    if (version >= 302) w.writeBoolean(p.skyblockWorld);
  } else if (version === 208) {
    w.writeBoolean(p.gameMode === 2);
  } else if (version >= 112) {
    w.writeBoolean(p.gameMode === 1);
  }

  if (version >= 141) w.writeInt64(p.creationTime);
  if (version >= 284) w.writeInt64(p.lastPlayed);

  w.writeUInt8(toInt(p.moonType, 0, 255));
  for (let i = 0; i < 3; i++) w.writeInt32(toInt(p.treeX[i]));
  for (let i = 0; i < 4; i++) w.writeInt32(toInt(p.treeStyle[i]));
  for (let i = 0; i < 3; i++) w.writeInt32(toInt(p.caveBackX[i]));
  for (let i = 0; i < 4; i++) w.writeInt32(toInt(p.caveBackStyle[i]));
  w.writeInt32(toInt(p.iceBackStyle));
  w.writeInt32(toInt(p.jungleBackStyle));
  w.writeInt32(toInt(p.hellBackStyle));

  w.writeInt32(toInt(p.spawnX));
  w.writeInt32(toInt(p.spawnY));
  w.writeDouble(toFloat(p.surfaceLayer));
  w.writeDouble(toFloat(p.rockLayer));
  w.writeDouble(toFloat(p.time));
  w.writeBoolean(p.dayTime);
  w.writeInt32(toInt(p.moonPhase));
  w.writeBoolean(p.bloodMoon);
  w.writeBoolean(p.eclipse);
  w.writeInt32(toInt(p.dungeonX));
  w.writeInt32(toInt(p.dungeonY));
  w.writeBoolean(p.isCrimson);

  w.writeBoolean(p.downedBoss1);
  w.writeBoolean(p.downedBoss2);
  w.writeBoolean(p.downedBoss3);
  w.writeBoolean(p.downedQueenBee);
  w.writeBoolean(p.downedMechBoss1);
  w.writeBoolean(p.downedMechBoss2);
  w.writeBoolean(p.downedMechBoss3);
  w.writeBoolean(p.downedMechBossAny);
  w.writeBoolean(p.downedPlantBoss);
  w.writeBoolean(p.downedGolemBoss);
  if (version >= 118) w.writeBoolean(p.downedSlimeKing);

  w.writeBoolean(p.savedGoblin);
  w.writeBoolean(p.savedWizard);
  w.writeBoolean(p.savedMech);
  w.writeBoolean(p.downedGoblins);
  w.writeBoolean(p.downedClown);
  w.writeBoolean(p.downedFrost);
  w.writeBoolean(p.downedPirates);
  w.writeBoolean(p.shadowOrbSmashed);
  w.writeBoolean(p.spawnMeteor);
  w.writeUInt8(toInt(p.shadowOrbCount, 0, 255));
  w.writeInt32(toInt(p.altarCount));
  w.writeBoolean(p.hardMode);
  if (version >= 257) w.writeBoolean(p.afterPartyOfDoom);

  w.writeInt32(toInt(p.invasionDelay));
  w.writeInt32(toInt(p.invasionSize));
  w.writeInt32(toInt(p.invasionType));
  w.writeDouble(toFloat(p.invasionX));
  if (version >= 118) w.writeDouble(toFloat(p.slimeRainTime));
  if (version >= 113) w.writeUInt8(toInt(p.sundialCooldown, 0, 255));

  w.writeBoolean(p.raining);
  w.writeInt32(toInt(p.rainTime));
  w.writeFloat(toFloat(p.maxRain));
  w.writeInt32(toInt(p.savedOreTiersCobalt));
  w.writeInt32(toInt(p.savedOreTiersMythril));
  w.writeInt32(toInt(p.savedOreTiersAdamantite));

  for (let i = 0; i < 8; i++) w.writeUInt8(toInt(p.bgStyles[i], 0, 255));
  w.writeInt32(toInt(p.cloudBgActive));
  w.writeInt16(toInt(p.numClouds, -32768, 32767));
  w.writeFloat(toFloat(p.windSpeedTarget));

  if (version < 95) {
    if (p.unknownHeaderTail.length > 0) w.writeBytes(p.unknownHeaderTail);
    return w.toUint8Array();
  }

  w.writeInt32(p.anglerWhoFinishedToday.length);
  for (const name of p.anglerWhoFinishedToday) {
    w.writeString(name);
  }

  if (version < 99) {
    if (p.unknownHeaderTail.length > 0) w.writeBytes(p.unknownHeaderTail);
    return w.toUint8Array();
  }
  w.writeBoolean(p.savedAngler);

  if (version < 101) {
    if (p.unknownHeaderTail.length > 0) w.writeBytes(p.unknownHeaderTail);
    return w.toUint8Array();
  }
  w.writeInt32(toInt(p.anglerQuest));

  if (version < 104) {
    if (p.unknownHeaderTail.length > 0) w.writeBytes(p.unknownHeaderTail);
    return w.toUint8Array();
  }
  if (version > 104) w.writeBoolean(p.savedStylist);
  if (version >= 129) w.writeBoolean(p.savedTaxCollector);
  if (version >= 201) w.writeBoolean(p.savedGolfer);
  if (version >= 107) w.writeInt32(toInt(p.invasionSizeStart));
  if (version >= 108) w.writeInt32(toInt(p.cultistDelay));

  if (version < 109) {
    if (p.unknownHeaderTail.length > 0) w.writeBytes(p.unknownHeaderTail);
    return w.toUint8Array();
  }

  w.writeInt16(p.killCount.length);
  for (const c of p.killCount) {
    w.writeInt32(c);
  }
  if (version >= 289) {
    w.writeInt16(p.claimableBanners.length);
    for (const b of p.claimableBanners) {
      w.writeUInt16(b);
    }
  }

  if (version < 128) {
    if (p.unknownHeaderTail.length > 0) w.writeBytes(p.unknownHeaderTail);
    return w.toUint8Array();
  }
  if (version >= 140) w.writeBoolean(p.fastForwardTimeToDawn);

  if (version < 131) {
    if (p.unknownHeaderTail.length > 0) w.writeBytes(p.unknownHeaderTail);
    return w.toUint8Array();
  }
  w.writeBoolean(p.downedFishron);
  if (version >= 140) {
    w.writeBoolean(p.downedMartians);
    w.writeBoolean(p.downedAncientCultist);
    w.writeBoolean(p.downedMoonlord);
  }
  w.writeBoolean(p.downedHalloweenKing);
  w.writeBoolean(p.downedHalloweenTree);
  w.writeBoolean(p.downedChristmasIceQueen);

  if (version < 140) {
    if (p.unknownHeaderTail.length > 0) w.writeBytes(p.unknownHeaderTail);
    return w.toUint8Array();
  }
  w.writeBoolean(p.downedChristmasSantank);
  w.writeBoolean(p.downedChristmasTree);

  w.writeBoolean(p.downedTowerSolar);
  w.writeBoolean(p.downedTowerVortex);
  w.writeBoolean(p.downedTowerNebula);
  w.writeBoolean(p.downedTowerStardust);
  w.writeBoolean(p.towerActiveSolar);
  w.writeBoolean(p.towerActiveVortex);
  w.writeBoolean(p.towerActiveNebula);
  w.writeBoolean(p.towerActiveStardust);
  w.writeBoolean(p.lunarApocalypseIsUp);

  if (version >= 170) {
    w.writeBoolean(p.partyManual);
    w.writeBoolean(p.partyGenuine);
    w.writeInt32(p.partyCooldown);
    w.writeInt32(p.partyingNpcs.length);
    for (const id of p.partyingNpcs) {
      w.writeInt32(id);
    }
  }

  if (version >= 174) {
    w.writeBoolean(p.sandstormHappening);
    w.writeInt32(p.sandstormTimeLeft);
    w.writeFloat(p.sandstormSeverity);
    w.writeFloat(p.sandstormIntendedSeverity);
  }

  if (version >= 178) {
    w.writeBoolean(p.savedBartender);
    w.writeBoolean(p.downedDD2InvasionT1);
    w.writeBoolean(p.downedDD2InvasionT2);
    w.writeBoolean(p.downedDD2InvasionT3);
  }

  if (version > 194) w.writeUInt8(p.mushroomBg);
  if (version >= 215) w.writeUInt8(p.underworldBg);
  if (version >= 195) {
    w.writeUInt8(p.bgTree2);
    w.writeUInt8(p.bgTree3);
    w.writeUInt8(p.bgTree4);
  }
  if (version >= 204) w.writeBoolean(p.combatBookWasUsed);
  if (version >= 207) {
    w.writeInt32(toInt(p.lanternNightCooldown));
    w.writeBoolean(p.lanternNightGenuine);
    w.writeBoolean(p.lanternNightManual);
    w.writeBoolean(p.lanternNightNextNightIsGenuine);
  }
  if (version >= 211) {
    w.writeInt32(p.treeTopVariations.length);
    for (const v of p.treeTopVariations) {
      w.writeInt32(toInt(v));
    }
  }
  if (version >= 212) {
    w.writeBoolean(p.forceHalloweenForToday);
    w.writeBoolean(p.forceXMasForToday);
  }
  if (version >= 216) {
    w.writeInt32(toInt(p.savedOreTiersCopper));
    w.writeInt32(toInt(p.savedOreTiersIron));
    w.writeInt32(toInt(p.savedOreTiersSilver));
    w.writeInt32(toInt(p.savedOreTiersGold));
  }
  if (version >= 217) {
    w.writeBoolean(p.boughtCat);
    w.writeBoolean(p.boughtDog);
    w.writeBoolean(p.boughtBunny);
  }
  if (version >= 223) {
    w.writeBoolean(p.downedEmpressOfLight);
    w.writeBoolean(p.downedQueenSlime);
  }
  if (version >= 240) w.writeBoolean(p.downedDeerclops);
  if (version >= 250) w.writeBoolean(p.unlockedSlimeBlueSpawn);
  if (version >= 251) {
    w.writeBoolean(p.unlockedMerchantSpawn);
    w.writeBoolean(p.unlockedDemolitionistSpawn);
    w.writeBoolean(p.unlockedPartyGirlSpawn);
    w.writeBoolean(p.unlockedDyeTraderSpawn);
    w.writeBoolean(p.unlockedTruffleSpawn);
    w.writeBoolean(p.unlockedArmsDealerSpawn);
    w.writeBoolean(p.unlockedNurseSpawn);
    w.writeBoolean(p.unlockedPrincessSpawn);
  }
  if (version >= 259) w.writeBoolean(p.combatBookVolumeTwoWasUsed);
  if (version >= 260) w.writeBoolean(p.peddlersSatchelWasUsed);
  if (version >= 261) {
    w.writeBoolean(p.unlockedSlimeGreenSpawn);
    w.writeBoolean(p.unlockedSlimeOldSpawn);
    w.writeBoolean(p.unlockedSlimePurpleSpawn);
    w.writeBoolean(p.unlockedSlimeRainbowSpawn);
    w.writeBoolean(p.unlockedSlimeRedSpawn);
    w.writeBoolean(p.unlockedSlimeYellowSpawn);
    w.writeBoolean(p.unlockedSlimeCopperSpawn);
  }
  if (version >= 264) {
    w.writeBoolean(p.fastForwardTimeToDusk);
    w.writeUInt8(toInt(p.moondialCooldown, 0, 255));
  }
  if (version >= 287) {
    w.writeBoolean(p.forceHalloweenForever);
    w.writeBoolean(p.forceXMasForever);
  }
  if (version >= 288) w.writeBoolean(p.vampireSeed);
  if (version >= 296) w.writeBoolean(p.infectedSeed);
  if (version >= 291) {
    w.writeInt32(p.tempMeteorShowerCount);
    w.writeInt32(p.tempCoinRain);
  }
  if (version >= 297) {
    w.writeBoolean(p.teamBasedSpawnsSeed);
    w.writeUInt8(p.teamSpawns.length);
    for (const sp of p.teamSpawns) {
      w.writeInt16(sp.x);
      w.writeInt16(sp.y);
    }
  }
  if (version >= 304) w.writeBoolean(p.dualDungeonsSeed);
  if (version >= 323) {
    w.writeBoolean(p.moreLightningSeed);
    w.writeBoolean(p.noLightningSeed);
  }
  if (version >= 328) w.writeBoolean(p.noSpidersSeed);
  if (version >= 299 && version < 313) {
    w.writeUInt32(p.deprecatedManifestUint ?? 0);
  }
  if (version >= 299) {
    w.writeString(p.worldManifestData ?? "");
  }

  if (p.unknownHeaderTail.length > 0) {
    w.writeBytes(p.unknownHeaderTail);
  }

  return w.toUint8Array();
}

function parseCreativePowersSection(
  sectionBytes: Uint8Array
): { ok: boolean; entries: WldCreativePowerEntry[] } {
  const r = new BinaryReader(sectionBytes);
  const entries: WldCreativePowerEntry[] = [];
  try {
    while (!r.isEOF()) {
      const hasNext = r.readBoolean();
      if (!hasNext) {
        return { ok: r.pos === sectionBytes.length, entries };
      }
      const id = r.readUInt16();
      if (
        id === CREATIVE_POWER_IDS.time_setspeed ||
        id === CREATIVE_POWER_IDS.setdifficulty ||
        id === CREATIVE_POWER_IDS.setspawnrate
      ) {
        entries.push({ id, kind: "float", value: r.readFloat() });
      } else if (
        id === CREATIVE_POWER_IDS.time_setfrozen ||
        id === CREATIVE_POWER_IDS.godmode ||
        id === CREATIVE_POWER_IDS.rain_setfrozen ||
        id === CREATIVE_POWER_IDS.wind_setfrozen ||
        id === CREATIVE_POWER_IDS.increaseplacementrange ||
        id === CREATIVE_POWER_IDS.biomespread_setfrozen
      ) {
        entries.push({ id, kind: "bool", value: r.readBoolean() });
      } else {
        return { ok: false, entries: [] };
      }
    }
  } catch {
    return { ok: false, entries: [] };
  }
  return { ok: false, entries: [] };
}

export function serializeCreativePowersSection(entries: WldCreativePowerEntry[]): Uint8Array {
  const w = new BinaryWriter();
  for (const item of entries) {
    w.writeBoolean(true);
    w.writeUInt16(item.id);
    if (item.kind === "float") {
      const num = typeof item.value === "number" ? item.value : 0;
      w.writeFloat(toFloat(num));
    } else {
      w.writeBoolean(Boolean(item.value));
    }
  }
  w.writeBoolean(false);
  return w.toUint8Array();
}

export function serializeSectionHeaderBytes(
  version: number,
  edition: EditionType,
  fileType: number,
  revision: number,
  rawFlags: bigint,
  isFavorite: boolean,
  sectionPointers: number[],
  rawTileFrameImportant: Uint8Array
): Uint8Array {
  const w = new BinaryWriter();
  w.writeInt32(version);
  w.writeBytes(edition === "xindong" ? SIG_CHINA_BYTES : SIG_GLOBAL_BYTES);
  w.writeUInt8(fileType);
  w.writeUInt32(revision);
  const nextFlags = isFavorite ? rawFlags | 1n : rawFlags & ~1n;
  w.writeUInt64(nextFlags);
  w.writeInt16(sectionPointers.length);
  for (const ptr of sectionPointers) {
    w.writeInt32(ptr);
  }
  w.writeBytes(rawTileFrameImportant);
  return w.toUint8Array();
}

export function serializeFooterBytes(worldName: string, worldId: number): Uint8Array {
  const w = new BinaryWriter();
  w.writeBoolean(true);
  w.writeString(worldName);
  w.writeInt32(worldId);
  return w.toUint8Array();
}

/**
 * 解析 .wld 地图文件头部与基础世界元数据（仅需文件前 64KB 切片）
 */
export function parseWldHeader(
  bytes: Uint8Array,
  fileName: string,
  fileSize: number
): WldHeaderInfo {
  if (bytes.length < 16) {
    throw new AppError("FILE_FORMAT", "文件过小，不是有效的 .wld 地图存档", {
      context: { fileName, fileSize, headerBytes: bytes.length },
    });
  }

  let magicOffset = -1;
  let edition: EditionType | "unknown" = "unknown";
  let rawMagic = "";

  if (matchSequenceAt(bytes, SIG_GLOBAL_BYTES, 4)) {
    magicOffset = 4;
    edition = "relogic";
    rawMagic = "relogic";
  } else if (matchSequenceAt(bytes, SIG_CHINA_BYTES, 4)) {
    magicOffset = 4;
    edition = "xindong";
    rawMagic = "xindong";
  } else {
    const glIdx = indexOfSequence(bytes, SIG_GLOBAL_BYTES, 64);
    const chIdx = indexOfSequence(bytes, SIG_CHINA_BYTES, 64);
    if (glIdx >= 0 && (chIdx < 0 || glIdx < chIdx)) {
      magicOffset = glIdx;
      edition = "relogic";
      rawMagic = "relogic";
    } else if (chIdx >= 0) {
      magicOffset = chIdx;
      edition = "xindong";
      rawMagic = "xindong";
    }
  }

  if (magicOffset < 0) {
    throw new AppError("FILE_FORMAT", "未在文件头中检测到 relogic / xindong 签名", {
      suggestion:
        "请确认选择的是泰拉瑞亚 1.3+ 正式地图存档 (.wld)，而非加密角色存档 (.plr) 或旧版压缩文件。",
      context: { fileName, fileSize },
    });
  }

  const reader = new BinaryReader(bytes);
  const version = magicOffset === 4 ? reader.readInt32() : 0;
  const fileType = magicOffset + 7 < bytes.length ? bytes[magicOffset + 7] : 0;

  if (fileType === 3) {
    throw new AppError("FILE_FORMAT", "检测到这可能是角色存档 (.plr)", {
      suggestion: "请切换到顶栏的「角色存档」工具打开 .plr 文件。",
      context: { fileName, fileSize, rawMagic, fileType },
    });
  }

  let revision = 0;
  let isFavorite = false;
  let sectionCount = 0;
  let worldName: string | null = null;
  let seed: string | null = null;
  let worldId: number | null = null;
  let maxTilesX: number | null = null;
  let maxTilesY: number | null = null;
  let gameMode: number | null = null;
  let worldFlags: Partial<WldHeaderInfo> = {};

  if (magicOffset === 4 && bytes.length >= 26) {
    reader.pos = 12;
    revision = reader.readUInt32();
    const flags = reader.readUInt64();
    isFavorite = (flags & 1n) !== 0n;
    sectionCount = reader.readInt16();

    try {
      if (sectionCount >= 1 && sectionCount <= 64 && 26 + sectionCount * 4 <= bytes.length) {
        reader.pos = 26;
        const headerSectionOffset = reader.readInt32();
        const section1Offset = sectionCount >= 2 ? reader.readInt32() : 0;
        if (headerSectionOffset > 0 && headerSectionOffset < bytes.length) {
          reader.pos = headerSectionOffset;
          worldName = reader.readString();
          if (version >= 179) {
            seed = version === 179 ? String(reader.readInt32()) : reader.readString();
            reader.readUInt64(); // generatorVersion
          }
          if (version >= 181) {
            reader.readBytes(16); // UUID
          }
          worldId = reader.readInt32();
          reader.readInt32();
          reader.readInt32();
          reader.readInt32();
          reader.readInt32();
          maxTilesY = reader.readInt32();
          maxTilesX = reader.readInt32();

          if (version >= 209) {
            gameMode = reader.readInt32();
          } else if (version === 208) {
            gameMode = reader.readBoolean() ? 2 : 0;
          } else if (version >= 112) {
            gameMode = reader.readBoolean() ? 1 : 0;
          }

          if (section1Offset > headerSectionOffset && section1Offset <= bytes.length) {
            try {
              const p = parseHeaderFlagsSection(
                bytes.subarray(headerSectionOffset, section1Offset),
                version
              );
              worldFlags = {
                isCrimson: p.isCrimson,
                hardMode: p.hardMode,
                drunkWorld: p.drunkWorld,
                getGoodWorld: p.getGoodWorld,
                tenthAnniversaryWorld: p.tenthAnniversaryWorld,
                dontStarveWorld: p.dontStarveWorld,
                notTheBeesWorld: p.notTheBeesWorld,
                remixWorld: p.remixWorld,
                noTrapsWorld: p.noTrapsWorld,
                zenithWorld: p.zenithWorld,
              };
            } catch {
              // 头部部分字段缺失时保留已解析的基础信息
            }
          }
        }
      }
    } catch {
      // 非常规或未来版本头字段变化时不阻断签名互转
    }
  }

  return {
    fileName,
    fileSize,
    version,
    edition,
    magicOffset,
    rawMagic,
    fileType,
    revision,
    isFavorite,
    sectionCount,
    worldName,
    seed,
    worldId,
    maxTilesX,
    maxTilesY,
    sizeLabel: getWorldSizeLabel(maxTilesX, maxTilesY),
    gameMode,
    gameModeLabel: getGameModeLabel(gameMode),
    ...worldFlags,
  };
}

/**
 * 完整解析 .wld 地图头、旅途权限与文件尾校验（仅按需读取头部和尾部切片，不加载中间物块数据）
 */
export async function parseWldFile(file: File | Blob, fileNameOverride?: string): Promise<WldWorldData> {
  const fileName = fileNameOverride ?? (file instanceof File ? file.name : "world.wld");
  const fileSize = file.size;

  const initialEnd = Math.min(fileSize, WLD_HEADER_SLICE_BYTES);
  let headBytes = new Uint8Array(await file.slice(0, initialEnd).arrayBuffer());
  const baseHeader = parseWldHeader(headBytes, fileName, fileSize);

  const fallbackResult = (reason: string): WldWorldData => ({
    ...baseHeader,
    rawFlags: 0n,
    sectionPointers: [],
    rawTileFrameImportant: new Uint8Array(0),
    canEditProperties: false,
    editDisabledReason: reason,
    props: null,
    canEditChests: false,
    chests: null,
    canEditSigns: false,
    signs: [],
    canEditNpcs: false,
    npcs: null,
    canEditBestiary: false,
    bestiary: null,
    hasCreativePowers: false,
    creativePowers: [],
    footerVerified: false,
    footerStart: 0,
    footerEnd: 0,
  });

  if (baseHeader.magicOffset !== 4 || baseHeader.version < 140 || baseHeader.fileType !== 2) {
    return fallbackResult("仅支持 1.3.0.1+ 正式版属性编辑，已启用签名互转模式。");
  }

  if (baseHeader.sectionCount < 2 || baseHeader.sectionCount > 64) {
    return fallbackResult("区块指针异常，已启用签名互转模式。");
  }

  const pointerTableEnd = 26 + baseHeader.sectionCount * 4;
  if (headBytes.length < pointerTableEnd) {
    return fallbackResult("文件头不完整，已启用签名互转模式。");
  }

  const parseState = { stage: "pointers" };
  try {
    return await parseWldSections(file, fileSize, baseHeader, headBytes, pointerTableEnd, fallbackResult, parseState);
  } catch (err) {
    throw toAppError(err, {
      context: {
        fileName,
        fileSize,
        parsedVersion: baseHeader.version,
        parsedMagic: baseHeader.rawMagic,
        stage: parseState.stage,
      },
    });
  }
}

async function parseWldSections(
  file: File | Blob,
  fileSize: number,
  baseHeader: WldHeaderInfo,
  headBytes: Uint8Array,
  pointerTableEnd: number,
  fallbackResult: (reason: string) => WldWorldData,
  parseState: { stage: string }
): Promise<WldWorldData> {
  const r = new BinaryReader(headBytes);
  r.pos = 12;
  const revision = r.readUInt32();
  const rawFlags = r.readUInt64();
  const sectionCount = r.readInt16();
  const sectionPointers: number[] = [];
  for (let i = 0; i < sectionCount; i++) {
    sectionPointers.push(r.readInt32());
  }

  const sec0 = sectionPointers[0];
  const sec1 = sectionPointers[1];
  const lastPtr = sectionPointers[sectionCount - 1];

  if (
    sec0 < pointerTableEnd ||
    sec1 <= sec0 ||
    sec1 > fileSize ||
    lastPtr < sec1 ||
    lastPtr >= fileSize
  ) {
    return fallbackResult("区块偏移无效，已启用签名互转模式。");
  }

  // 若 HeaderFlags 区段超过 64KB，按需补全读取到 sec1
  if (sec1 > headBytes.length) {
    headBytes = new Uint8Array(await file.slice(0, sec1).arrayBuffer());
  }

  parseState.stage = "headerFlags";
  const rawTileFrameImportant = headBytes.slice(pointerTableEnd, sec0);
  const headerFlagsBytes = headBytes.slice(sec0, sec1);

  let props: WldWorldProperties;
  try {
    props = parseHeaderFlagsSection(headerFlagsBytes, baseHeader.version);
    const reserialized = serializeHeaderFlagsSection(props, baseHeader.version);
    if (!bytesEqual(reserialized, headerFlagsBytes)) {
      return fallbackResult("属性区段校验未通过，已启用签名互转模式。");
    }
  } catch {
    return fallbackResult("属性区段格式暂不兼容，已启用签名互转模式。");
  }

  // 按需读取 Section 2 (Chests) + Section 3 (Signs) + Section 4 (NPCs)，跳过庞大的 Section 1 物块区
  let canEditChests = false;
  let chests: WldChestsSection | null = null;
  let canEditSigns = false;
  let signs: WldSign[] = [];
  let canEditNpcs = false;
  let npcs: WldNpcsSection | null = null;

  if (
    sectionCount >= 6 &&
    sectionPointers[2] >= sec1 &&
    sectionPointers[3] >= sectionPointers[2] &&
    sectionPointers[4] >= sectionPointers[3] &&
    sectionPointers[5] >= sectionPointers[4] &&
    sectionPointers[5] <= lastPtr
  ) {
    parseState.stage = "midSections";
    const midBase = sectionPointers[2];
    const midBytes = new Uint8Array(await file.slice(midBase, sectionPointers[5]).arrayBuffer());
    const chestsSlice = midBytes.subarray(0, sectionPointers[3] - midBase);
    const signsSlice = midBytes.subarray(sectionPointers[3] - midBase, sectionPointers[4] - midBase);
    const npcsSlice = midBytes.subarray(sectionPointers[4] - midBase);

    try {
      const parsed = parseChestsSection(chestsSlice, baseHeader.version);
      if (bytesEqual(serializeChestsSection(parsed, baseHeader.version), chestsSlice)) {
        chests = parsed;
        canEditChests = true;
      }
    } catch {
      canEditChests = false;
    }

    try {
      const parsed = parseSignsSection(signsSlice);
      if (bytesEqual(serializeSignsSection(parsed), signsSlice)) {
        signs = parsed;
        canEditSigns = true;
      }
    } catch {
      canEditSigns = false;
    }

    try {
      const parsed = parseNpcsSection(npcsSlice, baseHeader.version);
      if (bytesEqual(serializeNpcsSection(parsed, baseHeader.version), npcsSlice)) {
        npcs = parsed;
        canEditNpcs = true;
      }
    } catch {
      canEditNpcs = false;
    }
  }

  const hasBestiaryRange =
    baseHeader.version >= 210 &&
    sectionCount >= 10 &&
    sectionPointers[8] >= sec1 &&
    sectionPointers[9] >= sectionPointers[8] &&
    sectionPointers[9] <= lastPtr;

  const hasCpRange =
    baseHeader.version >= 220 &&
    sectionCount >= 11 &&
    sectionPointers[9] >= sec1 &&
    sectionPointers[10] >= sectionPointers[9] &&
    sectionPointers[10] === lastPtr;

  const tailStart = hasBestiaryRange
    ? sectionPointers[8]
    : hasCpRange
      ? sectionPointers[9]
      : lastPtr;
  if (tailStart < sec1 || tailStart >= fileSize) {
    return fallbackResult("尾部校验区偏移异常，已启用签名互转模式。");
  }

  parseState.stage = "tailSections";
  const tailBytes = new Uint8Array(await file.slice(tailStart, fileSize).arrayBuffer());

  let canEditBestiary = false;
  let bestiary: WldBestiary | null = null;
  if (hasBestiaryRange) {
    const bestiaryLen = sectionPointers[9] - sectionPointers[8];
    const bestiaryBytes = tailBytes.subarray(0, bestiaryLen);
    try {
      const parsed = parseBestiarySection(bestiaryBytes);
      if (bytesEqual(serializeBestiarySection(parsed), bestiaryBytes)) {
        bestiary = parsed;
        canEditBestiary = true;
      }
    } catch {
      canEditBestiary = false;
    }
  }

  let hasCreativePowers = false;
  let creativePowers: WldCreativePowerEntry[] = [];
  if (hasCpRange) {
    const cpOffset = sectionPointers[9] - tailStart;
    const cpLen = sectionPointers[10] - sectionPointers[9];
    const cpBytes = tailBytes.subarray(cpOffset, cpOffset + cpLen);
    const parsedCp = parseCreativePowersSection(cpBytes);
    if (parsedCp.ok) {
      const reCp = serializeCreativePowersSection(parsedCp.entries);
      if (bytesEqual(reCp, cpBytes)) {
        hasCreativePowers = true;
        creativePowers = parsedCp.entries;
      }
    }
  }

  const footerLocalOffset = lastPtr - tailStart;
  const footerSlice = tailBytes.subarray(footerLocalOffset);
  let footerVerified = false;
  let footerEnd = lastPtr;

  try {
    const fr = new BinaryReader(footerSlice);
    const validFlag = fr.readBoolean();
    const footerName = fr.readString();
    const footerId = fr.readInt32();
    if (validFlag && footerName === props.worldName && footerId === props.worldId) {
      footerVerified = true;
      footerEnd = lastPtr + fr.pos;
    }
  } catch {
    footerVerified = false;
  }

  if (!footerVerified) {
    return fallbackResult("尾部校验未匹配，已启用签名互转模式。");
  }

  return {
    ...baseHeader,
    revision,
    isFavorite: (rawFlags & 1n) !== 0n,
    rawFlags,
    sectionCount,
    worldName: props.worldName,
    seed: props.seed,
    worldId: props.worldId,
    maxTilesX: props.maxTilesX,
    maxTilesY: props.maxTilesY,
    sizeLabel: getWorldSizeLabel(props.maxTilesX, props.maxTilesY),
    gameMode: props.gameMode,
    gameModeLabel: getGameModeLabel(props.gameMode),
    sectionPointers,
    rawTileFrameImportant,
    canEditProperties: true,
    editDisabledReason: null,
    props,
    canEditChests,
    chests,
    canEditSigns,
    signs,
    canEditNpcs,
    npcs,
    canEditBestiary,
    bestiary,
    hasCreativePowers,
    creativePowers,
    footerVerified: true,
    footerStart: lastPtr,
    footerEnd,
  };
}

/**
 * 零拷贝切片重组 .wld 文件，仅替换 7 字节发行版签名
 */
export function buildPatchedWldBlob(
  file: Blob,
  magicOffset: number,
  targetEdition: EditionType
): Blob {
  if (magicOffset < 0) {
    return file;
  }
  const targetBytes = targetEdition === "xindong" ? SIG_CHINA_BYTES : SIG_GLOBAL_BYTES;
  return new Blob(
    [file.slice(0, magicOffset), targetBytes, file.slice(magicOffset + 7)],
    { type: "application/octet-stream" }
  );
}

/**
 * 零拷贝组装修改后的 .wld 文件，保留物块区不变并精确重算区块偏移与尾部校验
 */
export function buildEditedWldBlob(
  file: Blob,
  worldData: WldWorldData,
  targetEdition: EditionType,
  overrideTilesBytes?: Uint8Array | null
): Blob {
  if (!worldData.canEditProperties || !worldData.props) {
    return buildPatchedWldBlob(file, worldData.magicOffset, targetEdition);
  }

  const p = worldData.props;
  const oldPtrs = worldData.sectionPointers;
  const sectionDeltas = new Array<number>(oldPtrs.length).fill(0);

  const newHeaderBytes = serializeHeaderFlagsSection(p, worldData.version);
  sectionDeltas[0] = newHeaderBytes.length - (oldPtrs[1] - oldPtrs[0]);

  if (overrideTilesBytes && oldPtrs.length >= 3) {
    sectionDeltas[1] = overrideTilesBytes.length - (oldPtrs[2] - oldPtrs[1]);
  }

  let newChestsBytes: Uint8Array | null = null;
  if (worldData.canEditChests && worldData.chests && oldPtrs.length >= 4) {
    newChestsBytes = serializeChestsSection(worldData.chests, worldData.version);
    sectionDeltas[2] = newChestsBytes.length - (oldPtrs[3] - oldPtrs[2]);
  }

  let newSignsBytes: Uint8Array | null = null;
  if (worldData.canEditSigns && oldPtrs.length >= 5) {
    newSignsBytes = serializeSignsSection(worldData.signs);
    sectionDeltas[3] = newSignsBytes.length - (oldPtrs[4] - oldPtrs[3]);
  }

  let newNpcsBytes: Uint8Array | null = null;
  if (worldData.canEditNpcs && worldData.npcs && oldPtrs.length >= 6) {
    newNpcsBytes = serializeNpcsSection(worldData.npcs, worldData.version);
    sectionDeltas[4] = newNpcsBytes.length - (oldPtrs[5] - oldPtrs[4]);
  }

  let newBestiaryBytes: Uint8Array | null = null;
  if (worldData.canEditBestiary && worldData.bestiary && oldPtrs.length >= 10) {
    newBestiaryBytes = serializeBestiarySection(worldData.bestiary);
    sectionDeltas[8] = newBestiaryBytes.length - (oldPtrs[9] - oldPtrs[8]);
  }

  let newCpBytes: Uint8Array | null = null;
  if (worldData.hasCreativePowers && worldData.sectionCount >= 11) {
    newCpBytes = serializeCreativePowersSection(worldData.creativePowers);
    sectionDeltas[9] = newCpBytes.length - (oldPtrs[10] - oldPtrs[9]);
  }

  let cumulativeDelta = 0;
  const newPtrs = oldPtrs.map((ptr, idx) => {
    const next = ptr + cumulativeDelta;
    cumulativeDelta += sectionDeltas[idx] ?? 0;
    return next;
  });

  const newSectionHeaderBytes = serializeSectionHeaderBytes(
    worldData.version,
    targetEdition,
    worldData.fileType,
    worldData.revision,
    worldData.rawFlags,
    worldData.isFavorite,
    newPtrs,
    worldData.rawTileFrameImportant
  );

  const safeWorldName = p.worldName ?? "";
  const safeWorldId = toInt(p.worldId);
  const newFooterBytes = serializeFooterBytes(safeWorldName, safeWorldId);

  // 导出前回读一致性校验
  try {
    if (newSectionHeaderBytes.length !== newPtrs[0]) {
      throw new Error("SectionHeader 长度与 sectionPointers[0] 不一致");
    }
    const verifiedProps = parseHeaderFlagsSection(newHeaderBytes, worldData.version);
    if (verifiedProps.worldName !== safeWorldName || verifiedProps.worldId !== safeWorldId) {
      throw new Error("HeaderFlags 回读名称或世界 ID 不一致");
    }
    if (newChestsBytes) parseChestsSection(newChestsBytes, worldData.version);
    if (newSignsBytes) parseSignsSection(newSignsBytes);
    if (newNpcsBytes) parseNpcsSection(newNpcsBytes, worldData.version);
    if (newBestiaryBytes) parseBestiarySection(newBestiaryBytes);
    if (newCpBytes) {
      const verifiedCp = parseCreativePowersSection(newCpBytes);
      if (!verifiedCp.ok) {
        throw new Error("CreativePowers 回读校验失败");
      }
    }
    const fr = new BinaryReader(newFooterBytes);
    if (!fr.readBoolean() || fr.readString() !== safeWorldName || fr.readInt32() !== safeWorldId) {
      throw new Error("Footer 回读校验失败");
    }
  } catch (err) {
    throw new AppError("EXPORT_VERIFY", "导出前地图一致性校验未通过", {
      suggestion: "为防止生成损坏的地图存档，本次导出已拦截。请检查输入的名称或数值。",
      context: {
        fileName: worldData.fileName,
        version: worldData.version,
        targetEdition,
      },
      cause: err,
    });
  }

  const parts: BlobPart[] = [
    newSectionHeaderBytes as BlobPart,
    newHeaderBytes as BlobPart,
  ];

  // 按顺序透传或替换中间各区段（[ptr1..footerStart)）
  const replacements = new Map<number, Uint8Array>();
  if (overrideTilesBytes && oldPtrs.length >= 3) replacements.set(1, overrideTilesBytes);
  if (newChestsBytes) replacements.set(2, newChestsBytes);
  if (newSignsBytes) replacements.set(3, newSignsBytes);
  if (newNpcsBytes) replacements.set(4, newNpcsBytes);
  if (newBestiaryBytes) replacements.set(8, newBestiaryBytes);
  if (newCpBytes) replacements.set(9, newCpBytes);

  let cursor = oldPtrs[1];
  const sortedSecs = [...replacements.keys()].sort((a, b) => a - b);
  for (const secIdx of sortedSecs) {
    const secStart = oldPtrs[secIdx];
    const secEnd = oldPtrs[secIdx + 1];
    if (secStart > cursor) {
      parts.push(file.slice(cursor, secStart));
    }
    parts.push(replacements.get(secIdx)! as BlobPart);
    cursor = secEnd;
  }
  if (cursor < worldData.footerStart) {
    parts.push(file.slice(cursor, worldData.footerStart));
  }

  parts.push(newFooterBytes as BlobPart);
  if (worldData.footerEnd < worldData.fileSize) {
    parts.push(file.slice(worldData.footerEnd));
  }

  return new Blob(parts, { type: "application/octet-stream" });
}

/**
 * 构建修改或跨版本转换后的 .wld 地图文件（支持 1.4.4.9 ~ 1.4.6.2 互转与超版本数据自动清洗）
 */
export async function buildConvertedWldBlob(
  file: Blob,
  worldData: WldWorldData,
  targetEdition: EditionType,
  targetVersion?: number,
  overrideTilesBytes?: Uint8Array | null
): Promise<{ blob: Blob; report: WldConvertReport | null }> {
  const effectiveVersion = targetVersion ?? worldData.version;
  const srcEdition: EditionType = worldData.edition === "xindong" ? "xindong" : "relogic";
  const srcTfiCount =
    worldData.rawTileFrameImportant.length >= 2
      ? worldData.rawTileFrameImportant[0] | (worldData.rawTileFrameImportant[1] << 8)
      : 0;
  const needsCrossEditionSanitize =
    srcEdition !== targetEdition ||
    (targetEdition === "relogic" && srcTfiCount >= LATEST_TILE_LIMITS.xindongTileCount);

  if (effectiveVersion === worldData.version && !needsCrossEditionSanitize) {
    return {
      blob: buildEditedWldBlob(file, worldData, targetEdition, overrideTilesBytes),
      report: null,
    };
  }

  if (
    !worldData.canEditProperties ||
    !worldData.props ||
    !isWldConvertibleVersion(worldData.version) ||
    !isWldConvertibleVersion(effectiveVersion)
  ) {
    throw new AppError("FILE_FORMAT", "当前地图版本暂不支持跨版本转换", {
      suggestion: `目前地图版本转换支持 ${WLD_CONVERT_MIN_GAME_VERSION} (v${WLD_CONVERT_MIN_VERSION}) 至 ${WLD_CONVERT_MAX_GAME_VERSION} (v${WLD_CONVERT_MAX_VERSION}) 之间互转。`,
      context: {
        sourceVersion: worldData.version,
        targetVersion: effectiveVersion,
      },
    });
  }

  const srcLimits = getWldVersionLimits(worldData.version, srcEdition);
  const dstLimits = getWldVersionLimits(effectiveVersion, targetEdition);
  const actualSrcTfiCount = srcTfiCount > 0 ? srcTfiCount : srcLimits.tileCount;

  const oldPtrs = worldData.sectionPointers;
  const replacements = new Map<number, Uint8Array>();

  // Section 0: HeaderProps
  const nextProps = sanitizeHeaderForVersion(
    worldData.props,
    worldData.version,
    effectiveVersion,
    dstLimits
  );
  const newHeaderBytes = serializeHeaderFlagsSection(nextProps, effectiveVersion);
  replacements.set(0, newHeaderBytes);

  // Section 1: Tiles（目标版本上限更低，或国服转国际服需清专属物块/家具样式时流式清洗）
  const checkVanillaFrameBounds =
    targetEdition === "relogic" &&
    (srcEdition === "xindong" || actualSrcTfiCount >= LATEST_TILE_LIMITS.xindongTileCount);
  let tilesCleared = 0;
  let frameTilesCleared = 0;
  let wallsCleared = 0;
  let clearedContainerCoords: Set<string> | undefined;

  if (
    oldPtrs.length >= 3 &&
    (dstLimits.tileCount < actualSrcTfiCount ||
      dstLimits.wallCount < srcLimits.wallCount ||
      checkVanillaFrameBounds)
  ) {
    const srcTiles =
      overrideTilesBytes ?? new Uint8Array(await file.slice(oldPtrs[1], oldPtrs[2]).arrayBuffer());
    const res = sanitizeTilesSection(
      srcTiles,
      worldData.rawTileFrameImportant,
      dstLimits.tileCount,
      dstLimits.wallCount,
      worldData.props.maxTilesY,
      checkVanillaFrameBounds ? VANILLA_1461_TILE_FRAME_BOUNDS : undefined
    );
    tilesCleared = res.tilesCleared;
    frameTilesCleared = res.frameTilesCleared;
    wallsCleared = res.wallsCleared;
    clearedContainerCoords = res.clearedContainerCoords;
    if (res.modified) {
      replacements.set(1, res.bytes);
    } else if (overrideTilesBytes) {
      replacements.set(1, overrideTilesBytes);
    }
  } else if (overrideTilesBytes && oldPtrs.length >= 3) {
    replacements.set(1, overrideTilesBytes);
  }

  // Section 2: Chests
  let newChestsBytes: Uint8Array | null = null;
  let chestItemsCleared = 0;
  let chestPrefixesReset = 0;
  let orphanChestsRemoved = 0;
  if (worldData.canEditChests && worldData.chests && oldPtrs.length >= 4) {
    const chestRes = sanitizeChestsForVersion(
      worldData.chests,
      dstLimits,
      clearedContainerCoords,
      effectiveVersion
    );
    chestItemsCleared = chestRes.itemsCleared;
    chestPrefixesReset = chestRes.prefixesReset;
    orphanChestsRemoved = chestRes.orphanChestsRemoved;
    newChestsBytes = serializeChestsSection(chestRes.chests, effectiveVersion);
    replacements.set(2, newChestsBytes);
  }

  // Section 3: Signs
  let newSignsBytes: Uint8Array | null = null;
  if (worldData.canEditSigns && oldPtrs.length >= 5) {
    newSignsBytes = serializeSignsSection(worldData.signs);
    replacements.set(3, newSignsBytes);
  }

  // Section 4: NPCs
  let newNpcsBytes: Uint8Array | null = null;
  let npcsRemoved = 0;
  let mobsRemoved = 0;
  if (worldData.canEditNpcs && worldData.npcs && oldPtrs.length >= 6) {
    const npcRes = sanitizeNpcsForVersion(worldData.npcs, dstLimits);
    npcsRemoved = npcRes.npcsRemoved;
    mobsRemoved = npcRes.mobsRemoved;
    newNpcsBytes = serializeNpcsSection(npcRes.npcs, effectiveVersion);
    replacements.set(4, newNpcsBytes);
  }

  // Section 5: TileEntities（TEDisplayDoll 在 v307/v308 有结构变化，升降均需重编码）
  let newTileEntitiesBytes: Uint8Array | null = null;
  let tileEntitiesRemoved = 0;
  let tileEntityItemsCleared = 0;
  if (oldPtrs.length >= 7 && oldPtrs[6] > oldPtrs[5]) {
    const rawTeBuf = await file.slice(oldPtrs[5], oldPtrs[6]).arrayBuffer();
    const teRes = sanitizeTileEntitiesSection(
      new Uint8Array(rawTeBuf),
      worldData.version,
      effectiveVersion,
      dstLimits
    );
    tileEntitiesRemoved = teRes.entitiesRemoved;
    tileEntityItemsCleared = teRes.itemsCleared;
    newTileEntitiesBytes = teRes.bytes;
    replacements.set(5, newTileEntitiesBytes);
  }

  // Section 7: TownManager（降级 NPC 上限时过滤不存在的房间记录）
  let townRoomsRemoved = 0;
  if (oldPtrs.length >= 9 && oldPtrs[8] > oldPtrs[7] && dstLimits.npcCount < srcLimits.npcCount) {
    const rawTmBuf = await file.slice(oldPtrs[7], oldPtrs[8]).arrayBuffer();
    const tmRes = sanitizeTownManagerSection(new Uint8Array(rawTmBuf), dstLimits);
    townRoomsRemoved = tmRes.roomsRemoved;
    if (tmRes.roomsRemoved > 0) {
      replacements.set(7, tmRes.bytes);
    }
  }

  // Section 8: Bestiary & Section 9: CreativePowers
  let newBestiaryBytes: Uint8Array | null = null;
  if (worldData.canEditBestiary && worldData.bestiary && oldPtrs.length >= 10) {
    newBestiaryBytes = serializeBestiarySection(worldData.bestiary);
    replacements.set(8, newBestiaryBytes);
  }

  let newCpBytes: Uint8Array | null = null;
  if (worldData.hasCreativePowers && worldData.sectionCount >= 11) {
    newCpBytes = serializeCreativePowersSection(worldData.creativePowers);
    replacements.set(9, newCpBytes);
  }

  const newTfiBytes = buildTargetTileFrameImportant(
    worldData.rawTileFrameImportant,
    effectiveVersion,
    targetEdition
  );
  const newPtr0 = 26 + oldPtrs.length * 4 + newTfiBytes.length;
  const newPtrs = new Array<number>(oldPtrs.length);
  newPtrs[0] = newPtr0;
  for (let i = 0; i < oldPtrs.length - 1; i++) {
    const rep = replacements.get(i);
    const secLen = rep ? rep.length : oldPtrs[i + 1] - oldPtrs[i];
    newPtrs[i + 1] = newPtrs[i] + secLen;
  }

  const newSectionHeaderBytes = serializeSectionHeaderBytes(
    effectiveVersion,
    targetEdition,
    worldData.fileType,
    worldData.revision,
    worldData.rawFlags,
    worldData.isFavorite,
    newPtrs,
    newTfiBytes
  );

  const safeWorldName = nextProps.worldName ?? "";
  const safeWorldId = toInt(nextProps.worldId);
  const newFooterBytes = serializeFooterBytes(safeWorldName, safeWorldId);

  // 目标版本导出前回读校验
  try {
    if (newSectionHeaderBytes.length !== newPtrs[0]) {
      throw new Error("SectionHeader 长度与 sectionPointers[0] 不一致");
    }
    const verifiedProps = parseHeaderFlagsSection(newHeaderBytes, effectiveVersion);
    if (verifiedProps.worldName !== safeWorldName || verifiedProps.worldId !== safeWorldId) {
      throw new Error("HeaderFlags 回读名称或世界 ID 不一致");
    }
    if (newChestsBytes) parseChestsSection(newChestsBytes, effectiveVersion);
    if (newSignsBytes) parseSignsSection(newSignsBytes);
    if (newNpcsBytes) parseNpcsSection(newNpcsBytes, effectiveVersion);
    if (newTileEntitiesBytes) verifyTileEntitiesSection(newTileEntitiesBytes, effectiveVersion);
    if (newBestiaryBytes) parseBestiarySection(newBestiaryBytes);
    if (newCpBytes) {
      const verifiedCp = parseCreativePowersSection(newCpBytes);
      if (!verifiedCp.ok) {
        throw new Error("CreativePowers 回读校验失败");
      }
    }
    const fr = new BinaryReader(newFooterBytes);
    if (!fr.readBoolean() || fr.readString() !== safeWorldName || fr.readInt32() !== safeWorldId) {
      throw new Error("Footer 回读校验失败");
    }
  } catch (err) {
    throw new AppError("EXPORT_VERIFY", "跨版本导出前地图一致性校验未通过", {
      suggestion: "为防止生成损坏的地图存档，本次导出已拦截。",
      context: {
        fileName: worldData.fileName,
        sourceVersion: worldData.version,
        targetVersion: effectiveVersion,
        targetEdition,
      },
      cause: err,
    });
  }

  const parts: BlobPart[] = [
    newSectionHeaderBytes as BlobPart,
    newHeaderBytes as BlobPart,
  ];

  // 从 Section 1 起按原偏移或替换切片顺序组装 [ptr1..footerStart)
  let cursor = oldPtrs[1];
  const sortedSecs = [...replacements.keys()]
    .filter((idx) => idx >= 1)
    .sort((a, b) => a - b);
  for (const secIdx of sortedSecs) {
    const secStart = oldPtrs[secIdx];
    const secEnd = oldPtrs[secIdx + 1];
    if (secStart > cursor) {
      parts.push(file.slice(cursor, secStart));
    }
    parts.push(replacements.get(secIdx)! as BlobPart);
    cursor = secEnd;
  }
  if (cursor < worldData.footerStart) {
    parts.push(file.slice(cursor, worldData.footerStart));
  }

  parts.push(newFooterBytes as BlobPart);
  if (worldData.footerEnd < worldData.fileSize) {
    parts.push(file.slice(worldData.footerEnd));
  }

  return {
    blob: new Blob(parts, { type: "application/octet-stream" }),
    report: {
      sourceVersion: worldData.version,
      targetVersion: effectiveVersion,
      tilesCleared,
      frameTilesCleared,
      wallsCleared,
      chestItemsCleared,
      chestPrefixesReset,
      orphanChestsRemoved,
      npcsRemoved,
      mobsRemoved,
      tileEntitiesRemoved,
      tileEntityItemsCleared,
      townRoomsRemoved,
    },
  };
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
