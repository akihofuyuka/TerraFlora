import { getStorageAdapter, type SaveBackupEntry, type SaveEntry, type WriteSaveResult } from './saveStorage';

export async function renameSave(entry: SaveEntry, newBase: string): Promise<string> {
  return getStorageAdapter().renameSave(entry, newBase);
}

export async function copySave(entry: SaveEntry): Promise<string> {
  return getStorageAdapter().copySave(entry);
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
