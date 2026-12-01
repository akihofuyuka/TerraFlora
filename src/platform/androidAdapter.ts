import { registerPlugin } from '@capacitor/core';
import { formatBackupStamp, validateSaveBaseName } from './atomicWrite';
import {
  autoBackupPathFor,
  classifySaveFileName,
  groupSavesWithBackups,
  manualBackupNameFor,
  saveExtOf,
  type SaveBackupEntry,
} from './backups';
import { getCustomDir, setCustomDir } from './saveStorage';
import type {
  SaveEntry,
  SaveKind,
  SaveStorageAdapter,
  WriteSaveOptions,
  WriteSaveResult,
} from './types';

interface NativeSaveEntry {
  name: string;
  path: string;
  size: number;
  modifiedMs: number;
}

interface SaveStoragePlugin {
  pickSaveFolder(): Promise<{ cancelled: boolean; uri?: string }>;
  checkFolderAccess(options: { uri: string }): Promise<{ accessible: boolean }>;
  listSavesIn(options: { uri: string }): Promise<{ entries: NativeSaveEntry[] }>;
  readSaveBytes(options: { uri: string; maxBytes?: number }): Promise<{ base64: string }>;
  writeSaveBytes(options: { uri: string; base64: string }): Promise<{ path: string }>;
  upsertChildInTree(options: {
    treeUri: string;
    fileName: string;
    base64: string;
  }): Promise<{ uri: string; name: string }>;
  renameUri(options: { uri: string; newName: string }): Promise<{ uri: string; name: string }>;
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
}

const SaveStorage = registerPlugin<SaveStoragePlugin>('SaveStorage');

const uriMeta = new Map<string, { treeUri: string; name: string; kind: SaveKind }>();

const CHUNK_SIZE = 0x8000;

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

function inferTreeUriFromChild(uri: string): string | null {
  const m = /^(content:\/\/[^/]+\/tree\/[^/]+)\/document\//.exec(uri);
  return m ? m[1] : null;
}

function inferFileNameFromUri(uri: string): string | null {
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
    throw new Error('缺少存档文件夹授权，请先点击“更换文件夹”选择目标目录');
  }
  return treeUri;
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
  },

  async resolveDefaultDirs() {
    return { players: '', worlds: '' };
  },

  async resolveSaveDir(kind) {
    const custom = getCustomDir(kind);
    if (!custom) return '';
    try {
      const { accessible } = await SaveStorage.checkFolderAccess({ uri: custom });
      if (accessible) return custom;
    } catch {
      // 权限失效或目录不可访问时清除记录
    }
    setCustomDir(kind, null);
    return '';
  },

  async pickSaveFolder() {
    const res = await SaveStorage.pickSaveFolder();
    if (res.cancelled || !res.uri) return null;
    return res.uri;
  },

  async pickSaveFile(kind) {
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
    const inferredKind = uriMeta.get(path)?.kind ?? inferKindFromName(inferFileNameFromUri(path)) ?? undefined;
    const { treeUri, fileName } = resolveTreeContext(path, inferredKind);
    const shouldBackup = options?.backup !== false;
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
        // 独立打开外部单文件无目录权限时跳过自动备份，继续覆盖写回原文件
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

  async renameSave(entry, newBase) {
    const validBase = validateSaveBaseName(newBase);
    const ext = extOf(entry.name);
    const newName = `${validBase}${ext}`;
    if (newName === entry.name) return entry.path;

    const treeUri = resolveTreeContext(entry.path, entry.kind).treeUri;
    if (treeUri) {
      const { entries } = await SaveStorage.listSavesIn({ uri: treeUri });
      const clash = entries.some((item) => item.name.toLowerCase() === newName.toLowerCase() && item.path !== entry.path);
      if (clash) {
        throw new Error(`已存在同名文件：${newName}`);
      }
    }

    const res = await SaveStorage.renameUri({ uri: entry.path, newName });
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
      const suffix = n === 1 ? ' - 副本' : ` - 副本 (${n})`;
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
