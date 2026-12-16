import { shallowRef } from 'vue';
import type { RawMaterialsDatabase } from '@/core/pixelArt';
import { getActiveLocale, getLocaleDefinition, type LocaleCode, type TerrariaGameCulture } from './index';

export interface GameLocaleOverlay {
  culture: string;
  gameVersion?: string;
  items?: Record<string, string>;
  prefixes?: Record<string, string>;
  buffs?: Record<string, [string, string]>;
  banners?: Record<string, string>;
  bestiary?: Record<string, string>;
  npcs?: Record<string, string>;
  paints?: Record<string, string>;
  tiles?: Record<string, string>;
  walls?: Record<string, string>;
  mapTiles?: Record<string, string>;
}

/** 当前活跃的官方游戏本地化覆盖层（zh-Hans 使用基础数据，为 null） */
export const activeGameOverlay = shallowRef<GameLocaleOverlay | null>(null);

const overlayCache = new Map<string, GameLocaleOverlay | null>();
const inflightLoads = new Map<string, Promise<GameLocaleOverlay | null>>();

/**
 * 根据 UI 语言获取对应的 Terraria 官方本地化文化码。
 */
export function getGameCultureForLocale(locale: LocaleCode = getActiveLocale()): TerrariaGameCulture {
  return getLocaleDefinition(locale).gameCulture;
}

/**
 * 生成官方游戏本地化覆盖层 JSON 的相对路径（与 Vite base: './' 保持一致）。
 */
export function resolveGameLocaleDataUrl(culture: TerrariaGameCulture): string {
  const base = import.meta.env.BASE_URL || './';
  const prefix = base.endsWith('/') ? base : `${base}/`;
  return `${prefix}data/locales/${culture}.min.json`;
}

/**
 * 按需拉取并缓存指定 UI 语种对应的 Terraria 官方多语言覆盖层。
 * zh-Hans 直接复用基础数据（返回 null，零额外请求）。
 */
export async function loadGameLocaleOverlay(
  locale: LocaleCode = getActiveLocale()
): Promise<GameLocaleOverlay | null> {
  const culture = getGameCultureForLocale(locale);
  if (culture === 'zh-Hans') {
    return null;
  }
  if (overlayCache.has(culture)) {
    return overlayCache.get(culture) ?? null;
  }
  const existing = inflightLoads.get(culture);
  if (existing) {
    return existing;
  }

  const task = (async (): Promise<GameLocaleOverlay | null> => {
    if (typeof fetch !== 'function') return null;
    try {
      const res = await fetch(resolveGameLocaleDataUrl(culture));
      if (!res.ok) {
        overlayCache.set(culture, null);
        return null;
      }
      const data = (await res.json()) as GameLocaleOverlay;
      overlayCache.set(culture, data);
      return data;
    } catch {
      return null;
    }
  })();

  inflightLoads.set(culture, task);
  try {
    return await task;
  } finally {
    inflightLoads.delete(culture);
  }
}

/**
 * 将官方游戏本地化覆盖层应用到像素画材料库（保留颜色与标签，仅替换 paint_names 与材料名称）。
 */
export function localizeRawMaterials(
  raw: RawMaterialsDatabase,
  overlay: GameLocaleOverlay | null
): RawMaterialsDatabase {
  if (!overlay) return raw;
  const paintOverrides = overlay.paints;
  const tileOverrides = overlay.tiles;
  const wallOverrides = overlay.walls;

  const paint_names: Record<string, string> = { ...raw.paint_names };
  if (paintOverrides) {
    for (const [pid, name] of Object.entries(paintOverrides)) {
      if (name) paint_names[pid] = name;
    }
  }

  const materials = raw.materials.map((m) => {
    const key = String(m.id);
    const localizedName =
      m.kind === 'tile'
        ? tileOverrides?.[key]
        : wallOverrides?.[key];
    if (!localizedName || localizedName === m.name) return m;
    return { ...m, name: localizedName };
  });

  return {
    ...raw,
    paint_names,
    materials,
  };
}
