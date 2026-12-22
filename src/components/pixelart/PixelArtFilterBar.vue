<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { ChevronDown, ChevronUp, ListFilter, Pin, RotateCcw } from 'lucide-vue-next';
import {
  normalizeKeyList,
  type FilterMode,
  type KindFilter,
  type MatchAlgorithm,
  type MatchOptions,
  type MaterialsRepository,
  type TagCounts,
} from '@/core/pixelArt';
import PixelArtFilterModal from './PixelArtFilterModal.vue';
import PixelArtColorOverridesModal from './PixelArtColorOverridesModal.vue';

const props = defineProps<{
  options: MatchOptions;
  tagCounts?: TagCounts;
  repository?: MaterialsRepository | null;
  initialHex?: string;
  collapsible?: boolean;
}>();

const emit = defineEmits<{
  (e: 'update:options', value: MatchOptions): void;
}>();

const { t } = useI18n();

const panelExpanded = ref(!props.collapsible);
const showAdvanced = ref(false);
const filterModalOpen = ref(false);
const overrideModalOpen = ref(false);

const kindOptions = computed<Array<{ value: KindFilter; label: string }>>(() => [
  { value: 'all', label: t('pixelart.common.all') },
  { value: 'tile', label: t('pixelart.common.blocks') },
  { value: 'wall', label: t('pixelart.common.walls') },
]);

const paintOptions = computed<Array<{ value: boolean; label: string }>>(() => [
  { value: true, label: t('pixelart.filterBar.withPaint') },
  { value: false, label: t('pixelart.filterBar.noPaint') },
]);

const algoOptions = computed<Array<{ value: MatchAlgorithm; label: string }>>(() => [
  { value: 'lab', label: t('pixelart.filterBar.algoLab') },
  { value: 'rgb', label: t('pixelart.filterBar.algoRgb') },
]);

const filterModeOptions = computed<Array<{ value: FilterMode; label: string }>>(() => [
  { value: 'exclude', label: t('pixelart.filterBar.poolAll') },
  { value: 'include', label: t('pixelart.filterBar.poolCustom') },
]);

const activeFilterMode = computed<FilterMode>(() => props.options.filterMode ?? 'exclude');
const excludedCount = computed(() => normalizeKeyList(props.options.excludedMaterialKeys).length);
const includedCount = computed(() => normalizeKeyList(props.options.includedMaterialKeys).length);
const overrideCount = computed(() => Object.keys(props.options.colorOverrides ?? {}).length);

const activeTierCount = computed(() => {
  let n = 0;
  if (props.options.includeFalling) n++;
  if (props.options.includeSolidTop) n++;
  if (props.options.includeUnsafeWalls) n++;
  if (props.options.includeSpecial) n++;
  return n;
});

const advancedBadgeCount = computed(() => {
  let n = activeFilterMode.value === 'exclude' ? activeTierCount.value : 0;
  if (props.options.algorithm === 'rgb') n++;
  return n;
});

const filterSummaryText = computed(() => {
  const kindText =
    props.options.filter === 'tile'
      ? t('pixelart.filterBar.onlyTiles')
      : props.options.filter === 'wall'
        ? t('pixelart.filterBar.onlyWalls')
        : t('pixelart.common.all');
  const paintText = props.options.includePaint
    ? t('pixelart.filterBar.withPaint')
    : t('pixelart.filterBar.noPaint');
  const poolText =
    activeFilterMode.value === 'include'
      ? t('pixelart.filterBar.poolCustomWithCount', { count: includedCount.value })
      : t('pixelart.filterBar.poolAll');
  return `${kindText} · ${paintText} · ${poolText}`;
});

function patch(partial: Partial<MatchOptions>) {
  emit('update:options', { ...props.options, ...partial });
}

function clearExcluded() {
  patch({ excludedMaterialKeys: [] });
}
</script>

<template>
  <div class="flex flex-col gap-2">
    <!-- 可折叠模式下的单行摘要头 -->
    <button
      v-if="collapsible"
      type="button"
      class="w-full flex items-center justify-between gap-2 bg-background border border-border hover:border-info-border rounded-xl px-2.5 py-2 text-left transition-colors cursor-pointer select-none"
      @click="panelExpanded = !panelExpanded"
    >
      <div class="flex items-center gap-1.5 flex-wrap min-w-0">
        <span class="text-[11px] font-semibold text-muted-foreground shrink-0">{{ t('pixelart.filterBar.materialsLabel') }}</span>
        <span class="text-xs font-bold text-foreground truncate">{{ filterSummaryText }}</span>
        <span
          v-if="activeFilterMode === 'exclude' && excludedCount > 0"
          class="text-[10px] px-1.5 py-0.5 rounded bg-danger-soft text-danger-foreground border border-[#F3C2CB] font-semibold"
        >
          {{ t('pixelart.filterBar.excludedBadge', { count: excludedCount }) }}
        </span>
        <span
          v-if="overrideCount > 0"
          class="text-[10px] px-1.5 py-0.5 rounded bg-info-soft text-info-foreground border border-info-border font-semibold"
        >
          {{ t('pixelart.filterBar.overridesBadge', { count: overrideCount }) }}
        </span>
        <span
          v-if="advancedBadgeCount > 0"
          class="text-[10px] px-1.5 py-0.5 rounded bg-card text-info-foreground border border-info-border font-semibold"
        >
          {{ t('pixelart.filterBar.advancedBadge', { count: advancedBadgeCount }) }}
        </span>
      </div>

      <span class="inline-flex items-center gap-1 text-[11px] font-semibold text-info-foreground shrink-0">
        <ListFilter class="w-3.5 h-3.5" />
        <span>{{ panelExpanded ? t('pixelart.common.collapse') : t('pixelart.filterBar.filterToggle') }}</span>
        <ChevronUp v-if="panelExpanded" class="w-3.5 h-3.5" />
        <ChevronDown v-else class="w-3.5 h-3.5" />
      </span>
    </button>

    <div v-if="!collapsible || panelExpanded" class="flex flex-col gap-2">
    <!-- 行 1：类型 + 油漆 -->
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
      <div class="flex flex-col gap-1 min-w-0">
        <span class="text-[11px] font-semibold text-muted-foreground px-0.5">{{ t('pixelart.filterBar.typeLabel') }}</span>
        <div class="grid grid-cols-3 gap-0.5 bg-background border border-border rounded-lg p-0.5">
          <button
            v-for="item in kindOptions"
            :key="item.value"
            type="button"
            :class="[
              'py-1 px-1.5 rounded-md text-xs whitespace-nowrap transition-all cursor-pointer select-none border',
              options.filter === item.value
                ? 'bg-info-soft text-info-foreground border-info-border font-bold shadow-2xs'
                : 'text-foreground font-semibold border-transparent hover:bg-muted'
            ]"
            @click="patch({ filter: item.value })"
          >
            {{ item.label }}
          </button>
        </div>
      </div>

      <div class="flex flex-col gap-1 min-w-0">
        <span class="text-[11px] font-semibold text-muted-foreground px-0.5">{{ t('pixelart.filterBar.paintLabel') }}</span>
        <div class="grid grid-cols-2 gap-0.5 bg-background border border-border rounded-lg p-0.5">
          <button
            v-for="item in paintOptions"
            :key="String(item.value)"
            type="button"
            :class="[
              'py-1 px-1.5 rounded-md text-xs whitespace-nowrap transition-all cursor-pointer select-none border',
              options.includePaint === item.value
                ? 'bg-info-soft text-info-foreground border-info-border font-bold shadow-2xs'
                : 'text-foreground font-semibold border-transparent hover:bg-muted'
            ]"
            @click="patch({ includePaint: item.value })"
          >
            {{ item.label }}
          </button>
        </div>
      </div>
    </div>

    <!-- 行 2：材料池 + 清单/高级入口 -->
    <div class="flex items-center justify-between gap-2 flex-wrap bg-background border border-border rounded-xl px-2.5 py-2">
      <div class="flex items-center gap-2 flex-wrap">
        <span class="text-[11px] font-semibold text-muted-foreground">{{ t('pixelart.filterBar.poolLabel') }}</span>
        <div class="flex items-center bg-card border border-border rounded-lg p-0.5 gap-0.5">
          <button
            v-for="item in filterModeOptions"
            :key="item.value"
            type="button"
            :class="[
              'px-2.5 py-1 rounded-md text-[11px] whitespace-nowrap transition-all cursor-pointer select-none border',
              activeFilterMode === item.value
                ? 'bg-info-soft text-info-foreground border-info-border font-bold shadow-2xs'
                : 'text-foreground font-semibold border-transparent hover:bg-muted'
            ]"
            @click="patch({ filterMode: item.value })"
          >
            {{ item.label }}
            <template v-if="item.value === 'include'">({{ includedCount }})</template>
          </button>
        </div>
      </div>

      <div class="flex items-center gap-1.5 flex-wrap">
        <button
          v-if="activeFilterMode === 'exclude' && excludedCount > 0"
          type="button"
          class="inline-flex items-center gap-1 text-[11px] px-2 py-1 rounded-lg btn-danger-soft font-semibold cursor-pointer"
          :title="t('pixelart.filterBar.clearExcludedTitle')"
          @click="clearExcluded"
        >
          <RotateCcw class="w-3 h-3" />
          <span>{{ t('pixelart.filterBar.excludedCount', { count: excludedCount }) }}</span>
        </button>

        <button
          v-if="repository"
          type="button"
          class="inline-flex items-center gap-1 text-[11px] px-2.5 py-1 rounded-lg bg-card border border-info-border text-info-foreground font-semibold hover:bg-info-soft cursor-pointer"
          @click="filterModalOpen = true"
        >
          <ListFilter class="w-3.5 h-3.5" />
          <span>{{ t('pixelart.filterBar.manageList') }}</span>
        </button>

        <button
          v-if="repository"
          type="button"
          :class="[
            'inline-flex items-center gap-1 text-[11px] px-2.5 py-1 rounded-lg border font-semibold cursor-pointer transition-colors',
            overrideCount > 0
              ? 'bg-info-soft border-info-border text-info-foreground hover:bg-[#DCE9F4]'
              : 'bg-card border-border text-foreground hover:bg-background'
          ]"
          :title="t('pixelart.filterBar.colorOverridesTitle')"
          @click="overrideModalOpen = true"
        >
          <Pin class="w-3.5 h-3.5 text-primary" />
          <span>{{ t('pixelart.filterBar.colorOverrides') }}</span>
          <span v-if="overrideCount > 0" class="text-[10px] font-mono">({{ overrideCount }})</span>
        </button>

        <button
          type="button"
          class="inline-flex items-center gap-1 text-[11px] px-2 py-1 rounded-lg border transition-colors cursor-pointer select-none"
          :class="showAdvanced || advancedBadgeCount > 0 ? 'bg-card border-info-border text-info-foreground font-semibold' : 'bg-card border-border text-muted-foreground hover:text-foreground'"
          @click="showAdvanced = !showAdvanced"
        >
          <span>{{ t('pixelart.filterBar.advanced') }}</span>
          <span v-if="advancedBadgeCount > 0" class="text-[10px] font-mono">({{ advancedBadgeCount }})</span>
          <ChevronUp v-if="showAdvanced" class="w-3 h-3" />
          <ChevronDown v-else class="w-3 h-3" />
        </button>
      </div>
    </div>

    <p
      v-if="activeFilterMode === 'include' && includedCount === 0"
      class="text-[11px] text-amber-700 bg-amber-50/70 border border-amber-200 rounded-lg px-2.5 py-1.5"
    >
      {{ t('pixelart.filterBar.emptyCustomHint') }}
    </p>

    <!-- 高级设置：算法 + 非常规材料 -->
    <div
      v-if="showAdvanced"
      class="bg-background border border-border rounded-xl p-2.5 flex flex-col gap-2.5"
    >
      <div class="flex items-center justify-between gap-2 flex-wrap">
        <span class="text-[11px] font-semibold text-muted-foreground">{{ t('pixelart.filterBar.algorithmLabel') }}</span>
        <div class="grid grid-cols-2 gap-0.5 bg-card border border-border rounded-lg p-0.5">
          <button
            v-for="item in algoOptions"
            :key="item.value"
            type="button"
            :class="[
              'px-2.5 py-1 rounded-md text-[11px] whitespace-nowrap transition-all cursor-pointer select-none border',
              options.algorithm === item.value
                ? 'bg-info-soft text-info-foreground border-info-border font-bold shadow-2xs'
                : 'text-foreground font-semibold border-transparent hover:bg-muted'
            ]"
            @click="patch({ algorithm: item.value })"
          >
            {{ item.label }}
          </button>
        </div>
      </div>

      <div v-if="activeFilterMode === 'exclude'" class="flex flex-col gap-1.5 pt-2 border-t border-border/70">
        <span class="text-[11px] font-semibold text-muted-foreground">{{ t('pixelart.filterBar.includeSpecialHeading') }}</span>
        <div class="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            :class="[
              'px-2 py-1 rounded-lg text-[11px] font-semibold border transition-all cursor-pointer select-none',
              options.includeFalling
                ? 'bg-info-soft text-info-foreground border-info-border'
                : 'bg-card text-foreground border-border hover:bg-secondary/35'
            ]"
            :title="t('pixelart.filterBar.fallingTitle')"
            @click="patch({ includeFalling: !options.includeFalling })"
          >
            {{ t('pixelart.filterBar.fallingLabel') }}
            <span v-if="tagCounts" class="opacity-75">+{{ tagCounts.falling }}</span>
          </button>

          <button
            type="button"
            :class="[
              'px-2 py-1 rounded-lg text-[11px] font-semibold border transition-all cursor-pointer select-none',
              options.includeSolidTop
                ? 'bg-info-soft text-info-foreground border-info-border'
                : 'bg-card text-foreground border-border hover:bg-secondary/35'
            ]"
            :title="t('pixelart.filterBar.solidTopTitle')"
            @click="patch({ includeSolidTop: !options.includeSolidTop })"
          >
            {{ t('pixelart.filterBar.solidTopLabel') }}
            <span v-if="tagCounts" class="opacity-75">+{{ tagCounts.solid_top }}</span>
          </button>

          <button
            type="button"
            :class="[
              'px-2 py-1 rounded-lg text-[11px] font-semibold border transition-all cursor-pointer select-none',
              options.includeUnsafeWalls
                ? 'bg-info-soft text-info-foreground border-info-border'
                : 'bg-card text-foreground border-border hover:bg-secondary/35'
            ]"
            :title="t('pixelart.filterBar.unsafeWallTitle')"
            @click="patch({ includeUnsafeWalls: !options.includeUnsafeWalls })"
          >
            {{ t('pixelart.filterBar.unsafeWallLabel') }}
            <span v-if="tagCounts" class="opacity-75">+{{ tagCounts.unsafe_wall }}</span>
          </button>

          <button
            type="button"
            :class="[
              'px-2 py-1 rounded-lg text-[11px] font-semibold border transition-all cursor-pointer select-none',
              options.includeSpecial
                ? 'bg-info-soft text-info-foreground border-info-border'
                : 'bg-card text-foreground border-border hover:bg-secondary/35'
            ]"
            :title="t('pixelart.filterBar.specialTitle')"
            @click="patch({ includeSpecial: !options.includeSpecial })"
          >
            {{ t('pixelart.filterBar.specialLabel') }}
            <span v-if="tagCounts" class="opacity-75">+{{ tagCounts.special }}</span>
          </button>
        </div>
      </div>

      <p v-else class="text-[11px] text-muted-foreground pt-1.5 border-t border-border/70">
        {{ t('pixelart.filterBar.customPoolSpecialNote') }}
      </p>
    </div>
    </div>

    <PixelArtFilterModal
      v-if="repository"
      :open="filterModalOpen"
      :repository="repository"
      :options="options"
      @close="filterModalOpen = false"
      @update:options="emit('update:options', $event)"
    />

    <PixelArtColorOverridesModal
      v-if="repository"
      :open="overrideModalOpen"
      :repository="repository"
      :options="options"
      :initial-hex="initialHex"
      @close="overrideModalOpen = false"
      @update:options="emit('update:options', $event)"
    />
  </div>
</template>
