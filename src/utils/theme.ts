import { reactive } from 'vue';
import { runViewTransition } from './motion';

export type ThemeMode = 'light' | 'dark' | 'system';
export type ThemePalette = 'default' | 'sakura' | 'ocean' | 'forest' | 'hallow';

export interface ThemePaletteMeta {
  id: ThemePalette;
  labelKey: string;
  /** [canvas, primary, accent] preview swatches for light mode */
  lightPreview: readonly [string, string, string];
  /** [canvas, primary, accent] preview swatches for dark mode */
  darkPreview: readonly [string, string, string];
  themeColorLight: string;
  themeColorDark: string;
}

export const THEME_MODE_STORAGE_KEY = 'terraflora_theme_mode';
export const THEME_PALETTE_STORAGE_KEY = 'terraflora_theme_palette';

export const THEME_MODES: readonly ThemeMode[] = ['light', 'dark', 'system'];

export const THEME_PALETTES: readonly ThemePaletteMeta[] = [
  {
    id: 'default',
    labelKey: 'common.settings.general.paletteDefault',
    lightPreview: ['#FFF7F2', '#739CBF', '#E598A3'],
    darkPreview: ['#191617', '#4476A2', '#E08E9C'],
    themeColorLight: '#739CBF',
    themeColorDark: '#191617',
  },
  {
    id: 'sakura',
    labelKey: 'common.settings.general.paletteSakura',
    lightPreview: ['#FFF5F8', '#D06C86', '#F8C7D6'],
    darkPreview: ['#1C1418', '#B24C68', '#F09EB6'],
    themeColorLight: '#D06C86',
    themeColorDark: '#1C1418',
  },
  {
    id: 'ocean',
    labelKey: 'common.settings.general.paletteOcean',
    lightPreview: ['#F3F8FC', '#4F86B8', '#70AED6'],
    darkPreview: ['#111923', '#2F70A8', '#74B8E8'],
    themeColorLight: '#4F86B8',
    themeColorDark: '#111923',
  },
  {
    id: 'forest',
    labelKey: 'common.settings.general.paletteForest',
    lightPreview: ['#F5F9F4', '#548C6A', '#7AB891'],
    darkPreview: ['#131B16', '#307A52', '#84C69E'],
    themeColorLight: '#548C6A',
    themeColorDark: '#131B16',
  },
  {
    id: 'hallow',
    labelKey: 'common.settings.general.paletteHallow',
    lightPreview: ['#FAF5FC', '#8572B8', '#CC90C6'],
    darkPreview: ['#181522', '#725AB2', '#DA9CD4'],
    themeColorLight: '#8572B8',
    themeColorDark: '#181522',
  },
];

export const themeState = reactive<{
  mode: ThemeMode;
  palette: ThemePalette;
  resolvedDark: boolean;
}>({
  mode: 'light',
  palette: 'default',
  resolvedDark: false,
});

export function isValidThemeMode(value: unknown): value is ThemeMode {
  return value === 'light' || value === 'dark' || value === 'system';
}

export function isValidThemePalette(value: unknown): value is ThemePalette {
  return (
    value === 'default' ||
    value === 'sakura' ||
    value === 'ocean' ||
    value === 'forest' ||
    value === 'hallow'
  );
}

export function resolveIsDark(mode: ThemeMode, systemPrefersDark: boolean): boolean {
  if (mode === 'dark') return true;
  if (mode === 'light') return false;
  return systemPrefersDark;
}

function getSystemPrefersDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  try {
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  } catch {
    return false;
  }
}

export function getPaletteMeta(palette: ThemePalette): ThemePaletteMeta {
  return THEME_PALETTES.find((p) => p.id === palette) ?? THEME_PALETTES[0];
}

export function applyThemeToDom(palette: ThemePalette, isDark: boolean): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.classList.toggle('dark', isDark);
  if (palette === 'default') {
    root.removeAttribute('data-theme');
  } else {
    root.setAttribute('data-theme', palette);
  }
  const meta = getPaletteMeta(palette);
  const themeColorMeta = document.querySelector('meta[name="theme-color"]');
  if (themeColorMeta) {
    themeColorMeta.setAttribute('content', isDark ? meta.themeColorDark : meta.themeColorLight);
  }
}

function syncTheme(): void {
  const isDark = resolveIsDark(themeState.mode, getSystemPrefersDark());
  themeState.resolvedDark = isDark;
  applyThemeToDom(themeState.palette, isDark);
}

export interface ThemeChangeOptions {
  persist?: boolean;
  event?: MouseEvent;
}

function commitThemeChange(
  storageKey: string,
  value: string,
  visuallyChanged: boolean,
  options?: ThemeChangeOptions
): void {
  if (options?.persist !== false) {
    try {
      localStorage.setItem(storageKey, value);
    } catch {
      // ignore storage errors in restricted contexts
    }
  }
  if (options?.event && visuallyChanged) {
    runViewTransition(syncTheme, options.event);
  } else {
    syncTheme();
  }
}

export function setThemeMode(mode: ThemeMode, options?: ThemeChangeOptions): void {
  const prevDark = themeState.resolvedDark;
  themeState.mode = mode;
  const nextDark = resolveIsDark(mode, getSystemPrefersDark());
  commitThemeChange(THEME_MODE_STORAGE_KEY, mode, nextDark !== prevDark, options);
}

export function setThemePalette(palette: ThemePalette, options?: ThemeChangeOptions): void {
  const prevPalette = themeState.palette;
  themeState.palette = palette;
  commitThemeChange(THEME_PALETTE_STORAGE_KEY, palette, palette !== prevPalette, options);
}

let mediaListenerBound = false;

export function initTheme(): void {
  try {
    const savedMode = localStorage.getItem(THEME_MODE_STORAGE_KEY);
    const savedPalette = localStorage.getItem(THEME_PALETTE_STORAGE_KEY);
    themeState.mode = isValidThemeMode(savedMode) ? savedMode : 'light';
    themeState.palette = isValidThemePalette(savedPalette) ? savedPalette : 'default';
  } catch {
    themeState.mode = 'light';
    themeState.palette = 'default';
  }

  syncTheme();

  if (!mediaListenerBound && typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    mediaListenerBound = true;
    try {
      const mql = window.matchMedia('(prefers-color-scheme: dark)');
      const onChange = () => {
        if (themeState.mode === 'system') {
          syncTheme();
        }
      };
      if (typeof mql.addEventListener === 'function') {
        mql.addEventListener('change', onChange);
      } else if (typeof mql.addListener === 'function') {
        mql.addListener(onChange);
      }
    } catch {
      // ignore matchMedia issues on older WebViews
    }
  }
}

/**
 * 读取当前激活主题的 RGB 通道变量（如 `--tf-canvas`），供 Canvas 2D 绘制适配当前主题。
 * 在非 DOM 环境或变量缺失时安全回退到 fallback。
 */
export function readThemeRgb(varName: string, fallback: string, alpha?: number): string {
  if (typeof window === 'undefined' || typeof document === 'undefined' || typeof getComputedStyle !== 'function') {
    return fallback;
  }
  try {
    const raw = getComputedStyle(document.documentElement).getPropertyValue(varName).trim();
    const parts = raw.split(/\s+/).map(Number);
    if (parts.length === 3 && parts.every((n) => Number.isFinite(n))) {
      return alpha !== undefined
        ? `rgba(${parts[0]}, ${parts[1]}, ${parts[2]}, ${alpha})`
        : `rgb(${parts[0]}, ${parts[1]}, ${parts[2]})`;
    }
  } catch {
    // ignore
  }
  return fallback;
}
