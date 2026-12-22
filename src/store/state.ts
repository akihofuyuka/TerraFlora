import { reactive } from "vue";
import type { PlayerData, ItemData, EditionType } from "../core/plr";
import { AppError, toAppError } from "../core/errors";
import type { WldChest, WldSign, WldWorldData } from "../core/wld";
import type { WldMapPalette } from "../core/wldMapRenderer";
import type { ParsedGameConfig } from "../core/gameConfig";
import type { ParsedAchievementsFile } from "../core/achievements";
import type { ParsedServersFile } from "../core/serversDat";
import type { ParsedFavoritesFile } from "../core/favoritesJson";
import type { ParsedInputProfiles } from "../core/inputProfiles";
import type { GameRootSource } from "../platform/gameRoot";
import type { IdsRefBundle, TShockRefBundle } from "../core/globalSearch";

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

export type ActiveTool = "plr" | "wld" | "pixelart" | "game" | "lookup" | "guide" | "about";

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
    if (toolParam === "lookup" || toolParam === "search" || hash === "#lookup") {
      return "lookup";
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
  tshockRef: TShockRefBundle | null;
  idsRef: IdsRefBundle | null;
  lookupFocusSeq: number;
  lookupReturnTool: Exclude<ActiveTool, "lookup"> | null;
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

export type InventorySubTab = StoreState["inventorySubTab"];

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
  tshockRef: null,
  idsRef: null,
  lookupFocusSeq: 0,
  lookupReturnTool: null,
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

export const basenameOf = (path: string) => path.split(/[\\/]/).pop() || path;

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

function syncToolHash(tool: ActiveTool) {
  if (typeof window === "undefined") return;
  try {
    let targetHash = '';
    if (tool === 'pixelart') {
      targetHash = '#pixelart';
    } else if (tool === 'wld') {
      targetHash = '#wld';
    } else if (tool === 'lookup') {
      targetHash = '#lookup';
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
  if (tool !== 'lookup') {
    store.lookupReturnTool = null;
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

export function openLookupTool() {
  if (store.activeTool !== 'lookup') {
    store.lookupReturnTool = store.activeTool;
    store.activeTool = 'lookup';
    lastNonAboutTool = 'lookup';
    syncToolHash('lookup');
  }
  store.lookupFocusSeq++;
}

export function leaveLookupTool() {
  const target = store.lookupReturnTool ?? 'plr';
  store.lookupReturnTool = null;
  setActiveTool(target);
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
