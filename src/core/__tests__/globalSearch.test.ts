import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  computeScopeCounts,
  createGlobalSearchIndex,
  parseSearchQuery,
  runGlobalSearch,
  type IdsRefBundle,
  type TShockRefBundle,
} from '../globalSearch';

const dataDir = path.resolve(import.meta.dirname, '../../../public/data');
const tshockBundle: TShockRefBundle = JSON.parse(
  fs.readFileSync(path.join(dataDir, 'tshock-ref.min.json'), 'utf8')
);
const idsBundle: IdsRefBundle = JSON.parse(
  fs.readFileSync(path.join(dataDir, 'ids-ref.min.json'), 'utf8')
);

const index = createGlobalSearchIndex({
  tshock: tshockBundle,
  ids: idsBundle,
  items: [
    { id: 757, name: '泰拉刃', en: 'Terra Blade', zh: '泰拉刃', py: 'tailaren', pys: 'tlr', cat: 'weapon', stack: 1, rarity: 8 },
    { id: 2, name: '土块', en: 'Dirt Block', zh: '土块', py: 'tukuai', pys: 'tk', cat: 'block', stack: 9999, rarity: 0 },
  ],
  buffs: [
    { id: 1, key: 'ObsidianSkin', name: '黑曜石皮肤', en: 'Obsidian Skin', zh: '黑曜石皮肤', tip: '对熔岩免疫', py: 'heiyaoshipifu', pys: 'hyspf' },
  ],
  prefixes: [
    { id: 81, name: '传奇', en: 'Legendary', zh: '传奇', type: 'melee', isGod: true, godCat: 'melee' },
    { id: 65, name: '护佑', en: 'Warding', zh: '护佑', type: 'accessory', isGod: true, godCat: 'def4' },
    { id: 39, name: '碎裂', en: 'Broken', zh: '碎裂', type: 'melee', isGod: false, godCat: null },
  ],
  overlay: null,
  preferZh: true,
});

describe('globalSearch offline bundles integrity', () => {
  it('loads real TShock 6.2.1 commands, subcommands, and permissions including passive perms', () => {
    expect(tshockBundle.commands.length).toBeGreaterThanOrEqual(90);
    expect(tshockBundle.permissions.length).toBeGreaterThanOrEqual(150);
    expect(tshockBundle.permissions.some((p) => p.kind === 'passive' && p.node === 'tshock.world.modify')).toBe(true);
    expect(tshockBundle.permissions.some((p) => p.node === 'tshock.rest.manage')).toBe(true);
    const region = tshockBundle.commands.find((c) => c.id === 'region');
    expect(region?.subs?.length).toBeGreaterThanOrEqual(10);
  });

  it('loads real Terraria 1.4.6.2 tiles and NPCs including negative NetIDs', () => {
    expect(idsBundle.tiles.length).toBeGreaterThanOrEqual(700);
    expect(idsBundle.npcs.length).toBeGreaterThanOrEqual(750);
    const greenSlime = idsBundle.npcs.find((n) => n.id === -3);
    expect(greenSlime?.key).toBe('GreenSlime');
    expect(greenSlime?.zh).toContain('史莱姆');
    expect(typeof greenSlime?.spr).toBe('number');
    expect(greenSlime!.spr!).toBeGreaterThanOrEqual(696);
  });
});

describe('parseSearchQuery', () => {
  it('parses slash, at, hash, and keyword prefixes', () => {
    expect(parseSearchQuery('/give', 'all')).toMatchObject({ effectiveScope: 'cmd', prefixUsed: '/', tokens: ['give'] });
    expect(parseSearchQuery('@world.modify', 'all')).toMatchObject({ effectiveScope: 'perm', prefixUsed: '@', tokens: ['world.modify'] });
    expect(parseSearchQuery('#-3', 'all')).toMatchObject({ effectiveScope: 'id', prefixUsed: '#', isNumeric: true, numericValue: -3 });
    expect(parseSearchQuery('npc:slime', 'all')).toMatchObject({ effectiveScope: 'npc', prefixUsed: 'npc:', tokens: ['slime'] });
  });

  it('auto-detects permission intent on dot-separated nodes', () => {
    expect(parseSearchQuery('tshock.ignore.ssc', 'all').hasPermissionIntent).toBe(true);
    expect(parseSearchQuery('world.modify', 'all').hasPermissionIntent).toBe(true);
    expect(parseSearchQuery('region', 'all').hasPermissionIntent).toBe(false);
  });
});

describe('runGlobalSearch', () => {
  it('filters out permissions by default in all-scope command search and reports hiddenPermCount', () => {
    const res = runGlobalSearch(index, 'modify', { scope: 'all' });
    expect(res.items.some((i) => i.type === 'perm')).toBe(false);
    expect(res.hiddenPermCount).toBeGreaterThan(0);
  });

  it('surfaces passive permissions when typing permission node or using @ prefix', () => {
    const byNode = runGlobalSearch(index, 'tshock.world.modify', { scope: 'all' });
    expect(byNode.items[0]?.type).toBe('perm');
    if (byNode.items[0]?.type === 'perm') {
      expect(byNode.items[0].record.kind).toBe('passive');
    }

    const byPrefix = runGlobalSearch(index, '@rod', { scope: 'all', permMode: 'passive' });
    expect(byPrefix.items.some((i) => i.type === 'perm' && i.record.node === 'tshock.tp.rod')).toBe(true);
  });

  it('matches TShock command aliases and auto-highlights matched subcommands', () => {
    const aliasRes = runGlobalSearch(index, '/bc', { scope: 'all' });
    expect(aliasRes.items[0]).toMatchObject({ type: 'cmd' });
    if (aliasRes.items[0]?.type === 'cmd') {
      expect(aliasRes.items[0].record.id).toBe('broadcast');
    }

    const subRes = runGlobalSearch(index, 'worldevent bloodmoon', { scope: 'all' });
    expect(subRes.items[0]?.type).toBe('cmd');
    if (subRes.items[0]?.type === 'cmd') {
      expect(subRes.items[0].record.id).toBe('worldevent');
      expect(subRes.items[0].matchedSubNames).toContain('bloodmoon');
    }
  });

  it('matches negative NPC NetIDs, internal keys, and Chinese pinyin', () => {
    const negRes = runGlobalSearch(index, '-3', { scope: 'npc' });
    expect(negRes.items[0]).toMatchObject({ type: 'npc' });
    if (negRes.items[0]?.type === 'npc') {
      expect(negRes.items[0].record.id).toBe(-3);
    }

    const keyRes = runGlobalSearch(index, 'DevourerHead', { scope: 'npc' });
    expect(keyRes.items[0]?.type).toBe('npc');
    if (keyRes.items[0]?.type === 'npc') {
      expect(keyRes.items[0].record.id).toBe(7);
    }

    const pyRes = runGlobalSearch(index, 'tlr', { scope: 'all' });
    expect(pyRes.items.some((i) => i.type === 'item' && i.record.id === 757)).toBe(true);
  });

  it('computes live match counts across all categories for sidebar navigation', () => {
    const emptyCounts = computeScopeCounts(index, '');
    expect(emptyCounts.cmd).toBeGreaterThanOrEqual(90);
    expect(emptyCounts.tile).toBeGreaterThanOrEqual(700);
    expect(emptyCounts.npc).toBeGreaterThanOrEqual(750);

    const slimeCounts = computeScopeCounts(index, '史莱姆');
    expect(slimeCounts.npc).toBeGreaterThan(5);
    expect(slimeCounts.cmd).toBe(1); // /worldevent rain（史莱姆雨）

    const cthulhuCounts = computeScopeCounts(index, '克苏鲁');
    expect(cthulhuCounts.npc).toBeGreaterThan(0);
    expect(cthulhuCounts.cmd).toBe(0);
  });

  it('supports combined tshock scope returning commands and permissions together', () => {
    const res = runGlobalSearch(index, 'warp', { scope: 'tshock' });
    const types = new Set(res.items.map((i) => i.type));
    expect(types.has('cmd')).toBe(true);
    expect(types.has('perm')).toBe(true);
    expect(res.items[0]?.type).toBe('cmd');
  });

  it('matches prefixes by stat effects and supports prefix category filtering', () => {
    const statRes = runGlobalSearch(index, '近战毕业', { scope: 'prefix' });
    expect(statRes.items.some((i) => i.type === 'prefix' && i.record.id === 81)).toBe(true);

    const negRes = runGlobalSearch(index, '', { scope: 'prefix', prefixCat: 'negative' });
    expect(negRes.items.length).toBeGreaterThan(0);
    expect(negRes.items.every((i) => i.type === 'prefix')).toBe(true);
    expect(negRes.items.some((i) => i.type === 'prefix' && i.record.id === 81)).toBe(false);
  });

  it('includes item/buff/prefix on bare # prefix and balances groups via perTypeLimit', () => {
    const res = runGlobalSearch(index, '#', { scope: 'all', perTypeLimit: 2 });
    const types = new Set(res.items.map((i) => i.type));
    expect(types.has('tile')).toBe(true);
    expect(types.has('npc')).toBe(true);
    expect(types.has('item')).toBe(true);
    expect(types.has('buff')).toBe(true);
    expect(types.has('prefix')).toBe(true);
    expect(res.items.filter((i) => i.type === 'tile').length).toBeLessThanOrEqual(2);
    expect(res.items.filter((i) => i.type === 'npc').length).toBeLessThanOrEqual(2);
  });
});
