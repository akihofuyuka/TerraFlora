import { beforeEach, describe, expect, it } from 'vitest';
import {
  applyWorldTileEditWithUndo,
  cancelUnsavedLeave,
  clearAllGameStates,
  closePlrFile,
  closeWldFile,
  confirmUnsavedLeave,
  getActiveGameFileAction,
  isAnyGameFileModified,
  leaveAboutTool,
  markWorldModified,
  requestClosePlrFile,
  resolveSmartGodPrefix,
  setActiveTool,
  setGameConfigState,
  store,
  touchGameConfig,
  undoWorldTileEdit,
} from '@/store';
import { formatFileSize, type WldWorldData } from '@/core/wld';
import { formatByteSize } from '@/utils/format';

function makeMinimalWorld(): WldWorldData {
  return {
    fileName: 'TestWorld.wld',
    fileSize: 1024,
    version: 329,
    edition: 'relogic',
    magicOffset: 4,
    rawMagic: 'relogic',
    fileType: 2,
    revision: 1,
    isFavorite: false,
    sectionCount: 11,
    worldName: 'TestWorld',
    seed: '12345',
    worldId: 1,
    maxTilesX: 4200,
    maxTilesY: 1200,
    sizeKind: 'small',
    gameMode: 0,
    rawFlags: 0n,
    sectionPointers: [],
    rawTileFrameImportant: new Uint8Array(0),
    canEditProperties: true,
    editDisabledCode: null,
    props: null,
    canEditChests: false,
    chests: null,
    canEditSigns: true,
    signs: [{ x: 10, y: 20, text: 'Keep' }],
    canEditNpcs: false,
    npcs: null,
    canEditBestiary: false,
    bestiary: null,
    hasCreativePowers: false,
    creativePowers: [],
    footerVerified: true,
    footerStart: 0,
    footerEnd: 0,
  };
}

describe('Split store domain modules & helpers', () => {
  beforeEach(() => {
    closePlrFile();
    closeWldFile();
    clearAllGameStates();
    cancelUnsavedLeave();
    setActiveTool('plr');
  });

  it('tracks active tool history and unsaved-leave confirmation guard', () => {
    setActiveTool('wld');
    setActiveTool('about');
    expect(store.activeTool).toBe('about');
    leaveAboutTool();
    expect(store.activeTool).toBe('wld');

    store.isModified = true;
    requestClosePlrFile();
    expect(store.unsavedConfirm).not.toBeNull();
    confirmUnsavedLeave();
    expect(store.unsavedConfirm).toBeNull();
    expect(store.isModified).toBe(false);
  });

  it('supports world tile undo snapshots both when untouched and after subsequent edits', () => {
    store.worldData = makeMinimalWorld();
    const removedSign = { x: 30, y: 40, text: 'Here lies Hero' };
    const prevSigns = [...store.worldData.signs, removedSign];
    const nextTiles = new Uint8Array([1, 2, 3]);

    applyWorldTileEditWithUndo(nextTiles, {
      kind: 'tombstones',
      prevTiles: null,
      prevSigns,
      removedSigns: [removedSign],
      prevModified: false,
      count: 1,
    });
    expect(store.worldModified).toBe(true);
    expect(store.worldModifiedTiles).toBe(nextTiles);

    // 未发生二次编辑时撤销：直接恢复原修改态与标牌列表
    const undone = undoWorldTileEdit();
    expect(undone?.count).toBe(1);
    expect(store.worldModified).toBe(false);
    expect(store.worldModifiedTiles).toBeNull();
    expect(store.worldData.signs).toHaveLength(2);

    // 发生二次编辑后撤销：保留修改态并补回被删除标牌
    store.worldData.signs = [{ x: 10, y: 20, text: 'Keep' }];
    applyWorldTileEditWithUndo(new Uint8Array([4, 5]), {
      kind: 'tombstones',
      prevTiles: null,
      prevSigns,
      removedSigns: [removedSign],
      prevModified: false,
      count: 1,
    });
    markWorldModified();
    undoWorldTileEdit();
    expect(store.worldModified).toBe(true);
    expect(store.worldData.signs).toContainEqual(removedSign);
  });

  it('manages game config state, modified flag, and active save action', () => {
    expect(isAnyGameFileModified()).toBe(false);
    expect(getActiveGameFileAction()).toBeNull();

    store.gameActiveSubTab = 'settings';
    setGameConfigState({ raw: {}, extra: {} } as any, { fileName: 'config.json', source: null });
    expect(isAnyGameFileModified()).toBe(false);
    expect(getActiveGameFileAction()?.canWriteBack).toBe(false);

    touchGameConfig();
    expect(isAnyGameFileModified()).toBe(true);
    expect(getActiveGameFileAction()?.modified).toBe(true);

    clearAllGameStates();
    expect(isAnyGameFileModified()).toBe(false);
    expect(getActiveGameFileAction()).toBeNull();
  });

  it('resolves smart god prefix by item category/damage class and delegates formatFileSize', () => {
    store.itemsMap = new Map([
      [1, { id: 1, name: 'Accessory', en: 'Accessory', py: '', pys: '', cat: 'accessory', stack: 1, rarity: 4 }],
      [2, { id: 2, name: 'Bow', en: 'Bow', py: '', pys: '', cat: 'weapon', dmg: 'ranged', stack: 1, rarity: 4 }],
      [3, { id: 3, name: 'Staff', en: 'Staff', py: '', pys: '', cat: 'weapon', dmg: 'magic', stack: 1, rarity: 4 }],
      [4, { id: 4, name: 'Whip', en: 'Whip', py: '', pys: '', cat: 'weapon', dmg: 'summon', stack: 1, rarity: 4 }],
      [5, { id: 5, name: 'Sword', en: 'Sword', py: '', pys: '', cat: 'weapon', dmg: 'melee', stack: 1, rarity: 4 }],
    ]);
    store.prefixesMap = new Map([
      [72, { id: 72, name: 'Menacing', en: 'Menacing', type: 'accessory', isGod: true, godCat: 'accessory' }],
      [82, { id: 82, name: 'Unreal', en: 'Unreal', type: 'ranged', isGod: true, godCat: 'ranged' }],
      [83, { id: 83, name: 'Mythical', en: 'Mythical', type: 'magic', isGod: true, godCat: 'magic' }],
      [57, { id: 57, name: 'Ruthless', en: 'Ruthless', type: 'summon', isGod: true, godCat: 'summon' }],
      [81, { id: 81, name: 'Legendary', en: 'Legendary', type: 'melee', isGod: true, godCat: 'melee' }],
    ]);

    expect(resolveSmartGodPrefix(1).prefixId).toBe(72);
    expect(resolveSmartGodPrefix(2).prefixId).toBe(82);
    expect(resolveSmartGodPrefix(3).prefixId).toBe(83);
    expect(resolveSmartGodPrefix(4).prefixId).toBe(57);
    expect(resolveSmartGodPrefix(5).prefixId).toBe(81);

    for (const sample of [-5, 0, 512, 4096, 3 * 1024 * 1024]) {
      expect(formatFileSize(sample)).toBe(formatByteSize(sample));
    }
  });
});
