import { parseWldHeader, type WldHeaderInfo } from '@/core/wld';
import { readSaveHead, type SaveLibraryItem } from './saveStorage';

export interface WorldLibrarySummary {
  item: SaveLibraryItem;
  previewPath: string;
  previewName: string;
  size: number;
  modifiedMs: number;
  cacheKey: string;
  header: WldHeaderInfo | null;
}

interface CachedWorldEntry {
  size: number;
  modifiedMs: number;
  header: WldHeaderInfo | null;
}

const MAX_CACHE_ENTRIES = 200;
const WLD_HEAD_BYTES = 65536;
const worldHeaderCache = new Map<string, CachedWorldEntry>();

function trimCache() {
  while (worldHeaderCache.size > MAX_CACHE_ENTRIES) {
    const oldest = worldHeaderCache.keys().next().value;
    if (oldest === undefined) break;
    worldHeaderCache.delete(oldest);
  }
}

export async function loadWorldLibrarySummaries(
  items: SaveLibraryItem[]
): Promise<WorldLibrarySummary[]> {
  const out = new Array<WorldLibrarySummary>(items.length);
  const misses: Array<{
    index: number;
    path: string;
    name: string;
    size: number;
    modifiedMs: number;
  }> = [];

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const source = item.primary ?? item.backups[0];
    if (!source) continue;

    const cacheKey = `${source.path}|${source.size}|${source.modifiedMs}`;
    const cached = worldHeaderCache.get(source.path);
    if (cached && cached.size === source.size && cached.modifiedMs === source.modifiedMs) {
      out[i] = {
        item,
        previewPath: source.path,
        previewName: source.name,
        size: source.size,
        modifiedMs: source.modifiedMs,
        cacheKey,
        header: cached.header,
      };
    } else {
      out[i] = {
        item,
        previewPath: source.path,
        previewName: source.name,
        size: source.size,
        modifiedMs: source.modifiedMs,
        cacheKey,
        header: null,
      };
      misses.push({
        index: i,
        path: source.path,
        name: source.name,
        size: source.size,
        modifiedMs: source.modifiedMs,
      });
    }
  }

  let cursor = 0;
  const worker = async () => {
    while (cursor < misses.length) {
      const task = misses[cursor++];
      let header: WldHeaderInfo | null = null;
      try {
        const head = await readSaveHead(task.path, WLD_HEAD_BYTES);
        header = parseWldHeader(head, task.name, task.size);
      } catch {
        header = null;
      }
      worldHeaderCache.set(task.path, {
        size: task.size,
        modifiedMs: task.modifiedMs,
        header,
      });
      trimCache();
      out[task.index].header = header;
    }
  };

  if (misses.length > 0) {
    const workers = Math.max(1, Math.min(6, misses.length));
    await Promise.all(Array.from({ length: workers }, worker));
  }

  return out.filter(Boolean);
}
