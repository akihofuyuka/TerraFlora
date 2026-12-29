import {
  nextTick,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  watch,
  type CSSProperties,
  type Ref,
  type WatchSource,
} from 'vue';

export type TabSlideDirection = 'left' | 'right' | 'none';
export type TabTransitionClass = '' | 'tf-tab-slide-left' | 'tf-tab-slide-right';
export type SlidingIndicatorMode = 'pill' | 'underline';

const ACTIVE_TAB_SELECTOR = '[data-tab-active="true"]';
/** 须略大于 src/style.css 中 tf-tab-enter 的动画时长（140ms），确保动画结束后再清掉 class。 */
const TAB_TRANSITION_RESET_MS = 180;

const TAB_SLIDE_CLASSES: Record<TabSlideDirection, TabTransitionClass> = {
  right: 'tf-tab-slide-right',
  left: 'tf-tab-slide-left',
  none: '',
};

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/** 供 <transition :duration> 使用：开启系统减弱动态效果时直接归零，避免透明遮罩残留拦输入。 */
export function getTransitionDuration(enter: number, leave: number): { enter: number; leave: number } {
  return prefersReducedMotion() ? { enter: 0, leave: 0 } : { enter, leave };
}

export function resolveTabSlideDirection<T>(
  order: readonly T[],
  prev: T | null | undefined,
  next: T
): TabSlideDirection {
  if (prev == null || prev === next) return 'none';
  const prevIdx = order.indexOf(prev);
  const nextIdx = order.indexOf(next);
  if (prevIdx < 0 || nextIdx < 0) return 'none';
  return nextIdx > prevIdx ? 'right' : 'left';
}

/** 需在组件 setup() 内调用（内部注册 onBeforeUnmount 清理复位定时器）。 */
export function useTabTransitionClass<T>(
  order: readonly T[],
  current: () => T
): Ref<TabTransitionClass> {
  const animClass = ref<TabTransitionClass>('');
  let resetTimer: ReturnType<typeof setTimeout> | null = null;

  function clearResetTimer() {
    if (resetTimer !== null) {
      clearTimeout(resetTimer);
      resetTimer = null;
    }
  }

  watch(current, (next, prev) => {
    clearResetTimer();
    const nextCls = TAB_SLIDE_CLASSES[resolveTabSlideDirection(order, prev, next)];
    animClass.value = nextCls;
    if (nextCls !== '') {
      resetTimer = setTimeout(() => {
        resetTimer = null;
        animClass.value = '';
      }, TAB_TRANSITION_RESET_MS);
    }
  });

  onBeforeUnmount(clearResetTimer);

  return animClass;
}

export interface SlidingIndicatorState {
  readonly mode: SlidingIndicatorMode;
  readonly style: CSSProperties;
  readonly ready: boolean;
  readonly animated: boolean;
  fallback: (whenNotReady: string, whenReady?: string) => string;
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

/**
 * 基于 offsetLeft/offsetTop/offsetWidth/offsetHeight 追踪容器内当前激活项，
 * 避免 overflow-x-auto 滚动容器下 getBoundingClientRect 坐标偏移。
 * 需在组件 setup() 内调用（内部注册 onMounted / onBeforeUnmount）。
 */
export function useSlidingIndicator(
  containerRef: Ref<HTMLElement | null>,
  watchSource: WatchSource<unknown> | WatchSource<unknown>[],
  mode: SlidingIndicatorMode = 'pill'
): SlidingIndicatorState {
  const state: Mutable<SlidingIndicatorState> = reactive({
    mode,
    style: {},
    ready: false,
    animated: false,
    fallback(whenNotReady: string, whenReady = ''): string {
      return state.ready ? whenReady : whenNotReady;
    },
  });

  let ro: ResizeObserver | null = null;
  let observedContainer: HTMLElement | null = null;
  let observedActive: HTMLElement | null = null;
  let rafId1 = 0;
  let rafId2 = 0;
  let lastGeom: { x: number; y: number; w: number; h: number } | null = null;

  function cancelPendingRaf() {
    if (rafId1) {
      cancelAnimationFrame(rafId1);
      rafId1 = 0;
    }
    if (rafId2) {
      cancelAnimationFrame(rafId2);
      rafId2 = 0;
    }
  }

  function reset() {
    cancelPendingRaf();
    state.ready = false;
    state.animated = false;
    lastGeom = null;
  }

  function scrollActiveIntoView(container: HTMLElement, activeEl: HTMLElement, instant = false) {
    if (container.scrollWidth <= container.clientWidth + 1) return;
    const pad = 12;
    const itemLeft = activeEl.offsetLeft;
    const itemRight = itemLeft + activeEl.offsetWidth;
    const viewLeft = container.scrollLeft;
    const viewRight = viewLeft + container.clientWidth;
    let targetLeft: number | null = null;
    if (itemLeft - pad < viewLeft) {
      targetLeft = Math.max(0, itemLeft - pad);
    } else if (itemRight + pad > viewRight) {
      targetLeft = Math.min(container.scrollWidth - container.clientWidth, itemRight + pad - container.clientWidth);
    }
    if (targetLeft !== null) {
      container.scrollTo?.({
        left: targetLeft,
        behavior: instant || prefersReducedMotion() ? 'auto' : 'smooth',
      });
    }
  }

  function scheduleEnableAnimation() {
    if (state.animated) return;
    cancelPendingRaf();
    rafId1 = requestAnimationFrame(() => {
      rafId1 = 0;
      rafId2 = requestAnimationFrame(() => {
        rafId2 = 0;
        if (state.ready) state.animated = true;
      });
    });
  }

  function syncObserved(prev: HTMLElement | null, next: HTMLElement | null): HTMLElement | null {
    if (!ro || prev === next) return next;
    if (prev) ro.unobserve(prev);
    if (next) ro.observe(next);
    return next;
  }

  function measure(scrollMode: 'none' | 'instant' | 'smooth' = 'none') {
    const container = containerRef.value;
    if (!container) {
      reset();
      observedContainer = syncObserved(observedContainer, null);
      observedActive = syncObserved(observedActive, null);
      return;
    }
    const activeEl = container.querySelector<HTMLElement>(ACTIVE_TAB_SELECTOR);
    observedContainer = syncObserved(observedContainer, container);
    observedActive = syncObserved(observedActive, activeEl);
    if (!activeEl || activeEl.offsetWidth === 0) {
      reset();
      return;
    }
    const x = activeEl.offsetLeft;
    const w = activeEl.offsetWidth;
    const y = mode === 'underline' ? 0 : activeEl.offsetTop;
    const h = mode === 'underline' ? 0 : activeEl.offsetHeight;
    if (!lastGeom || lastGeom.x !== x || lastGeom.y !== y || lastGeom.w !== w || lastGeom.h !== h) {
      lastGeom = { x, y, w, h };
      state.style =
        mode === 'underline'
          ? { transform: `translate3d(${x}px, 0, 0) scaleX(${w})` }
          : { transform: `translate3d(${x}px, ${y}px, 0)`, width: `${w}px`, height: `${h}px` };
    }
    if (!state.ready) {
      state.ready = true;
      scheduleEnableAnimation();
    }
    if (scrollMode !== 'none') {
      scrollActiveIntoView(container, activeEl, scrollMode === 'instant');
    }
  }

  onMounted(() => {
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => measure('none'));
    }
    void nextTick(() => measure('instant'));
    document.fonts?.ready.then(() => measure('none')).catch(() => {});
  });

  onBeforeUnmount(() => {
    cancelPendingRaf();
    lastGeom = null;
    ro?.disconnect();
    ro = null;
    observedContainer = null;
    observedActive = null;
  });

  watch(watchSource, () => void nextTick(() => measure('smooth')), { deep: false });
  watch(containerRef, () => void nextTick(() => measure('instant')));

  return state;
}

export interface SlidingTabsOptions<T> {
  order?: readonly T[];
  current: () => T;
  deps?: WatchSource<unknown>[];
  mode?: SlidingIndicatorMode;
}

export interface SlidingTabsState<T> {
  barRef: Ref<HTMLElement | null>;
  indicator: SlidingIndicatorState;
  animClass: Ref<TabTransitionClass>;
  tabAttr: (id: T) => 'true' | undefined;
}

/** 统一封装指示条、方向切换动画与激活属性；需在组件 setup() 内调用。 */
export function useSlidingTabs<T>(options: SlidingTabsOptions<T>): SlidingTabsState<T> {
  const barRef = ref<HTMLElement | null>(null);
  const sources: WatchSource<unknown>[] = [options.current, ...(options.deps ?? [])];
  const indicator = useSlidingIndicator(barRef, sources, options.mode ?? 'pill');
  const animClass = options.order
    ? useTabTransitionClass(options.order, options.current)
    : ref<TabTransitionClass>('');
  const tabAttr = (id: T): 'true' | undefined => (options.current() === id ? 'true' : undefined);
  return { barRef, indicator, animClass, tabAttr };
}

interface ViewTransitionLike {
  ready: Promise<void>;
  finished: Promise<void>;
  skipTransition: () => void;
}

let activeViewTransition: ViewTransitionLike | null = null;

/**
 * 若环境支持 View Transitions API 且未开启减弱动态效果，则从触发点做圆形扩散过渡；
 * 否则直接执行 apply。
 */
export function runViewTransition(
  apply: () => void,
  origin?: MouseEvent | { x: number; y: number } | null
): void {
  const doc = document as Document & {
    startViewTransition?: (cb: () => void) => ViewTransitionLike;
  };
  if (typeof doc.startViewTransition !== 'function' || prefersReducedMotion()) {
    apply();
    return;
  }
  const vw = window.innerWidth || 1;
  const vh = window.innerHeight || 1;
  const x =
    origin && 'clientX' in origin
      ? origin.clientX
      : origin && 'x' in origin
        ? origin.x
        : vw / 2;
  const y =
    origin && 'clientY' in origin
      ? origin.clientY
      : origin && 'y' in origin
        ? origin.y
        : vh / 2;
  const maxR = Math.hypot(Math.max(x, vw - x), Math.max(y, vh - y));

  let applied = false;
  const runApply = () => {
    if (!applied) {
      applied = true;
      apply();
    }
  };

  try {
    activeViewTransition?.skipTransition();
    activeViewTransition = null;
    const vt = doc.startViewTransition(runApply);
    activeViewTransition = vt;
    const clear = () => {
      if (activeViewTransition === vt) activeViewTransition = null;
    };
    vt.finished.then(clear, clear);
    vt.ready
      .then(() => {
        document.documentElement.animate(
          {
            clipPath: [
              `circle(0px at ${x}px ${y}px)`,
              `circle(${maxR}px at ${x}px ${y}px)`,
            ],
          },
          {
            duration: 360,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            pseudoElement: '::view-transition-new(root)',
          }
        );
      })
      .catch(() => {});
  } catch {
    activeViewTransition = null;
    runApply();
  }
}
