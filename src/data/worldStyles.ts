export interface BiomeBgStyleDef {
  id: string;
  label: string;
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
  { id: "forest", label: "森林背景 1", kind: "bgStyles", index: 0, max: 13, minVersion: 0, itemId: 9 },
  { id: "forest2", label: "森林背景 2", kind: "prop", propKey: "bgTree2", max: 13, minVersion: 225, itemId: 9 },
  { id: "forest3", label: "森林背景 3", kind: "prop", propKey: "bgTree3", max: 13, minVersion: 225, itemId: 9 },
  { id: "forest4", label: "森林背景 4", kind: "prop", propKey: "bgTree4", max: 13, minVersion: 225, itemId: 9 },
  { id: "corrupt", label: "腐化背景", kind: "bgStyles", index: 1, max: 4, minVersion: 0, itemId: 59 },
  { id: "jungle", label: "丛林背景", kind: "bgStyles", index: 2, max: 5, minVersion: 0, itemId: 210 },
  { id: "snow", label: "雪原背景", kind: "bgStyles", index: 3, max: 11, minVersion: 0, itemId: 593 },
  { id: "hallow", label: "神圣背景", kind: "bgStyles", index: 4, max: 4, minVersion: 0, itemId: 369 },
  { id: "crimson", label: "猩红背景", kind: "bgStyles", index: 5, max: 5, minVersion: 0, itemId: 2171 },
  { id: "desert", label: "沙漠背景", kind: "bgStyles", index: 6, max: 4, minVersion: 0, itemId: 169 },
  { id: "ocean", label: "海洋背景", kind: "bgStyles", index: 7, max: 5, minVersion: 0, itemId: 2625 },
  { id: "mushroom", label: "发光蘑菇地", kind: "prop", propKey: "mushroomBg", max: 3, minVersion: 225, itemId: 183 },
  { id: "underworld", label: "地狱远景", kind: "prop", propKey: "underworldBg", max: 2, minVersion: 225, itemId: 207 },
];

export const UNDERGROUND_BG_FIELDS: BiomeBgStyleDef[] = [
  { id: "iceBack", label: "冰雪地下背景", kind: "prop", propKey: "iceBackStyle", max: 3, minVersion: 0, itemId: 664 },
  { id: "jungleBack", label: "丛林地下背景", kind: "prop", propKey: "jungleBackStyle", max: 1, minVersion: 0, itemId: 176 },
  { id: "hellBack", label: "地狱洞壁样式", kind: "prop", propKey: "hellBackStyle", max: 2, minVersion: 0, itemId: 174 },
];

export const TREE_STYLE_MAX = 5;
export const CAVE_BACK_STYLE_MAX = 7;

export const TEAM_SPAWN_COLORS = [
  { label: "队伍 1 (白)", dot: "#CBD5E1" },
  { label: "队伍 2 (红)", dot: "#EF4444" },
  { label: "队伍 3 (绿)", dot: "#22C55E" },
  { label: "队伍 4 (蓝)", dot: "#3B82F6" },
  { label: "队伍 5 (黄)", dot: "#EAB308" },
  { label: "队伍 6 (粉)", dot: "#EC4899" },
] as const;

export interface TownNpcUiMeta {
  name: string;
  itemId: number;
  canShimmer: boolean;
  isPet?: boolean;
}

export const TOWN_NPC_META: Record<number, TownNpcUiMeta> = {
  17: { name: "商人", itemId: 71, canShimmer: true },
  18: { name: "护士", itemId: 28, canShimmer: true },
  19: { name: "军火商", itemId: 95, canShimmer: true },
  20: { name: "树妖", itemId: 195, canShimmer: true },
  22: { name: "向导", itemId: 267, canShimmer: true },
  37: { name: "老人", itemId: 1307, canShimmer: false },
  38: { name: "爆破专家", itemId: 167, canShimmer: true },
  54: { name: "服装商", itemId: 247, canShimmer: true },
  107: { name: "哥布林工匠", itemId: 398, canShimmer: true },
  108: { name: "巫师", itemId: 487, canShimmer: true },
  124: { name: "机械师", itemId: 530, canShimmer: true },
  142: { name: "圣诞老人", itemId: 588, canShimmer: true },
  160: { name: "松露人", itemId: 183, canShimmer: true },
  178: { name: "蒸汽朋克人", itemId: 779, canShimmer: true },
  207: { name: "染料商", itemId: 3248, canShimmer: true },
  208: { name: "派对女孩", itemId: 3732, canShimmer: true },
  209: { name: "机器侠", itemId: 771, canShimmer: true },
  227: { name: "油漆工", itemId: 1071, canShimmer: true },
  228: { name: "巫医", itemId: 1158, canShimmer: true },
  229: { name: "海盗", itemId: 1315, canShimmer: true },
  353: { name: "发型师", itemId: 3352, canShimmer: true },
  368: { name: "旅商", itemId: 2219, canShimmer: true },
  369: { name: "渔夫", itemId: 2354, canShimmer: true },
  441: { name: "税收官", itemId: 3242, canShimmer: true },
  453: { name: "骷髅商人", itemId: 118, canShimmer: false },
  550: { name: "酒馆老板", itemId: 353, canShimmer: true },
  588: { name: "高尔夫球手", itemId: 4039, canShimmer: true },
  633: { name: "动物学家", itemId: 4767, canShimmer: true },
  637: { name: "城镇猫咪", itemId: 4829, canShimmer: false, isPet: true },
  638: { name: "城镇狗狗", itemId: 4830, canShimmer: false, isPet: true },
  656: { name: "城镇兔兔", itemId: 4910, canShimmer: false, isPet: true },
  663: { name: "公主", itemId: 5065, canShimmer: true },
  670: { name: "书呆子史莱姆", itemId: 3090, canShimmer: false, isPet: true },
  678: { name: "酷酷史莱姆", itemId: 3090, canShimmer: false, isPet: true },
  679: { name: "长者史莱姆", itemId: 3090, canShimmer: false, isPet: true },
  680: { name: "笨拙史莱姆", itemId: 3090, canShimmer: false, isPet: true },
  681: { name: "天后史莱姆", itemId: 3090, canShimmer: false, isPet: true },
  682: { name: "暴躁史莱姆", itemId: 3090, canShimmer: false, isPet: true },
  683: { name: "神秘史莱姆", itemId: 3090, canShimmer: false, isPet: true },
  684: { name: "侍卫史莱姆", itemId: 3090, canShimmer: false, isPet: true },
};
