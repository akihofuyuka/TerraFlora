import { AppError } from "./errors";
import {
  getMaxBuffIdForVersion,
  getMaxHairCountForVersion,
  getMaxItemIdForVersion,
  packHiddenAccessories,
  remapLegacyItemId,
  unpackHiddenAccessories,
  type ColorData,
  type CreativePowerData,
  type EditionType,
  type ItemData,
  type PlayerData,
  type SpawnPoint,
} from "./plr";

export type PartialMergeMode = "overwrite" | "merge-keep" | "merge-prefer";

export type PartialModuleGroupId =
  | "base"
  | "equipment"
  | "storage"
  | "buffJourney"
  | "misc";

export type PartialModuleId =
  | "appearance"
  | "vitals"
  | "permanent"
  | "loadout1Gear"
  | "loadout1Vanity"
  | "loadout2Gear"
  | "loadout2Vanity"
  | "loadout3Gear"
  | "loadout3Vanity"
  | "miscEquips"
  | "inventory"
  | "bank"
  | "bank2"
  | "bank3"
  | "bank4"
  | "buffs"
  | "research"
  | "creativePowers"
  | "preferences"
  | "spawns"
  | "stats";

export const PARTIAL_PRESET_FORMAT = "terraflora-player-partial" as const;
export const PARTIAL_PRESET_SCHEMA_VERSION = 1 as const;

export interface PartialModuleDef {
  id: PartialModuleId;
  group: PartialModuleGroupId;
  itemId: number;
  modes: readonly PartialMergeMode[];
}

export const PARTIAL_MODULE_GROUPS: readonly PartialModuleGroupId[] = [
  "base",
  "equipment",
  "storage",
  "buffJourney",
  "misc",
];

const ALL_MODES: readonly PartialMergeMode[] = ["overwrite", "merge-keep", "merge-prefer"];
const OVERWRITE_ONLY: readonly PartialMergeMode[] = ["overwrite"];
const UNLOCK_MODES: readonly PartialMergeMode[] = ["overwrite", "merge-keep"];

export const PARTIAL_MODULE_DEFS: readonly PartialModuleDef[] = [
  // 基础与属性
  { id: "appearance", group: "base", itemId: 239, modes: OVERWRITE_ONLY },
  { id: "vitals", group: "base", itemId: 29, modes: OVERWRITE_ONLY },
  { id: "permanent", group: "base", itemId: 3335, modes: UNLOCK_MODES },

  // 装备与配装
  { id: "loadout1Gear", group: "equipment", itemId: 2764, modes: ALL_MODES },
  { id: "loadout1Vanity", group: "equipment", itemId: 559, modes: ALL_MODES },
  { id: "loadout2Gear", group: "equipment", itemId: 2758, modes: ALL_MODES },
  { id: "loadout2Vanity", group: "equipment", itemId: 1007, modes: ALL_MODES },
  { id: "loadout3Gear", group: "equipment", itemId: 2761, modes: ALL_MODES },
  { id: "loadout3Vanity", group: "equipment", itemId: 1013, modes: ALL_MODES },
  { id: "miscEquips", group: "equipment", itemId: 84, modes: ALL_MODES },

  // 背包与仓库
  { id: "inventory", group: "storage", itemId: 48, modes: ALL_MODES },
  { id: "bank", group: "storage", itemId: 87, modes: ALL_MODES },
  { id: "bank2", group: "storage", itemId: 346, modes: ALL_MODES },
  { id: "bank3", group: "storage", itemId: 3813, modes: ALL_MODES },
  { id: "bank4", group: "storage", itemId: 4076, modes: ALL_MODES },

  // Buff 与旅途
  { id: "buffs", group: "buffJourney", itemId: 292, modes: ALL_MODES },
  { id: "research", group: "buffJourney", itemId: 149, modes: ALL_MODES },
  { id: "creativePowers", group: "buffJourney", itemId: 4994, modes: OVERWRITE_ONLY },

  // 偏好与档案
  { id: "preferences", group: "misc", itemId: 3123, modes: OVERWRITE_ONLY },
  { id: "spawns", group: "misc", itemId: 224, modes: ALL_MODES },
  { id: "stats", group: "misc", itemId: 3036, modes: OVERWRITE_ONLY },
];

export const PARTIAL_MODULE_MAP: Record<PartialModuleId, PartialModuleDef> =
  Object.fromEntries(PARTIAL_MODULE_DEFS.map((d) => [d.id, d])) as Record<
    PartialModuleId,
    PartialModuleDef
  >;

export const PARTIAL_QUICK_PRESETS = {
  outfit: ["appearance", "loadout1Vanity", "loadout2Vanity", "loadout3Vanity"] as const,
  gearAndStorage: [
    "loadout1Gear",
    "loadout1Vanity",
    "loadout2Gear",
    "loadout2Vanity",
    "loadout3Gear",
    "loadout3Vanity",
    "miscEquips",
    "inventory",
    "bank",
    "bank2",
    "bank3",
    "bank4",
  ] as const,
  journey: ["research", "creativePowers"] as const,
};

export interface AppearancePayload {
  hair: number;
  hairDye?: number;
  skinVariant: number;
  hairColor: ColorData;
  skinColor: ColorData;
  eyeColor: ColorData;
  shirtColor: ColorData;
  underShirtColor: ColorData;
  pantsColor: ColorData;
  shoeColor: ColorData;
  voiceVariant?: number;
  voicePitch?: number;
}

export interface VitalsPayload {
  statLife: number;
  statLifeMax: number;
  statMana: number;
  statManaMax: number;
}

export interface PermanentPayload {
  extraAccessory?: boolean;
  unlockedBiomeTorches?: boolean;
  ateArtisanBread?: boolean;
  v324Flag?: boolean;
  aegisCrystal?: boolean;
  aegisFruit?: boolean;
  arcaneCrystal?: boolean;
  galaxyPearl?: boolean;
  gummyWorm?: boolean;
  ambrosia?: boolean;
  finishedDD2?: boolean;
  superCartUnlocked?: boolean;
}

export interface LoadoutGearPayload {
  armor: ItemData[]; // 10
}

export interface LoadoutVanityPayload {
  vanity: ItemData[]; // 10
  dye: ItemData[];    // 10
  hide: boolean[];    // 10
}

export interface MiscEquipsPayload {
  miscEquips: ItemData[]; // 5
  miscDyes: ItemData[];   // 5
  hideMisc: number;
}

export interface ItemListPayload {
  items: ItemData[];
}

export interface BuffsPayload {
  buffs: { type: number; time: number }[];
}

export interface ResearchPayload {
  crFlag?: boolean;
  unlocks: { k: string; v: number }[];
}

export interface CreativePowersPayload {
  crFlag?: boolean;
  powers: CreativePowerData[];
}

export interface PreferencesPayload {
  hideInfo?: boolean[];
  builderAcc?: number[];
  usingBiomeTorches?: boolean;
  hbLocked?: boolean;
  dpad?: number[];
  voidVaultByte?: number;
  superCartEnabled?: boolean;
}

export interface SpawnsPayload {
  spawns: SpawnPoint[];
}

export interface StatsPayload {
  playTime?: bigint;
  anglerQuestsFinished?: number;
  taxMoney?: number;
  golferScore?: number;
  bartender?: number;
  pveDeaths?: number;
  pvpDeaths?: number;
  dead?: boolean;
  respawnTimer?: number;
}

export interface StatsJsonPayload extends Omit<StatsPayload, "playTime"> {
  playTime?: string;
}

export interface PartialModulePayloads {
  appearance: AppearancePayload;
  vitals: VitalsPayload;
  permanent: PermanentPayload;
  loadout1Gear: LoadoutGearPayload;
  loadout1Vanity: LoadoutVanityPayload;
  loadout2Gear: LoadoutGearPayload;
  loadout2Vanity: LoadoutVanityPayload;
  loadout3Gear: LoadoutGearPayload;
  loadout3Vanity: LoadoutVanityPayload;
  miscEquips: MiscEquipsPayload;
  inventory: ItemListPayload;
  bank: ItemListPayload;
  bank2: ItemListPayload;
  bank3: ItemListPayload;
  bank4: ItemListPayload;
  buffs: BuffsPayload;
  research: ResearchPayload;
  creativePowers: CreativePowersPayload;
  preferences: PreferencesPayload;
  spawns: SpawnsPayload;
  stats: StatsPayload;
}

export interface PlayerPartialPresetV1 {
  format: typeof PARTIAL_PRESET_FORMAT;
  schemaVersion: typeof PARTIAL_PRESET_SCHEMA_VERSION;
  exportedAt: string;
  source: {
    name: string;
    version: number;
    edition: EditionType;
  };
  modules: Partial<Omit<PartialModulePayloads, "stats"> & { stats: StatsJsonPayload }>;
}

export interface ParsedPartialSource {
  kind: "plr" | "preset";
  sourceName: string;
  sourceVersion: number;
  sourceEdition: EditionType;
  availableModules: PartialModuleId[];
  payloads: Partial<PartialModulePayloads>;
}

export type PartialImportSelection = Partial<Record<PartialModuleId, PartialMergeMode>>;

export interface PartialImportSummary {
  appliedModules: number;
  overwriteModules: number;
  itemsInserted: number;
  itemsOverwritten: number;
  itemsSkippedOverflow: number;
  researchAdded: number;
  researchUpdated: number;
  buffsAdded: number;
  buffsUpdated: number;
  buffsSkippedOverflow: number;
  spawnsAdded: number;
  spawnsUpdated: number;
  incompatibleCleaned: number;
}

const PERMANENT_BOOL_KEYS = [
  "extraAccessory",
  "unlockedBiomeTorches",
  "ateArtisanBread",
  "v324Flag",
  "aegisCrystal",
  "aegisFruit",
  "arcaneCrystal",
  "galaxyPearl",
  "gummyWorm",
  "ambrosia",
  "finishedDD2",
] as const;

const VISIBLE_PERMANENT_BOOL_KEYS = [
  "extraAccessory",
  "unlockedBiomeTorches",
  "ateArtisanBread",
  "aegisCrystal",
  "aegisFruit",
  "arcaneCrystal",
  "galaxyPearl",
  "gummyWorm",
  "ambrosia",
  "finishedDD2",
] as const;

const MAX_SPAWN_POINTS = 200;
const MAX_RESEARCH_UNLOCKS = 20_000;
const MAX_INT32 = 2_147_483_647;
const MIN_INT32 = -2_147_483_648;
const MAX_INT64 = (1n << 63n) - 1n;

const MODULE_MIN_VERSION: Partial<Record<PartialModuleId, number>> = {
  stats: 98,
  preferences: 115,
  permanent: 125,
  miscEquips: 136,
  bank3: 182,
  bank4: 198,
  research: 218,
  creativePowers: 220,
  loadout2Gear: 262,
  loadout2Vanity: 262,
  loadout3Gear: 262,
  loadout3Vanity: 262,
};

export function isModuleSupportedInVersion(id: PartialModuleId, version: number): boolean {
  const minVer = MODULE_MIN_VERSION[id];
  return minVer === undefined || version >= minVer;
}

const emptyItem = (): ItemData => ({ id: 0, stack: 0, prefix: 0 });

const isNonEmptyItem = (it: ItemData | undefined | null): it is ItemData =>
  Boolean(it && Number.isFinite(it.id) && it.id !== 0 && it.stack > 0);

const clampByte = (v: unknown, fallback = 0): number => {
  const n = typeof v === "number" && Number.isFinite(v) ? Math.round(v) : fallback;
  return Math.max(0, Math.min(255, n));
};

const clampInt = (v: unknown, min: number, max: number, fallback = 0): number => {
  const n = typeof v === "number" && Number.isFinite(v) ? Math.round(v) : fallback;
  return Math.max(min, Math.min(max, n));
};

const cloneColor = (c?: ColorData): ColorData => ({
  r: clampByte(c?.r),
  g: clampByte(c?.g),
  b: clampByte(c?.b),
});

const cloneItem = (it?: ItemData): ItemData => {
  if (!it || !Number.isFinite(it.id) || it.id === 0) return emptyItem();
  const out: ItemData = {
    id: clampInt(it.id, MIN_INT32, MAX_INT32, 0),
    stack: clampInt(it.stack, 0, MAX_INT32, 0),
    prefix: clampByte(it.prefix),
  };
  if (it.favorited) out.favorited = true;
  if (out.id === 0 || out.stack <= 0) return emptyItem();
  return out;
};

const padItemList = (list: ItemData[] | undefined, length: number): ItemData[] =>
  Array.from({ length }, (_, i) => cloneItem(list?.[i]));

const cloneSpawn = (s: SpawnPoint): SpawnPoint => ({
  sx: clampInt(s.sx, -2147483648, 2147483647, 0),
  sy: clampInt(s.sy, -2147483648, 2147483647, 0),
  wid: clampInt(s.wid, -2147483648, 2147483647, 0),
  sname: typeof s.sname === "string" ? s.sname : "",
});

const clampInt64NonNeg = (n: bigint): bigint => {
  if (n < 0n) return 0n;
  return n > MAX_INT64 ? MAX_INT64 : n;
};

const parseBigIntSafe = (raw: unknown): bigint => {
  if (typeof raw === "bigint") return clampInt64NonNeg(raw);
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return clampInt64NonNeg(BigInt(Math.trunc(raw)));
  }
  if (typeof raw === "string" && /^-?\d+$/.test(raw.trim())) {
    return clampInt64NonNeg(BigInt(raw.trim()));
  }
  return 0n;
};

export function detectPlayerEdition(player: PlayerData): EditionType {
  try {
    const magic = new TextDecoder().decode(player.magic);
    return magic === "xindong" ? "xindong" : "relogic";
  } catch {
    return "relogic";
  }
}

export function clonePlayerData(p: PlayerData): PlayerData {
  return {
    ...p,
    magic: new Uint8Array(p.magic),
    hairColor: cloneColor(p.hairColor),
    skinColor: cloneColor(p.skinColor),
    eyeColor: cloneColor(p.eyeColor),
    shirtColor: cloneColor(p.shirtColor),
    underShirtColor: cloneColor(p.underShirtColor),
    pantsColor: cloneColor(p.pantsColor),
    shoeColor: cloneColor(p.shoeColor),
    armor: padItemList(p.armor, 20),
    dye: padItemList(p.dye, 10),
    inventory: padItemList(p.inventory, 58),
    miscEquips: padItemList(p.miscEquips, 5),
    miscDyes: padItemList(p.miscDyes, 5),
    bank: padItemList(p.bank, 40),
    bank2: padItemList(p.bank2, 40),
    bank3: padItemList(p.bank3, 40),
    bank4: padItemList(p.bank4, 40),
    buffs: Array.from({ length: 44 }, (_, i) => ({
      type: p.buffs[i]?.type ?? 0,
      time: p.buffs[i]?.time ?? 0,
    })),
    spawns: p.spawns.map((s) => ({ ...s })),
    hideInfo: Array.from({ length: 13 }, (_, i) => Boolean(p.hideInfo[i])),
    dpad: Array.from({ length: 4 }, (_, i) => p.dpad[i] ?? -1),
    builderAcc: Array.from({ length: 12 }, (_, i) => p.builderAcc[i] ?? (i === 0 ? 1 : 0)),
    creativeUnlocks: p.creativeUnlocks.map((u) => ({ k: u.k, v: u.v })),
    tempItems: p.tempItems.map((it) => cloneItem(it)),
    creativePowers: p.creativePowers.map((cp) => ({ ...cp })),
    loadouts: Array.from({ length: 3 }, (_, i) => {
      const ld = p.loadouts?.[i];
      return {
        armor: padItemList(ld?.armor, 20),
        dye: padItemList(ld?.dye, 10),
        hide: Array.from({ length: 10 }, (_, j) => Boolean(ld?.hide?.[j])),
      };
    }),
    refunds: p.refunds.map((it) => cloneItem(it)),
    dialogues: [...p.dialogues],
  };
}

/**
 * 按逻辑配装编号 (0/1/2) 读取装备/时装/染料/可见性，
 * 屏蔽当前生效配装位于顶层 armor/dye/hideVisual1&2 的存储差异。
 */
export function readLogicalLoadout(
  player: PlayerData,
  idx: 0 | 1 | 2
): { armor: ItemData[]; dye: ItemData[]; hide: boolean[] } {
  const activeIdx = player.currentLoadoutIndex ?? 0;
  if (idx === activeIdx) {
    return {
      armor: padItemList(player.armor, 20),
      dye: padItemList(player.dye, 10),
      hide: unpackHiddenAccessories(player.hideVisual1 ?? 0, player.hideVisual2 ?? 0),
    };
  }
  const ld = player.loadouts?.[idx];
  return {
    armor: padItemList(ld?.armor, 20),
    dye: padItemList(ld?.dye, 10),
    hide: Array.from({ length: 10 }, (_, i) => Boolean(ld?.hide?.[i])),
  };
}

/**
 * 按逻辑配装编号 (0/1/2) 写回装备/时装/染料/可见性，不改动目标的 currentLoadoutIndex。
 */
export function writeLogicalLoadout(
  player: PlayerData,
  idx: 0 | 1 | 2,
  next: { armor: ItemData[]; dye: ItemData[]; hide: boolean[] }
): void {
  const activeIdx = player.currentLoadoutIndex ?? 0;
  if (idx === activeIdx) {
    player.armor = padItemList(next.armor, 20);
    player.dye = padItemList(next.dye, 10);
    const packed = packHiddenAccessories(next.hide);
    player.hideVisual1 = packed.hideVisual1;
    player.hideVisual2 = packed.hideVisual2;
    return;
  }
  if (!player.loadouts) player.loadouts = [];
  while (player.loadouts.length < 3) {
    player.loadouts.push({
      armor: padItemList(undefined, 20),
      dye: padItemList(undefined, 10),
      hide: Array(10).fill(false),
    });
  }
  player.loadouts[idx] = {
    armor: padItemList(next.armor, 20),
    dye: padItemList(next.dye, 10),
    hide: Array.from({ length: 10 }, (_, i) => Boolean(next.hide[i])),
  };
}

const LOADOUT_GEAR_INDEX = {
  loadout1Gear: 0,
  loadout2Gear: 1,
  loadout3Gear: 2,
} as const satisfies Partial<Record<PartialModuleId, 0 | 1 | 2>>;

const LOADOUT_VANITY_INDEX = {
  loadout1Vanity: 0,
  loadout2Vanity: 1,
  loadout3Vanity: 2,
} as const satisfies Partial<Record<PartialModuleId, 0 | 1 | 2>>;

const BANK_MODULE_IDS = new Set<PartialModuleId>(["bank", "bank2", "bank3", "bank4"]);

export function formatPlayTimeCompact(ticks: bigint | undefined): string {
  const secs = Number((ticks ?? 0n) / 10_000_000n);
  const clamped = Math.max(0, Math.floor(secs));
  const hours = Math.floor(clamped / 3600);
  const minutes = Math.floor((clamped % 3600) / 60);
  return hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
}

export function extractModulePayload<K extends PartialModuleId>(
  player: PlayerData,
  moduleId: K
): PartialModulePayloads[K] {
  if (moduleId in LOADOUT_GEAR_INDEX) {
    const idx = LOADOUT_GEAR_INDEX[moduleId as keyof typeof LOADOUT_GEAR_INDEX];
    return { armor: readLogicalLoadout(player, idx).armor.slice(0, 10) } as PartialModulePayloads[K];
  }
  if (moduleId in LOADOUT_VANITY_INDEX) {
    const idx = LOADOUT_VANITY_INDEX[moduleId as keyof typeof LOADOUT_VANITY_INDEX];
    const ld = readLogicalLoadout(player, idx);
    return { vanity: ld.armor.slice(10, 20), dye: ld.dye, hide: ld.hide } as PartialModulePayloads[K];
  }
  if (BANK_MODULE_IDS.has(moduleId)) {
    const bankKey = moduleId as "bank" | "bank2" | "bank3" | "bank4";
    return { items: padItemList(player[bankKey], 40) } as PartialModulePayloads[K];
  }

  switch (moduleId) {
    case "appearance": {
      const v = player.version;
      const out: AppearancePayload = {
        hair: player.hair,
        skinVariant: player.skinVariant,
        hairColor: cloneColor(player.hairColor),
        skinColor: cloneColor(player.skinColor),
        eyeColor: cloneColor(player.eyeColor),
        shirtColor: cloneColor(player.shirtColor),
        underShirtColor: cloneColor(player.underShirtColor),
        pantsColor: cloneColor(player.pantsColor),
        shoeColor: cloneColor(player.shoeColor),
      };
      if (v >= 82) out.hairDye = player.hairDye;
      if (v >= 280) out.voiceVariant = player.voiceVariant ?? 0;
      if (v >= 281) out.voicePitch = player.voicePitch ?? 0;
      return out as PartialModulePayloads[K];
    }
    case "vitals":
      return {
        statLife: player.statLife,
        statLifeMax: player.statLifeMax,
        statMana: player.statMana,
        statManaMax: player.statManaMax,
      } as PartialModulePayloads[K];
    case "permanent": {
      const v = player.version;
      const out: PermanentPayload = {};
      if (v >= 125) out.extraAccessory = Boolean(player.extraAccessory);
      if (v >= 182) out.finishedDD2 = Boolean(player.finishedDD2);
      if (v >= 229) out.unlockedBiomeTorches = Boolean(player.unlockedBiomeTorches);
      if (v >= 253) out.superCartUnlocked = ((player.superCart ?? 0) & 1) !== 0;
      if (v >= 256) out.ateArtisanBread = Boolean(player.ateArtisanBread);
      if (v >= 260) {
        out.aegisCrystal = Boolean(player.aegisCrystal);
        out.aegisFruit = Boolean(player.aegisFruit);
        out.arcaneCrystal = Boolean(player.arcaneCrystal);
        out.galaxyPearl = Boolean(player.galaxyPearl);
        out.gummyWorm = Boolean(player.gummyWorm);
        out.ambrosia = Boolean(player.ambrosia);
      }
      if (v >= 324) out.v324Flag = Boolean(player.v324Flag);
      return out as PartialModulePayloads[K];
    }
    case "miscEquips":
      return {
        miscEquips: padItemList(player.miscEquips, 5),
        miscDyes: padItemList(player.miscDyes, 5),
        hideMisc: player.hideMisc ?? 0,
      } as PartialModulePayloads[K];
    case "inventory":
      return { items: padItemList(player.inventory, 58) } as PartialModulePayloads[K];
    case "buffs":
      return {
        buffs: player.buffs
          .filter((b) => b && b.type > 0 && b.time > 0)
          .map((b) => ({ type: Math.round(b.type), time: Math.round(b.time) })),
      } as PartialModulePayloads[K];
    case "research": {
      const out: ResearchPayload = {
        unlocks: player.creativeUnlocks.map((u) => ({ k: u.k, v: u.v })),
      };
      if (player.version >= 282) out.crFlag = Boolean(player.crFlag);
      return out as PartialModulePayloads[K];
    }
    case "creativePowers":
      return {
        powers: player.creativePowers.map((cp) => ({ ...cp })),
      } as PartialModulePayloads[K];
    case "preferences": {
      const v = player.version;
      const out: PreferencesPayload = {};
      if (v >= 115) {
        out.hideInfo = Array.from({ length: 13 }, (_, i) => Boolean(player.hideInfo[i]));
      }
      if (v >= 162) {
        out.dpad = Array.from({ length: 4 }, (_, i) => player.dpad[i] ?? -1);
      }
      const builderCount =
        v >= 230 ? 12 : v >= 197 ? 11 : v >= 167 ? 10 : v >= 164 ? 8 : 0;
      if (builderCount > 0) {
        out.builderAcc = Array.from(
          { length: builderCount },
          (_, i) => player.builderAcc[i] ?? (i === 0 ? 1 : 0)
        );
      }
      if (v >= 199) out.voidVaultByte = player.voidVaultByte ?? 0;
      if (v >= 200) out.hbLocked = Boolean(player.hbLocked);
      if (v >= 229) out.usingBiomeTorches = Boolean(player.usingBiomeTorches);
      if (v >= 253) out.superCartEnabled = ((player.superCart ?? 0) & 2) !== 0;
      return out as PartialModulePayloads[K];
    }
    case "spawns":
      return {
        spawns: player.spawns.map((s) => cloneSpawn(s)),
      } as PartialModulePayloads[K];
    case "stats": {
      const v = player.version;
      const out: StatsPayload = {};
      if (v >= 98) {
        out.anglerQuestsFinished = Math.max(0, Math.round(player.anglerQuestsFinished || 0));
      }
      if (v >= 128) out.taxMoney = Math.max(0, Math.round(player.taxMoney || 0));
      if (v >= 138) out.playTime = player.playTime ?? 0n;
      if (v >= 181) out.bartender = clampByte(player.bartender);
      if (v >= 200) {
        out.dead = Boolean(player.dead);
        out.respawnTimer = Math.max(0, Math.round(player.respawnTimer || 0));
      }
      if (v >= 206) out.golferScore = Math.max(0, Math.round(player.golferScore || 0));
      if (v >= 254) {
        out.pveDeaths = Math.max(0, Math.round(player.pveDeaths || 0));
        out.pvpDeaths = Math.max(0, Math.round(player.pvpDeaths || 0));
      }
      return out as PartialModulePayloads[K];
    }
    default:
      throw new Error(`Unhandled partial module: ${moduleId}`);
  }
}

export function extractPartialSourceFromPlayer(
  player: PlayerData,
  edition?: EditionType
): ParsedPartialSource {
  const effectiveEdition = edition ?? detectPlayerEdition(player);
  const availableModules = PARTIAL_MODULE_DEFS.map((d) => d.id).filter((id) =>
    isModuleSupportedInVersion(id, player.version)
  );
  const payloads: Partial<PartialModulePayloads> = {};
  for (const id of availableModules) {
    (payloads as Record<PartialModuleId, unknown>)[id] = extractModulePayload(player, id);
  }
  return {
    kind: "plr",
    sourceName: player.name || "Player",
    sourceVersion: player.version,
    sourceEdition: effectiveEdition,
    availableModules,
    payloads,
  };
}

export function buildPartialPresetJson(
  player: PlayerData,
  selectedModules: PartialModuleId[],
  edition: EditionType,
  version: number
): string {
  const modules: PlayerPartialPresetV1["modules"] = {};
  const unique = new Set(selectedModules);
  for (const def of PARTIAL_MODULE_DEFS) {
    if (!unique.has(def.id)) continue;
    const payload = extractModulePayload(player, def.id);
    if (def.id === "stats") {
      const s = payload as StatsPayload;
      const statsJson: StatsJsonPayload = { ...s, playTime: undefined };
      if (s.playTime !== undefined) statsJson.playTime = s.playTime.toString();
      else delete statsJson.playTime;
      modules.stats = statsJson;
    } else {
      (modules as Record<string, unknown>)[def.id] = payload;
    }
  }
  const preset: PlayerPartialPresetV1 = {
    format: PARTIAL_PRESET_FORMAT,
    schemaVersion: PARTIAL_PRESET_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    source: {
      name: player.name || "Player",
      version,
      edition,
    },
    modules,
  };
  return JSON.stringify(preset, null, 2);
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return Boolean(v && typeof v === "object" && !Array.isArray(v));
}

function normalizeItemList(raw: unknown, length: number): ItemData[] {
  const arr = Array.isArray(raw) ? raw : [];
  return Array.from({ length }, (_, i) => {
    const entry = arr[i];
    if (!isPlainObject(entry)) return emptyItem();
    const id = typeof entry.id === "number" && Number.isFinite(entry.id) ? clampInt(entry.id, MIN_INT32, MAX_INT32, 0) : 0;
    const stack =
      typeof entry.stack === "number" && Number.isFinite(entry.stack)
        ? clampInt(entry.stack, 0, MAX_INT32, 0)
        : 0;
    if (id === 0 || stack <= 0) return emptyItem();
    const item: ItemData = {
      id,
      stack,
      prefix: clampByte(entry.prefix),
    };
    if (entry.favorited === true) item.favorited = true;
    return item;
  });
}

function normalizeColor(raw: unknown): ColorData {
  if (!isPlainObject(raw)) return { r: 0, g: 0, b: 0 };
  return { r: clampByte(raw.r), g: clampByte(raw.g), b: clampByte(raw.b) };
}

function normalizeBoolArray(raw: unknown, length: number): boolean[] {
  const arr = Array.isArray(raw) ? raw : [];
  return Array.from({ length }, (_, i) => Boolean(arr[i]));
}

export function parsePlayerPartialPreset(rawJson: string): ParsedPartialSource {
  let root: unknown;
  try {
    root = JSON.parse(rawJson);
  } catch (cause) {
    throw new AppError("FILE_FORMAT", "Invalid partial preset JSON", { cause });
  }
  if (!isPlainObject(root)) {
    throw new AppError("FILE_FORMAT", "Partial preset root must be an object");
  }
  if (root.format !== PARTIAL_PRESET_FORMAT) {
    throw new AppError("FILE_FORMAT", `Unsupported preset format: ${String(root.format ?? "")}`);
  }
  if (root.schemaVersion !== PARTIAL_PRESET_SCHEMA_VERSION) {
    throw new AppError(
      "FILE_FORMAT",
      `Unsupported preset schemaVersion: ${String(root.schemaVersion ?? "")}`
    );
  }
  if (!isPlainObject(root.modules)) {
    throw new AppError("FILE_FORMAT", "Partial preset missing modules object");
  }

  const rawSource = isPlainObject(root.source) ? root.source : {};
  const sourceName =
    typeof rawSource.name === "string" && rawSource.name.trim() ? rawSource.name.trim() : "Preset";
  const sourceVersion =
    typeof rawSource.version === "number" && Number.isFinite(rawSource.version) && rawSource.version > 0
      ? Math.round(rawSource.version)
      : 329;
  const sourceEdition: EditionType = rawSource.edition === "xindong" ? "xindong" : "relogic";

  const rawModules = root.modules;
  const payloads: Partial<PartialModulePayloads> = {};
  const availableModules: PartialModuleId[] = [];

  for (const def of PARTIAL_MODULE_DEFS) {
    const val = rawModules[def.id];
    if (!isPlainObject(val)) continue;
    switch (def.id) {
      case "appearance": {
        const appearance: AppearancePayload = {
          hair: Math.max(0, Math.round(Number(val.hair) || 0)),
          skinVariant: clampByte(val.skinVariant),
          hairColor: normalizeColor(val.hairColor),
          skinColor: normalizeColor(val.skinColor),
          eyeColor: normalizeColor(val.eyeColor),
          shirtColor: normalizeColor(val.shirtColor),
          underShirtColor: normalizeColor(val.underShirtColor),
          pantsColor: normalizeColor(val.pantsColor),
          shoeColor: normalizeColor(val.shoeColor),
        };
        if (val.hairDye !== undefined) appearance.hairDye = clampByte(val.hairDye);
        if (val.voiceVariant !== undefined) appearance.voiceVariant = clampByte(val.voiceVariant);
        if (val.voicePitch !== undefined) {
          appearance.voicePitch =
            typeof val.voicePitch === "number" && Number.isFinite(val.voicePitch)
              ? Math.max(-1, Math.min(1, val.voicePitch))
              : 0;
        }
        payloads.appearance = appearance;
        break;
      }
      case "vitals": {
        const statLifeMax = clampInt(val.statLifeMax, 1, 100000, 100);
        const statManaMax = clampInt(val.statManaMax, 0, 100000, 20);
        payloads.vitals = {
          statLife: clampInt(val.statLife, 1, statLifeMax, statLifeMax),
          statLifeMax,
          statMana: clampInt(val.statMana, 0, statManaMax, statManaMax),
          statManaMax,
        };
        break;
      }
      case "permanent": {
        const perm: PermanentPayload = {};
        for (const key of PERMANENT_BOOL_KEYS) {
          if (val[key] !== undefined) perm[key] = Boolean(val[key]);
        }
        if (val.superCartUnlocked !== undefined) {
          perm.superCartUnlocked = Boolean(val.superCartUnlocked);
        }
        payloads.permanent = perm;
        break;
      }
      case "loadout1Gear":
      case "loadout2Gear":
      case "loadout3Gear":
        payloads[def.id] = { armor: normalizeItemList(val.armor, 10) };
        break;
      case "loadout1Vanity":
      case "loadout2Vanity":
      case "loadout3Vanity":
        payloads[def.id] = {
          vanity: normalizeItemList(val.vanity, 10),
          dye: normalizeItemList(val.dye, 10),
          hide: normalizeBoolArray(val.hide, 10),
        };
        break;
      case "miscEquips":
        payloads.miscEquips = {
          miscEquips: normalizeItemList(val.miscEquips, 5),
          miscDyes: normalizeItemList(val.miscDyes, 5),
          hideMisc: clampByte(val.hideMisc),
        };
        break;
      case "inventory":
        payloads.inventory = { items: normalizeItemList(val.items, 58) };
        break;
      case "bank":
      case "bank2":
      case "bank3":
      case "bank4":
        payloads[def.id] = { items: normalizeItemList(val.items, 40) };
        break;
      case "buffs": {
        const rawBuffs = Array.isArray(val.buffs) ? val.buffs : [];
        payloads.buffs = {
          buffs: rawBuffs
            .filter(isPlainObject)
            .map((b) => ({
              type: clampInt(b.type, 0, MAX_INT32, 0),
              time: clampInt(b.time, 0, MAX_INT32, 0),
            }))
            .filter((b) => b.type > 0 && b.time > 0),
        };
        break;
      }
      case "research": {
        const rawUnlocks = Array.isArray(val.unlocks) ? val.unlocks : [];
        const deduped = new Map<string, number>();
        for (const u of rawUnlocks) {
          if (!isPlainObject(u) || typeof u.k !== "string" || u.k.length === 0) continue;
          if (!deduped.has(u.k) && deduped.size >= MAX_RESEARCH_UNLOCKS) continue;
          deduped.set(u.k, clampInt(u.v, 0, 99999, 0));
        }
        payloads.research = {
          ...(typeof val.crFlag === "boolean" ? { crFlag: val.crFlag } : {}),
          unlocks: Array.from(deduped, ([k, v]) => ({ k, v })),
        };
        break;
      }
      case "creativePowers": {
        const rawPowers = Array.isArray(val.powers) ? val.powers : [];
        const powers: CreativePowerData[] = [];
        for (const entry of rawPowers) {
          if (!isPlainObject(entry)) continue;
          if (typeof entry.id !== "number" || !Number.isFinite(entry.id)) continue;
          const id = Math.round(entry.id);
          if (id < 0 || id > 65535) continue;
          if (entry.type === "bool") {
            powers.push({ id, type: "bool", val: Boolean(entry.val) });
          } else if (entry.type === "float") {
            const num = typeof entry.val === "number" && Number.isFinite(entry.val) ? entry.val : 0;
            powers.push({ id, type: "float", val: num });
          }
        }
        payloads.creativePowers = {
          ...(typeof val.crFlag === "boolean" ? { crFlag: val.crFlag } : {}),
          powers,
        };
        break;
      }
      case "preferences": {
        const prefs: PreferencesPayload = {};
        if (Array.isArray(val.hideInfo)) {
          prefs.hideInfo = normalizeBoolArray(val.hideInfo, 13);
        }
        if (Array.isArray(val.builderAcc)) {
          const rawBuilder = val.builderAcc as unknown[];
          const len = Math.min(12, rawBuilder.length);
          prefs.builderAcc = Array.from({ length: len }, (_, i) =>
            clampInt(rawBuilder[i], 0, 255, i === 0 ? 1 : 0)
          );
        }
        if (val.usingBiomeTorches !== undefined) {
          prefs.usingBiomeTorches = Boolean(val.usingBiomeTorches);
        }
        if (val.hbLocked !== undefined) {
          prefs.hbLocked = Boolean(val.hbLocked);
        }
        if (Array.isArray(val.dpad)) {
          prefs.dpad = Array.from({ length: 4 }, (_, i) =>
            clampInt((val.dpad as unknown[])[i], -128, 127, -1)
          );
        }
        if (val.voidVaultByte !== undefined) {
          prefs.voidVaultByte = clampByte(val.voidVaultByte);
        }
        if (val.superCartEnabled !== undefined) {
          prefs.superCartEnabled = Boolean(val.superCartEnabled);
        }
        payloads.preferences = prefs;
        break;
      }
      case "spawns": {
        const rawSpawns = Array.isArray(val.spawns) ? val.spawns : [];
        payloads.spawns = {
          spawns: rawSpawns.filter(isPlainObject).map((s) =>
            cloneSpawn({
              sx: Number(s.sx) || 0,
              sy: Number(s.sy) || 0,
              wid: Number(s.wid) || 0,
              sname: typeof s.sname === "string" ? s.sname : "",
            })
          ),
        };
        break;
      }
      case "stats": {
        const stats: StatsPayload = {};
        if (val.playTime !== undefined) stats.playTime = parseBigIntSafe(val.playTime);
        if (val.anglerQuestsFinished !== undefined) {
          stats.anglerQuestsFinished = clampInt(val.anglerQuestsFinished, 0, 2147483647, 0);
        }
        if (val.taxMoney !== undefined) {
          stats.taxMoney = clampInt(val.taxMoney, 0, 2147483647, 0);
        }
        if (val.golferScore !== undefined) {
          stats.golferScore = clampInt(val.golferScore, 0, 2147483647, 0);
        }
        if (val.bartender !== undefined) stats.bartender = clampByte(val.bartender);
        if (val.pveDeaths !== undefined) {
          stats.pveDeaths = clampInt(val.pveDeaths, 0, 2147483647, 0);
        }
        if (val.pvpDeaths !== undefined) {
          stats.pvpDeaths = clampInt(val.pvpDeaths, 0, 2147483647, 0);
        }
        if (val.dead !== undefined) stats.dead = Boolean(val.dead);
        if (val.respawnTimer !== undefined) {
          stats.respawnTimer = clampInt(val.respawnTimer, 0, 2147483647, 0);
        }
        payloads.stats = stats;
        break;
      }
    }
    availableModules.push(def.id);
  }

  if (availableModules.length === 0) {
    throw new AppError("FILE_FORMAT", "Partial preset contains no valid modules");
  }

  return {
    kind: "preset",
    sourceName,
    sourceVersion,
    sourceEdition,
    availableModules,
    payloads,
  };
}

function sanitizeIncomingItem(
  it: ItemData | undefined,
  targetVersion: number,
  maxItemId: number,
  summary: PartialImportSummary
): ItemData {
  if (!isNonEmptyItem(it)) return emptyItem();
  if (it.id < 0) {
    return cloneItem(it);
  }
  const legacyId = remapLegacyItemId(it.id, targetVersion);
  if (legacyId !== null) {
    const out = cloneItem(it);
    out.id = legacyId;
    return out;
  }
  if (it.id > maxItemId) {
    summary.incompatibleCleaned++;
    return emptyItem();
  }
  return cloneItem(it);
}

function sanitizeIncomingItemList(
  list: ItemData[],
  length: number,
  targetVersion: number,
  maxItemId: number,
  summary: PartialImportSummary
): ItemData[] {
  return Array.from({ length }, (_, i) =>
    sanitizeIncomingItem(list[i], targetVersion, maxItemId, summary)
  );
}

function mergeSlotArrayByPosition(
  target: ItemData[],
  incoming: ItemData[],
  mode: PartialMergeMode,
  summary: PartialImportSummary
): ItemData[] {
  const len = target.length;
  if (mode === "overwrite") {
    return Array.from({ length: len }, (_, i) => {
      const src = incoming[i] ?? emptyItem();
      if (isNonEmptyItem(src)) {
        if (isNonEmptyItem(target[i])) summary.itemsOverwritten++;
        else summary.itemsInserted++;
      }
      return cloneItem(src);
    });
  }
  const out = target.map((it) => cloneItem(it));
  for (let i = 0; i < len; i++) {
    const src = incoming[i];
    if (!isNonEmptyItem(src)) continue;
    const dstEmpty = !isNonEmptyItem(out[i]);
    if (mode === "merge-keep") {
      if (dstEmpty) {
        out[i] = cloneItem(src);
        summary.itemsInserted++;
      }
    } else {
      // merge-prefer: overwrite slot whenever source is non-empty
      out[i] = cloneItem(src);
      if (dstEmpty) summary.itemsInserted++;
      else summary.itemsOverwritten++;
    }
  }
  return out;
}

function mergeContainerWithSegments(
  target: ItemData[],
  incoming: ItemData[],
  segments: readonly (readonly [number, number])[],
  mode: PartialMergeMode,
  summary: PartialImportSummary
): ItemData[] {
  if (mode !== "merge-keep") {
    return mergeSlotArrayByPosition(target, incoming, mode, summary);
  }
  const out = target.map((it) => cloneItem(it));
  for (const [start, end] of segments) {
    const srcItems: ItemData[] = [];
    for (let i = start; i < end; i++) {
      if (isNonEmptyItem(incoming[i])) {
        srcItems.push(cloneItem(incoming[i]));
      }
    }
    let cursor = start;
    for (const item of srcItems) {
      while (cursor < end && isNonEmptyItem(out[cursor])) {
        cursor++;
      }
      if (cursor >= end) {
        summary.itemsSkippedOverflow++;
      } else {
        out[cursor] = item;
        summary.itemsInserted++;
        cursor++;
      }
    }
  }
  return out;
}

function createEmptySummary(): PartialImportSummary {
  return {
    appliedModules: 0,
    overwriteModules: 0,
    itemsInserted: 0,
    itemsOverwritten: 0,
    itemsSkippedOverflow: 0,
    researchAdded: 0,
    researchUpdated: 0,
    buffsAdded: 0,
    buffsUpdated: 0,
    buffsSkippedOverflow: 0,
    spawnsAdded: 0,
    spawnsUpdated: 0,
    incompatibleCleaned: 0,
  };
}

function normalizeModeForModule(
  moduleId: PartialModuleId,
  requested: PartialMergeMode
): PartialMergeMode {
  const allowed = PARTIAL_MODULE_MAP[moduleId].modes;
  if (allowed.includes(requested)) return requested;
  if (requested === "merge-prefer" && allowed.includes("merge-keep")) {
    return "merge-keep";
  }
  return allowed[0];
}

export function applyPartialImport(
  target: PlayerData,
  source: ParsedPartialSource,
  selection: PartialImportSelection,
  targetVersion: number,
  targetEdition: EditionType
): { player: PlayerData; summary: PartialImportSummary } {
  const next = clonePlayerData(target);
  const summary = createEmptySummary();
  const maxItemId = getMaxItemIdForVersion(targetVersion, targetEdition);
  const maxBuffId = getMaxBuffIdForVersion(targetVersion);
  const maxHairCount = getMaxHairCountForVersion(targetVersion);
  const buffCap = targetVersion >= 252 ? 44 : targetVersion < 74 ? 10 : 22;

  for (const def of PARTIAL_MODULE_DEFS) {
    const requestedMode = selection[def.id];
    if (!requestedMode) continue;
    const payload = source.payloads[def.id];
    if (!payload) continue;

    const mode = normalizeModeForModule(def.id, requestedMode);
    summary.appliedModules++;
    if (mode === "overwrite") {
      summary.overwriteModules++;
    }

    switch (def.id) {
      case "appearance": {
        const p = payload as AppearancePayload;
        next.hair = p.hair >= maxHairCount || p.hair < 0 ? 0 : p.hair;
        if (p.hairDye !== undefined) {
          next.hairDye = targetVersion < 225 && p.hairDye > 11 ? 0 : p.hairDye;
        }
        next.skinVariant = targetVersion < 225 && p.skinVariant > 9 ? 0 : p.skinVariant;
        next.hairColor = cloneColor(p.hairColor);
        next.skinColor = cloneColor(p.skinColor);
        next.eyeColor = cloneColor(p.eyeColor);
        next.shirtColor = cloneColor(p.shirtColor);
        next.underShirtColor = cloneColor(p.underShirtColor);
        next.pantsColor = cloneColor(p.pantsColor);
        next.shoeColor = cloneColor(p.shoeColor);
        if (p.voiceVariant !== undefined) next.voiceVariant = p.voiceVariant;
        if (p.voicePitch !== undefined) next.voicePitch = p.voicePitch;
        break;
      }
      case "vitals": {
        const p = payload as VitalsPayload;
        next.statLife = p.statLife;
        next.statLifeMax = p.statLifeMax;
        next.statMana = p.statMana;
        next.statManaMax = p.statManaMax;
        break;
      }
      case "permanent": {
        const p = payload as PermanentPayload;
        if (mode === "overwrite") {
          for (const key of PERMANENT_BOOL_KEYS) {
            if (p[key] !== undefined) next[key] = Boolean(p[key]);
          }
          if (p.superCartUnlocked !== undefined) {
            next.superCart = (next.superCart & ~1) | (p.superCartUnlocked ? 1 : 0);
          }
        } else {
          for (const key of PERMANENT_BOOL_KEYS) {
            if (p[key] !== undefined) next[key] = Boolean(next[key] || p[key]);
          }
          if (p.superCartUnlocked) next.superCart = next.superCart | 1;
        }
        break;
      }
      case "loadout1Gear":
      case "loadout2Gear":
      case "loadout3Gear": {
        const ldIdx = LOADOUT_GEAR_INDEX[def.id];
        const p = payload as LoadoutGearPayload;
        const current = readLogicalLoadout(next, ldIdx);
        const sanitized = sanitizeIncomingItemList(
          p.armor,
          10,
          targetVersion,
          maxItemId,
          summary
        );
        const mergedGear = mergeSlotArrayByPosition(
          current.armor.slice(0, 10),
          sanitized,
          mode,
          summary
        );
        writeLogicalLoadout(next, ldIdx, {
          armor: [...mergedGear, ...current.armor.slice(10, 20)],
          dye: current.dye,
          hide: current.hide,
        });
        break;
      }
      case "loadout1Vanity":
      case "loadout2Vanity":
      case "loadout3Vanity": {
        const ldIdx = LOADOUT_VANITY_INDEX[def.id];
        const p = payload as LoadoutVanityPayload;
        const current = readLogicalLoadout(next, ldIdx);
        const sanitizedVanity = sanitizeIncomingItemList(
          p.vanity,
          10,
          targetVersion,
          maxItemId,
          summary
        );
        const sanitizedDye = sanitizeIncomingItemList(
          p.dye,
          10,
          targetVersion,
          maxItemId,
          summary
        );
        const mergedVanity = mergeSlotArrayByPosition(
          current.armor.slice(10, 20),
          sanitizedVanity,
          mode,
          summary
        );
        const mergedDye = mergeSlotArrayByPosition(
          current.dye.slice(0, 10),
          sanitizedDye,
          mode,
          summary
        );
        const nextHide =
          mode === "overwrite"
            ? Array.from({ length: 10 }, (_, i) => Boolean(p.hide[i]))
            : mode === "merge-keep"
              ? [...current.hide]
              : Array.from({ length: 10 }, (_, i) =>
                  isNonEmptyItem(sanitizedVanity[i]) || isNonEmptyItem(sanitizedDye[i])
                    ? Boolean(p.hide[i])
                    : Boolean(current.hide[i])
                );
        writeLogicalLoadout(next, ldIdx, {
          armor: [...current.armor.slice(0, 10), ...mergedVanity],
          dye: mergedDye,
          hide: nextHide,
        });
        break;
      }
      case "miscEquips": {
        const p = payload as MiscEquipsPayload;
        const sanitizedEquips = sanitizeIncomingItemList(
          p.miscEquips,
          5,
          targetVersion,
          maxItemId,
          summary
        );
        const sanitizedDyes = sanitizeIncomingItemList(
          p.miscDyes,
          5,
          targetVersion,
          maxItemId,
          summary
        );
        next.miscEquips = mergeSlotArrayByPosition(
          next.miscEquips,
          sanitizedEquips,
          mode,
          summary
        );
        next.miscDyes = mergeSlotArrayByPosition(
          next.miscDyes,
          sanitizedDyes,
          mode,
          summary
        );
        if (mode === "overwrite") {
          next.hideMisc = p.hideMisc;
        } else if (mode === "merge-prefer") {
          let hideMisc = next.hideMisc ?? 0;
          for (let i = 0; i < 5; i++) {
            if (isNonEmptyItem(sanitizedEquips[i]) || isNonEmptyItem(sanitizedDyes[i])) {
              const bit = 1 << i;
              if ((p.hideMisc & bit) !== 0) hideMisc |= bit;
              else hideMisc &= ~bit;
            }
          }
          next.hideMisc = hideMisc;
        }
        break;
      }
      case "inventory": {
        const p = payload as ItemListPayload;
        const sanitized = sanitizeIncomingItemList(
          p.items,
          58,
          targetVersion,
          maxItemId,
          summary
        );
        next.inventory = mergeContainerWithSegments(
          next.inventory,
          sanitized,
          [
            [0, 50],
            [50, 54],
            [54, 58],
          ],
          mode,
          summary
        );
        break;
      }
      case "bank":
      case "bank2":
      case "bank3":
      case "bank4": {
        const p = payload as ItemListPayload;
        const sanitized = sanitizeIncomingItemList(
          p.items,
          40,
          targetVersion,
          maxItemId,
          summary
        );
        next[def.id] = mergeContainerWithSegments(
          next[def.id],
          sanitized,
          [[0, 40]],
          mode,
          summary
        );
        break;
      }
      case "buffs": {
        const p = payload as BuffsPayload;
        const incomingValid: { type: number; time: number }[] = [];
        for (const b of p.buffs) {
          if (!b || b.type <= 0 || b.time <= 0) continue;
          if (b.type > maxBuffId) {
            summary.incompatibleCleaned++;
            continue;
          }
          incomingValid.push({ type: b.type, time: b.time });
        }

        const resultBuffs: { type: number; time: number }[] = [];
        if (mode === "overwrite") {
          for (const b of incomingValid) {
            if (resultBuffs.length >= buffCap) {
              summary.buffsSkippedOverflow++;
              continue;
            }
            resultBuffs.push({ ...b });
            summary.buffsAdded++;
          }
        } else {
          const existing = next.buffs
            .slice(0, buffCap)
            .filter((b) => b && b.type > 0 && b.time > 0)
            .map((b) => ({ type: b.type, time: b.time }));
          const idxByType = new Map<number, number>();
          existing.forEach((b, i) => {
            if (!idxByType.has(b.type)) idxByType.set(b.type, i);
          });
          resultBuffs.push(...existing);
          for (const b of incomingValid) {
            const hitIdx = idxByType.get(b.type);
            if (hitIdx !== undefined) {
              if (mode === "merge-prefer" && resultBuffs[hitIdx].time !== b.time) {
                resultBuffs[hitIdx].time = b.time;
                summary.buffsUpdated++;
              }
            } else if (resultBuffs.length >= buffCap) {
              summary.buffsSkippedOverflow++;
            } else {
              idxByType.set(b.type, resultBuffs.length);
              resultBuffs.push({ ...b });
              summary.buffsAdded++;
            }
          }
        }
        while (resultBuffs.length < 44) {
          resultBuffs.push({ type: 0, time: 0 });
        }
        next.buffs = resultBuffs;
        break;
      }
      case "research": {
        const p = payload as ResearchPayload;
        if (typeof p.crFlag === "boolean") {
          next.crFlag = p.crFlag;
        }
        if (mode === "overwrite") {
          next.creativeUnlocks = p.unlocks.map((u) => ({ k: u.k, v: u.v }));
          summary.researchAdded += next.creativeUnlocks.length;
        } else {
          const merged = next.creativeUnlocks.map((u) => ({ k: u.k, v: u.v }));
          const idxByKey = new Map<string, number>();
          merged.forEach((u, i) => {
            if (!idxByKey.has(u.k)) idxByKey.set(u.k, i);
          });
          for (const u of p.unlocks) {
            const hitIdx = idxByKey.get(u.k);
            if (hitIdx !== undefined) {
              if (mode === "merge-prefer" && merged[hitIdx].v !== u.v) {
                merged[hitIdx].v = u.v;
                summary.researchUpdated++;
              }
            } else {
              idxByKey.set(u.k, merged.length);
              merged.push({ k: u.k, v: u.v });
              summary.researchAdded++;
            }
          }
          next.creativeUnlocks = merged;
        }
        break;
      }
      case "creativePowers": {
        const p = payload as CreativePowersPayload;
        if (typeof p.crFlag === "boolean" && !selection.research) {
          next.crFlag = p.crFlag;
        }
        next.creativePowers = p.powers.map((cp) => ({ ...cp }));
        break;
      }
      case "preferences": {
        const p = payload as PreferencesPayload;
        if (p.hideInfo !== undefined) {
          next.hideInfo = Array.from({ length: 13 }, (_, i) => Boolean(p.hideInfo![i]));
        }
        if (p.builderAcc !== undefined) {
          const count = Math.min(12, p.builderAcc.length);
          for (let i = 0; i < count; i++) {
            next.builderAcc[i] = p.builderAcc[i];
          }
        }
        if (p.usingBiomeTorches !== undefined) next.usingBiomeTorches = p.usingBiomeTorches;
        if (p.hbLocked !== undefined) next.hbLocked = p.hbLocked;
        if (p.dpad !== undefined) {
          next.dpad = Array.from({ length: 4 }, (_, i) => p.dpad![i] ?? -1);
        }
        if (p.voidVaultByte !== undefined) next.voidVaultByte = p.voidVaultByte;
        // 只改 bit 1 (启用状态)，保留 bit 0 (解锁状态)
        if (p.superCartEnabled !== undefined) {
          next.superCart = (next.superCart & ~2) | (p.superCartEnabled ? 2 : 0);
        }
        break;
      }
      case "spawns": {
        const p = payload as SpawnsPayload;
        const validSpawns = p.spawns.filter((s) => s && s.sx !== -1);
        if (mode === "overwrite") {
          next.spawns = validSpawns.slice(0, MAX_SPAWN_POINTS).map((s) => cloneSpawn(s));
          summary.spawnsAdded += next.spawns.length;
        } else {
          const merged = next.spawns
            .filter((s) => s && s.sx !== -1)
            .slice(0, MAX_SPAWN_POINTS)
            .map((s) => cloneSpawn(s));
          const idxByWid = new Map<number, number>();
          merged.forEach((s, i) => {
            if (!idxByWid.has(s.wid)) idxByWid.set(s.wid, i);
          });
          for (const s of validSpawns) {
            const hitIdx = idxByWid.get(s.wid);
            if (hitIdx !== undefined) {
              if (mode === "merge-prefer") {
                const prev = merged[hitIdx];
                const cloned = cloneSpawn(s);
                if (
                  prev.sx !== cloned.sx ||
                  prev.sy !== cloned.sy ||
                  prev.sname !== cloned.sname
                ) {
                  merged[hitIdx] = cloned;
                  summary.spawnsUpdated++;
                }
              }
            } else if (merged.length < MAX_SPAWN_POINTS) {
              idxByWid.set(s.wid, merged.length);
              merged.push(cloneSpawn(s));
              summary.spawnsAdded++;
            }
          }
          next.spawns = merged;
        }
        break;
      }
      case "stats": {
        const p = payload as StatsPayload;
        if (p.playTime !== undefined) next.playTime = p.playTime;
        if (p.anglerQuestsFinished !== undefined) {
          next.anglerQuestsFinished = p.anglerQuestsFinished;
        }
        if (p.taxMoney !== undefined) next.taxMoney = p.taxMoney;
        if (p.golferScore !== undefined) next.golferScore = p.golferScore;
        if (p.bartender !== undefined) next.bartender = p.bartender;
        if (p.pveDeaths !== undefined) next.pveDeaths = p.pveDeaths;
        if (p.pvpDeaths !== undefined) next.pvpDeaths = p.pvpDeaths;
        if (p.dead !== undefined) next.dead = p.dead;
        if (p.respawnTimer !== undefined) next.respawnTimer = p.respawnTimer;
        break;
      }
    }
  }

  return { player: next, summary };
}

export function previewPartialImport(
  target: PlayerData,
  source: ParsedPartialSource,
  selection: PartialImportSelection,
  targetVersion: number,
  targetEdition: EditionType
): PartialImportSummary {
  return applyPartialImport(target, source, selection, targetVersion, targetEdition).summary;
}

export function countNonEmptyItems(list: ItemData[] | undefined): number {
  if (!list) return 0;
  let count = 0;
  for (const it of list) {
    if (isNonEmptyItem(it)) count++;
  }
  return count;
}

export function countPermanentUnlocks(p: PermanentPayload | undefined): number {
  if (!p) return 0;
  let count = p.superCartUnlocked ? 1 : 0;
  for (const key of VISIBLE_PERMANENT_BOOL_KEYS) {
    if (p[key]) count++;
  }
  return count;
}

export const PERMANENT_UNLOCK_TOTAL = VISIBLE_PERMANENT_BOOL_KEYS.length + 1;
