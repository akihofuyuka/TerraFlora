<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { Check, Loader2, Radar, RotateCcw, Sparkles, Trash2 } from 'lucide-vue-next';
import { openInteractiveWorldMap } from './worldMapModal';
import {
  applyWorldTileEditWithUndo,
  showToast,
  store,
  undoWorldTileEdit,
} from '@/store';
import type { WldSign } from '@/core/wldSections';
import {
  compileExcludeRegex,
  evaluateTombstoneClearPlan,
  filterSignsAfterTombstoneClear,
  purifyWorldTilesSection,
  removeTombstonesFromTilesSection,
  scanWorldInfection,
  scanWorldTombstones,
  type InfectionBiome,
  type TombstoneClearEvaluation,
  type TombstoneScanResult,
  type WorldInfectionScanResult,
} from '@/core/wldTileTools';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import GuideIcon from '@/components/guide/GuideIcon.vue';
import WorldMapPreviewPanel from './WorldMapPreviewPanel.vue';

defineProps<{
  standalone?: boolean;
}>();

const worldFile = computed(() => store.worldFile);
const worldData = computed(() => store.worldData);

type ToolsSubTab = 'tombstones' | 'purify' | 'radar';
const activeSubTab = ref<ToolsSubTab>('tombstones');

const excludePattern = ref('');
const ignoreCase = ref(true);
const includeDeath = ref(true);
const includeNonDeath = ref(false);
const listFilter = ref<'all' | 'clear' | 'kept'>('all');

const scanning = ref(false);
const clearing = ref(false);
const scanError = ref<string | null>(null);
const scanResult = ref<TombstoneScanResult | null>(null);

// 全图净化状态
const purifyBiomes = ref<Record<InfectionBiome, boolean>>({
  corruption: true,
  crimson: true,
  hallow: true,
});
const infectionScanning = ref(false);
const purifying = ref(false);
const infectionError = ref<string | null>(null);
const infectionResult = ref<WorldInfectionScanResult | null>(null);

const totalInfectedItems = computed(() => {
  const res = infectionResult.value;
  if (!res) return null;
  return (
    res.corruption.tiles +
    res.corruption.walls +
    res.crimson.tiles +
    res.crimson.walls +
    res.hallow.tiles +
    res.hallow.walls
  );
});

const subTabs = computed<Array<{ id: ToolsSubTab; label: string; itemId: number }>>(() => [
  {
    id: 'tombstones',
    label: `墓碑清理 (${scanResult.value?.tombstones.length ?? 0})`,
    itemId: 321,
  },
  {
    id: 'purify',
    label:
      totalInfectedItems.value !== null
        ? `全图净化 (${totalInfectedItems.value.toLocaleString()})`
        : '全图净化',
    itemId: 780,
  },
  {
    id: 'radar',
    label: '图格搜索',
    itemId: 3102,
  },
]);

const hasTombstoneUndo = computed(() => store.worldTileUndo?.kind === 'tombstones');
const hasPurifyUndo = computed(() => store.worldTileUndo?.kind === 'purify');

let scanToken = 0;
let infectionToken = 0;
let cachedInfection: {
  file: File | null;
  revision: number;
  result: WorldInfectionScanResult;
} | null = null;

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
  const file = worldFile.value;
  if (!w || !w.canEditProperties || !w.props || w.sectionPointers.length < 3) {
    ++scanToken;
    scanResult.value = null;
    scanning.value = false;
    return;
  }
  const token = ++scanToken;
  scanning.value = true;
  scanError.value = null;
  try {
    const sec1 = await getCurrentSection1Bytes();
    if (token !== scanToken || !sec1 || worldFile.value !== file || worldData.value !== w) return;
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
    includeDeath: includeDeath.value,
    includeNonDeath: includeNonDeath.value,
    excludeRegex: regexInfo.value.regex,
  });
});

const clearTargets = computed(() => evaluations.value.filter((ev) => ev.willClear));
const deathTombstoneCount = computed(
  () => scanResult.value?.tombstones.filter((t) => t.isDeathMessage).length ?? 0
);
const nonDeathTombstoneCount = computed(
  () => (scanResult.value?.tombstones.length ?? 0) - deathTombstoneCount.value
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
  const startFile = worldFile.value;
  const startRev = store.worldTilesRevision;
  if (!w || !w.props || regexInfo.value.error || clearTargets.value.length === 0) return;
  const targetKeys = new Set(clearTargets.value.map((ev) => ev.item.key));
  clearing.value = true;
  try {
    const sec1 = await getCurrentSection1Bytes();
    if (
      !sec1 ||
      worldFile.value !== startFile ||
      worldData.value !== w ||
      store.worldTilesRevision !== startRev
    ) {
      return;
    }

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

    const prevTiles = store.worldModifiedTiles;
    const prevSigns = w.signs.map((s) => ({ ...s }));
    const prevModified = store.worldModified;
    const removedSigns = prevSigns.filter((s) => targetKeys.has(`${s.x},${s.y}`));

    const signRes = filterSignsAfterTombstoneClear(w.signs, targetKeys);
    w.signs = signRes.signs;
    applyWorldTileEditWithUndo(res.bytes, {
      kind: 'tombstones',
      prevTiles,
      prevSigns,
      removedSigns,
      prevModified,
      count: targetKeys.size,
    });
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
  const snap = undoWorldTileEdit();
  if (!snap || snap.kind !== 'tombstones') return;
  showToast(`已撤销上次清理（恢复 ${snap.count} 座墓碑）`);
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
    case 'custom_kept':
      return {
        label: '保留',
        cls: 'bg-[#FFF7F2] text-[#8E807C] border-[#EADFD9]',
      };
  }
}

watch(
  () => [worldFile.value, store.worldTilesRevision],
  () => {
    runScan();
    if (activeSubTab.value === 'purify') {
      runInfectionScan();
    } else {
      infectionResult.value = null;
    }
  }
);

watch(activeSubTab, (tab) => {
  if (tab === 'purify') {
    runInfectionScan();
  }
});

watch(worldFile, () => {
  infectionResult.value = null;
  cachedInfection = null;
});

async function runInfectionScan() {
  const w = worldData.value;
  const file = worldFile.value;
  if (!w || !w.canEditProperties || !w.props || w.sectionPointers.length < 3) {
    ++infectionToken;
    infectionResult.value = null;
    infectionScanning.value = false;
    return;
  }
  const rev = store.worldTilesRevision;
  if (cachedInfection && cachedInfection.file === file && cachedInfection.revision === rev) {
    ++infectionToken;
    infectionResult.value = cachedInfection.result;
    infectionError.value = null;
    infectionScanning.value = false;
    return;
  }

  const token = ++infectionToken;
  infectionScanning.value = true;
  infectionError.value = null;
  try {
    const sec1 = await getCurrentSection1Bytes();
    if (token !== infectionToken || !sec1 || worldFile.value !== file || worldData.value !== w) {
      return;
    }
    const res = scanWorldInfection(sec1, w.rawTileFrameImportant);
    cachedInfection = { file: file ?? null, revision: rev, result: res };
    infectionResult.value = res;
  } catch (err: any) {
    if (token === infectionToken) {
      infectionError.value = err?.message || '扫描感染图格失败';
    }
  } finally {
    if (token === infectionToken) {
      infectionScanning.value = false;
    }
  }
}

const BIOME_CARDS: ReadonlyArray<{
  id: InfectionBiome;
  label: string;
  itemId: number;
  accentCls: string;
}> = [
  { id: 'corruption', label: '腐化', itemId: 59, accentCls: 'text-[#6A4C93]' },
  { id: 'crimson', label: '猩红', itemId: 2171, accentCls: 'text-[#B84A5A]' },
  { id: 'hallow', label: '神圣', itemId: 369, accentCls: 'text-[#2F658D]' },
];

const selectedPurifyTargets = computed(() => {
  const res = infectionResult.value;
  if (!res) return { tiles: 0, walls: 0, total: 0 };
  let tiles = 0;
  let walls = 0;
  for (const b of ['corruption', 'crimson', 'hallow'] as const) {
    if (purifyBiomes.value[b]) {
      tiles += res[b].tiles;
      walls += res[b].walls;
    }
  }
  return { tiles, walls, total: tiles + walls };
});

async function purifyWorld() {
  const w = worldData.value;
  const startFile = worldFile.value;
  const startRev = store.worldTilesRevision;
  if (!w || !w.props || selectedPurifyTargets.value.total === 0) return;
  const opts = {
    corruption: purifyBiomes.value.corruption,
    crimson: purifyBiomes.value.crimson,
    hallow: purifyBiomes.value.hallow,
  };
  purifying.value = true;
  try {
    const sec1 = await getCurrentSection1Bytes();
    if (
      !sec1 ||
      worldFile.value !== startFile ||
      worldData.value !== w ||
      store.worldTilesRevision !== startRev
    ) {
      return;
    }

    const res = purifyWorldTilesSection(sec1, w.rawTileFrameImportant, opts);
    if (!res.modified) {
      showToast('未发现需要净化的感染图格或背景墙');
      return;
    }

    const totalChanged = res.tilesConverted + res.tilesCleared + res.wallsConverted;
    applyWorldTileEditWithUndo(res.bytes, {
      kind: 'purify',
      prevTiles: store.worldModifiedTiles,
      prevModified: store.worldModified,
      count: totalChanged,
    });
    const parts: string[] = [];
    if (res.tilesConverted > 0) parts.push(`转换 ${res.tilesConverted.toLocaleString()} 格方块`);
    if (res.tilesCleared > 0) parts.push(`清除 ${res.tilesCleared.toLocaleString()} 格荆棘/藤蔓/杂草`);
    if (res.wallsConverted > 0) parts.push(`净化 ${res.wallsConverted.toLocaleString()} 格背景墙`);
    showToast(`全图净化完成（${parts.join('，')}）`, 4000);
  } catch (err: any) {
    showToast(`全图净化失败：${err?.message || '未知错误'}`);
  } finally {
    purifying.value = false;
  }
}

function undoLastPurify() {
  const snap = undoWorldTileEdit();
  if (!snap || snap.kind !== 'purify') return;
  showToast(`已撤销上次净化（恢复 ${snap.count.toLocaleString()} 处改动）`);
}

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
          <Trash2 v-if="tab.id === 'tombstones'" class="w-3.5 h-3.5 text-[#739CBF]" />
          <Sparkles v-else-if="tab.id === 'purify'" class="w-3.5 h-3.5 text-[#739CBF]" />
          <Radar v-else class="w-3.5 h-3.5 text-[#739CBF]" />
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
          <span>墓碑清理</span>
        </CardTitle>

        <div class="flex flex-wrap items-center gap-1.5">
          <span v-if="scanResult" class="text-[11px] font-mono text-[#8E807C]">
            待清理 {{ clearTargets.length }} 座
          </span>
          <Button
            v-if="hasTombstoneUndo"
            variant="outline"
            size="xs"
            class="h-6 text-xs border-[#EADFD9] bg-white text-[#4A3F3D] hover:bg-[#EFE7E2] gap-1"
            @click="undoLastClear"
          >
            <RotateCcw class="w-3 h-3" />
            <span>撤销</span>
          </Button>
          <Button
            variant="secondary"
            size="xs"
            class="h-6 text-xs font-semibold text-[#B84A5A] bg-[#F9D6DB]/40 hover:bg-[#F9D6DB] gap-1"
            :disabled="clearing || scanning || clearTargets.length === 0 || Boolean(regexInfo.error)"
            @click="clearTombstones"
          >
            <Loader2 v-if="clearing" class="w-3 h-3 animate-spin" />
            <Trash2 v-else class="w-3 h-3" />
            <span>清理</span>
          </Button>
        </div>
      </CardHeader>

      <CardContent class="p-3 pt-0 flex flex-col gap-2.5">
        <div
          v-if="scanning"
          class="p-6 rounded-xl bg-[#FFF7F2] border border-[#EADFD9] flex items-center justify-center gap-2 text-xs text-[#8E807C]"
        >
          <Loader2 class="w-4 h-4 animate-spin text-[#739CBF]" />
          <span>扫描中...</span>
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
            重试
          </Button>
        </div>

        <template v-else-if="scanResult">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              :class="[
                'flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition-colors cursor-pointer',
                includeDeath
                  ? 'bg-[#EEF4F9] border-[#739CBF]'
                  : 'bg-white border-[#EADFD9] hover:bg-[#FFF7F2]',
              ]"
              @click="includeDeath = !includeDeath"
            >
              <div class="min-w-0">
                <div class="text-xs font-bold text-[#4A3F3D]">死亡墓碑</div>
                <div class="text-[11px] font-mono text-[#5E504D]">{{ deathTombstoneCount }} 座</div>
              </div>
              <span
                :class="[
                  'w-4 h-4 rounded flex items-center justify-center shrink-0 border',
                  includeDeath
                    ? 'bg-[#739CBF] border-[#739CBF] text-white'
                    : 'bg-white border-[#DECFC8]',
                ]"
              >
                <Check v-if="includeDeath" class="w-3 h-3" />
              </span>
            </button>

            <button
              type="button"
              :class="[
                'flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition-colors cursor-pointer',
                includeNonDeath
                  ? 'bg-[#EEF4F9] border-[#739CBF]'
                  : 'bg-white border-[#EADFD9] hover:bg-[#FFF7F2]',
              ]"
              @click="includeNonDeath = !includeNonDeath"
            >
              <div class="min-w-0">
                <div class="text-xs font-bold text-[#4A3F3D]">自定义墓碑</div>
                <div class="text-[11px] font-mono text-[#5E504D]">{{ nonDeathTombstoneCount }} 座</div>
              </div>
              <span
                :class="[
                  'w-4 h-4 rounded flex items-center justify-center shrink-0 border',
                  includeNonDeath
                    ? 'bg-[#739CBF] border-[#739CBF] text-white'
                    : 'bg-white border-[#DECFC8]',
                ]"
              >
                <Check v-if="includeNonDeath" class="w-3 h-3" />
              </span>
            </button>
          </div>

          <div class="flex flex-col gap-1">
            <div class="p-2 rounded-xl bg-[#FFF7F2] border border-[#EADFD9]/80 flex flex-wrap items-center gap-2 text-xs">
              <Input
                v-model="excludePattern"
                type="text"
                placeholder="排除正则（如：月球领主|玩家名）"
                class="h-7 flex-1 min-w-[180px] text-xs font-mono bg-white border-[#EADFD9] text-[#4A3F3D]"
              />
              <button
                type="button"
                :class="[
                  'h-7 px-2 rounded-lg text-[11px] border inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0',
                  ignoreCase
                    ? 'bg-[#EEF4F9] text-[#2F658D] border-[#C4D6E5] font-semibold'
                    : 'bg-white text-[#5E504D] border-[#EADFD9] hover:bg-[#EFE7E2]',
                ]"
                @click="ignoreCase = !ignoreCase"
              >
                <span
                  :class="[
                    'w-3.5 h-3.5 rounded flex items-center justify-center border',
                    ignoreCase
                      ? 'bg-[#739CBF] border-[#739CBF] text-white'
                      : 'bg-white border-[#DECFC8]',
                  ]"
                >
                  <Check v-if="ignoreCase" class="w-2.5 h-2.5" />
                </span>
                <span>忽略大小写</span>
              </button>
              <div class="flex items-center gap-1 shrink-0">
                <button
                  v-for="tab in ([
                    { id: 'all', label: `全部 (${evaluations.length})` },
                    { id: 'clear', label: `将清理 (${clearTargets.length})` },
                    { id: 'kept', label: `保留 (${evaluations.length - clearTargets.length})` },
                  ] as const)"
                  :key="tab.id"
                  type="button"
                  :class="[
                    'h-7 px-2 rounded-lg text-[11px] border transition-colors cursor-pointer whitespace-nowrap',
                    listFilter === tab.id
                      ? 'bg-[#EEF4F9] text-[#2F658D] border-[#C4D6E5] font-bold'
                      : 'bg-white text-[#4A3F3D] font-semibold border-[#EADFD9] hover:bg-[#EFE7E2]',
                  ]"
                  @click="listFilter = tab.id"
                >
                  {{ tab.label }}
                </button>
              </div>
            </div>
            <span v-if="regexInfo.error" class="text-[11px] text-[#B84A5A] font-medium px-1">
              正则错误：{{ regexInfo.error }}
            </span>
          </div>

          <div
            v-if="visibleEvaluations.length === 0"
            class="p-6 rounded-xl bg-[#FFF7F2] border border-[#EADFD9] text-center text-xs text-[#8E807C]"
          >
            {{ scanResult.tombstones.length === 0 ? '暂无墓碑' : '当前筛选下无记录' }}
          </div>

          <div
            v-else
            class="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-[360px] overflow-y-auto pr-0.5"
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
        </template>
      </CardContent>
    </Card>

    <Card v-else-if="activeSubTab === 'purify'" class="bg-white border-[#EADFD9] shadow-sm">
      <CardHeader class="p-3 pb-2 flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle class="text-xs font-bold text-[#4A3F3D] flex items-center gap-1.5">
          <GuideIcon :item-id="780" :size="14" :standalone="standalone">
            <Sparkles class="w-3.5 h-3.5 text-[#739CBF]" />
          </GuideIcon>
          <span>全图净化</span>
        </CardTitle>

        <div class="flex flex-wrap items-center gap-1.5">
          <span v-if="infectionResult" class="text-[11px] font-mono text-[#8E807C]">
            待净化 {{ selectedPurifyTargets.total.toLocaleString() }} 格
          </span>
          <Button
            v-if="hasPurifyUndo"
            variant="outline"
            size="xs"
            class="h-6 text-xs border-[#EADFD9] bg-white text-[#4A3F3D] hover:bg-[#EFE7E2] gap-1"
            @click="undoLastPurify"
          >
            <RotateCcw class="w-3 h-3" />
            <span>撤销</span>
          </Button>
          <Button
            variant="secondary"
            size="xs"
            class="h-6 text-xs font-semibold bg-[#EEF4F9] text-[#2F658D] border border-[#C4D6E5] hover:bg-[#DCE8F3] gap-1"
            :disabled="purifying || infectionScanning || selectedPurifyTargets.total === 0"
            @click="purifyWorld"
          >
            <Loader2 v-if="purifying" class="w-3 h-3 animate-spin" />
            <Sparkles v-else class="w-3 h-3" />
            <span>净化</span>
          </Button>
        </div>
      </CardHeader>

      <CardContent class="p-3 pt-0 flex flex-col gap-2.5">
        <div
          v-if="infectionScanning"
          class="p-6 rounded-xl bg-[#FFF7F2] border border-[#EADFD9] flex items-center justify-center gap-2 text-xs text-[#8E807C]"
        >
          <Loader2 class="w-4 h-4 animate-spin text-[#739CBF]" />
          <span>扫描中...</span>
        </div>

        <div
          v-else-if="infectionError"
          class="p-6 rounded-xl bg-[#FFF7F2] border border-[#EADFD9] flex flex-col items-center gap-2 text-center text-xs text-[#8E807C]"
        >
          <span class="text-[#B84A5A]">{{ infectionError }}</span>
          <Button
            variant="outline"
            size="xs"
            class="h-6 text-xs border-[#EADFD9] bg-white text-[#4A3F3D] hover:bg-[#EFE7E2]"
            @click="runInfectionScan"
          >
            重试
          </Button>
        </div>

        <div v-else-if="infectionResult" class="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <button
            v-for="b in BIOME_CARDS"
            :key="b.id"
            type="button"
            :disabled="purifying"
            :class="[
              'flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed',
              purifyBiomes[b.id]
                ? 'bg-[#EEF4F9] border-[#739CBF]'
                : 'bg-white border-[#EADFD9] hover:bg-[#FFF7F2]',
            ]"
            @click="purifyBiomes[b.id] = !purifyBiomes[b.id]"
          >
            <div class="min-w-0 flex flex-col gap-1">
              <div class="flex items-center gap-1.5 min-w-0">
                <GuideIcon :item-id="b.itemId" :size="16" :standalone="standalone" />
                <span :class="['text-xs font-bold', b.accentCls]">{{ b.label }}</span>
              </div>
              <div class="text-[11px] font-mono text-[#5E504D] flex items-center gap-1.5 flex-wrap">
                <span>方块 {{ infectionResult[b.id].tiles.toLocaleString() }} · 墙 {{ infectionResult[b.id].walls.toLocaleString() }}</span>
                <span
                  v-if="infectionResult[b.id].tiles > 0"
                  role="button"
                  tabindex="0"
                  class="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-white hover:bg-[#EEF4F9] border border-[#EADFD9] text-[10px] font-sans font-semibold text-[#2F658D] transition-colors cursor-pointer"
                  title="在交互雷达中定位残留方块坐标"
                  @click.stop="openInteractiveWorldMap({ radarPresetId: b.id })"
                  @keydown.enter.stop.prevent="openInteractiveWorldMap({ radarPresetId: b.id })"
                >
                  <Radar class="w-2.5 h-2.5 text-[#739CBF]" />
                  <span>雷达定位</span>
                </span>
              </div>
            </div>
            <span
              :class="[
                'w-4 h-4 rounded flex items-center justify-center shrink-0 border',
                purifyBiomes[b.id]
                  ? 'bg-[#739CBF] border-[#739CBF] text-white'
                  : 'bg-white border-[#DECFC8]',
              ]"
            >
              <Check v-if="purifyBiomes[b.id]" class="w-3 h-3" />
            </span>
          </button>
        </div>
      </CardContent>
    </Card>

    <WorldMapPreviewPanel
      v-else-if="activeSubTab === 'radar'"
      :standalone="standalone"
      title="图格搜索"
    />
  </div>
</template>
