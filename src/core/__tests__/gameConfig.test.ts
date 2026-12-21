import { describe, it, expect } from 'vitest';
import {
  parseGameConfig,
  serializeGameConfig,
  getSecretSeeds,
  setSecretSeeds,
  toggleSecretSeed,
  hasSecretSeed,
  getMouseColor,
  setMouseColor,
  getMouseBorderColor,
  setMouseBorderColor,
  getMappedBool,
  setMappedBool,
  rgbToHex,
  hexToRgb,
  getGameLanguage,
  setGameLanguage,
  getClientUuid,
  setClientUuid,
  getResourcePacksConfig,
  setResourcePacksConfig,
} from '../gameConfig';
import {
  mergeResourcePacks,
  parsePackJson,
  toResourcePackConfigEntries,
} from '@/platform/resourcePacks';

const PC_SAMPLE = JSON.stringify(
  {
    AutoSave: true,
    UnlockMusicSwap: false,
    WorldRollbacksToKeep: 2,
    LastLaunchedVersion: 326,
    ClientUUID: 'XD-12345###token',
    UseScreenShake: false,
    UseStormEffect: false,
    SettingsEnabled_TilesSwayInWind: false,
    SettingsEnabled_MinersWobble: true,
    DisableLeftShiftTrashCan: true,
    PlayWhenUnfocused: false,
    MouseColor: { R: 255, G: 50, B: 95 },
    MouseBorderColor: { R: 64, G: 64, B: 64, A: 64 },
    SecretSeeds: ['royale with cheese'],
    ResourcePacks: [{ FileName: 'PackA', Enabled: true, SortingOrder: 0 }],
    UnknownFutureField: { nested: 42 },
  },
  null,
  2
);

const MOBILE_SAMPLE = JSON.stringify(
  {
    AutoSave: true,
    UnlockMusicSwap: false,
    WorldRollbacksToKeep: 1,
    LastLaunchedVersion: 329,
    ClientUUID: '00000000-0000-4000-8000-000000000001',
    DisableCameraShake: false,
    UseStormEffects: true,
    TilesSwayInWind: true,
    MinersWobble: true,
    DisabledLeftShiftTrashCan: true,
    TouchControlsProfile: 'Profile1',
    AutoSwing: true,
    MKColorR: 255,
    MKColorG: 50,
    MKColorB: 95,
    MKBorderColorR: 255,
    MKBorderColorG: 255,
    MKBorderColorB: 255,
    MKBorderColorA: 64,
    SecretSeeds: '[]',
    UnknownMobileField: 'keep-me',
  },
  null,
  2
);

describe('gameConfig parser & serializer', () => {
  it('parses PC config.json, edits secret seeds/colors/flags, and preserves unknown fields', () => {
    const cfg = parseGameConfig(PC_SAMPLE);
    expect(cfg.platform).toBe('pc');
    expect(cfg.secretSeedsStorage).toBe('array');
    expect(getSecretSeeds(cfg)).toEqual(['royale with cheese']);
    expect(hasSecretSeed(cfg, 'ROYALE WITH CHEESE')).toBe(true);

    toggleSecretSeed(cfg, 'monochrome', true);
    expect(getSecretSeeds(cfg)).toEqual(['royale with cheese', 'monochrome']);
    toggleSecretSeed(cfg, 'royale with cheese', false);
    expect(getSecretSeeds(cfg)).toEqual(['monochrome']);

    expect(getMouseColor(cfg)).toEqual({ r: 255, g: 50, b: 95 });
    setMouseColor(cfg, { r: 10, g: 20, b: 30 });
    expect(cfg.raw.MouseColor).toEqual({ R: 10, G: 20, B: 30 });

    expect(getMappedBool(cfg, 'screenShake')).toBe(false);
    setMappedBool(cfg, 'screenShake', true);
    expect(cfg.raw.UseScreenShake).toBe(true);

    setMappedBool(cfg, 'stormEffects', true);
    expect(cfg.raw.UseStormEffect).toBe(true);

    const out = JSON.parse(serializeGameConfig(cfg));
    expect(Array.isArray(out.SecretSeeds)).toBe(true);
    expect(out.SecretSeeds).toEqual(['monochrome']);
    expect(out.ClientUUID).toBe('XD-12345###token');
    expect(out.UnknownFutureField).toEqual({ nested: 42 });
  });

  it('parses Mobile config.json with JSON-string SecretSeeds and flat MKColor keys', () => {
    const cfg = parseGameConfig(MOBILE_SAMPLE);
    expect(cfg.platform).toBe('mobile');
    expect(cfg.secretSeedsStorage).toBe('jsonString');
    expect(getSecretSeeds(cfg)).toEqual([]);

    setSecretSeeds(cfg, ['royale with cheese', 'ROYALE WITH CHEESE', 'planetoids']);
    expect(getSecretSeeds(cfg)).toEqual(['royale with cheese', 'planetoids']);
    expect(cfg.raw.SecretSeeds).toBe('["royale with cheese","planetoids"]');

    expect(getMouseColor(cfg)).toEqual({ r: 255, g: 50, b: 95 });
    setMouseColor(cfg, { r: 100, g: 150, b: 200 });
    expect(cfg.raw.MKColorR).toBe(100);
    expect(cfg.raw.MKColorG).toBe(150);
    expect(cfg.raw.MKColorB).toBe(200);

    expect(getMouseBorderColor(cfg)).toEqual({ r: 255, g: 255, b: 255, a: 64 });
    setMouseBorderColor(cfg, { r: 1, g: 2, b: 3, a: 128 });
    expect(cfg.raw.MKBorderColorA).toBe(128);

    // Inverted DisableCameraShake
    expect(getMappedBool(cfg, 'screenShake')).toBe(true);
    setMappedBool(cfg, 'screenShake', false);
    expect(cfg.raw.DisableCameraShake).toBe(true);

    setMappedBool(cfg, 'disableLeftShiftTrash', false);
    expect(cfg.raw.DisabledLeftShiftTrashCan).toBe(false);

    const out = JSON.parse(serializeGameConfig(cfg));
    expect(typeof out.SecretSeeds).toBe('string');
    expect(out.UnknownMobileField).toBe('keep-me');
  });

  it('converts RGB and hex cleanly', () => {
    expect(rgbToHex({ r: 255, g: 50, b: 95 })).toBe('#ff325f');
    expect(hexToRgb('#ff325f')).toEqual({ r: 255, g: 50, b: 95 });
    expect(hexToRgb('invalid')).toBeNull();
  });

  it('normalizes, merges, and reorders ResourcePacks between config.json and disk', () => {
    const cfg = parseGameConfig(PC_SAMPLE);
    setResourcePacksConfig(cfg, [
      { FileName: 'PackB', Enabled: true, SortingOrder: 5 },
      { FileName: 'PackA', Enabled: true, SortingOrder: 1 },
      { FileName: 'MissingPack', Enabled: false, SortingOrder: 9 },
    ]);
    expect(getResourcePacksConfig(cfg)).toEqual([
      { FileName: 'PackA', Enabled: true, SortingOrder: 0 },
      { FileName: 'PackB', Enabled: true, SortingOrder: 1 },
      { FileName: 'MissingPack', Enabled: false, SortingOrder: 0 },
    ]);

    const packMeta = parsePackJson(
      JSON.stringify({ Name: 'Pack A Display', Author: 'Alice', Description: 'Desc', Version: { major: 1, minor: 2 } }),
      'PackA'
    );
    expect(packMeta).toEqual({
      name: 'Pack A Display',
      author: 'Alice',
      description: 'Desc',
      version: '1.2',
      iconFile: 'icon.png',
    });

    const merged = mergeResourcePacks(getResourcePacksConfig(cfg), [
      {
        fileName: 'PackA',
        source: 'local',
        isZip: false,
        name: packMeta.name,
        author: packMeta.author,
        description: packMeta.description,
        version: packMeta.version,
        iconDataUrl: null,
      },
      {
        fileName: 'NewDiskPack',
        source: 'workshop',
        isZip: false,
        name: 'New Pack',
        author: 'Bob',
        description: '',
        version: '1.0',
        iconDataUrl: null,
      },
    ]);

    expect(merged.map((m) => [m.fileName, m.enabled, m.existsOnDisk])).toEqual([
      ['PackA', true, true],
      ['PackB', true, false],
      ['MissingPack', false, false],
      ['NewDiskPack', false, true],
    ]);

    // Move PackB above PackA
    const reordered = [merged[1], merged[0], merged[2], merged[3]];
    expect(toResourcePackConfigEntries(reordered)).toEqual([
      { FileName: 'PackB', Enabled: true, SortingOrder: 0 },
      { FileName: 'PackA', Enabled: true, SortingOrder: 1 },
      { FileName: 'MissingPack', Enabled: false, SortingOrder: 0 },
      { FileName: 'NewDiskPack', Enabled: false, SortingOrder: 0 },
    ]);
  });

  it('reads and writes Language (PC string vs Mobile numeric enum) and ClientUUID', () => {
    const pc = parseGameConfig(JSON.stringify({ Language: 'zh-Hans', ClientUUID: 'XD-123' }));
    expect(getGameLanguage(pc)).toBe('zh-Hans');
    setGameLanguage(pc, 'ja-JP');
    expect(pc.raw.Language).toBe('ja-JP');

    expect(getClientUuid(pc)).toBe('XD-123');
    const customUuid = '00000000-0000-4000-8000-000000000002';
    setClientUuid(pc, `  ${customUuid}  `);
    expect(pc.raw.ClientUUID).toBe(customUuid);

    const mob = parseGameConfig(
      JSON.stringify({ Language: 7, AutoSwing: true, ClientUUID: 'abc-123', SecretSeeds: '[]' })
    );
    expect(mob.platform).toBe('mobile');
    expect(getGameLanguage(mob)).toBe('zh-Hans');
    setGameLanguage(mob, 'zh-Hant');
    expect(mob.raw.Language).toBe(12);
    setGameLanguage(mob, 'en-US');
    expect(mob.raw.Language).toBe(1);
  });
});
