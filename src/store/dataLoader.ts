import { markRaw } from "vue";
import type { WldMapPalette } from "../core/wldMapRenderer";
import type { IdsRefBundle, TShockRefBundle } from "../core/globalSearch";
import { getActiveLocale, onLocaleChange, t, type LocaleCode } from "../i18n";
import {
  activeGameOverlay,
  loadGameLocaleOverlay,
  type GameLocaleOverlay,
} from "../i18n/gameData";
import {
  store,
  reportError,
  type MinItem,
  type PrefixItem,
  type BuffItem,
  type WorldMetaData,
} from "./state";

let rawBaseItemsList: MinItem[] | null = null;
let rawPrefixesList: PrefixItem[] | null = null;
let rawBuffsList: BuffItem[] | null = null;
let rawWorldMeta: WorldMetaData | null = null;
let rawWorldMapPalette: WldMapPalette | null = null;
let baseItemsList: MinItem[] | null = null;
let baseItemsMap: Map<number, MinItem> | null = null;
let xdItemsCache: MinItem[] | null = null;
let currentGameOverlay: GameLocaleOverlay | null = null;
let localeSyncSeq = 0;

function buildLocalizedItems(raw: MinItem[], overlay: GameLocaleOverlay | null): {
  list: MinItem[];
  map: Map<number, MinItem>;
} {
  const itemNames = overlay?.items;
  const list = raw.map((it) => {
    const zh = it.zh ?? it.name;
    const localized = itemNames?.[String(it.id)] || (overlay ? it.en : zh) || zh;
    if (localized === it.name && it.zh === zh) return it;
    return { ...it, name: localized, zh };
  });
  const map = new Map<number, MinItem>();
  for (const it of list) map.set(it.id, it);
  return { list: markRaw(list), map: markRaw(map) };
}

function buildLocalizedPrefixes(raw: PrefixItem[], overlay: GameLocaleOverlay | null): {
  list: PrefixItem[];
  map: Map<number, PrefixItem>;
} {
  const prefixNames = overlay?.prefixes;
  const list = raw.map((p) => {
    const zh = p.zh ?? p.name;
    const localized = prefixNames?.[String(p.id)] || (overlay ? p.en : zh) || zh;
    if (localized === p.name && p.zh === zh) return p;
    return { ...p, name: localized, zh };
  });
  const map = new Map<number, PrefixItem>();
  for (const p of list) map.set(p.id, p);
  return { list: markRaw(list), map: markRaw(map) };
}

function buildLocalizedBuffs(raw: BuffItem[], overlay: GameLocaleOverlay | null): {
  list: BuffItem[];
  map: Map<number, BuffItem>;
} {
  const buffMap = overlay?.buffs;
  const list = raw.map((b) => {
    const zh = b.zh ?? b.name;
    const pair = buffMap?.[String(b.id)];
    const localizedName = pair?.[0] || (overlay ? b.en : zh) || zh;
    const localizedTip = pair?.[1] ?? b.tip;
    if (localizedName === b.name && localizedTip === b.tip && b.zh === zh) return b;
    return { ...b, name: localizedName, tip: localizedTip, zh };
  });
  const map = new Map<number, BuffItem>();
  for (const b of list) map.set(b.id, b);
  return { list: markRaw(list), map: markRaw(map) };
}

function buildLocalizedWorldMeta(raw: WorldMetaData, overlay: GameLocaleOverlay | null): WorldMetaData {
  if (!overlay) return raw;
  const banners = raw.banners.map((b) => {
    const nm = overlay.banners?.[String(b.b)] || overlay.npcs?.[String(b.n)];
    return nm && nm !== b.name ? { ...b, name: nm } : b;
  });
  const bestiary = raw.bestiary.map((e) => {
    const nm = overlay.bestiary?.[e.k] || (e.n !== 0 ? overlay.npcs?.[String(e.n)] : undefined);
    return nm && nm !== e.name ? { ...e, name: nm } : e;
  });
  const npcs: Record<string, string> = { ...raw.npcs };
  if (overlay.npcs) {
    for (const [id, nm] of Object.entries(overlay.npcs)) {
      if (nm) npcs[id] = nm;
    }
  }
  return markRaw({ banners, bestiary, npcs });
}

function buildLocalizedMapPalette(raw: WldMapPalette, overlay: GameLocaleOverlay | null): WldMapPalette {
  if (!overlay?.mapTiles) return raw;
  const tn: Record<string, string> = { ...(raw.tn ?? {}) };
  for (const [tid, nm] of Object.entries(overlay.mapTiles)) {
    if (nm) tn[tid] = nm;
  }
  return markRaw({ ...raw, tn });
}

function rebuildStoreFromOverlay(overlay: GameLocaleOverlay | null): void {
  currentGameOverlay = overlay;
  activeGameOverlay.value = overlay;

  if (rawBaseItemsList) {
    const built = buildLocalizedItems(rawBaseItemsList, overlay);
    baseItemsList = built.list;
    baseItemsMap = built.map;
    if (store.targetEdition === 'xindong' && xdItemsCache) {
      const mergedList = [...baseItemsList, ...xdItemsCache];
      const mergedMap = new Map(baseItemsMap);
      for (const it of xdItemsCache) mergedMap.set(it.id, it);
      store.itemsList = markRaw(mergedList);
      store.itemsMap = markRaw(mergedMap);
    } else {
      store.itemsList = baseItemsList;
      store.itemsMap = baseItemsMap;
    }
  }

  if (rawPrefixesList) {
    const built = buildLocalizedPrefixes(rawPrefixesList, overlay);
    store.prefixesList = built.list;
    store.prefixesMap = built.map;
  }

  if (rawBuffsList) {
    const built = buildLocalizedBuffs(rawBuffsList, overlay);
    store.buffsList = built.list;
    store.buffsMap = built.map;
  }

  if (rawWorldMeta) {
    store.worldMeta = buildLocalizedWorldMeta(rawWorldMeta, overlay);
  }

  if (rawWorldMapPalette) {
    store.worldMapPalette = buildLocalizedMapPalette(rawWorldMapPalette, overlay);
  }
}

export async function syncGameDataLocale(locale: LocaleCode = getActiveLocale()): Promise<void> {
  const seq = ++localeSyncSeq;
  const overlay = await loadGameLocaleOverlay(locale);
  if (seq !== localeSyncSeq) return;
  rebuildStoreFromOverlay(overlay);
}

onLocaleChange((locale) => syncGameDataLocale(locale));

export async function applyXdOverlay(): Promise<void> {
  if (!xdItemsCache) {
    const base = import.meta.env.BASE_URL || './';
    const prefix = base.endsWith('/') ? base : `${base}/`;
    const res = await fetch(`${prefix}data/xd-items.json`);
    if (!res.ok) {
      throw new Error(`Failed to load xd-items.json (HTTP ${res.status})`);
    }
    xdItemsCache = await res.json();
  }

  if (!baseItemsList || !baseItemsMap) {
    baseItemsList = store.itemsList;
    baseItemsMap = store.itemsMap;
  }

  const mergedList = [...baseItemsList, ...xdItemsCache!];
  const mergedMap = new Map(baseItemsMap);
  for (const it of xdItemsCache!) {
    mergedMap.set(it.id, it);
  }

  store.itemsList = markRaw(mergedList);
  store.itemsMap = markRaw(mergedMap);
}

export function removeXdOverlay(): void {
  if (baseItemsList && baseItemsMap) {
    store.itemsList = baseItemsList;
    store.itemsMap = baseItemsMap;
  }
}

/**
 * 异步初始化物品与词缀数据库
 */
export async function initData() {
  if (store.itemsList.length > 0) return;
  try {
    store.isLoading = true;
    const base = import.meta.env.BASE_URL || './';
    const prefix = base.endsWith('/') ? base : `${base}/`;
    const [itemsRes, pfxRes, keysRes, buffsRes, worldMetaRes, overlay] = await Promise.all([
      fetch(`${prefix}data/items.min.json`),
      fetch(`${prefix}data/prefixes.min.json`),
      fetch(`${prefix}data/item-keys.json`),
      fetch(`${prefix}data/buffs.min.json`).catch(() => null),
      fetch(`${prefix}data/world-meta.min.json`).catch(() => null),
      loadGameLocaleOverlay(getActiveLocale()),
    ]);
    const items: MinItem[] = await itemsRes.json();
    const prefixes: PrefixItem[] = await pfxRes.json();
    const itemKeys: Record<string, string> = await keysRes.json();
    let buffs: BuffItem[] = [];
    if (buffsRes && buffsRes.ok) {
      buffs = await buffsRes.json();
    }
    if (worldMetaRes && worldMetaRes.ok) {
      rawWorldMeta = markRaw(await worldMetaRes.json());
    }

    const kmap = new Map<number, string>();
    const revkmap = new Map<string, number>();
    for (const [idStr, key] of Object.entries(itemKeys)) {
      const id = parseInt(idStr);
      kmap.set(id, key);
      revkmap.set(key, id);
    }

    rawBaseItemsList = markRaw(items);
    rawPrefixesList = markRaw(prefixes);
    rawBuffsList = markRaw(buffs);
    store.itemKeysMap = markRaw(kmap);
    store.keyToIdMap = markRaw(revkmap);

    rebuildStoreFromOverlay(overlay);

    if (store.targetEdition === 'xindong') {
      await applyXdOverlay();
    }

    // 检查首次访问弹窗提醒（仅角色编辑模式下自动弹出）
    if (store.activeTool === 'plr') {
      try {
        const dismissed = localStorage.getItem('terraria_plr_editor_dismiss_backup_warning');
        if (!dismissed) {
          store.backupNoticeOpen = true;
        }
      } catch (e) {
        store.backupNoticeOpen = true;
      }
    }
  } catch (err: any) {
    reportError(
      err,
      {
        code: 'ASSET_LOAD',
        title: t('common.store.assetLoadTitle'),
        suggestion: t('common.store.assetLoadSuggestion'),
      },
      () => initData()
    );
  } finally {
    store.isLoading = false;
  }
}

/**
 * 按需加载世界元数据（旗帜、图鉴与 NPC 名称表）
 */
export async function ensureWorldMeta(): Promise<WorldMetaData | null> {
  if (store.worldMeta) return store.worldMeta;
  try {
    const base = import.meta.env.BASE_URL || './';
    const prefix = base.endsWith('/') ? base : `${base}/`;
    const [res, overlay] = await Promise.all([
      fetch(`${prefix}data/world-meta.min.json`),
      currentGameOverlay ? Promise.resolve(currentGameOverlay) : loadGameLocaleOverlay(getActiveLocale()),
    ]);
    if (res.ok) {
      const parsed = markRaw((await res.json()) as WorldMetaData);
      rawWorldMeta = parsed;
      store.worldMeta = buildLocalizedWorldMeta(parsed, overlay);
    }
  } catch {
    // 离线单文件模式下跳过
  }
  return store.worldMeta;
}

export async function ensureWorldMapPalette(): Promise<WldMapPalette | null> {
  if (store.worldMapPalette) return store.worldMapPalette;
  try {
    const base = import.meta.env.BASE_URL || './';
    const prefix = base.endsWith('/') ? base : `${base}/`;
    const [res, overlay] = await Promise.all([
      fetch(`${prefix}data/map-palette.min.json`),
      currentGameOverlay ? Promise.resolve(currentGameOverlay) : loadGameLocaleOverlay(getActiveLocale()),
    ]);
    if (res.ok) {
      const parsed = markRaw((await res.json()) as WldMapPalette);
      rawWorldMapPalette = parsed;
      store.worldMapPalette = buildLocalizedMapPalette(parsed, overlay);
    }
  } catch {
    // 离线单文件模式下跳过
  }
  return store.worldMapPalette;
}

let inflightLookupLoad: Promise<{ tshock: TShockRefBundle | null; ids: IdsRefBundle | null }> | null = null;

/**
 * 按需懒加载离线全局速查数据（TShock 指令/权限 + Terraria 物块/NPC ID）
 */
export async function ensureLookupData(): Promise<{
  tshock: TShockRefBundle | null;
  ids: IdsRefBundle | null;
}> {
  if (store.tshockRef && store.idsRef) {
    return { tshock: store.tshockRef, ids: store.idsRef };
  }
  if (inflightLookupLoad) return inflightLookupLoad;

  inflightLookupLoad = (async () => {
    const base = import.meta.env.BASE_URL || './';
    const prefix = base.endsWith('/') ? base : `${base}/`;
    const [tshockRes, idsRes] = await Promise.all([
      store.tshockRef ? Promise.resolve(null) : fetch(`${prefix}data/tshock-ref.min.json`).catch(() => null),
      store.idsRef ? Promise.resolve(null) : fetch(`${prefix}data/ids-ref.min.json`).catch(() => null),
    ]);
    if (tshockRes && tshockRes.ok) {
      const parsed = (await tshockRes.json().catch(() => null)) as TShockRefBundle | null;
      if (parsed && Array.isArray(parsed.commands) && Array.isArray(parsed.permissions)) {
        store.tshockRef = markRaw(parsed);
      }
    }
    if (idsRes && idsRes.ok) {
      const parsed = (await idsRes.json().catch(() => null)) as IdsRefBundle | null;
      if (parsed && Array.isArray(parsed.tiles) && Array.isArray(parsed.npcs)) {
        store.idsRef = markRaw(parsed);
      }
    }
    return { tshock: store.tshockRef, ids: store.idsRef };
  })();

  try {
    return await inflightLookupLoad;
  } finally {
    inflightLookupLoad = null;
  }
}
