import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { t } from '@/i18n';
import { translateNativeErrorMessage } from '@/i18n/nativeErrors';
import { formatBackupStamp, validateSaveBaseName } from './atomicWrite';
import {
  openAndroidShizukuBrowser,
  type AndroidBrowserKind,
  type ShizukuDirFileEntry,
} from './androidBrowser';
import {
  autoBackupPathFor,
  classifySaveFileName,
  groupSavesWithBackups,
  manualBackupNameFor,
  planRelatedBackupRenames,
  saveExtOf,
  type SaveBackupEntry,
} from './backups';
import { getCustomDir, setCustomDir, splitSaveDir } from './saveStorage';
import {
  MapDirConflictError,
  type CopySaveToDirOptions,
  type CopySaveToDirResult,
  type PlayerMapFileEntry,
  type RenameSaveOptions,
  type SaveEntry,
  type SaveKind,
  type SaveSource,
  type SaveStorageAdapter,
  type WriteSaveOptions,
  type WriteSaveResult,
} from './types';

export type AndroidSaveSource = SaveSource;

export interface DiscoverAndroidSourcesResult {
  sources: AndroidSaveSource[];
  installed: boolean;
  running: boolean;
  granted: boolean;
}

export type IncomingSaveKind = SaveKind | 'unknown';

export interface IncomingSaveInfo {
  id: string;
  fileName: string;
  kind: IncomingSaveKind;
  size: number;
  headBytes: Uint8Array;
}

export interface ConsumePendingIncomingResult {
  hasPending: boolean;
  info?: IncomingSaveInfo;
  error?: string;
}

export interface ImportIncomingOptions {
  id: string;
  treeUri: string;
  fileName: string;
  conflictMode?: 'auto-rename' | 'overwrite';
  backup?: boolean;
  patchMagic?: 'relogic' | 'xindong';
  magicOffset?: number;
  bytesOverride?: Uint8Array;
}

export interface ImportIncomingResult {
  path: string;
  name: string;
  backupPath?: string;
}

interface StoredCustomSource {
  id: string;
  label: string;
  path: string;
}

interface NativeSaveEntry {
  name: string;
  path: string;
  size: number;
  modifiedMs: number;
}

interface SaveStoragePlugin {
  getShizukuStatus(): Promise<{ installed: boolean; running: boolean; granted: boolean }>;
  requestShizukuPermission(): Promise<{ granted: boolean }>;
  listShizukuDir(options: { path?: string; kind?: AndroidBrowserKind; extensions?: string[] }): Promise<{
    path: string;
    dirs: string[];
    files?: ShizukuDirFileEntry[];
    saveCount: number;
  }>;
  discoverSaveSources(options: { kind: SaveKind }): Promise<DiscoverAndroidSourcesResult>;
  pickSaveFolder(options?: { initialRelativePath?: string }): Promise<{ cancelled: boolean; uri?: string }>;
  checkFolderAccess(options: { uri: string }): Promise<{ accessible: boolean; transientOffline?: boolean }>;
  listSavesIn(options: { uri: string; subDir?: string }): Promise<{ entries: NativeSaveEntry[] }>;
  readSaveBytes(options: { uri: string; maxBytes?: number }): Promise<{ base64: string }>;
  writeSaveBytes(options: { uri: string; base64: string; backup?: boolean }): Promise<{
    path: string;
    backupPath?: string;
  }>;
  upsertChildInTree(options: {
    treeUri: string;
    fileName: string;
    base64: string;
    subDir?: string;
  }): Promise<{ uri: string; name: string }>;
  renameUri(options: { uri: string; newName: string }): Promise<{ uri: string; name: string }>;
  renameSubDir(options: {
    treeUri: string;
    oldName: string;
    newName: string;
    checkOnly?: boolean;
    conflictMode?: 'error' | 'replace' | 'merge';
  }): Promise<{
    existed: boolean;
    renamed: boolean;
    conflict: boolean;
    conflictIsDir?: boolean;
    conflictIsEmpty?: boolean;
  }>;
  deleteUri(options: { uri: string }): Promise<{ deleted: boolean }>;
  pickSaveFile(): Promise<{
    cancelled: boolean;
    uri?: string;
    name?: string;
    base64?: string;
    modifiedMs?: number;
  }>;
  saveBytesAs(options: {
    defaultName: string;
    base64: string;
  }): Promise<{ cancelled: boolean; uri?: string; name?: string }>;
  copyText(options: { text: string; label?: string }): Promise<{ copied: boolean }>;
  shareText(options: { text: string; title?: string }): Promise<{ shared: boolean }>;
  shareFile(options: {
    uri: string;
    fileName?: string;
    mimeType?: string;
    title?: string;
  }): Promise<{ shared: boolean }>;
  copySaveToDir(options: {
    sourceUri: string;
    treeUri: string;
    fileName: string;
    conflictMode?: 'auto-rename' | 'overwrite';
    backup?: boolean;
    patchMagic?: 'relogic' | 'xindong';
    magicOffset?: number;
    base64Override?: string;
  }): Promise<{ path: string; name: string; backupPath?: string }>;
  saveExportFile(options: {
    fileName: string;
    mimeType: string;
    category: 'image' | 'json' | 'file';
    base64: string;
  }): Promise<{ saved: boolean; location: string }>;
  exitApp(): Promise<void>;
  consumePendingIncoming(): Promise<{
    hasPending: boolean;
    id?: string;
    fileName?: string;
    kind?: IncomingSaveKind;
    size?: number;
    headBase64?: string;
    error?: string;
  }>;
  readIncomingBytes(options: { id: string }): Promise<{ base64: string }>;
  importIncomingToDir(options: {
    id: string;
    treeUri: string;
    fileName: string;
    conflictMode?: 'auto-rename' | 'overwrite';
    backup?: boolean;
    patchMagic?: 'relogic' | 'xindong';
    magicOffset?: number;
    base64Override?: string;
  }): Promise<{ path: string; name: string; backupPath?: string }>;
  discardIncoming(options: { id: string }): Promise<void>;
  fetchHttpsText(options: { url: string }): Promise<{ text: string }>;
  downloadAndInstallUpdate(options: {
    url: string;
    fileName: string;
    expectedSha256?: string;
  }): Promise<{ status: 'installing' | 'need_install_permission'; sha256: string }>;
  installDownloadedUpdate(): Promise<{ status: 'installing' | 'need_install_permission' }>;
  openFolderExternal(options: {
    path: string;
    chooserTitle?: string;
  }): Promise<{ opened: boolean; method: 'chooser' | 'tree' | 'none' }>;
  addListener(
    eventName: 'updateDownloadProgress',
    listenerFunc: (event: { phase: string; downloaded: number; total: number; percent: number }) => void
  ): Promise<PluginListenerHandle>;
}

const rawSaveStorage = registerPlugin<SaveStoragePlugin>('SaveStorage');

const SaveStorage: SaveStoragePlugin = new Proxy(rawSaveStorage, {
  get(target, prop, receiver) {
    const val = Reflect.get(target, prop, receiver);
    if (typeof val !== 'function') return val;
    return (...args: unknown[]) => {
      const result = (val as (...a: unknown[]) => unknown).apply(target, args);
      if (result && typeof (result as Promise<unknown>).then === 'function') {
        return (result as Promise<unknown>).catch((err: unknown) => {
          if (err instanceof Error) {
            const translated = translateNativeErrorMessage(err.message);
            if (translated !== err.message) {
              throw new Error(translated, { cause: err });
            }
            throw err;
          }
          if (typeof err === 'string') {
            throw new Error(translateNativeErrorMessage(err));
          }
          throw err;
        });
      }
      return result;
    };
  },
});

export async function openAndroidFolderExternal(
  path: string,
  chooserTitle?: string
): Promise<{ opened: boolean; method: 'chooser' | 'tree' | 'none' }> {
  return SaveStorage.openFolderExternal({ path, chooserTitle });
}

export async function consumePendingIncoming(): Promise<ConsumePendingIncomingResult> {
  const res = await SaveStorage.consumePendingIncoming();
  if (!res.hasPending || !res.id) {
    return {
      hasPending: false,
      error: res.error ? translateNativeErrorMessage(res.error) : undefined,
    };
  }
  return {
    hasPending: true,
    info: {
      id: res.id,
      fileName: res.fileName || 'save.bin',
      kind: res.kind || 'unknown',
      size: res.size ?? 0,
      headBytes: res.headBase64 ? base64ToUint8(res.headBase64) : new Uint8Array(0),
    },
  };
}

export async function readIncomingBytes(id: string): Promise<Uint8Array> {
  const { base64 } = await SaveStorage.readIncomingBytes({ id });
  return base64ToUint8(base64);
}

export async function importIncomingToDir(
  options: ImportIncomingOptions
): Promise<ImportIncomingResult> {
  return await SaveStorage.importIncomingToDir({
    id: options.id,
    treeUri: options.treeUri,
    fileName: options.fileName,
    conflictMode: options.conflictMode ?? 'auto-rename',
    backup: options.backup ?? true,
    patchMagic: options.patchMagic,
    magicOffset: options.magicOffset,
    base64Override: options.bytesOverride ? uint8ToBase64(options.bytesOverride) : undefined,
  });
}

export async function discardIncoming(id: string): Promise<void> {
  try {
    await SaveStorage.discardIncoming({ id });
  } catch {
  }
}

export async function downloadAndInstallAndroidUpdate(options: {
  url: string;
  fileName: string;
  expectedSha256?: string;
}): Promise<{ status: 'installing' | 'need_install_permission'; sha256: string }> {
  return SaveStorage.downloadAndInstallUpdate(options);
}

export async function fetchHttpsTextNative(url: string): Promise<string> {
  const res = await SaveStorage.fetchHttpsText({ url });
  return res.text ?? '';
}

export async function installDownloadedAndroidUpdate(): Promise<{
  status: 'installing' | 'need_install_permission';
}> {
  return SaveStorage.installDownloadedUpdate();
}

export function onAndroidUpdateProgress(
  listener: (event: { phase: string; downloaded: number; total: number; percent: number }) => void
): Promise<PluginListenerHandle> {
  return SaveStorage.addListener('updateDownloadProgress', listener);
}

export async function exitAndroidApp(): Promise<void> {
  try {
    await SaveStorage.exitApp();
  } catch {
  }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(reader.error ?? new Error('FileReader failed'));
    reader.readAsDataURL(blob);
  });
}

export async function saveExportFileNative(
  fileName: string,
  mimeType: string,
  category: 'image' | 'json' | 'file',
  data: Blob | Uint8Array
): Promise<{ saved: boolean; location: string } | null> {
  try {
    const base64 = data instanceof Uint8Array ? uint8ToBase64(data) : await blobToBase64(data);
    const res = await SaveStorage.saveExportFile({
      fileName,
      mimeType,
      category,
      base64,
    });
    return res?.saved ? res : null;
  } catch {
    return null;
  }
}

export async function copyTextNative(text: string, label?: string): Promise<boolean> {
  try {
    const res = await SaveStorage.copyText({ text, label });
    return Boolean(res?.copied);
  } catch {
    return false;
  }
}

export async function shareTextNative(text: string, title?: string): Promise<boolean> {
  try {
    const res = await SaveStorage.shareText({ text, title });
    return Boolean(res?.shared);
  } catch {
    return false;
  }
}

const uriMeta = new Map<string, { treeUri: string; name: string; kind: SaveKind }>();

const CHUNK_SIZE = 0x8000;
const customDirsKey = (kind: SaveKind) => `terraflora.androidCustomDirs.${kind}`;
const builtInSafKey = (kind: SaveKind, editionKey: 'global' | 'cn') =>
  `terraflora.androidBuiltInUri.${kind}.${editionKey}`;

function uint8ToBase64(bytes: Uint8Array): string {
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += CHUNK_SIZE) {
    const slice = bytes.subarray(i, Math.min(i + CHUNK_SIZE, bytes.length));
    parts.push(String.fromCharCode(...slice));
  }
  return btoa(parts.join(''));
}

function base64ToUint8(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function extOf(name: string): string {
  const i = name.lastIndexOf('.');
  return i >= 0 ? name.slice(i) : '';
}

function baseOf(name: string): string {
  const i = name.lastIndexOf('.');
  return i >= 0 ? name.slice(0, i) : name;
}

function ensureSaveExtension(name: string, kind: SaveKind): string {
  const ext = `.${saveExtOf(kind)}`;
  return name.toLowerCase().endsWith(ext) ? name : `${name}${ext}`;
}

function isFsPath(target: string): boolean {
  return target.startsWith('/');
}

export function inferTreeUriFromChild(uri: string): string | null {
  if (isFsPath(uri)) {
    const slash = uri.lastIndexOf('/');
    return slash > 0 ? uri.slice(0, slash) : '/';
  }
  const m = /^(content:\/\/[^/]+\/tree\/[^/]+)\/document\//.exec(uri);
  return m ? m[1] : null;
}

function inferFileNameFromUri(uri: string): string | null {
  if (isFsPath(uri)) {
    const slash = uri.lastIndexOf('/');
    return slash >= 0 ? uri.slice(slash + 1) : uri;
  }
  try {
    const decoded = decodeURIComponent(uri);
    const tail = decoded.split('/').pop() || '';
    const colon = tail.lastIndexOf(':');
    return colon >= 0 ? tail.slice(colon + 1) : tail || null;
  } catch {
    return null;
  }
}

function resolveTreeContext(path: string, fallbackKind?: SaveKind): { treeUri: string | null; fileName: string | null } {
  const meta = uriMeta.get(path);
  const treeUri = meta?.treeUri || inferTreeUriFromChild(path) || (fallbackKind ? getCustomDir(fallbackKind) : null);
  const fileName = meta?.name || inferFileNameFromUri(path);
  return { treeUri, fileName };
}

function inferKindFromName(name: string | null): SaveKind | null {
  if (!name) return null;
  const lower = name.toLowerCase();
  if (lower.endsWith('.plr')) return 'player';
  if (lower.endsWith('.wld')) return 'world';
  return null;
}

function requireTreeUri(entry: { path: string; kind: SaveKind }): string {
  const { treeUri } = resolveTreeContext(entry.path, entry.kind);
  if (!treeUri) {
    throw new Error(t('errors.save.missingDirAuth'));
  }
  return treeUri;
}

export function getCustomSources(kind: SaveKind): StoredCustomSource[] {
  try {
    const raw = localStorage.getItem(customDirsKey(kind));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveCustomSources(kind: SaveKind, list: StoredCustomSource[]) {
  try {
    localStorage.setItem(customDirsKey(kind), JSON.stringify(list));
  } catch {
    // 忽略存储异常
  }
}

export function addCustomSource(kind: SaveKind, path: string): SaveSource {
  const existing = getCustomSources(kind);
  const duplicate = existing.find((item) => item.path === path);
  if (duplicate) {
    return { ...duplicate, edition: 'relogic', isCustom: true };
  }

  const parts = splitSaveDir(path);
  let label = parts.name || t('common.dialog.customDir');
  if ((label === 'Players' || label === 'Worlds') && parts.prefix) {
    const parent = parts.prefix.replace(/[\\/]+$/, '').split(/[\\/]/).pop();
    if (parent) label = `${parent}/${label}`;
  }
  const entry: StoredCustomSource = {
    id: `custom:${Date.now().toString(36)}`,
    label,
    path,
  };
  saveCustomSources(kind, [...existing, entry]);
  return { ...entry, edition: 'relogic', isCustom: true };
}

export function removeCustomSource(kind: SaveKind, id: string) {
  saveCustomSources(
    kind,
    getCustomSources(kind).filter((item) => item.id !== id)
  );
}

export function saveBuiltInSafSource(kind: SaveKind, key: 'global' | 'cn', uri: string) {
  try {
    localStorage.setItem(builtInSafKey(kind, key), uri);
  } catch {
    // 忽略存储异常
  }
}

function getBuiltInSafSource(kind: SaveKind, key: 'global' | 'cn'): string | null {
  try {
    return localStorage.getItem(builtInSafKey(kind, key));
  } catch {
    return null;
  }
}

function clearBuiltInSafSource(kind: SaveKind, key: 'global' | 'cn') {
  try {
    localStorage.removeItem(builtInSafKey(kind, key));
  } catch {
    // 忽略存储异常
  }
}

export async function getAndroidShizukuStatus(): Promise<{
  installed: boolean;
  running: boolean;
  granted: boolean;
}> {
  return SaveStorage.getShizukuStatus();
}

export async function listAndroidShizukuDir(
  path = '/storage/emulated/0',
  kind: AndroidBrowserKind = 'player',
  extensions?: string[]
): Promise<{ path: string; dirs: string[]; files: ShizukuDirFileEntry[]; saveCount: number }> {
  const res = await SaveStorage.listShizukuDir({ path, kind, extensions });
  return {
    path: res.path,
    dirs: res.dirs ?? [],
    files: res.files ?? [],
    saveCount: res.saveCount ?? 0,
  };
}

export async function authorizeAndroidShizuku(): Promise<boolean> {
  const status = await SaveStorage.getShizukuStatus();
  if (!status.installed) {
    throw new Error(t('errors.save.shizukuNotInstalled'));
  }
  if (!status.running) {
    throw new Error(t('errors.native.SHIZUKU_NOT_RUNNING'));
  }
  if (status.granted) return true;
  const { granted } = await SaveStorage.requestShizukuPermission();
  return granted;
}

export async function pickAndroidFolder(initialRelativePath?: string): Promise<string | null> {
  const res = await SaveStorage.pickSaveFolder(initialRelativePath ? { initialRelativePath } : {});
  if (res.cancelled || !res.uri) return null;
  return res.uri;
}

/** 优先打开 Shizuku 内置目录浏览器，仅在用户主动选择「系统选择器」时回退 SAF */
export async function pickAndroidFolderViaShizuku(
  kind: SaveKind,
  initialPath?: string
): Promise<string | null> {
  const res = await openAndroidShizukuBrowser({
    kind,
    mode: 'folder',
    initialPath,
  });
  if (res.type === 'folder') return res.path;
  if (res.type === 'fallbackSaf') return pickAndroidFolder();
  return null;
}

/** 通过 Android 系统 SAF 选择单个存档文件（兜底） */
export async function pickAndroidSaveFileViaSaf(kind: SaveKind) {
  const res = await SaveStorage.pickSaveFile();
  if (res.cancelled || !res.base64) return null;
  const bytes = base64ToUint8(res.base64);
  const defaultName = kind === 'player' ? 'character.plr' : 'world.wld';
  const name = res.name || defaultName;
  if (res.uri) {
    const treeUri = inferTreeUriFromChild(res.uri) || '';
    uriMeta.set(res.uri, { treeUri, name, kind });
  }
  return {
    file: new File([bytes as unknown as BlobPart], name, {
      lastModified: res.modifiedMs || Date.now(),
    }),
    sourcePath: res.uri ?? null,
  };
}

/** 打开 Shizuku 内置浏览器批量选择 .map 小地图文件，并读取其字节 */
export async function pickAndroidMapFilesViaShizuku(
  initialPath?: string
): Promise<
  | { fallbackSaf: true }
  | { fallbackSaf: false; files: { name: string; path: string; bytes: Uint8Array }[] }
  | null
> {
  const res = await openAndroidShizukuBrowser({
    kind: 'map',
    mode: 'files',
    initialPath: initialPath || '/storage/emulated/0/Android/data',
    extensions: ['.map'],
  });
  if (res.type === 'fallbackSaf') return { fallbackSaf: true };
  if (res.type !== 'files' || res.files.length === 0) return null;
  const files = await Promise.all(
    res.files.map(async (f) => ({
      name: f.name,
      path: f.path,
      bytes: await androidAdapter.readSaveBytes(f.path),
    }))
  );
  return { fallbackSaf: false, files };
}

export async function discoverAndroidSources(kind: SaveKind): Promise<DiscoverAndroidSourcesResult> {
  const res = await SaveStorage.discoverSaveSources({ kind });
  const sources: AndroidSaveSource[] = [...(res.sources ?? [])];

  const globalSaf = getBuiltInSafSource(kind, 'global');
  if (globalSaf && !sources.some((s) => s.id === 'global')) {
    const check = await SaveStorage.checkFolderAccess({ uri: globalSaf }).catch(() => ({ accessible: false }));
    if (check.accessible) {
      sources.push({
        id: 'global',
        label: t('common.edition.relogic'),
        path: globalSaf,
        edition: 'relogic',
        kindTag: 'global',
        isCustom: false,
      });
    } else {
      clearBuiltInSafSource(kind, 'global');
    }
  }

  const cnSaf = getBuiltInSafSource(kind, 'cn');
  if (cnSaf && !sources.some((s) => s.edition === 'xindong')) {
    const check = await SaveStorage.checkFolderAccess({ uri: cnSaf }).catch(() => ({ accessible: false }));
    if (check.accessible) {
      sources.push({
        id: 'cn:saf',
        label: t('common.edition.xindong'),
        path: cnSaf,
        edition: 'xindong',
        kindTag: 'cn',
        isCustom: false,
      });
    } else {
      clearBuiltInSafSource(kind, 'cn');
    }
  }

  for (const item of getCustomSources(kind)) {
    if (sources.some((s) => s.path === item.path)) continue;
    const check = await SaveStorage.checkFolderAccess({ uri: item.path }).catch(() => ({
      accessible: false,
      transientOffline: false,
    }));
    if (check.accessible) {
      sources.push({
        id: item.id,
        label: item.label,
        path: item.path,
        edition: 'relogic',
        kindTag: 'custom',
        isCustom: true,
      });
    }
  }

  return {
    sources,
    installed: res.installed,
    running: res.running,
    granted: res.granted,
  };
}

export async function writeNewSaveInDir(
  dir: string,
  fileName: string,
  bytes: Uint8Array,
  kind: SaveKind = 'player'
): Promise<WriteSaveResult> {
  const safeName = ensureSaveExtension(fileName, kind);
  const created = await SaveStorage.upsertChildInTree({
    treeUri: dir,
    fileName: safeName,
    base64: uint8ToBase64(bytes),
  });
  uriMeta.set(created.uri, { treeUri: dir, name: created.name || safeName, kind });
  return { path: created.uri, backupPath: null };
}

export const androidAdapter: SaveStorageAdapter = {
  kind: 'android',
  capabilities: {
    nativeLibrary: true,
    writeBack: true,
    pickFolder: true,
    pickFile: true,
    saveAsDialog: true,
    showInFolder: false,
    shareFile: true,
  },

  async resolveDefaultDirs() {
    const [p, w] = await Promise.all([
      discoverAndroidSources('player'),
      discoverAndroidSources('world'),
    ]);
    return {
      players: p.sources[0]?.path ?? '',
      worlds: w.sources[0]?.path ?? '',
    };
  },

  async resolveSaveDir(kind) {
    const custom = getCustomDir(kind);
    if (custom) {
      const check = await SaveStorage.checkFolderAccess({ uri: custom }).catch(() => ({
        accessible: false,
        transientOffline: false,
      }));
      if (check.accessible) return custom;
      if (!check.transientOffline) setCustomDir(kind, null);
    }
    const { sources } = await discoverAndroidSources(kind);
    return sources[0]?.path ?? '';
  },

  async pickSaveFolder() {
    return pickAndroidFolderViaShizuku('player');
  },

  async pickSaveFile(kind) {
    const ext = kind === 'world' ? '.wld' : '.plr';
    const picked = await openAndroidShizukuBrowser({
      kind,
      mode: 'file',
      initialPath: '/storage/emulated/0/Android/data',
      extensions: [ext],
    });
    if (picked.type === 'fallbackSaf') {
      return pickAndroidSaveFileViaSaf(kind);
    }
    if (picked.type !== 'files' || picked.files.length === 0) return null;
    const target = picked.files[0];
    const bytes = await this.readSaveBytes(target.path);
    return {
      file: new File([bytes as unknown as BlobPart], target.name, {
        lastModified: target.modifiedMs || Date.now(),
      }),
      sourcePath: target.path,
    };
  },

  async listSaveLibrary(dir, kind) {
    if (!dir) return [];
    let entries: NativeSaveEntry[] = [];
    try {
      const res = await SaveStorage.listSavesIn({ uri: dir });
      entries = res.entries ?? [];
    } catch {
      return [];
    }

    const primaries: SaveEntry[] = [];
    const backups: SaveBackupEntry[] = [];

    for (const entry of entries) {
      const classified = classifySaveFileName(entry.name, kind);
      if (!classified) continue;
      uriMeta.set(entry.path, { treeUri: dir, name: entry.name, kind });

      if (classified.role === 'primary') {
        primaries.push({
          name: entry.name,
          path: entry.path,
          kind,
          size: entry.size,
          modifiedMs: entry.modifiedMs,
        });
      } else {
        backups.push({
          name: entry.name,
          path: entry.path,
          kind,
          ownerBase: classified.ownerBase,
          source: classified.source,
          size: entry.size,
          modifiedMs: entry.modifiedMs,
        });
      }
    }

    return groupSavesWithBackups(primaries, backups, kind);
  },

  async listSavesIn(dir, kind) {
    const items = await this.listSaveLibrary(dir, kind);
    return items.map((item) => item.primary).filter((x): x is SaveEntry => x !== null);
  },

  async readSaveBytes(path) {
    const { base64 } = await SaveStorage.readSaveBytes({ uri: path });
    return base64ToUint8(base64);
  },

  async readSaveHead(path, maxBytes = 65536) {
    const { base64 } = await SaveStorage.readSaveBytes({ uri: path, maxBytes });
    return base64ToUint8(base64);
  },

  async writeSaveBytes(path: string, bytes: Uint8Array, options?: WriteSaveOptions): Promise<WriteSaveResult> {
    const shouldBackup = options?.backup !== false;
    if (isFsPath(path)) {
      const res = await SaveStorage.writeSaveBytes({
        uri: path,
        base64: uint8ToBase64(bytes),
        backup: shouldBackup,
      });
      return { path: res.path, backupPath: res.backupPath ?? null };
    }

    const inferredKind = uriMeta.get(path)?.kind ?? inferKindFromName(inferFileNameFromUri(path)) ?? undefined;
    const { treeUri, fileName } = resolveTreeContext(path, inferredKind);
    let backupPath: string | null = null;

    if (shouldBackup && treeUri && fileName && (fileName.toLowerCase().endsWith('.plr') || fileName.toLowerCase().endsWith('.wld'))) {
      try {
        const { base64: oldB64 } = await SaveStorage.readSaveBytes({ uri: path });
        if (oldB64) {
          const backupName = autoBackupPathFor(fileName);
          const created = await SaveStorage.upsertChildInTree({
            treeUri,
            fileName: backupName,
            base64: oldB64,
          });
          backupPath = created.uri;
          const kind = inferKindFromName(fileName);
          if (kind) {
            uriMeta.set(created.uri, { treeUri, name: created.name || backupName, kind });
          }
        }
      } catch {
        // 独立单文件无目录权限时直接覆盖写回原文件
      }
    }

    await SaveStorage.writeSaveBytes({
      uri: path,
      base64: uint8ToBase64(bytes),
    });
    return { path, backupPath };
  },

  async saveBytesAs(defaultName: string, bytes: Uint8Array, kind: SaveKind): Promise<WriteSaveResult | null> {
    const fallback = kind === 'player' ? 'character.plr' : 'world.wld';
    const safeName = ensureSaveExtension(defaultName || fallback, kind);
    const res = await SaveStorage.saveBytesAs({
      defaultName: safeName,
      base64: uint8ToBase64(bytes),
    });
    if (res.cancelled || !res.uri) return null;
    uriMeta.set(res.uri, { treeUri: '', name: res.name || safeName, kind });
    return { path: res.uri, backupPath: null };
  },

  async renameSave(entry, newBase, options?: RenameSaveOptions) {
    const validBase = validateSaveBaseName(newBase);
    const oldBase = baseOf(entry.name);
    const ext = extOf(entry.name);
    const newName = `${validBase}${ext}`;
    if (newName === entry.name) return entry.path;

    const treeUri = resolveTreeContext(entry.path, entry.kind).treeUri;
    let siblingEntries: Array<{ name: string; path: string }> = [];
    if (treeUri) {
      const { entries } = await SaveStorage.listSavesIn({ uri: treeUri });
      siblingEntries = entries ?? [];
      const clash = siblingEntries.some(
        (item) => item.name.toLowerCase() === newName.toLowerCase() && item.path !== entry.path
      );
      if (clash) {
        throw new Error(t('errors.save.fileExists', { name: newName }));
      }
    }

    const backupPlan = treeUri
      ? planRelatedBackupRenames(
          siblingEntries.map((item) => item.name),
          entry.kind,
          oldBase,
          validBase
        )
      : { items: [], conflict: null };
    if (backupPlan.conflict) {
      throw new Error(t('errors.save.backupExists', { name: backupPlan.conflict }));
    }
    const siblingByName = new Map(siblingEntries.map((item) => [item.name, item]));

    let mapDirConflictMode: 'none' | 'error' | 'replace' | 'merge' = 'none';
    if (entry.kind === 'player' && treeUri && oldBase !== validBase) {
      const mapCheck = await SaveStorage.renameSubDir({
        treeUri,
        oldName: oldBase,
        newName: validBase,
        checkOnly: true,
      });
      if (mapCheck.existed) {
        if (mapCheck.conflict) {
          if (mapCheck.conflictIsDir === false) {
            throw new Error(t('errors.save.mapDirExists', { name: validBase }));
          }
          if (mapCheck.conflictIsEmpty) {
            mapDirConflictMode = 'replace';
          } else {
            const resolution = options?.mapDirConflict;
            if (!resolution) {
              throw new MapDirConflictError(validBase, t('errors.save.mapDirExists', { name: validBase }));
            }
            mapDirConflictMode = resolution === 'keep-existing' ? 'none' : resolution;
          }
        } else {
          mapDirConflictMode = 'error';
        }
      }
    }

    const res = await SaveStorage.renameUri({ uri: entry.path, newName });
    if (mapDirConflictMode !== 'none' && treeUri) {
      try {
        const mapRes = await SaveStorage.renameSubDir({
          treeUri,
          oldName: oldBase,
          newName: validBase,
          conflictMode: mapDirConflictMode,
        });
        if (!mapRes.renamed) {
          throw new Error(t('errors.save.mapDirStateChanged'));
        }
      } catch (err) {
        try {
          await SaveStorage.renameUri({ uri: res.uri, newName: entry.name });
        } catch (rollbackErr) {
          const origMsg = err instanceof Error ? err.message : String(err);
          const rbMsg = rollbackErr instanceof Error ? rollbackErr.message : String(rollbackErr);
          throw new Error(
            t('errors.save.mapDirRenameRollbackFailed', {
              origMsg,
              rbMsg,
              newName,
              oldBase,
            })
          );
        }
        throw err;
      }
    }

    const renamedBackups: Array<{ oldUri: string; newUri: string; oldName: string; newName: string }> = [];
    try {
      for (const item of backupPlan.items) {
        const srcEntry = siblingByName.get(item.oldName);
        if (!srcEntry) continue;
        const bRes = await SaveStorage.renameUri({ uri: srcEntry.path, newName: item.newName });
        renamedBackups.push({
          oldUri: srcEntry.path,
          newUri: bRes.uri,
          oldName: item.oldName,
          newName: bRes.name || item.newName,
        });
      }
    } catch (err) {
      for (let i = renamedBackups.length - 1; i >= 0; i--) {
        const done = renamedBackups[i];
        await SaveStorage.renameUri({ uri: done.newUri, newName: done.oldName }).catch(() => {});
      }
      if (mapDirConflictMode === 'error' && treeUri) {
        await SaveStorage.renameSubDir({ treeUri, oldName: validBase, newName: oldBase }).catch(() => {});
      }
      await SaveStorage.renameUri({ uri: res.uri, newName: entry.name }).catch(() => {});
      throw err;
    }

    for (const done of renamedBackups) {
      uriMeta.delete(done.oldUri);
      uriMeta.set(done.newUri, {
        treeUri: treeUri || '',
        name: done.newName,
        kind: entry.kind,
      });
    }

    const oldMeta = uriMeta.get(entry.path);
    uriMeta.delete(entry.path);
    uriMeta.set(res.uri, {
      treeUri: oldMeta?.treeUri || treeUri || '',
      name: res.name || newName,
      kind: entry.kind,
    });
    return res.uri;
  },

  async copySave(entry) {
    const treeUri = requireTreeUri(entry);
    const { entries } = await SaveStorage.listSavesIn({ uri: treeUri });
    const existingNames = new Set(entries.map((item) => item.name.toLowerCase()));
    const base = baseOf(entry.name);
    const ext = extOf(entry.name);
    let targetName = '';
    for (let n = 1; ; n++) {
      const suffix =
        n === 1 ? t('common.copyModal.copySuffix') : t('common.copyModal.copySuffixNum', { n });
      const candidate = `${base}${suffix}${ext}`;
      if (!existingNames.has(candidate.toLowerCase())) {
        targetName = candidate;
        break;
      }
    }

    const { base64 } = await SaveStorage.readSaveBytes({ uri: entry.path });
    const created = await SaveStorage.upsertChildInTree({ treeUri, fileName: targetName, base64 });
    uriMeta.set(created.uri, { treeUri, name: created.name || targetName, kind: entry.kind });
    return created.uri;
  },

  async copySaveToDir(entry: SaveEntry, options: CopySaveToDirOptions): Promise<CopySaveToDirResult> {
    const safeName = ensureSaveExtension(options.fileName || entry.name, entry.kind);
    const res = await SaveStorage.copySaveToDir({
      sourceUri: entry.path,
      treeUri: options.targetDir,
      fileName: safeName,
      conflictMode: options.conflictMode ?? 'auto-rename',
      backup: options.backup ?? true,
      patchMagic: options.patchMagic,
      magicOffset: options.magicOffset,
      base64Override: options.bytesOverride ? uint8ToBase64(options.bytesOverride) : undefined,
    });
    uriMeta.set(res.path, {
      treeUri: options.targetDir,
      name: res.name || safeName,
      kind: entry.kind,
    });
    return {
      path: res.path,
      name: res.name || safeName,
      backupPath: res.backupPath ?? null,
    };
  },

  async shareSaveFile(path: string, fileName: string, title?: string): Promise<boolean> {
    const res = await SaveStorage.shareFile({
      uri: path,
      fileName,
      mimeType: 'application/octet-stream',
      title,
    });
    return Boolean(res?.shared);
  },

  async backupSave(entry) {
    const treeUri = requireTreeUri(entry);
    const { entries } = await SaveStorage.listSavesIn({ uri: treeUri });
    const existingNames = new Set(entries.map((item) => item.name.toLowerCase()));
    const base = baseOf(entry.name);
    const ext = saveExtOf(entry.kind);
    const stamp = formatBackupStamp();
    let targetName = '';
    for (let n = 0; ; n++) {
      const candidate = manualBackupNameFor(base, ext, stamp, n);
      if (!existingNames.has(candidate.toLowerCase())) {
        targetName = candidate;
        break;
      }
    }

    const { base64 } = await SaveStorage.readSaveBytes({ uri: entry.path });
    const created = await SaveStorage.upsertChildInTree({ treeUri, fileName: targetName, base64 });
    uriMeta.set(created.uri, { treeUri, name: created.name || targetName, kind: entry.kind });
    return created.uri;
  },

  async restoreBackup(backup) {
    const treeUri = requireTreeUri(backup);
    const bytes = await this.readSaveBytes(backup.path);
    const ext = saveExtOf(backup.kind);
    const targetName = `${backup.ownerBase}.${ext}`;

    const { entries } = await SaveStorage.listSavesIn({ uri: treeUri });
    const existing = entries.find((item) => item.name.toLowerCase() === targetName.toLowerCase());
    if (existing) {
      uriMeta.set(existing.path, { treeUri, name: existing.name, kind: backup.kind });
      return this.writeSaveBytes(existing.path, bytes, { backup: true });
    }

    const created = await SaveStorage.upsertChildInTree({
      treeUri,
      fileName: targetName,
      base64: uint8ToBase64(bytes),
    });
    uriMeta.set(created.uri, { treeUri, name: created.name || targetName, kind: backup.kind });
    return { path: created.uri, backupPath: null };
  },

  async deleteSave(entry) {
    await SaveStorage.deleteUri({ uri: entry.path });
    uriMeta.delete(entry.path);
  },

  async deletePath(path) {
    await SaveStorage.deleteUri({ uri: path });
    uriMeta.delete(path);
  },
};

function sanitizeAndroidMapSegment(raw: string): string {
  const cleaned = raw.trim().replace(/[\\/]/g, '');
  if (!cleaned || cleaned === '.' || cleaned === '..') {
    throw new Error(t('errors.save.invalidMapDirName'));
  }
  return cleaned;
}

export async function listAndroidPlayerMapFiles(
  parentDirUri: string,
  playerBase: string
): Promise<PlayerMapFileEntry[]> {
  if (!parentDirUri || !playerBase) return [];
  const subDir = sanitizeAndroidMapSegment(playerBase);
  const res = await SaveStorage.listSavesIn({ uri: parentDirUri, subDir });
  const entries = (res.entries ?? []).filter((e) => e.name.toLowerCase().endsWith('.map'));
  return entries
    .map((e) => ({
      name: e.name,
      path: e.path,
      size: e.size,
      modifiedMs: e.modifiedMs,
    }))
    .sort((a, b) => b.modifiedMs - a.modifiedMs || a.name.localeCompare(b.name));
}

export async function writeAndroidPlayerMapFile(
  parentDirUri: string,
  playerBase: string,
  fileName: string,
  bytes: Uint8Array
): Promise<WriteSaveResult> {
  const subDir = sanitizeAndroidMapSegment(playerBase);
  const safeName = sanitizeAndroidMapSegment(fileName);
  const finalName = safeName.toLowerCase().endsWith('.map') ? safeName : `${safeName}.map`;
  const created = await SaveStorage.upsertChildInTree({
    treeUri: parentDirUri,
    subDir,
    fileName: finalName,
    base64: uint8ToBase64(bytes),
  });
  return { path: created.uri, backupPath: null };
}
