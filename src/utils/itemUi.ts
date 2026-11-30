const CATEGORY_LABELS: Record<string, string> = {
  weapon: '武器',
  armor: '护甲',
  accessory: '饰品',
  tool: '工具',
  consumable: '消耗品',
  block: '方块',
  misc: '杂项',
  vanity: '时装',
  item: '道具',
};

const RARITY_COLORS = [
  '#4A3F3D', // 0 普通
  '#3b82f6', // 1 蓝
  '#16a34a', // 2 绿
  '#ea580c', // 3 橙
  '#dc2626', // 4 浅红
  '#db2777', // 5 粉
  '#9333ea', // 6 浅紫
  '#65a30d', // 7 青柠
  '#ca8a04', // 8 黄
  '#0891b2', // 9 青
  '#b91c1c', // 10 红
  '#7e22ce', // 11 紫
];

export function getItemCategoryLabel(cat: string): string {
  return CATEGORY_LABELS[cat] ?? cat;
}

export function getItemRarityColor(rarity: number): string {
  return RARITY_COLORS[Math.max(0, Math.min(RARITY_COLORS.length - 1, rarity))];
}
