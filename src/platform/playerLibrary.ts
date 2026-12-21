import { t } from '@/i18n';
import { decryptPlr } from '@/core/crypto';
import { parsePlr, type PlayerData } from '@/core/plr';
import { readSaveBytesBatch, type SaveLibraryItem, type SaveSource } from './saveStorage';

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

interface PlayerScreenSnapshot {
  signature: string;
  sources: SaveSource[];
  summaries: Array<PlayerLibrarySummary & { sourceId?: string; sourceLabel?: string }>;
}
let playerScreenSnapshot: PlayerScreenSnapshot | null = null;

export function getPlayerScreenSnapshot(): PlayerScreenSnapshot | null {
  return playerScreenSnapshot;
}

export function setPlayerScreenSnapshot(snapshot: PlayerScreenSnapshot): void {
  playerScreenSnapshot = snapshot;
}

function trimCache<V>(map: Map<string, V>) {
  while (map.size > MAX_CACHE_ENTRIES) {
    const oldest = map.keys().next().value;
    if (oldest === undefined) break;
    map.delete(oldest);
  }
}

function normalizeCacheKey(key: string): string {
  const pipeIdx = key.indexOf('|');
  const rawPath = pipeIdx >= 0 ? key.slice(0, pipeIdx) : key;
  const suffix = pipeIdx >= 0 ? key.slice(pipeIdx) : '';
  const isWindowsPath = rawPath.includes('\\') || /^[a-zA-Z]:\//.test(rawPath);
  const normPath = rawPath.replace(/\\/g, '/');
  return `${isWindowsPath ? normPath.toLowerCase() : normPath}${suffix}`;
}

export function getCachedAvatar(cacheKey: string): string | null {
  return avatarDataUrlCache.get(normalizeCacheKey(cacheKey)) ?? null;
}

export function setCachedAvatar(cacheKey: string, url: string): void {
  avatarDataUrlCache.set(normalizeCacheKey(cacheKey), url);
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

  if (misses.length > 0) {
    const chunkSize = 16;
    for (let start = 0; start < misses.length; start += chunkSize) {
      const chunk = misses.slice(start, start + chunkSize);
      const rawList = await readSaveBytesBatch(chunk.map((t) => t.path));
      await Promise.all(
        chunk.map(async (task, idx) => {
          let player: PlayerData | null = null;
          const raw = rawList[idx];
          if (raw) {
            try {
              player = parsePlr(await decryptPlr(raw));
            } catch {
              player = null;
            }
          }
          playerSummaryCache.set(task.path, {
            size: task.size,
            modifiedMs: task.modifiedMs,
            player,
          });
          trimCache(playerSummaryCache);
          out[task.index].player = player;
        })
      );
    }
  }

  return out.filter(Boolean);
}

const DIFFICULTY_KEYS = ['classic', 'mediumcore', 'hardcore', 'journey'] as const;

export function difficultyLabel(difficulty: number): string {
  const key = DIFFICULTY_KEYS[difficulty];
  return t(key ? `player.difficulty.${key}` : 'player.difficulty.unknown');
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
