import { createZip, parseZip, type ZipEntryInput } from '@/core/zip';
import {
  deletePlayerMapFile,
  discoverSaveSources,
  getStorageAdapter,
  listPlayerMapFiles,
  listSavesIn,
  readPlayerMapFileBytes,
  readSaveBytes,
  writeNewSaveInDir,
  writePlayerMapFile,
  writeSaveBytes,
  type SaveSource,
} from './saveStorage';

export interface LocalBackupCandidate {
  id: string;
  kind: 'player' | 'world';
  base: string;
  fileName: string;
  path: string;
  parentDir: string;
  sourceLabel: string;
  size: number;
  modifiedMs: number;
  mapCount: number;
  mapSize: number;
}

export interface BackupArchiveManifest {
  format: 'terraflora-backup';
  version: 1;
  createdAt: string;
  appVersion: string;
  platform: string;
  players: Array<{ base: string; fileName: string; size: number; mapFiles: string[] }>;
  worlds: Array<{ base: string; fileName: string; size: number }>;
}

export interface ParsedBackupPlayer {
  base: string;
  fileName: string;
  data: Uint8Array;
  size: number;
  mapFiles: Array<{ name: string; data: Uint8Array }>;
}

export interface ParsedBackupWorld {
  base: string;
  fileName: string;
  data: Uint8Array;
  size: number;
}

export interface ParsedBackupArchive {
  createdAt: string | null;
  appVersion: string | null;
  platform: string | null;
  players: ParsedBackupPlayer[];
  worlds: ParsedBackupWorld[];
}

export type RestoreConflictStrategy = 'overwrite' | 'skip' | 'auto-rename';

export interface RestoreBackupOptions {
  selectedPlayerFiles: string[];
  selectedWorldFiles: string[];
  playerTargetDir: string;
  worldTargetDir: string;
  conflictStrategy: RestoreConflictStrategy;
  includeMaps: boolean;
}

export interface RestoreBackupSummary {
  restoredPlayers: number;
  restoredWorlds: number;
  restoredMaps: number;
  skipped: number;
}

function baseNameOf(fileName: string): string {
  const idx = fileName.lastIndexOf('.');
  return idx > 0 ? fileName.slice(0, idx) : fileName;
}

function parentDirOf(path: string, fallback: string): string {
  if (path.startsWith('content://')) return fallback;
  const idx = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
  return idx > 0 ? path.slice(0, idx) : fallback;
}

export function generateBackupZipName(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  return `TerraFlora-${stamp}.zip`;
}

/** 扫描本地所有已发现存档源中的角色与世界 */
export async function scanLocalBackupCandidates(): Promise<{
  players: LocalBackupCandidate[];
  worlds: LocalBackupCandidate[];
  playerSources: SaveSource[];
  worldSources: SaveSource[];
}> {
  const [playerSources, worldSources] = await Promise.all([
    discoverSaveSources('player').catch(() => [] as SaveSource[]),
    discoverSaveSources('world').catch(() => [] as SaveSource[]),
  ]);

  const players: LocalBackupCandidate[] = [];
  const seenPlayerPaths = new Set<string>();
  for (const src of playerSources) {
    const entries = await listSavesIn(src.path, 'player').catch(() => []);
    for (const entry of entries) {
      if (seenPlayerPaths.has(entry.path)) continue;
      seenPlayerPaths.add(entry.path);
      const base = baseNameOf(entry.name);
      const parentDir = parentDirOf(entry.path, src.path);
      const maps = await listPlayerMapFiles(parentDir, base).catch(() => []);
      const mapSize = maps.reduce((sum, m) => sum + (m.size || 0), 0);
      players.push({
        id: `p:${entry.path}`,
        kind: 'player',
        base,
        fileName: entry.name,
        path: entry.path,
        parentDir,
        sourceLabel: src.label,
        size: entry.size,
        modifiedMs: entry.modifiedMs,
        mapCount: maps.length,
        mapSize,
      });
    }
  }

  const worlds: LocalBackupCandidate[] = [];
  const seenWorldPaths = new Set<string>();
  for (const src of worldSources) {
    const entries = await listSavesIn(src.path, 'world').catch(() => []);
    for (const entry of entries) {
      if (seenWorldPaths.has(entry.path)) continue;
      seenWorldPaths.add(entry.path);
      const base = baseNameOf(entry.name);
      const parentDir = parentDirOf(entry.path, src.path);
      worlds.push({
        id: `w:${entry.path}`,
        kind: 'world',
        base,
        fileName: entry.name,
        path: entry.path,
        parentDir,
        sourceLabel: src.label,
        size: entry.size,
        modifiedMs: entry.modifiedMs,
        mapCount: 0,
        mapSize: 0,
      });
    }
  }

  players.sort((a, b) => b.modifiedMs - a.modifiedMs || a.fileName.localeCompare(b.fileName));
  worlds.sort((a, b) => b.modifiedMs - a.modifiedMs || a.fileName.localeCompare(b.fileName));
  return { players, worlds, playerSources, worldSources };
}

function checkAborted(signal?: AbortSignal) {
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }
}

export function isAbortError(err: unknown): boolean {
  return (
    (err instanceof DOMException && err.name === 'AbortError') ||
    (typeof err === 'object' && err !== null && (err as { name?: unknown }).name === 'AbortError')
  );
}

/** 将选中的角色（可选含 .map）与世界打包成标准 .zip 字节流 */
export async function createBackupArchive(options: {
  players: LocalBackupCandidate[];
  worlds: LocalBackupCandidate[];
  includeMaps: boolean;
  signal?: AbortSignal;
  onProgress?: (done: number, total: number) => void;
}): Promise<{ fileName: string; bytes: Uint8Array; manifest: BackupArchiveManifest }> {
  const entries: ZipEntryInput[] = [];
  const manifestPlayers: BackupArchiveManifest['players'] = [];
  const manifestWorlds: BackupArchiveManifest['worlds'] = [];
  const totalItems = options.players.length + options.worlds.length;
  let processedItems = 0;

  const usedPlayerNames = new Set<string>();
  for (const p of options.players) {
    checkAborted(options.signal);
    const data = await readSaveBytes(p.path);
    let finalBase = p.base;
    let finalFileName = p.fileName;
    let suffix = 1;
    while (usedPlayerNames.has(finalFileName.toLowerCase())) {
      finalBase = `${p.base} (${suffix++})`;
      finalFileName = `${finalBase}.plr`;
    }
    usedPlayerNames.add(finalFileName.toLowerCase());

    entries.push({
      path: `Players/${finalFileName}`,
      data,
      modifiedMs: p.modifiedMs,
    });

    const mapNames: string[] = [];
    if (options.includeMaps) {
      const maps = await listPlayerMapFiles(p.parentDir, p.base).catch(() => []);
      for (const m of maps) {
        checkAborted(options.signal);
        try {
          const mapBytes = await readPlayerMapFileBytes(m.path);
          entries.push({
            path: `Players/${finalBase}/${m.name}`,
            data: mapBytes,
            modifiedMs: m.modifiedMs,
          });
          mapNames.push(m.name);
        } catch {
          // 忽略单个损坏或不可读的 .map 文件
        }
      }
    }

    manifestPlayers.push({
      base: finalBase,
      fileName: finalFileName,
      size: data.length,
      mapFiles: mapNames,
    });
    processedItems++;
    options.onProgress?.(processedItems, totalItems);
  }

  const usedWorldNames = new Set<string>();
  for (const w of options.worlds) {
    checkAborted(options.signal);
    const data = await readSaveBytes(w.path);
    let finalBase = w.base;
    let finalFileName = w.fileName;
    let suffix = 1;
    while (usedWorldNames.has(finalFileName.toLowerCase())) {
      finalBase = `${w.base} (${suffix++})`;
      finalFileName = `${finalBase}.wld`;
    }
    usedWorldNames.add(finalFileName.toLowerCase());

    entries.push({
      path: `Worlds/${finalFileName}`,
      data,
      modifiedMs: w.modifiedMs,
    });
    manifestWorlds.push({
      base: finalBase,
      fileName: finalFileName,
      size: data.length,
    });
    processedItems++;
    options.onProgress?.(processedItems, totalItems);
  }

  const manifest: BackupArchiveManifest = {
    format: 'terraflora-backup',
    version: 1,
    createdAt: new Date().toISOString(),
    appVersion: typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.0.0',
    platform: getStorageAdapter().kind,
    players: manifestPlayers,
    worlds: manifestWorlds,
  };

  entries.unshift({
    path: 'manifest.json',
    data: new TextEncoder().encode(JSON.stringify(manifest, null, 2)),
  });

  const bytes = await createZip(entries, { signal: options.signal });
  return {
    fileName: generateBackupZipName(),
    bytes,
    manifest,
  };
}

/** 解析并预览 .zip 备份包中的角色与世界 */
export async function inspectBackupArchive(zipBytes: Uint8Array): Promise<ParsedBackupArchive> {
  const entries = await parseZip(zipBytes);
  let manifest: Partial<BackupArchiveManifest> | null = null;
  const manifestEntry = entries.find((e) => e.path.toLowerCase() === 'manifest.json');
  if (manifestEntry) {
    try {
      manifest = JSON.parse(new TextDecoder('utf-8').decode(manifestEntry.data)) as Partial<BackupArchiveManifest>;
    } catch {
      manifest = null;
    }
  }

  const playersMap = new Map<string, ParsedBackupPlayer>();
  const mapBuckets = new Map<string, Array<{ name: string; data: Uint8Array }>>();
  const worlds: ParsedBackupWorld[] = [];

  for (const entry of entries) {
    const parts = entry.path.split('/').filter(Boolean);
    if (parts.length === 0) continue;
    const head = parts[0].toLowerCase();

    if (head === 'players' && parts.length === 2 && parts[1].toLowerCase().endsWith('.plr')) {
      const fileName = parts[1];
      const base = baseNameOf(fileName);
      playersMap.set(base.toLowerCase(), {
        base,
        fileName,
        data: entry.data,
        size: entry.size,
        mapFiles: [],
      });
    } else if (head === 'players' && parts.length === 3 && parts[2].toLowerCase().endsWith('.map')) {
      const baseKey = parts[1].toLowerCase();
      const bucket = mapBuckets.get(baseKey) ?? [];
      bucket.push({ name: parts[2], data: entry.data });
      mapBuckets.set(baseKey, bucket);
    } else if (head === 'worlds' && parts.length === 2 && parts[1].toLowerCase().endsWith('.wld')) {
      const fileName = parts[1];
      worlds.push({
        base: baseNameOf(fileName),
        fileName,
        data: entry.data,
        size: entry.size,
      });
    } else if (parts.length === 1 && parts[0].toLowerCase().endsWith('.plr')) {
      // 兼容根目录直接打包的 .plr
      const fileName = parts[0];
      const base = baseNameOf(fileName);
      playersMap.set(base.toLowerCase(), {
        base,
        fileName,
        data: entry.data,
        size: entry.size,
        mapFiles: [],
      });
    } else if (parts.length === 1 && parts[0].toLowerCase().endsWith('.wld')) {
      const fileName = parts[0];
      worlds.push({
        base: baseNameOf(fileName),
        fileName,
        data: entry.data,
        size: entry.size,
      });
    }
  }

  for (const [baseKey, player] of playersMap.entries()) {
    const maps = mapBuckets.get(baseKey);
    if (maps) player.mapFiles = maps;
  }

  return {
    createdAt: typeof manifest?.createdAt === 'string' ? manifest.createdAt : null,
    appVersion: typeof manifest?.appVersion === 'string' ? manifest.appVersion : null,
    platform: typeof manifest?.platform === 'string' ? manifest.platform : null,
    players: Array.from(playersMap.values()),
    worlds,
  };
}

function pickUniqueFileName(
  desiredName: string,
  ext: string,
  existingLower: Set<string>
): { fileName: string; base: string } {
  const stem = baseNameOf(desiredName);
  if (!existingLower.has(desiredName.toLowerCase())) {
    existingLower.add(desiredName.toLowerCase());
    return { fileName: desiredName, base: stem };
  }
  for (let i = 1; i <= 999; i++) {
    const candidateBase = `${stem} (${i})`;
    const candidateName = `${candidateBase}.${ext}`;
    if (!existingLower.has(candidateName.toLowerCase())) {
      existingLower.add(candidateName.toLowerCase());
      return { fileName: candidateName, base: candidateBase };
    }
  }
  return { fileName: desiredName, base: stem };
}

/** 将备份包中选中的角色与世界恢复到本地目标目录 */
export async function restoreBackupArchive(
  parsed: ParsedBackupArchive,
  options: RestoreBackupOptions
): Promise<RestoreBackupSummary> {
  const summary: RestoreBackupSummary = {
    restoredPlayers: 0,
    restoredWorlds: 0,
    restoredMaps: 0,
    skipped: 0,
  };

  const selectedPlayers = parsed.players.filter((p) =>
    options.selectedPlayerFiles.includes(p.fileName)
  );
  const selectedWorlds = parsed.worlds.filter((w) =>
    options.selectedWorldFiles.includes(w.fileName)
  );

  if (selectedPlayers.length > 0 && options.playerTargetDir) {
    const existing = await listSavesIn(options.playerTargetDir, 'player').catch(() => []);
    const existingByLower = new Map(existing.map((e) => [e.name.toLowerCase(), e]));
    const existingNames = new Set(existingByLower.keys());

    for (const player of selectedPlayers) {
      const hit = existingByLower.get(player.fileName.toLowerCase());
      let resolvedBase = player.base;

      if (hit) {
        if (options.conflictStrategy === 'skip') {
          summary.skipped++;
          continue;
        }
        if (options.conflictStrategy === 'overwrite') {
          await writeSaveBytes(hit.path, player.data, { backup: true });
        } else {
          const unique = pickUniqueFileName(player.fileName, 'plr', existingNames);
          resolvedBase = unique.base;
          await writeNewSaveInDir(options.playerTargetDir, unique.fileName, player.data, 'player');
        }
      } else {
        existingNames.add(player.fileName.toLowerCase());
        await writeNewSaveInDir(options.playerTargetDir, player.fileName, player.data, 'player');
      }
      summary.restoredPlayers++;

      if (options.includeMaps && player.mapFiles.length > 0) {
        for (const mf of player.mapFiles) {
          await writePlayerMapFile(options.playerTargetDir, resolvedBase, mf.name, mf.data);
          summary.restoredMaps++;
        }
        if (hit && options.conflictStrategy === 'overwrite') {
          const incomingNames = new Set(player.mapFiles.map((mf) => mf.name.toLowerCase()));
          const existingMaps = await listPlayerMapFiles(options.playerTargetDir, resolvedBase).catch(() => []);
          for (const stale of existingMaps) {
            if (!incomingNames.has(stale.name.toLowerCase())) {
              await deletePlayerMapFile(stale.path).catch(() => {});
            }
          }
        }
      }
    }
  }

  if (selectedWorlds.length > 0 && options.worldTargetDir) {
    const existing = await listSavesIn(options.worldTargetDir, 'world').catch(() => []);
    const existingByLower = new Map(existing.map((e) => [e.name.toLowerCase(), e]));
    const existingNames = new Set(existingByLower.keys());

    for (const world of selectedWorlds) {
      const hit = existingByLower.get(world.fileName.toLowerCase());
      if (hit) {
        if (options.conflictStrategy === 'skip') {
          summary.skipped++;
          continue;
        }
        if (options.conflictStrategy === 'overwrite') {
          await writeSaveBytes(hit.path, world.data, { backup: true });
        } else {
          const unique = pickUniqueFileName(world.fileName, 'wld', existingNames);
          await writeNewSaveInDir(options.worldTargetDir, unique.fileName, world.data, 'world');
        }
      } else {
        existingNames.add(world.fileName.toLowerCase());
        await writeNewSaveInDir(options.worldTargetDir, world.fileName, world.data, 'world');
      }
      summary.restoredWorlds++;
    }
  }

  return summary;
}

/** 导出本地 .zip 备份文件（桌面端走原生保存对话框，网页/移动端走浏览器下载） */
export async function saveLocalBackupZip(fileName: string, bytes: Uint8Array): Promise<boolean> {
  const isDesktop = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
  if (isDesktop) {
    const [{ save }, { writeFile }, { invoke }] = await Promise.all([
      import('@tauri-apps/plugin-dialog'),
      import('@tauri-apps/plugin-fs'),
      import('@tauri-apps/api/core'),
    ]);
    const targetPath = await save({
      defaultPath: fileName,
      filters: [{ name: 'ZIP Archive', extensions: ['zip'] }],
    });
    if (!targetPath) return false;
    await invoke('allow_fs_path', { path: targetPath, recursive: false }).catch(() => {});
    await writeFile(targetPath, bytes);
    return true;
  }

  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], { type: 'application/zip' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

/** 选择本地 .zip 备份文件并读取字节 */
export async function pickLocalBackupZip(): Promise<{ name: string; bytes: Uint8Array } | null> {
  const isDesktop = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
  if (isDesktop) {
    const [{ open }, { readFile }, { invoke }] = await Promise.all([
      import('@tauri-apps/plugin-dialog'),
      import('@tauri-apps/plugin-fs'),
      import('@tauri-apps/api/core'),
    ]);
    const selected = await open({
      multiple: false,
      directory: false,
      filters: [{ name: 'ZIP Archive', extensions: ['zip'] }],
    });
    if (!selected || typeof selected !== 'string') return null;
    await invoke('allow_fs_path', { path: selected, recursive: false }).catch(() => {});
    const bytes = await readFile(selected);
    const idx = Math.max(selected.lastIndexOf('/'), selected.lastIndexOf('\\'));
    const name = idx >= 0 ? selected.slice(idx + 1) : selected;
    return { name, bytes };
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = (val: { name: string; bytes: Uint8Array } | null) => {
      if (settled) return;
      settled = true;
      window.removeEventListener('focus', onWindowFocus);
      resolve(val);
    };
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.zip,application/zip';
    const onWindowFocus = () => {
      setTimeout(() => {
        if (!input.files || input.files.length === 0) finish(null);
      }, 300);
    };
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) {
        finish(null);
        return;
      }
      const buf = await file.arrayBuffer();
      finish({ name: file.name, bytes: new Uint8Array(buf) });
    };
    input.oncancel = () => finish(null);
    window.addEventListener('focus', onWindowFocus, { once: true });
    input.click();
  });
}
