import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRenderer, defineComponent, nextTick, ref } from 'vue';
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
import {
  getTransitionDuration,
  resolveTabSlideDirection,
  runViewTransition,
  useSlidingIndicator,
  useSlidingTabs,
} from '../motion';

type GlobalOverrides = Partial<
  Record<
    'document' | 'window' | 'localStorage' | 'getComputedStyle' | 'ResizeObserver' | 'requestAnimationFrame' | 'cancelAnimationFrame',
    unknown
  >
>;

async function withGlobals<T>(overrides: GlobalOverrides, run: () => T | Promise<T>): Promise<T> {
  const prev = new Map<string, unknown>();
  for (const [key, val] of Object.entries(overrides)) {
    prev.set(key, (globalThis as Record<string, unknown>)[key]);
    (globalThis as Record<string, unknown>)[key] = val;
  }
  try {
    return await run();
  } finally {
    for (const [key, val] of prev.entries()) {
      (globalThis as Record<string, unknown>)[key] = val;
    }
  }
}

const noopNode = () => ({}) as Record<string, unknown>;
const testRenderer = createRenderer<Record<string, unknown>, Record<string, unknown>>({
  patchProp: () => {},
  insert: () => {},
  remove: () => {},
  createElement: noopNode,
  createText: noopNode,
  createComment: noopNode,
  setText: () => {},
  setElementText: () => {},
  parentNode: () => null,
  nextSibling: () => null,
});

function mountComposable<T>(setupFn: () => T): { result: T; unmount: () => void } {
  let result!: T;
  const app = testRenderer.createApp(
    defineComponent({
      setup() {
        result = setupFn();
        return () => null;
      },
    })
  );
  app.mount(noopNode());
  return { result, unmount: () => app.unmount() };
}

function makeVtMock(opts?: {
  ready?: Promise<void>;
  finished?: Promise<void>;
  onSkip?: () => void;
}) {
  return {
    ready: opts?.ready ?? Promise.resolve(),
    finished: opts?.finished ?? Promise.resolve(),
    skipTransition: opts?.onSkip ?? (() => {}),
  };
}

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

  it('syncs DOM classes, data-theme, meta theme-color, localStorage, and computed CSS RGB reading', async () => {
    const classes = new Set<string>();
    const attrs = new Map<string, string>();
    const metaAttrs = new Map<string, string>();
    const storage = new Map<string, string>();

    await withGlobals(
      {
        localStorage: {
          getItem: (k: string) => storage.get(k) ?? null,
          setItem: (k: string, v: string) => storage.set(k, v),
        },
        document: {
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
        },
        window: {},
        getComputedStyle: () => ({
          getPropertyValue: (name: string) => (name === '--tf-canvas' ? ' 28 20 24 ' : ''),
        }),
      },
      () => {
        storage.set(THEME_MODE_STORAGE_KEY, 'invalid');
        storage.set(THEME_PALETTE_STORAGE_KEY, 'bogus');
        initTheme();
        expect(themeState.mode).toBe('light');
        expect(themeState.palette).toBe('default');
        expect(classes.has('dark')).toBe(false);
        expect(attrs.has('data-theme')).toBe(false);
        expect(metaAttrs.get('content')).toBe('#739CBF');

        setThemeMode('dark');
        setThemePalette('sakura');
        expect(storage.get(THEME_MODE_STORAGE_KEY)).toBe('dark');
        expect(storage.get(THEME_PALETTE_STORAGE_KEY)).toBe('sakura');
        expect(classes.has('dark')).toBe(true);
        expect(attrs.get('data-theme')).toBe('sakura');
        expect(metaAttrs.get('content')).toBe('#1C1418');

        applyThemeToDom('default', false);
        expect(classes.has('dark')).toBe(false);
        expect(attrs.has('data-theme')).toBe(false);
        expect(metaAttrs.get('content')).toBe('#739CBF');

        expect(readThemeRgb('--tf-canvas', '#FFF7F2')).toBe('rgb(28, 20, 24)');
        expect(readThemeRgb('--tf-canvas', '#FFF7F2', 0.94)).toBe('rgba(28, 20, 24, 0.94)');
        expect(readThemeRgb('--tf-missing', '#FFF7F2')).toBe('#FFF7F2');
      }
    );
  });

  it('computes tab slide direction and triggers View Transitions only when theme visually changes', async () => {
    const order = ['base', 'appearance', 'permanent', 'archive'] as const;
    expect(resolveTabSlideDirection(order, 'base', 'permanent')).toBe('right');
    expect(resolveTabSlideDirection(order, 'archive', 'appearance')).toBe('left');
    expect(resolveTabSlideDirection(order, 'base', 'base')).toBe('none');
    expect(resolveTabSlideDirection(order, null, 'base')).toBe('none');

    let vtCalls = 0;
    let animateCalls = 0;

    await withGlobals(
      {
        window: { innerWidth: 1200, innerHeight: 800 },
        document: {
          documentElement: {
            classList: { toggle: () => {} },
            setAttribute: () => {},
            removeAttribute: () => {},
            animate: () => {
              animateCalls++;
            },
          },
          querySelector: () => null,
          startViewTransition: (cb: () => void) => {
            vtCalls++;
            cb();
            return makeVtMock();
          },
        },
      },
      async () => {
        const fakeEvent = { clientX: 100, clientY: 50 } as MouseEvent;
        setThemeMode('light', { persist: false, event: fakeEvent });
        setThemePalette('default', { persist: false, event: fakeEvent });
        expect(vtCalls).toBe(0);

        setThemeMode('dark', { persist: false, event: fakeEvent });
        setThemePalette('sakura', { persist: false, event: fakeEvent });
        expect(vtCalls).toBe(2);
        await Promise.resolve();
        expect(animateCalls).toBe(2);
      }
    );
  });

  it('skips overlapping View Transitions and avoids invoking apply twice on post-callback errors', async () => {
    let calls = 0;
    let skipped = 0;
    let resolveFirst!: () => void;

    await withGlobals(
      {
        window: { innerWidth: 800, innerHeight: 600 },
        document: {
          documentElement: { animate: () => {} },
          startViewTransition: (cb: () => void) => {
            calls++;
            cb();
            if (calls === 1) {
              return makeVtMock({
                ready: new Promise<void>((res) => {
                  resolveFirst = res;
                }),
                finished: new Promise<void>(() => {}),
                onSkip: () => {
                  skipped++;
                },
              });
            }
            if (calls === 3) {
              throw new Error('post-apply failure');
            }
            return makeVtMock();
          },
        },
      },
      async () => {
        runViewTransition(() => {});
        expect(skipped).toBe(0);
        runViewTransition(() => {});
        expect(skipped).toBe(1);
        resolveFirst?.();
        await Promise.resolve();

        let applyCount = 0;
        runViewTransition(() => {
          applyCount++;
        });
        expect(applyCount).toBe(1);
      }
    );
  });

  it('respects reduced motion for transition durations', async () => {
    await withGlobals(
      {
        window: {
          matchMedia: (q: string) => ({ matches: q === '(prefers-reduced-motion: reduce)' }),
        },
      },
      () => {
        expect(getTransitionDuration(210, 140)).toEqual({ enter: 0, leave: 0 });
      }
    );
    await withGlobals(
      {
        window: {
          matchMedia: () => ({ matches: false }),
        },
      },
      () => {
        expect(getTransitionDuration(210, 140)).toEqual({ enter: 210, leave: 140 });
      }
    );
  });

  it('handles useSlidingTabs direction reset, fallback classes, and horizontal overflow scrolling', async () => {
    vi.useFakeTimers();
    const scrollTo = vi.fn();
    const geomByTab = {
      a: { offsetLeft: 40, offsetTop: 4, offsetWidth: 90, offsetHeight: 32 },
      b: { offsetLeft: 130, offsetTop: 4, offsetWidth: 80, offsetHeight: 32 },
      c: { offsetLeft: 180, offsetTop: 4, offsetWidth: 90, offsetHeight: 32 },
    };
    const tab = ref<'a' | 'b' | 'c'>('c');
    const container = {
      scrollWidth: 300,
      clientWidth: 120,
      scrollLeft: 0,
      scrollTo,
      querySelector: (sel: string) => (sel === '[data-tab-active="true"]' ? geomByTab[tab.value] : null),
    } as unknown as HTMLElement;

    await withGlobals(
      {
        document: {},
        requestAnimationFrame: (cb: () => void) => setTimeout(cb, 0),
        cancelAnimationFrame: (id: ReturnType<typeof setTimeout>) => clearTimeout(id),
      },
      async () => {
      const mounted = mountComposable(() =>
        useSlidingTabs({
          order: ['a', 'b', 'c'] as const,
          current: () => tab.value,
          mode: 'underline',
        })
      );

      try {
        expect(mounted.result.indicator.fallback('border-primary', 'border-transparent')).toBe('border-primary');
        expect(mounted.result.tabAttr('c')).toBe('true');
        expect(mounted.result.tabAttr('a')).toBeUndefined();

        // Initial container bind with offscreen tab 'c' scrolls instantly ('auto')
        mounted.result.barRef.value = container;
        await nextTick();
        await nextTick();
        expect(mounted.result.indicator.ready).toBe(true);
        expect(mounted.result.indicator.fallback('border-primary', 'border-transparent')).toBe('border-transparent');
        expect(mounted.result.indicator.style).toEqual({ transform: 'translate3d(180px, 0, 0) scaleX(90)' });
        expect(scrollTo).toHaveBeenCalledWith({ left: 162, behavior: 'auto' });

        // Subsequent tab change to 'a' scrolls smoothly ('smooth') and slides left
        scrollTo.mockClear();
        container.scrollLeft = 162;
        tab.value = 'a';
        await nextTick();
        await nextTick();
        expect(mounted.result.animClass.value).toBe('tf-tab-slide-left');
        expect(mounted.result.indicator.style).toEqual({ transform: 'translate3d(40px, 0, 0) scaleX(90)' });
        expect(scrollTo).toHaveBeenCalledWith({ left: 28, behavior: 'smooth' });

        vi.advanceTimersByTime(200);
        expect(mounted.result.animClass.value).toBe('');

        tab.value = 'b';
        await nextTick();
        expect(mounted.result.animClass.value).toBe('tf-tab-slide-right');
        vi.advanceTimersByTime(200);
        expect(mounted.result.animClass.value).toBe('');
      } finally {
        mounted.unmount();
        vi.useRealTimers();
      }
    });
  });

  it('wires pill geometry, ResizeObserver, document.fonts.ready, reset on hide, and disconnect on unmount', async () => {
    const roRef: { cb: (() => void) | null } = { cb: null };
    const observe = vi.fn();
    const unobserve = vi.fn();
    const disconnect = vi.fn();
    let resolveFonts!: () => void;
    let activeGeom = { offsetLeft: 10, offsetTop: 4, offsetWidth: 80, offsetHeight: 32 };

    class StubResizeObserver {
      constructor(cb: () => void) {
        roRef.cb = cb;
      }
      observe = observe;
      unobserve = unobserve;
      disconnect = disconnect;
    }

    const container = {
      scrollWidth: 200,
      clientWidth: 200,
      scrollLeft: 0,
      scrollTo: vi.fn(),
      querySelector: (sel: string) => (sel === '[data-tab-active="true"]' ? activeGeom : null),
    } as unknown as HTMLElement;

    await withGlobals(
      {
        ResizeObserver: StubResizeObserver,
        requestAnimationFrame: (cb: () => void) => setTimeout(cb, 0),
        cancelAnimationFrame: (id: ReturnType<typeof setTimeout>) => clearTimeout(id),
        document: {
          fonts: {
            ready: new Promise<void>((res) => {
              resolveFonts = res;
            }),
          },
        },
      },
      async () => {
        const tab = ref<'a' | 'b'>('a');
        const containerRef = ref<HTMLElement | null>(container);
        const mounted = mountComposable(() =>
          useSlidingIndicator(containerRef, () => tab.value, 'pill')
        );

        try {
          await nextTick();
          await nextTick();
          expect(mounted.result.style).toEqual({
            transform: 'translate3d(10px, 4px, 0)',
            width: '80px',
            height: '32px',
          });
          expect(observe).toHaveBeenCalledWith(container);
          expect(observe).toHaveBeenCalledWith(activeGeom);

          activeGeom = { offsetLeft: 100, offsetTop: 4, offsetWidth: 75, offsetHeight: 32 };
          roRef.cb?.();
          expect(mounted.result.style).toEqual({
            transform: 'translate3d(100px, 4px, 0)',
            width: '75px',
            height: '32px',
          });

          activeGeom = { offsetLeft: 112, offsetTop: 4, offsetWidth: 80, offsetHeight: 32 };
          resolveFonts();
          await Promise.resolve();
          await Promise.resolve();
          expect(mounted.result.style).toEqual({
            transform: 'translate3d(112px, 4px, 0)',
            width: '80px',
            height: '32px',
          });

          activeGeom = { offsetLeft: 0, offsetTop: 0, offsetWidth: 0, offsetHeight: 0 };
          roRef.cb?.();
          expect(mounted.result.ready).toBe(false);
          expect(mounted.result.animated).toBe(false);
        } finally {
          mounted.unmount();
        }
        expect(disconnect).toHaveBeenCalledTimes(1);
      }
    );
  });
});
