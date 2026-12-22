import { afterEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_LOCALE,
  SUPPORTED_LOCALES,
  getActiveLocale,
  getLocaleDefinition,
  matchSupportedLocale,
  setLocale,
  t,
} from '../index';
import { translateNativeErrorMessage } from '../nativeErrors';
import {
  getGameCultureForLocale,
  localizeRawMaterials,
  resolveGameLocaleDataUrl,
  type GameLocaleOverlay,
} from '../gameData';
import { formatPrefixStats, isNegativePrefix } from '@/data/prefixes';

const NEW_LOCALES = [
  { code: 'de-DE', nativeName: 'Deutsch', shortLabel: 'DE', navPlayer: 'Charaktere' },
  { code: 'es-ES', nativeName: 'Español', shortLabel: 'ES', navPlayer: 'Personajes' },
  { code: 'fr-FR', nativeName: 'Français', shortLabel: 'FR', navPlayer: 'Personnages' },
  { code: 'it-IT', nativeName: 'Italiano', shortLabel: 'IT', navPlayer: 'Giocatori' },
  { code: 'pl-PL', nativeName: 'Polski', shortLabel: 'PL', navPlayer: 'Postacie' },
  { code: 'pt-BR', nativeName: 'Português (Brasil)', shortLabel: 'PT', navPlayer: 'Personagens' },
  { code: 'ru-RU', nativeName: 'Русский', shortLabel: 'RU', navPlayer: 'Персонажи' },
  { code: 'ja-JP', nativeName: '日本語', shortLabel: 'JA', navPlayer: 'キャラクター' },
  { code: 'ko-KR', nativeName: '한국어', shortLabel: 'KO', navPlayer: '캐릭터' },
] as const;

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
    expect(matchSupportedLocale('ja-JP')).toBe('ja-JP');
    expect(matchSupportedLocale('ja')).toBe('ja-JP');
    expect(matchSupportedLocale('ko-KR')).toBe('ko-KR');
    expect(matchSupportedLocale('ko')).toBe('ko-KR');

    // 新增 7 个语种：精确匹配与同语言区域变体回退
    expect(matchSupportedLocale('de-DE')).toBe('de-DE');
    expect(matchSupportedLocale('de-AT')).toBe('de-DE');
    expect(matchSupportedLocale('es-ES')).toBe('es-ES');
    expect(matchSupportedLocale('es-419')).toBe('es-ES');
    expect(matchSupportedLocale('fr-FR')).toBe('fr-FR');
    expect(matchSupportedLocale('fr_CA')).toBe('fr-FR');
    expect(matchSupportedLocale('it-IT')).toBe('it-IT');
    expect(matchSupportedLocale('it-CH')).toBe('it-IT');
    expect(matchSupportedLocale('pl-PL')).toBe('pl-PL');
    expect(matchSupportedLocale('pt-BR')).toBe('pt-BR');
    expect(matchSupportedLocale('pt-PT')).toBe('pt-BR');
    expect(matchSupportedLocale('ru-RU')).toBe('ru-RU');
    expect(matchSupportedLocale('ru-BY')).toBe('ru-RU');
    expect(matchSupportedLocale('  de_DE ')).toBe('de-DE');
    expect(matchSupportedLocale('')).toBeNull();
    expect(matchSupportedLocale(null)).toBeNull();
  });

  it('registers all 11 supported locales with aligned game cultures and fallbacks', () => {
    expect(SUPPORTED_LOCALES.map((loc) => loc.code)).toEqual([
      'zh-CN',
      'en-US',
      ...NEW_LOCALES.map((loc) => loc.code),
    ]);

    for (const expected of NEW_LOCALES) {
      const def = getLocaleDefinition(expected.code);
      expect(def.code).toBe(expected.code);
      expect(def.nativeName).toBe(expected.nativeName);
      expect(def.shortLabel).toBe(expected.shortLabel);
      expect(def.gameCulture).toBe(expected.code);
      expect(def.fallback).toEqual(['en-US', 'zh-CN']);
      expect(getGameCultureForLocale(expected.code)).toBe(expected.code);
      const dataUrl = resolveGameLocaleDataUrl(def.gameCulture);
      expect(dataUrl).toMatch(/^(\.\/|\/)data\/locales\//);
      expect(dataUrl.endsWith(`data/locales/${expected.code}.min.json`)).toBe(true);
    }

    expect(getLocaleDefinition('zh-CN').gameCulture).toBe('zh-Hans');
    expect(getLocaleDefinition('zh-CN').fallback).toEqual([]);
    expect(getGameCultureForLocale('en-US')).toBe('en-US');
  });

  it('lazy-loads en-US messages and switches translations dynamically', async () => {
    expect(getActiveLocale()).toBe('zh-CN');
    expect(t('common.nav.player')).toBe('角色');
    expect(t('common.lookup.placeholder')).toContain('@');

    await setLocale('en-US', { persist: false });
    expect(getActiveLocale()).toBe('en-US');
    expect(t('common.nav.player')).toBe('Players');
    expect(t('common.lookup.placeholder')).toContain('@');
    expect(t('common.nav.newVersion', { version: '1.2.0' })).toBe('New version v1.2.0 available');
  });

  it('lazy-loads each newly added locale bundle and resolves its translations', async () => {
    for (const { code, navPlayer } of NEW_LOCALES) {
      await setLocale(code, { persist: false });
      expect(getActiveLocale()).toBe(code);
      expect(t('common.nav.player')).toBe(navPlayer);
      expect(t('common.language.label')).not.toBe('');
      expect(t('common.language.label')).not.toBe(t('common.nav.player'));
      // 占位符插值在各语言包中均生效
      expect(t('common.nav.newVersion', { version: '1.2.0' })).toContain('1.2.0');
      expect(t('common.nav.newVersion', { version: '9.9.9' })).toContain('9.9.9');
    }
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
