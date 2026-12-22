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

export {
  WLD_TARGET_VERSIONS,
  getWldVersionCompatHintCodes,
  isWldConvertibleVersion,
  type WldCompatHintCode,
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

export {
  WORLD_TIME_PRESETS,
  MOON_PHASE_COUNT,
  MOON_STYLE_COUNT,
  ANGLER_QUEST_FISH,
  INVASION_TYPE_OPTIONS,
  PRE_HARDMODE_ORE_TIERS,
  HARDMODE_ORE_TIERS,
  CREATIVE_POWER_IDS,
  createEmptyProperties,
  type WldTeamSpawn,
  type WldCreativePowerEntry,
  type WldWorldProperties,
  type WorldSizeKind,
  type WldHeaderInfo,
  type WldEditDisabledCode,
  type WldWorldData,
} from "./wld/types";

export {
  formatWorldUuid,
  parseWorldUuid,
  generateRandomWorldUuid,
  formatDotNetTimestamp,
  dotNetTimestampToLocalInput,
  localInputToDotNetTimestamp,
  getWorldSizeKind,
  formatFullWorldSeed,
  formatWorldClock,
  getCreativePowerBool,
  setCreativePowerBool,
  getCreativePowerFloat,
  setCreativePowerFloat,
  formatFileSize,
} from "./wld/helpers";

export {
  serializeHeaderFlagsSection,
  serializeCreativePowersSection,
  serializeSectionHeaderBytes,
  serializeFooterBytes,
  parseWldHeader,
} from "./wld/header";

export {
  parseWldFile,
  buildPatchedWldBlob,
  buildEditedWldBlob,
  buildConvertedWldBlob,
} from "./wld/io";
