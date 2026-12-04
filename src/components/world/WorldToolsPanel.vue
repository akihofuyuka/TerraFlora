<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { Loader2, RotateCcw, Trash2 } from 'lucide-vue-next';
import { setWorldModifiedTiles, showToast, store } from '@/store';
import type { WldSign } from '@/core/wldSections';
import {
  compileExcludeRegex,
  evaluateTombstoneClearPlan,
  filterSignsAfterTombstoneClear,
  removeTombstonesFromTilesSection,
  scanWorldTombstones,
  type TombstoneClearEvaluation,
  type TombstoneScanResult,
} from '@/core/wldTileTools';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import GuideIcon from '@/components/guide/GuideIcon.vue';
import WorldMapExportPanel from '@/components/world/WorldMapExportPanel.vue';

defineProps<{
  standalone?: boolean;
}>();

const worldFile = computed(() => store.worldFile);
const worldData = computed(() => store.worldData);

type ToolsSubTab = 'tombstones' | 'worldmap';
const activeSubTab = ref<ToolsSubTab>('tombstones');

const excludePattern = ref('');
const ignoreCase = ref(true);
const includeNonDeath = ref(false);
const listFilter = ref<'all' | 'clear' | 'kept'>('all');

const scanning = ref(false);
const clearing = ref(false);
const scanError = ref<string | null>(null);
const scanResult = ref<TombstoneScanResult | null>(null);

const subTabs = computed<Array<{ id: ToolsSubTab; label: string; itemId: number }>>(() => [
  {
    id: 'tombstones',
    label: `墓碑清理 (${scanResult.value?.tombstones.length ?? 0})`,
    itemId: 321,
  },
  {
    id: 'worldmap',
    label: '全图视野 (.map)',
    itemId: 893,
  },
]);

interface UndoSnapshot {
  prevTiles: Uint8Array | null;
  prevSigns: WldSign[];
  prevModified: boolean;
  clearedCount: number;
}
const lastSnapshot = ref<UndoSnapshot | null>(null);

let scanToken = 0;

async function getCurrentSection1Bytes(): Promise<Uint8Array | null> {
  if (store.worldModifiedTiles) {
    return store.worldModifiedTiles;
  }
  const file = worldFile.value;
  const w = worldData.value;
  if (!file || !w || w.sectionPointers.length < 3) return null;
  const buf = await file.slice(w.sectionPointers[1], w.sectionPointers[2]).arrayBuffer();
  return new Uint8Array(buf);
}

async function runScan() {
  const w = worldData.value;
  if (!w || !w.canEditProperties || !w.props || w.sectionPointers.length < 3) {
    scanResult.value = null;
    return;
  }
  const token = ++scanToken;
  scanning.value = true;
  scanError.value = null;
  try {
    const sec1 = await getCurrentSection1Bytes();
    if (token !== scanToken || !sec1) return;
    scanResult.value = scanWorldTombstones(
      sec1,
      w.rawTileFrameImportant,
      w.maxTilesY ?? w.props.maxTilesY,
      w.signs
    );
  } catch (err: any) {
    if (token === scanToken) {
      scanError.value = err?.message || '扫描墓碑失败';
    }
  } finally {
    if (token === scanToken) {
      scanning.value = false;
    }
  }
}

const regexInfo = computed(() => compileExcludeRegex(excludePattern.value, ignoreCase.value));

const evaluations = computed<TombstoneClearEvaluation[]>(() => {
  if (!scanResult.value) return [];
  return evaluateTombstoneClearPlan(scanResult.value.tombstones, {
    includeNonDeath: includeNonDeath.value,
    excludeRegex: regexInfo.value.regex,
  });
});

const clearTargets = computed(() => evaluations.value.filter((ev) => ev.willClear));
const regexExcludedCount = computed(
  () => evaluations.value.filter((ev) => ev.reason === 'regex_excluded').length
);
const nonDeathKeptCount = computed(
  () =>
    evaluations.value.filter(
      (ev) => ev.reason === 'blank_kept' || ev.reason === 'custom_kept'
    ).length
);

const visibleEvaluations = computed(() => {
  if (listFilter.value === 'clear') {
    return evaluations.value.filter((ev) => ev.willClear);
  }
  if (listFilter.value === 'kept') {
    return evaluations.value.filter((ev) => !ev.willClear);
  }
  return evaluations.value;
});

async function clearTombstones() {
  const w = worldData.value;
  if (!w || !w.props || regexInfo.value.error || clearTargets.value.length === 0) return;
  clearing.value = true;
  try {
    const sec1 = await getCurrentSection1Bytes();
    if (!sec1) return;

    const targetKeys = new Set(clearTargets.value.map((ev) => ev.item.key));
    const maxY = w.maxTilesY ?? w.props.maxTilesY;
    const res = removeTombstonesFromTilesSection(
      sec1,
      w.rawTileFrameImportant,
      maxY,
      targetKeys
    );
    if (!res.modified) {
      showToast('未发现需要清理的墓碑图格');
      return;
    }

    lastSnapshot.value = {
      prevTiles: store.worldModifiedTiles,
      prevSigns: w.signs.map((s) => ({ ...s })),
      prevModified: store.worldModified,
      clearedCount: targetKeys.size,
    };

    const signRes = filterSignsAfterTombstoneClear(w.signs, targetKeys);
    w.signs = signRes.signs;
    setWorldModifiedTiles(res.bytes, true);
    showToast(
      `已清理 ${targetKeys.size} 座墓碑（${res.tilesCleared} 格图格，同步移除 ${signRes.signsRemoved} 条墓碑文字）`,
      4000
    );
  } catch (err: any) {
    showToast(`清理墓碑失败：${err?.message || '未知错误'}`);
  } finally {
    clearing.value = false;
  }
}

function undoLastClear() {
  const snap = lastSnapshot.value;
  const w = worldData.value;
  if (!snap || !w) return;
  w.signs = snap.prevSigns;
  setWorldModifiedTiles(snap.prevTiles, false);
  store.worldModified = snap.prevModified;
  lastSnapshot.value = null;
  showToast(`已撤销上次清理（恢复 ${snap.clearedCount} 座墓碑）`);
}

function reasonBadge(reason: TombstoneClearEvaluation['reason']) {
  switch (reason) {
    case 'clear':
      return {
        label: '将清理',
        cls: 'bg-[#FDECEF] text-[#B84A5A] border-[#F2C4CD]',
      };
    case 'regex_excluded':
      return {
        label: '正则排除',
        cls: 'bg-[#EEF4F9] text-[#2F658D] border-[#C4D6E5]',
      };
    case 'blank_kept':
      return {
        label: '空白保留',
        cls: 'bg-[#FFF7F2] text-[#8E807C] border-[#EADFD9]',
      };
    case 'custom_kept':
      return {
        label: '自定义保留',
        cls: 'bg-[#FFF7F2] text-[#8E807C] border-[#EADFD9]',
      };
  }
}

watch(
  () => [worldFile.value, store.worldTilesRevision],
  () => {
    runScan();
  }
);

watch(worldFile, () => {
  lastSnapshot.value = null;
});

onMounted(() => {
  runScan();
});
</script>

<template>
  <div v-if="worldData" class="flex flex-col gap-3">
    <div class="flex items-center gap-1 shadow-[inset_0_-1px_0_0_#EADFD9] overflow-x-auto overflow-y-hidden no-scrollbar">
      <button
        v-for="tab in subTabs"
        :key="tab.id"
        type="button"
        :class="[
          'flex items-center gap-1.5 px-3 py-2 text-xs whitespace-nowrap transition-colors duration-150 cursor-pointer border-b-2 rounded-t-lg',
          activeSubTab === tab.id
            ? 'border-[#739CBF] text-[#2F658D] bg-white/80 font-bold'
            : 'border-transparent text-[#8E807C] font-semibold hover:text-[#4A3F3D] hover:bg-[#EFE7E2]/40',
        ]"
        @click="activeSubTab = tab.id"
      >
        <GuideIcon :item-id="tab.itemId" :size="15" :standalone="standalone">
          <Trash2 class="w-3.5 h-3.5 text-[#739CBF]" />
        </GuideIcon>
        <span>{{ tab.label }}</span>
      </button>
    </div>

    <Card v-if="activeSubTab === 'tombstones'" class="bg-white border-[#EADFD9] shadow-sm">
      <CardHeader class="p-3 pb-2 flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle class="text-xs font-bold text-[#4A3F3D] flex items-center gap-1.5">
          <GuideIcon :item-id="321" :size="14" :standalone="standalone">
            <Trash2 class="w-3.5 h-3.5 text-[#739CBF]" />
          </GuideIcon>
          <span>墓碑扫描与清理</span>
          <span class="text-[10px] font-normal text-[#8E807C]">（清除死亡墓碑物块与刻字）</span>
        </CardTitle>

        <div class="flex flex-wrap items-center gap-1.5">
          <span v-if="scanResult" class="text-[11px] font-mono text-[#8E807C]">
            全图 {{ scanResult.tombstones.length }} 座 · 待清理 {{ clearTargets.length }}
          </span>
          <Button
            v-if="lastSnapshot"
            variant="outline"
            size="xs"
            class="h-6 text-xs border-[#EADFD9] bg-white text-[#4A3F3D] hover:bg-[#EFE7E2] gap-1"
            @click="undoLastClear"
          >
            <RotateCcw class="w-3 h-3" />
            <span>撤销上次清理</span>
          </Button>
          <Button
            variant="secondary"
            size="xs"
            class="h-6 text-xs font-semibold text-[#B84A5A] bg-[#F9D6DB]/40 hover:bg-[#F9D6DB] gap-1"
            :disabled="clearing || clearTargets.length === 0 || Boolean(regexInfo.error)"
            @click="clearTombstones"
          >
            <Trash2 class="w-3 h-3" />
            <span>清理 {{ clearTargets.length }} 座墓碑</span>
          </Button>
        </div>
      </CardHeader>

      <CardContent class="p-3 pt-0 flex flex-col gap-3">
        <div
          v-if="scanning"
          class="p-6 rounded-xl bg-[#FFF7F2] border border-[#EADFD9] flex items-center justify-center gap-2 text-xs text-[#8E807C]"
        >
          <Loader2 class="w-4 h-4 animate-spin text-[#739CBF]" />
          <span>正在扫描全图墓碑...</span>
        </div>

        <div
          v-else-if="scanError"
          class="p-6 rounded-xl bg-[#FFF7F2] border border-[#EADFD9] flex flex-col items-center gap-2 text-center text-xs text-[#8E807C]"
        >
          <span class="text-[#B84A5A]">{{ scanError }}</span>
          <Button
            variant="outline"
            size="xs"
            class="h-6 text-xs border-[#EADFD9] bg-white text-[#4A3F3D] hover:bg-[#EFE7E2]"
            @click="runScan"
          >
            重试扫描
          </Button>
        </div>

        <template v-else-if="scanResult">
          <div class="p-3 rounded-xl bg-[#FFF7F2] border border-[#EADFD9]/80 flex flex-col gap-2">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="text-[11px] font-bold text-[#8E807C]">墓碑概览</span>
              <span class="text-[10px] text-[#8E807C]">
                普通标牌 / 广播盒 {{ scanResult.nonTombstoneSignsCount }} 个（不受影响）
              </span>
            </div>
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div
                class="px-2.5 py-2 rounded-lg bg-white border border-[#EADFD9] flex items-center justify-between gap-2"
              >
                <span class="text-[11px] text-[#8E807C]">全图墓碑</span>
                <span class="font-mono text-xs font-bold text-[#4A3F3D]">{{ scanResult.tombstones.length }}</span>
              </div>
              <div
                class="px-2.5 py-2 rounded-lg bg-white border border-[#EADFD9] flex items-center justify-between gap-2"
              >
                <span class="text-[11px] text-[#8E807C]">待清理</span>
                <span class="font-mono text-xs font-bold text-[#B84A5A]">{{ clearTargets.length }}</span>
              </div>
              <div
                class="px-2.5 py-2 rounded-lg bg-white border border-[#EADFD9] flex items-center justify-between gap-2"
              >
                <span class="text-[11px] text-[#8E807C]">正则排除</span>
                <span class="font-mono text-xs font-bold text-[#2F658D]">{{ regexExcludedCount }}</span>
              </div>
              <div
                class="px-2.5 py-2 rounded-lg bg-white border border-[#EADFD9] flex items-center justify-between gap-2"
              >
                <span class="text-[11px] text-[#8E807C]">非死亡保留</span>
                <span class="font-mono text-xs font-bold text-[#4A3F3D]">{{ nonDeathKeptCount }}</span>
              </div>
            </div>
          </div>

          <div class="p-3 rounded-xl bg-[#FFF7F2] border border-[#EADFD9]/80 flex flex-col gap-2.5 text-xs">
            <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
              <div class="flex flex-col gap-1.5">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <span class="font-semibold text-[#4A3F3D]">排除正则（命中则保留）</span>
                  <label class="inline-flex items-center gap-1.5 text-[11px] text-[#5E504D] cursor-pointer select-none">
                    <Switch
                      :checked="ignoreCase"
                      @update:checked="(val: boolean) => (ignoreCase = val)"
                    />
                    <span>忽略大小写</span>
                  </label>
                </div>
                <Input
                  v-model="excludePattern"
                  type="text"
                  placeholder="例如：月球领主|玩家名"
                  class="h-8 text-xs font-mono bg-white border-[#EADFD9] text-[#4A3F3D]"
                />
                <span v-if="regexInfo.error" class="text-[11px] text-[#B84A5A] font-medium">
                  正则语法错误：{{ regexInfo.error }}
                </span>
              </div>

              <div
                class="p-2 rounded-lg bg-white border border-[#EADFD9] flex items-center justify-between gap-2 self-start w-full"
              >
                <span class="text-[11px] font-semibold text-[#4A3F3D]">
                  同时清理空白 / 自定义文字墓碑
                </span>
                <Switch
                  :checked="includeNonDeath"
                  @update:checked="(val: boolean) => (includeNonDeath = val)"
                />
              </div>
            </div>
          </div>

          <div class="flex flex-col gap-2">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="text-[11px] font-bold text-[#8E807C]">墓碑明细</span>
              <div class="flex items-center gap-1">
                <button
                  v-for="tab in ([
                    { id: 'all', label: `全部 (${evaluations.length})` },
                    { id: 'clear', label: `将清理 (${clearTargets.length})` },
                    { id: 'kept', label: `保留 (${evaluations.length - clearTargets.length})` },
                  ] as const)"
                  :key="tab.id"
                  type="button"
                  :class="[
                    'h-5 text-[10px] px-1.5 rounded border transition-colors cursor-pointer',
                    listFilter === tab.id
                      ? 'bg-[#EEF4F9] text-[#2F658D] border-[#C4D6E5] font-bold'
                      : 'bg-white text-[#4A3F3D] border-[#EADFD9] hover:bg-[#EFE7E2]',
                  ]"
                  @click="listFilter = tab.id"
                >
                  {{ tab.label }}
                </button>
              </div>
            </div>

            <div
              v-if="visibleEvaluations.length === 0"
              class="p-6 rounded-xl bg-[#FFF7F2] border border-[#EADFD9] text-center text-xs text-[#8E807C]"
            >
              {{ scanResult.tombstones.length === 0 ? '该地图当前没有墓碑物块' : '当前筛选分组下无墓碑' }}
            </div>

            <div
              v-else
              class="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-[360px] overflow-y-auto pr-0.5"
            >
              <div
                v-for="ev in visibleEvaluations"
                :key="ev.item.key"
                class="p-2.5 rounded-xl bg-[#FFF7F2] border border-[#EADFD9]/80 flex flex-col gap-1.5 text-xs"
              >
                <div class="flex items-center justify-between gap-2 text-[11px]">
                  <span class="font-bold text-[#4A3F3D] truncate">{{ ev.item.styleName }}</span>
                  <span class="font-mono text-[#2F658D] shrink-0">({{ ev.item.x }}, {{ ev.item.y }})</span>
                </div>
                <p class="text-[11px] text-[#5E504D] whitespace-pre-wrap break-words min-h-[1rem]">
                  {{ ev.item.text.trim() ? ev.item.text : '（无刻字）' }}
                </p>
                <span
                  :class="[
                    'self-start text-[10px] px-1.5 py-0.5 rounded-md border font-semibold',
                    reasonBadge(ev.reason).cls,
                  ]"
                >
                  {{ reasonBadge(ev.reason).label }}
                </span>
              </div>
            </div>
          </div>
        </template>
      </CardContent>
    </Card>

    <WorldMapExportPanel v-else-if="activeSubTab === 'worldmap'" :standalone="standalone" />
  </div>
</template>
