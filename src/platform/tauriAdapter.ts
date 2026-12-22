import { t } from '@/i18n';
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
  planRelatedBackupRenames,
  saveExtOf,
  type SaveBackupEntry,
} from './backups';
import { detectDesktopGuidePaths } from './guidePaths';
import { getCustomDir, setCustomDir } from './saveStorage';
import {
  MapDirConflictError,
  type CopySaveToDirOptions,
  type CopySaveToDirResult,
  type PickedSaveFile,
  type PlayerMapFileEntry,
  type RenameSaveOptions,
  type SaveEntry,
  type SaveKind,
  type SaveLibraryItem,
  type SaveSource,
  type SaveStorageAdapter,
  type WriteSaveOptions,
  type WriteSaveResult,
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

interface FastDirEntry {
  name: string;
  path: string;
  size: number;
  modified_ms: number;
}

function base64ToUint8(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function fastListDirMeta(dir: string): Promise<FastDirEntry[] | null> {
  try {
    await allowPath(dir, true);
    const { invoke } = await tauriCore();
    return await invoke<FastDirEntry[]>('fast_list_dir_meta', { dir });
  } catch {
    return null;
  }
}

export async function readDesktopFilesHeadBatch(
  paths: string[],
  maxBytes = 4096
): Promise<(Uint8Array | null)[]> {
  if (paths.length === 0) return [];
  const { invoke } = await tauriCore();
  const chunkSize = maxBytes > 65536 ? 16 : 48;
  const out: (Uint8Array | null)[] = new Array(paths.length).fill(null);

  for (let i = 0; i < paths.length; i += chunkSize) {
    const slice = paths.slice(i, i + chunkSize);
    const b64List = await invoke<(string | null)[]>('fast_read_head_batch', {
      paths: slice,
      maxBytes,
    });
    for (let j = 0; j < slice.length; j++) {
      const b64 = b64List[j];
      out[i + j] = b64 ? base64ToUint8(b64) : null;
    }
  }
  return out;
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
    ? [{ name: t('common.dialog.filterPlayer'), extensions: ['plr'] }]
    : [{ name: t('common.dialog.filterWorld'), extensions: ['wld'] }];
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

interface StoredDesktopSource {
  id: string;
  label: string;
  path: string;
}

const desktopCustomDirsKey = (kind: SaveKind) => `terraflora.desktopCustomDirs.${kind}`;

function normalizeDesktopPath(p: string): string {
  return p.trim().replace(/[\\/]+$/, '').toLowerCase();
}

function deriveDesktopSourceLabel(dirPath: string): string {
  const parts = dirPath.trim().replace(/[\\/]+$/, '').split(/[\\/]/).filter(Boolean);
  const leaf = parts[parts.length - 1] || dirPath;
  if (/^(players|worlds)$/i.test(leaf) && parts.length >= 2) {
    return `${parts[parts.length - 2]}/${leaf}`;
  }
  return leaf;
}

function saveDesktopCustomSources(kind: SaveKind, list: StoredDesktopSource[]) {
  try {
    localStorage.setItem(desktopCustomDirsKey(kind), JSON.stringify(list));
  } catch {
  }
}

function readStoredDesktopCustomSources(kind: SaveKind): StoredDesktopSource[] {
  let list: StoredDesktopSource[] = [];
  try {
    const raw = localStorage.getItem(desktopCustomDirsKey(kind));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        list = parsed.filter(
          (item) =>
            item &&
            typeof item.id === 'string' &&
            typeof item.label === 'string' &&
            typeof item.path === 'string' &&
            item.path.trim()
        );
      }
    }
  } catch {
  }

  // 迁移旧版单目录配置到多目录列表
  const legacyDir = getCustomDir(kind);
  if (legacyDir && legacyDir.trim()) {
    const normLegacy = normalizeDesktopPath(legacyDir);
    if (!list.some((item) => normalizeDesktopPath(item.path) === normLegacy)) {
      list = [
        ...list,
        {
          id: `custom:${Date.now().toString(36)}`,
          label: deriveDesktopSourceLabel(legacyDir),
          path: legacyDir,
        },
      ];
      saveDesktopCustomSources(kind, list);
    }
    setCustomDir(kind, null);
  }
  return list;
}

export function addDesktopCustomSource(kind: SaveKind, path: string): SaveSource {
  const existing = readStoredDesktopCustomSources(kind);
  const normTarget = normalizeDesktopPath(path);
  const duplicate = existing.find((item) => normalizeDesktopPath(item.path) === normTarget);
  if (duplicate) {
    return { ...duplicate, edition: 'relogic', isCustom: true };
  }
  const entry: StoredDesktopSource = {
    id: `custom:${Date.now().toString(36)}`,
    label: deriveDesktopSourceLabel(path),
    path,
  };
  saveDesktopCustomSources(kind, [...existing, entry]);
  return { ...entry, edition: 'relogic', isCustom: true };
}

export function removeDesktopCustomSource(kind: SaveKind, id: string): void {
  saveDesktopCustomSources(
    kind,
    readStoredDesktopCustomSources(kind).filter((item) => item.id !== id)
  );
}

export async function discoverDesktopSources(kind: SaveKind): Promise<SaveSource[]> {
  const dirs = await tauriAdapter.resolveDefaultDirs();
  const defaultDir = kind === 'player' ? dirs.players : dirs.worlds;
  const sources: SaveSource[] = [
    {
      id: 'default',
      label: t('common.edition.defaultSource'),
      path: defaultDir,
      edition: 'relogic',
      kindTag: 'default',
      isCustom: false,
    },
  ];
  const normSeen = new Set<string>([normalizeDesktopPath(defaultDir)]);

  // 自动发现 Steam 云存档目录 (Steam/userdata/<uid>/105600/remote/players|worlds)
  try {
    const detected = await detectDesktopGuidePaths();
    const prefix = kind === 'player' ? 'steam_cloud_players:' : 'steam_cloud_worlds:';
    for (const item of detected) {
      if (!item.exists || !item.id.startsWith(prefix)) continue;
      const norm = normalizeDesktopPath(item.path);
      if (normSeen.has(norm)) continue;
      try {
        await allowPath(item.path, true);
        normSeen.add(norm);
        const uid = item.accountId || item.id.slice(prefix.length) || undefined;
        sources.push({
          id: item.id,
          label: uid ? `Steam (${uid})` : 'Steam',
          path: item.path,
          edition: 'relogic',
          kindTag: 'steam',
          accountId: uid,
          isCustom: false,
        });
      } catch {
        // ignore inaccessible steam cloud dir
      }
    }
  } catch {
    // ignore detection errors
  }

  for (const item of readStoredDesktopCustomSources(kind)) {
    if (normSeen.has(normalizeDesktopPath(item.path))) continue;
    try {
      await allowPath(item.path, true);
      normSeen.add(normalizeDesktopPath(item.path));
      sources.push({
        id: item.id,
        label: item.label,
        path: item.path,
        edition: 'relogic',
        kindTag: 'custom',
        isCustom: true,
      });
    } catch {
      // 单条自定义目录不可用时跳过，避免阻断其余目录
    }
  }
  return sources;
}

export async function writeDesktopNewSaveInDir(
  dir: string,
  fileName: string,
  bytes: Uint8Array,
  kind: SaveKind = 'player'
): Promise<WriteSaveResult> {
  await allowPath(dir, true);
  const { join } = await tauriPath();
  const safeName = ensureSaveExtension(fileName, kind);
  const fullPath = await join(dir, safeName);
  return tauriAdapter.writeSaveBytes(fullPath, bytes, { backup: false });
}

let desktopCopyQueue: Promise<unknown> = Promise.resolve();

async function mergeDirectoryContents(srcDir: string, dstDir: string): Promise<void> {
  const { copyFile, mkdir, readDir } = await tauriFs();
  const { join } = await tauriPath();
  await allowPath(srcDir, true);
  await allowPath(dstDir, true);
  await mkdir(dstDir, { recursive: true });
  const entries = await readDir(srcDir);
  for (const item of entries) {
    if (!item.name) continue;
    const srcPath = await join(srcDir, item.name);
    const dstPath = await join(dstDir, item.name);
    if (item.isDirectory) {
      await mergeDirectoryContents(srcPath, dstPath);
    } else {
      await allowPath(srcPath, false);
      await allowPath(dstPath, false);
      await copyFile(srcPath, dstPath);
    }
  }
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
    shareFile: false,
  },

  async resolveDefaultDirs() {
    try {
      const { invoke } = await tauriCore();
      const detected = await invoke<Array<{ id: string; path: string }>>('detect_terraria_paths');
      const players = detected.find((d) => d.id === 'players')?.path;
      const worlds = detected.find((d) => d.id === 'worlds')?.path;
      if (players && worlds) {
        return { players, worlds };
      }
    } catch {
      // ignore and fall back to Windows default path
    }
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
    const selected = await open({
      directory: true,
      multiple: false,
      title: t('common.dialog.pickSaveFolder'),
    });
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
      title:
        kind === 'player'
          ? t('common.dialog.pickPlayerSave')
          : t('common.dialog.pickWorldSave'),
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
    const primaries: SaveEntry[] = [];
    const backups: SaveBackupEntry[] = [];

    const fastEntries = await fastListDirMeta(dir);
    if (fastEntries !== null) {
      for (const entry of fastEntries) {
        const classified = classifySaveFileName(entry.name, kind);
        if (!classified) continue;
        if (classified.role === 'primary') {
          primaries.push({
            name: entry.name,
            path: entry.path,
            kind,
            size: entry.size,
            modifiedMs: entry.modified_ms,
          });
        } else {
          backups.push({
            name: entry.name,
            path: entry.path,
            kind,
            ownerBase: classified.ownerBase,
            source: classified.source,
            size: entry.size,
            modifiedMs: entry.modified_ms,
          });
        }
      }
      return groupSavesWithBackups(primaries, backups, kind);
    }

    const { readDir, stat } = await tauriFs();
    const { join } = await tauriPath();

    let entries;
    try {
      entries = await readDir(dir);
    } catch {
      return [];
    }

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
      title:
        kind === 'player'
          ? t('common.dialog.saveAsPlayer')
          : t('common.dialog.saveAsWorld'),
      defaultPath,
      filters: saveFilters(kind),
    });
    if (typeof selected !== 'string') return null;

    const target = ensureSaveExtension(selected, kind);
    await allowPath(target, false);
    const fsOps = await buildAtomicFsOps();
    return atomicWriteWithBackup(fsOps, target, bytes, { backup: true });
  },

  async renameSave(entry, newBase, options?: RenameSaveOptions) {
    const { exists, readDir, remove, rename, stat } = await tauriFs();
    const { join } = await tauriPath();
    const validBase = validateSaveBaseName(newBase);
    const dir = parentDir(entry.path);
    const oldBase = baseOf(entry.name);
    const ext = extOf(entry.name);
    const newFileName = `${validBase}${ext}`;
    const target = await join(dir, newFileName);
    if (target === entry.path) return target;

    const caseOnly = oldBase.toLowerCase() === validBase.toLowerCase();
    const dirEntries = await readDir(dir).catch(() => null);
    if (dirEntries) {
      const exactFileClash = dirEntries.some((item) => item.name === newFileName);
      const ciFileClash = !caseOnly && dirEntries.some((item) => item.name.toLowerCase() === newFileName.toLowerCase());
      if (exactFileClash || ciFileClash) {
        throw new Error(t('errors.save.fileExists', { name: newFileName }));
      }
    } else if (!caseOnly && (await exists(target))) {
      throw new Error(t('errors.save.fileExists', { name: newFileName }));
    }

    let oldMapDir = '';
    let newMapDir = '';
    let mapDirAction: 'none' | 'rename' | 'replace' | 'merge' = 'none';
    if (entry.kind === 'player' && oldBase !== validBase) {
      oldMapDir = await join(dir, oldBase);
      newMapDir = await join(dir, validBase);
      await allowPath(oldMapDir, true);
      await allowPath(newMapDir, true);
      let hasMapDir = false;
      try {
        const info = await stat(oldMapDir);
        hasMapDir = Boolean(info.isDirectory);
      } catch {
        hasMapDir = false;
      }
      if (hasMapDir) {
        const exactDirClash = dirEntries
          ? dirEntries.some((item) => item.name === validBase)
          : false;
        const ciDirClash = !caseOnly && (dirEntries
          ? dirEntries.some((item) => item.name.toLowerCase() === validBase.toLowerCase())
          : await exists(newMapDir));
        if (exactDirClash || ciDirClash) {
          let targetIsDir = false;
          try {
            const targetInfo = await stat(newMapDir);
            targetIsDir = Boolean(targetInfo.isDirectory);
          } catch {
            targetIsDir = false;
          }
          if (!targetIsDir) {
            throw new Error(t('errors.save.mapDirExists', { name: validBase }));
          }
          const targetChildren = await readDir(newMapDir).catch(() => null);
          const targetIsEmpty = Array.isArray(targetChildren) && targetChildren.length === 0;
          if (targetIsEmpty) {
            mapDirAction = 'replace';
          } else {
            const resolution = options?.mapDirConflict;
            if (!resolution) {
              throw new MapDirConflictError(validBase, t('errors.save.mapDirExists', { name: validBase }));
            }
            mapDirAction = resolution === 'keep-existing' ? 'none' : resolution;
          }
        } else {
          mapDirAction = 'rename';
        }
      }
    }

    const backupPlan = dirEntries
      ? planRelatedBackupRenames(
          dirEntries.filter((item) => !item.isDirectory).map((item) => item.name),
          entry.kind,
          oldBase,
          validBase
        )
      : { items: [], conflict: null };
    if (backupPlan.conflict) {
      throw new Error(t('errors.save.backupExists', { name: backupPlan.conflict }));
    }

    let stagedTargetDir = '';
    if (mapDirAction === 'replace') {
      stagedTargetDir = await join(dir, `.${validBase}.tf_replace_${Date.now()}`);
      await allowPath(stagedTargetDir, true);
      await rename(newMapDir, stagedTargetDir);
    }

    try {
      await rename(entry.path, target);
    } catch (err) {
      if (stagedTargetDir) {
        await rename(stagedTargetDir, newMapDir).catch(() => {});
      }
      throw err;
    }

    if (mapDirAction === 'rename' || mapDirAction === 'replace') {
      try {
        await rename(oldMapDir, newMapDir);
      } catch (err) {
        if (stagedTargetDir) {
          await rename(stagedTargetDir, newMapDir).catch(() => {});
        }
        try {
          await rename(target, entry.path);
        } catch (rollbackErr) {
          const origMsg = err instanceof Error ? err.message : String(err);
          const rbMsg = rollbackErr instanceof Error ? rollbackErr.message : String(rollbackErr);
          throw new Error(
            t('errors.save.mapDirRenameRollbackFailed', {
              origMsg,
              rbMsg,
              newName: newFileName,
              oldBase,
            })
          );
        }
        throw err;
      }
    }

    const renamedBackups: Array<{ from: string; to: string }> = [];
    try {
      for (const item of backupPlan.items) {
        const from = await join(dir, item.oldName);
        const to = await join(dir, item.newName);
        await allowPath(from, false);
        await allowPath(to, false);
        await rename(from, to);
        renamedBackups.push({ from, to });
      }
    } catch (err) {
      for (let i = renamedBackups.length - 1; i >= 0; i--) {
        const done = renamedBackups[i];
        await rename(done.to, done.from).catch(() => {});
      }
      if (mapDirAction === 'rename' || mapDirAction === 'replace') {
        await rename(newMapDir, oldMapDir).catch(() => {});
      }
      if (stagedTargetDir) {
        await rename(stagedTargetDir, newMapDir).catch(() => {});
      }
      await rename(target, entry.path).catch(() => {});
      throw err;
    }

    if (mapDirAction === 'merge') {
      try {
        await mergeDirectoryContents(oldMapDir, newMapDir);
        await remove(oldMapDir, { recursive: true });
      } catch (err) {
        for (let i = renamedBackups.length - 1; i >= 0; i--) {
          const done = renamedBackups[i];
          await rename(done.to, done.from).catch(() => {});
        }
        await rename(target, entry.path).catch(() => {});
        throw err;
      }
    }

    if (stagedTargetDir) {
      await remove(stagedTargetDir, { recursive: true }).catch(() => {});
    }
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
      const suffix =
        n === 1 ? t('common.copyModal.copySuffix') : t('common.copyModal.copySuffixNum', { n });
      const candidate = await join(dir, `${base}${suffix}${ext}`);
      if (!(await exists(candidate))) {
        target = candidate;
        break;
      }
    }
    await copyFile(entry.path, target);
    return target;
  },

  async copySaveToDir(entry: SaveEntry, options: CopySaveToDirOptions): Promise<CopySaveToDirResult> {
    const run = async (): Promise<CopySaveToDirResult> => {
      const { copyFile, exists, mkdir, readFile } = await tauriFs();
      const { join } = await tauriPath();
      await allowPath(options.targetDir, true);
      await allowPath(entry.path, false);
      if (!(await exists(options.targetDir))) {
        await mkdir(options.targetDir, { recursive: true });
      }

      const desiredName = ensureSaveExtension(options.fileName || entry.name, entry.kind);
      const conflictMode = options.conflictMode ?? 'auto-rename';
      const shouldBackup = options.backup ?? true;
      const stem = baseOf(desiredName);
      const ext = extOf(desiredName);

      let finalName = desiredName;
      let targetPath = await join(options.targetDir, finalName);
      if (conflictMode !== 'overwrite' && (await exists(targetPath))) {
        let foundUnique = false;
        for (let i = 1; i <= 999; i++) {
          const candidateName = `${stem} (${i})${ext}`;
          const candidatePath = await join(options.targetDir, candidateName);
          if (!(await exists(candidatePath))) {
            finalName = candidateName;
            targetPath = candidatePath;
            foundUnique = true;
            break;
          }
        }
        if (!foundUnique) {
          throw new Error(t('errors.save.tooManyDuplicates'));
        }
      }

      await allowPath(targetPath, false);
      if (options.bytesOverride) {
        const written = await this.writeSaveBytes(targetPath, options.bytesOverride, {
          backup: shouldBackup,
        });
        return { path: written.path, name: finalName, backupPath: written.backupPath };
      }

      if (options.patchMagic && typeof options.magicOffset === 'number' && options.magicOffset >= 0) {
        const raw = await readFile(entry.path);
        const patched = new Uint8Array(raw);
        const magicBytes = new TextEncoder().encode(options.patchMagic);
        if (options.magicOffset + magicBytes.length <= patched.length) {
          patched.set(magicBytes, options.magicOffset);
        }
        const written = await this.writeSaveBytes(targetPath, patched, { backup: shouldBackup });
        return { path: written.path, name: finalName, backupPath: written.backupPath };
      }

      if (await exists(targetPath)) {
        const raw = await readFile(entry.path);
        const written = await this.writeSaveBytes(targetPath, raw, { backup: shouldBackup });
        return { path: written.path, name: finalName, backupPath: written.backupPath };
      }

      await copyFile(entry.path, targetPath);
      return { path: targetPath, name: finalName, backupPath: null };
    };

    const next = desktopCopyQueue.then(run, run);
    desktopCopyQueue = next.catch(() => {});
    return next;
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

function sanitizeMapSubDir(raw: string): string {
  const cleaned = raw.trim().replace(/[\\/]/g, '');
  if (!cleaned || cleaned === '.' || cleaned === '..') {
    throw new Error(t('errors.save.invalidMapDirName'));
  }
  return cleaned;
}

function sanitizeMapFileName(raw: string): string {
  const cleaned = raw.trim().replace(/[\\/]/g, '');
  if (!cleaned) throw new Error(t('errors.save.invalidMapFileName'));
  return cleaned.toLowerCase().endsWith('.map') ? cleaned : `${cleaned}.map`;
}

export async function listDesktopPlayerMapFiles(
  parentDirPath: string,
  playerBase: string
): Promise<PlayerMapFileEntry[]> {
  if (!parentDirPath || !playerBase) return [];
  const subDir = sanitizeMapSubDir(playerBase);
  const { join } = await tauriPath();
  const folder = await join(parentDirPath, subDir);
  const fastEntries = await fastListDirMeta(folder);
  if (fastEntries !== null) {
    return fastEntries
      .filter((entry) => entry.name.toLowerCase().endsWith('.map'))
      .map((entry) => ({
        name: entry.name,
        path: entry.path,
        size: entry.size,
        modifiedMs: entry.modified_ms,
      }))
      .sort((a, b) => b.modifiedMs - a.modifiedMs || a.name.localeCompare(b.name));
  }

  const { readDir, stat, exists } = await tauriFs();
  await allowPath(folder, true);
  if (!(await exists(folder))) return [];

  const entries = await readDir(folder).catch(() => []);
  const out: PlayerMapFileEntry[] = [];
  for (const entry of entries) {
    if (!entry.isFile || !entry.name.toLowerCase().endsWith('.map')) continue;
    const fullPath = await join(folder, entry.name);
    let size = 0;
    let modifiedMs = 0;
    try {
      const info = await stat(fullPath);
      size = info.size;
      modifiedMs = info.mtime ? info.mtime.getTime() : 0;
    } catch {
      // 忽略单文件 stat 失败
    }
    out.push({ name: entry.name, path: fullPath, size, modifiedMs });
  }
  return out.sort((a, b) => b.modifiedMs - a.modifiedMs || a.name.localeCompare(b.name));
}

export async function writeDesktopPlayerMapFile(
  parentDirPath: string,
  playerBase: string,
  fileName: string,
  bytes: Uint8Array
): Promise<WriteSaveResult> {
  const subDir = sanitizeMapSubDir(playerBase);
  const safeName = sanitizeMapFileName(fileName);
  const { join } = await tauriPath();
  const { exists, mkdir } = await tauriFs();
  const folder = await join(parentDirPath, subDir);
  await allowPath(folder, true);
  if (!(await exists(folder))) {
    await mkdir(folder, { recursive: true });
  }
  const fullPath = await join(folder, safeName);
  await allowPath(fullPath, false);
  const fsOps = await buildAtomicFsOps();
  return atomicWriteWithBackup(fsOps, fullPath, bytes, { backup: false });
}

export async function revealDesktopPlayerMapFolder(
  parentDirPath: string,
  playerBase: string
): Promise<void> {
  const subDir = sanitizeMapSubDir(playerBase);
  const { join } = await tauriPath();
  const { exists, mkdir } = await tauriFs();
  const folder = await join(parentDirPath, subDir);
  await allowPath(folder, true);
  if (!(await exists(folder))) {
    await mkdir(folder, { recursive: true });
  }
  const files = await listDesktopPlayerMapFiles(parentDirPath, subDir).catch(() => []);
  const target = files[0]?.path ?? folder;
  await tauriAdapter.showInFolder?.(target);
}
