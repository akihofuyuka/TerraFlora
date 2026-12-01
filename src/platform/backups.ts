import type { SaveEntry, SaveKind } from './types';

export type BackupSource = 'terraflora-auto' | 'terraflora-manual' | 'game-bak' | 'game-bak2';

export interface SaveBackupEntry {
  name: string;
  path: string;
  kind: SaveKind;
  ownerBase: string;
  source: BackupSource;
  size: number;
  modifiedMs: number;
}

export interface SaveLibraryItem {
  key: string;
  ownerBase: string;
  kind: SaveKind;
  primary: SaveEntry | null;
  backups: SaveBackupEntry[];
  isOrphan: boolean;
  latestModifiedMs: number;
}

type ClassifiedSaveFile =
  | { role: 'primary'; ownerBase: string }
  | { role: 'backup'; ownerBase: string; source: BackupSource };

export function saveExtOf(kind: SaveKind): 'plr' | 'wld' {
  return kind === 'player' ? 'plr' : 'wld';
}

/**
 * 写回时自动备份路径：<原基名>.terraflora.<ext>.bak
 * 若路径不以 .plr/.wld 结尾则退化为 <path>.terraflora.bak
 */
export function autoBackupPathFor(targetPath: string): string {
  const lower = targetPath.toLowerCase();
  if (lower.endsWith('.plr') || lower.endsWith('.wld')) {
    const stem = targetPath.slice(0, -4);
    const ext = lower.slice(-3);
    return `${stem}.terraflora.${ext}.bak`;
  }
  return `${targetPath}.terraflora.bak`;
}

/** 手动快照文件名：<原基名>_<YYYYMMDD-HHmmss>[-n].terraflora.<ext>.bak */
export function manualBackupNameFor(
  base: string,
  ext: 'plr' | 'wld',
  stamp: string,
  seq?: number
): string {
  const seqSuffix = seq && seq > 0 ? `-${seq}` : '';
  return `${base}_${stamp}${seqSuffix}.terraflora.${ext}.bak`;
}

export function classifySaveFileName(fileName: string, kind: SaveKind): ClassifiedSaveFile | null {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.terraflora.tmp')) return null;

  const ext = saveExtOf(kind);
  const manualRe = new RegExp(`^(.+)_(\\d{8}-\\d{6})(?:-(\\d+))?\\.terraflora\\.${ext}\\.bak$`, 'i');
  const manualMatch = manualRe.exec(fileName);
  if (manualMatch) {
    return { role: 'backup', ownerBase: manualMatch[1], source: 'terraflora-manual' };
  }

  const autoRe = new RegExp(`^(.+)\\.terraflora\\.${ext}\\.bak$`, 'i');
  const autoMatch = autoRe.exec(fileName);
  if (autoMatch) {
    return { role: 'backup', ownerBase: autoMatch[1], source: 'terraflora-auto' };
  }

  const gameBakRe = new RegExp(`^(.+)\\.${ext}\\.bak$`, 'i');
  const gameBakMatch = gameBakRe.exec(fileName);
  if (gameBakMatch) {
    return { role: 'backup', ownerBase: gameBakMatch[1], source: 'game-bak' };
  }

  const gameBak2Re = new RegExp(`^(.+)\\.${ext}\\.bak2$`, 'i');
  const gameBak2Match = gameBak2Re.exec(fileName);
  if (gameBak2Match) {
    return { role: 'backup', ownerBase: gameBak2Match[1], source: 'game-bak2' };
  }

  if (lower.endsWith(`.${ext}`) && fileName.length > ext.length + 1) {
    return { role: 'primary', ownerBase: fileName.slice(0, -(ext.length + 1)) };
  }

  return null;
}

export function groupSavesWithBackups(
  primaries: SaveEntry[],
  backups: SaveBackupEntry[],
  kind: SaveKind
): SaveLibraryItem[] {
  const groups = new Map<
    string,
    { ownerBase: string; primary: SaveEntry | null; backups: SaveBackupEntry[] }
  >();

  const extLen = saveExtOf(kind).length + 1;
  for (const primary of primaries) {
    const ownerBase = primary.name.slice(0, -extLen);
    const key = ownerBase.toLowerCase();
    groups.set(key, { ownerBase, primary, backups: [] });
  }

  for (const backup of backups) {
    const key = backup.ownerBase.toLowerCase();
    let group = groups.get(key);
    if (!group) {
      group = { ownerBase: backup.ownerBase, primary: null, backups: [] };
      groups.set(key, group);
    }
    group.backups.push(backup);
  }

  const items: SaveLibraryItem[] = [];
  for (const [key, g] of groups.entries()) {
    g.backups.sort((a, b) => b.modifiedMs - a.modifiedMs || a.name.localeCompare(b.name));
    const isOrphan = !g.primary && g.backups.length > 0;
    const latestModifiedMs = g.primary ? g.primary.modifiedMs : (g.backups[0]?.modifiedMs ?? 0);
    items.push({
      key,
      ownerBase: g.ownerBase,
      kind,
      primary: g.primary,
      backups: g.backups,
      isOrphan,
      latestModifiedMs,
    });
  }

  items.sort((a, b) => b.latestModifiedMs - a.latestModifiedMs || a.ownerBase.localeCompare(b.ownerBase));
  return items;
}

const BACKUP_SOURCE_LABELS: Record<BackupSource, string> = {
  'terraflora-auto': '自动备份',
  'terraflora-manual': '手动快照',
  'game-bak': '游戏 .bak',
  'game-bak2': '游戏 .bak2',
};

export function backupSourceLabel(source: BackupSource): string {
  return BACKUP_SOURCE_LABELS[source];
}
