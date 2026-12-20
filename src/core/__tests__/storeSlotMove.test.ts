import { describe, it, expect, beforeEach } from 'vitest';
import { createDefaultPlayer } from '../plr';
import {
  store,
  swapSlots,
  moveSlotToInventoryBag,
  setEquipmentSubTab,
  setActiveLoadout,
  isSlotHidden,
  toggleSlotVisibility,
  closePlrFile,
} from '@/store';

describe('Cross-bag & loadout slot operations', () => {
  beforeEach(() => {
    closePlrFile();
    store.player = createDefaultPlayer('BagTester', 329);
    store.targetVersion = 329;
    store.isModified = false;
  });

  it('moves items across bags into first empty slot, guards coin/ammo slots, and enforces favorited support', () => {
    const p = store.player!;
    p.inventory[0] = { id: 4956, stack: 1, prefix: 81, favorited: true };
    p.inventory[2] = { id: 3507, stack: 1, prefix: 81, favorited: true };
    p.bank[0] = { id: 29, stack: 5, prefix: 0 };
    store.inventorySubTab = 'piggy';

    // 即使悬停切页已将 inventorySubTab 切到 piggy，从主包移入猪猪存钱罐仍落到首个空位且剥离 favorited
    expect(moveSlotToInventoryBag('inventory', 0, 0, 'piggy')).toBe(true);
    expect(p.inventory[0].id).toBe(0);
    expect(p.bank[1]).toEqual({ id: 4956, stack: 1, prefix: 81 });
    expect(store.isModified).toBe(true);

    // 同包标签松手为无操作
    expect(moveSlotToInventoryBag('bank', 1, 0, 'piggy')).toBe(false);

    // 虚空保险库支持 favorited，应保留
    expect(moveSlotToInventoryBag('inventory', 2, 0, 'void')).toBe(true);
    expect(p.bank4[0]).toEqual({ id: 3507, stack: 1, prefix: 81, favorited: true });

    // 主背包 0..49 满格时，不会误把银行物品塞进 50..57 钱币/弹药槽
    for (let i = 0; i < 50; i++) {
      p.inventory[i] = { id: 2, stack: 1, prefix: 0 };
    }
    p.inventory[50] = { id: 0, stack: 0, prefix: 0 };
    expect(moveSlotToInventoryBag('bank', 0, 0, 'main')).toBe(false);
    expect(p.bank[0]).toEqual({ id: 29, stack: 5, prefix: 0 });
    expect(p.inventory[50].id).toBe(0);
  });

  it('swaps across equipment loadouts and respects v322 favorited protocol boundary', () => {
    const p = store.player!;
    p.armor[3] = { id: 4989, stack: 2, prefix: 65, favorited: true };
    p.loadouts[1].armor[3] = { id: 1131, stack: 5, prefix: 66 };

    setEquipmentSubTab(1);
    expect(swapSlots('armor', 3, 0, 'armor', 3, 1)).toBe(true);
    expect(p.armor[3]).toEqual({ id: 1131, stack: 5, prefix: 66 });
    expect(p.loadouts[1].armor[3]).toEqual({ id: 4989, stack: 2, prefix: 65, favorited: true });

    // 协议低于 322 时装备槽不保留 favorited
    store.targetVersion = 279;
    p.inventory[0] = { id: 4989, stack: 1, prefix: 65, favorited: true };
    expect(swapSlots('inventory', 0, 0, 'armor', 3, 0)).toBe(true);
    expect(p.armor[3]).toEqual({ id: 4989, stack: 1, prefix: 65 });
  });

  it('mirrors hideVisibleAccessory bit layout and swaps visibility like in-game loadout switching', () => {
    const p = store.player!;
    p.currentLoadoutIndex = 0;
    // 游戏位序：槽位 3..7 -> hideVisual1 第 3..7 位，槽位 8..9 -> hideVisual2 第 0..1 位
    p.hideVisual1 = (1 << 3) | (1 << 7);
    p.hideVisual2 = 1 << 1;
    // 当前配装 loadout.hide 是陈旧数据，不应影响显示
    p.loadouts[0].hide[4] = true;

    expect(isSlotHidden(0, 3)).toBe(true);
    expect(isSlotHidden(0, 4)).toBe(false);
    expect(isSlotHidden(0, 7)).toBe(true);
    expect(isSlotHidden(0, 8)).toBe(false);
    expect(isSlotHidden(0, 9)).toBe(true);

    // 当前配装切换可见性只改 hideVisual 位
    toggleSlotVisibility(0, 4);
    expect(isSlotHidden(0, 4)).toBe(true);
    expect(p.hideVisual1).toBe((1 << 3) | (1 << 4) | (1 << 7));
    toggleSlotVisibility(0, 4);
    expect(p.hideVisual1).toBe((1 << 3) | (1 << 7));
    toggleSlotVisibility(0, 8);
    expect(isSlotHidden(0, 8)).toBe(true);
    expect(p.hideVisual2).toBe((1 << 0) | (1 << 1));

    // 未生效配装读写自身 loadout.hide
    p.loadouts[1].hide[5] = true;
    expect(isSlotHidden(1, 5)).toBe(true);
    toggleSlotVisibility(1, 6);
    expect(p.loadouts[1].hide[6]).toBe(true);
    expect(isSlotHidden(1, 6)).toBe(true);

    // 激活配置 1：与游戏 TrySwitchingLoadout 两次 Swap 一致
    // activeHide = {3,7,8,9}；先与 loadout0.hide({4}) 交换，再与 loadout1.hide({5,6}) 交换
    setActiveLoadout(1);
    expect(p.currentLoadoutIndex).toBe(1);
    expect(p.hideVisual1).toBe((1 << 5) | (1 << 6));
    expect(p.hideVisual2).toBe(0);
    expect(isSlotHidden(1, 5)).toBe(true);
    expect(isSlotHidden(1, 6)).toBe(true);
    expect(isSlotHidden(1, 3)).toBe(false);
    // loadout0.hide = 原 activeHide；loadout1.hide = 原 loadout0.hide
    expect(isSlotHidden(0, 3)).toBe(true);
    expect(isSlotHidden(0, 4)).toBe(false);
    expect(isSlotHidden(0, 7)).toBe(true);
    expect(isSlotHidden(0, 8)).toBe(true);
    expect(isSlotHidden(0, 9)).toBe(true);
    expect(p.loadouts[1].hide[4]).toBe(true);
    expect(p.loadouts[1].hide[5]).toBe(false);
  });
});
