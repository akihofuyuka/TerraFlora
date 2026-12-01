import type { SaveKind } from './types';

const favKey = (kind: SaveKind) =>
  kind === 'player' ? 'terraflora.favoritePlayers' : 'terraflora.favoriteWorlds';

function saveFavorites(set: Set<string>, kind: SaveKind) {
  try {
    localStorage.setItem(favKey(kind), JSON.stringify([...set]));
  } catch {
    // localStorage 不可用时忽略
  }
}

export function readFavorites(kind: SaveKind = 'player'): Set<string> {
  try {
    const raw = localStorage.getItem(favKey(kind));
    return new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set();
  }
}

export function toggleFavorite(path: string, kind: SaveKind = 'player'): boolean {
  const set = readFavorites(kind);
  const next = !set.has(path);
  if (next) set.add(path);
  else set.delete(path);
  saveFavorites(set, kind);
  return next;
}

export function renameFavorite(oldPath: string, newPath: string, kind: SaveKind = 'player'): void {
  const set = readFavorites(kind);
  if (!set.has(oldPath)) return;
  set.delete(oldPath);
  set.add(newPath);
  saveFavorites(set, kind);
}

export function removeFavorite(path: string, kind: SaveKind = 'player'): void {
  const set = readFavorites(kind);
  if (!set.has(path)) return;
  set.delete(path);
  saveFavorites(set, kind);
}
