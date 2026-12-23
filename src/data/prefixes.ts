import { t } from '@/i18n';

export type PrefixStatKey =
  | 'size'
  | 'damage'
  | 'crit'
  | 'knockback'
  | 'speed'
  | 'velocity'
  | 'manaCost'
  | 'defense'
  | 'maxMana'
  | 'critChance'
  | 'moveSpeed'
  | 'meleeSpeed'
  | 'armorPen'
  | 'tagDamage'
  | 'armorPenFlat'
  | 'summonTagDamage';

export type PrefixNoteKey =
  | 'summonBis'
  | 'universalBis'
  | 'noKbWeapon'
  | 'accMaxDef'
  | 'accMana'
  | 'accMaxCrit'
  | 'accMaxDmg'
  | 'accMaxSpeed'
  | 'accMelee'
  | 'meleeBis'
  | 'rangedBis'
  | 'magicBis'
  | 'whipBis';

export type GodPrefixTagKey =
  | 'melee'
  | 'whip'
  | 'ranged'
  | 'magic'
  | 'summon'
  | 'def4'
  | 'dmg4'
  | 'crit4'
  | 'speed4'
  | 'mana20';

export interface PrefixStatMod {
  stat: PrefixStatKey;
  value: number;
  unit?: '%';
}

export interface PrefixStatDescriptor {
  mods: readonly PrefixStatMod[];
  scope?: 'whip';
  note?: PrefixNoteKey;
}

const pct = (stat: PrefixStatKey, value: number): PrefixStatMod => ({ stat, value, unit: '%' });
const flat = (stat: PrefixStatKey, value: number): PrefixStatMod => ({ stat, value });

/**
 * 词缀属性加成结构化数据 (0 ~ 97)
 * 纯数值表，避免在数据层硬编码中文描述；UI 展示与检索由 formatPrefixStats() 动态按当前语种渲染。
 */
export const PREFIX_MODIFIERS: Record<number, PrefixStatDescriptor> = {
  0: { mods: [] },
  1: { mods: [pct('size', 12)] },
  2: { mods: [pct('size', 18)] },
  3: { mods: [pct('damage', 5), pct('crit', 2), pct('size', 5)] },
  4: { mods: [pct('damage', 10), pct('knockback', 10), pct('size', 10)] },
  5: { mods: [pct('damage', 15)] },
  6: { mods: [pct('damage', 10)] },
  7: { mods: [pct('size', -18)] },
  8: { mods: [pct('damage', -15), pct('knockback', -15), pct('size', -13)] },
  9: { mods: [pct('size', -10)] },
  10: { mods: [pct('damage', -15)] },
  11: { mods: [pct('speed', -10), pct('knockback', -10), pct('size', -10)] },
  12: { mods: [pct('damage', 5), pct('knockback', 10), pct('size', 10), pct('speed', -15)] },
  13: { mods: [pct('damage', -10), pct('knockback', -20), pct('size', 10)] },
  14: { mods: [pct('speed', -10), pct('knockback', 15)] },
  15: { mods: [pct('speed', 15), pct('knockback', -10)] },
  16: { mods: [pct('damage', 10), pct('crit', 3)] },
  17: { mods: [pct('speed', 15), pct('velocity', 10)] },
  18: { mods: [pct('speed', 10), pct('velocity', 15)] },
  19: { mods: [pct('knockback', 15), pct('velocity', 5)] },
  20: { mods: [pct('damage', 10), pct('speed', 5), pct('crit', 2), pct('knockback', 5), pct('velocity', 5)] },
  21: { mods: [pct('damage', 10), pct('knockback', 15)] },
  22: { mods: [pct('damage', -15), pct('knockback', -10), pct('velocity', -10)] },
  23: { mods: [pct('speed', -15), pct('velocity', -10)] },
  24: { mods: [pct('speed', -10), pct('knockback', -20)] },
  25: { mods: [pct('damage', 15), pct('speed', -10), pct('crit', 1)] },
  26: { mods: [pct('damage', 10), pct('manaCost', -15)] },
  27: { mods: [pct('manaCost', -15)] },
  28: { mods: [pct('damage', 15), pct('knockback', 5), pct('manaCost', -15)] },
  29: { mods: [pct('manaCost', 10)] },
  30: { mods: [pct('damage', -10), pct('manaCost', 20)] },
  31: { mods: [pct('damage', -10), pct('knockback', -10)] },
  32: { mods: [pct('damage', 10), pct('manaCost', 15)] },
  33: { mods: [pct('speed', 10), pct('knockback', 10), pct('manaCost', 10)] },
  34: { mods: [pct('damage', 10), pct('speed', -10), pct('knockback', 10), pct('manaCost', -10)] },
  35: { mods: [pct('damage', 15), pct('knockback', 15), pct('manaCost', 20)] },
  36: { mods: [pct('crit', 3)] },
  37: { mods: [pct('damage', 10), pct('crit', 3), pct('knockback', 10)] },
  38: { mods: [pct('knockback', 15)] },
  39: { mods: [pct('damage', -30), pct('knockback', -20)] },
  40: { mods: [pct('damage', -15)] },
  41: { mods: [pct('damage', -10), pct('knockback', -15)] },
  42: { mods: [pct('speed', 10)] },
  43: { mods: [pct('damage', 10), pct('speed', 10)] },
  44: { mods: [pct('speed', 10), pct('crit', 3)] },
  45: { mods: [pct('speed', 5)] },
  46: { mods: [pct('crit', 3)] },
  47: { mods: [pct('damage', 5), pct('knockback', 15)] },
  48: { mods: [pct('speed', -20)] },
  49: { mods: [pct('speed', -15)] },
  50: { mods: [pct('knockback', -10)] },
  51: { mods: [pct('damage', 5), pct('speed', 5), pct('knockback', 5)] },
  52: { mods: [pct('damage', -10), pct('speed', 10), pct('manaCost', -10)] },
  53: { mods: [pct('damage', 10)] },
  54: { mods: [pct('knockback', 15)] },
  55: { mods: [pct('damage', 5), pct('knockback', 15)] },
  56: { mods: [pct('knockback', -20)] },
  57: { mods: [pct('damage', 18), pct('knockback', -10)], note: 'summonBis' },
  58: { mods: [pct('damage', -15), pct('speed', 15)] },
  59: { mods: [pct('damage', 15), pct('crit', 5), pct('knockback', 15)], note: 'universalBis' },
  60: { mods: [pct('damage', 15), pct('crit', 5)], note: 'noKbWeapon' },
  61: { mods: [pct('crit', 5)] },
  62: { mods: [flat('defense', 1)] },
  63: { mods: [flat('defense', 2)] },
  64: { mods: [flat('defense', 3)] },
  65: { mods: [flat('defense', 4)], note: 'accMaxDef' },
  66: { mods: [flat('maxMana', 20)], note: 'accMana' },
  67: { mods: [pct('critChance', 1)] },
  68: { mods: [pct('critChance', 4)], note: 'accMaxCrit' },
  69: { mods: [pct('damage', 1)] },
  70: { mods: [pct('damage', 2)] },
  71: { mods: [pct('damage', 3)] },
  72: { mods: [pct('damage', 4)], note: 'accMaxDmg' },
  73: { mods: [pct('moveSpeed', 1)] },
  74: { mods: [pct('moveSpeed', 2)] },
  75: { mods: [pct('moveSpeed', 3)] },
  76: { mods: [pct('moveSpeed', 4)], note: 'accMaxSpeed' },
  77: { mods: [pct('meleeSpeed', 1)] },
  78: { mods: [pct('meleeSpeed', 2)] },
  79: { mods: [pct('meleeSpeed', 3)] },
  80: { mods: [pct('meleeSpeed', 4)], note: 'accMelee' },
  81: {
    mods: [pct('damage', 15), pct('speed', 10), pct('crit', 5), pct('size', 10), pct('knockback', 15)],
    note: 'meleeBis',
  },
  82: {
    mods: [pct('damage', 15), pct('speed', 10), pct('crit', 5), pct('velocity', 10), pct('knockback', 15)],
    note: 'rangedBis',
  },
  83: {
    mods: [pct('damage', 15), pct('speed', 10), pct('crit', 5), pct('manaCost', -10), pct('knockback', 15)],
    note: 'magicBis',
  },
  84: {
    scope: 'whip',
    mods: [pct('damage', 17), pct('crit', 8), pct('knockback', 17)],
    note: 'whipBis',
  },
  85: { mods: [pct('damage', 15), pct('knockback', 15), flat('armorPen', 10), flat('tagDamage', 3)] },
  86: { mods: [pct('damage', 10), pct('knockback', 5), flat('armorPen', 5), flat('tagDamage', 3)] },
  87: { mods: [pct('damage', 15), flat('armorPen', 8)] },
  88: { mods: [pct('damage', 10), flat('tagDamage', 3)] },
  89: { mods: [pct('damage', -5), flat('tagDamage', 3)] },
  90: { mods: [pct('damage', 10), pct('knockback', -10)] },
  91: { mods: [pct('damage', -5), flat('armorPen', 10)] },
  92: { mods: [pct('damage', -30)] },
  93: { mods: [pct('knockback', -25)] },
  94: { mods: [pct('damage', -15), pct('knockback', -10)] },
  95: { mods: [flat('armorPenFlat', 25)] },
  96: { mods: [flat('summonTagDamage', 5)] },
  97: { mods: [pct('knockback', 25)] },
};

export type PrefixCategoryFilter = 'all' | 'god' | 'weapon' | 'accessory' | 'negative';

/**
 * 判断词缀是否包含负面属性（魔耗上升视为负面，魔耗降低视为正面）。
 */
export function isNegativePrefix(prefixId: number): boolean {
  const desc = PREFIX_MODIFIERS[prefixId];
  if (!desc) return false;
  return desc.mods.some((m) => (m.stat === 'manaCost' ? m.value > 0 : m.value < 0));
}

/**
 * 按分类过滤词缀（供词缀选择器与全局速查复用）。
 */
export function matchesPrefixCategory(
  prefix: { id: number; type: string; isGod: boolean },
  cat: PrefixCategoryFilter
): boolean {
  if (cat === 'all') return true;
  if (cat === 'god') return prefix.isGod;
  if (cat === 'accessory') return prefix.type === 'accessory';
  if (cat === 'weapon') {
    return (
      prefix.type === 'weapon' ||
      prefix.type === 'universal' ||
      prefix.type === 'melee' ||
      prefix.type === 'ranged' ||
      prefix.type === 'magic'
    );
  }
  return isNegativePrefix(prefix.id);
}

/**
 * 按当前 UI 语言格式化词缀属性说明。
 */
export function formatPrefixStats(prefixId: number): string {
  const desc = PREFIX_MODIFIERS[prefixId];
  if (!desc) return '';
  if (prefixId === 0 || desc.mods.length === 0) {
    return t('player.prefix.none');
  }
  const body = desc.mods
    .map((m) => {
      const sign = m.value > 0 ? '+' : '';
      const unit = m.unit ?? '';
      return `${sign}${m.value}${unit} ${t(`player.prefix.stat.${m.stat}`)}`;
    })
    .join(', ');
  const scoped = desc.scope ? `${t(`player.prefix.scope.${desc.scope}`)}: ${body}` : body;
  return desc.note ? `${scoped} (${t(`player.prefix.note.${desc.note}`)})` : scoped;
}

export interface GodPrefixShortcut {
  id: number;
  tagKey: GodPrefixTagKey;
}

export const GOD_PREFIX_SHORTCUTS: ReadonlyArray<GodPrefixShortcut> = [
  { id: 81, tagKey: 'melee' },
  { id: 84, tagKey: 'whip' },
  { id: 82, tagKey: 'ranged' },
  { id: 83, tagKey: 'magic' },
  { id: 57, tagKey: 'summon' },
  { id: 65, tagKey: 'def4' },
  { id: 72, tagKey: 'dmg4' },
  { id: 68, tagKey: 'crit4' },
  { id: 76, tagKey: 'speed4' },
  { id: 66, tagKey: 'mana20' },
];

export function formatGodPrefixShortcut(
  shortcut: GodPrefixShortcut,
  prefix?: { name: string; en?: string } | null
): string {
  const baseName = prefix?.name || prefix?.en || t('player.prefix.unknown', { id: shortcut.id });
  return `${baseName} (${t(`player.prefix.shortcut.${shortcut.tagKey}`)})`;
}
