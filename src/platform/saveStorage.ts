import { Capacitor } from '@capacitor/core';
import {
  addCustomSource,
  androidAdapter,
  authorizeAndroidShizuku,
  consumePendingIncoming,
  discardIncoming,
  discoverAndroidSources,
  getAndroidShizukuStatus,
  importIncomingToDir,
  listAndroidShizukuDir,
  pickAndroidFolder,
  readIncomingBytes,
  removeCustomSource,
  saveBuiltInSafSource,
  writeNewSaveInDir,
  type AndroidSaveSource,
  type ConsumePendingIncomingResult,
  type ImportIncomingOptions,
  type ImportIncomingResult,
  type IncomingSaveInfo,
  type IncomingSaveKind,
} from './androidAdapter';
import { tauriAdapter } from './tauriAdapter';
import type {
  PickedSaveFile,
  SaveEntry,
  SaveKind,
  SaveLibraryItem,
  SaveStorageAdapter,
  WriteSaveOptions,
  WriteSaveResult,
} from './types';
import { webAdapter } from './webAdapter';

export type {
  BackupSource,
  PickedSaveFile,
  PlatformKind,
  SaveBackupEntry,
  SaveEntry,
  SaveKind,
  SaveLibraryItem,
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
  readIncomingBytes,
  removeCustomSource,
  saveBuiltInSafSource,
  writeNewSaveInDir,
};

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
      return decoded.slice('primary:'.length) || '内部存储';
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
