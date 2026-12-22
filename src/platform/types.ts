import type { BackupSource, SaveBackupEntry, SaveLibraryItem } from './backups';

export type { BackupSource, SaveBackupEntry, SaveLibraryItem };

export type SaveKind = 'player' | 'world';
export type PlatformKind = 'web' | 'tauri' | 'android';

export type SaveSourceKindTag = 'global' | 'cn' | 'default' | 'steam' | 'custom';

export interface SaveSource {
  id: string;
  label: string;
  path: string;
  edition: 'relogic' | 'xindong';
  isCustom: boolean;
  kindTag?: SaveSourceKindTag;
  accountId?: string;
}

export interface SaveEntry {
  name: string;
  path: string;
  kind: SaveKind;
  size: number;
  modifiedMs: number;
}

export interface StorageCapabilities {
  nativeLibrary: boolean;
  writeBack: boolean;
  pickFolder: boolean;
  pickFile: boolean;
  saveAsDialog: boolean;
  showInFolder: boolean;
  shareFile: boolean;
}

export interface CopySaveToDirOptions {
  targetDir: string;
  fileName: string;
  conflictMode?: 'auto-rename' | 'overwrite';
  backup?: boolean;
  patchMagic?: 'relogic' | 'xindong';
  magicOffset?: number;
  bytesOverride?: Uint8Array;
}

export interface CopySaveToDirResult {
  path: string;
  name: string;
  backupPath: string | null;
}

export interface WriteSaveOptions {
  backup?: boolean;
}

export interface WriteSaveResult {
  path: string;
  backupPath: string | null;
}

export interface PlayerMapFileEntry {
  name: string;
  path: string;
  size: number;
  modifiedMs: number;
}

export interface PickedSaveFile {
  file: File;
  sourcePath: string | null;
}

export type MapDirConflictResolution = 'replace' | 'merge' | 'keep-existing';

export interface RenameSaveOptions {
  mapDirConflict?: MapDirConflictResolution;
}

export class MapDirConflictError extends Error {
  readonly code = 'MAP_DIR_CONFLICT' as const;
  readonly targetDirName: string;

  constructor(targetDirName: string, message?: string) {
    super(message || targetDirName);
    this.name = 'MapDirConflictError';
    this.targetDirName = targetDirName;
  }
}

export function isMapDirConflictError(err: unknown): err is MapDirConflictError {
  return (
    err instanceof MapDirConflictError ||
    (typeof err === 'object' &&
      err !== null &&
      (err as { code?: unknown }).code === 'MAP_DIR_CONFLICT' &&
      typeof (err as { targetDirName?: unknown }).targetDirName === 'string')
  );
}

export interface SaveStorageAdapter {
  readonly kind: PlatformKind;
  readonly capabilities: StorageCapabilities;

  resolveDefaultDirs(): Promise<{ players: string; worlds: string }>;
  resolveSaveDir(kind: SaveKind): Promise<string>;
  pickSaveFolder(): Promise<string | null>;
  pickSaveFile(kind: SaveKind): Promise<PickedSaveFile | null>;
  listSavesIn(dir: string, kind: SaveKind): Promise<SaveEntry[]>;
  listSaveLibrary(dir: string, kind: SaveKind): Promise<SaveLibraryItem[]>;
  readSaveBytes(path: string): Promise<Uint8Array>;
  readSaveHead(path: string, maxBytes?: number): Promise<Uint8Array>;
  writeSaveBytes(path: string, bytes: Uint8Array, options?: WriteSaveOptions): Promise<WriteSaveResult>;
  saveBytesAs(defaultName: string, bytes: Uint8Array, kind: SaveKind): Promise<WriteSaveResult | null>;
  renameSave(entry: SaveEntry, newBase: string, options?: RenameSaveOptions): Promise<string>;
  copySave(entry: SaveEntry): Promise<string>;
  copySaveToDir?(entry: SaveEntry, options: CopySaveToDirOptions): Promise<CopySaveToDirResult>;
  backupSave(entry: SaveEntry): Promise<string>;
  restoreBackup(backup: SaveBackupEntry): Promise<WriteSaveResult>;
  deleteSave(entry: SaveEntry): Promise<void>;
  deletePath(path: string): Promise<void>;
  showInFolder?(path: string): Promise<void>;
  shareSaveFile?(path: string, fileName: string, title?: string): Promise<boolean>;
}
