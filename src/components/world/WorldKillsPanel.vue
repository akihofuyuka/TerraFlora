<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { Flag, Search } from 'lucide-vue-next';
import { markWorldModified, showToast, store } from '@/store';
import { useVirtualGrid } from '@/composables/useVirtualGrid';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import GuideIcon from '@/components/guide/GuideIcon.vue';

const { t } = useI18n();

const worldData = computed(() => store.worldData);
const p = computed(() => store.worldData?.props ?? null);

const searchQuery = ref('');
const filterMode = ref<'all' | 'killed' | 'claimable'>('all');
const scrollEl = ref<HTMLElement | null>(null);

const isBannerIndexed = computed(() => (worldData.value?.version ?? 0) >= 289);

const filterTabs = computed<ReadonlyArray<{ id: 'all' | 'killed' | 'claimable'; label: string }>>(() => [
  { id: 'all', label: t('world.kills.filters.all') },
  { id: 'killed', label: t('world.kills.filters.killed') },
  ...(isBannerIndexed.value ? [{ id: 'claimable' as const, label: t('world.kills.filters.claimable') }] : []),
]);

interface KillRow {
  idx: number;
  name: string;
  itemId: number;
  npcId: number;
  kills: number;
  claimable: number;
}

const bannerMetaByIndex = computed(() => {
  const map = new Map<number, { n: number; i: number; name: string }>();
  for (const b of store.worldMeta?.banners ?? []) {
    map.set(b.b, b);
  }
  return map;
});

const allRows = computed<KillRow[]>(() => {
  if (!p.value) return [];
  const rows: KillRow[] = [];
  const kc = p.value.killCount;
  const cb = p.value.claimableBanners;

  if (isBannerIndexed.value) {
    const maxLen = Math.max(kc.length, cb.length, 293);
    for (let idx = 1; idx < maxLen; idx++) {
      const meta = bannerMetaByIndex.value.get(idx);
      const kills = kc[idx] ?? 0;
      const claimable = cb[idx] ?? 0;
      if (!meta && kills === 0 && claimable === 0) continue;
      rows.push({
        idx,
        name: meta?.name ?? t('world.kills.bannerFallback', { id: idx }),
        itemId: meta?.i ?? 1615,
        npcId: meta?.n ?? 0,
        kills,
        claimable,
      });
    }
  } else {
    const npcDict = store.worldMeta?.npcs ?? {};
    for (let idx = 1; idx < kc.length; idx++) {
      const kills = kc[idx] ?? 0;
      const name = npcDict[String(idx)];
      if (!name && kills === 0) continue;
      rows.push({
        idx,
        name: name ?? t('world.kills.npcFallback', { id: idx }),
        itemId: 1615,
        npcId: idx,
        kills,
        claimable: 0,
      });
    }
  }
  return rows;
});

const filteredRows = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();
  return allRows.value.filter((row) => {
    if (filterMode.value === 'killed' && row.kills <= 0) return false;
    if (filterMode.value === 'claimable' && row.claimable <= 0) return false;
    if (!q) return true;
    return (
      row.name.toLowerCase().includes(q) ||
      String(row.idx) === q ||
      String(row.npcId) === q
    );
  });
});

const { containerHeight, totalHeight, visibleRows, onScroll, resetScroll } = useVirtualGrid(
  filteredRows,
  { rowHeight: 58, containerHeight: 440 }
);

watch([searchQuery, filterMode], () => {
  resetScroll(scrollEl.value);
});

const stats = computed(() => {
  let killedTypes = 0;
  let totalClaimable = 0;
  for (const r of allRows.value) {
    if (r.kills > 0) killedTypes++;
    totalClaimable += r.claimable;
  }
  return { total: allRows.value.length, killedTypes, totalClaimable };
});

function setKills(idx: number, raw: number) {
  if (!p.value) return;
  while (p.value.killCount.length <= idx) p.value.killCount.push(0);
  p.value.killCount[idx] = Math.max(0, Number.isFinite(raw) ? Math.trunc(raw) : 0);
  markWorldModified();
}

function setClaimable(idx: number, raw: number) {
  if (!p.value || !isBannerIndexed.value) return;
  while (p.value.claimableBanners.length <= idx) p.value.claimableBanners.push(0);
  p.value.claimableBanners[idx] = Math.max(0, Math.min(65535, Number.isFinite(raw) ? Math.trunc(raw) : 0));
  markWorldModified();
}

function ensureFiftyAll() {
  if (!p.value) return;
  for (const row of allRows.value) {
    while (p.value.killCount.length <= row.idx) p.value.killCount.push(0);
    if (p.value.killCount[row.idx] < 50) {
      p.value.killCount[row.idx] = 50;
    }
  }
  markWorldModified();
  showToast(t('world.kills.toast.set50'));
}

function clearAllKills() {
  if (!p.value) return;
  p.value.killCount = p.value.killCount.map(() => 0);
  markWorldModified();
  showToast(t('world.kills.toast.clearedKills'));
}

function addOneBannerAll() {
  if (!p.value || !isBannerIndexed.value) return;
  for (const row of allRows.value) {
    while (p.value.claimableBanners.length <= row.idx) p.value.claimableBanners.push(0);
    if (p.value.claimableBanners[row.idx] < 1) {
      p.value.claimableBanners[row.idx] = 1;
    }
  }
  markWorldModified();
  showToast(t('world.kills.toast.setBanner1'));
}

function clearAllClaimable() {
  if (!p.value) return;
  p.value.claimableBanners = p.value.claimableBanners.map(() => 0);
  markWorldModified();
  showToast(t('world.kills.toast.clearedClaimable'));
}
</script>

<template>
  <div v-if="worldData && p" class="flex flex-col gap-3">
    <div class="p-3 rounded-xl bg-background border border-border/80 flex flex-col gap-2.5">
      <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div class="flex flex-wrap items-center gap-2">
          <span class="font-semibold text-foreground flex items-center gap-1.5">
            <GuideIcon :item-id="1615" :size="14">
              <Flag class="w-3.5 h-3.5 text-primary" />
            </GuideIcon>
            <span>{{ isBannerIndexed ? t('world.kills.titleBanner') : t('world.kills.titleLegacy') }}</span>
          </span>
          <span class="px-2 py-0.5 rounded-md bg-card border border-border text-[11px] font-mono text-info-foreground">
            {{ t('world.kills.recorded', { killed: stats.killedTypes, total: stats.total }) }}
          </span>
          <span
            v-if="isBannerIndexed"
            class="px-2 py-0.5 rounded-md bg-secondary/35 border border-highlight/50 text-[11px] font-mono text-danger-foreground"
          >
            {{ t('world.kills.claimableCount', { count: stats.totalClaimable }) }}
          </span>
        </div>

        <div class="flex flex-wrap items-center gap-1.5">
          <Button
            variant="secondary"
            size="xs"
            class="h-6 text-[11px] px-2 text-info-foreground bg-info-soft hover:bg-[#dce9f5] font-semibold"
            @click="ensureFiftyAll"
          >
            {{ t('world.kills.setAll50') }}
          </Button>
          <Button
            variant="outline"
            size="xs"
            class="h-6 text-[11px] px-2 border-border bg-card text-foreground"
            @click="clearAllKills"
          >
            {{ t('world.kills.clearKills') }}
          </Button>
          <template v-if="isBannerIndexed">
            <Button
              variant="secondary"
              size="xs"
              class="h-6 text-[11px] px-2 text-primary bg-secondary/40 hover:bg-secondary font-semibold"
              @click="addOneBannerAll"
            >
              {{ t('world.kills.claimableAtLeast1') }}
            </Button>
            <Button
              variant="outline"
              size="xs"
              class="h-6 text-[11px] px-2 border-border bg-card text-muted-foreground"
              @click="clearAllClaimable"
            >
              {{ t('world.kills.clearClaimable') }}
            </Button>
          </template>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <div class="relative flex-1 min-w-[180px]">
          <Search class="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            v-model="searchQuery"
            type="text"
            :placeholder="t('world.kills.searchPlaceholder')"
            class="h-7 pl-8 text-xs bg-card border-border text-foreground"
          />
        </div>

        <div class="flex items-center gap-1">
          <button
            v-for="tab in filterTabs"
            :key="tab.id"
            type="button"
            :class="[
              'h-7 px-2.5 rounded-lg text-[11px] border transition-colors cursor-pointer',
              filterMode === tab.id
                ? 'bg-info-soft text-info-foreground border-info-border font-bold'
                : 'bg-card text-foreground font-semibold border-border hover:bg-muted',
            ]"
            @click="filterMode = tab.id"
          >
            {{ tab.label }}
          </button>
        </div>
      </div>
    </div>

    <div
      v-if="filteredRows.length === 0"
      class="p-6 rounded-xl bg-background border border-border text-center text-xs text-muted-foreground"
    >
      {{ t('world.kills.empty') }}
    </div>

    <div
      v-else
      ref="scrollEl"
      class="relative w-full overflow-y-auto border border-border rounded-xl bg-background p-2"
      :style="{ height: `${containerHeight}px` }"
      @scroll="onScroll"
    >
      <div class="relative w-full" :style="{ height: `${totalHeight}px` }">
        <div
          v-for="vRow in visibleRows"
          :key="vRow.rowIndex"
          class="grid grid-cols-1 md:grid-cols-2 gap-2 px-0.5"
          :style="{
            position: 'absolute',
            top: 0,
            left: 0,
            width: '100%',
            height: '58px',
            transform: `translateY(${vRow.offsetY}px)`,
          }"
        >
          <div
            v-for="row in vRow.items"
            :key="row.idx"
            class="h-[50px] flex items-center justify-between gap-2 p-2 rounded-xl bg-card border border-border text-xs"
          >
            <div class="flex items-center gap-2 min-w-0">
              <div class="w-7 h-7 rounded-lg bg-background border border-border flex items-center justify-center shrink-0">
                <GuideIcon :item-id="row.itemId" :size="18">
                  <Flag class="w-3.5 h-3.5 text-primary" />
                </GuideIcon>
              </div>
              <div class="flex flex-col min-w-0">
                <span class="font-semibold text-foreground truncate">{{ row.name }}</span>
                <span class="text-[10px] font-mono text-muted-foreground">#{{ row.idx }}</span>
              </div>
            </div>

            <div class="flex items-center gap-1.5 shrink-0">
              <label class="flex items-center gap-1 text-[11px] text-muted-foreground">
                <span>{{ t('world.kills.killLabel') }}</span>
                <input
                  :value="row.kills"
                  type="number"
                  min="0"
                  class="w-16 h-7 text-center font-mono font-bold rounded-lg border border-border bg-background text-foreground outline-none"
                  @input="setKills(row.idx, Number(($event.target as HTMLInputElement).value))"
                />
              </label>
              <button
                type="button"
                class="h-7 px-1.5 rounded-lg border border-border bg-background hover:bg-muted text-[10px] font-bold text-info-foreground cursor-pointer"
                :title="t('world.kills.add50Title')"
                @click="setKills(row.idx, row.kills + 50)"
              >
                +50
              </button>
              <label v-if="isBannerIndexed" class="flex items-center gap-1 text-[11px] text-muted-foreground">
                <span>{{ t('world.kills.bannerShort') }}</span>
                <input
                  :value="row.claimable"
                  type="number"
                  min="0"
                  max="65535"
                  class="w-12 h-7 text-center font-mono font-bold rounded-lg border border-border bg-background text-danger-foreground outline-none"
                  @input="setClaimable(row.idx, Number(($event.target as HTMLInputElement).value))"
                />
              </label>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
