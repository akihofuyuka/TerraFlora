<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { Crosshair, Eye, EyeOff, Loader2, Radar, Search, X } from 'lucide-vue-next';
import {
  getDepthLayerKey,
  LIQUID_COUNT,
  type WldMapPalette,
} from '@/core/wldMapRenderer';
import {
  RADAR_PRESETS,
  RADAR_SPECIAL_TARGETS,
  type RadarCluster,
  type RadarPresetDef,
  type RadarTargetSpec,
  type WldRadarScanResult,
} from '@/core/wldRadar';
import { INFECTED_TILE_RULES } from '@/core/wldTileTools';
import { Button } from '@/components/ui/button';
import GuideIcon from '@/components/guide/GuideIcon.vue';

export interface ActiveRadarQuery {
  id: string;
  label: string;
  color: string;
  bucketSize: number;
  target: RadarTargetSpec;
}

const { t, locale } = useI18n();

const props = defineProps<{
  palette: WldMapPalette | null;
  tileCounts: Uint32Array | null;
  liquidCounts: Uint32Array | null;
  wallCounts: Uint32Array | null;
  worldHeight: number;
  surfaceLayer: number;
  rockLayer: number;
  spawnX: number;
  spawnY: number;
  scanning: boolean;
  activeQuery: ActiveRadarQuery | null;
  result: WldRadarScanResult | null;
  activeClusterIndex: number;
  showMask: boolean;
  dimTerrain: boolean;
}>();

const emit = defineEmits<{
  (e: 'run-query', query: ActiveRadarQuery): void;
  (e: 'clear'): void;
  (e: 'focus-cluster', index: number, cluster: RadarCluster): void;
  (e: 'update:showMask', val: boolean): void;
  (e: 'update:dimTerrain', val: boolean): void;
}>();

const searchText = ref('');
const dropdownOpen = ref(false);
const onlyExisting = ref(true);

function rgbToCss(rgb: number): string {
  if (!rgb) return '#94A3B8';
  return `#${rgb.toString(16).padStart(6, '0')}`;
}

const radarPresets = computed(() =>
  RADAR_PRESETS.map((preset) => ({
    ...preset,
    label: t(`world.radar.presets.${preset.id}`),
  }))
);

function getPresetCount(preset: RadarPresetDef): number | null {
  const tc = props.tileCounts;
  const lc = props.liquidCounts;
  if (!tc || !lc) return null;
  const spec = preset.target;
  if (spec.kind === 'liquid') {
    return lc[spec.liquidIndex] ?? 0;
  }
  if (spec.kind === 'tile') {
    // 带 frameMatcher（如附魔剑冢）无法直接从 tileCounts 精确得知，返回 null 让用户点击扫描
    if (spec.frameMatcher) return null;
    let sum = 0;
    for (const id of spec.tileIds) {
      if (id < tc.length) sum += tc[id];
    }
    return sum;
  }
  if (spec.kind === 'infection') {
    let sum = 0;
    for (const [id, rule] of INFECTED_TILE_RULES.entries()) {
      if (spec.biome === rule.biome || (spec.biome === 'allEvil' && (rule.biome === 'corruption' || rule.biome === 'crimson'))) {
        if (id < tc.length) sum += tc[id];
      }
    }
    return sum;
  }
  return null;
}

interface SearchCandidate {
  key: string;
  label: string;
  subLabel: string;
  count: number;
  color: string;
  query: ActiveRadarQuery;
}

const allCandidates = computed<SearchCandidate[]>(() => {
  const pal = props.palette;
  const tc = props.tileCounts;
  const lc = props.liquidCounts;
  const wc = props.wallCounts;
  if (!pal) return [];

  const list: SearchCandidate[] = [];

  // 0. 复合特殊目标（附魔剑冢、腐化/猩红/神圣集合），通过搜索即可调用，不占快捷栏位
  for (const sp of RADAR_SPECIAL_TARGETS) {
    const cnt = getPresetCount(sp);
    list.push({
      key: `special-${sp.id}`,
      label: t(`world.radar.special.${sp.id}`),
      subLabel: sp.id === 'swordShrine' ? 'Tile #187 / #706' : t('world.radar.biomeGroupSub'),
      count: cnt ?? 1,
      color: sp.color,
      query: {
        id: sp.id,
        label: t(`world.radar.specialShort.${sp.id}`),
        color: sp.color,
        bucketSize: sp.bucketSize,
        target: sp.target,
      },
    });
  }

  // 1. 四种液体
  for (let i = 0; i < LIQUID_COUNT; i++) {
    const count = lc ? (lc[i] ?? 0) : 0;
    const color = i === 3 ? '#E879F9' : rgbToCss(pal.l[i]);
    const liqName = t(`world.map.liquids.${i}`);
    list.push({
      key: `liq-${i}`,
      label: t('world.radar.liquidLabel', { name: liqName }),
      subLabel: `liquid #${i}`,
      count,
      color,
      query: {
        id: `custom-liq-${i}`,
        label: liqName,
        color,
        bucketSize: 24,
        target: { kind: 'liquid', liquidIndex: i as 0 | 1 | 2 | 3 },
      },
    });
  }

  // 2. 全量物块（合并 palette.tn 与本图真实存在的 TileID）
  const maxTile = Math.max(pal.t.length, tc ? tc.length : 0);
  for (let id = 0; id < maxTile; id++) {
    const name = pal.tn[String(id)];
    const count = tc && id < tc.length ? tc[id] : 0;
    if (!name && count === 0) continue;
    const displayName = name || t('world.radar.tileFallback', { id });
    const color = rgbToCss(id < pal.t.length ? pal.t[id] : 0) || '#38BDF8';
    list.push({
      key: `tile-${id}`,
      label: displayName,
      subLabel: `Tile #${id}`,
      count,
      color: color === '#000000' ? '#38BDF8' : color,
      query: {
        id: `custom-tile-${id}`,
        label: `${displayName} (#${id})`,
        color: '#22D3EE',
        bucketSize: count > 5000 ? 24 : 12,
        target: { kind: 'tile', tileIds: [id] },
      },
    });
  }

  // 3. 本图存在的背景墙（供按 ID/关键词“墙”检索）
  if (wc) {
    for (let wid = 1; wid < wc.length; wid++) {
      const count = wc[wid];
      if (count <= 0) continue;
      const color = rgbToCss(wid < pal.w.length ? pal.w[wid] : 0);
      const wallLabel = t('world.radar.wallFallback', { id: wid });
      list.push({
        key: `wall-${wid}`,
        label: wallLabel,
        subLabel: `Wall #${wid}`,
        count,
        color,
        query: {
          id: `custom-wall-${wid}`,
          label: wallLabel,
          color: '#FBBF24',
          bucketSize: 24,
          target: { kind: 'wall', wallIds: [wid] },
        },
      });
    }
  }

  return list;
});

const filteredCandidates = computed<SearchCandidate[]>(() => {
  const q = searchText.value.trim().toLowerCase();
  const numMatch = q.match(/^#?(\d+)$/);
  const exactNum = numMatch ? Number(numMatch[1]) : null;

  const out: Array<{ item: SearchCandidate; score: number }> = [];
  for (const item of allCandidates.value) {
    if (onlyExisting.value && item.count <= 0 && !q) continue;
    if (onlyExisting.value && item.count <= 0 && exactNum === null) continue;

    if (!q) {
      // 未输入关键词时：优先展示本图有代表性的中低数量稀有物块，避免前几名全是土块石块
      const isRare = item.count > 0 && item.count <= 8000;
      out.push({ item, score: isRare ? 10000 - item.count : -item.count });
      continue;
    }

    const labelLo = item.label.toLowerCase();
    const subLo = item.subLabel.toLowerCase();
    let score = 0;
    if (exactNum !== null && subLo === `tile #${exactNum}`) {
      score = 1000;
    } else if (labelLo === q) {
      score = 900;
    } else if (labelLo.startsWith(q)) {
      score = 700;
    } else if (labelLo.includes(q)) {
      score = 500;
    } else if (subLo.includes(q)) {
      score = 350;
    } else {
      continue;
    }
    if (item.count > 0) score += 100;
    out.push({ item, score });
  }

  out.sort((a, b) => b.score - a.score || b.item.count - a.item.count);
  return out.slice(0, 60).map((x) => x.item);
});

function triggerPreset(preset: RadarPresetDef) {
  emit('run-query', {
    id: preset.id,
    label: preset.label,
    color: preset.color,
    bucketSize: preset.bucketSize,
    target: preset.target,
  });
}

function selectCandidate(item: SearchCandidate) {
  dropdownOpen.value = false;
  searchText.value = item.label;
  emit('run-query', item.query);
}

function handleSearchEnter() {
  if (filteredCandidates.value.length > 0) {
    selectCandidate(filteredCandidates.value[0]);
  }
}

const compactNumberFormatter = computed(
  () => new Intl.NumberFormat(locale.value, { notation: 'compact', maximumFractionDigits: 1 })
);

function formatCompactCount(n: number): string {
  return compactNumberFormatter.value.format(n);
}

function formatDistanceFromSpawn(c: RadarCluster): string {
  const d = Math.round(Math.hypot(c.x - props.spawnX, c.y - props.spawnY));
  return t('world.radar.distanceTiles', { distance: d });
}

function getClusterDepth(c: RadarCluster): string {
  return t(`world.map.depth.${getDepthLayerKey(c.y, props.worldHeight, props.surfaceLayer, props.rockLayer)}`);
}

function handleBlur() {
  // 延迟关闭以便点击下拉项生效
  setTimeout(() => {
    dropdownOpen.value = false;
  }, 150);
}
</script>

<template>
  <div class="rounded-xl bg-background border border-border p-2.5 flex flex-col gap-2">
    <!-- 第一行：搜索框 + 精简快捷芯片（微光湖 / 世纪之花球茎）+ 清除按钮 -->
    <div class="flex flex-wrap items-center gap-1.5">
      <div class="flex items-center gap-1.5 text-xs font-bold text-foreground shrink-0 mr-0.5">
        <Radar class="w-3.5 h-3.5 text-primary" />
        <span>{{ t('world.radar.title') }}</span>
      </div>

      <div class="relative flex-1 min-w-[200px]">
        <Search class="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          v-model="searchText"
          type="text"
          :placeholder="t('world.radar.searchPlaceholder')"
          class="w-full h-7 pl-8 pr-7 text-xs rounded-lg border border-border bg-card text-foreground placeholder:text-muted-foreground/80 outline-none focus:border-primary"
          @focus="dropdownOpen = true"
          @blur="handleBlur"
          @keydown.enter.prevent="handleSearchEnter"
        />
        <button
          v-if="searchText"
          type="button"
          class="absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 rounded text-muted-foreground hover:text-foreground cursor-pointer"
          :title="t('world.radar.clearSearch')"
          @mousedown.prevent="searchText = ''"
        >
          <X class="w-3.5 h-3.5" />
        </button>

        <!-- 搜索候选下拉面板 -->
        <div
          v-if="dropdownOpen && palette"
          class="absolute left-0 right-0 top-[calc(100%+4px)] z-40 rounded-xl bg-card border border-border shadow-xl overflow-hidden"
        >
          <div class="px-2.5 py-1.5 bg-background border-b border-border flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
            <span>{{ t('world.radar.dropdownHint', { count: filteredCandidates.length }) }}</span>
            <label class="inline-flex items-center gap-1 cursor-pointer select-none text-foreground">
              <input
                v-model="onlyExisting"
                type="checkbox"
                class="rounded border-border accent-primary"
                @mousedown.prevent="onlyExisting = !onlyExisting"
              />
              <span>{{ t('world.radar.onlyExisting') }}</span>
            </label>
          </div>
          <div class="max-h-[220px] overflow-y-auto divide-y divide-border/40">
            <div v-if="filteredCandidates.length === 0" class="px-3 py-4 text-center text-xs text-muted-foreground">
              {{ t('world.radar.emptySearch') }}
            </div>
            <button
              v-for="item in filteredCandidates"
              :key="item.key"
              type="button"
              class="w-full px-2.5 py-1.5 flex items-center justify-between gap-2 text-left text-xs hover:bg-info-soft transition-colors cursor-pointer"
              @mousedown.prevent="selectCandidate(item)"
            >
              <span class="flex items-center gap-2 min-w-0">
                <span
                  class="w-3 h-3 rounded-xs border border-black/15 shrink-0"
                  :style="{ backgroundColor: item.color }"
                ></span>
                <span class="font-semibold text-foreground truncate">{{ item.label }}</span>
                <span class="text-[10px] font-mono text-muted-foreground shrink-0">{{ item.subLabel }}</span>
              </span>
              <span
                :class="[
                  'text-[10px] font-mono px-1.5 py-0.5 rounded shrink-0',
                  item.count > 0
                    ? 'bg-info-soft text-info-foreground font-semibold'
                    : 'bg-[#F5F0EC] text-muted-foreground',
                ]"
              >
                {{ item.key === 'special-swordShrine' ? t('world.radar.exactScan') : item.count > 0 ? t('world.radar.tileCount', { count: item.count.toLocaleString() }) : '0' }}
              </span>
            </button>
          </div>
        </div>
      </div>

      <!-- 精简快捷按钮：微光湖 / 世纪之花球茎 -->
      <button
        v-for="preset in radarPresets"
        :key="preset.id"
        type="button"
        :class="[
          'inline-flex items-center gap-1 h-7 px-2 rounded-lg border text-[11px] whitespace-nowrap transition-colors cursor-pointer shrink-0',
          activeQuery?.id === preset.id
            ? 'bg-info-soft text-info-foreground border-primary font-bold shadow-2xs'
            : getPresetCount(preset) === 0
              ? 'bg-card/60 text-muted-foreground/75 border-border/80 hover:bg-card'
              : 'bg-card text-foreground font-medium border-border hover:bg-muted/60',
        ]"
        @click="triggerPreset(preset)"
      >
        <GuideIcon :item-id="preset.itemId" :size="13">
          <span class="w-2 h-2 rounded-full shrink-0" :style="{ backgroundColor: preset.color }"></span>
        </GuideIcon>
        <span>{{ preset.label }}</span>
        <span
          v-if="getPresetCount(preset) !== null"
          class="font-mono text-[10px] opacity-75"
        >
          {{ formatCompactCount(getPresetCount(preset)!) }}
        </span>
      </button>

      <Button
        v-if="activeQuery"
        variant="outline"
        size="xs"
        class="h-7 px-2 text-[11px] border-highlight/70 bg-secondary/35 text-danger-foreground hover:bg-secondary/60 shrink-0"
        @click="emit('clear')"
      >
        <X class="w-3 h-3 mr-0.5" />
        {{ t('world.radar.clearBtn') }}
      </Button>
    </div>

    <!-- 第三行：扫描结果摘要 + 可点击跳转的点位列表 -->
    <div
      v-if="activeQuery && (scanning || result)"
      class="pt-1.5 border-t border-border/80 flex flex-col gap-1.5"
    >
      <div class="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div class="flex flex-wrap items-center gap-1.5 min-w-0">
          <Loader2 v-if="scanning" class="w-3.5 h-3.5 animate-spin text-primary shrink-0" />
          <span
            v-else
            class="w-2.5 h-2.5 rounded-full shrink-0 ring-2 ring-black/10"
            :style="{ backgroundColor: activeQuery.color }"
          ></span>
          <span class="font-bold text-foreground truncate">{{ activeQuery.label }}</span>
          <span v-if="scanning" class="text-muted-foreground">{{ t('world.radar.scanning') }}</span>
          <template v-else-if="result">
            <span class="font-mono text-info-foreground font-semibold">
              {{ t('world.radar.matchedTiles', { count: result.totalMatches.toLocaleString() }) }}
            </span>
            <span class="text-muted-foreground">
              {{ t('world.radar.clustersSummary', { count: result.clusters.length, plus: result.clustersTruncated ? '+' : '', ms: result.scanMs }) }}
            </span>
          </template>
        </div>

        <div v-if="result && result.totalMatches > 0" class="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            :class="[
              'inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-medium cursor-pointer transition-colors',
              showMask
                ? 'bg-info-soft text-info-foreground border-info-border'
                : 'bg-card text-muted-foreground border-border',
            ]"
            @click="emit('update:showMask', !showMask)"
          >
            <Eye v-if="showMask" class="w-3 h-3" />
            <EyeOff v-else class="w-3 h-3" />
            <span>{{ t('world.radar.highlightLayer') }}</span>
          </button>
          <button
            type="button"
            :class="[
              'inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-medium cursor-pointer transition-colors',
              dimTerrain
                ? 'bg-info-soft text-info-foreground border-info-border'
                : 'bg-card text-muted-foreground border-border',
            ]"
            @click="emit('update:dimTerrain', !dimTerrain)"
          >
            <span>{{ t('world.radar.dimTerrain') }}</span>
          </button>
        </div>
      </div>

      <!-- 聚类点位快捷直达条 -->
      <div
        v-if="!scanning && result && result.clusters.length > 0"
        class="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5"
      >
        <button
          v-for="(c, idx) in result.clusters.slice(0, 60)"
          :key="`${c.x}-${c.y}-${idx}`"
          type="button"
          :class="[
            'inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] whitespace-nowrap transition-colors cursor-pointer shrink-0',
            activeClusterIndex === idx
              ? 'bg-primary text-white border-primary-hover font-bold shadow-2xs'
              : 'bg-card text-foreground border-border hover:bg-info-soft',
          ]"
          @click="emit('focus-cluster', idx, c)"
        >
          <Crosshair class="w-3 h-3 shrink-0 opacity-85" />
          <span class="font-mono">({{ c.x }}, {{ c.y }})</span>
          <span class="opacity-80">{{ getClusterDepth(c) }}</span>
          <span class="font-mono text-[10px] opacity-75">· {{ formatDistanceFromSpawn(c) }}</span>
        </button>
        <span
          v-if="result.clusters.length > 60 || result.clustersTruncated"
          class="text-[10px] text-muted-foreground whitespace-nowrap px-1 shrink-0"
        >
          {{ t('world.radar.truncatedHint', { count: Math.min(60, result.clusters.length) }) }}
        </span>
      </div>

      <div
        v-else-if="!scanning && result && result.totalMatches === 0"
        class="text-[11px] text-muted-foreground px-1"
      >
        {{ t('world.radar.noResults', { label: activeQuery.label }) }}
      </div>
    </div>
  </div>
</template>
