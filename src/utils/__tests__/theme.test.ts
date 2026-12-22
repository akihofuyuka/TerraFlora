import { afterEach, describe, expect, it } from 'vitest';
import {
  THEME_MODE_STORAGE_KEY,
  THEME_PALETTES,
  THEME_PALETTE_STORAGE_KEY,
  applyThemeToDom,
  getPaletteMeta,
  initTheme,
  isValidThemeMode,
  isValidThemePalette,
  readThemeRgb,
  resolveIsDark,
  setThemeMode,
  setThemePalette,
  themeState,
} from '../theme';
import { formatByteSize, formatDateTime } from '../format';

describe('theme runtime & format helpers', () => {
  afterEach(() => {
    setThemeMode('light', { persist: false });
    setThemePalette('default', { persist: false });
  });

  it('validates modes and palettes strictly', () => {
    expect(isValidThemeMode('light')).toBe(true);
    expect(isValidThemeMode('dark')).toBe(true);
    expect(isValidThemeMode('system')).toBe(true);
    expect(isValidThemeMode('auto')).toBe(false);

    expect(isValidThemePalette('default')).toBe(true);
    expect(isValidThemePalette('sakura')).toBe(true);
    expect(isValidThemePalette('ocean')).toBe(true);
    expect(isValidThemePalette('forest')).toBe(true);
    expect(isValidThemePalette('hallow')).toBe(true);
    expect(isValidThemePalette('neon')).toBe(false);
  });

  it('resolves dark mode cleanly across light, dark, and system preferences', () => {
    expect(resolveIsDark('light', true)).toBe(false);
    expect(resolveIsDark('light', false)).toBe(false);
    expect(resolveIsDark('dark', false)).toBe(true);
    expect(resolveIsDark('dark', true)).toBe(true);
    expect(resolveIsDark('system', true)).toBe(true);
    expect(resolveIsDark('system', false)).toBe(false);
  });

  it('updates reactive themeState and resolves palette metadata', () => {
    setThemeMode('dark', { persist: false });
    setThemePalette('ocean', { persist: false });
    expect(themeState.mode).toBe('dark');
    expect(themeState.palette).toBe('ocean');
    expect(themeState.resolvedDark).toBe(true);

    expect(THEME_PALETTES.length).toBe(5);
    expect(getPaletteMeta('sakura').id).toBe('sakura');
    expect(getPaletteMeta('forest').id).toBe('forest');
    expect(readThemeRgb('--tf-canvas', '#FFF7F2')).toBe('#FFF7F2');
  });

  it('formats byte sizes and optional-second timestamps consistently', () => {
    expect(formatByteSize(0)).toBe('0 B');
    expect(formatByteSize(-10)).toBe('0 B');
    expect(formatByteSize(512)).toBe('512 B');
    expect(formatByteSize(2048)).toBe('2.0 KB');
    expect(formatByteSize(2 * 1024 * 1024)).toBe('2.00 MB');

    const ts = new Date(2026, 4, 5, 8, 9, 10).getTime();
    expect(formatDateTime(ts)).toBe('2026-05-05 08:09');
    expect(formatDateTime(ts, { seconds: true })).toBe('2026-05-05 08:09:10');
    expect(formatDateTime(0)).toBe('');
  });

  it('syncs DOM classes, data-theme, meta theme-color, localStorage, and computed CSS RGB reading', () => {
    const classes = new Set<string>();
    const attrs = new Map<string, string>();
    const metaAttrs = new Map<string, string>();
    const storage = new Map<string, string>();

    const prevDocument = globalThis.document;
    const prevWindow = globalThis.window;
    const prevStorage = globalThis.localStorage;
    const prevGetComputedStyle = globalThis.getComputedStyle;

    try {
      (globalThis as any).localStorage = {
        getItem: (k: string) => storage.get(k) ?? null,
        setItem: (k: string, v: string) => storage.set(k, v),
      };
      (globalThis as any).document = {
        documentElement: {
          classList: {
            toggle: (name: string, force?: boolean) => {
              if (force) classes.add(name);
              else classes.delete(name);
            },
          },
          setAttribute: (k: string, v: string) => attrs.set(k, v),
          removeAttribute: (k: string) => attrs.delete(k),
        },
        querySelector: (sel: string) =>
          sel === 'meta[name="theme-color"]'
            ? { setAttribute: (k: string, v: string) => metaAttrs.set(k, v) }
            : null,
      };
      (globalThis as any).window = {};
      (globalThis as any).getComputedStyle = () => ({
        getPropertyValue: (name: string) => (name === '--tf-canvas' ? ' 28 20 24 ' : ''),
      });

      // Invalid stored values fall back cleanly to light + default
      storage.set(THEME_MODE_STORAGE_KEY, 'invalid');
      storage.set(THEME_PALETTE_STORAGE_KEY, 'bogus');
      initTheme();
      expect(themeState.mode).toBe('light');
      expect(themeState.palette).toBe('default');
      expect(classes.has('dark')).toBe(false);
      expect(attrs.has('data-theme')).toBe(false);
      expect(metaAttrs.get('content')).toBe('#739CBF');

      // Apply sakura dark and verify DOM + meta + storage persistence
      setThemeMode('dark');
      setThemePalette('sakura');
      expect(storage.get(THEME_MODE_STORAGE_KEY)).toBe('dark');
      expect(storage.get(THEME_PALETTE_STORAGE_KEY)).toBe('sakura');
      expect(classes.has('dark')).toBe(true);
      expect(attrs.get('data-theme')).toBe('sakura');
      expect(metaAttrs.get('content')).toBe('#1C1418');

      // Direct applyThemeToDom resets data-theme when returning to default
      applyThemeToDom('default', false);
      expect(classes.has('dark')).toBe(false);
      expect(attrs.has('data-theme')).toBe(false);
      expect(metaAttrs.get('content')).toBe('#739CBF');

      // readThemeRgb parses computed RGB channels with and without alpha
      expect(readThemeRgb('--tf-canvas', '#FFF7F2')).toBe('rgb(28, 20, 24)');
      expect(readThemeRgb('--tf-canvas', '#FFF7F2', 0.94)).toBe('rgba(28, 20, 24, 0.94)');
      expect(readThemeRgb('--tf-missing', '#FFF7F2')).toBe('#FFF7F2');
    } finally {
      (globalThis as any).document = prevDocument;
      (globalThis as any).window = prevWindow;
      (globalThis as any).localStorage = prevStorage;
      (globalThis as any).getComputedStyle = prevGetComputedStyle;
    }
  });
});
