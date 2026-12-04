/**
 * 泰拉瑞亚版本与区服上限常量
 */

export type EditionType = "relogic" | "xindong";

export const LATEST_RELOGIC_VERSION: number = 329; // 1.4.6.2
export const LATEST_RELOGIC_GAME_VERSION = "1.4.6.2";

export const XINDONG_CURRENT_VERSION: number = 326; // 1.4.5.8

export const RELOGIC_MAX_ITEM_ID = 6195;
export const XINDONG_MAX_ITEM_ID = 6314;
export const LATEST_MAX_BUFF_ID = 400;
export const LATEST_HAIR_COUNT = 228;

export const WLD_CONVERT_MIN_VERSION = 279;
export const WLD_CONVERT_MIN_GAME_VERSION = "1.4.4.9";
export const WLD_CONVERT_MAX_VERSION = LATEST_RELOGIC_VERSION;
export const WLD_CONVERT_MAX_GAME_VERSION = LATEST_RELOGIC_GAME_VERSION;

/** v325+ 世界/小地图图格、墙体与实体上限 */
export const LATEST_TILE_LIMITS = {
  relogicTileCount: 754,
  xindongTileCount: 755,
  wallCount: 367,
  npcCount: 697,
  prefixCount: 98,
  maxTileEntityType: 10,
  maxBannerTypes: 293,
} as const;
