/**
 * Cross-platform Terraria root directory discovery & file I/O.
 *
 * Directory layout differences handled transparently:
 * - Desktop (PC): `My Games/Terraria/` holds both config.json and account files (achievements.dat, favorites.json).
 * - Android Global (`com.and.games505.TerrariaPaid/`): single root directory for everything.
 * - Android CN (`com.xd.terraria/`): split two-tier layout!
 *     - package root (`com.xd.terraria/`) -> `config.json`, `VirtualControls.json`, `InterfaceProfiles.json`
 *     - account subdir (`com.xd.terraria/<accountId>/`) -> `Players/`, `Worlds/`, `achievements.dat`, `favorites.json`
 */

import {
  detectDesktopGuidePaths,
  isAndroidNativeApp,
  isDesktopApp,
} from './guidePaths';
import {
  discoverSaveSources,
  formatSaveSourceLabel,
  hasNativeLibrary,
  hasNativeWriteBack,
  listSaveLibrary,
  pickSaveFolder,
  readSaveBytes,
  writeSaveBytes,
  type SaveLibraryItem,
} from './saveStorage';
import type { SaveKind, SaveSource, SaveSourceKindTag } from './types';

export interface GameRootSource {
  id: string;
  label: string;
  /** Directory containing config.json / VirtualControls.json / InterfaceProfiles.json */
  configDir: string;
  /** Directory containing achievements.dat / favorites.json / Players / Worlds */
  accountDir: string;
  /** File name for achievements inside accountDir (default: achievements.dat; Steam Cloud: achievements-steam.dat) */
  achievementsFileName?: string;
  /** Optional Steam Workshop 105600 directory for desktop resource packs */
  workshopPacksDir?: string;
  edition: 'relogic' | 'xindong';
  platformHint: 'pc' | 'mobile';
  isCustom: boolean;
  kindTag?: SaveSourceKindTag;
  accountId?: string;
}

interface StoredCustomGameRoot {
  id: string;
  label: string;
  path: string;
}

const CUSTOM_ROOTS_KEY = 'terraflora.customGameRoots';
const ACTIVE_ROOT_KEY = 'terraflora.activeGameRootId';

function stripTrailingSlash(p: string): string {
  return p.replace(/[\\/]+$/, '');
}

function joinChildPath(dir: string, relPath: string): string {
  const clean = stripTrailingSlash(dir);
  const sep = clean.includes('\\') && !clean.includes('/') ? '\\' : '/';
  const normalizedRel = relPath.replace(/^[\\/]+/, '').replace(/[\\/]+/g, sep);
  return clean ? `${clean}${sep}${normalizedRel}` : normalizedRel;
}

function parentOf(dir: string): string {
  const clean = stripTrailingSlash(dir);
  const idx = Math.max(clean.lastIndexOf('/'), clean.lastIndexOf('\\'));
  return idx > 0 ? clean.slice(0, idx) : clean;
}

function basenameOf(dir: string): string {
  const clean = stripTrailingSlash(dir);
  const idx = Math.max(clean.lastIndexOf('/'), clean.lastIndexOf('\\'));
  return idx >= 0 ? clean.slice(idx + 1) : clean;
}

function deriveRootFromPlayerSource(src: SaveSource, isAndroid: boolean): GameRootSource | null {
  if (!src.path || src.path.startsWith('content://')) return null;
  const accountDir = stripTrailingSlash(src.path).replace(/[\\/]Players$/i, '');
  if (!accountDir) return null;

  const isXdAccount = isAndroid && src.edition === 'xindong' && Boolean(src.accountId);
  const configDir = isXdAccount ? parentOf(accountDir) : accountDir;

  return {
    id: `auto:${src.id}`,
    label: src.label,
    configDir,
    accountDir,
    edition: src.edition,
    platformHint: isAndroid ? 'mobile' : 'pc',
    isCustom: false,
    kindTag: src.kindTag,
    accountId: src.accountId,
  };
}

function readStoredCustomRoots(): StoredCustomGameRoot[] {
  try {
    const raw = localStorage.getItem(CUSTOM_ROOTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is StoredCustomGameRoot =>
        item &&
        typeof item.id === 'string' &&
        typeof item.label === 'string' &&
        typeof item.path === 'string'
    );
  } catch {
    return [];
  }
}

function writeStoredCustomRoots(list: StoredCustomGameRoot[]): void {
  try {
    localStorage.setItem(CUSTOM_ROOTS_KEY, JSON.stringify(list));
  } catch {
    // ignore storage quota errors
  }
}

export function readActiveGameRootId(): string {
  try {
    return localStorage.getItem(ACTIVE_ROOT_KEY) || '';
  } catch {
    return '';
  }
}

export function writeActiveGameRootId(id: string): void {
  try {
    if (!id) localStorage.removeItem(ACTIVE_ROOT_KEY);
    else localStorage.setItem(ACTIVE_ROOT_KEY, id);
  } catch {
    // ignore
  }
}

export function addCustomGameRoot(rawPath: string): GameRootSource {
  const clean = stripTrailingSlash(rawPath);
  const existing = readStoredCustomRoots();
  const found = existing.find((item) => item.path.toLowerCase() === clean.toLowerCase());
  const entry: StoredCustomGameRoot = found ?? {
    id: `custom-root:${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    label: basenameOf(clean) || clean,
    path: clean,
  };
  if (!found) {
    writeStoredCustomRoots([...existing, entry]);
  }
  const isAndroid = isAndroidNativeApp();
  return {
    id: entry.id,
    label: entry.label,
    configDir: entry.path,
    accountDir: entry.path,
    edition: 'relogic',
    platformHint: isAndroid ? 'mobile' : 'pc',
    isCustom: true,
    kindTag: 'custom',
  };
}

export function removeCustomGameRoot(id: string): void {
  const next = readStoredCustomRoots().filter((item) => item.id !== id);
  writeStoredCustomRoots(next);
}

export async function pickGameRootFolder(): Promise<string | null> {
  return pickSaveFolder();
}

export async function discoverGameRootSources(): Promise<GameRootSource[]> {
  if (!hasNativeLibrary()) return [];
  const isAndroid = isAndroidNativeApp();
  const isDesktop = isDesktopApp();
  const result: GameRootSource[] = [];
  const seenAccountDirs = new Set<string>();

  let workshopPacksDir: string | undefined;
  const steamCloudRoots: Array<{ id: string; path: string; accountId?: string }> = [];

  if (isDesktop) {
    try {
      const detected = await detectDesktopGuidePaths();
      const ws = detected.find((d) => d.id === 'resource_packs_steam' && d.exists);
      if (ws) workshopPacksDir = ws.path;
      for (const d of detected) {
        if (d.exists && d.id.startsWith('steam_cloud_root:')) {
          steamCloudRoots.push({ id: d.id, path: d.path, accountId: d.accountId });
        }
      }
    } catch {
      // ignore desktop guide path errors
    }
  }

  let defaultConfigDir: string | null = null;

  try {
    const playerSources = await discoverSaveSources('player');
    for (const src of playerSources) {
      if (src.isCustom || src.kindTag === 'steam') continue;
      const derived = deriveRootFromPlayerSource(src, isAndroid);
      if (!derived) continue;
      if (derived.kindTag === 'default' && !defaultConfigDir) {
        defaultConfigDir = derived.configDir;
      }
      if (workshopPacksDir) {
        derived.workshopPacksDir = workshopPacksDir;
      }
      const key = derived.accountDir.toLowerCase();
      if (seenAccountDirs.has(key)) continue;
      seenAccountDirs.add(key);
      result.push(derived);
    }
  } catch {
    // fall through to custom roots
  }

  // Steam Cloud roots (userdata/<uid>/105600/remote -> achievements-steam.dat + shares local config.json)
  for (const sc of steamCloudRoots) {
    const key = sc.path.toLowerCase();
    if (seenAccountDirs.has(key)) continue;
    seenAccountDirs.add(key);
    result.push({
      id: `auto:${sc.id}`,
      label: sc.accountId ? `Steam (${sc.accountId})` : 'Steam',
      configDir: defaultConfigDir || '',
      accountDir: sc.path,
      achievementsFileName: 'achievements-steam.dat',
      workshopPacksDir,
      edition: 'relogic',
      platformHint: 'pc',
      isCustom: false,
      kindTag: 'steam',
      accountId: sc.accountId,
    });
  }

  for (const custom of readStoredCustomRoots()) {
    const key = custom.path.toLowerCase();
    if (seenAccountDirs.has(key)) continue;
    seenAccountDirs.add(key);
    result.push({
      id: custom.id,
      label: custom.label,
      configDir: custom.path,
      accountDir: custom.path,
      workshopPacksDir,
      edition: 'relogic',
      platformHint: isAndroid ? 'mobile' : 'pc',
      isCustom: true,
      kindTag: 'custom',
    });
  }

  return result;
}

export function formatGameRootLabel(
  source: GameRootSource,
  allSources?: readonly GameRootSource[]
): string {
  return formatSaveSourceLabel(source, allSources);
}

const utf8Decoder = new TextDecoder('utf-8');
const utf8Encoder = new TextEncoder();

async function ensureDesktopDirAllowed(dir: string): Promise<void> {
  if (!isDesktopApp() || !dir) return;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('allow_fs_path', { path: dir, recursive: true });
  } catch {
    // ignore if scope update fails
  }
}

async function readRootBytes(dir: string, fileName: string): Promise<{ path: string; bytes: Uint8Array }> {
  if (!dir) {
    throw new Error('Target directory is not configured');
  }
  await ensureDesktopDirAllowed(dir);
  const path = joinChildPath(dir, fileName);
  const bytes = await readSaveBytes(path);
  return { path, bytes };
}

async function writeRootBytes(
  dir: string,
  fileName: string,
  bytes: Uint8Array
): Promise<{ path: string; backupPath: string | null }> {
  if (!hasNativeWriteBack()) {
    throw new Error('Direct disk write is not supported in this environment');
  }
  if (!dir) {
    throw new Error('Target directory is not configured');
  }
  await ensureDesktopDirAllowed(dir);
  const path = joinChildPath(dir, fileName);
  return writeSaveBytes(path, bytes, { backup: true });
}

async function readRootText(dir: string, fileName: string): Promise<{ path: string; text: string }> {
  const { path, bytes } = await readRootBytes(dir, fileName);
  return { path, text: utf8Decoder.decode(bytes) };
}

async function writeRootText(
  dir: string,
  fileName: string,
  text: string
): Promise<{ path: string; backupPath: string | null }> {
  return writeRootBytes(dir, fileName, utf8Encoder.encode(text));
}

function mobileLayoutFileName(kind: 'virtualControls' | 'interfaceProfiles'): string {
  return kind === 'virtualControls' ? 'VirtualControls.json' : 'InterfaceProfiles.json';
}

export function readGameConfigText(source: GameRootSource) {
  return readRootText(source.configDir, 'config.json');
}

export function writeGameConfigText(source: GameRootSource, text: string) {
  return writeRootText(source.configDir, 'config.json', text);
}

export function readAchievementsRawBytes(source: GameRootSource) {
  return readRootBytes(source.accountDir, source.achievementsFileName || 'achievements.dat');
}

export function writeAchievementsRawBytes(source: GameRootSource, bytes: Uint8Array) {
  return writeRootBytes(source.accountDir, source.achievementsFileName || 'achievements.dat', bytes);
}

export async function readServersRawBytes(source: GameRootSource): Promise<{
  path: string;
  bytes: Uint8Array;
  fileName: string;
  relPath: string;
}> {
  if (!source.configDir) {
    throw new Error('Config directory is not configured');
  }
  const candidates: Array<{ relPath: string; fileName: string }> =
    source.platformHint === 'mobile'
      ? [
          { relPath: 'dedServers.dat', fileName: 'dedServers.dat' },
          { relPath: 'files/dedServers.dat', fileName: 'dedServers.dat' },
          { relPath: 'servers.dat', fileName: 'servers.dat' },
        ]
      : [{ relPath: 'servers.dat', fileName: 'servers.dat' }];
  let lastErr: unknown;
  for (const c of candidates) {
    try {
      const res = await readRootBytes(source.configDir, c.relPath);
      return { ...res, fileName: c.fileName, relPath: c.relPath };
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr ?? new Error('servers.dat not found');
}

export function writeServersRawBytes(
  source: GameRootSource,
  bytes: Uint8Array,
  relPath = 'servers.dat'
) {
  return writeRootBytes(source.configDir, relPath.trim() || 'servers.dat', bytes);
}

export function readFavoritesText(source: GameRootSource) {
  return readRootText(source.accountDir, 'favorites.json');
}

export function writeFavoritesText(source: GameRootSource, text: string) {
  return writeRootText(source.accountDir, 'favorites.json', text);
}

export function readInputProfilesText(source: GameRootSource) {
  return readRootText(source.configDir, 'input profiles.json');
}

export function writeInputProfilesText(source: GameRootSource, text: string) {
  return writeRootText(source.configDir, 'input profiles.json', text);
}

export function readMobileLayoutText(
  source: GameRootSource,
  kind: 'virtualControls' | 'interfaceProfiles'
) {
  return readRootText(source.configDir, mobileLayoutFileName(kind));
}

export function writeMobileLayoutText(
  source: GameRootSource,
  kind: 'virtualControls' | 'interfaceProfiles',
  text: string
) {
  return writeRootText(source.configDir, mobileLayoutFileName(kind), text);
}

export async function listGameRootSaveLibrary(
  source: GameRootSource,
  kind: SaveKind
): Promise<SaveLibraryItem[]> {
  if (!source.accountDir) return [];
  const sub =
    source.kindTag === 'steam'
      ? kind === 'player'
        ? 'players'
        : 'worlds'
      : kind === 'player'
        ? 'Players'
        : 'Worlds';
  const dir = joinChildPath(source.accountDir, sub);
  await ensureDesktopDirAllowed(dir);
  try {
    return await listSaveLibrary(dir, kind);
  } catch {
    return [];
  }
}
