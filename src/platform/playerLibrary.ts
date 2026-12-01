import { decryptPlr } from '@/core/crypto';
import { parsePlr, type PlayerData } from '@/core/plr';
import { readSaveBytes, type SaveLibraryItem } from './saveStorage';

export interface PlayerLibrarySummary {
  item: SaveLibraryItem;
  previewPath: string;
  previewName: string;
  size: number;
  modifiedMs: number;
  cacheKey: string;
  player: PlayerData | null;
}

interface CachedPlayerEntry {
  size: number;
  modifiedMs: number;
  player: PlayerData | null;
}

const MAX_CACHE_ENTRIES = 200;
const playerSummaryCache = new Map<string, CachedPlayerEntry>();
const avatarDataUrlCache = new Map<string, string>();

function trimCache<V>(map: Map<string, V>) {
  while (map.size > MAX_CACHE_ENTRIES) {
    const oldest = map.keys().next().value;
    if (oldest === undefined) break;
    map.delete(oldest);
  }
}

export function getCachedAvatar(cacheKey: string): string | null {
  return avatarDataUrlCache.get(cacheKey) ?? null;
}

export function setCachedAvatar(cacheKey: string, url: string): void {
  avatarDataUrlCache.set(cacheKey, url);
  trimCache(avatarDataUrlCache);
}

export async function loadPlayerLibrarySummaries(
  items: SaveLibraryItem[]
): Promise<PlayerLibrarySummary[]> {
  const out = new Array<PlayerLibrarySummary>(items.length);
  const misses: Array<{ index: number; path: string; size: number; modifiedMs: number }> = [];

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const source = item.primary ?? item.backups[0];
    if (!source) continue;

    const cacheKey = `${source.path}|${source.size}|${source.modifiedMs}`;
    const cached = playerSummaryCache.get(source.path);
    if (cached && cached.size === source.size && cached.modifiedMs === source.modifiedMs) {
      out[i] = {
        item,
        previewPath: source.path,
        previewName: source.name,
        size: source.size,
        modifiedMs: source.modifiedMs,
        cacheKey,
        player: cached.player,
      };
    } else {
      out[i] = {
        item,
        previewPath: source.path,
        previewName: source.name,
        size: source.size,
        modifiedMs: source.modifiedMs,
        cacheKey,
        player: null,
      };
      misses.push({
        index: i,
        path: source.path,
        size: source.size,
        modifiedMs: source.modifiedMs,
      });
    }
  }

  let cursor = 0;
  const worker = async () => {
    while (cursor < misses.length) {
      const task = misses[cursor++];
      let player: PlayerData | null = null;
      try {
        player = parsePlr(await decryptPlr(await readSaveBytes(task.path)));
      } catch {
        player = null;
      }
      playerSummaryCache.set(task.path, {
        size: task.size,
        modifiedMs: task.modifiedMs,
        player,
      });
      trimCache(playerSummaryCache);
      out[task.index].player = player;
    }
  };

  if (misses.length > 0) {
    const workers = Math.max(1, Math.min(6, misses.length));
    await Promise.all(Array.from({ length: workers }, worker));
  }

  return out.filter(Boolean);
}

const DIFFICULTY_LABELS = ['经典', '中核', '硬核', '旅途'];

export function difficultyLabel(difficulty: number): string {
  return DIFFICULTY_LABELS[difficulty] ?? '未知';
}

export function formatPlayTime(ticks: bigint): string {
  // .plr 的 playTime 是 .NET TimeSpan ticks（100ns 一格）
  const seconds = Number(ticks) / 10_000_000;
  const h = Math.floor(Math.max(0, seconds) / 3600);
  const m = Math.floor((Math.max(0, seconds) % 3600) / 60);
  const s = Math.floor(Math.max(0, seconds) % 60);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}
