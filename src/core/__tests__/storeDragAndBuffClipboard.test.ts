import { describe, it, expect, beforeEach } from 'vitest';
import { createDefaultPlayer } from '../plr';
import {
  store,
  swapSlots,
  moveSlotToInventoryBag,
  setEquipmentSubTab,
  copyBuffSlot,
  clearCopiedBuff,
  closePlrFile,
} from '@/store';

describe('Cross-bag drag & single-slot buff clipboard', () => {
  beforeEach(() => {
    clearCopiedBuff();
    closePlrFile();
    store.player = createDefaultPlayer('BagTester', 329);
    store.isModified = false;
  });

  it('moves an inventory item into target bank first empty slot and strips unsupported favorited flag', () => {
    const p = store.player!;
    p.inventory[0] = { id: 4956, stack: 1, prefix: 81, favorited: true };
    p.bank[0] = { id: 29, stack: 5, prefix: 0 };

    const moved = moveSlotToInventoryBag('inventory', 0, 0, 'piggy');
    expect(moved).toBe(true);
    expect(p.inventory[0].id).toBe(0);
    // bank[0] was occupied, so it lands in bank[1], without favorited
    expect(p.bank[1]).toEqual({ id: 4956, stack: 1, prefix: 81 });
    expect(store.isModified).toBe(true);
  });

  it('preserves favorited when moving into void vault (bank4)', () => {
    const p = store.player!;
    p.inventory[2] = { id: 3507, stack: 1, prefix: 81, favorited: true };

    const moved = moveSlotToInventoryBag('inventory', 2, 0, 'void');
    expect(moved).toBe(true);
    expect(p.inventory[2].id).toBe(0);
    expect(p.bank4[0]).toEqual({ id: 3507, stack: 1, prefix: 81, favorited: true });
  });

  it('does not auto-insert into coin/ammo slots (50..57) when main bag (0..49) is full', () => {
    const p = store.player!;
    for (let i = 0; i < 50; i++) {
      p.inventory[i] = { id: 2, stack: 1, prefix: 0 };
    }
    p.inventory[50] = { id: 0, stack: 0, prefix: 0 };
    p.bank[0] = { id: 4956, stack: 1, prefix: 81 };

    const moved = moveSlotToInventoryBag('bank', 0, 0, 'main');
    expect(moved).toBe(false);
    expect(p.bank[0].id).toBe(4956);
    expect(p.inventory[50].id).toBe(0);
  });

  it('swaps equipment slots across different loadouts cleanly', () => {
    const p = store.player!;
    // currentLoadoutIndex 默认为 0，因此配置 1 的装备存放在 p.armor，配置 2 存放在 p.loadouts[1].armor
    p.armor[3] = { id: 4989, stack: 1, prefix: 65 };
    p.loadouts[1].armor[3] = { id: 1131, stack: 1, prefix: 66 };

    setEquipmentSubTab(1);
    expect(store.equipmentSubTab).toBe(1);
    expect(store.loadoutTab).toBe(1);

    const ok = swapSlots('armor', 3, 0, 'armor', 3, 1);
    expect(ok).toBe(true);
    expect(p.armor[3]).toMatchObject({ id: 1131, prefix: 66 });
    expect(p.loadouts[1].armor[3]).toMatchObject({ id: 4989, prefix: 65 });
  });

  it('copies and clears single-slot buff across player close/reload', () => {
    copyBuffSlot({ type: 5, time: 216000 });
    expect(store.copiedBuff).toEqual({ type: 5, time: 216000 });

    closePlrFile();
    expect(store.copiedBuff).toEqual({ type: 5, time: 216000 });

    clearCopiedBuff();
    expect(store.copiedBuff).toBeNull();
  });
});
