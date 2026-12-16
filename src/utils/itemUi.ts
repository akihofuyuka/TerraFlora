import { t } from '@/i18n';

const CATEGORY_KEY_MAP: Record<string, string> = {
  weapon: 'player.itemCat.weapon',
  armor: 'player.itemCat.armor',
  accessory: 'player.itemCat.accessory',
  tool: 'player.itemCat.tool',
  consumable: 'player.itemCat.consumable',
  block: 'player.itemCat.block',
  misc: 'player.itemCat.misc',
  vanity: 'player.itemCat.vanity',
  item: 'player.itemCat.item',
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
  const key = CATEGORY_KEY_MAP[cat];
  return key ? t(key) : cat;
}

export function getItemRarityColor(rarity: number): string {
  return RARITY_COLORS[Math.max(0, Math.min(RARITY_COLORS.length - 1, rarity))];
}
