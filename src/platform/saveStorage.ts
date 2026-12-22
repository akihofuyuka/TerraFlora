import { Capacitor } from '@capacitor/core';
import { t } from '@/i18n';
import {
  addCustomSource,
  androidAdapter,
  authorizeAndroidShizuku,
  consumePendingIncoming,
  discardIncoming,
  discoverAndroidSources,
  getAndroidShizukuStatus,
  importIncomingToDir,
  inferTreeUriFromChild,
  listAndroidPlayerMapFiles,
  listAndroidShizukuDir,
  pickAndroidFolder,
  pickAndroidFolderViaShizuku,
  pickAndroidMapFilesViaShizuku,
  readIncomingBytes,
  removeCustomSource,
  saveBuiltInSafSource,
  writeAndroidPlayerMapFile,
  writeNewSaveInDir as writeAndroidNewSaveInDir,
  type AndroidSaveSource,
  type ConsumePendingIncomingResult,
  type ImportIncomingOptions,
  type ImportIncomingResult,
  type IncomingSaveInfo,
  type IncomingSaveKind,
} from './androidAdapter';
import {
  addDesktopCustomSource,
  discoverDesktopSources,
  listDesktopPlayerMapFiles,
  readDesktopFilesHeadBatch,
  removeDesktopCustomSource,
  revealDesktopPlayerMapFolder,
  tauriAdapter,
  writeDesktopNewSaveInDir,
  writeDesktopPlayerMapFile,
} from './tauriAdapter';
import type {
  PickedSaveFile,
  PlayerMapFileEntry,
  SaveEntry,
  SaveKind,
  SaveLibraryItem,
  SaveSource,
  SaveStorageAdapter,
  WriteSaveOptions,
  WriteSaveResult,
} from './types';
import { webAdapter } from './webAdapter';

export type {
  BackupSource,
  CopySaveToDirOptions,
  CopySaveToDirResult,
  MapDirConflictResolution,
  PickedSaveFile,
  PlayerMapFileEntry,
  PlatformKind,
  RenameSaveOptions,
  SaveBackupEntry,
  SaveEntry,
  SaveKind,
  SaveLibraryItem,
  SaveSource,
  SaveStorageAdapter,
  StorageCapabilities,
  WriteSaveOptions,
  WriteSaveResult,
} from './types';

function isDesktop(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

function isAndroidApp(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

/** 获取当前运行环境的存储适配器 */
export type {
  AndroidSaveSource,
  ConsumePendingIncomingResult,
  ImportIncomingOptions,
  ImportIncomingResult,
  IncomingSaveInfo,
  IncomingSaveKind,
};
export {
  addCustomSource,
  authorizeAndroidShizuku,
  consumePendingIncoming,
  discardIncoming,
  discoverAndroidSources,
  getAndroidShizukuStatus,
  importIncomingToDir,
  listAndroidShizukuDir,
  pickAndroidFolder,
  pickAndroidFolderViaShizuku,
  pickAndroidMapFilesViaShizuku,
  readIncomingBytes,
  removeCustomSource,
  saveBuiltInSafSource,
};
export type { ShizukuDirFileEntry } from './androidBrowser';

const ACTIVE_SOURCE_KEY_PREFIX = 'terraflora.activeSourceId.';

export function readActiveSaveSourceId(kind: SaveKind): string {
  try {
    return localStorage.getItem(`${ACTIVE_SOURCE_KEY_PREFIX}${kind}`) || 'all';
  } catch {
    return 'all';
  }
}

export function writeActiveSaveSourceId(kind: SaveKind, id: string): void {
  try {
    localStorage.setItem(`${ACTIVE_SOURCE_KEY_PREFIX}${kind}`, id || 'all');
  } catch {
  }
}

export async function discoverSaveSources(kind: SaveKind): Promise<SaveSource[]> {
  if (isAndroidApp()) {
    const res = await discoverAndroidSources(kind);
    return res.sources;
  }
  if (isDesktop()) {
    return discoverDesktopSources(kind);
  }
  return [];
}

export function addCustomSaveSource(kind: SaveKind, path: string): SaveSource {
  if (isDesktop()) {
    return addDesktopCustomSource(kind, path);
  }
  return addCustomSource(kind, path);
}

export function removeCustomSaveSource(kind: SaveKind, id: string): void {
  if (isDesktop()) {
    removeDesktopCustomSource(kind, id);
    return;
  }
  removeCustomSource(kind, id);
}

export async function writeNewSaveInDir(
  dir: string,
  fileName: string,
  bytes: Uint8Array,
  kind: SaveKind = 'player'
): Promise<WriteSaveResult> {
  if (isDesktop()) {
    return writeDesktopNewSaveInDir(dir, fileName, bytes, kind);
  }
  return writeAndroidNewSaveInDir(dir, fileName, bytes, kind);
}

export function getStorageAdapter(): SaveStorageAdapter {
  if (isDesktop()) return tauriAdapter;
  if (isAndroidApp()) return androidAdapter;
  return webAdapter;
}

export function hasNativeLibrary(): boolean {
  return getStorageAdapter().capabilities.nativeLibrary;
}

export function hasNativeWriteBack(): boolean {
  return getStorageAdapter().capabilities.writeBack;
}

const customDirKey = (kind: SaveKind) => `terraflora.saveDir.${kind}`;

export function getCustomDir(kind: SaveKind): string | null {
  try {
    return localStorage.getItem(customDirKey(kind));
  } catch {
    return null;
  }
}

export function setCustomDir(kind: SaveKind, path: string | null) {
  try {
    if (path) localStorage.setItem(customDirKey(kind), path);
    else localStorage.removeItem(customDirKey(kind));
  } catch {
    // localStorage 不可用时忽略
  }
}

export async function resolveDefaultDirs(): Promise<{ players: string; worlds: string }> {
  return getStorageAdapter().resolveDefaultDirs();
}

export async function resolveSaveDir(kind: SaveKind): Promise<string> {
  return getStorageAdapter().resolveSaveDir(kind);
}

export async function pickSaveFolder(): Promise<string | null> {
  return getStorageAdapter().pickSaveFolder();
}

export async function pickSaveFile(kind: SaveKind): Promise<PickedSaveFile | null> {
  return getStorageAdapter().pickSaveFile(kind);
}

export async function listSavesIn(dir: string, kind: SaveKind): Promise<SaveEntry[]> {
  return getStorageAdapter().listSavesIn(dir, kind);
}

export async function listSaveLibrary(dir: string, kind: SaveKind): Promise<SaveLibraryItem[]> {
  return getStorageAdapter().listSaveLibrary(dir, kind);
}

export async function readSaveBytes(path: string): Promise<Uint8Array> {
  return getStorageAdapter().readSaveBytes(path);
}

export async function readSaveHead(path: string, maxBytes?: number): Promise<Uint8Array> {
  return getStorageAdapter().readSaveHead(path, maxBytes);
}

export async function writeSaveBytes(
  path: string,
  bytes: Uint8Array,
  options?: WriteSaveOptions
): Promise<WriteSaveResult> {
  return getStorageAdapter().writeSaveBytes(path, bytes, options);
}

export async function saveBytesAs(
  defaultName: string,
  bytes: Uint8Array,
  kind: SaveKind
): Promise<WriteSaveResult | null> {
  return getStorageAdapter().saveBytesAs(defaultName, bytes, kind);
}

/** 读取任意路径字节并包装成 File，复用现有 loadPlrFile/loadWldFile */
export async function readPathAsFile(path: string, name: string, modifiedMs = 0): Promise<File> {
  const bytes = await readSaveBytes(path);
  return new File([bytes as unknown as BlobPart], name, {
    lastModified: modifiedMs || Date.now(),
  });
}

/** 读取存档字节并包装成 File，复用现有 loadPlrFile/loadWldFile */
export async function readSaveAsFile(entry: SaveEntry): Promise<File> {
  return readPathAsFile(entry.path, entry.name, entry.modifiedMs);
}

function normalizeSaveDirPath(rawPath: string): string {
  const trimmed = rawPath.trim();
  if (!trimmed.startsWith('content://')) return trimmed;
  try {
    const treeMatch = /\/tree\/([^?#]+)/.exec(trimmed);
    const segment = treeMatch ? treeMatch[1].split('/document/')[0] : trimmed;
    const decoded = decodeURIComponent(segment);
    if (/^primary:/i.test(decoded)) {
      return decoded.slice('primary:'.length) || t('common.edition.internalStorage');
    }
    const colonIdx = decoded.indexOf(':');
    if (colonIdx > 0) {
      const vol = decoded.slice(0, colonIdx);
      const rest = decoded.slice(colonIdx + 1);
      return rest ? `${vol}/${rest}` : vol;
    }
    return decoded;
  } catch {
    return trimmed;
  }
}

type SaveSourceLabelLike = Pick<
  SaveSource,
  'id' | 'label' | 'isCustom' | 'kindTag' | 'edition' | 'accountId'
>;

/** 按当前界面语言格式化存档目录来源标签（用户自定义目录名保持原样） */
export function formatSaveSourceLabel(
  source: SaveSourceLabelLike,
  allSources?: readonly SaveSourceLabelLike[]
): string {
  if (source.isCustom || source.kindTag === 'custom') {
    return source.label;
  }
  if (source.kindTag === 'default' || source.id === 'default') {
    return t('common.edition.defaultSource');
  }
  if (source.kindTag === 'steam') {
    const steamCount = allSources
      ? allSources.filter((s) => !s.isCustom && s.kindTag === 'steam').length
      : 1;
    if (source.accountId && steamCount > 1) {
      return t('common.edition.steamCloudAccount', { accountId: source.accountId });
    }
    return t('common.edition.steamCloud');
  }
  if (source.kindTag === 'global' || source.id === 'global') {
    return t('common.edition.relogic');
  }
  if (source.kindTag === 'cn' || source.edition === 'xindong') {
    const accountId =
      source.accountId ||
      (source.id.startsWith('cn:') && source.id !== 'cn:saf' ? source.id.slice(3) : undefined);
    const cnCount = allSources
      ? allSources.filter((s) => !s.isCustom && (s.kindTag === 'cn' || s.edition === 'xindong')).length
      : 0;
    if (accountId && cnCount > 1) {
      return t('common.edition.xindongAccount', { accountId });
    }
    return t('common.edition.xindong');
  }
  return source.label;
}

/** 拆分为父路径前缀与末级目录名，便于窄屏下保留最后一级目录辨识度 */
export function splitSaveDir(rawPath: string): { prefix: string; name: string } {
  const trimmed = normalizeSaveDirPath(rawPath).replace(/[\\/]+$/, '');
  if (!trimmed) return { prefix: '', name: '' };
  const idx = Math.max(trimmed.lastIndexOf('\\'), trimmed.lastIndexOf('/'));
  if (idx < 0) return { prefix: '', name: trimmed };
  return {
    prefix: trimmed.slice(0, idx + 1),
    name: trimmed.slice(idx + 1),
  };
}

/** 从存档文件完整路径或 Android Document URI 反推所在存档目录路径/Tree URI */
export function parentDirFromSavePath(path: string | null | undefined): string {
  if (!path) return '';
  const trimmed = path.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('content://')) {
    return inferTreeUriFromChild(trimmed) ?? '';
  }
  const idx = Math.max(trimmed.lastIndexOf('\\'), trimmed.lastIndexOf('/'));
  return idx > 0 ? trimmed.slice(0, idx) : '';
}

/** 由角色存档文件名提取小地图子目录名称（移除 .plr / .bak 后缀） */
export function playerMapFolderBase(plrFileName: string): string {
  return plrFileName
    .trim()
    .replace(/(\.plr\.bak\d*|\.plr\.bak|\.plr|\.bak\d*|\.bak)$/i, '');
}

export async function listPlayerMapFiles(
  parentDir: string,
  playerBase: string
): Promise<PlayerMapFileEntry[]> {
  if (!parentDir || !playerBase) return [];
  if (isAndroidApp()) return listAndroidPlayerMapFiles(parentDir, playerBase);
  if (isDesktop()) return listDesktopPlayerMapFiles(parentDir, playerBase);
  return [];
}

export async function writePlayerMapFile(
  parentDir: string,
  playerBase: string,
  fileName: string,
  bytes: Uint8Array
): Promise<WriteSaveResult> {
  if (isAndroidApp()) return writeAndroidPlayerMapFile(parentDir, playerBase, fileName, bytes);
  if (isDesktop()) return writeDesktopPlayerMapFile(parentDir, playerBase, fileName, bytes);
  throw new Error(t('errors.save.webMapWriteUnsupported'));
}

export async function readPlayerMapFileBytes(
  path: string,
  maxBytes?: number
): Promise<Uint8Array> {
  const adapter = getStorageAdapter();
  if (typeof maxBytes === 'number' && maxBytes > 0) {
    return adapter.readSaveHead(path, maxBytes);
  }
  return adapter.readSaveBytes(path);
}

export async function readSaveHeadsBatch(
  paths: string[],
  maxBytes = 4096
): Promise<(Uint8Array | null)[]> {
  if (paths.length === 0) return [];
  if (isDesktop()) {
    return readDesktopFilesHeadBatch(paths, maxBytes);
  }
  const adapter = getStorageAdapter();
  const out: (Uint8Array | null)[] = new Array(paths.length).fill(null);
  let cursor = 0;
  const worker = async () => {
    while (cursor < paths.length) {
      const idx = cursor++;
      try {
        out[idx] = await adapter.readSaveHead(paths[idx], maxBytes);
      } catch {
        out[idx] = null;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(8, paths.length) }, worker));
  return out;
}

export async function readSaveBytesBatch(paths: string[]): Promise<(Uint8Array | null)[]> {
  if (paths.length === 0) return [];
  if (isDesktop()) {
    return readDesktopFilesHeadBatch(paths, 8 * 1024 * 1024);
  }
  const adapter = getStorageAdapter();
  const out: (Uint8Array | null)[] = new Array(paths.length).fill(null);
  let cursor = 0;
  const worker = async () => {
    while (cursor < paths.length) {
      const idx = cursor++;
      try {
        out[idx] = await adapter.readSaveBytes(paths[idx]);
      } catch {
        out[idx] = null;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(8, paths.length) }, worker));
  return out;
}

export async function overwritePlayerMapFile(
  path: string,
  bytes: Uint8Array
): Promise<WriteSaveResult> {
  return getStorageAdapter().writeSaveBytes(path, bytes, { backup: false });
}

export async function deletePlayerMapFile(path: string): Promise<void> {
  return getStorageAdapter().deletePath(path);
}

export async function revealPlayerMapFolder(
  parentDir: string,
  playerBase: string
): Promise<void> {
  if (isDesktop()) {
    await revealDesktopPlayerMapFolder(parentDir, playerBase);
  }
}
