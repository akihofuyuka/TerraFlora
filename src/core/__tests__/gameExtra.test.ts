import { describe, it, expect } from 'vitest';
import { parseServersDat, serializeServersDat } from '../serversDat';
import {
  listFavoriteEntries,
  parseFavoritesJson,
  pruneUnstarredFavorites,
  removeFavoriteEntry,
  serializeFavoritesJson,
  setFavoriteEntry,
} from '../favoritesJson';
import {
  formatXnaKeyLabel,
  getProfileKeybinds,
  getSelectedInputProfile,
  keyboardCodeToXnaKey,
  listInputProfileNames,
  parseInputProfiles,
  serializeInputProfiles,
  setProfileKeybind,
  setSelectedInputProfile,
} from '../inputProfiles';

describe('Phase 4 game root extra file codecs', () => {
  it('round-trips servers.dat binary entries cleanly', () => {
    const bytes = serializeServersDat({
      version: 326,
      entries: [
        { name: 'Test Server A', ip: '198.51.100.10', port: 7777 },
        { name: 'Survival', ip: '203.0.113.20', port: 7778 },
      ],
    });
    const parsed = parseServersDat(bytes);
    expect(parsed.version).toBe(326);
    expect(parsed.entries).toEqual([
      { name: 'Test Server A', ip: '198.51.100.10', port: 7777 },
      { name: 'Survival', ip: '203.0.113.20', port: 7778 },
    ]);
    expect(serializeServersDat(parsed)).toEqual(bytes);
  });

  it('round-trips Mobile dedServers.dat fixed-slot format byte-for-byte', () => {
    // Synthetic Mobile DR Studios dedServers.dat (2 active entries + 8 empty 17-byte padding slots)
    const meta1 = new Uint8Array([1, 0, 8, 0, 0, 0, 2, 1, 0]);
    const bytes = serializeServersDat({
      version: 329,
      format: 'mobile-ded',
      slotCount: 10,
      entries: [
        {
          name: 'My Server',
          customName: 'My Server',
          worldName: 'Join server to get world info...',
          ip: '198.51.100.1',
          port: 7777,
          metaBytes: meta1,
          tailByte: 1,
        },
        {
          name: 'Join server to get world info...',
          customName: '',
          worldName: 'Join server to get world info...',
          ip: '203.0.113.5',
          port: 7779,
        },
      ],
    });

    const parsed = parseServersDat(bytes);
    expect(parsed.format).toBe('mobile-ded');
    expect(parsed.version).toBe(329);
    expect(parsed.slotCount).toBe(10);
    expect(parsed.entries).toHaveLength(2);
    expect(parsed.entries[0]).toMatchObject({
      name: 'My Server',
      customName: 'My Server',
      worldName: 'Join server to get world info...',
      ip: '198.51.100.1',
      port: 7777,
      tailByte: 1,
    });
    expect(parsed.entries[0].metaBytes).toEqual(meta1);
    expect(parsed.entries[1]).toMatchObject({
      name: 'Join server to get world info...',
      customName: '',
      ip: '203.0.113.5',
      port: 7779,
    });

    expect(serializeServersDat(parsed)).toEqual(bytes);
  });

  it('parses independently constructed raw PC servers.dat and Mobile dedServers.dat wire layouts', () => {
    const enc = new TextEncoder();
    const str7 = (s: string) => {
      const b = enc.encode(s);
      return [b.length, ...b];
    };
    const i32 = (n: number) => [n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, (n >> 24) & 0xff];

    // Independent raw PC servers.dat wire bytes
    const rawPc = new Uint8Array([
      ...i32(326),
      ...str7('Lan'),
      ...str7('198.51.100.1'),
      ...i32(7777),
    ]);
    const parsedPc = parseServersDat(rawPc);
    expect(parsedPc).toEqual({
      version: 326,
      format: 'pc',
      entries: [{ name: 'Lan', ip: '198.51.100.1', port: 7777 }],
    });
    expect(serializeServersDat(parsedPc)).toEqual(rawPc);

    // Independent raw Mobile DR Studios dedServers.dat wire bytes:
    // 4-byte version + 1 populated slot (worldName, ip, i32 port, 9B meta, customName, 1B tail) + 9 empty 17B slots
    const emptySlot = new Array(17).fill(0);
    const meta9 = [0x01, 0x00, 0x08, 0x00, 0x00, 0x00, 0x02, 0x01, 0x00];
    const slot0 = [
      ...str7('WorldA'),
      ...str7('198.51.100.2'),
      ...i32(7778),
      ...meta9,
      ...str7('AliasA'),
      0x01,
    ];
    const rawMobile = new Uint8Array([
      ...i32(329),
      ...slot0,
      ...Array.from({ length: 9 }, () => emptySlot).flat(),
    ]);
    expect(rawMobile.length).toBe(4 + slot0.length + 9 * 17);

    const parsedMobile = parseServersDat(rawMobile);
    expect(parsedMobile.format).toBe('mobile-ded');
    expect(parsedMobile.version).toBe(329);
    expect(parsedMobile.slotCount).toBe(10);
    expect(parsedMobile.entries).toHaveLength(1);
    expect(parsedMobile.entries[0]).toMatchObject({
      name: 'AliasA',
      worldName: 'WorldA',
      customName: 'AliasA',
      ip: '198.51.100.2',
      port: 7778,
      tailByte: 1,
    });
    expect(Array.from(parsedMobile.entries[0].metaBytes!)).toEqual(meta9);
    expect(serializeServersDat(parsedMobile)).toEqual(rawMobile);
  });

  it('edits favorites.json and prunes unstarred ghost records while preserving unknown categories', () => {
    const fav = parseFavoritesJson(
      JSON.stringify({
        World: { 'a.wld': false, 'b.wld': true },
        Player: { 'hero.plr': true, 'old.plr': false },
        Custom: { 'x.dat': true },
      })
    );
    expect(listFavoriteEntries(fav, 'World')).toEqual([
      { fileName: 'b.wld', starred: true },
      { fileName: 'a.wld', starred: false },
    ]);

    setFavoriteEntry(fav, 'World', 'c.wld', true);
    expect(pruneUnstarredFavorites(fav)).toBe(2);
    removeFavoriteEntry(fav, 'World', 'b.wld');

    const out = JSON.parse(serializeFavoritesJson(fav));
    expect(out.World).toEqual({ 'c.wld': true });
    expect(out.Player).toEqual({ 'hero.plr': true });
    expect(out.Custom).toEqual({ 'x.dat': true });
  });

  it('parses input profiles.json, switches active profile, and extracts keybinds losslessly', () => {
    const prof = parseInputProfiles(
      JSON.stringify({
        'Selected Profile': 'Custom',
        Custom: {
          Settings: { Edittable: true },
          'Mouse And Keyboard': {
            Jump: ['Space'],
            Grapple: ['E'],
          },
        },
        "Redigit's Pick": {
          'Mouse And Keyboard': {
            Jump: ['Space'],
          },
        },
      })
    );
    expect(getSelectedInputProfile(prof)).toBe('Custom');
    expect(listInputProfileNames(prof)).toEqual(['Custom', "Redigit's Pick"]);
    expect(getProfileKeybinds(prof, 'Custom')).toEqual([
      { action: 'Jump', keys: ['Space'] },
      { action: 'Grapple', keys: ['E'] },
    ]);

    setSelectedInputProfile(prof, "Redigit's Pick");
    setProfileKeybind(prof, 'Custom', 'Grapple', ['Mouse4']);
    const out = JSON.parse(serializeInputProfiles(prof));
    expect(out['Selected Profile']).toBe("Redigit's Pick");
    expect(out.Custom.Settings).toEqual({ Edittable: true });
    expect(out.Custom['Mouse And Keyboard'].Grapple).toEqual(['Mouse4']);

    expect(keyboardCodeToXnaKey('Digit1')).toBe('D1');
    expect(keyboardCodeToXnaKey('ShiftLeft')).toBe('LeftShift');
    expect(keyboardCodeToXnaKey('Equal')).toBe('OemPlus');
    expect(formatXnaKeyLabel('Mouse1', 'zh-CN')).toBe('鼠标左键');
    expect(formatXnaKeyLabel('D5', 'zh-CN')).toBe('5');
  });
});
