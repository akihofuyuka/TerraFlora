<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { Check, Loader2, Radar, RotateCcw, Sparkles, Trash2 } from 'lucide-vue-next';
import { openInteractiveWorldMap } from './worldMapModal';
import {
  applyWorldTileEditWithUndo,
  showToast,
  store,
  undoWorldTileEdit,
} from '@/store';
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
import { formatNativeError } from '@/i18n/nativeErrors';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import GuideIcon from '@/components/guide/GuideIcon.vue';
import WorldMapPreviewPanel from './WorldMapPreviewPanel.vue';
import SlidingIndicator from '@/components/ui/SlidingIndicator.vue';
import { useSlidingTabs } from '@/utils/motion';

const { t } = useI18n();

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
    label: t('world.tools.subTabs.tombstones', { count: scanResult.value?.tombstones.length ?? 0 }),
    itemId: 321,
  },
  {
    id: 'purify',
    label:
      totalInfectedItems.value !== null
        ? t('world.tools.subTabs.purifyCount', { count: totalInfectedItems.value.toLocaleString() })
        : t('world.tools.subTabs.purify'),
    itemId: 780,
  },
  {
    id: 'radar',
    label: t('world.tools.subTabs.radar'),
    itemId: 3102,
  },
]);

const {
  barRef: subTabBarRef,
  indicator: subTabIndicator,
  animClass: subTabAnimClass,
  tabAttr: subTabAttr,
} = useSlidingTabs({
  order: ['tombstones', 'purify', 'radar'] as const,
  current: () => activeSubTab.value,
  deps: [() => subTabs.value],
  mode: 'underline',
});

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
      scanError.value = err?.message || t('world.tools.tombstones.toast.scanFailed');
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
  () => scanResult.value?.tombstones.filter((item) => item.isDeathMessage).length ?? 0
);
const nonDeathTombstoneCount = computed(
  () => (scanResult.value?.tombstones.length ?? 0) - deathTombstoneCount.value
);

const tombstoneFilterTabs = computed(() => [
  { id: 'all' as const, label: t('world.tools.tombstones.filters.all', { count: evaluations.value.length }) },
  { id: 'clear' as const, label: t('world.tools.tombstones.filters.clear', { count: clearTargets.value.length }) },
  { id: 'kept' as const, label: t('world.tools.tombstones.filters.kept', { count: evaluations.value.length - clearTargets.value.length }) },
]);

function getTombstoneStyleLabel(style: number): string {
  return style >= 0 && style <= 10
    ? t(`world.tombstoneStyles.${style}`)
    : t('world.tombstoneStyles.fallback', { style });
}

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
      showToast(t('world.tools.tombstones.toast.noneToClear'));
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
      t('world.tools.tombstones.toast.cleared', {
        count: targetKeys.size,
        tiles: res.tilesCleared,
        signs: signRes.signsRemoved,
      }),
      4000
    );
  } catch (err: any) {
    showToast(
      t('world.tools.tombstones.toast.clearFailed', {
        error: err?.message || t('world.select.toast.unknownError'),
      })
    );
  } finally {
    clearing.value = false;
  }
}

function undoLastClear() {
  const snap = undoWorldTileEdit();
  if (!snap || snap.kind !== 'tombstones') return;
  showToast(t('world.tools.tombstones.toast.undone', { count: snap.count }));
}

function reasonBadge(reason: TombstoneClearEvaluation['reason']) {
  switch (reason) {
    case 'clear':
      return {
        label: t('world.tools.tombstones.badges.clear'),
        cls: 'bg-danger-soft text-danger-foreground border-danger-border',
      };
    case 'regex_excluded':
      return {
        label: t('world.tools.tombstones.badges.regexExcluded'),
        cls: 'bg-info-soft text-info-foreground border-info-border',
      };
    case 'blank_kept':
    case 'custom_kept':
      return {
        label: t('world.tools.tombstones.badges.kept'),
        cls: 'bg-background text-muted-foreground border-border',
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
      infectionError.value = err?.message || t('world.tools.purify.toast.scanFailed');
    }
  } finally {
    if (token === infectionToken) {
      infectionScanning.value = false;
    }
  }
}

const biomeCards = computed<
  ReadonlyArray<{
    id: InfectionBiome;
    label: string;
    itemId: number;
    accentCls: string;
  }>
>(() => [
  { id: 'corruption', label: t('world.tools.purify.biomes.corruption'), itemId: 59, accentCls: 'text-[#6A4C93]' },
  { id: 'crimson', label: t('world.tools.purify.biomes.crimson'), itemId: 2171, accentCls: 'text-danger-foreground' },
  { id: 'hallow', label: t('world.tools.purify.biomes.hallow'), itemId: 369, accentCls: 'text-info-foreground' },
]);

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
      showToast(t('world.tools.purify.toast.noneToPurify'));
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
    if (res.tilesConverted > 0) {
      parts.push(t('world.tools.purify.toast.partTilesConverted', { count: res.tilesConverted.toLocaleString() }));
    }
    if (res.tilesCleared > 0) {
      parts.push(t('world.tools.purify.toast.partTilesCleared', { count: res.tilesCleared.toLocaleString() }));
    }
    if (res.wallsConverted > 0) {
      parts.push(t('world.tools.purify.toast.partWallsConverted', { count: res.wallsConverted.toLocaleString() }));
    }
    showToast(
      t('world.tools.purify.toast.completed', {
        details: parts.join(t('world.tools.purify.toast.listSeparator')),
      }),
      4000
    );
  } catch (err: any) {
    showToast(
      t('world.tools.purify.toast.failed', {
        error: err?.message || t('world.select.toast.unknownError'),
      })
    );
  } finally {
    purifying.value = false;
  }
}

function undoLastPurify() {
  const snap = undoWorldTileEdit();
  if (!snap || snap.kind !== 'purify') return;
  showToast(t('world.tools.purify.toast.undone', { count: snap.count.toLocaleString() }));
}

onMounted(() => {
  runScan();
});
</script>

<template>
  <div v-if="worldData" class="flex flex-col gap-3">
    <div ref="subTabBarRef" class="relative flex items-center gap-1 shadow-[inset_0_-1px_0_0_rgb(var(--tf-border))] overflow-x-auto overflow-y-hidden no-scrollbar">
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
          <Trash2 v-if="tab.id === 'tombstones'" class="w-3.5 h-3.5 text-primary" />
          <Sparkles v-else-if="tab.id === 'purify'" class="w-3.5 h-3.5 text-primary" />
          <Radar v-else class="w-3.5 h-3.5 text-primary" />
        </GuideIcon>
        <span>{{ tab.label }}</span>
      </button>
    </div>

    <div :key="activeSubTab" :class="subTabAnimClass">
    <Card v-if="activeSubTab === 'tombstones'" class="bg-card border-border shadow-sm">
      <CardHeader class="p-3 pb-2 flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle class="text-xs font-bold text-foreground flex items-center gap-1.5">
          <GuideIcon :item-id="321" :size="14">
            <Trash2 class="w-3.5 h-3.5 text-primary" />
          </GuideIcon>
          <span>{{ t('world.tools.tombstones.title') }}</span>
        </CardTitle>

        <div class="flex flex-wrap items-center gap-1.5">
          <span v-if="scanResult" class="text-[11px] font-mono text-muted-foreground">
            {{ t('world.tools.tombstones.toClear', { count: clearTargets.length }) }}
          </span>
          <Button
            v-if="hasTombstoneUndo"
            variant="outline"
            size="xs"
            class="h-6 text-xs border-border bg-card text-foreground hover:bg-muted gap-1"
            @click="undoLastClear"
          >
            <RotateCcw class="w-3 h-3" />
            <span>{{ t('world.tools.tombstones.undo') }}</span>
          </Button>
          <Button
            variant="secondary"
            size="xs"
            class="h-6 text-xs font-semibold text-danger-foreground bg-secondary/40 hover:bg-secondary gap-1"
            :disabled="clearing || scanning || clearTargets.length === 0 || Boolean(regexInfo.error)"
            @click="clearTombstones"
          >
            <Loader2 v-if="clearing" class="w-3 h-3 animate-spin" />
            <Trash2 v-else class="w-3 h-3" />
            <span>{{ t('world.tools.tombstones.clear') }}</span>
          </Button>
        </div>
      </CardHeader>

      <CardContent class="p-3 pt-0 flex flex-col gap-2.5">
        <div
          v-if="scanning"
          class="p-6 rounded-xl bg-background border border-border flex items-center justify-center gap-2 text-xs text-muted-foreground"
        >
          <Loader2 class="w-4 h-4 animate-spin text-primary" />
          <span>{{ t('world.tools.tombstones.scanning') }}</span>
        </div>

        <div
          v-else-if="scanError"
          class="p-6 rounded-xl bg-background border border-border flex flex-col items-center gap-2 text-center text-xs text-muted-foreground"
        >
          <span class="text-danger-foreground">{{ scanError }}</span>
          <Button
            variant="outline"
            size="xs"
            class="h-6 text-xs border-border bg-card text-foreground hover:bg-muted"
            @click="runScan"
          >
            {{ t('world.tools.tombstones.retry') }}
          </Button>
        </div>

        <template v-else-if="scanResult">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              :class="[
                'flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition-colors cursor-pointer',
                includeDeath
                  ? 'bg-info-soft border-primary'
                  : 'bg-card border-border hover:bg-background',
              ]"
              @click="includeDeath = !includeDeath"
            >
              <div class="min-w-0">
                <div class="text-xs font-bold text-foreground">{{ t('world.tools.tombstones.deathTitle') }}</div>
                <div class="text-[11px] font-mono text-foreground-soft">{{ t('world.tools.tombstones.countUnit', { count: deathTombstoneCount }) }}</div>
              </div>
              <span
                :class="[
                  'w-4 h-4 rounded flex items-center justify-center shrink-0 border',
                  includeDeath
                    ? 'bg-primary border-primary text-white'
                    : 'bg-card border-border',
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
                  ? 'bg-info-soft border-primary'
                  : 'bg-card border-border hover:bg-background',
              ]"
              @click="includeNonDeath = !includeNonDeath"
            >
              <div class="min-w-0">
                <div class="text-xs font-bold text-foreground">{{ t('world.tools.tombstones.customTitle') }}</div>
                <div class="text-[11px] font-mono text-foreground-soft">{{ t('world.tools.tombstones.countUnit', { count: nonDeathTombstoneCount }) }}</div>
              </div>
              <span
                :class="[
                  'w-4 h-4 rounded flex items-center justify-center shrink-0 border',
                  includeNonDeath
                    ? 'bg-primary border-primary text-white'
                    : 'bg-card border-border',
                ]"
              >
                <Check v-if="includeNonDeath" class="w-3 h-3" />
              </span>
            </button>
          </div>

          <div class="flex flex-col gap-1">
            <div class="p-2 rounded-xl bg-background border border-border/80 flex flex-wrap items-center gap-2 text-xs">
              <Input
                v-model="excludePattern"
                type="text"
                :placeholder="t('world.tools.tombstones.excludePlaceholder')"
                class="h-7 flex-1 min-w-[180px] text-xs font-mono bg-card border-border text-foreground"
              />
              <button
                type="button"
                :class="[
                  'h-7 px-2 rounded-lg text-[11px] border inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0',
                  ignoreCase
                    ? 'bg-info-soft text-info-foreground border-info-border font-semibold'
                    : 'bg-card text-foreground-soft border-border hover:bg-muted',
                ]"
                @click="ignoreCase = !ignoreCase"
              >
                <span
                  :class="[
                    'w-3.5 h-3.5 rounded flex items-center justify-center border',
                    ignoreCase
                      ? 'bg-primary border-primary text-white'
                      : 'bg-card border-border',
                  ]"
                >
                  <Check v-if="ignoreCase" class="w-2.5 h-2.5" />
                </span>
                <span>{{ t('world.tools.tombstones.ignoreCase') }}</span>
              </button>
              <div class="flex items-center gap-1 shrink-0">
                <button
                  v-for="tab in tombstoneFilterTabs"
                  :key="tab.id"
                  type="button"
                  :class="[
                    'h-7 px-2 rounded-lg text-[11px] border transition-colors cursor-pointer whitespace-nowrap',
                    listFilter === tab.id
                      ? 'bg-info-soft text-info-foreground border-info-border font-bold'
                      : 'bg-card text-foreground font-semibold border-border hover:bg-muted',
                  ]"
                  @click="listFilter = tab.id"
                >
                  {{ tab.label }}
                </button>
              </div>
            </div>
            <span v-if="regexInfo.error" class="text-[11px] text-danger-foreground font-medium px-1">
              {{ t('world.tools.tombstones.regexError', { error: formatNativeError(regexInfo.error) }) }}
            </span>
          </div>

          <div
            v-if="visibleEvaluations.length === 0"
            class="p-6 rounded-xl bg-background border border-border text-center text-xs text-muted-foreground"
          >
            {{ scanResult.tombstones.length === 0 ? t('world.tools.tombstones.emptyWorld') : t('world.tools.tombstones.emptyFilter') }}
          </div>

          <div
            v-else
            class="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-[360px] overflow-y-auto pr-0.5"
          >
            <div
              v-for="ev in visibleEvaluations"
              :key="ev.item.key"
              class="p-2.5 rounded-xl bg-background border border-border/80 flex flex-col gap-1.5 text-xs"
            >
              <div class="flex items-center justify-between gap-2 text-[11px]">
                <span class="font-bold text-foreground truncate">{{ getTombstoneStyleLabel(ev.item.style) }}</span>
                <span class="font-mono text-info-foreground shrink-0">({{ ev.item.x }}, {{ ev.item.y }})</span>
              </div>
              <p class="text-[11px] text-foreground-soft whitespace-pre-wrap break-words min-h-[1rem]">
                {{ ev.item.text.trim() ? ev.item.text : t('world.tools.tombstones.noText') }}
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

    <Card v-else-if="activeSubTab === 'purify'" class="bg-card border-border shadow-sm">
      <CardHeader class="p-3 pb-2 flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle class="text-xs font-bold text-foreground flex items-center gap-1.5">
          <GuideIcon :item-id="780" :size="14">
            <Sparkles class="w-3.5 h-3.5 text-primary" />
          </GuideIcon>
          <span>{{ t('world.tools.purify.title') }}</span>
        </CardTitle>

        <div class="flex flex-wrap items-center gap-1.5">
          <span v-if="infectionResult" class="text-[11px] font-mono text-muted-foreground">
            {{ t('world.tools.purify.toPurify', { count: selectedPurifyTargets.total.toLocaleString() }) }}
          </span>
          <Button
            v-if="hasPurifyUndo"
            variant="outline"
            size="xs"
            class="h-6 text-xs border-border bg-card text-foreground hover:bg-muted gap-1"
            @click="undoLastPurify"
          >
            <RotateCcw class="w-3 h-3" />
            <span>{{ t('world.tools.purify.undo') }}</span>
          </Button>
          <Button
            variant="secondary"
            size="xs"
            class="h-6 text-xs font-semibold bg-info-soft text-info-foreground border border-info-border hover:bg-[#DCE8F3] gap-1"
            :disabled="purifying || infectionScanning || selectedPurifyTargets.total === 0"
            @click="purifyWorld"
          >
            <Loader2 v-if="purifying" class="w-3 h-3 animate-spin" />
            <Sparkles v-else class="w-3 h-3" />
            <span>{{ t('world.tools.purify.purifyBtn') }}</span>
          </Button>
        </div>
      </CardHeader>

      <CardContent class="p-3 pt-0 flex flex-col gap-2.5">
        <div
          v-if="infectionScanning"
          class="p-6 rounded-xl bg-background border border-border flex items-center justify-center gap-2 text-xs text-muted-foreground"
        >
          <Loader2 class="w-4 h-4 animate-spin text-primary" />
          <span>{{ t('world.tools.purify.scanning') }}</span>
        </div>

        <div
          v-else-if="infectionError"
          class="p-6 rounded-xl bg-background border border-border flex flex-col items-center gap-2 text-center text-xs text-muted-foreground"
        >
          <span class="text-danger-foreground">{{ infectionError }}</span>
          <Button
            variant="outline"
            size="xs"
            class="h-6 text-xs border-border bg-card text-foreground hover:bg-muted"
            @click="runInfectionScan"
          >
            {{ t('world.tools.purify.retry') }}
          </Button>
        </div>

        <div v-else-if="infectionResult" class="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <button
            v-for="b in biomeCards"
            :key="b.id"
            type="button"
            :disabled="purifying"
            :class="[
              'flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed',
              purifyBiomes[b.id]
                ? 'bg-info-soft border-primary'
                : 'bg-card border-border hover:bg-background',
            ]"
            @click="purifyBiomes[b.id] = !purifyBiomes[b.id]"
          >
            <div class="min-w-0 flex flex-col gap-1">
              <div class="flex items-center gap-1.5 min-w-0">
                <GuideIcon :item-id="b.itemId" :size="16" />
                <span :class="['text-xs font-bold', b.accentCls]">{{ b.label }}</span>
              </div>
              <div class="text-[11px] font-mono text-foreground-soft flex items-center gap-1.5 flex-wrap">
                <span>{{ t('world.tools.purify.stats', { tiles: infectionResult[b.id].tiles.toLocaleString(), walls: infectionResult[b.id].walls.toLocaleString() }) }}</span>
                <span
                  v-if="infectionResult[b.id].tiles > 0"
                  role="button"
                  tabindex="0"
                  class="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-card hover:bg-info-soft border border-border text-[10px] font-sans font-semibold text-info-foreground transition-colors cursor-pointer"
                  :title="t('world.tools.purify.locateTitle')"
                  @click.stop="openInteractiveWorldMap({ radarPresetId: b.id })"
                  @keydown.enter.stop.prevent="openInteractiveWorldMap({ radarPresetId: b.id })"
                >
                  <Radar class="w-2.5 h-2.5 text-primary" />
                  <span>{{ t('world.tools.purify.locateBtn') }}</span>
                </span>
              </div>
            </div>
            <span
              :class="[
                'w-4 h-4 rounded flex items-center justify-center shrink-0 border',
                purifyBiomes[b.id]
                  ? 'bg-primary border-primary text-white'
                  : 'bg-card border-border',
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
     
      :title="t('world.tools.subTabs.radar')"
    />
    </div>
  </div>
</template>
