import { afterEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_LOCALE,
  getActiveLocale,
  matchSupportedLocale,
  setLocale,
  t,
} from '../index';
import { translateNativeErrorMessage } from '../nativeErrors';
import { localizeRawMaterials, type GameLocaleOverlay } from '../gameData';
import { formatPrefixStats, isNegativePrefix } from '@/data/prefixes';

describe('i18n foundation', () => {
  afterEach(async () => {
    await setLocale(DEFAULT_LOCALE, { persist: false });
  });

  it('normalizes BCP-47 locale codes cleanly', () => {
    expect(matchSupportedLocale('zh-CN')).toBe('zh-CN');
    expect(matchSupportedLocale('zh_Hans_CN')).toBe('zh-CN');
    expect(matchSupportedLocale('zh-TW')).toBe('zh-CN');
    expect(matchSupportedLocale('en')).toBe('en-US');
    expect(matchSupportedLocale('en-GB')).toBe('en-US');
    expect(matchSupportedLocale('ja-JP')).toBeNull();
  });

  it('lazy-loads en-US messages and switches translations dynamically', async () => {
    expect(getActiveLocale()).toBe('zh-CN');
    expect(t('common.nav.player')).toBe('角色存档');

    await setLocale('en-US', { persist: false });
    expect(getActiveLocale()).toBe('en-US');
    expect(t('common.nav.player')).toBe('Players');
    expect(t('common.nav.newVersion', { version: '1.2.0' })).toBe('New version v1.2.0 available');
  });

  it('decodes structured native [TF_ERR:...] error messages across locales', async () => {
    expect(translateNativeErrorMessage('[TF_ERR:SHIZUKU_NOT_RUNNING]')).toContain('Shizuku');
    expect(translateNativeErrorMessage('[TF_ERR:MAP_DIR_EXISTS|Hero]')).toBe('已存在同名小地图文件夹: Hero');
    expect(translateNativeErrorMessage('[TF_ERR:UPDATE_WRITE_FAILED] EACCES')).toBe('写入更新文件失败: EACCES');
    expect(
      translateNativeErrorMessage('[TF_ERR:READ_FILE_FAILED] [TF_ERR:SHIZUKU_TIMEOUT]')
    ).toContain('连接 Shizuku 文件服务超时');
    expect(translateNativeErrorMessage('Plain OS error')).toBe('Plain OS error');

    await setLocale('en-US', { persist: false });
    expect(translateNativeErrorMessage('[TF_ERR:MAP_DIR_EXISTS|Hero]')).toBe(
      'A minimap folder with the same name already exists: Hero'
    );
    expect(translateNativeErrorMessage('[TF_ERR:UPDATE_HTTP_FAILED|502]')).toBe(
      'Update download failed: HTTP 502'
    );
  });

  it('formats structured prefix stats per locale and accurately classifies negative prefixes', async () => {
    // #83 Mythical has -10% manaCost (which is beneficial, NOT negative)
    expect(isNegativePrefix(83)).toBe(false);
    // #27 Adept has -15% manaCost (beneficial)
    expect(isNegativePrefix(27)).toBe(false);
    // #29 Intense has +10% manaCost (negative)
    expect(isNegativePrefix(29)).toBe(true);
    // #39 Broken has -30% damage, -20% knockback (negative)
    expect(isNegativePrefix(39)).toBe(true);
    // #57 Ruthless has +18% damage, -10% knockback (has a negative stat)
    expect(isNegativePrefix(57)).toBe(true);

    expect(formatPrefixStats(81)).toContain('+15% 伤害');
    expect(formatPrefixStats(81)).toContain('近战毕业');

    await setLocale('en-US', { persist: false });
    expect(formatPrefixStats(81)).toContain('+15% Damage');
    expect(formatPrefixStats(81)).toContain('Melee BiS');
    expect(formatPrefixStats(0)).toBe('No Prefix');
  });

  it('applies official game locale overlay to pixel art materials without mutating raw data', () => {
    const raw = {
      version: 1,
      paint_names: { '1': '红漆' },
      materials: [
        { kind: 'tile' as const, id: 0, name: '土块', item_id: 2, color: '#976B4B', paint_colors: {} },
        { kind: 'wall' as const, id: 1, name: '石墙', item_id: 26, color: '#343434', paint_colors: {} },
      ],
    };
    const overlay: GameLocaleOverlay = {
      culture: 'en-US',
      paints: { '1': 'Red Paint' },
      tiles: { '0': 'Dirt Block' },
      walls: { '1': 'Stone Wall' },
    };
    const localized = localizeRawMaterials(raw, overlay);
    expect(localized.paint_names?.['1']).toBe('Red Paint');
    expect(localized.materials[0].name).toBe('Dirt Block');
    expect(localized.materials[1].name).toBe('Stone Wall');
    expect(raw.materials[0].name).toBe('土块');
  });
});
