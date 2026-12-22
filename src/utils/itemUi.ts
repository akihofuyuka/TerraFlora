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

// 注意：0 级普通品质返回 CSS 变量表达式，仅限 DOM 内联样式（:style）使用，不可直接传入 Canvas 2D ctx.fillStyle
const RARITY_COLORS = [
  'rgb(var(--tf-ink))', // 0 普通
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
