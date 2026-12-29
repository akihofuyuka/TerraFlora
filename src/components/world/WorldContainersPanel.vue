<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { FileText, Loader2, MapPin, Package, Search, Trash2 } from 'lucide-vue-next';
import { openInteractiveWorldMap } from './worldMapModal';
import { markWorldModified, resolveSmartGodPrefix, showToast, store } from '@/store';
import type { WldChest } from '@/core/wld';
import {
  classifyWorldSigns,
  type ClassifiedSignMeta,
  type SignFilterGroup,
} from '@/core/wldTileTools';
import { GOD_PREFIX_SHORTCUTS, formatGodPrefixShortcut } from '@/data/prefixes';
import { useVirtualGrid } from '@/composables/useVirtualGrid';
import { getItemCategoryLabel, getItemRarityColor } from '@/utils/itemUi';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import AppModal from '@/components/ui/AppModal.vue';
import GuideIcon from '@/components/guide/GuideIcon.vue';
import ItemSearchList from '@/components/ItemSearchList.vue';
import PrefixPickerModal from '@/components/PrefixPickerModal.vue';
import SlidingIndicator from '@/components/ui/SlidingIndicator.vue';
import { useSlidingTabs } from '@/utils/motion';

const { t } = useI18n();

const worldData = computed(() => store.worldData);
const chests = computed(() => store.worldData?.chests?.chests ?? []);
const signs = computed(() => store.worldData?.signs ?? []);

const activeSubTab = ref<'chests' | 'signs'>('chests');

const subTabs = computed(() => {
  const tabs: Array<{ id: 'chests' | 'signs'; label: string; itemId: number }> = [];
  if (worldData.value?.canEditChests) {
    tabs.push({ id: 'chests', label: t('world.containers.subTabs.chests', { count: chests.value.length }), itemId: 48 });
  }
  if (worldData.value?.canEditSigns) {
    tabs.push({ id: 'signs', label: t('world.containers.subTabs.signs', { count: signs.value.length }), itemId: 171 });
  }
  return tabs;
});

const {
  barRef: subTabBarRef,
  indicator: subTabIndicator,
  animClass: subTabAnimClass,
  tabAttr: subTabAttr,
} = useSlidingTabs({
  order: ['chests', 'signs'] as const,
  current: () => activeSubTab.value,
  deps: [() => subTabs.value],
  mode: 'underline',
});

// 箱子列表检索与虚拟滚动
const chestQuery = ref('');
const chestFilter = ref<'all' | 'nonEmpty' | 'named'>('nonEmpty');
const chestScrollEl = ref<HTMLElement | null>(null);

const chestFilterTabs = computed(() => [
  { id: 'nonEmpty' as const, label: t('world.containers.chests.filters.nonEmpty') },
  { id: 'all' as const, label: t('world.containers.chests.filters.all') },
  { id: 'named' as const, label: t('world.containers.chests.filters.named') },
]);

function getItemName(id: number): string {
  if (id <= 0) return t('world.containers.chests.emptySlotShort');
  return store.itemsMap.get(id)?.name ?? t('world.containers.chests.unknownItem', { id });
}

function getPrefixName(prefix: number): string {
  if (prefix <= 0) return '';
  return store.prefixesMap.get(prefix)?.name ?? t('world.containers.chests.unknownPrefix', { id: prefix });
}

const filteredChests = computed(() => {
  const q = chestQuery.value.trim().toLowerCase();
  const list: Array<{ idx: number; chest: WldChest; nonEmpty: number }> = [];

  chests.value.forEach((chest, idx) => {
    const nonEmptyItems = [
      ...chest.items.filter((it) => it.stack > 0 && it.id > 0),
      ...(chest.overflowItems?.filter((it) => it.stack > 0 && it.id > 0) ?? []),
    ];
    if (chestFilter.value === 'nonEmpty' && nonEmptyItems.length === 0) return;
    if (chestFilter.value === 'named' && !chest.name.trim()) return;

    if (q) {
      const nameMatch = chest.name.toLowerCase().includes(q);
      const coordMatch = `${chest.x},${chest.y}`.includes(q) || String(idx + 1) === q;
      const itemMatch = nonEmptyItems.some((it) => {
        if (String(it.id) === q) return true;
        const meta = store.itemsMap.get(it.id);
        if (!meta) return false;
        return (
          meta.name.toLowerCase().includes(q) ||
          Boolean(meta.zh && meta.zh.toLowerCase().includes(q)) ||
          meta.en.toLowerCase().includes(q) ||
          meta.py.toLowerCase().includes(q) ||
          meta.pys.toLowerCase().includes(q)
        );
      });
      if (!nameMatch && !coordMatch && !itemMatch) return;
    }

    list.push({ idx, chest, nonEmpty: nonEmptyItems.length });
  });
  return list;
});

const {
  containerHeight: chestBoxHeight,
  totalHeight: chestTotalHeight,
  visibleRows: visibleChestRows,
  onScroll: onChestScroll,
  resetScroll: resetChestScroll,
} = useVirtualGrid(filteredChests, { rowHeight: 96, containerHeight: 460 });

watch([chestQuery, chestFilter], () => {
  resetChestScroll(chestScrollEl.value);
});

// 箱子弹窗编辑状态
const activeChestIdx = ref<number | null>(null);
const activeSlotIdx = ref(0);
const prefixModalOpen = ref(false);
const itemSearchRef = ref<InstanceType<typeof ItemSearchList> | null>(null);

const activeChest = computed(() =>
  activeChestIdx.value !== null ? chests.value[activeChestIdx.value] ?? null : null
);

const activeSlot = computed(() =>
  activeChest.value ? activeChest.value.items[activeSlotIdx.value] ?? null : null
);

const activeSlotMeta = computed(() => {
  if (!activeSlot.value || activeSlot.value.id <= 0 || activeSlot.value.stack <= 0) return null;
  return store.itemsMap.get(activeSlot.value.id) ?? null;
});

const activeSlotPrefix = computed(() => {
  if (!activeSlot.value || activeSlot.value.prefix <= 0) return null;
  return store.prefixesMap.get(activeSlot.value.prefix) ?? null;
});

watch(activeChestIdx, (idx) => {
  if (idx !== null) {
    nextTick(() => itemSearchRef.value?.syncHeight());
  }
});

function openChestModal(idx: number) {
  activeChestIdx.value = idx;
  activeSlotIdx.value = 0;
}

function clearChestSlot(slotIdx: number) {
  if (!activeChest.value) return;
  activeChest.value.items[slotIdx] = { id: 0, stack: 0, prefix: 0 };
  markWorldModified();
}

function clearWholeChest() {
  if (!activeChest.value) return;
  activeChest.value.items = activeChest.value.items.map(() => ({ id: 0, stack: 0, prefix: 0 }));
  delete activeChest.value.overflowItems;
  markWorldModified();
  showToast(t('world.containers.chests.toast.cleared'));
}

function changeChestStack(delta: number) {
  if (!activeSlot.value || activeSlot.value.id <= 0) return;
  activeSlot.value.stack = Math.max(1, Math.min(32767, (activeSlot.value.stack || 1) + delta));
  markWorldModified();
}

function maxChestSlotStack() {
  if (!activeSlot.value || activeSlot.value.id <= 0) return;
  const maxStack = activeSlotMeta.value ? Math.min(32767, activeSlotMeta.value.stack) : 9999;
  activeSlot.value.stack = maxStack;
  markWorldModified();
  showToast(t('world.containers.chests.toast.stackMaxed', { max: maxStack }));
}

function applyChestSmartGodPrefix() {
  if (!activeSlot.value || activeSlot.value.id <= 0) return;
  const { prefixId, prefixName } = resolveSmartGodPrefix(activeSlot.value.id);
  activeSlot.value.prefix = prefixId;
  markWorldModified();
  showToast(t('world.containers.chests.toast.smartPrefixApplied', { name: prefixName }));
}

function applyChestPrefix(prefixId: number) {
  if (!activeSlot.value || activeSlot.value.id <= 0) return;
  activeSlot.value.prefix = prefixId;
  markWorldModified();
  const pfx = store.prefixesMap.get(prefixId);
  showToast(
    prefixId > 0
      ? t('world.containers.chests.toast.prefixApplied', { name: pfx ? pfx.name : String(prefixId) })
      : t('world.containers.chests.toast.prefixCleared')
  );
}

function pickDbItem(itemId: number) {
  if (!activeChest.value) return;
  const it = store.itemsMap.get(itemId);
  const defaultStack = it ? (it.cat === 'armor' || it.cat === 'accessory' ? 1 : Math.min(it.stack, 9999)) : 1;
  activeChest.value.items[activeSlotIdx.value] = {
    id: itemId,
    stack: defaultStack,
    prefix: 0,
  };
  markWorldModified();
  showToast(
    t('world.containers.chests.toast.slotFilled', {
      index: activeSlotIdx.value + 1,
      name: it ? it.name : String(itemId),
    })
  );
}

// 标牌类类型识别与虚拟滚动检索
const signQuery = ref('');
const signFilter = ref<'all' | SignFilterGroup>('all');
const signScrollEl = ref<HTMLElement | null>(null);
const signClassifying = ref(false);
const signMetaList = ref<ClassifiedSignMeta[] | null>(null);

let signClassifyToken = 0;
let cachedSignClassify: {
  file: File | null;
  revision: number;
  count: number;
  result: ClassifiedSignMeta[];
} | null = null;

function getLocalizedSignLabel(meta: ClassifiedSignMeta | null): string {
  if (!meta) return t('world.containers.signs.defaultLabel');
  if (meta.kind === 'tombstone' && typeof meta.style === 'number') {
    if (meta.style >= 0 && meta.style <= 10) {
      return t(`world.tombstoneStyles.${meta.style}`);
    }
    return t('world.tombstoneStyles.fallback', { style: meta.style });
  }
  return t(`world.containers.signs.kinds.${meta.kind}`);
}

async function ensureSignClassification() {
  const w = worldData.value;
  const file = store.worldFile;
  const count = signs.value.length;
  if (!w || !w.canEditSigns || count === 0 || !w.canEditProperties || w.sectionPointers.length < 3) {
    ++signClassifyToken;
    signMetaList.value = null;
    signClassifying.value = false;
    return;
  }

  const rev = store.worldTilesRevision;
  if (
    cachedSignClassify &&
    cachedSignClassify.file === file &&
    cachedSignClassify.revision === rev &&
    cachedSignClassify.count === count
  ) {
    ++signClassifyToken;
    signMetaList.value = cachedSignClassify.result;
    signClassifying.value = false;
    return;
  }

  const maxY = w.maxTilesY ?? w.props?.maxTilesY ?? 0;
  if (maxY <= 0) {
    ++signClassifyToken;
    signMetaList.value = null;
    signClassifying.value = false;
    return;
  }

  const token = ++signClassifyToken;
  signClassifying.value = true;
  try {
    const sec1 =
      store.worldModifiedTiles ??
      (file ? new Uint8Array(await file.slice(w.sectionPointers[1], w.sectionPointers[2]).arrayBuffer()) : null);
    if (
      token !== signClassifyToken ||
      !sec1 ||
      store.worldFile !== file ||
      store.worldData !== w
    ) {
      return;
    }

    const result = classifyWorldSigns(sec1, w.rawTileFrameImportant, maxY, signs.value);
    cachedSignClassify = { file, revision: rev, count, result };
    signMetaList.value = result;
  } catch {
    if (token === signClassifyToken) {
      signMetaList.value = null;
    }
  } finally {
    if (token === signClassifyToken) {
      signClassifying.value = false;
    }
  }
}

const signsVisible = computed(() =>
  Boolean(worldData.value?.canEditSigns && (activeSubTab.value === 'signs' || !worldData.value?.canEditChests))
);

watch(
  [signsVisible, () => store.worldFile, () => store.worldTilesRevision, () => signs.value.length],
  ([visible]) => {
    if (visible) {
      ensureSignClassification();
    }
  },
  { immediate: true }
);

watch(
  () => store.worldFile,
  () => {
    signFilter.value = 'all';
    signQuery.value = '';
    signMetaList.value = null;
  }
);

const signCounts = computed(() => {
  const counts = { sign: 0, announcementBox: 0, tombstone: 0, unknown: 0 };
  const metas = signMetaList.value;
  if (!metas) return counts;
  for (const m of metas) {
    counts[m.filterGroup]++;
  }
  return counts;
});

const signFilterTabs = computed(() => {
  if (!signMetaList.value) return [];
  const tabs: Array<{ id: 'all' | SignFilterGroup; label: string }> = [
    { id: 'all', label: t('world.containers.signs.filters.all', { count: signs.value.length }) },
    { id: 'sign', label: t('world.containers.signs.filters.sign', { count: signCounts.value.sign }) },
    { id: 'announcementBox', label: t('world.containers.signs.filters.announcementBox', { count: signCounts.value.announcementBox }) },
    { id: 'tombstone', label: t('world.containers.signs.filters.tombstone', { count: signCounts.value.tombstone }) },
  ];
  if (signCounts.value.unknown > 0) {
    tabs.push({ id: 'unknown', label: t('world.containers.signs.filters.unknown', { count: signCounts.value.unknown }) });
  }
  return tabs;
});

const filteredSigns = computed(() => {
  const q = signQuery.value.trim().toLowerCase();
  const metas = signMetaList.value;
  const activeFilter = metas ? signFilter.value : 'all';
  const list: Array<{ idx: number; sign: (typeof signs.value)[number]; meta: ClassifiedSignMeta | null }> = [];

  for (let idx = 0; idx < signs.value.length; idx++) {
    const sign = signs.value[idx];
    const meta = metas ? metas[idx] ?? null : null;
    if (activeFilter !== 'all' && meta && meta.filterGroup !== activeFilter) continue;

    if (q) {
      const textMatch = sign.text.toLowerCase().includes(q);
      const coordMatch = `${sign.x},${sign.y}`.includes(q) || String(idx + 1) === q;
      const typeMatch = meta ? getLocalizedSignLabel(meta).toLowerCase().includes(q) : false;
      if (!textMatch && !coordMatch && !typeMatch) continue;
    }

    list.push({ idx, sign, meta });
  }
  return list;
});

const {
  containerHeight: signBoxHeight,
  totalHeight: signTotalHeight,
  visibleRows: visibleSignRows,
  onScroll: onSignScroll,
  resetScroll: resetSignScroll,
} = useVirtualGrid(filteredSigns, { rowHeight: 128, containerHeight: 480 });

const signViewportHeight = computed(() =>
  Math.min(signBoxHeight, Math.max(146, signTotalHeight.value + 18))
);

watch([signQuery, signFilter], () => {
  resetSignScroll(signScrollEl.value);
});

function signTypeBadgeClass(meta: ClassifiedSignMeta | null): string {
  if (!meta) return 'bg-background text-muted-foreground border-border';
  switch (meta.filterGroup) {
    case 'sign':
      return 'bg-info-soft text-info-foreground border-info-border';
    case 'announcementBox':
      return 'bg-secondary/50 text-danger-foreground border-highlight/70';
    case 'tombstone':
      return 'bg-muted text-foreground-soft border-border';
    default:
      return 'bg-background text-muted-foreground border-border';
  }
}
</script>

<template>
  <div v-if="worldData" class="flex flex-col gap-3">
    <div
      v-if="subTabs.length > 1"
      ref="subTabBarRef"
      class="relative flex items-center gap-1 shadow-[inset_0_-1px_0_0_rgb(var(--tf-border))] overflow-x-auto overflow-y-hidden no-scrollbar"
    >
      <SlidingIndicator :state="subTabIndicator" class="bg-primary" />
      <button
        v-for="tab in subTabs"
        :key="tab.id"
        type="button"
        :data-tab-active="subTabAttr(tab.id)"
        :class="[
          'relative flex items-center gap-1.5 px-3 py-2 text-xs whitespace-nowrap transition-colors duration-150 cursor-pointer border-b-2 rounded-t-lg',
          activeSubTab === tab.id
            ? ['text-info-foreground bg-card/80 font-semibold', subTabIndicator.fallback('border-primary', 'border-transparent')]
            : 'border-transparent text-muted-foreground font-semibold hover:text-foreground hover:bg-muted/40',
        ]"
        @click="activeSubTab = tab.id"
      >
        <GuideIcon :item-id="tab.itemId" :size="15">
          <Package v-if="tab.id === 'chests'" class="w-3.5 h-3.5 text-primary" />
          <FileText v-else class="w-3.5 h-3.5 text-primary" />
        </GuideIcon>
        <span>{{ tab.label }}</span>
      </button>
    </div>

    <div :key="activeSubTab" :class="subTabAnimClass">
    <Card v-if="activeSubTab === 'chests' && worldData.canEditChests" class="bg-card border-border shadow-sm">
      <CardHeader class="p-3 pb-2">
        <CardTitle class="text-xs font-bold text-foreground flex items-center justify-between gap-2">
          <span class="flex items-center gap-1.5">
            <GuideIcon :item-id="48" :size="14">
              <Package class="w-3.5 h-3.5 text-primary" />
            </GuideIcon>
            <span>{{ t('world.containers.chests.title') }}</span>
          </span>
          <span class="text-[11px] font-mono text-muted-foreground">
            {{ t('world.containers.chests.matched', { matched: filteredChests.length, total: chests.length }) }}
          </span>
        </CardTitle>
      </CardHeader>

      <CardContent class="p-3 pt-0 flex flex-col gap-3">
        <div class="p-2.5 rounded-xl bg-background border border-border/80 flex flex-wrap items-center gap-2">
          <div class="relative flex-1 min-w-[200px]">
            <Search class="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              v-model="chestQuery"
              type="text"
              :placeholder="t('world.containers.chests.searchPlaceholder')"
              class="h-7 pl-8 text-xs bg-card border-border text-foreground"
            />
          </div>

          <div class="flex items-center gap-1">
            <button
              v-for="tab in chestFilterTabs"
              :key="tab.id"
              type="button"
              :class="[
                'h-7 px-2.5 rounded-lg text-[11px] border transition-colors cursor-pointer',
                chestFilter === tab.id
                  ? 'bg-info-soft text-info-foreground border-info-border font-bold'
                  : 'bg-card text-foreground font-semibold border-border hover:bg-muted',
              ]"
              @click="chestFilter = tab.id"
            >
              {{ tab.label }}
            </button>
          </div>
        </div>

        <div
          v-if="filteredChests.length === 0"
          class="p-6 rounded-xl bg-background border border-border text-center text-xs text-muted-foreground"
        >
          {{ t('world.containers.chests.empty') }}
        </div>

        <div
          v-else
          ref="chestScrollEl"
          class="relative w-full overflow-y-auto border border-border rounded-xl bg-background p-2"
          :style="{ height: `${chestBoxHeight}px` }"
          @scroll="onChestScroll"
        >
          <div class="relative w-full" :style="{ height: `${chestTotalHeight}px` }">
            <div
              v-for="vRow in visibleChestRows"
              :key="vRow.rowIndex"
              class="grid grid-cols-1 md:grid-cols-2 gap-2 px-0.5"
              :style="{
                position: 'absolute',
                top: 0,
                left: 0,
                width: '100%',
                height: '96px',
                transform: `translateY(${vRow.offsetY}px)`,
              }"
            >
              <button
                v-for="entry in vRow.items"
                :key="entry.idx"
                type="button"
                class="h-[88px] p-2.5 rounded-xl bg-card hover:bg-muted/70 border border-border text-left flex flex-col justify-between gap-1.5 transition-colors cursor-pointer overflow-hidden"
                @click="openChestModal(entry.idx)"
              >
                <div class="flex items-center justify-between gap-2 text-xs">
                  <div class="flex items-center gap-1.5 min-w-0">
                    <span class="px-1.5 py-0.5 rounded bg-background border border-border font-mono text-[10px] text-muted-foreground shrink-0">
                      #{{ entry.idx + 1 }}
                    </span>
                    <span class="font-bold text-foreground truncate">
                      {{ entry.chest.name.trim() || t('world.containers.chests.unnamed') }}
                    </span>
                  </div>
                  <span class="inline-flex items-center gap-1.5 font-mono text-[11px] text-info-foreground shrink-0">
                    <span
                      role="button"
                      tabindex="0"
                      class="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-info-soft/80 hover:bg-info-hover border border-info-border/80 text-info-foreground transition-colors"
                      :title="t('world.containers.chests.locateTitle')"
                      @click.stop="openInteractiveWorldMap({ focusPoint: { x: entry.chest.x + 1, y: entry.chest.y + 1, label: entry.chest.name.trim() || t('world.containers.chests.focusLabel', { index: entry.idx + 1 }) } })"
                      @keydown.enter.stop.prevent="openInteractiveWorldMap({ focusPoint: { x: entry.chest.x + 1, y: entry.chest.y + 1, label: entry.chest.name.trim() || t('world.containers.chests.focusLabel', { index: entry.idx + 1 }) } })"
                    >
                      <MapPin class="w-3 h-3 shrink-0" />
                      <span>({{ entry.chest.x }}, {{ entry.chest.y }})</span>
                    </span>
                    <span class="text-muted-foreground">{{ entry.nonEmpty }}/{{ entry.chest.maxItems }}</span>
                  </span>
                </div>

                <div class="flex items-center gap-1 overflow-hidden">
                  <template
                    v-for="(slot, sIdx) in entry.chest.items.filter((i) => i.stack > 0 && i.id > 0).slice(0, 4)"
                    :key="sIdx"
                  >
                    <span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-background border border-border text-[10px] text-foreground shrink-0">
                      <GuideIcon :item-id="slot.id" :size="13" />
                      <span class="max-w-[58px] truncate">{{ getItemName(slot.id) }}</span>
                      <span v-if="slot.stack > 1" class="font-mono text-muted-foreground">×{{ slot.stack }}</span>
                    </span>
                  </template>
                  <span v-if="entry.nonEmpty === 0" class="text-[11px] text-muted-foreground">{{ t('world.containers.chests.emptyBadge') }}</span>
                  <span v-else-if="entry.nonEmpty > 4" class="text-[10px] text-muted-foreground shrink-0">
                    +{{ entry.nonEmpty - 4 }}
                  </span>
                </div>
              </button>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>

    <Card v-else-if="worldData.canEditSigns" class="bg-card border-border shadow-sm">
      <CardHeader class="p-3 pb-2">
        <CardTitle class="text-xs font-bold text-foreground flex items-center justify-between gap-2">
          <span class="flex items-center gap-1.5">
            <GuideIcon :item-id="171" :size="14">
              <FileText class="w-3.5 h-3.5 text-primary" />
            </GuideIcon>
            <span>{{ t('world.containers.signs.title') }}</span>
            <span v-if="signClassifying" class="inline-flex items-center gap-1 text-[10px] font-normal text-muted-foreground">
              <Loader2 class="w-3 h-3 animate-spin text-primary" />
              <span>{{ t('world.containers.signs.classifying') }}</span>
            </span>
          </span>
          <span class="text-[11px] font-mono text-muted-foreground">
            {{ t('world.containers.signs.matched', { matched: filteredSigns.length, total: signs.length }) }}
          </span>
        </CardTitle>
      </CardHeader>

      <CardContent class="p-3 pt-0 flex flex-col gap-3">
        <div
          v-if="signs.length > 0"
          class="p-2.5 rounded-xl bg-background border border-border/80 flex flex-wrap items-center gap-2"
        >
          <div class="relative flex-1 min-w-[200px]">
            <Search class="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              v-model="signQuery"
              type="text"
              :placeholder="t('world.containers.signs.searchPlaceholder')"
              class="h-7 pl-8 text-xs bg-card border-border text-foreground"
            />
          </div>

          <div v-if="signFilterTabs.length > 0" class="flex flex-wrap items-center gap-1">
            <button
              v-for="tab in signFilterTabs"
              :key="tab.id"
              type="button"
              :class="[
                'h-7 px-2.5 rounded-lg text-[11px] border transition-colors cursor-pointer whitespace-nowrap',
                signFilter === tab.id
                  ? 'bg-info-soft text-info-foreground border-info-border font-bold'
                  : 'bg-card text-foreground font-semibold border-border hover:bg-muted',
              ]"
              @click="signFilter = tab.id"
            >
              {{ tab.label }}
            </button>
          </div>
        </div>

        <div
          v-if="filteredSigns.length === 0"
          class="p-6 rounded-xl bg-background border border-border text-center text-xs text-muted-foreground"
        >
          {{ signs.length === 0 ? t('world.containers.signs.emptyWorld') : t('world.containers.signs.emptyFilter') }}
        </div>

        <div
          v-else
          ref="signScrollEl"
          class="relative w-full overflow-y-auto border border-border rounded-xl bg-background p-2"
          :style="{ height: `${signViewportHeight}px` }"
          @scroll="onSignScroll"
        >
          <div class="relative w-full" :style="{ height: `${signTotalHeight}px` }">
            <div
              v-for="vRow in visibleSignRows"
              :key="vRow.rowIndex"
              class="grid grid-cols-1 md:grid-cols-2 gap-2 px-0.5"
              :style="{
                position: 'absolute',
                top: 0,
                left: 0,
                width: '100%',
                height: '128px',
                transform: `translateY(${vRow.offsetY}px)`,
              }"
            >
              <div
                v-for="item in vRow.items"
                :key="`${item.idx}-${item.sign.x}-${item.sign.y}`"
                class="h-[120px] p-2.5 rounded-xl bg-card border border-border flex flex-col gap-1.5 text-xs overflow-hidden"
              >
                <div class="flex items-center justify-between gap-2 text-[11px] text-muted-foreground shrink-0">
                  <div class="flex items-center gap-1.5 min-w-0">
                    <span class="px-1.5 py-0.5 rounded bg-background border border-border font-mono text-[10px] text-muted-foreground shrink-0">
                      #{{ item.idx + 1 }}
                    </span>
                    <GuideIcon
                      :item-id="item.meta?.itemId ?? 171"
                      :size="14"
                     
                    />
                    <span
                      :class="[
                        'px-1.5 py-0.5 rounded-md border text-[10px] font-bold truncate',
                        signTypeBadgeClass(item.meta),
                      ]"
                    >
                      {{ getLocalizedSignLabel(item.meta) }}
                    </span>
                  </div>
                  <button
                    type="button"
                    class="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-info-soft/80 hover:bg-info-hover border border-info-border/80 font-mono text-info-foreground shrink-0 cursor-pointer transition-colors"
                    :title="t('world.containers.signs.locateTitle')"
                    @click="openInteractiveWorldMap({ focusPoint: { x: item.sign.x + 1, y: item.sign.y + 1, label: `${getLocalizedSignLabel(item.meta)} #${item.idx + 1}` } })"
                  >
                    <MapPin class="w-3 h-3 shrink-0" />
                    <span>({{ item.sign.x }}, {{ item.sign.y }})</span>
                  </button>
                </div>
                <textarea
                  :value="item.sign.text"
                  rows="3"
                  class="w-full flex-1 min-h-0 p-2 rounded-lg border border-border bg-background/60 text-xs text-foreground outline-none resize-none focus:bg-card focus:border-primary"
                  @input="item.sign.text = ($event.target as HTMLTextAreaElement).value; markWorldModified()"
                ></textarea>
              </div>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
    </div>

    <AppModal
      :open="activeChest !== null"
      :title="activeChest ? t('world.containers.chests.modalTitle', { index: (activeChestIdx ?? 0) + 1 }) : t('world.containers.chests.modalTitleDefault')"
      :subtitle="activeChest ? t('world.containers.chests.modalSubtitle', { x: activeChest.x, y: activeChest.y, max: activeChest.maxItems }) : undefined"
      max-width-class="max-w-4xl"
      panel-class="max-h-[90dvh]"
      body-class="p-3 overflow-y-auto overscroll-contain flex-1 min-h-0"
      @close="activeChestIdx = null"
    >
      <template #icon>
        <GuideIcon :item-id="48" :size="16">
          <Package class="w-4 h-4 text-primary" />
        </GuideIcon>
      </template>

      <div v-if="activeChest" class="grid grid-cols-1 md:grid-cols-[1fr_320px] gap-3 items-start">
        <div class="flex flex-col gap-3 min-w-0">
          <div class="flex flex-wrap items-center gap-2 text-xs">
            <span class="font-semibold text-foreground shrink-0">{{ t('world.containers.chests.nameLabel') }}</span>
            <Input
              :model-value="activeChest.name"
              type="text"
              :placeholder="t('world.containers.chests.namePlaceholder')"
              class="h-7 flex-1 min-w-[160px] text-xs bg-background border-border text-foreground"
              @update:model-value="(val: string | number) => { if (activeChest) { activeChest.name = String(val); markWorldModified(); } }"
            />
            <Button
              variant="outline"
              size="xs"
              class="h-7 px-2 border-border bg-card text-danger-foreground hover:bg-danger-soft gap-1"
              @click="clearWholeChest"
            >
              <Trash2 class="w-3 h-3" />
              <span>{{ t('world.containers.chests.clearAll') }}</span>
            </Button>
          </div>

          <div class="grid grid-cols-5 sm:grid-cols-8 gap-1.5">
            <button
              v-for="(slot, sIdx) in activeChest.items"
              :key="sIdx"
              type="button"
              :title="slot.stack > 0 ? `${getPrefixName(slot.prefix)} ${getItemName(slot.id)} ×${slot.stack}` : t('world.containers.chests.emptySlotTitle', { index: sIdx + 1 })"
              :class="[
                'relative h-12 rounded-lg border flex flex-col items-center justify-center p-1 transition-all cursor-pointer',
                activeSlotIdx === sIdx
                  ? 'bg-info-soft border-primary ring-1 ring-primary shadow-2xs'
                  : 'bg-background border-border hover:bg-muted',
              ]"
              @click="activeSlotIdx = sIdx"
            >
              <template v-if="slot.stack > 0 && slot.id > 0">
                <GuideIcon :item-id="slot.id" :size="24">
                  <span class="text-[10px] font-mono text-info-foreground">#{{ slot.id }}</span>
                </GuideIcon>
                <span
                  v-if="slot.stack > 1"
                  class="absolute bottom-0.5 right-1 text-[9px] font-mono font-bold text-foreground drop-shadow-[0_1px_1px_rgba(255,255,255,0.95)]"
                >
                  {{ slot.stack }}
                </span>
              </template>
              <span v-else class="text-[9px] font-mono text-muted-foreground/50">{{ sIdx + 1 }}</span>
            </button>
          </div>

          <div
            v-if="activeSlot"
            class="p-3 rounded-xl bg-background border border-border flex flex-col gap-2.5 text-xs"
          >
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-2.5 min-w-0">
                <div
                  v-if="activeSlot.id > 0 && activeSlot.stack > 0"
                  class="w-10 h-10 rounded-lg bg-card border border-border flex items-center justify-center shrink-0"
                >
                  <GuideIcon :item-id="activeSlot.id" :size="28">
                    <span class="text-[10px] font-mono text-info-foreground">#{{ activeSlot.id }}</span>
                  </GuideIcon>
                </div>
                <div
                  v-else
                  class="w-10 h-10 rounded-lg bg-card border border-dashed border-border flex items-center justify-center text-[11px] text-muted-foreground shrink-0"
                >
                  {{ t('world.containers.chests.emptySlotShort') }}
                </div>

                <div class="flex flex-col min-w-0">
                  <div class="flex items-center gap-1.5 flex-wrap">
                    <span
                      class="font-bold text-sm leading-tight truncate"
                      :style="{ color: activeSlotMeta ? getItemRarityColor(activeSlotMeta.rarity) : 'rgb(var(--tf-ink))' }"
                    >
                      <span v-if="activeSlotPrefix" class="text-primary font-bold">{{ activeSlotPrefix.name }} </span>
                      {{ activeSlot.id > 0 && activeSlot.stack > 0 ? getItemName(activeSlot.id) : t('world.containers.chests.slotEmpty', { index: activeSlotIdx + 1 }) }}
                    </span>
                    <Badge
                      v-if="activeSlotMeta"
                      variant="secondary"
                      class="text-[10px] px-1.5 py-0 h-4 bg-secondary/50 text-foreground border-border"
                    >
                      {{ getItemCategoryLabel(activeSlotMeta.cat) }}
                    </Badge>
                  </div>
                  <span class="text-[11px] font-mono text-muted-foreground">
                    {{ activeSlot.id > 0 ? t('world.containers.chests.slotInfo', { index: activeSlotIdx + 1, id: activeSlot.id }) : t('world.containers.chests.slotPickHint', { index: activeSlotIdx + 1 }) }}
                  </span>
                </div>
              </div>
            </div>

            <div class="grid grid-cols-3 gap-1.5 pt-1 border-t border-border">
              <Button
                v-if="activeSlot.id > 0 && activeSlot.stack > 0"
                variant="outline"
                size="xs"
                class="h-7 text-xs font-semibold border-border bg-card text-foreground hover:bg-secondary/60 px-1"
                @click="applyChestSmartGodPrefix"
              >
                {{ t('world.containers.chests.smartGodPrefix') }}
              </Button>
              <Button
                v-if="activeSlot.id > 0 && activeSlot.stack > 0"
                variant="outline"
                size="xs"
                class="h-7 text-xs font-semibold border-border bg-card text-foreground hover:bg-secondary/60 px-1"
                @click="maxChestSlotStack"
              >
                {{ t('world.containers.chests.maxStack') }}
              </Button>
              <Button
                variant="outline"
                size="xs"
                class="h-7 text-xs font-semibold btn-danger-soft px-1"
                @click="clearChestSlot(activeSlotIdx)"
              >
                {{ t('world.containers.chests.clearSlot') }}
              </Button>
            </div>

            <div v-if="activeSlot.id > 0 && activeSlot.stack > 0" class="flex flex-col gap-2 pt-1 border-t border-border">
              <div class="grid grid-cols-2 gap-2 items-end">
                <div class="flex flex-col gap-1">
                  <span class="text-[11px] font-semibold text-muted-foreground">{{ t('world.containers.chests.stackCount') }}</span>
                  <div class="flex items-center gap-1">
                    <Button
                      variant="outline"
                      size="xs"
                      class="w-7 h-7 p-0 border-border bg-card text-foreground shrink-0"
                      @click="changeChestStack(-1)"
                    >
                      -
                    </Button>
                    <input
                      :value="activeSlot.stack"
                      type="number"
                      min="1"
                      max="32767"
                      class="flex-1 min-w-0 h-7 text-center font-mono font-bold text-xs rounded-lg border border-border bg-card text-foreground outline-none"
                      @input="activeSlot.stack = Math.max(1, Math.min(32767, Number(($event.target as HTMLInputElement).value) || 1)); markWorldModified()"
                    />
                    <Button
                      variant="outline"
                      size="xs"
                      class="w-7 h-7 p-0 border-border bg-card text-foreground shrink-0"
                      @click="changeChestStack(1)"
                    >
                      +
                    </Button>
                  </div>
                </div>

                <div class="flex flex-col gap-1 min-w-0">
                  <span class="text-[11px] font-semibold text-muted-foreground">{{ t('world.containers.chests.prefixLabel') }}</span>
                  <button
                    type="button"
                    class="flex items-center justify-between h-7 px-2 rounded-lg border border-border bg-card hover:bg-muted transition-colors cursor-pointer text-xs font-semibold text-foreground w-full shadow-2xs truncate"
                    @click="prefixModalOpen = true"
                  >
                    <span class="truncate">
                      {{ activeSlot.prefix > 0 ? (activeSlotPrefix?.name || t('world.containers.chests.unknownPrefix', { id: activeSlot.prefix })) : t('world.containers.chests.noPrefix') }}
                    </span>
                    <span class="text-[10px] font-mono text-muted-foreground ml-1 shrink-0">
                      {{ activeSlot.prefix > 0 ? `#${activeSlot.prefix}` : t('common.actions.select') }}
                    </span>
                  </button>
                </div>
              </div>

              <div class="flex flex-col gap-1">
                <span class="text-[11px] font-semibold text-muted-foreground">{{ t('world.containers.chests.quickPrefixes') }}</span>
                <div class="flex flex-wrap gap-1">
                  <button
                    v-for="gp in GOD_PREFIX_SHORTCUTS"
                    :key="gp.id"
                    type="button"
                    :class="[
                      'text-[10px] px-1.5 py-0.5 rounded-md font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0',
                      activeSlot.prefix === gp.id
                        ? 'bg-info-soft text-info-foreground border-info-border font-bold'
                        : 'bg-card text-foreground border-border hover:bg-secondary/60'
                    ]"
                    @click="applyChestPrefix(gp.id)"
                  >
                    {{ formatGodPrefixShortcut(gp, store.prefixesMap.get(gp.id)) }}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        <ItemSearchList
          ref="itemSearchRef"
          compact
          list-class="h-[260px] md:h-[420px]"
          @pick="pickDbItem"
        />
      </div>
    </AppModal>

    <PrefixPickerModal
      :open="Boolean(prefixModalOpen && activeSlot && activeSlot.id > 0)"
      :current-prefix="activeSlot?.prefix ?? 0"
      z-index-class="z-[85]"
      @close="prefixModalOpen = false"
      @select="applyChestPrefix"
    />
  </div>
</template>
