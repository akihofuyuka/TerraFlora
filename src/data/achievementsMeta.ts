/**
 * Official Terraria achievement metadata, 9-locale names/descriptions, and sprite sheet math.
 *
 * Atlas geometry verified from Content/Images/UI/Achievements.xnb:
 * - Size: 1054 x 1186 (16 columns x 18 rows of 64x64 icons with 2px gap -> 66px stride)
 * - Columns 0..7: unlocked color icons; Columns 8..15: locked grayscale icons
 * - iconIndex 0..136 -> row = floor(iconIndex / 8), col = (iconIndex % 8) + (completed ? 0 : 8)
 */

import { ATLAS_VERSION } from '@/utils/sprite';

export type AchievementCategory = 'Slayer' | 'Collector' | 'Explorer' | 'Challenger';

export interface AchievementMetaItem {
  id: string;
  icon: number;
  cat: AchievementCategory;
  name: string;
  desc: string;
}

interface RawMetaFile {
  items: AchievementMetaItem[];
}

const ACH_SHEET_W = 1054;
const ACH_SHEET_H = 1186;
const ACH_FRAME = 64;
const ACH_STRIDE = 66;
const ACH_COLS_PER_SIDE = 8;

const CAT_SHEET_W = 136;
const CAT_SHEET_H = 68;
const CAT_FRAME = 32;
const CAT_STRIDE = 34;

const CAT_COL_MAP: Record<AchievementCategory, number> = {
  Slayer: 0,
  Collector: 1,
  Explorer: 2,
  Challenger: 3,
};

function assetPrefix(): string {
  const base = import.meta.env.BASE_URL || './';
  return base.endsWith('/') ? base : `${base}/`;
}

let metaPromise: Promise<Map<string, AchievementMetaItem>> | null = null;
const localeCache = new Map<string, Promise<Record<string, [string, string]>>>();

export function loadAchievementsMeta(): Promise<Map<string, AchievementMetaItem>> {
  if (!metaPromise) {
    metaPromise = fetch(`${assetPrefix()}data/achievements-meta.json?v=${ATLAS_VERSION}`)
      .then((res) => (res.ok ? (res.json() as Promise<RawMetaFile>) : { items: [] }))
      .then((data) => {
        const map = new Map<string, AchievementMetaItem>();
        for (const item of data.items || []) {
          map.set(item.id, item);
        }
        return map;
      })
      .catch(() => new Map<string, AchievementMetaItem>());
  }
  return metaPromise;
}

export function loadAchievementsLocale(
  locale: string
): Promise<Record<string, [string, string]>> {
  if (!locale || locale === 'zh-CN') {
    return Promise.resolve({});
  }
  let cached = localeCache.get(locale);
  if (!cached) {
    cached = fetch(`${assetPrefix()}data/achievements/${locale}.json?v=${ATLAS_VERSION}`)
      .then((res) => (res.ok ? (res.json() as Promise<Record<string, [string, string]>>) : {}))
      .catch(() => ({}));
    localeCache.set(locale, cached);
  }
  return cached;
}

export function getAchievementIconStyle(
  iconIndex: number,
  completed: boolean,
  size = 48
): Record<string, string> {
  const safeIdx = Math.max(0, Math.floor(iconIndex));
  const row = Math.floor(safeIdx / ACH_COLS_PER_SIDE);
  const col = (safeIdx % ACH_COLS_PER_SIDE) + (completed ? 0 : ACH_COLS_PER_SIDE);
  const scale = size / ACH_FRAME;
  const x = col * ACH_STRIDE * scale;
  const y = row * ACH_STRIDE * scale;
  return {
    width: `${size}px`,
    height: `${size}px`,
    backgroundImage: `url(${assetPrefix()}atlas/achievements.png?v=${ATLAS_VERSION})`,
    backgroundSize: `${ACH_SHEET_W * scale}px ${ACH_SHEET_H * scale}px`,
    backgroundPosition: `-${x}px -${y}px`,
    backgroundRepeat: 'no-repeat',
    imageRendering: 'pixelated',
  };
}

export function getAchievementCategoryStyle(
  category: AchievementCategory,
  active: boolean,
  size = 18
): Record<string, string> {
  const col = CAT_COL_MAP[category] ?? 0;
  const row = active ? 0 : 1;
  const scale = size / CAT_FRAME;
  const x = col * CAT_STRIDE * scale;
  const y = row * CAT_STRIDE * scale;
  return {
    width: `${size}px`,
    height: `${size}px`,
    backgroundImage: `url(${assetPrefix()}atlas/achievement_categories.png?v=${ATLAS_VERSION})`,
    backgroundSize: `${CAT_SHEET_W * scale}px ${CAT_SHEET_H * scale}px`,
    backgroundPosition: `-${x}px -${y}px`,
    backgroundRepeat: 'no-repeat',
    imageRendering: 'pixelated',
  };
}
