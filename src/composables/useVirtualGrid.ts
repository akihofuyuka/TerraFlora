import { computed, onMounted, onUnmounted, ref, type Ref } from 'vue';

export function useVirtualGrid<T>(
  items: Ref<T[]>,
  options: {
    rowHeight: number;
    containerHeight?: number;
    buffer?: number;
    twoColBreakpoint?: number;
  }
) {
  const containerHeight = options.containerHeight ?? 460;
  const buffer = options.buffer ?? 4;
  const breakpoint = options.twoColBreakpoint ?? 768;

  const scrollTop = ref(0);
  const cols = ref(typeof window !== 'undefined' && window.innerWidth >= breakpoint ? 2 : 1);

  function updateCols() {
    if (typeof window === 'undefined') return;
    cols.value = window.innerWidth >= breakpoint ? 2 : 1;
  }

  onMounted(() => {
    updateCols();
    window.addEventListener('resize', updateCols);
  });

  onUnmounted(() => {
    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', updateCols);
    }
  });

  const rowCount = computed(() => Math.ceil(items.value.length / cols.value));
  const totalHeight = computed(() => rowCount.value * options.rowHeight);

  const startRow = computed(() =>
    Math.max(0, Math.floor(scrollTop.value / options.rowHeight) - buffer)
  );

  const endRow = computed(() => {
    const visibleCount = Math.ceil(containerHeight / options.rowHeight);
    return Math.min(rowCount.value, startRow.value + visibleCount + buffer * 2);
  });

  const visibleRows = computed(() => {
    const list = items.value;
    const c = cols.value;
    const rows: Array<{ rowIndex: number; offsetY: number; items: T[] }> = [];
    for (let r = startRow.value; r < endRow.value; r++) {
      rows.push({
        rowIndex: r,
        offsetY: r * options.rowHeight,
        items: list.slice(r * c, (r + 1) * c),
      });
    }
    return rows;
  });

  function onScroll(e: Event) {
    scrollTop.value = (e.target as HTMLElement).scrollTop;
  }

  function resetScroll(el: HTMLElement | null) {
    scrollTop.value = 0;
    if (el) el.scrollTop = 0;
  }

  return {
    containerHeight,
    cols,
    totalHeight,
    visibleRows,
    onScroll,
    resetScroll,
  };
}
