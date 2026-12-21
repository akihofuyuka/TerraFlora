import { reactive, markRaw } from "vue";
import {
  type PlayerData,
  type ItemData,
  type EditionType,
  SUPPORTED_EDITIONS,
  SUPPORTED_VERSIONS,
  VERSION_GROUPS,
  ALL_VERSIONS,
  XINDONG_CURRENT_VERSION,
  findVersionInfo,
  resolveEditionTargetVersion,
  parsePlr,
  serializePlr,
  sanitizePlayerForVersion,
  createDefaultPlayer,
  unpackTempSlots,
  packTempSlots,
  isArmorSlotHidden,
  setArmorSlotHidden,
  unpackHiddenAccessories,
  packHiddenAccessories,
} from "./core/plr";
import { AppError, toAppError } from "./core/errors";
import {
  parseWldFile,
  buildConvertedWldBlob,
  isWldConvertibleVersion,
  type WldChest,
  type WldSign,
  type WldWorldData,
} from "./core/wld";
import type { WldMapPalette } from "./core/wldMapRenderer";

export {
  SUPPORTED_EDITIONS,
  SUPPORTED_VERSIONS,
  VERSION_GROUPS,
  ALL_VERSIONS,
  XINDONG_CURRENT_VERSION,
  findVersionInfo,
  resolveEditionTargetVersion,
};
import { decryptPlr, encryptPlr } from "./core/crypto";
import { serializeGameConfig, type ParsedGameConfig } from "./core/gameConfig";
import {
  serializeAchievementsBytes,
  type ParsedAchievementsFile,
} from "./core/achievements";
import { serializeServersDat, type ParsedServersFile } from "./core/serversDat";
import { serializeFavoritesJson, type ParsedFavoritesFile } from "./core/favoritesJson";
import { serializeInputProfiles, type ParsedInputProfiles } from "./core/inputProfiles";
import {
  writeAchievementsRawBytes,
  writeFavoritesText,
  writeGameConfigText,
  writeInputProfilesText,
  writeMobileLayoutText,
  writeServersRawBytes,
  type GameRootSource,
} from "./platform/gameRoot";
import { exportFile, formatExportToast } from "./platform/exportFile";
import { listSavesIn, saveBytesAs, writeNewSaveInDir, writeSaveBytes } from "./platform/saveStorage";
import { getActiveLocale, onLocaleChange, t, type LocaleCode } from "./i18n";
import {
  activeGameOverlay,
  loadGameLocaleOverlay,
  type GameLocaleOverlay,
} from "./i18n/gameData";

export type WeaponDamageClass = 'melee' | 'ranged' | 'magic' | 'summon';

export interface MinItem {
  id: number;
  name: string;
  en: string;
  zh?: string;
  py: string;
  pys: string;
  cat: string;
  stack: number;
  rarity: number;
  dmg?: WeaponDamageClass;
  sacrifice?: number;
}

export interface PrefixItem {
  id: number;
  name: string;
  en: string;
  zh?: string;
  type: string;
  isGod: boolean;
  godCat: string | null;
}

export interface BuffItem {
  id: number;
  key: string;
  name: string;
  en: string;
  zh?: string;
  tip: string;
  py: string;
  pys: string;
}

export interface WorldBannerMeta {
  b: number;
  n: number;
  i: number;
  name: string;
}

export interface WorldBestiaryMeta {
  k: string;
  n: number;
  name: string;
  t: "e" | "b" | "c" | "t";
  m: number;
  s: number;
}

export interface WorldMetaData {
  banners: WorldBannerMeta[];
  bestiary: WorldBestiaryMeta[];
  npcs: Record<string, string>;
}

export interface SelectedSlotInfo {
  slotType: "inventory" | "armor" | "armorVanity" | "armorDye" | "miscEquips" | "miscDyes" | "bank" | "bank2" | "bank3" | "bank4" | "tempSlot" | "refundSlot";
  index: number;
  item: ItemData;
  loadoutIdx?: number; // 0, 1, 2
}

export interface DragNavTarget {
  kind: "main-tab" | "inventory-sub" | "equipment-sub";
  tab: string;
}

export interface DragState {
  isDragging: boolean;
  sourceSlotType: SelectedSlotInfo["slotType"] | null;
  sourceIndex: number;
  sourceLoadoutIdx?: number;
  item: ItemData | null;
  x: number;
  y: number;
  isTouch: boolean;
  hoverTarget: {
    slotType: SelectedSlotInfo["slotType"];
    index: number;
    loadoutIdx?: number;
  } | null;
  hoverNavTarget: DragNavTarget | null;
}

export type ActiveTool = "plr" | "wld" | "pixelart" | "game" | "guide" | "about";

function detectInitialTool(): ActiveTool {
  if (typeof window === "undefined") return "plr";
  try {
    const params = new URLSearchParams(window.location.search);
    const toolParam = params.get("tool");
    const hash = window.location.hash;
    if (toolParam === "pixelart" || hash === "#pixelart") {
      return "pixelart";
    }
    if (
      toolParam === "wld" ||
      toolParam === "world" ||
      toolParam === "map-converter" ||
      hash === "#wld" ||
      hash === "#world" ||
      hash === "#map-converter"
    ) {
      return "wld";
    }
    if (toolParam === "game" || hash === "#game") {
      return "game";
    }
    if (toolParam === "guide" || hash === "#guide") {
      return "guide";
    }
  } catch {
    // ignore
  }
  return "plr";
}

export interface WorldTileUndoSnapshot {
  kind: "tombstones" | "purify" | "pixelart";
  prevTiles: Uint8Array | null;
  prevSigns?: WldSign[];
  removedSigns?: WldSign[];
  prevChests?: WldChest[];
  removedChests?: WldChest[];
  prevModified: boolean;
  expectedEditSeq: number;
  count: number;
}

export interface StoreState {
  activeTool: ActiveTool;
  player: PlayerData | null;
  fileName: string;
  plrSourcePath: string | null;
  plrTargetDir: string | null;
  isModified: boolean;
  activeTab: "inventory" | "equipment" | "character" | "research" | "buff" | "about";
  inventorySubTab: "main" | "piggy" | "safe" | "forge" | "void";
  equipmentSubTab: 0 | 1 | 2 | "misc";
  characterSubTab: "base" | "appearance" | "permanent" | "archive";
  loadoutTab: number; // 当前在装备页面查看的配置 (0, 1, 2)
  selectedSlot: SelectedSlotInfo | null;
  copiedBuff: { type: number; time: number } | null;
  dragState: DragState;
  targetEdition: EditionType;
  targetVersion: number;
  worldFile: File | null;
  worldSourcePath: string | null;
  worldData: WldWorldData | null;
  worldTargetEdition: EditionType;
  worldTargetVersion: number;
  worldActiveTab: "basic" | "environment" | "bosses" | "npcs" | "journey" | "containers" | "tools";
  worldModified: boolean;
  worldEditSeq: number;
  worldModifiedTiles: Uint8Array | null;
  worldTilesRevision: number;
  worldTileUndo: WorldTileUndoSnapshot | null;
  worldMeta: WorldMetaData | null;
  worldMapPalette: WldMapPalette | null;
  gameConfig: ParsedGameConfig | null;
  gameConfigVersion: number;
  gameConfigFileName: string;
  gameConfigSource: GameRootSource | null;
  gameConfigModified: boolean;
  gameLoadedSourceId: string | null;
  gameActiveSubTab: "settings" | "packs" | "achievements" | "servers" | "favorites" | "controls";
  achievements: ParsedAchievementsFile | null;
  achievementsVersion: number;
  achievementsFileName: string;
  achievementsSource: GameRootSource | null;
  achievementsModified: boolean;
  servers: ParsedServersFile | null;
  serversVersion: number;
  serversFileName: string;
  serversRelPath: string;
  serversSource: GameRootSource | null;
  serversModified: boolean;
  favorites: ParsedFavoritesFile | null;
  favoritesVersion: number;
  favoritesFileName: string;
  favoritesSource: GameRootSource | null;
  favoritesModified: boolean;
  inputProfiles: ParsedInputProfiles | null;
  inputProfilesVersion: number;
  inputProfilesFileName: string;
  inputProfilesSource: GameRootSource | null;
  inputProfilesModified: boolean;
  mobileLayoutKind: "virtualControls" | "interfaceProfiles";
  mobileLayoutText: string | null;
  mobileLayoutFileName: string;
  mobileLayoutSource: GameRootSource | null;
  mobileLayoutModified: boolean;
  itemPickerOpen: boolean;
  itemsList: MinItem[];
  itemsMap: Map<number, MinItem>;
  prefixesList: PrefixItem[];
  prefixesMap: Map<number, PrefixItem>;
  buffsList: BuffItem[];
  buffsMap: Map<number, BuffItem>;
  itemKeysMap: Map<number, string>;
  keyToIdMap: Map<string, number>;
  toastMessage: string | null;
  isLoading: boolean;
  backupNoticeOpen: boolean;
  errorModal: {
    error: AppError;
    onRetry?: () => void;
    extra?: Record<string, unknown>;
  } | null;
  unsavedConfirm: {
    message: string;
    onConfirm: () => void;
  } | null;
}

export const store = reactive<StoreState>({
  activeTool: detectInitialTool(),
  player: null,
  fileName: "character.plr",
  plrSourcePath: null,
  plrTargetDir: null,
  isModified: false,
  activeTab: "character",
  inventorySubTab: "main",
  equipmentSubTab: 0,
  characterSubTab: "base",
  loadoutTab: 0,
  selectedSlot: null,
  copiedBuff: null,
  dragState: {
    isDragging: false,
    sourceSlotType: null,
    sourceIndex: -1,
    sourceLoadoutIdx: 0,
    item: null,
    x: 0,
    y: 0,
    isTouch: false,
    hoverTarget: null,
    hoverNavTarget: null,
  },
  targetEdition: "relogic",
  targetVersion: 279,
  worldFile: null,
  worldSourcePath: null,
  worldData: null,
  worldTargetEdition: "relogic",
  worldTargetVersion: 329,
  worldActiveTab: "basic",
  worldModified: false,
  worldEditSeq: 0,
  worldModifiedTiles: null,
  worldTilesRevision: 0,
  worldTileUndo: null,
  worldMeta: null,
  worldMapPalette: null,
  gameConfig: null,
  gameConfigVersion: 0,
  gameConfigFileName: "config.json",
  gameConfigSource: null,
  gameConfigModified: false,
  gameLoadedSourceId: null,
  gameActiveSubTab: "settings",
  achievements: null,
  achievementsVersion: 0,
  achievementsFileName: "achievements.dat",
  achievementsSource: null,
  achievementsModified: false,
  servers: null,
  serversVersion: 0,
  serversFileName: "servers.dat",
  serversRelPath: "servers.dat",
  serversSource: null,
  serversModified: false,
  favorites: null,
  favoritesVersion: 0,
  favoritesFileName: "favorites.json",
  favoritesSource: null,
  favoritesModified: false,
  inputProfiles: null,
  inputProfilesVersion: 0,
  inputProfilesFileName: "input profiles.json",
  inputProfilesSource: null,
  inputProfilesModified: false,
  mobileLayoutKind: "virtualControls",
  mobileLayoutText: null,
  mobileLayoutFileName: "VirtualControls.json",
  mobileLayoutSource: null,
  mobileLayoutModified: false,
  itemPickerOpen: false,
  itemsList: [],
  itemsMap: new Map(),
  prefixesList: [],
  prefixesMap: new Map(),
  buffsList: [],
  buffsMap: new Map(),
  itemKeysMap: new Map(),
  keyToIdMap: new Map(),
  toastMessage: null,
  isLoading: false,
  backupNoticeOpen: false,
  errorModal: null,
  unsavedConfirm: null,
});

export function reportError(
  err: unknown,
  fallback: { code?: AppError['code']; title?: string; suggestion?: string; context?: Record<string, unknown> } = {},
  onRetry?: () => void
) {
  const appErr = toAppError(err, fallback);
  console.error('[TerraFlora]', appErr, appErr.cause ?? '');
  const extra: Record<string, unknown> = {
    hasPlayer: Boolean(store.player),
  };
  if (store.player) {
    extra.targetEdition = store.targetEdition;
    extra.targetVersion = store.targetVersion;
  }
  store.errorModal = {
    error: appErr,
    onRetry,
    extra,
  };
}

export function clearError() {
  store.errorModal = null;
}

let toastTimer: any = null;
export function showToast(msg: string, duration = 2500) {
  store.toastMessage = msg;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    store.toastMessage = null;
  }, duration);
}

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

function syncToolHash(tool: ActiveTool) {
  if (typeof window === 'undefined') return;
  try {
    let targetHash = '';
    if (tool === 'pixelart') {
      targetHash = '#pixelart';
    } else if (tool === 'wld') {
      targetHash = '#wld';
    } else if (tool === 'guide') {
      targetHash = '#guide';
    }
    if (window.location.hash !== targetHash) {
      history.replaceState(null, '', targetHash || window.location.pathname + window.location.search);
    }
  } catch {
    // ignore
  }
}

let lastNonAboutTool: Exclude<ActiveTool, 'about'> = (() => {
  const initial = detectInitialTool();
  return initial === 'about' ? 'plr' : initial;
})();

export function setActiveTool(tool: ActiveTool) {
  if (tool !== 'about') {
    lastNonAboutTool = tool;
  }
  store.activeTool = tool;
  if (tool === 'plr') {
    try {
      const dismissed = localStorage.getItem('terraria_plr_editor_dismiss_backup_warning');
      if (!dismissed) {
        store.backupNoticeOpen = true;
      }
    } catch {
      // ignore
    }
  }
  syncToolHash(tool);
}

export function leaveAboutTool() {
  setActiveTool(lastNonAboutTool);
}

export function confirmUnsavedLeave() {
  const fn = store.unsavedConfirm?.onConfirm;
  store.unsavedConfirm = null;
  fn?.();
}

export function cancelUnsavedLeave() {
  store.unsavedConfirm = null;
}

export function closeBackupNotice(dismissForever = false) {
  if (dismissForever) {
    try {
      localStorage.setItem('terraria_plr_editor_dismiss_backup_warning', 'true');
    } catch (e) {
      // ignore
    }
  }
  store.backupNoticeOpen = false;
}

/**
 * 读取并解析用户上传的 .plr 存档 (自动识别 Relogic 及心动版)
 */
export async function loadPlrFile(file: File, options?: { sourcePath?: string | null }) {
  try {
    store.isLoading = true;
    const buffer = new Uint8Array(await file.arrayBuffer());
    if (buffer.length >= 12) {
      const rawMagic = new TextDecoder().decode(buffer.subarray(4, 11));
      if ((rawMagic === 'relogic' || rawMagic === 'xindong') && buffer[11] === 2) {
        throw new AppError('FILE_FORMAT', t('common.store.wrongWldInPlrTitle'), {
          suggestion: t('common.store.wrongWldInPlrSuggestion'),
          context: { fileName: file.name, fileSize: file.size, rawMagic, fileType: buffer[11] },
        });
      }
    }
    const decrypted = await decryptPlr(buffer);
    const player = parsePlr(decrypted);

    store.player = player;
    store.fileName = file.name;
    store.plrSourcePath = options?.sourcePath ?? null;
    store.plrTargetDir = null;
    store.isModified = false;
    store.selectedSlot = null;
    const initLoadout = (player.currentLoadoutIndex || 0) as 0 | 1 | 2;
    store.loadoutTab = initLoadout;
    store.equipmentSubTab = initLoadout;

    // 根据识别到的魔数与版本号自动对齐当前服类型与版本
    const magicStr = new TextDecoder().decode(player.magic);
    const edition: EditionType = magicStr === "xindong" ? "xindong" : "relogic";
    store.targetEdition = edition;
    store.targetVersion = resolveEditionTargetVersion(edition, player.version, edition);
    if (store.targetEdition === 'xindong') {
      await applyXdOverlay();
    } else {
      removeXdOverlay();
    }

    showToast(
      t('common.store.loadedPlayerToast', {
        name: player.name,
        edition: t(store.targetEdition === 'xindong' ? 'common.edition.xindong' : 'common.edition.relogic'),
      })
    );
  } catch (err: any) {
    reportError(err, {
      code: 'FILE_FORMAT',
      title: t('common.store.parsePlrFailedTitle'),
      context: { fileName: file.name, fileSize: file.size },
    });
  } finally {
    store.isLoading = false;
  }
}

/**
 * 从零创建一个全新的空白角色 (默认经典模式、1.4.6 协议、标准初始工具)
 */
export async function createNewPlayer(
  name = "Player",
  edition: EditionType = "relogic",
  targetDir: string | null = null
) {
  try {
    const initVersion = resolveEditionTargetVersion(edition);
    const player = createDefaultPlayer(name, initVersion, edition);
    store.player = player;
    store.fileName = `${name}.plr`;
    store.plrSourcePath = null;
    store.plrTargetDir = targetDir;
    store.isModified = true;
    store.selectedSlot = null;
    store.loadoutTab = 0;
    store.equipmentSubTab = 0;
    store.targetEdition = edition;
    store.targetVersion = initVersion;
    store.activeTab = "character";
    if (edition === 'xindong') {
      await applyXdOverlay();
    } else {
      removeXdOverlay();
    }
    showToast(
      t('common.store.createdPlayerToast', {
        name,
        edition: t(edition === 'xindong' ? 'common.edition.xindong' : 'common.edition.relogic'),
      })
    );
  } catch (err) {
    reportError(err, { code: 'ASSET_LOAD', title: t('common.store.initPlayerFailedTitle') });
  }
}

/**
 * 切换目标服务器类型 (国际服 relogic vs 国服 xindong)
 */
export async function setTargetEdition(edition: EditionType) {
  if (!store.player) return;
  try {
    const prevMagic = new TextDecoder().decode(store.player.magic);
    const prevEdition: EditionType | "unknown" =
      prevMagic === "xindong" ? "xindong" : prevMagic === "relogic" ? "relogic" : "unknown";
    store.targetEdition = edition;
    store.player.magic = new TextEncoder().encode(edition);
    store.isModified = true;
    if (edition === 'xindong') {
      const nextVer = resolveEditionTargetVersion('xindong', store.targetVersion, prevEdition);
      store.targetVersion = nextVer;
      store.player.version = nextVer;
      await applyXdOverlay();
    } else {
      removeXdOverlay();
    }
    const vInfo = findVersionInfo(store.targetVersion);
    const name =
      edition === "xindong"
        ? t('common.store.editionXdFull', { gameVersion: vInfo.gameVersion })
        : t('common.store.editionRelogicFull');
    showToast(t('common.store.switchedEditionToast', { name }));
  } catch (err) {
    reportError(err, { code: 'ASSET_LOAD', title: t('common.store.switchEditionFailedTitle') });
  }
}

/**
 * 切换目标游戏版本号 (v329, v279, v248, v230, v194 等)
 */
export function setTargetVersion(version: number) {
  if (!store.player) return;
  const num = Math.max(1, version || 1);
  store.targetVersion = num;
  store.player.version = num;
  store.isModified = true;
  const vInfo = findVersionInfo(num);
  showToast(t('common.store.switchedVersionToast', { label: vInfo.label }));
}

const basenameOf = (path: string) => path.split(/[\\/]/).pop() || path;

async function buildEncryptedPlr(): Promise<{
  bytes: Uint8Array;
  defaultName: string;
  removedItems: number;
}> {
  const player = store.player!;
  const { player: exportPlayer, removedItems } = sanitizePlayerForVersion(
    player,
    store.targetVersion,
    store.targetEdition
  );
  const serialized = serializePlr(exportPlayer, store.targetVersion, store.targetEdition);
  try {
    const verified = parsePlr(serialized);
    if (!verified.name && player.name) {
      throw new Error(t('common.store.verifyNameError'));
    }
  } catch (verifyErr) {
    throw new AppError('EXPORT_VERIFY', t('common.store.exportVerifyTitle'), {
      suggestion: t('common.store.exportVerifySuggestion'),
      context: { fileName: store.fileName, targetVersion: store.targetVersion, targetEdition: store.targetEdition },
      cause: verifyErr,
    });
  }
  const bytes = await encryptPlr(serialized);
  const defaultName = store.fileName || `${player.name || 'character'}.plr`;
  return { bytes, defaultName, removedItems };
}

/**
 * 序列化、加密并触发浏览器下载 .plr 存档
 */
export async function exportPlrFile() {
  if (!store.player) {
    showToast(t('common.store.noPlayerLoaded'));
    return;
  }
  try {
    store.isLoading = true;
    const { bytes, defaultName, removedItems } = await buildEncryptedPlr();

    const blob = new Blob([bytes as any], { type: "application/octet-stream" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = defaultName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    store.isModified = false;
    const cleanTip =
      removedItems > 0 ? t('common.store.cleanedIncompatibleItems', { count: removedItems }) : '';
    showToast(
      t('common.store.exportedPlrToast', { name: a.download, cleanTip }),
      removedItems > 0 ? 4000 : 2500
    );
  } catch (err: any) {
    reportError(err, {
      code: 'EXPORT_VERIFY',
      title: t('common.store.exportPlrFailedTitle'),
      context: { fileName: store.fileName },
    });
  } finally {
    store.isLoading = false;
  }
}

async function resolveNewPlayerFileName(
  targetDir: string,
  playerName: string,
  fallbackName: string
): Promise<string> {
  const cleanedName = playerName.trim().replace(/[\\/:*?"<>|]+/g, '_');
  const rawBase = cleanedName || fallbackName.trim().replace(/[\\/:*?"<>|]+/g, '_') || 'Player';
  const stem = rawBase.replace(/\.plr$/i, '') || 'Player';

  const existingNames = new Set<string>();
  try {
    const entries = await listSavesIn(targetDir, 'player');
    for (const entry of entries) {
      existingNames.add(entry.name.toLowerCase());
    }
  } catch {
  }

  const primary = `${stem}.plr`;
  if (!existingNames.has(primary.toLowerCase())) {
    return primary;
  }
  for (let i = 1; i <= 999; i++) {
    const candidate = `${stem} (${i}).plr`;
    if (!existingNames.has(candidate.toLowerCase())) {
      return candidate;
    }
  }
  return primary;
}

/**
 * 桌面端原位写回 .plr 存档（写前自动生成独立 .terraflora.bak 备份；无来源路径时走另存为）
 */
export async function savePlrToDisk() {
  if (!store.player) {
    showToast(t('common.store.noPlayerLoaded'));
    return;
  }
  if (!store.plrSourcePath) {
    if (!store.plrTargetDir) {
      return savePlrAs();
    }
    try {
      store.isLoading = true;
      const { bytes, defaultName, removedItems } = await buildEncryptedPlr();
      const targetName = await resolveNewPlayerFileName(
        store.plrTargetDir,
        store.player.name,
        store.fileName || defaultName
      );
      const res = await writeNewSaveInDir(store.plrTargetDir, targetName, bytes, 'player');
      store.plrSourcePath = res.path;
      store.fileName = basenameOf(res.path) || targetName;
      store.plrTargetDir = null;
      store.isModified = false;
      window.dispatchEvent(new CustomEvent('terraflora-refresh-library'));
      const cleanTip =
        removedItems > 0 ? t('common.store.cleanedIncompatibleItems', { count: removedItems }) : '';
      showToast(
        t('common.store.savedPlrToDirToast', { name: store.fileName, cleanTip }),
        removedItems > 0 ? 4000 : 3000
      );
    } catch (err: any) {
      reportError(err, {
        code: 'EXPORT_VERIFY',
        title: t('common.store.saveNewPlrFailedTitle'),
        context: { fileName: store.fileName, targetDir: store.plrTargetDir },
      });
    } finally {
      store.isLoading = false;
    }
    return;
  }
  try {
    store.isLoading = true;
    const { bytes, defaultName, removedItems } = await buildEncryptedPlr();
    const res = await writeSaveBytes(store.plrSourcePath, bytes, { backup: true });
    store.isModified = false;

    const name = basenameOf(res.path) || defaultName;
    const backupTip = res.backupPath
      ? t('common.store.autoBackupNote', { name: basenameOf(res.backupPath) })
      : '';
    const cleanTip =
      removedItems > 0 ? t('common.store.cleanedIncompatibleItems', { count: removedItems }) : '';
    showToast(
      t('common.store.savedWriteBackToast', { name, backupTip, cleanTip }),
      removedItems > 0 ? 4000 : 3000
    );
  } catch (err: any) {
    reportError(err, {
      code: 'EXPORT_VERIFY',
      title: t('common.store.writeBackPlrFailedTitle'),
      context: { fileName: store.fileName, sourcePath: store.plrSourcePath },
    });
  } finally {
    store.isLoading = false;
  }
}

/**
 * 桌面端另存为 .plr 存档并绑定新的来源路径
 */
export async function savePlrAs() {
  if (!store.player) {
    showToast(t('common.store.noPlayerLoaded'));
    return;
  }
  try {
    store.isLoading = true;
    const { bytes, defaultName, removedItems } = await buildEncryptedPlr();
    const res = await saveBytesAs(defaultName, bytes, 'player');
    if (!res) return;

    store.plrSourcePath = res.path;
    store.fileName = basenameOf(res.path);
    store.isModified = false;

    const backupTip = res.backupPath
      ? t('common.store.originalBackupNote', { name: basenameOf(res.backupPath) })
      : '';
    const cleanTip =
      removedItems > 0 ? t('common.store.cleanedIncompatibleItems', { count: removedItems }) : '';
    showToast(
      t('common.store.savedAsToast', { name: store.fileName, backupTip, cleanTip }),
      removedItems > 0 ? 4000 : 3000
    );
  } catch (err: any) {
    reportError(err, {
      code: 'EXPORT_VERIFY',
      title: t('common.store.saveAsPlrFailedTitle'),
      context: { fileName: store.fileName },
    });
  } finally {
    store.isLoading = false;
  }
}

/**
 * 关闭当前已载入的角色存档，回到迎宾导入页
 */
export function closePlrFile() {
  store.player = null;
  store.fileName = 'character.plr';
  store.plrSourcePath = null;
  store.plrTargetDir = null;
  store.isModified = false;
  store.selectedSlot = null;
  store.itemPickerOpen = false;
  store.loadoutTab = 0;
  store.equipmentSubTab = 0;
  store.activeTab = 'character';
  store.inventorySubTab = 'main';
  store.characterSubTab = 'base';
  removeXdOverlay();
}

export function requestClosePlrFile() {
  if (!store.isModified) {
    closePlrFile();
    return;
  }
  store.unsavedConfirm = {
    message: t('common.store.unsavedPlrConfirm'),
    onConfirm: closePlrFile,
  };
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

let worldLoadSeq = 0;

export async function loadWldFile(file: File, options?: { sourcePath?: string | null }) {
  const seq = ++worldLoadSeq;
  try {
    store.isLoading = true;
    const [data] = await Promise.all([parseWldFile(file), ensureWorldMeta()]);
    if (seq !== worldLoadSeq) return;

    store.worldFile = markRaw(file);
    store.worldSourcePath = options?.sourcePath ?? null;
    store.worldData = data;
    const wEdition: EditionType = data.edition === 'xindong' ? 'xindong' : 'relogic';
    store.worldTargetEdition = wEdition;
    store.worldTargetVersion = resolveEditionTargetVersion(
      wEdition,
      data.version > 0 ? data.version : undefined,
      data.edition
    );
    store.worldActiveTab = 'basic';
    store.worldModified = false;
    store.worldEditSeq = 0;
    store.worldModifiedTiles = null;
    store.worldTilesRevision = 0;
    store.worldTileUndo = null;

    const editionLabel =
      data.edition === 'xindong'
        ? t('common.edition.xindong')
        : data.edition === 'relogic'
          ? t('common.edition.relogic')
          : t('common.status.unknown');
    if (!data.canEditProperties) {
      showToast(
        t('common.store.loadedWldCompatToast', {
          name: data.worldName || file.name,
          edition: editionLabel,
        }),
        3500
      );
    } else {
      showToast(
        t('common.store.loadedWldToast', {
          name: data.worldName || file.name,
          edition: editionLabel,
        })
      );
    }
  } catch (err: any) {
    if (seq === worldLoadSeq) {
      reportError(err, {
        code: 'FILE_FORMAT',
        title: t('common.store.parseWldFailedTitle'),
        context: { fileName: file.name, fileSize: file.size },
      });
    }
  } finally {
    if (seq === worldLoadSeq) {
      store.isLoading = false;
    }
  }
}

/**
 * 切换 .wld 目标发行版签名 (relogic <-> xindong)
 */
export function setWorldTargetEdition(edition: EditionType) {
  if (!store.worldData) return;
  store.worldTargetEdition = edition;
  if (edition === 'xindong') {
    const nextVer = resolveEditionTargetVersion(
      'xindong',
      store.worldData.version,
      store.worldData.edition
    );
    if (
      store.worldTargetVersion !== nextVer &&
      store.worldData.canEditProperties &&
      isWldConvertibleVersion(store.worldData.version)
    ) {
      store.worldTargetVersion = nextVer;
    }
  }
  if (
    store.worldData.edition !== edition ||
    store.worldTargetVersion !== store.worldData.version
  ) {
    store.worldModified = true;
    store.worldEditSeq++;
  }
  const info = findVersionInfo(store.worldTargetVersion);
  const name =
    edition === 'xindong'
      ? t('common.store.editionXdFull', { gameVersion: info.gameVersion })
      : t('common.store.editionRelogicFull');
  showToast(t('common.store.switchedWldEditionToast', { name }));
}

export function setWorldTargetVersion(version: number) {
  if (!store.worldData) return;
  store.worldTargetVersion = version;
  if (store.worldData.version !== version) {
    store.worldModified = true;
    store.worldEditSeq++;
  }
  const info = findVersionInfo(version);
  const label = info ? `Terraria ${info.gameVersion} (v${version})` : `v${version}`;
  showToast(t('common.store.switchedWldVersionToast', { label }));
}

export function markWorldModified() {
  if (!store.worldData) return;
  store.worldModified = true;
  store.worldEditSeq++;
}

export function setWorldModifiedTiles(bytes: Uint8Array | null, markModified = true) {
  store.worldModifiedTiles = bytes ? markRaw(bytes) : null;
  store.worldTilesRevision++;
  if (markModified && store.worldData) {
    store.worldModified = true;
    store.worldEditSeq++;
    store.worldTileUndo = null;
  }
}

export function applyWorldTileEditWithUndo(
  bytes: Uint8Array,
  undo: Omit<WorldTileUndoSnapshot, "expectedEditSeq">
) {
  setWorldModifiedTiles(bytes, true);
  store.worldTileUndo = markRaw({
    ...undo,
    prevTiles: undo.prevTiles ? markRaw(undo.prevTiles) : null,
    expectedEditSeq: store.worldEditSeq,
  });
}

export function undoWorldTileEdit(): WorldTileUndoSnapshot | null {
  const snap = store.worldTileUndo;
  if (!snap || !store.worldData) return null;
  if (snap.kind === "tombstones") {
    if (store.worldEditSeq === snap.expectedEditSeq && snap.prevSigns) {
      store.worldData.signs = snap.prevSigns;
    } else if (snap.removedSigns && snap.removedSigns.length > 0) {
      store.worldData.signs = [...store.worldData.signs, ...snap.removedSigns];
    }
  } else if (snap.kind === "pixelart") {
    if (store.worldEditSeq === snap.expectedEditSeq) {
      if (snap.prevSigns) {
        store.worldData.signs = snap.prevSigns;
      }
      if (snap.prevChests && store.worldData.chests) {
        store.worldData.chests.chests = snap.prevChests;
      }
    } else {
      if (snap.removedSigns && snap.removedSigns.length > 0) {
        store.worldData.signs = [...store.worldData.signs, ...snap.removedSigns];
      }
      if (snap.removedChests && snap.removedChests.length > 0 && store.worldData.chests) {
        store.worldData.chests.chests = [...store.worldData.chests.chests, ...snap.removedChests];
      }
    }
  }
  setWorldModifiedTiles(snap.prevTiles, false);
  if (store.worldEditSeq === snap.expectedEditSeq) {
    store.worldModified = snap.prevModified;
  } else {
    store.worldModified = true;
    store.worldEditSeq++;
  }
  store.worldTileUndo = null;
  return snap;
}

async function buildExportedWld() {
  const { blob, report } = await buildConvertedWldBlob(
    store.worldFile!,
    store.worldData!,
    store.worldTargetEdition,
    store.worldTargetVersion,
    store.worldModifiedTiles
  );
  const rawName = store.worldData!.fileName || 'world.wld';
  const outName = rawName.toLowerCase().endsWith('.wld') ? rawName : `${rawName}.wld`;
  return { blob, report, outName };
}

function showWldResultToast(actionText: string, outName: string, report: Awaited<ReturnType<typeof buildConvertedWldBlob>>['report'], backupPath?: string | null) {
  const editionLabel = t(store.worldTargetEdition === 'xindong' ? 'common.edition.xindong' : 'common.edition.relogic');
  const targetInfo = findVersionInfo(store.worldTargetVersion);
  const verLabel = targetInfo ? targetInfo.gameVersion : `v${store.worldTargetVersion}`;
  const backupTip = backupPath
    ? t('common.store.autoBackupNote', { name: basenameOf(backupPath) })
    : '';

  if (report) {
    const cleaned: string[] = [];
    if (report.tilesCleared > 0) cleaned.push(t('common.store.wldCleanedTiles', { count: report.tilesCleared }));
    if (report.wallsCleared > 0) cleaned.push(t('common.store.wldCleanedWalls', { count: report.wallsCleared }));
    if (report.orphanChestsRemoved > 0) cleaned.push(t('common.store.wldCleanedChests', { count: report.orphanChestsRemoved }));
    if (report.chestItemsCleared > 0) cleaned.push(t('common.store.wldCleanedChestItems', { count: report.chestItemsCleared }));
    if (report.chestPrefixesReset > 0) cleaned.push(t('common.store.wldCleanedPrefixes', { count: report.chestPrefixesReset }));
    if (report.tileEntitiesRemoved > 0) cleaned.push(t('common.store.wldCleanedEntities', { count: report.tileEntitiesRemoved }));
    if (report.tileEntityItemsCleared > 0) cleaned.push(t('common.store.wldCleanedEntityItems', { count: report.tileEntityItemsCleared }));
    if (report.npcsRemoved + report.mobsRemoved > 0) {
      cleaned.push(t('common.store.wldCleanedNpcs', { count: report.npcsRemoved + report.mobsRemoved }));
    }
    const cleanTip =
      cleaned.length > 0
        ? t('common.store.wldCleanedNote', { summary: cleaned.join(t('common.store.wldCleanedJoiner')) })
        : '';
    showToast(
      t('common.store.wldResultToast', {
        action: actionText,
        name: outName,
        edition: editionLabel,
        version: verLabel,
        backupTip,
        cleanTip,
      }),
      cleaned.length > 0 ? 4500 : 3000
    );
  } else {
    showToast(
      t('common.store.wldResultToast', {
        action: actionText,
        name: outName,
        edition: editionLabel,
        version: verLabel,
        backupTip,
        cleanTip: '',
      }),
      3000
    );
  }
}

/**
 * 导出修改或跨版本转换后的 .wld 地图文件
 */
export async function exportWldFile() {
  if (!store.worldFile || !store.worldData) {
    showToast(t('common.store.noWldLoaded'));
    return;
  }
  const startSeq = store.worldEditSeq;
  try {
    store.isLoading = true;
    const { blob, report, outName } = await buildExportedWld();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = outName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);

    if (store.worldEditSeq === startSeq) {
      store.worldModified = false;
      store.worldEditSeq++;
    }
    showWldResultToast(
      t(report ? 'common.store.wldActionExported' : 'common.store.wldActionGenerated'),
      outName,
      report
    );
  } catch (err: any) {
    reportError(err, {
      code: 'EXPORT_VERIFY',
      title: t('common.store.exportWldFailedTitle'),
      context: { fileName: store.worldData.fileName },
    });
  } finally {
    store.isLoading = false;
  }
}

/**
 * 桌面端原位写回 .wld 地图存档（写前自动生成独立 .terraflora.bak 备份；无来源路径时走另存为）
 */
export async function saveWldToDisk() {
  if (!store.worldFile || !store.worldData) {
    showToast(t('common.store.noWldLoaded'));
    return;
  }
  if (!store.worldSourcePath) {
    return saveWldAs();
  }
  const startSeq = store.worldEditSeq;
  try {
    store.isLoading = true;
    const { blob, report, outName } = await buildExportedWld();
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const res = await writeSaveBytes(store.worldSourcePath, bytes, { backup: true });
    // 保持原 worldFile/worldData 偏移引用不变，避免二次编辑时 section 偏移错乱
    if (store.worldEditSeq === startSeq) {
      store.worldModified = false;
      store.worldEditSeq++;
    }
    showWldResultToast(
      t('common.store.wldActionWritten'),
      basenameOf(res.path) || outName,
      report,
      res.backupPath
    );
  } catch (err: any) {
    reportError(err, {
      code: 'EXPORT_VERIFY',
      title: t('common.store.writeBackWldFailedTitle'),
      context: { fileName: store.worldData.fileName, sourcePath: store.worldSourcePath },
    });
  } finally {
    store.isLoading = false;
  }
}

/**
 * 桌面端另存为 .wld 地图存档并绑定新的来源路径
 */
export async function saveWldAs() {
  if (!store.worldFile || !store.worldData) {
    showToast(t('common.store.noWldLoaded'));
    return;
  }
  const startSeq = store.worldEditSeq;
  try {
    store.isLoading = true;
    const { blob, report, outName } = await buildExportedWld();
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const res = await saveBytesAs(outName, bytes, 'world');
    if (!res) return;
    store.worldSourcePath = res.path;
    if (store.worldEditSeq === startSeq) {
      store.worldModified = false;
      store.worldEditSeq++;
    }
    showWldResultToast(t('common.store.wldActionSaved'), basenameOf(res.path), report, res.backupPath);
  } catch (err: any) {
    reportError(err, {
      code: 'EXPORT_VERIFY',
      title: t('common.store.saveAsWldFailedTitle'),
      context: { fileName: store.worldData.fileName },
    });
  } finally {
    store.isLoading = false;
  }
}

/**
 * 关闭当前已载入的地图存档，回到迎宾导入页
 */
export function closeWldFile() {
  store.worldFile = null;
  store.worldSourcePath = null;
  store.worldData = null;
  store.worldTargetVersion = 329;
  store.worldModified = false;
  store.worldEditSeq = 0;
  store.worldModifiedTiles = null;
  store.worldTilesRevision = 0;
  store.worldTileUndo = null;
  store.worldActiveTab = 'basic';
}

export function requestCloseWldFile() {
  if (!store.worldModified) {
    closeWldFile();
    return;
  }
  store.unsavedConfirm = {
    message: t('common.store.unsavedWldConfirm'),
    onConfirm: closeWldFile,
  };
}

/**
 * 获取指定装备配置 (0, 1, 2) 的防具/饰品数组 (20 格)
 */
export function getLoadoutArmor(loadoutIdx: number): ItemData[] {
  if (!store.player) return [];
  if (loadoutIdx === store.player.currentLoadoutIndex) {
    return store.player.armor;
  }
  const ld = store.player.loadouts[loadoutIdx];
  return ld ? ld.armor : [];
}

/**
 * 获取指定装备配置 (0, 1, 2) 的染料数组 (10 格)
 */
export function getLoadoutDye(loadoutIdx: number): ItemData[] {
  if (!store.player) return [];
  if (loadoutIdx === store.player.currentLoadoutIndex) {
    return store.player.dye;
  }
  const ld = store.player.loadouts[loadoutIdx];
  return ld ? ld.dye : [];
}

/**
 * 将指定配置设为当前游戏内生效配置 (与游戏内 Swap 完全对齐)
 */
export function setActiveLoadout(targetIdx: number) {
  if (!store.player || targetIdx === store.player.currentLoadoutIndex || targetIdx < 0 || targetIdx > 2) return;
  const currentIdx = store.player.currentLoadoutIndex;

  // 1. 将当前生效的 armor/dye 存入当前 loadouts[currentIdx]
  const curLoadout = store.player.loadouts[currentIdx];
  if (curLoadout) {
    for (let i = 0; i < 20; i++) {
      const temp = curLoadout.armor[i];
      curLoadout.armor[i] = store.player.armor[i];
      store.player.armor[i] = temp;
    }
    for (let i = 0; i < 10; i++) {
      const temp = curLoadout.dye[i];
      curLoadout.dye[i] = store.player.dye[i];
      store.player.dye[i] = temp;
    }
  }

  // 2. 将目标 loadouts[targetIdx] 换入 store.player.armor / dye
  const tgtLoadout = store.player.loadouts[targetIdx];
  if (tgtLoadout) {
    for (let i = 0; i < 20; i++) {
      const temp = tgtLoadout.armor[i];
      tgtLoadout.armor[i] = store.player.armor[i];
      store.player.armor[i] = temp;
    }
    for (let i = 0; i < 10; i++) {
      const temp = tgtLoadout.dye[i];
      tgtLoadout.dye[i] = store.player.dye[i];
      store.player.dye[i] = temp;
    }
  }

  store.player.currentLoadoutIndex = targetIdx;
  setEquipmentSubTab(targetIdx as 0 | 1 | 2);

  // 同步 hideVisibleAccessory 位掩码：与游戏 TrySwitchingLoadout 中两次 EquipmentLoadout.Swap 一致
  const activeHide = unpackHiddenAccessories(store.player.hideVisual1 ?? 0, store.player.hideVisual2 ?? 0);
  if (curLoadout?.hide) {
    for (let i = 0; i < 10; i++) {
      const temp = curLoadout.hide[i] ?? false;
      curLoadout.hide[i] = activeHide[i];
      activeHide[i] = temp;
    }
  }
  if (tgtLoadout?.hide) {
    for (let i = 0; i < 10; i++) {
      const temp = tgtLoadout.hide[i] ?? false;
      tgtLoadout.hide[i] = activeHide[i];
      activeHide[i] = temp;
    }
  }
  const packedHide = packHiddenAccessories(activeHide);
  store.player.hideVisual1 = packedHide.hideVisual1;
  store.player.hideVisual2 = packedHide.hideVisual2;

  store.isModified = true;
  store.selectedSlot = null;
  showToast(t('common.store.switchedLoadoutToast', { index: targetIdx + 1 }));
}

/**
 * 检查指定配装下的槽位外观是否隐藏
 * - 当前生效配装：hideVisibleAccessory 已随存档写入 hideVisual1 / hideVisual2，是唯一权威来源
 *   （loadouts[current].hide 在游戏内切换配装后可能是旧值）
 * - 未生效配装：使用各自 loadout.hide 中保存的状态
 */
export function isSlotHidden(loadoutIdx: number, slotIdx: number): boolean {
  if (!store.player) return false;
  if (loadoutIdx === (store.player.currentLoadoutIndex ?? 0)) {
    return isArmorSlotHidden(store.player.hideVisual1 ?? 0, store.player.hideVisual2 ?? 0, slotIdx);
  }
  return Boolean(store.player.loadouts?.[loadoutIdx]?.hide?.[slotIdx]);
}

/**
 * 切换指定配装下的槽位外观隐藏状态
 * 当前生效配装仅改动 player.hideVisibleAccessory（与游戏内点击眼睛按钮一致）
 */
export function toggleSlotVisibility(loadoutIdx: number, slotIdx: number) {
  if (!store.player) return;

  if (loadoutIdx === (store.player.currentLoadoutIndex ?? 0)) {
    const nextVal = !isArmorSlotHidden(store.player.hideVisual1 ?? 0, store.player.hideVisual2 ?? 0, slotIdx);
    setArmorSlotHidden(store.player, slotIdx, nextVal);
    store.isModified = true;
    return;
  }

  if (!store.player.loadouts) store.player.loadouts = [];
  while (store.player.loadouts.length <= loadoutIdx) {
    store.player.loadouts.push({
      armor: Array.from({ length: 20 }, () => ({ id: 0, stack: 0, prefix: 0 })),
      dye: Array.from({ length: 10 }, () => ({ id: 0, stack: 0, prefix: 0 })),
      hide: Array(10).fill(false),
    });
  }

  const ld = store.player.loadouts[loadoutIdx];
  if (!ld.hide) ld.hide = Array(10).fill(false);
  ld.hide[slotIdx] = !ld.hide[slotIdx];

  store.isModified = true;
}

/**
 * 检查特殊装备 (宠物/坐骑/矿车等) 是否隐藏
 */
export function isMiscHidden(miscIdx: number): boolean {
  if (!store.player || store.player.hideMisc === undefined) return false;
  return ((store.player.hideMisc >> miscIdx) & 1) === 1;
}

/**
 * 切换特殊装备隐藏状态
 */
export function toggleMiscVisibility(miscIdx: number) {
  if (!store.player) return;
  if (store.player.hideMisc === undefined) store.player.hideMisc = 0;
  store.player.hideMisc ^= (1 << miscIdx);
  store.isModified = true;
}

/**
 * 获取对应类型的物品槽数组引用
 */
export function getSlotArray(slotType: SelectedSlotInfo["slotType"], loadoutIdx = store.loadoutTab): ItemData[] {
  if (!store.player) return [];
  switch (slotType) {
    case "inventory": return store.player.inventory;
    case "armor": return getLoadoutArmor(loadoutIdx).slice(0, 10);
    case "armorVanity": return getLoadoutArmor(loadoutIdx).slice(10, 20);
    case "armorDye": return getLoadoutDye(loadoutIdx);
    case "miscEquips": return store.player.miscEquips;
    case "miscDyes": return store.player.miscDyes;
    case "bank": return store.player.bank;
    case "bank2": return store.player.bank2;
    case "bank3": return store.player.bank3;
    case "bank4": return store.player.bank4;
    case "tempSlot": return unpackTempSlots(store.player.tempBitmask, store.player.tempItems);
    case "refundSlot": return store.player.refunds;
    default: return [];
  }
}

/**
 * 获取对应槽位的真实底层数组引用及其真实下标 (支持 armorVanity 偏移及稀疏 tempSlot 同步)
 */
export function getTargetItemRef(slotType: SelectedSlotInfo["slotType"], index: number, loadoutIdx = store.loadoutTab): { arr: ItemData[]; realIdx: number; commit?: () => void } | null {
  if (!store.player) return null;
  if (slotType === "armor") {
    const arr = getLoadoutArmor(loadoutIdx);
    return { arr, realIdx: index };
  }
  if (slotType === "armorVanity") {
    const arr = getLoadoutArmor(loadoutIdx);
    return { arr, realIdx: index + 10 };
  }
  if (slotType === "armorDye") {
    const arr = getLoadoutDye(loadoutIdx);
    return { arr, realIdx: index };
  }
  if (slotType === "tempSlot") {
    const player = store.player;
    const slots = unpackTempSlots(player.tempBitmask, player.tempItems);
    return {
      arr: slots,
      realIdx: index,
      commit: () => {
        const packed = packTempSlots(slots);
        player.tempBitmask = packed.tempBitmask;
        player.tempItems = packed.tempItems;
      },
    };
  }
  const arr = getSlotArray(slotType, loadoutIdx);
  return { arr, realIdx: index };
}

function supportsFavorited(slotType: SelectedSlotInfo["slotType"]): boolean {
  if (slotType === "inventory" || slotType === "bank4") return true;
  // 1.4.6 (协议 >= 322) 起防具/时装/染料槽也支持序列化 favorited
  if (
    store.targetVersion >= 322 &&
    (slotType === "armor" || slotType === "armorVanity" || slotType === "armorDye")
  ) {
    return true;
  }
  return false;
}

function normalizeItemForSlot(item: ItemData, slotType: SelectedSlotInfo["slotType"]): ItemData {
  const copy: ItemData = { ...item };
  if (!supportsFavorited(slotType)) {
    delete copy.favorited;
  }
  return copy;
}

/**
 * 复制单个 Buff 槽位到全局剪贴板（跨角色保留）
 */
export function copyBuffSlot(buff: { type: number; time: number }) {
  store.copiedBuff = { type: buff.type, time: buff.time };
}

/**
 * 清空全局 Buff 剪贴板
 */
export function clearCopiedBuff() {
  store.copiedBuff = null;
}

/**
 * 切换装备页面当前查看的子标签（配置 1/2/3 或 特殊装备）
 */
export function setEquipmentSubTab(tab: 0 | 1 | 2 | "misc") {
  store.equipmentSubTab = tab;
  if (typeof tab === "number") {
    store.loadoutTab = tab;
  }
}

/**
 * 执行两个槽位间的数据互换/移动
 */
export function swapSlots(
  srcType: SelectedSlotInfo["slotType"],
  srcIndex: number,
  srcLoadoutIdx: number,
  tgtType: SelectedSlotInfo["slotType"],
  tgtIndex: number,
  tgtLoadoutIdx: number
) {
  const srcRef = getTargetItemRef(srcType, srcIndex, srcLoadoutIdx);
  const tgtRef =
    srcType === "tempSlot" && tgtType === "tempSlot" && srcRef
      ? { arr: srcRef.arr, realIdx: tgtIndex, commit: srcRef.commit }
      : getTargetItemRef(tgtType, tgtIndex, tgtLoadoutIdx);

  if (!srcRef || !tgtRef || !srcRef.arr[srcRef.realIdx] || !tgtRef.arr[tgtRef.realIdx]) return false;

  const srcItem = srcRef.arr[srcRef.realIdx];
  const tgtItem = tgtRef.arr[tgtRef.realIdx];
  srcRef.arr[srcRef.realIdx] = normalizeItemForSlot(tgtItem, srcType);
  tgtRef.arr[tgtRef.realIdx] = normalizeItemForSlot(srcItem, tgtType);

  srcRef.commit?.();
  if (tgtRef !== srcRef && tgtRef.commit !== srcRef.commit) {
    tgtRef.commit?.();
  }

  store.isModified = true;
  return true;
}

export type InventorySubTab = StoreState["inventorySubTab"];

const INVENTORY_BAG_SLOT_MAP: Record<InventorySubTab, { slotType: SelectedSlotInfo["slotType"]; labelKey: string }> = {
  main: { slotType: "inventory", labelKey: "player.inventory.tabMain" },
  piggy: { slotType: "bank", labelKey: "player.inventory.tabPiggy" },
  safe: { slotType: "bank2", labelKey: "player.inventory.tabSafe" },
  forge: { slotType: "bank3", labelKey: "player.inventory.tabForge" },
  void: { slotType: "bank4", labelKey: "player.inventory.tabVoid" },
};

/**
 * 将正在拖拽（或指定的）物品移动到目标背包/仓库的第一个空格子
 */
export function moveSlotToInventoryBag(
  srcType: SelectedSlotInfo["slotType"],
  srcIndex: number,
  srcLoadoutIdx: number,
  targetBag: InventorySubTab
): boolean {
  if (!store.player) return false;
  const targetMeta = INVENTORY_BAG_SLOT_MAP[targetBag];
  const targetSlotType = targetMeta.slotType;
  if (srcType === targetSlotType) return false;

  const targetArr = getSlotArray(targetSlotType, srcLoadoutIdx);
  // 随身背包仅搜寻快捷栏与主背包 (0~49)，避免自动塞进钱币或弹药专槽
  const searchLimit = targetSlotType === "inventory" ? Math.min(50, targetArr.length) : targetArr.length;
  let emptyIdx = -1;
  for (let i = 0; i < searchLimit; i++) {
    if (!targetArr[i] || targetArr[i].id <= 0) {
      emptyIdx = i;
      break;
    }
  }

  const bagName = t(targetMeta.labelKey);
  if (emptyIdx === -1) {
    showToast(t('common.store.targetBagFullToast', { name: bagName }));
    return false;
  }

  const ok = swapSlots(srcType, srcIndex, srcLoadoutIdx, targetSlotType, emptyIdx, store.loadoutTab);
  if (ok) {
    vibrate(25);
    showToast(t('common.store.movedToBagToast', { name: bagName, slot: emptyIdx + 1 }));
  }
  return ok;
}

// ----------------- 拖拽（Drag & Drop）逻辑 -----------------
let hoverSwitchTimer: ReturnType<typeof setTimeout> | null = null;
let hoverSwitchKey: string | null = null;
let globalDragListenersAttached = false;

function vibrate(ms: number) {
  if (typeof navigator !== "undefined" && navigator.vibrate) {
    navigator.vibrate(ms);
  }
}

export function isDragHoverNav(kind: DragNavTarget["kind"], tab: string): boolean {
  return (
    store.dragState.isDragging &&
    store.dragState.hoverNavTarget?.kind === kind &&
    store.dragState.hoverNavTarget?.tab === tab
  );
}

type DragHitResult =
  | { kind: "slot"; slotType: SelectedSlotInfo["slotType"]; index: number; loadoutIdx: number }
  | { kind: "nav"; nav: DragNavTarget }
  | null;

function hitTestDragTarget(x: number, y: number): DragHitResult {
  if (typeof document === "undefined") return null;
  const targetElement = document.elementFromPoint(x, y);
  const slotEl = targetElement?.closest('[data-slot-type]');
  if (slotEl) {
    const slotType = slotEl.getAttribute('data-slot-type') as SelectedSlotInfo['slotType'];
    const index = parseInt(slotEl.getAttribute('data-slot-index') || '0', 10);
    const loadoutStr = slotEl.getAttribute('data-loadout-idx');
    const loadoutIdx = loadoutStr !== null && loadoutStr !== undefined ? parseInt(loadoutStr, 10) : store.loadoutTab;
    return { kind: "slot", slotType, index, loadoutIdx };
  }
  const navEl = targetElement?.closest('[data-drag-nav]');
  if (navEl) {
    const kind = navEl.getAttribute('data-drag-nav') as DragNavTarget['kind'] | null;
    const tab = navEl.getAttribute('data-drag-tab');
    if (kind && tab !== null) {
      return { kind: "nav", nav: { kind, tab } };
    }
  }
  return null;
}

function clearHoverSwitchTimer() {
  if (hoverSwitchTimer) {
    clearTimeout(hoverSwitchTimer);
    hoverSwitchTimer = null;
  }
  hoverSwitchKey = null;
}

function isNavTargetAlreadyActive(nav: DragNavTarget): boolean {
  if (nav.kind === "main-tab") return store.activeTab === nav.tab;
  if (nav.kind === "inventory-sub") return store.activeTab === "inventory" && store.inventorySubTab === nav.tab;
  if (nav.kind === "equipment-sub") return store.activeTab === "equipment" && String(store.equipmentSubTab) === nav.tab;
  return false;
}

function applyNavSwitch(nav: DragNavTarget) {
  if (nav.kind === "main-tab") {
    if (nav.tab === "inventory" || nav.tab === "equipment") {
      store.activeTab = nav.tab;
    }
  } else if (nav.kind === "inventory-sub") {
    store.activeTab = "inventory";
    store.inventorySubTab = nav.tab as InventorySubTab;
  } else if (nav.kind === "equipment-sub") {
    store.activeTab = "equipment";
    setEquipmentSubTab(nav.tab === "misc" ? "misc" : (Number(nav.tab) as 0 | 1 | 2));
  }
}

function updateHoverNavTarget(nav: DragNavTarget | null) {
  if (!nav || isNavTargetAlreadyActive(nav)) {
    clearHoverSwitchTimer();
    store.dragState.hoverNavTarget = null;
    return;
  }

  store.dragState.hoverNavTarget = nav;
  const key = `${nav.kind}:${nav.tab}`;
  if (hoverSwitchKey === key) return;

  clearHoverSwitchTimer();
  hoverSwitchKey = key;
  hoverSwitchTimer = setTimeout(() => {
    hoverSwitchTimer = null;
    hoverSwitchKey = null;
    if (!store.dragState.isDragging) return;
    applyNavSwitch(nav);
    store.dragState.hoverNavTarget = null;
    vibrate(15);
  }, 350);
}

function onGlobalMouseMove(e: MouseEvent) {
  updateDragPosition(e.clientX, e.clientY);
}

function onGlobalMouseUp(e: MouseEvent) {
  endDrag(e.clientX, e.clientY);
}

function onGlobalTouchMove(e: TouchEvent) {
  if (!store.dragState.isDragging || e.touches.length < 1) return;
  if (e.cancelable) e.preventDefault();
  const touch = e.touches[0];
  updateDragPosition(touch.clientX, touch.clientY);
}

function onGlobalTouchEnd(e: TouchEvent) {
  if (!store.dragState.isDragging) return;
  if (e.cancelable) e.preventDefault();
  const touch = e.changedTouches[0];
  endDrag(touch ? touch.clientX : store.dragState.x, touch ? touch.clientY : store.dragState.y);
}

function onGlobalTouchCancel() {
  cancelDrag();
}

function attachGlobalDragListeners() {
  if (typeof window === "undefined" || globalDragListenersAttached) return;
  globalDragListenersAttached = true;
  window.addEventListener("mousemove", onGlobalMouseMove);
  window.addEventListener("mouseup", onGlobalMouseUp);
  window.addEventListener("touchmove", onGlobalTouchMove, { passive: false });
  window.addEventListener("touchend", onGlobalTouchEnd, { passive: false });
  window.addEventListener("touchcancel", onGlobalTouchCancel);
}

function detachGlobalDragListeners() {
  if (typeof window === "undefined" || !globalDragListenersAttached) return;
  globalDragListenersAttached = false;
  window.removeEventListener("mousemove", onGlobalMouseMove);
  window.removeEventListener("mouseup", onGlobalMouseUp);
  window.removeEventListener("touchmove", onGlobalTouchMove);
  window.removeEventListener("touchend", onGlobalTouchEnd);
  window.removeEventListener("touchcancel", onGlobalTouchCancel);
}

export function startDrag(
  slotType: SelectedSlotInfo["slotType"],
  index: number,
  item: ItemData,
  loadoutIdx = store.loadoutTab,
  x: number,
  y: number,
  isTouch = false
) {
  // 拖拽启动时收起可能打开的抽屉，保证屏幕视野无遮挡
  store.selectedSlot = null;
  store.dragState.isDragging = true;
  store.dragState.sourceSlotType = slotType;
  store.dragState.sourceIndex = index;
  store.dragState.sourceLoadoutIdx = loadoutIdx;
  store.dragState.item = { ...item };
  store.dragState.x = x;
  store.dragState.y = y;
  store.dragState.isTouch = isTouch;
  store.dragState.hoverTarget = null;
  store.dragState.hoverNavTarget = null;
  clearHoverSwitchTimer();
  attachGlobalDragListeners();
}

export function updateDragPosition(x: number, y: number) {
  if (!store.dragState.isDragging) return;
  store.dragState.x = x;
  store.dragState.y = y;

  const hit = hitTestDragTarget(x, y);
  if (hit?.kind === "slot") {
    store.dragState.hoverTarget = {
      slotType: hit.slotType,
      index: hit.index,
      loadoutIdx: hit.loadoutIdx,
    };
    updateHoverNavTarget(null);
    return;
  }

  store.dragState.hoverTarget = null;
  updateHoverNavTarget(hit?.kind === "nav" ? hit.nav : null);
}

export function cancelDrag() {
  clearHoverSwitchTimer();
  detachGlobalDragListeners();
  store.dragState.isDragging = false;
  store.dragState.sourceSlotType = null;
  store.dragState.sourceIndex = -1;
  store.dragState.item = null;
  store.dragState.hoverTarget = null;
  store.dragState.hoverNavTarget = null;
}

export function endDrag(x: number, y: number) {
  if (!store.dragState.isDragging || !store.dragState.sourceSlotType) {
    cancelDrag();
    return;
  }

  const srcType = store.dragState.sourceSlotType;
  const srcIdx = store.dragState.sourceIndex;
  const srcLoadoutIdx = store.dragState.sourceLoadoutIdx ?? store.loadoutTab;

  const hit = hitTestDragTarget(x, y);
  if (hit?.kind === "slot") {
    if (srcType !== hit.slotType || srcIdx !== hit.index || srcLoadoutIdx !== hit.loadoutIdx) {
      const ok = swapSlots(srcType, srcIdx, srcLoadoutIdx, hit.slotType, hit.index, hit.loadoutIdx);
      if (ok) {
        vibrate(25);
        showToast(t('common.store.swappedSlotsToast'));
      }
    }
  } else if (hit?.kind === "nav") {
    const { kind, tab } = hit.nav;
    if (kind === "inventory-sub") {
      moveSlotToInventoryBag(srcType, srcIdx, srcLoadoutIdx, tab as InventorySubTab);
    } else if (kind === "main-tab" && tab === "inventory") {
      moveSlotToInventoryBag(srcType, srcIdx, srcLoadoutIdx, "main");
    }
  }

  cancelDrag();
}

/**
 * 格子点击交互：选中并查看槽位属性
 */
export function handleSlotClick(slotType: SelectedSlotInfo["slotType"], index: number, loadoutIdx = store.loadoutTab) {
  const targetRef = getTargetItemRef(slotType, index, loadoutIdx);
  if (!targetRef || !targetRef.arr[targetRef.realIdx]) return;

  store.selectedSlot = {
    slotType,
    index,
    item: targetRef.arr[targetRef.realIdx],
    loadoutIdx
  };
}

export function togglePlayerFavorite() {
  if (!store.player) return;
  store.player.isFavorite = store.player.isFavorite !== 0n ? 0n : 1n;
  store.isModified = true;
}

/**
 * 取消当前选中的格子
 */
export function deselectSlot() {
  store.selectedSlot = null;
}

/**
 * 修改当前选中的格子属性
 */
export function updateSelectedSlot(patch: Partial<ItemData>) {
  if (!store.selectedSlot) return;
  const targetRef = getTargetItemRef(store.selectedSlot.slotType, store.selectedSlot.index, store.selectedSlot.loadoutIdx ?? store.loadoutTab);
  if (!targetRef || !targetRef.arr[targetRef.realIdx]) return;

  const current = targetRef.arr[targetRef.realIdx];
  Object.assign(current, patch);
  targetRef.commit?.();
  store.selectedSlot.item = { ...current };
  store.isModified = true;
}

/**
 * 清空当前选中格子
 */
export function clearSelectedSlot() {
  updateSelectedSlot({ id: 0, stack: 0, prefix: 0, favorited: false });
  showToast(t('common.store.clearedSlotToast'));
}

/**
 * 一键满堆叠当前选中格子
 */
export function maxStackSelectedSlot() {
  if (!store.selectedSlot || store.selectedSlot.item.id <= 0) return;
  const it = store.itemsMap.get(store.selectedSlot.item.id);
  const max = it ? it.stack : 9999;
  updateSelectedSlot({ stack: max });
  showToast(t('common.store.maxStackSlotToast', { max }));
}

/** 按物品分类与官方伤害职业推断最合适的毕业词缀 */
export function resolveSmartGodPrefix(itemId: number): { prefixId: number; prefixName: string } {
  const it = store.itemsMap.get(itemId);
  const cat = it ? it.cat : "";
  const pick = (prefixId: number) => ({
    prefixId,
    prefixName: store.prefixesMap.get(prefixId)?.name ?? String(prefixId),
  });

  if (cat === "accessory") {
    return pick(72);
  }
  if (cat === "weapon") {
    if (it?.dmg === "ranged") return pick(82);
    if (it?.dmg === "magic") return pick(83);
    if (it?.dmg === "summon") return pick(57);
  }
  return pick(81);
}

export function applySmartGodPrefix() {
  if (!store.selectedSlot || store.selectedSlot.item.id <= 0) return;
  const { prefixId, prefixName } = resolveSmartGodPrefix(store.selectedSlot.item.id);
  updateSelectedSlot({ prefix: prefixId });
  showToast(t('common.store.appliedSmartPrefixToast', { name: prefixName }));
}

/**
 * 赋予特定词缀
 */
export function applyGodPrefixToSelected(prefixId: number) {
  const pfx = store.prefixesMap.get(prefixId);
  updateSelectedSlot({ prefix: prefixId });
  showToast(t('common.store.appliedPrefixToast', { name: pfx ? pfx.name : String(prefixId) }));
}

/**
 * 全背包一键满堆叠 (主背包 50 格)
 */
export function maxStackAllInventory() {
  if (!store.player) return;
  let count = 0;
  for (let i = 0; i < 50; i++) {
    const item = store.player.inventory[i];
    if (item && item.id > 0) {
      const it = store.itemsMap.get(item.id);
      item.stack = it ? it.stack : 9999;
      count++;
    }
  }
  store.isModified = true;
  showToast(t('common.store.maxStackInvToast', { count }));
}

/**
 * 当前仓库一键满堆叠
 */
export function maxStackCurrentBank() {
  if (!store.player) return;
  const arr = getSlotArray(store.inventorySubTab === "piggy" ? "bank" :
                           store.inventorySubTab === "safe" ? "bank2" :
                           store.inventorySubTab === "forge" ? "bank3" : "bank4");
  let count = 0;
  for (const item of arr) {
    if (item && item.id > 0) {
      const it = store.itemsMap.get(item.id);
      item.stack = it ? it.stack : 9999;
      count++;
    }
  }
  store.isModified = true;
  showToast(t('common.store.maxStackBankToast', { count }));
}

/**
 * 替换选中格子的物品
 */
export function replaceSelectedWithItem(itemId: number) {
  if (!store.selectedSlot) return;
  const it = store.itemsMap.get(itemId);
  const defaultStack = it ? (it.cat === "armor" || it.cat === "accessory" ? 1 : Math.min(it.stack, 9999)) : 1;
  updateSelectedSlot({
    id: itemId,
    stack: defaultStack,
    prefix: 0
  });
  store.itemPickerOpen = false;
  showToast(t('common.store.replacedItemToast', { name: it ? it.name : String(itemId) }));
}

/**
 * 将物品添加到主背包的第一个空格子
 */
export function addItemToFirstEmpty(itemId: number) {
  if (!store.player) return false;
  const inv = store.player.inventory;
  const emptyIdx = inv.findIndex(x => x.id === 0);
  if (emptyIdx === -1) {
    showToast(t('common.store.inventoryFullToast'));
    return false;
  }
  const it = store.itemsMap.get(itemId);
  const defaultStack = it ? (it.cat === "armor" || it.cat === "accessory" ? 1 : Math.min(it.stack, 9999)) : 1;
  inv[emptyIdx] = {
    id: itemId,
    stack: defaultStack,
    prefix: 0,
    favorited: false
  };
  store.isModified = true;
  showToast(t('common.store.addedItemToast', { slot: emptyIdx + 1, name: it ? it.name : String(itemId) }));
  return true;
}

export function setGameConfigState(
  cfg: ParsedGameConfig | null,
  options?: { fileName?: string; source?: GameRootSource | null }
) {
  store.gameConfig = cfg ? markRaw(cfg) : null;
  store.gameConfigVersion++;
  store.gameConfigFileName = options?.fileName || "config.json";
  store.gameConfigSource = options?.source ?? null;
  store.gameConfigModified = false;
}

export function touchGameConfig() {
  store.gameConfigVersion++;
  store.gameConfigModified = true;
}

async function runGameFileSave(options: {
  write: () => Promise<{ backupPath: string | null }>;
  onSaved: () => void;
  savedKey: string;
  savedBackupKey: string;
  failedKey: string;
  name?: string;
}) {
  const params = options.name ? { name: options.name } : undefined;
  try {
    const res = await options.write();
    options.onSaved();
    showToast(
      res.backupPath
        ? t(options.savedBackupKey, params ?? {})
        : t(options.savedKey, params ?? {})
    );
  } catch (err: unknown) {
    showToast(
      t(options.failedKey, {
        ...(params ?? {}),
        error: err instanceof Error ? err.message : String(err),
      })
    );
  }
}

async function runGameFileExport(options: {
  fileName: string;
  data: string | Uint8Array;
  kind: 'json' | 'binary';
}) {
  const res = await exportFile({
    fileName: options.fileName,
    mimeType: options.kind === 'json' ? 'application/json;charset=utf-8' : 'application/octet-stream',
    category: options.kind === 'json' ? 'json' : 'file',
    data: options.data,
  });
  showToast(formatExportToast(options.fileName, res));
}

export async function saveGameConfigToDisk() {
  if (!store.gameConfig || !store.gameConfigSource) return;
  const cfg = store.gameConfig;
  const src = store.gameConfigSource;
  await runGameFileSave({
    write: () => writeGameConfigText(src, serializeGameConfig(cfg)),
    onSaved: () => { store.gameConfigModified = false; },
    savedKey: 'common.gameConfig.savedToast',
    savedBackupKey: 'common.gameConfig.savedWithBackupToast',
    failedKey: 'common.gameConfig.saveFailedToast',
  });
}

export async function exportGameConfigFile() {
  if (!store.gameConfig) return;
  await runGameFileExport({
    fileName: store.gameConfigFileName || 'config.json',
    data: serializeGameConfig(store.gameConfig),
    kind: 'json',
  });
}

export function setAchievementsState(
  file: ParsedAchievementsFile | null,
  options?: { fileName?: string; source?: GameRootSource | null }
) {
  store.achievements = file ? markRaw(file) : null;
  store.achievementsVersion++;
  store.achievementsFileName = options?.fileName || "achievements.dat";
  store.achievementsSource = options?.source ?? null;
  store.achievementsModified = false;
}

export function touchAchievements() {
  store.achievementsVersion++;
  store.achievementsModified = true;
}

export async function saveAchievementsToDisk() {
  if (!store.achievements || !store.achievementsSource?.accountDir) return;
  const file = store.achievements;
  const src = store.achievementsSource;
  const targetName = store.achievementsFileName || 'achievements.dat';
  await runGameFileSave({
    write: async () => writeAchievementsRawBytes(src, await serializeAchievementsBytes(file)),
    onSaved: () => { store.achievementsModified = false; },
    savedKey: 'common.gameConfig.extras.savedToast',
    savedBackupKey: 'common.gameConfig.extras.savedWithBackupToast',
    failedKey: 'common.gameConfig.extras.saveFailedToast',
    name: targetName,
  });
}

export async function exportAchievementsFile() {
  if (!store.achievements) return;
  await runGameFileExport({
    fileName: store.achievementsFileName || 'achievements.dat',
    data: await serializeAchievementsBytes(store.achievements),
    kind: 'binary',
  });
}

export function setServersState(
  file: ParsedServersFile | null,
  options?: { fileName?: string; relPath?: string; source?: GameRootSource | null }
) {
  store.servers = file ? markRaw(file) : null;
  store.serversVersion++;
  const fileName = options?.fileName || "servers.dat";
  store.serversFileName = fileName;
  store.serversRelPath = options?.relPath || fileName;
  store.serversSource = options?.source ?? null;
  store.serversModified = false;
}

export function touchServers() {
  store.serversVersion++;
  store.serversModified = true;
}

export async function saveServersToDisk() {
  if (!store.servers || !store.serversSource?.configDir) return;
  const file = store.servers;
  const src = store.serversSource;
  const targetName = store.serversFileName || 'servers.dat';
  const targetRelPath = store.serversRelPath || targetName;
  await runGameFileSave({
    write: () => writeServersRawBytes(src, serializeServersDat(file), targetRelPath),
    onSaved: () => { store.serversModified = false; },
    savedKey: 'common.gameConfig.extras.savedToast',
    savedBackupKey: 'common.gameConfig.extras.savedWithBackupToast',
    failedKey: 'common.gameConfig.extras.saveFailedToast',
    name: targetName,
  });
}

export async function exportServersFile() {
  if (!store.servers) return;
  await runGameFileExport({
    fileName: store.serversFileName || 'servers.dat',
    data: serializeServersDat(store.servers),
    kind: 'binary',
  });
}

export function setFavoritesState(
  file: ParsedFavoritesFile | null,
  options?: { fileName?: string; source?: GameRootSource | null }
) {
  store.favorites = file ? markRaw(file) : null;
  store.favoritesVersion++;
  store.favoritesFileName = options?.fileName || "favorites.json";
  store.favoritesSource = options?.source ?? null;
  store.favoritesModified = false;
}

export function touchFavorites() {
  store.favoritesVersion++;
  store.favoritesModified = true;
}

export async function saveFavoritesToDisk() {
  if (!store.favorites || !store.favoritesSource) return;
  const file = store.favorites;
  const src = store.favoritesSource;
  await runGameFileSave({
    write: () => writeFavoritesText(src, serializeFavoritesJson(file)),
    onSaved: () => { store.favoritesModified = false; },
    savedKey: 'common.gameConfig.extras.savedToast',
    savedBackupKey: 'common.gameConfig.extras.savedWithBackupToast',
    failedKey: 'common.gameConfig.extras.saveFailedToast',
    name: 'favorites.json',
  });
}

export async function exportFavoritesFile() {
  if (!store.favorites) return;
  await runGameFileExport({
    fileName: store.favoritesFileName || 'favorites.json',
    data: serializeFavoritesJson(store.favorites),
    kind: 'json',
  });
}

export function setInputProfilesState(
  file: ParsedInputProfiles | null,
  options?: { fileName?: string; source?: GameRootSource | null }
) {
  store.inputProfiles = file ? markRaw(file) : null;
  store.inputProfilesVersion++;
  store.inputProfilesFileName = options?.fileName || "input profiles.json";
  store.inputProfilesSource = options?.source ?? null;
  store.inputProfilesModified = false;
}

export function touchInputProfiles() {
  store.inputProfilesVersion++;
  store.inputProfilesModified = true;
}

export async function saveInputProfilesToDisk() {
  if (!store.inputProfiles || !store.inputProfilesSource) return;
  const file = store.inputProfiles;
  const src = store.inputProfilesSource;
  await runGameFileSave({
    write: () => writeInputProfilesText(src, serializeInputProfiles(file)),
    onSaved: () => { store.inputProfilesModified = false; },
    savedKey: 'common.gameConfig.extras.savedToast',
    savedBackupKey: 'common.gameConfig.extras.savedWithBackupToast',
    failedKey: 'common.gameConfig.extras.saveFailedToast',
    name: 'input profiles.json',
  });
}

export async function exportInputProfilesFile() {
  if (!store.inputProfiles) return;
  await runGameFileExport({
    fileName: store.inputProfilesFileName || 'input profiles.json',
    data: serializeInputProfiles(store.inputProfiles),
    kind: 'json',
  });
}

export function setMobileLayoutState(
  text: string | null,
  options: {
    kind: "virtualControls" | "interfaceProfiles";
    source?: GameRootSource | null;
    modified?: boolean;
  }
) {
  store.mobileLayoutKind = options.kind;
  store.mobileLayoutText = text;
  store.mobileLayoutFileName =
    options.kind === "virtualControls" ? "VirtualControls.json" : "InterfaceProfiles.json";
  store.mobileLayoutSource = options.source ?? null;
  store.mobileLayoutModified = Boolean(options.modified);
}

export async function saveMobileLayoutToDisk() {
  if (!store.mobileLayoutText || !store.mobileLayoutSource) return;
  const text = store.mobileLayoutText;
  const src = store.mobileLayoutSource;
  const kind = store.mobileLayoutKind;
  const name = store.mobileLayoutFileName;
  await runGameFileSave({
    write: () => writeMobileLayoutText(src, kind, text),
    onSaved: () => { store.mobileLayoutModified = false; },
    savedKey: 'common.gameConfig.extras.savedToast',
    savedBackupKey: 'common.gameConfig.extras.savedWithBackupToast',
    failedKey: 'common.gameConfig.extras.saveFailedToast',
    name,
  });
}

export async function exportMobileLayoutFile() {
  if (!store.mobileLayoutText) return;
  await runGameFileExport({
    fileName: store.mobileLayoutFileName,
    data: store.mobileLayoutText,
    kind: 'json',
  });
}

export interface ActiveGameFileAction {
  canWriteBack: boolean;
  modified: boolean;
  exportLabelKey: string;
  save: () => Promise<void>;
  exportFile: () => Promise<void>;
}

export function clearAllGameStates() {
  store.gameLoadedSourceId = null;
  setGameConfigState(null);
  setAchievementsState(null);
  setServersState(null);
  setFavoritesState(null);
  setInputProfilesState(null);
  setMobileLayoutState(null, { kind: 'virtualControls', source: null });
}

/** Resolve the single active file save/export action for TopBar & Ctrl+S when in Game Config tool. */
export function getActiveGameFileAction(): ActiveGameFileAction | null {
  switch (store.gameActiveSubTab) {
    case "settings":
    case "packs":
      if (!store.gameConfig) return null;
      return {
        canWriteBack: Boolean(store.gameConfigSource?.configDir),
        modified: store.gameConfigModified,
        exportLabelKey: "common.gameConfig.exportJson",
        save: saveGameConfigToDisk,
        exportFile: exportGameConfigFile,
      };
    case "achievements":
      if (!store.achievements) return null;
      return {
        canWriteBack: Boolean(store.achievementsSource?.accountDir),
        modified: store.achievementsModified,
        exportLabelKey: "common.gameConfig.achievements.exportDat",
        save: saveAchievementsToDisk,
        exportFile: exportAchievementsFile,
      };
    case "servers":
      if (!store.servers) return null;
      return {
        canWriteBack: Boolean(store.serversSource?.configDir),
        modified: store.serversModified,
        exportLabelKey: "common.gameConfig.achievements.exportDat",
        save: saveServersToDisk,
        exportFile: exportServersFile,
      };
    case "favorites":
      if (!store.favorites) return null;
      return {
        canWriteBack: Boolean(store.favoritesSource?.accountDir),
        modified: store.favoritesModified,
        exportLabelKey: "common.gameConfig.exportJson",
        save: saveFavoritesToDisk,
        exportFile: exportFavoritesFile,
      };
    case "controls":
      if (store.inputProfiles) {
        return {
          canWriteBack: Boolean(store.inputProfilesSource?.configDir),
          modified: store.inputProfilesModified,
          exportLabelKey: "common.gameConfig.exportJson",
          save: saveInputProfilesToDisk,
          exportFile: exportInputProfilesFile,
        };
      }
      if (store.mobileLayoutText) {
        return {
          canWriteBack: Boolean(store.mobileLayoutSource?.configDir),
          modified: store.mobileLayoutModified,
          exportLabelKey: "common.gameConfig.exportJson",
          save: saveMobileLayoutToDisk,
          exportFile: exportMobileLayoutFile,
        };
      }
      return null;
  }
}

export function isAnyGameFileModified(): boolean {
  return Boolean(
    (store.gameConfig && store.gameConfigModified) ||
    (store.achievements && store.achievementsModified) ||
    (store.servers && store.serversModified) ||
    (store.favorites && store.favoritesModified) ||
    (store.inputProfiles && store.inputProfilesModified) ||
    (store.mobileLayoutText && store.mobileLayoutModified)
  );
}
