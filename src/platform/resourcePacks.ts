/**
 * ResourcePacks directory scanner & merger (Desktop Tauri + pure logic for tests/Web).
 */

import type { ResourcePackConfigEntry } from '@/core/gameConfig';
import { isDesktopApp } from './guidePaths';

export type ResourcePackOrigin = 'local' | 'workshop';

export interface DiskResourcePackMeta {
  fileName: string;
  source: ResourcePackOrigin;
  isZip: boolean;
  name: string;
  author: string;
  description: string;
  version: string | null;
  iconDataUrl: string | null;
}

export interface MergedResourcePack {
  fileName: string;
  source: ResourcePackOrigin;
  enabled: boolean;
  sortingOrder: number;
  existsOnDisk: boolean;
  inConfig: boolean;
  isZip: boolean;
  name: string;
  author: string;
  description: string;
  version: string | null;
  iconDataUrl: string | null;
}

function joinChild(dir: string, child: string): string {
  const clean = dir.replace(/[\\/]+$/, '');
  const sep = clean.includes('\\') && !clean.includes('/') ? '\\' : '/';
  return `${clean}${sep}${child}`;
}

function uint8ToBase64(bytes: Uint8Array): string {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

export function parsePackJson(
  text: string,
  fallbackName: string
): { name: string; author: string; description: string; version: string | null; iconFile: string } {
  try {
    const cleaned = text.replace(/^\uFEFF/, '').trim();
    const obj = JSON.parse(cleaned) as Record<string, unknown>;
    const name = typeof obj.Name === 'string' && obj.Name.trim() ? obj.Name.trim() : fallbackName;
    const author = typeof obj.Author === 'string' ? obj.Author.trim() : '';
    const description = typeof obj.Description === 'string' ? obj.Description.trim() : '';
    const iconFile = typeof obj.Icon === 'string' && obj.Icon.trim() ? obj.Icon.trim() : 'icon.png';
    let version: string | null = null;
    if (obj.Version && typeof obj.Version === 'object') {
      const v = obj.Version as Record<string, unknown>;
      const major = typeof v.major === 'number' ? v.major : typeof v.Major === 'number' ? v.Major : null;
      const minor = typeof v.minor === 'number' ? v.minor : typeof v.Minor === 'number' ? v.Minor : null;
      if (major !== null && minor !== null) {
        version = `${major}.${minor}`;
      }
    }
    return { name, author, description, version, iconFile };
  } catch {
    return { name: fallbackName, author: '', description: '', version: null, iconFile: 'icon.png' };
  }
}

export function resourcePacksDirFor(configDir: string): string {
  return joinChild(configDir, 'ResourcePacks');
}

async function scanSinglePacksFolder(
  packsDir: string,
  source: ResourcePackOrigin,
  requirePackJson: boolean
): Promise<DiskResourcePackMeta[]> {
  try {
    const [{ invoke }, fs] = await Promise.all([
      import('@tauri-apps/api/core'),
      import('@tauri-apps/plugin-fs'),
    ]);
    await invoke('allow_fs_path', { path: packsDir, recursive: true });
    if (!(await fs.exists(packsDir))) return [];

    const entries = await fs.readDir(packsDir);
    const results: DiskResourcePackMeta[] = [];

    for (const entry of entries) {
      if (!entry.name) continue;
      if (entry.isDirectory) {
        const packPath = joinChild(packsDir, entry.name);
        const pjPath = joinChild(packPath, 'pack.json');
        const hasPackJson = await fs.exists(pjPath).catch(() => false);
        // Workshop 105600 also stores Workshop Worlds (no pack.json); skip non-packs there
        if (requirePackJson && !hasPackJson) continue;

        let meta = {
          name: entry.name,
          author: '',
          description: '',
          version: null as string | null,
          iconFile: 'icon.png',
        };
        if (hasPackJson) {
          try {
            const bytes = await fs.readFile(pjPath);
            meta = parsePackJson(new TextDecoder('utf-8').decode(bytes), entry.name);
          } catch {
            // ignore malformed pack.json
          }
        }

        let iconDataUrl: string | null = null;
        try {
          const icPath = joinChild(packPath, meta.iconFile);
          if (await fs.exists(icPath)) {
            const iconBytes = await fs.readFile(icPath);
            if (iconBytes.length > 0 && iconBytes.length <= 512 * 1024) {
              iconDataUrl = `data:image/png;base64,${uint8ToBase64(iconBytes)}`;
            }
          }
        } catch {
          // ignore unreadable icon
        }

        results.push({
          fileName: entry.name,
          source,
          isZip: false,
          name: meta.name,
          author: meta.author,
          description: meta.description,
          version: meta.version,
          iconDataUrl,
        });
      } else if (!requirePackJson && entry.name.toLowerCase().endsWith('.zip')) {
        results.push({
          fileName: entry.name,
          source,
          isZip: true,
          name: entry.name.replace(/\.zip$/i, ''),
          author: '',
          description: '',
          version: null,
          iconDataUrl: null,
        });
      }
    }

    return results;
  } catch {
    return [];
  }
}

export async function scanDiskResourcePacks(
  configDir: string,
  workshopPacksDir?: string | null
): Promise<DiskResourcePackMeta[]> {
  if (!isDesktopApp()) return [];
  const tasks: Promise<DiskResourcePackMeta[]>[] = [];
  if (configDir) {
    tasks.push(scanSinglePacksFolder(resourcePacksDirFor(configDir), 'local', false));
  }
  if (workshopPacksDir) {
    tasks.push(scanSinglePacksFolder(workshopPacksDir, 'workshop', true));
  }
  const chunks = await Promise.all(tasks);
  const seen = new Set<string>();
  const out: DiskResourcePackMeta[] = [];
  // Prefer local pack entry if same folder name exists in both places
  for (const list of chunks) {
    for (const item of list) {
      const key = item.fileName.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(item);
    }
  }
  return out;
}

export function mergeResourcePacks(
  configEntries: readonly ResourcePackConfigEntry[],
  diskPacks: readonly DiskResourcePackMeta[]
): MergedResourcePack[] {
  const diskMap = new Map<string, DiskResourcePackMeta>();
  for (const d of diskPacks) {
    diskMap.set(d.fileName.toLowerCase(), d);
  }

  const seen = new Set<string>();
  const merged: MergedResourcePack[] = [];

  for (const cfg of configEntries) {
    const key = cfg.FileName.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const disk = diskMap.get(key);
    merged.push({
      fileName: disk?.fileName ?? cfg.FileName,
      source: disk?.source ?? (/^\d{6,}$/.test(cfg.FileName) ? 'workshop' : 'local'),
      enabled: cfg.Enabled,
      sortingOrder: cfg.SortingOrder,
      existsOnDisk: Boolean(disk),
      inConfig: true,
      isZip: disk?.isZip ?? cfg.FileName.toLowerCase().endsWith('.zip'),
      name: disk?.name ?? cfg.FileName,
      author: disk?.author ?? '',
      description: disk?.description ?? '',
      version: disk?.version ?? null,
      iconDataUrl: disk?.iconDataUrl ?? null,
    });
  }

  for (const disk of diskPacks) {
    const key = disk.fileName.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push({
      fileName: disk.fileName,
      source: disk.source,
      enabled: false,
      sortingOrder: 0,
      existsOnDisk: true,
      inConfig: false,
      isZip: disk.isZip,
      name: disk.name,
      author: disk.author,
      description: disk.description,
      version: disk.version,
      iconDataUrl: disk.iconDataUrl,
    });
  }

  const enabled = merged
    .filter((p) => p.enabled)
    .sort((a, b) => a.sortingOrder - b.sortingOrder)
    .map((p, idx) => ({ ...p, sortingOrder: idx }));
  const disabled = merged
    .filter((p) => !p.enabled)
    .map((p) => ({ ...p, sortingOrder: 0 }));

  return [...enabled, ...disabled];
}

export function toResourcePackConfigEntries(
  packs: readonly MergedResourcePack[]
): ResourcePackConfigEntry[] {
  let order = 0;
  const out: ResourcePackConfigEntry[] = [];
  for (const p of packs) {
    if (p.enabled) {
      out.push({ FileName: p.fileName, Enabled: true, SortingOrder: order++ });
    }
  }
  for (const p of packs) {
    if (!p.enabled) {
      out.push({ FileName: p.fileName, Enabled: false, SortingOrder: 0 });
    }
  }
  return out;
}
