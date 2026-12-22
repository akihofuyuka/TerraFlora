import { t } from '@/i18n';
import {
  getStorageAdapter,
  type CopySaveToDirOptions,
  type CopySaveToDirResult,
  type MapDirConflictResolution,
  type RenameSaveOptions,
  type SaveBackupEntry,
  type SaveEntry,
  type WriteSaveResult,
} from './saveStorage';
import { MapDirConflictError, isMapDirConflictError } from './types';

export { MapDirConflictError, isMapDirConflictError };
export type { MapDirConflictResolution, RenameSaveOptions };

export async function renameSave(
  entry: SaveEntry,
  newBase: string,
  options?: RenameSaveOptions
): Promise<string> {
  return getStorageAdapter().renameSave(entry, newBase, options);
}

export async function copySave(entry: SaveEntry): Promise<string> {
  return getStorageAdapter().copySave(entry);
}

export async function copySaveToDir(
  entry: SaveEntry,
  options: CopySaveToDirOptions
): Promise<CopySaveToDirResult> {
  const adapter = getStorageAdapter();
  if (!adapter.copySaveToDir) {
    throw new Error(t('errors.save.crossDirCopyUnsupported'));
  }
  return adapter.copySaveToDir(entry, options);
}

export async function shareSaveFile(
  path: string,
  fileName: string,
  title?: string
): Promise<boolean> {
  const adapter = getStorageAdapter();
  if (adapter.shareSaveFile) {
    return adapter.shareSaveFile(path, fileName, title);
  }
  return false;
}

export async function backupSave(entry: SaveEntry): Promise<string> {
  return getStorageAdapter().backupSave(entry);
}

export async function restoreBackup(backup: SaveBackupEntry): Promise<WriteSaveResult> {
  return getStorageAdapter().restoreBackup(backup);
}

export async function deleteSave(entry: SaveEntry): Promise<void> {
  return getStorageAdapter().deleteSave(entry);
}

export async function deletePath(path: string): Promise<void> {
  return getStorageAdapter().deletePath(path);
}

export async function showInFolder(path: string): Promise<void> {
  const adapter = getStorageAdapter();
  if (!adapter.showInFolder) return;
  await adapter.showInFolder(path);
}
