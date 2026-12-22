import { describe, expect, it } from 'vitest';
import {
  TMP_SUFFIX,
  atomicWriteWithBackup,
  validateSaveBaseName,
  type AtomicFsOps,
} from '../atomicWrite';
import {
  autoBackupPathFor,
  classifySaveFileName,
  groupSavesWithBackups,
  manualBackupNameFor,
  planRelatedBackupRenames,
  type SaveBackupEntry,
} from '../backups';
import { MapDirConflictError, isMapDirConflictError, type SaveEntry } from '../types';

function createMemoryFs(initial: Record<string, Uint8Array> = {}, failOnRename = false): {
  files: Map<string, Uint8Array>;
  fsOps: AtomicFsOps;
} {
  const files = new Map<string, Uint8Array>();
  for (const [k, v] of Object.entries(initial)) {
    files.set(k, new Uint8Array(v));
  }
  const fsOps: AtomicFsOps = {
    exists: async (p) => files.has(p),
    writeFile: async (p, data) => {
      files.set(p, new Uint8Array(data));
    },
    copyFile: async (from, to) => {
      const src = files.get(from);
      if (!src) throw new Error(`missing source: ${from}`);
      files.set(to, new Uint8Array(src));
    },
    rename: async (oldP, newP) => {
      if (failOnRename) throw new Error('sharing violation');
      const src = files.get(oldP);
      if (!src) throw new Error(`missing tmp: ${oldP}`);
      files.set(newP, src);
      files.delete(oldP);
    },
    remove: async (p) => {
      files.delete(p);
    },
  };
  return { files, fsOps };
}

describe('platform save storage & backups', () => {
  it('validates save base names and computes .terraflora.<ext>.bak naming', () => {
    expect(validateSaveBaseName('  秋穗冬華  ')).toBe('秋穗冬華');
    for (const bad of ['', '   ', '.', '..', 'player.', 'bad<name', 'bad/name', 'bad:name']) {
      expect(() => validateSaveBaseName(bad)).toThrow();
    }

    expect(autoBackupPathFor('C:\\Saves\\Hero.plr')).toBe('C:\\Saves\\Hero.terraflora.plr.bak');
    expect(autoBackupPathFor('C:\\Saves\\World.WLD')).toBe('C:\\Saves\\World.terraflora.wld.bak');
    expect(manualBackupNameFor('Hero', 'plr', '20261201-164608')).toBe(
      'Hero_20261201-164608.terraflora.plr.bak'
    );
    expect(manualBackupNameFor('World', 'wld', '20261201-164608', 2)).toBe(
      'World_20261201-164608-2.terraflora.wld.bak'
    );
  });

  it('classifies 4 backup types, ignores temp/legacy names, and surfaces orphan backups', () => {
    expect(classifySaveFileName('Hero.plr', 'player')).toEqual({ role: 'primary', ownerBase: 'Hero' });
    expect(classifySaveFileName('Hero.terraflora.plr.bak', 'player')?.role).toBe('backup');
    expect(classifySaveFileName('Hero_20261201-164608-1.terraflora.plr.bak', 'player')).toEqual({
      role: 'backup',
      ownerBase: 'Hero',
      source: 'terraflora-manual',
    });
    expect(classifySaveFileName('Hero.plr.bak', 'player')?.role).toBe('backup');
    expect(classifySaveFileName('World.wld.bak2', 'world')?.role).toBe('backup');
    expect(classifySaveFileName('Hero.plr.terraflora.tmp', 'player')).toBeNull();
    expect(classifySaveFileName('Hero.plr.terraflora.bak', 'player')).toBeNull();

    const primaries: SaveEntry[] = [
      { name: 'Hero.plr', path: 'C:\\Saves\\Hero.plr', kind: 'player', size: 100, modifiedMs: 1000 },
    ];
    const backups: SaveBackupEntry[] = [
      {
        name: 'Hero.plr.bak',
        path: 'C:\\Saves\\Hero.plr.bak',
        kind: 'player',
        ownerBase: 'Hero',
        source: 'game-bak',
        size: 90,
        modifiedMs: 800,
      },
      {
        name: 'Hero_20261201-164608.terraflora.plr.bak',
        path: 'C:\\Saves\\Hero_20261201-164608.terraflora.plr.bak',
        kind: 'player',
        ownerBase: 'Hero',
        source: 'terraflora-manual',
        size: 95,
        modifiedMs: 950,
      },
      {
        name: 'Lost.plr.bak2',
        path: 'C:\\Saves\\Lost.plr.bak2',
        kind: 'player',
        ownerBase: 'Lost',
        source: 'game-bak2',
        size: 120,
        modifiedMs: 500,
      },
    ];

    const grouped = groupSavesWithBackups(primaries, backups, 'player');
    expect(grouped).toHaveLength(2);
    expect(grouped[0].isOrphan).toBe(false);
    expect(grouped[0].backups.map((b) => b.source)).toEqual(['terraflora-manual', 'game-bak']);
    expect(grouped[1].isOrphan).toBe(true);
    expect(grouped[1].primary).toBeNull();
  });

  it('plans renames for all related backup variants without touching other saves and detects conflicts', () => {
    const siblings = [
      'Hero.plr',
      'Hero.plr.bak',
      'Hero.plr.bak2',
      'Hero.plr.bak3',
      'Hero.terraflora.plr.bak',
      'Hero_20261201-164608.terraflora.plr.bak',
      'Hero_20261201-164608-1.terraflora.plr.bak',
      'Hero.plr.terraflora.bak',
      'Hero2.plr',
      'Hero2.plr.bak',
    ];

    const plan = planRelatedBackupRenames(siblings, 'player', 'Hero', 'NewHero');
    expect(plan.conflict).toBeNull();
    expect(plan.items).toEqual([
      { oldName: 'Hero.plr.bak', newName: 'NewHero.plr.bak' },
      { oldName: 'Hero.plr.bak2', newName: 'NewHero.plr.bak2' },
      { oldName: 'Hero.plr.bak3', newName: 'NewHero.plr.bak3' },
      { oldName: 'Hero.terraflora.plr.bak', newName: 'NewHero.terraflora.plr.bak' },
      { oldName: 'Hero_20261201-164608.terraflora.plr.bak', newName: 'NewHero_20261201-164608.terraflora.plr.bak' },
      { oldName: 'Hero_20261201-164608-1.terraflora.plr.bak', newName: 'NewHero_20261201-164608-1.terraflora.plr.bak' },
      { oldName: 'Hero.plr.terraflora.bak', newName: 'NewHero.plr.terraflora.bak' },
    ]);

    const casePlan = planRelatedBackupRenames(['hero.plr', 'hero.plr.bak'], 'player', 'hero', 'Hero');
    expect(casePlan.conflict).toBeNull();
    expect(casePlan.items).toEqual([{ oldName: 'hero.plr.bak', newName: 'Hero.plr.bak' }]);

    const clashPlan = planRelatedBackupRenames(
      ['Hero.plr', 'Hero.plr.bak', 'Taken.plr.bak'],
      'player',
      'Hero',
      'Taken'
    );
    expect(clashPlan.conflict).toBe('Taken.plr.bak');
  });

  it('writes atomically with independent backup and rolls back .tmp on failure', async () => {
    const target = 'C:\\Saves\\Hero.plr';
    const expectedBackup = 'C:\\Saves\\Hero.terraflora.plr.bak';
    const gameBak = `${target}.bak`;
    const oldBytes = new Uint8Array([1, 2, 3]);
    const gameBakBytes = new Uint8Array([9, 9, 9]);
    const newBytes = new Uint8Array([4, 5, 6, 7]);

    const { files, fsOps } = createMemoryFs({
      [target]: oldBytes,
      [gameBak]: gameBakBytes,
    });
    const res = await atomicWriteWithBackup(fsOps, target, newBytes);
    expect(res).toEqual({ path: target, backupPath: expectedBackup });
    expect(files.get(target)).toEqual(newBytes);
    expect(files.get(expectedBackup)).toEqual(oldBytes);
    expect(files.get(gameBak)).toEqual(gameBakBytes);
    expect(files.has(`${target}${TMP_SUFFIX}`)).toBe(false);

    const locked = createMemoryFs({ [target]: oldBytes }, true);
    await expect(atomicWriteWithBackup(locked.fsOps, target, newBytes)).rejects.toThrow(/写入存档失败/);
    expect(locked.files.get(target)).toEqual(oldBytes);
    expect(locked.files.has(`${target}${TMP_SUFFIX}`)).toBe(false);
  });

  it('identifies MapDirConflictError cleanly for rename conflict resolution', () => {
    const err = new MapDirConflictError('Hero', 'minimap exists');
    expect(isMapDirConflictError(err)).toBe(true);
    expect(err.targetDirName).toBe('Hero');
    expect(err.message).toBe('minimap exists');
    expect(isMapDirConflictError(new Error('other'))).toBe(false);
    expect(isMapDirConflictError({ code: 'MAP_DIR_CONFLICT', targetDirName: 'Hero' })).toBe(true);
  });
});
