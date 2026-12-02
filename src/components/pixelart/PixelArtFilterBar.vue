<script setup lang="ts">
import { computed, ref } from 'vue';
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

const panelExpanded = ref(!props.collapsible);
const showAdvanced = ref(false);
const filterModalOpen = ref(false);
const overrideModalOpen = ref(false);

const kindOptions: Array<{ value: KindFilter; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'tile', label: '方块' },
  { value: 'wall', label: '墙壁' },
];

const paintOptions: Array<{ value: boolean; label: string }> = [
  { value: true, label: '含漆' },
  { value: false, label: '不含漆' },
];

const algoOptions: Array<{ value: MatchAlgorithm; label: string }> = [
  { value: 'lab', label: 'Lab 色差' },
  { value: 'rgb', label: 'RGB 距离' },
];

const filterModeOptions: Array<{ value: FilterMode; label: string }> = [
  { value: 'exclude', label: '全库' },
  { value: 'include', label: '自选' },
];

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
    props.options.filter === 'tile' ? '仅方块' : props.options.filter === 'wall' ? '仅墙壁' : '全部';
  const paintText = props.options.includePaint ? '含漆' : '不含漆';
  const poolText =
    activeFilterMode.value === 'include' ? `自选 (${includedCount.value})` : '全库';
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
      class="w-full flex items-center justify-between gap-2 bg-[#FFF7F2] border border-[#EADFD9] hover:border-[#C4D6E5] rounded-xl px-2.5 py-2 text-left transition-colors cursor-pointer select-none"
      @click="panelExpanded = !panelExpanded"
    >
      <div class="flex items-center gap-1.5 flex-wrap min-w-0">
        <span class="text-[11px] font-semibold text-[#8E807C] shrink-0">材料范围</span>
        <span class="text-xs font-bold text-[#4A3F3D] truncate">{{ filterSummaryText }}</span>
        <span
          v-if="activeFilterMode === 'exclude' && excludedCount > 0"
          class="text-[10px] px-1.5 py-0.5 rounded bg-[#FDECEF] text-[#B84A5A] border border-[#F3C2CB] font-semibold"
        >
          屏蔽 {{ excludedCount }}
        </span>
        <span
          v-if="overrideCount > 0"
          class="text-[10px] px-1.5 py-0.5 rounded bg-[#EEF4F9] text-[#2F658D] border border-[#C4D6E5] font-semibold"
        >
          映射 {{ overrideCount }}
        </span>
        <span
          v-if="advancedBadgeCount > 0"
          class="text-[10px] px-1.5 py-0.5 rounded bg-white text-[#2F658D] border border-[#C4D6E5] font-semibold"
        >
          高级 +{{ advancedBadgeCount }}
        </span>
      </div>

      <span class="inline-flex items-center gap-1 text-[11px] font-semibold text-[#2F658D] shrink-0">
        <ListFilter class="w-3.5 h-3.5" />
        <span>{{ panelExpanded ? '收起' : '筛选' }}</span>
        <ChevronUp v-if="panelExpanded" class="w-3.5 h-3.5" />
        <ChevronDown v-else class="w-3.5 h-3.5" />
      </span>
    </button>

    <div v-if="!collapsible || panelExpanded" class="flex flex-col gap-2">
    <!-- 行 1：类型 + 油漆 -->
    <div class="grid grid-cols-2 gap-2">
      <div class="flex flex-col gap-1">
        <span class="text-[11px] font-semibold text-[#8E807C] px-0.5">类型</span>
        <div class="grid grid-cols-3 gap-0.5 bg-[#FFF7F2] border border-[#EADFD9] rounded-lg p-0.5">
          <button
            v-for="item in kindOptions"
            :key="item.value"
            type="button"
            :class="[
              'py-1 rounded-md text-xs transition-all cursor-pointer select-none border',
              options.filter === item.value
                ? 'bg-[#EEF4F9] text-[#2F658D] border-[#C4D6E5] font-bold shadow-2xs'
                : 'text-[#4A3F3D] font-semibold border-transparent hover:bg-[#EFE7E2]'
            ]"
            @click="patch({ filter: item.value })"
          >
            {{ item.label }}
          </button>
        </div>
      </div>

      <div class="flex flex-col gap-1">
        <span class="text-[11px] font-semibold text-[#8E807C] px-0.5">油漆</span>
        <div class="grid grid-cols-2 gap-0.5 bg-[#FFF7F2] border border-[#EADFD9] rounded-lg p-0.5">
          <button
            v-for="item in paintOptions"
            :key="String(item.value)"
            type="button"
            :class="[
              'py-1 rounded-md text-xs transition-all cursor-pointer select-none border',
              options.includePaint === item.value
                ? 'bg-[#EEF4F9] text-[#2F658D] border-[#C4D6E5] font-bold shadow-2xs'
                : 'text-[#4A3F3D] font-semibold border-transparent hover:bg-[#EFE7E2]'
            ]"
            @click="patch({ includePaint: item.value })"
          >
            {{ item.label }}
          </button>
        </div>
      </div>
    </div>

    <!-- 行 2：材料池 + 清单/高级入口 -->
    <div class="flex items-center justify-between gap-2 flex-wrap bg-[#FFF7F2] border border-[#EADFD9] rounded-xl px-2.5 py-2">
      <div class="flex items-center gap-2 flex-wrap">
        <span class="text-[11px] font-semibold text-[#8E807C]">材料池</span>
        <div class="flex items-center bg-white border border-[#EADFD9] rounded-lg p-0.5 gap-0.5">
          <button
            v-for="item in filterModeOptions"
            :key="item.value"
            type="button"
            :class="[
              'px-2.5 py-1 rounded-md text-[11px] transition-all cursor-pointer select-none border',
              activeFilterMode === item.value
                ? 'bg-[#EEF4F9] text-[#2F658D] border-[#C4D6E5] font-bold shadow-2xs'
                : 'text-[#4A3F3D] font-semibold border-transparent hover:bg-[#EFE7E2]'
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
          title="点击清空屏蔽清单"
          @click="clearExcluded"
        >
          <RotateCcw class="w-3 h-3" />
          <span>已屏蔽 {{ excludedCount }}</span>
        </button>

        <button
          v-if="repository"
          type="button"
          class="inline-flex items-center gap-1 text-[11px] px-2.5 py-1 rounded-lg bg-white border border-[#C4D6E5] text-[#2F658D] font-semibold hover:bg-[#EEF4F9] cursor-pointer"
          @click="filterModalOpen = true"
        >
          <ListFilter class="w-3.5 h-3.5" />
          <span>管理清单</span>
        </button>

        <button
          v-if="repository"
          type="button"
          :class="[
            'inline-flex items-center gap-1 text-[11px] px-2.5 py-1 rounded-lg border font-semibold cursor-pointer transition-colors',
            overrideCount > 0
              ? 'bg-[#EEF4F9] border-[#C4D6E5] text-[#2F658D] hover:bg-[#DCE9F4]'
              : 'bg-white border-[#EADFD9] text-[#4A3F3D] hover:bg-[#FFF7F2]'
          ]"
          title="为特定色号锁定固定物品与固定漆（可与自选或全库叠加）"
          @click="overrideModalOpen = true"
        >
          <Pin class="w-3.5 h-3.5 text-[#739CBF]" />
          <span>色号映射</span>
          <span v-if="overrideCount > 0" class="text-[10px] font-mono">({{ overrideCount }})</span>
        </button>

        <button
          type="button"
          class="inline-flex items-center gap-1 text-[11px] px-2 py-1 rounded-lg border transition-colors cursor-pointer select-none"
          :class="showAdvanced || advancedBadgeCount > 0 ? 'bg-white border-[#C4D6E5] text-[#2F658D] font-semibold' : 'bg-white border-[#EADFD9] text-[#8E807C] hover:text-[#4A3F3D]'"
          @click="showAdvanced = !showAdvanced"
        >
          <span>高级</span>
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
      自选清单为空，点「管理清单」勾选，或在结果中点 + 加入。
    </p>

    <!-- 高级设置：算法 + 非常规材料 -->
    <div
      v-if="showAdvanced"
      class="bg-[#FFF7F2] border border-[#EADFD9] rounded-xl p-2.5 flex flex-col gap-2.5"
    >
      <div class="flex items-center justify-between gap-2 flex-wrap">
        <span class="text-[11px] font-semibold text-[#8E807C]">匹配算法</span>
        <div class="grid grid-cols-2 gap-0.5 bg-white border border-[#EADFD9] rounded-lg p-0.5">
          <button
            v-for="item in algoOptions"
            :key="item.value"
            type="button"
            :class="[
              'px-2.5 py-1 rounded-md text-[11px] transition-all cursor-pointer select-none border',
              options.algorithm === item.value
                ? 'bg-[#EEF4F9] text-[#2F658D] border-[#C4D6E5] font-bold shadow-2xs'
                : 'text-[#4A3F3D] font-semibold border-transparent hover:bg-[#EFE7E2]'
            ]"
            @click="patch({ algorithm: item.value })"
          >
            {{ item.label }}
          </button>
        </div>
      </div>

      <div v-if="activeFilterMode === 'exclude'" class="flex flex-col gap-1.5 pt-2 border-t border-[#EADFD9]/70">
        <span class="text-[11px] font-semibold text-[#8E807C]">包含非常规材料（默认跳过）</span>
        <div class="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            :class="[
              'px-2 py-1 rounded-lg text-[11px] font-semibold border transition-all cursor-pointer select-none',
              options.includeFalling
                ? 'bg-[#EEF4F9] text-[#2F658D] border-[#C4D6E5]'
                : 'bg-white text-[#4A3F3D] border-[#EADFD9] hover:bg-[#F9D6DB]/35'
            ]"
            title="沙块、黑檀沙、珍珠沙、泥沙、雪泥等受重力下落方块"
            @click="patch({ includeFalling: !options.includeFalling })"
          >
            下落方块
            <span v-if="tagCounts" class="opacity-75">+{{ tagCounts.falling }}</span>
          </button>

          <button
            type="button"
            :class="[
              'px-2 py-1 rounded-lg text-[11px] font-semibold border transition-all cursor-pointer select-none',
              options.includeSolidTop
                ? 'bg-[#EEF4F9] text-[#2F658D] border-[#C4D6E5]'
                : 'bg-white text-[#4A3F3D] border-[#EADFD9] hover:bg-[#F9D6DB]/35'
            ]"
            title="木平台（同图格共享）与 6 色团队平台"
            @click="patch({ includeSolidTop: !options.includeSolidTop })"
          >
            平台 (木/团队)
            <span v-if="tagCounts" class="opacity-75">+{{ tagCounts.solid_top }}</span>
          </button>

          <button
            type="button"
            :class="[
              'px-2 py-1 rounded-lg text-[11px] font-semibold border transition-all cursor-pointer select-none',
              options.includeUnsafeWalls
                ? 'bg-[#EEF4F9] text-[#2F658D] border-[#C4D6E5]'
                : 'bg-white text-[#4A3F3D] border-[#EADFD9] hover:bg-[#F9D6DB]/35'
            ]"
            title="天然土墙、诅咒地牢墙、蜘蛛栖息墙等不安全天然墙"
            @click="patch({ includeUnsafeWalls: !options.includeUnsafeWalls })"
          >
            不安全天然墙
            <span v-if="tagCounts" class="opacity-75">+{{ tagCounts.unsafe_wall }}</span>
          </button>

          <button
            type="button"
            :class="[
              'px-2 py-1 rounded-lg text-[11px] font-semibold border transition-all cursor-pointer select-none',
              options.includeSpecial
                ? 'bg-[#EEF4F9] text-[#2F658D] border-[#C4D6E5]'
                : 'bg-white text-[#4A3F3D] border-[#EADFD9] hover:bg-[#F9D6DB]/35'
            ]"
            title="彩虹砖（持续变色）、反传送门块与 6 种发光苔藓砖"
            @click="patch({ includeSpecial: !options.includeSpecial })"
          >
            变色/发光块
            <span v-if="tagCounts" class="opacity-75">+{{ tagCounts.special }}</span>
          </button>
        </div>
      </div>

      <p v-else class="text-[11px] text-[#8E807C] pt-1.5 border-t border-[#EADFD9]/70">
        当前使用「自选」材料池，仅从自选清单中匹配，不受非常规材料开关限制。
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
