<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { X } from 'lucide-vue-next';
import { store } from '@/store';
import { getItemSpriteStyle } from '@/utils/sprite';
import { getItemCategoryLabel, getItemRarityColor } from '@/utils/itemUi';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';

withDefaults(
  defineProps<{
    compact?: boolean;
    listClass?: string;
    showHeader?: boolean;
  }>(),
  {
    compact: false,
    listClass: 'flex-1 min-h-[140px]',
    showHeader: true,
  }
);

const emit = defineEmits<{
  (e: 'pick', itemId: number): void;
}>();

const { t } = useI18n();

const searchQuery = ref('');
const selectedCat = ref('all');
const scrollAreaRef = ref<HTMLDivElement | null>(null);
const scrollTop = ref(0);
const containerHeight = ref(380);

const ROW_HEIGHT = 48;
const BUFFER = 6;

const categories = computed(() => [
  { id: 'all', label: t('player.itemCat.all') },
  { id: 'weapon', label: t('player.itemCat.weapon') },
  { id: 'armor', label: t('player.itemCat.armor') },
  { id: 'accessory', label: t('player.itemCat.accessory') },
  { id: 'tool', label: t('player.itemCat.tool') },
  { id: 'consumable', label: t('player.itemCat.consumable') },
  { id: 'block', label: t('player.itemCat.block') },
  { id: 'misc', label: t('player.itemCat.misc') },
]);

const filteredItems = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();
  const cat = selectedCat.value;

  if (!q) {
    if (cat === 'all') return store.itemsList;
    return store.itemsList.filter((it) => it.cat === cat);
  }

  const qNoSpace = q.replace(/[\s_\-\.]+/g, '');
  const qZhAlias = q.replace(/分型/g, '分形');
  const isPureNum = /^\d+$/.test(q);
  const qNum = isPureNum ? parseInt(q, 10) : null;

  const list = store.itemsList.filter((it) => {
    if (cat !== 'all' && it.cat !== cat) return false;
    if (it.name.toLowerCase().includes(q) || it.name.includes(qZhAlias)) return true;
    if (it.zh && (it.zh.toLowerCase().includes(q) || it.zh.includes(qZhAlias))) return true;
    if (it.py.includes(qNoSpace) || it.pys.includes(qNoSpace)) return true;
    const enLower = it.en.toLowerCase();
    const enNoSpace = enLower.replace(/[\s_\-\.]+/g, '');
    if (enLower.includes(q) || enNoSpace.includes(qNoSpace)) return true;
    if (isPureNum && it.id.toString().includes(q)) return true;
    return false;
  });

  if (isPureNum && qNum !== null) {
    return list.slice().sort((a, b) => {
      const aExact = a.id === qNum;
      const bExact = b.id === qNum;
      if (aExact && !bExact) return -1;
      if (!aExact && bExact) return 1;
      const aStarts = a.id.toString().startsWith(q);
      const bStarts = b.id.toString().startsWith(q);
      if (aStarts && !bStarts) return -1;
      if (!aStarts && bStarts) return 1;
      return a.id - b.id;
    });
  }

  return list;
});

const totalHeight = computed(() => filteredItems.value.length * ROW_HEIGHT);

const startIndex = computed(() => Math.max(0, Math.floor(scrollTop.value / ROW_HEIGHT) - BUFFER));

const endIndex = computed(() => {
  const visibleCount = Math.ceil(containerHeight.value / ROW_HEIGHT);
  return Math.min(filteredItems.value.length, startIndex.value + visibleCount + BUFFER * 2);
});

const visibleItems = computed(() => {
  return filteredItems.value.slice(startIndex.value, endIndex.value).map((item, idx) => ({
    item,
    offsetY: (startIndex.value + idx) * ROW_HEIGHT,
  }));
});

function onScroll(e: Event) {
  scrollTop.value = (e.target as HTMLElement).scrollTop;
}

function selectCategory(catId: string) {
  selectedCat.value = catId;
  scrollTop.value = 0;
  if (scrollAreaRef.value) scrollAreaRef.value.scrollTop = 0;
}

function syncHeight() {
  if (scrollAreaRef.value && scrollAreaRef.value.clientHeight > 0) {
    containerHeight.value = scrollAreaRef.value.clientHeight;
  }
}

defineExpose({ syncHeight });

let resizeObserver: ResizeObserver | null = null;

onMounted(() => {
  nextTick(syncHeight);
  window.addEventListener('resize', syncHeight);
  if (typeof ResizeObserver !== 'undefined' && scrollAreaRef.value) {
    resizeObserver = new ResizeObserver(() => syncHeight());
    resizeObserver.observe(scrollAreaRef.value);
  }
});

onUnmounted(() => {
  window.removeEventListener('resize', syncHeight);
  resizeObserver?.disconnect();
  resizeObserver = null;
});
</script>

<template>
  <div
    :class="[
      'rounded-xl border border-[#EADFD9] bg-white shadow-xs flex flex-col min-h-0',
      compact ? 'p-2.5' : 'p-3'
    ]"
  >
    <div v-if="showHeader" class="flex items-center justify-between mb-2">
      <div class="flex items-center gap-1.5">
        <span
          class="inline-block shrink-0"
          :style="getItemSpriteStyle(48, 14)"
        ></span>
        <span class="text-xs font-bold text-[#4A3F3D]">{{ t('player.itemSearch.title') }}</span>
        <Badge variant="secondary" class="text-xs px-1.5 py-0 h-4 font-normal text-[#8E807C] bg-[#EFE7E2]">
          {{ filteredItems.length }}
        </Badge>
      </div>
    </div>

    <div class="relative mb-2">
      <Input
        v-model="searchQuery"
        type="text"
        :placeholder="t('player.itemSearch.placeholder')"
        class="h-8 text-xs pr-7 bg-[#FFF7F2] border-[#EADFD9] text-[#4A3F3D]"
      />
      <button
        v-if="searchQuery"
        type="button"
        class="absolute right-2 top-1/2 -translate-y-1/2 text-[#8E807C] hover:text-[#4A3F3D] text-xs cursor-pointer"
        @click="searchQuery = ''"
      >
        <X class="w-3.5 h-3.5" />
      </button>
    </div>

    <div class="flex gap-1 overflow-x-auto pb-1 mb-2 no-scrollbar shrink-0">
      <button
        v-for="c in categories"
        :key="c.id"
        type="button"
        :class="[
          'text-[11px] px-2.5 py-0.5 rounded-lg font-medium shrink-0 transition-all duration-150 cursor-pointer border',
          selectedCat === c.id
            ? 'bg-[#EEF4F9] text-[#2F658D] border-[#C4D6E5] font-bold shadow-2xs'
            : 'bg-[#EFE7E2] text-[#4A3F3D] border-[#EADFD9] hover:bg-[#E8DFD9]'
        ]"
        @click="selectCategory(c.id)"
      >
        {{ c.label }}
      </button>
    </div>

    <div
      ref="scrollAreaRef"
      :class="['relative overflow-y-auto overscroll-contain rounded-lg border border-[#EADFD9]', listClass]"
      @scroll.passive="onScroll"
    >
      <div class="absolute inset-x-0 top-0 pointer-events-none" :style="{ height: `${totalHeight}px` }"></div>

      <div
        v-for="{ item: it, offsetY } in visibleItems"
        :key="it.id"
        class="absolute inset-x-0 h-[48px] flex items-center justify-between px-2.5 py-1 border-b border-[#EADFD9]/60 hover:bg-[#FFF7F2] cursor-pointer transition-colors"
        :style="{ transform: `translateY(${offsetY}px)` }"
        @click="emit('pick', it.id)"
      >
        <div class="flex items-center gap-2.5 min-w-0">
          <div class="w-8 h-8 rounded bg-[#EFE7E2] border border-[#EADFD9] flex items-center justify-center shrink-0">
            <div
              :style="{
                ...getItemSpriteStyle(it.id, 28),
              }"
            ></div>
          </div>
          <div class="flex flex-col min-w-0">
            <span
              class="text-xs font-bold truncate leading-snug"
              :style="{ color: getItemRarityColor(it.rarity) }"
            >
              {{ it.name }}
            </span>
            <span class="text-[10px] text-[#8E807C] truncate">
              #{{ it.id }}
            </span>
          </div>
        </div>

        <Badge variant="outline" class="text-xs px-1.5 py-0 h-4 shrink-0 text-[#8E807C] border-[#EADFD9] font-normal">
          {{ getItemCategoryLabel(it.cat) }}
        </Badge>
      </div>

      <div v-if="filteredItems.length === 0" class="py-12 text-center text-xs text-[#8E807C]">
        {{ t('player.itemSearch.empty') }}
      </div>
    </div>
  </div>
</template>
