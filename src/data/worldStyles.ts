import { t } from '@/i18n';

export interface BiomeBgStyleDef {
  id: string;
  labelKey: string;
  kind: "bgStyles" | "prop";
  index?: number;
  propKey?:
    | "bgTree2"
    | "bgTree3"
    | "bgTree4"
    | "mushroomBg"
    | "underworldBg"
    | "iceBackStyle"
    | "jungleBackStyle"
    | "hellBackStyle";
  max: number;
  minVersion: number;
  itemId: number;
}

export const SURFACE_BG_FIELDS: BiomeBgStyleDef[] = [
  { id: "forest", labelKey: "world.styles.bg.forest", kind: "bgStyles", index: 0, max: 13, minVersion: 0, itemId: 9 },
  { id: "forest2", labelKey: "world.styles.bg.forest2", kind: "prop", propKey: "bgTree2", max: 13, minVersion: 225, itemId: 9 },
  { id: "forest3", labelKey: "world.styles.bg.forest3", kind: "prop", propKey: "bgTree3", max: 13, minVersion: 225, itemId: 9 },
  { id: "forest4", labelKey: "world.styles.bg.forest4", kind: "prop", propKey: "bgTree4", max: 13, minVersion: 225, itemId: 9 },
  { id: "corrupt", labelKey: "world.styles.bg.corrupt", kind: "bgStyles", index: 1, max: 4, minVersion: 0, itemId: 59 },
  { id: "jungle", labelKey: "world.styles.bg.jungle", kind: "bgStyles", index: 2, max: 5, minVersion: 0, itemId: 210 },
  { id: "snow", labelKey: "world.styles.bg.snow", kind: "bgStyles", index: 3, max: 11, minVersion: 0, itemId: 593 },
  { id: "hallow", labelKey: "world.styles.bg.hallow", kind: "bgStyles", index: 4, max: 4, minVersion: 0, itemId: 369 },
  { id: "crimson", labelKey: "world.styles.bg.crimson", kind: "bgStyles", index: 5, max: 5, minVersion: 0, itemId: 2171 },
  { id: "desert", labelKey: "world.styles.bg.desert", kind: "bgStyles", index: 6, max: 4, minVersion: 0, itemId: 169 },
  { id: "ocean", labelKey: "world.styles.bg.ocean", kind: "bgStyles", index: 7, max: 5, minVersion: 0, itemId: 2625 },
  { id: "mushroom", labelKey: "world.styles.bg.mushroom", kind: "prop", propKey: "mushroomBg", max: 3, minVersion: 225, itemId: 183 },
  { id: "underworld", labelKey: "world.styles.bg.underworld", kind: "prop", propKey: "underworldBg", max: 2, minVersion: 225, itemId: 207 },
];

export const UNDERGROUND_BG_FIELDS: BiomeBgStyleDef[] = [
  { id: "iceBack", labelKey: "world.styles.bg.iceBack", kind: "prop", propKey: "iceBackStyle", max: 3, minVersion: 0, itemId: 664 },
  { id: "jungleBack", labelKey: "world.styles.bg.jungleBack", kind: "prop", propKey: "jungleBackStyle", max: 1, minVersion: 0, itemId: 176 },
  { id: "hellBack", labelKey: "world.styles.bg.hellBack", kind: "prop", propKey: "hellBackStyle", max: 2, minVersion: 0, itemId: 174 },
];

export const TREE_STYLE_MAX = 5;
export const CAVE_BACK_STYLE_MAX = 7;

export const TEAM_SPAWN_COLORS = [
  { labelKey: "world.styles.teamSpawn.0", dot: "#CBD5E1" },
  { labelKey: "world.styles.teamSpawn.1", dot: "#EF4444" },
  { labelKey: "world.styles.teamSpawn.2", dot: "#22C55E" },
  { labelKey: "world.styles.teamSpawn.3", dot: "#3B82F6" },
  { labelKey: "world.styles.teamSpawn.4", dot: "#EAB308" },
  { labelKey: "world.styles.teamSpawn.5", dot: "#EC4899" },
] as const;

export interface TownNpcUiMeta {
  nameKey: string;
  itemId: number;
  canShimmer: boolean;
  isPet?: boolean;
}

export const TOWN_NPC_META: Record<number, TownNpcUiMeta> = {
  17: { nameKey: "world.npcs.townMeta.17", itemId: 71, canShimmer: true },
  18: { nameKey: "world.npcs.townMeta.18", itemId: 28, canShimmer: true },
  19: { nameKey: "world.npcs.townMeta.19", itemId: 95, canShimmer: true },
  20: { nameKey: "world.npcs.townMeta.20", itemId: 195, canShimmer: true },
  22: { nameKey: "world.npcs.townMeta.22", itemId: 267, canShimmer: true },
  37: { nameKey: "world.npcs.townMeta.37", itemId: 1307, canShimmer: false },
  38: { nameKey: "world.npcs.townMeta.38", itemId: 167, canShimmer: true },
  54: { nameKey: "world.npcs.townMeta.54", itemId: 247, canShimmer: true },
  107: { nameKey: "world.npcs.townMeta.107", itemId: 398, canShimmer: true },
  108: { nameKey: "world.npcs.townMeta.108", itemId: 487, canShimmer: true },
  124: { nameKey: "world.npcs.townMeta.124", itemId: 530, canShimmer: true },
  142: { nameKey: "world.npcs.townMeta.142", itemId: 588, canShimmer: true },
  160: { nameKey: "world.npcs.townMeta.160", itemId: 183, canShimmer: true },
  178: { nameKey: "world.npcs.townMeta.178", itemId: 779, canShimmer: true },
  207: { nameKey: "world.npcs.townMeta.207", itemId: 3248, canShimmer: true },
  208: { nameKey: "world.npcs.townMeta.208", itemId: 3732, canShimmer: true },
  209: { nameKey: "world.npcs.townMeta.209", itemId: 771, canShimmer: true },
  227: { nameKey: "world.npcs.townMeta.227", itemId: 1071, canShimmer: true },
  228: { nameKey: "world.npcs.townMeta.228", itemId: 1158, canShimmer: true },
  229: { nameKey: "world.npcs.townMeta.229", itemId: 1315, canShimmer: true },
  353: { nameKey: "world.npcs.townMeta.353", itemId: 3352, canShimmer: true },
  368: { nameKey: "world.npcs.townMeta.368", itemId: 2219, canShimmer: true },
  369: { nameKey: "world.npcs.townMeta.369", itemId: 2354, canShimmer: true },
  441: { nameKey: "world.npcs.townMeta.441", itemId: 3242, canShimmer: true },
  453: { nameKey: "world.npcs.townMeta.453", itemId: 118, canShimmer: false },
  550: { nameKey: "world.npcs.townMeta.550", itemId: 353, canShimmer: true },
  588: { nameKey: "world.npcs.townMeta.588", itemId: 4039, canShimmer: true },
  633: { nameKey: "world.npcs.townMeta.633", itemId: 4767, canShimmer: true },
  637: { nameKey: "world.npcs.townMeta.637", itemId: 4829, canShimmer: false, isPet: true },
  638: { nameKey: "world.npcs.townMeta.638", itemId: 4830, canShimmer: false, isPet: true },
  656: { nameKey: "world.npcs.townMeta.656", itemId: 4910, canShimmer: false, isPet: true },
  663: { nameKey: "world.npcs.townMeta.663", itemId: 5065, canShimmer: true },
  670: { nameKey: "world.npcs.townMeta.670", itemId: 3090, canShimmer: false, isPet: true },
  678: { nameKey: "world.npcs.townMeta.678", itemId: 3090, canShimmer: false, isPet: true },
  679: { nameKey: "world.npcs.townMeta.679", itemId: 3090, canShimmer: false, isPet: true },
  680: { nameKey: "world.npcs.townMeta.680", itemId: 3090, canShimmer: false, isPet: true },
  681: { nameKey: "world.npcs.townMeta.681", itemId: 3090, canShimmer: false, isPet: true },
  682: { nameKey: "world.npcs.townMeta.682", itemId: 3090, canShimmer: false, isPet: true },
  683: { nameKey: "world.npcs.townMeta.683", itemId: 3090, canShimmer: false, isPet: true },
  684: { nameKey: "world.npcs.townMeta.684", itemId: 3090, canShimmer: false, isPet: true },
};

export function getTownNpcMetaName(spriteId: number): string | undefined {
  const meta = TOWN_NPC_META[spriteId];
  return meta ? t(meta.nameKey) : undefined;
}
