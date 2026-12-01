import {
  atomicWriteWithBackup,
  formatBackupStamp,
  validateSaveBaseName,
  type AtomicFsOps,
} from './atomicWrite';
import {
  classifySaveFileName,
  groupSavesWithBackups,
  manualBackupNameFor,
  saveExtOf,
  type SaveBackupEntry,
} from './backups';
import { getCustomDir, setCustomDir } from './saveStorage';
import type {
  PickedSaveFile,
  SaveEntry,
  SaveKind,
  SaveLibraryItem,
  SaveStorageAdapter,
  WriteSaveOptions,
  WriteSaveResult,
} from './types';

async function tauriFs() {
  return import('@tauri-apps/plugin-fs');
}

async function tauriPath() {
  return import('@tauri-apps/api/path');
}

async function tauriDialog() {
  return import('@tauri-apps/plugin-dialog');
}

async function tauriCore() {
  return import('@tauri-apps/api/core');
}

/** 把用户选择的目录/文件加入运行时 fs scope（Rust 侧 allow_fs_path 命令） */
async function allowPath(path: string, recursive: boolean): Promise<void> {
  const { invoke } = await tauriCore();
  await invoke('allow_fs_path', { path, recursive });
}

const parentDir = (p: string) => p.replace(/[\\/][^\\/]+$/, '');
const basenameOf = (p: string) => p.split(/[\\/]/).pop() || p;
const extOf = (name: string) => {
  const i = name.lastIndexOf('.');
  return i >= 0 ? name.slice(i) : '';
};
const baseOf = (name: string) => {
  const i = name.lastIndexOf('.');
  return i >= 0 ? name.slice(0, i) : name;
};

function saveExtension(kind: SaveKind): string {
  return `.${saveExtOf(kind)}`;
}

function saveFilters(kind: SaveKind) {
  return kind === 'player'
    ? [{ name: 'Terraria 角色存档', extensions: ['plr'] }]
    : [{ name: 'Terraria 地图存档', extensions: ['wld'] }];
}

function ensureSaveExtension(path: string, kind: SaveKind): string {
  const ext = saveExtension(kind);
  return path.toLowerCase().endsWith(ext) ? path : `${path}${ext}`;
}

async function buildAtomicFsOps(): Promise<AtomicFsOps> {
  const { exists, writeFile, copyFile, rename, remove } = await tauriFs();
  return {
    exists: (p) => exists(p),
    writeFile: (p, data) => writeFile(p, data),
    copyFile: (from, to) => copyFile(from, to),
    rename: (oldP, newP) => rename(oldP, newP),
    remove: (p) => remove(p),
  };
}

export const tauriAdapter: SaveStorageAdapter = {
  kind: 'tauri',
  capabilities: {
    nativeLibrary: true,
    writeBack: true,
    pickFolder: true,
    pickFile: true,
    saveAsDialog: true,
    showInFolder: true,
  },

  async resolveDefaultDirs() {
    const { documentDir, join } = await tauriPath();
    const base = await join(await documentDir(), 'My Games', 'Terraria');
    return { players: await join(base, 'Players'), worlds: await join(base, 'Worlds') };
  },

  async resolveSaveDir(kind) {
    const custom = getCustomDir(kind);
    if (custom) {
      try {
        await allowPath(custom, true);
        return custom;
      } catch {
        setCustomDir(kind, null);
      }
    }
    const dirs = await this.resolveDefaultDirs();
    return kind === 'player' ? dirs.players : dirs.worlds;
  },

  async pickSaveFolder() {
    const { open } = await tauriDialog();
    const selected = await open({ directory: true, multiple: false, title: '选择存档文件夹' });
    if (typeof selected !== 'string') return null;
    await allowPath(selected, true);
    return selected;
  },

  async pickSaveFile(kind): Promise<PickedSaveFile | null> {
    const { open } = await tauriDialog();
    const { readFile, stat } = await tauriFs();
    let defaultPath: string | undefined;
    try {
      defaultPath = await this.resolveSaveDir(kind);
    } catch {
      defaultPath = undefined;
    }
    const selected = await open({
      directory: false,
      multiple: false,
      title: kind === 'player' ? '选择角色存档' : '选择地图存档',
      defaultPath,
      filters: saveFilters(kind),
    });
    if (typeof selected !== 'string') return null;

    await allowPath(selected, false);
    const bytes = await readFile(selected);
    let lastModified = Date.now();
    try {
      const info = await stat(selected);
      if (info.mtime) lastModified = info.mtime.getTime();
    } catch {
      // 忽略元信息读取失败
    }
    const file = new File([bytes as unknown as BlobPart], basenameOf(selected), { lastModified });
    return { file, sourcePath: selected };
  },

  async listSaveLibrary(dir, kind): Promise<SaveLibraryItem[]> {
    const { readDir, stat } = await tauriFs();
    const { join } = await tauriPath();

    let entries;
    try {
      entries = await readDir(dir);
    } catch {
      return [];
    }

    const primaries: SaveEntry[] = [];
    const backups: SaveBackupEntry[] = [];

    for (const entry of entries) {
      if (!entry.isFile) continue;
      const classified = classifySaveFileName(entry.name, kind);
      if (!classified) continue;

      const path = await join(dir, entry.name);
      let size = 0;
      let modifiedMs = 0;
      try {
        const info = await stat(path);
        size = info.size;
        modifiedMs = info.mtime ? info.mtime.getTime() : 0;
      } catch {
        // 单个文件的元信息读取失败不影响整体列表
      }

      if (classified.role === 'primary') {
        primaries.push({ name: entry.name, path, kind, size, modifiedMs });
      } else {
        backups.push({
          name: entry.name,
          path,
          kind,
          ownerBase: classified.ownerBase,
          source: classified.source,
          size,
          modifiedMs,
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
    const { readFile } = await tauriFs();
    return readFile(path);
  },

  async readSaveHead(path, maxBytes = 65536) {
    const { open } = await tauriFs();
    const handle = await open(path, { read: true });
    try {
      const buf = new Uint8Array(maxBytes);
      let total = 0;
      while (total < maxBytes) {
        const read = await handle.read(buf.subarray(total));
        if (read === null || read <= 0) break;
        total += read;
      }
      return total === buf.length ? buf : buf.subarray(0, total);
    } finally {
      await handle.close().catch(() => {});
    }
  },

  async writeSaveBytes(path: string, bytes: Uint8Array, options?: WriteSaveOptions): Promise<WriteSaveResult> {
    await allowPath(path, false);
    const fsOps = await buildAtomicFsOps();
    return atomicWriteWithBackup(fsOps, path, bytes, options);
  },

  async saveBytesAs(defaultName: string, bytes: Uint8Array, kind: SaveKind): Promise<WriteSaveResult | null> {
    const { save } = await tauriDialog();
    const { join } = await tauriPath();
    let defaultDir: string | undefined;
    try {
      defaultDir = await this.resolveSaveDir(kind);
    } catch {
      defaultDir = undefined;
    }
    const safeName = ensureSaveExtension(defaultName || (kind === 'player' ? 'character.plr' : 'world.wld'), kind);
    const defaultPath = defaultDir ? await join(defaultDir, safeName) : safeName;

    const selected = await save({
      title: kind === 'player' ? '另存为角色存档' : '另存为地图存档',
      defaultPath,
      filters: saveFilters(kind),
    });
    if (typeof selected !== 'string') return null;

    const target = ensureSaveExtension(selected, kind);
    await allowPath(target, false);
    const fsOps = await buildAtomicFsOps();
    return atomicWriteWithBackup(fsOps, target, bytes, { backup: true });
  },

  async renameSave(entry, newBase) {
    const { exists, rename } = await tauriFs();
    const { join } = await tauriPath();
    const validBase = validateSaveBaseName(newBase);
    const ext = extOf(entry.name);
    const target = await join(parentDir(entry.path), `${validBase}${ext}`);
    if (target === entry.path) return target;
    if (await exists(target)) {
      throw new Error(`已存在同名文件：${validBase}${ext}`);
    }
    await rename(entry.path, target);
    return target;
  },

  async copySave(entry) {
    const { copyFile, exists } = await tauriFs();
    const { join } = await tauriPath();
    const dir = parentDir(entry.path);
    const base = baseOf(entry.name);
    const ext = extOf(entry.name);
    let target = '';
    for (let n = 1; ; n++) {
      const suffix = n === 1 ? ' - 副本' : ` - 副本 (${n})`;
      const candidate = await join(dir, `${base}${suffix}${ext}`);
      if (!(await exists(candidate))) {
        target = candidate;
        break;
      }
    }
    await copyFile(entry.path, target);
    return target;
  },

  async backupSave(entry) {
    const { copyFile, exists } = await tauriFs();
    const { join } = await tauriPath();
    const dir = parentDir(entry.path);
    const base = baseOf(entry.name);
    const ext = saveExtOf(entry.kind);
    const stamp = formatBackupStamp();
    let target = '';
    for (let n = 0; ; n++) {
      const name = manualBackupNameFor(base, ext, stamp, n);
      const candidate = await join(dir, name);
      if (!(await exists(candidate))) {
        target = candidate;
        break;
      }
    }
    await copyFile(entry.path, target);
    return target;
  },

  async restoreBackup(backup) {
    const { join } = await tauriPath();
    const ext = saveExtOf(backup.kind);
    const targetPath = await join(parentDir(backup.path), `${backup.ownerBase}.${ext}`);
    const bytes = await this.readSaveBytes(backup.path);
    return this.writeSaveBytes(targetPath, bytes, { backup: true });
  },

  async deleteSave(entry) {
    const { remove } = await tauriFs();
    await remove(entry.path);
  },

  async deletePath(path) {
    const { remove } = await tauriFs();
    await remove(path);
  },

  async showInFolder(path) {
    const { invoke } = await tauriCore();
    await invoke('show_in_folder', { path });
  },
};
