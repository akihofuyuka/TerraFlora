/**
 * Terraria native `favorites.json` lossless parser, editor, and ghost-entry cleaner.
 * Schema: { "World": { "name.wld": boolean }, "Player": { "name.plr": boolean }, ... }
 */

export type FavoriteCategory = 'Player' | 'World';

export interface FavoriteItemEntry {
  fileName: string;
  starred: boolean;
}

export interface ParsedFavoritesFile {
  raw: Record<string, Record<string, boolean>>;
}

export function createEmptyFavoritesFile(): ParsedFavoritesFile {
  return { raw: { World: {}, Player: {} } };
}

export function parseFavoritesJson(text: string): ParsedFavoritesFile {
  const cleaned = text.replace(/^\uFEFF/, '').trim();
  if (!cleaned) return createEmptyFavoritesFile();
  const parsed: unknown = JSON.parse(cleaned);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Invalid favorites.json: root must be a JSON object');
  }
  const raw: Record<string, Record<string, boolean>> = {};
  for (const [cat, val] of Object.entries(parsed as Record<string, unknown>)) {
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      const map: Record<string, boolean> = {};
      for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
        map[k] = Boolean(v);
      }
      raw[cat] = map;
    }
  }
  return { raw };
}

export function serializeFavoritesJson(file: ParsedFavoritesFile): string {
  return JSON.stringify(file.raw, null, 2);
}

export function listFavoriteEntries(
  file: ParsedFavoritesFile,
  category: FavoriteCategory
): FavoriteItemEntry[] {
  const bucket = file.raw[category] || {};
  return Object.entries(bucket)
    .map(([fileName, starred]) => ({ fileName, starred: Boolean(starred) }))
    .sort((a, b) => Number(b.starred) - Number(a.starred) || a.fileName.localeCompare(b.fileName));
}

export function setFavoriteEntry(
  file: ParsedFavoritesFile,
  category: FavoriteCategory,
  fileName: string,
  starred: boolean
): void {
  if (!file.raw[category]) file.raw[category] = {};
  file.raw[category][fileName] = starred;
}

export function removeFavoriteEntry(
  file: ParsedFavoritesFile,
  category: FavoriteCategory,
  fileName: string
): void {
  if (!file.raw[category]) return;
  delete file.raw[category][fileName];
}

/** Removes all unstarred (`false`) entries across Player and World buckets. */
export function pruneUnstarredFavorites(file: ParsedFavoritesFile): number {
  let removed = 0;
  for (const cat of ['Player', 'World'] as const) {
    const bucket = file.raw[cat];
    if (!bucket) continue;
    for (const [k, v] of Object.entries(bucket)) {
      if (!v) {
        delete bucket[k];
        removed++;
      }
    }
  }
  return removed;
}
