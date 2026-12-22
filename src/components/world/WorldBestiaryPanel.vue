<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { BookOpen, Search } from 'lucide-vue-next';
import { markWorldModified, showToast, store } from '@/store';
import { useVirtualGrid } from '@/composables/useVirtualGrid';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import GuideIcon from '@/components/guide/GuideIcon.vue';

const { t } = useI18n();

const worldData = computed(() => store.worldData);
const bestiary = computed(() => store.worldData?.bestiary ?? null);

const searchQuery = ref('');
const filterCat = ref<'all' | 'unlocked' | 'locked' | 'e' | 'b' | 'c' | 't'>('all');
const scrollEl = ref<HTMLElement | null>(null);

interface BestiaryRow {
  key: string;
  name: string;
  cat: 'e' | 'b' | 'c' | 't';
  maxKills: number;
  kills: number;
  sighted: boolean;
  chatted: boolean;
}

const catLabelMap = computed<Record<'e' | 'b' | 'c' | 't', string>>(() => ({
  e: t('world.bestiary.cats.e'),
  b: t('world.bestiary.cats.b'),
  c: t('world.bestiary.cats.c'),
  t: t('world.bestiary.cats.t'),
}));

const filterTabs = computed(() => [
  { id: 'all' as const, label: t('world.bestiary.filters.all') },
  { id: 'unlocked' as const, label: t('world.bestiary.filters.unlocked') },
  { id: 'locked' as const, label: t('world.bestiary.filters.locked') },
  { id: 'e' as const, label: t('world.bestiary.filters.e') },
  { id: 'b' as const, label: t('world.bestiary.filters.b') },
  { id: 'c' as const, label: t('world.bestiary.filters.c') },
  { id: 't' as const, label: t('world.bestiary.filters.t') },
]);

const killsMap = computed(() => {
  const m = new Map<string, number>();
  for (const k of bestiary.value?.kills ?? []) {
    m.set(k.key, k.count);
  }
  return m;
});

const sightingSet = computed(() => new Set(bestiary.value?.sightings ?? []));
const chatSet = computed(() => new Set(bestiary.value?.chats ?? []));

const allRows = computed<BestiaryRow[]>(() => {
  if (!bestiary.value) return [];
  const metaList = store.worldMeta?.bestiary ?? [];
  const rows: BestiaryRow[] = [];
  const knownKeys = new Set<string>();

  for (const item of metaList) {
    knownKeys.add(item.k);
    rows.push({
      key: item.k,
      name: item.name,
      cat: item.t,
      maxKills: item.m,
      kills: killsMap.value.get(item.k) ?? 0,
      sighted: sightingSet.value.has(item.k),
      chatted: chatSet.value.has(item.k),
    });
  }

  const extraKeys = new Set<string>([
    ...bestiary.value.kills.map((k) => k.key),
    ...bestiary.value.sightings,
    ...bestiary.value.chats,
  ]);
  for (const key of extraKeys) {
    if (knownKeys.has(key)) continue;
    rows.push({
      key,
      name: key,
      cat: 'e',
      maxKills: 50,
      kills: killsMap.value.get(key) ?? 0,
      sighted: sightingSet.value.has(key),
      chatted: chatSet.value.has(key),
    });
  }
  return rows;
});

function isRowUnlocked(row: BestiaryRow): boolean {
  return row.kills > 0 || row.sighted || row.chatted;
}

const stats = computed(() => {
  const total = allRows.value.length;
  let unlocked = 0;
  for (const r of allRows.value) {
    if (isRowUnlocked(r)) unlocked++;
  }
  const pct = total > 0 ? ((unlocked / total) * 100).toFixed(1) : '0.0';
  return { total, unlocked, pct };
});

const filteredRows = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();
  return allRows.value.filter((row) => {
    if (filterCat.value === 'unlocked' && !isRowUnlocked(row)) return false;
    if (filterCat.value === 'locked' && isRowUnlocked(row)) return false;
    if (
      (filterCat.value === 'e' ||
        filterCat.value === 'b' ||
        filterCat.value === 'c' ||
        filterCat.value === 't') &&
      row.cat !== filterCat.value
    ) {
      return false;
    }
    if (!q) return true;
    return row.name.toLowerCase().includes(q) || row.key.toLowerCase().includes(q);
  });
});

const { containerHeight, totalHeight, visibleRows, onScroll, resetScroll } = useVirtualGrid(
  filteredRows,
  { rowHeight: 52, containerHeight: 440 }
);

watch([searchQuery, filterCat], () => {
  resetScroll(scrollEl.value);
});

function setBestiaryKills(key: string, count: number) {
  if (!bestiary.value) return;
  const clean = Math.max(0, Number.isFinite(count) ? Math.trunc(count) : 0);
  const idx = bestiary.value.kills.findIndex((k) => k.key === key);
  if (clean > 0) {
    if (idx >= 0) bestiary.value.kills[idx].count = clean;
    else bestiary.value.kills.push({ key, count: clean });
    if (!bestiary.value.sightings.includes(key)) {
      bestiary.value.sightings.push(key);
    }
  } else if (idx >= 0) {
    bestiary.value.kills.splice(idx, 1);
  }
  markWorldModified();
}

function toggleSighting(key: string, val: boolean) {
  if (!bestiary.value) return;
  const idx = bestiary.value.sightings.indexOf(key);
  if (val && idx === -1) bestiary.value.sightings.push(key);
  else if (!val && idx !== -1) bestiary.value.sightings.splice(idx, 1);
  markWorldModified();
}

function toggleChat(key: string, val: boolean) {
  if (!bestiary.value) return;
  const idx = bestiary.value.chats.indexOf(key);
  if (val && idx === -1) bestiary.value.chats.push(key);
  else if (!val && idx !== -1) bestiary.value.chats.splice(idx, 1);
  markWorldModified();
}

function unlockAllBestiary() {
  if (!bestiary.value) return;
  const killByKey = new Map<string, number>();
  for (const k of bestiary.value.kills) killByKey.set(k.key, k.count);
  const sightings = new Set(bestiary.value.sightings);
  const chats = new Set(bestiary.value.chats);

  for (const row of allRows.value) {
    sightings.add(row.key);
    if (row.cat === 't') {
      chats.add(row.key);
    } else if (row.maxKills > 0) {
      const prev = killByKey.get(row.key) ?? 0;
      if (prev < row.maxKills) killByKey.set(row.key, row.maxKills);
    }
  }

  bestiary.value.kills = [...killByKey.entries()].map(([key, count]) => ({ key, count }));
  bestiary.value.sightings = [...sightings];
  bestiary.value.chats = [...chats];
  markWorldModified();
  showToast(t('world.bestiary.toast.unlockedAll', { count: allRows.value.length }));
}

function maxOutDiscovered() {
  if (!bestiary.value) return;
  const metaMap = new Map((store.worldMeta?.bestiary ?? []).map((m) => [m.k, m]));
  const sightings = new Set(bestiary.value.sightings);
  const chats = new Set(bestiary.value.chats);
  const killByKey = new Map<string, number>();
  for (const k of bestiary.value.kills) killByKey.set(k.key, k.count);

  const discovered = new Set<string>([
    ...bestiary.value.kills.map((k) => k.key),
    ...bestiary.value.sightings,
    ...bestiary.value.chats,
  ]);

  for (const key of discovered) {
    sightings.add(key);
    const meta = metaMap.get(key);
    if (meta?.t === 't') {
      chats.add(key);
    } else if ((meta?.m ?? 50) > 0) {
      const need = meta?.m ?? 50;
      if ((killByKey.get(key) ?? 0) < need) {
        killByKey.set(key, need);
      }
    }
  }

  bestiary.value.kills = [...killByKey.entries()].map(([key, count]) => ({ key, count }));
  bestiary.value.sightings = [...sightings];
  bestiary.value.chats = [...chats];
  markWorldModified();
  showToast(t('world.bestiary.toast.maxedDiscovered'));
}

function clearAllBestiary() {
  if (!bestiary.value) return;
  bestiary.value.kills = [];
  bestiary.value.sightings = [];
  bestiary.value.chats = [];
  markWorldModified();
  showToast(t('world.bestiary.toast.cleared'));
}
</script>

<template>
  <div v-if="worldData && bestiary" class="flex flex-col gap-3">
    <div class="p-3 rounded-xl bg-background border border-border/80 flex flex-col gap-2.5 text-xs">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex flex-wrap items-center gap-2">
          <span class="font-semibold text-foreground flex items-center gap-1.5">
            <GuideIcon :item-id="4767" :size="14">
              <BookOpen class="w-3.5 h-3.5 text-primary" />
            </GuideIcon>
            <span>{{ t('world.bestiary.title') }}</span>
          </span>
          <span class="px-2 py-0.5 rounded-md bg-card border border-border font-mono text-[11px] font-bold text-info-foreground">
            {{ stats.unlocked }} / {{ stats.total }} ({{ stats.pct }}%)
          </span>
        </div>

        <div class="flex flex-wrap items-center gap-1.5">
          <Button
            variant="secondary"
            size="xs"
            class="h-6 text-[11px] px-2 text-primary bg-secondary/40 hover:bg-secondary font-semibold"
            @click="unlockAllBestiary"
          >
            {{ t('world.bestiary.unlockAll') }}
          </Button>
          <Button
            variant="outline"
            size="xs"
            class="h-6 text-[11px] px-2 border-border bg-card text-foreground"
            @click="maxOutDiscovered"
          >
            {{ t('world.bestiary.maxDiscovered') }}
          </Button>
          <Button
            variant="outline"
            size="xs"
            class="h-6 text-[11px] px-2 border-border bg-card text-muted-foreground"
            @click="clearAllBestiary"
          >
            {{ t('world.bestiary.clearAll') }}
          </Button>
        </div>
      </div>

      <div class="w-full h-2 rounded-full bg-card border border-border overflow-hidden">
        <div
          class="h-full bg-primary transition-all duration-300"
          :style="{ width: `${Math.min(100, Number(stats.pct))}%` }"
        ></div>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <div class="relative flex-1 min-w-[180px]">
          <Search class="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            v-model="searchQuery"
            type="text"
            :placeholder="t('world.bestiary.searchPlaceholder')"
            class="h-7 pl-8 text-xs bg-card border-border text-foreground"
          />
        </div>

        <div class="flex flex-wrap items-center gap-1">
          <button
            v-for="tab in filterTabs"
            :key="tab.id"
            type="button"
            :class="[
              'h-7 px-2 rounded-lg text-[11px] border transition-colors cursor-pointer',
              filterCat === tab.id
                ? 'bg-info-soft text-info-foreground border-info-border font-bold'
                : 'bg-card text-foreground font-semibold border-border hover:bg-muted',
            ]"
            @click="filterCat = tab.id"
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
      {{ t('world.bestiary.empty') }}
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
            height: '52px',
            transform: `translateY(${vRow.offsetY}px)`,
          }"
        >
          <div
            v-for="row in vRow.items"
            :key="row.key"
            class="h-[44px] p-2 rounded-xl bg-card border border-border flex items-center justify-between gap-2 text-xs"
          >
            <div class="flex items-center gap-1.5 min-w-0" :title="row.key">
              <span class="font-semibold text-foreground truncate">{{ row.name }}</span>
              <span class="px-1.5 py-0.5 rounded bg-background border border-border text-[10px] text-muted-foreground shrink-0">
                {{ catLabelMap[row.cat] }}
              </span>
            </div>

            <div class="flex items-center gap-2 shrink-0">
              <template v-if="row.maxKills > 0">
                <input
                  :value="row.kills"
                  type="number"
                  min="0"
                  class="w-14 h-7 text-center font-mono font-bold rounded-lg border border-border bg-background text-foreground outline-none"
                  @input="setBestiaryKills(row.key, Number(($event.target as HTMLInputElement).value))"
                />
                <button
                  type="button"
                  class="h-7 px-1.5 rounded-lg border border-border bg-background hover:bg-muted text-[10px] font-bold text-info-foreground cursor-pointer"
                  :title="t('world.bestiary.maxKillsTitle', { max: row.maxKills })"
                  @click="setBestiaryKills(row.key, row.maxKills)"
                >
                  /{{ row.maxKills }}
                </button>
              </template>

              <label class="flex items-center gap-1 text-[11px] text-muted-foreground">
                <span>{{ t('world.bestiary.sighted') }}</span>
                <Switch
                  :checked="row.sighted"
                  @update:checked="(val: boolean) => toggleSighting(row.key, val)"
                />
              </label>

              <label v-if="row.cat === 't'" class="flex items-center gap-1 text-[11px] text-muted-foreground">
                <span>{{ t('world.bestiary.chatted') }}</span>
                <Switch
                  :checked="row.chatted"
                  @update:checked="(val: boolean) => toggleChat(row.key, val)"
                />
              </label>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
