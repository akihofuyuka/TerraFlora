<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { ChevronRight, Clock, CloudRain, Compass, MapPin, Moon, Palette, Plus, Sun, Swords, Trash2 } from 'lucide-vue-next';
import { openInteractiveWorldMap } from './worldMapModal';
import { markWorldModified, showToast, store } from '@/store';
import {
  HARDMODE_ORE_TIERS,
  INVASION_TYPE_OPTIONS,
  MOON_PHASE_COUNT,
  MOON_STYLE_COUNT,
  PRE_HARDMODE_ORE_TIERS,
  WORLD_TIME_PRESETS,
  formatWorldClock,
} from '@/core/wld';
import {
  type BiomeBgStyleDef,
  CAVE_BACK_STYLE_MAX,
  SURFACE_BG_FIELDS,
  TEAM_SPAWN_COLORS,
  TREE_STYLE_MAX,
  UNDERGROUND_BG_FIELDS,
} from '@/data/worldStyles';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import AppModal from '@/components/ui/AppModal.vue';
import GuideIcon from '@/components/guide/GuideIcon.vue';
import SlidingIndicator from '@/components/ui/SlidingIndicator.vue';
import { useSlidingTabs } from '@/utils/motion';

const { t } = useI18n();

const worldData = computed(() => store.worldData);
const p = computed(() => store.worldData?.props ?? null);

const activeSubTab = ref<'time' | 'weather' | 'world' | 'appearance'>('time');
const moonPhaseModalOpen = ref(false);
const moonStyleModalOpen = ref(false);
const invasionModalOpen = ref(false);

interface StyleModalTarget {
  getTitle: () => string;
  max: number;
  getValue: () => number;
  setValue: (v: number) => void;
}
const styleModalTarget = ref<StyleModalTarget | null>(null);

const subTabs = computed(() => [
  { id: 'time' as const, label: t('world.env.subTabs.time'), itemId: 3064 },
  { id: 'weather' as const, label: t('world.env.subTabs.weather'), itemId: 3037 },
  { id: 'world' as const, label: t('world.env.subTabs.world'), itemId: 393 },
  { id: 'appearance' as const, label: t('world.env.subTabs.appearance'), itemId: 4765 },
]);

const {
  barRef: subTabBarRef,
  indicator: subTabIndicator,
  animClass: subTabAnimClass,
  tabAttr: subTabAttr,
} = useSlidingTabs({
  order: ['time', 'weather', 'world', 'appearance'] as const,
  current: () => activeSubTab.value,
  deps: [() => subTabs.value],
  mode: 'underline',
});

const timePresets = computed(() =>
  WORLD_TIME_PRESETS.map((preset) => ({
    ...preset,
    label: t(`world.env.timePresets.${preset.id}`),
  }))
);

const moonPhaseOptions = computed(() =>
  Array.from({ length: MOON_PHASE_COUNT }, (_, idx) => t(`world.env.moonPhases.${idx}`))
);

const moonStyleOptions = computed(() =>
  Array.from({ length: MOON_STYLE_COUNT }, (_, idx) => t(`world.env.moonStyles.${idx}`))
);

const invasionOptions = computed(() =>
  INVASION_TYPE_OPTIONS.map((opt) => ({
    ...opt,
    label: t(`world.env.invasions.${opt.val}`),
  }))
);

const preHardmodeOreTiers = computed(() =>
  PRE_HARDMODE_ORE_TIERS.map((tier) => ({
    key: tier.key,
    label: t(`world.env.oreTiers.${tier.key}`),
    options: tier.options.map((opt) => ({
      ...opt,
      label: t(`world.env.ores.t${opt.tileId}`),
    })),
  }))
);

const hardmodeOreTiers = computed(() =>
  HARDMODE_ORE_TIERS.map((tier) => ({
    key: tier.key,
    label: t(`world.env.oreTiers.${tier.key}`),
    options: tier.options.map((opt) => ({
      ...opt,
      label: opt.tileId < 0 ? t('world.env.ores.none') : t(`world.env.ores.t${opt.tileId}`),
    })),
  }))
);

const maxTimeForPhase = computed(() => (p.value?.dayTime ? 54000 : 32400));
const clockText = computed(() => (p.value ? formatWorldClock(p.value.time, p.value.dayTime) : '00:00'));

const currentMoonPhaseLabel = computed(() => {
  const idx = p.value?.moonPhase ?? 0;
  return moonPhaseOptions.value[idx] ?? t('world.env.time.moonPhaseFallback', { id: idx });
});

const currentMoonStyleLabel = computed(() => {
  const idx = p.value?.moonType ?? 0;
  return moonStyleOptions.value[idx] ?? t('world.env.time.moonStyleFallback', { id: idx });
});

const currentInvasionOption = computed(() => {
  const val = p.value?.invasionType ?? 0;
  return (
    invasionOptions.value.find((opt) => opt.val === val) ?? {
      val,
      label: t('world.env.weather.invasionFallback', { id: val }),
      itemId: 0,
    }
  );
});

const isPermanentRain = computed(() => (p.value?.rainTime ?? 0) >= 2_000_000_000);

const rainMinutes = computed({
  get: () => {
    if (!p.value) return 0;
    if (isPermanentRain.value) return 0;
    return Math.round(p.value.rainTime / 3600);
  },
  set: (mins: number) => {
    if (!p.value) return;
    p.value.rainTime = Math.max(0, Math.round((Number.isFinite(mins) ? mins : 0) * 3600));
    markWorldModified();
  },
});

const slimeRainStatus = computed(() => {
  if (!p.value) return t('world.env.weather.slimeStatusOff');
  if (p.value.slimeRainTime > 0) {
    const mins = Math.max(1, Math.round(p.value.slimeRainTime / 3600));
    return t('world.env.weather.slimeStatusActive', { mins });
  }
  if (p.value.slimeRainTime < 0) return t('world.env.weather.slimeStatusCooldown');
  return t('world.env.weather.slimeStatusOff');
});

const windSpeedText = computed(() => {
  const spd = p.value?.windSpeedTarget ?? 0;
  const mph = Math.round(Math.abs(spd) * 50);
  if (mph === 0) return t('world.env.weather.windCalm');
  return spd > 0
    ? t('world.env.weather.windEast', { mph })
    : t('world.env.weather.windWest', { mph });
});

function setDayPhase(dayTime: boolean) {
  if (!p.value) return;
  p.value.dayTime = dayTime;
  const max = dayTime ? 54000 : 32400;
  if (p.value.time > max) p.value.time = max;
  if (p.value.time < 0) p.value.time = 0;
  markWorldModified();
}

function applyTimePreset(dayTime: boolean, time: number) {
  if (!p.value) return;
  p.value.dayTime = dayTime;
  p.value.time = time;
  markWorldModified();
}

function selectInvasion(val: number) {
  if (!p.value) return;
  p.value.invasionType = val;
  if (val > 0 && p.value.invasionSize <= 0) {
    p.value.invasionSize = 120;
    p.value.invasionSizeStart = 120;
  }
  markWorldModified();
  invasionModalOpen.value = false;
}

function togglePermanentRain() {
  if (!p.value) return;
  if (isPermanentRain.value) {
    p.value.rainTime = 43200;
  } else {
    p.value.raining = true;
    p.value.rainTime = 2147483647;
    if (p.value.maxRain <= 0) p.value.maxRain = 0.6;
  }
  markWorldModified();
}

function clearInvasion() {
  if (!p.value) return;
  p.value.invasionType = 0;
  p.value.invasionSize = 0;
  p.value.invasionSizeStart = 0;
  p.value.invasionDelay = 0;
  markWorldModified();
  showToast(t('world.env.toast.invasionCleared'));
}

function toggleSlimeRain(active: boolean) {
  if (!p.value) return;
  p.value.slimeRainTime = active ? 54000 : 0;
  markWorldModified();
  showToast(active ? t('world.env.toast.slimeRainStarted') : t('world.env.toast.slimeRainStopped'));
}

const sandstormMinutes = computed({
  get: () => (!p.value ? 0 : Math.max(0, Math.round(p.value.sandstormTimeLeft / 3600))),
  set: (mins: number) => {
    if (!p.value) return;
    p.value.sandstormTimeLeft = Math.max(0, Math.round((Number.isFinite(mins) ? mins : 0) * 3600));
    markWorldModified();
  },
});

function getBgFieldValue(field: BiomeBgStyleDef): number {
  if (!p.value) return 0;
  if (field.kind === 'bgStyles' && field.index !== undefined) {
    return p.value.bgStyles[field.index] ?? 0;
  }
  if (field.propKey) {
    return p.value[field.propKey] ?? 0;
  }
  return 0;
}

function openBgFieldModal(field: BiomeBgStyleDef) {
  if (!p.value) return;
  styleModalTarget.value = {
    getTitle: () => t('world.env.appearance.styleModalBgTitle', { label: t(field.labelKey) }),
    max: field.max,
    getValue: () => getBgFieldValue(field),
    setValue: (v: number) => {
      if (!p.value) return;
      if (field.kind === 'bgStyles' && field.index !== undefined) {
        p.value.bgStyles[field.index] = v;
      } else if (field.propKey) {
        p.value[field.propKey] = v;
      }
      markWorldModified();
    },
  };
}

function openPartitionStyleModal(kind: 'tree' | 'cave', idx: number) {
  if (!p.value) return;
  styleModalTarget.value = {
    getTitle: () =>
      kind === 'tree'
        ? t('world.env.appearance.styleModalTreeTitle', { index: idx + 1 })
        : t('world.env.appearance.styleModalCaveTitle', { index: idx + 1 }),
    max: kind === 'tree' ? TREE_STYLE_MAX : CAVE_BACK_STYLE_MAX,
    getValue: () => (kind === 'tree' ? p.value!.treeStyle[idx] ?? 0 : p.value!.caveBackStyle[idx] ?? 0),
    setValue: (v: number) => {
      if (!p.value) return;
      if (kind === 'tree') p.value.treeStyle[idx] = v;
      else p.value.caveBackStyle[idx] = v;
      markWorldModified();
    },
  };
}

function addTeamSpawn() {
  if (!p.value || p.value.teamSpawns.length >= 6) return;
  p.value.teamSpawns.push({ x: p.value.spawnX, y: p.value.spawnY });
  markWorldModified();
}

function removeTeamSpawn(idx: number) {
  if (!p.value) return;
  p.value.teamSpawns.splice(idx, 1);
  markWorldModified();
}
</script>

<template>
  <div v-if="worldData && p" class="flex flex-col gap-3">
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
          <Clock v-if="tab.id === 'time'" class="w-3.5 h-3.5 text-primary" />
          <CloudRain v-else-if="tab.id === 'weather'" class="w-3.5 h-3.5 text-primary" />
          <Compass v-else-if="tab.id === 'world'" class="w-3.5 h-3.5 text-primary" />
          <Palette v-else class="w-3.5 h-3.5 text-highlight" />
        </GuideIcon>
        <span>{{ tab.label }}</span>
      </button>
    </div>

    <div :key="activeSubTab" :class="subTabAnimClass">
    <Card v-if="activeSubTab === 'time'" class="bg-card border-border shadow-sm">
      <CardHeader class="p-3 pb-2">
        <CardTitle class="text-xs font-bold text-foreground flex items-center gap-1.5">
          <GuideIcon :item-id="3064" :size="14">
            <Clock class="w-3.5 h-3.5 text-primary" />
          </GuideIcon>
          <span>{{ t('world.env.titles.time') }}</span>
        </CardTitle>
      </CardHeader>
      <CardContent class="p-3 pt-0 flex flex-col gap-3">
        <div class="p-3 rounded-xl bg-background border border-border/80 flex flex-col gap-2.5">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-1.5">
              <button
                type="button"
                :class="[
                  'inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs border transition-colors cursor-pointer',
                  p.dayTime
                    ? 'bg-info-soft text-info-foreground border-info-border font-bold shadow-2xs'
                    : 'bg-card text-foreground font-semibold border-border hover:bg-muted',
                ]"
                @click="setDayPhase(true)"
              >
                <Sun class="w-3.5 h-3.5" />
                <span>{{ t('world.env.time.day') }}</span>
              </button>
              <button
                type="button"
                :class="[
                  'inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs border transition-colors cursor-pointer',
                  !p.dayTime
                    ? 'bg-info-soft text-info-foreground border-info-border font-bold shadow-2xs'
                    : 'bg-card text-foreground font-semibold border-border hover:bg-muted',
                ]"
                @click="setDayPhase(false)"
              >
                <Moon class="w-3.5 h-3.5" />
                <span>{{ t('world.env.time.night') }}</span>
              </button>
              <span class="px-2 py-1 rounded-lg bg-card border border-border font-mono text-xs font-bold text-info-foreground">
                {{ clockText }}
              </span>
            </div>

            <div class="flex flex-wrap items-center gap-1">
              <Button
                v-for="preset in timePresets"
                :key="preset.id"
                variant="outline"
                size="xs"
                class="h-6 text-[11px] px-2 border-border bg-card text-foreground hover:bg-muted"
                @click="applyTimePreset(preset.dayTime, preset.time)"
              >
                {{ preset.label }}
              </Button>
            </div>
          </div>

          <div class="flex items-center gap-3">
            <input
              :value="Math.round(p.time)"
              type="range"
              min="0"
              :max="maxTimeForPhase"
              step="300"
              class="flex-1 accent-primary cursor-pointer"
              @input="p.time = Number(($event.target as HTMLInputElement).value); markWorldModified()"
            />
            <span class="font-mono text-[11px] text-muted-foreground w-24 text-right shrink-0">
              {{ Math.round(p.time) }} / {{ maxTimeForPhase }}
            </span>
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div class="p-3 rounded-xl bg-background border border-border/80 flex flex-col gap-1.5">
            <span class="text-xs font-semibold text-foreground flex items-center gap-1.5">
              <GuideIcon :item-id="3096" :size="14">
                <Moon class="w-3.5 h-3.5 text-primary" />
              </GuideIcon>
              <span>{{ t('world.env.time.moonPhase') }}</span>
            </span>
            <button
              type="button"
              class="h-8 px-2.5 rounded-lg border border-border bg-card hover:bg-muted/60 text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors"
              @click="moonPhaseModalOpen = true"
            >
              <span class="font-bold text-info-foreground truncate">{{ currentMoonPhaseLabel }}</span>
              <span class="inline-flex items-center gap-1 text-[11px] text-muted-foreground shrink-0">
                <span class="font-mono">#{{ p.moonPhase }}</span>
                <ChevronRight class="w-3.5 h-3.5" />
              </span>
            </button>
          </div>

          <div class="p-3 rounded-xl bg-background border border-border/80 flex flex-col gap-1.5">
            <span class="text-xs font-semibold text-foreground flex items-center gap-1.5">
              <GuideIcon :item-id="5381" :size="14">
                <Moon class="w-3.5 h-3.5 text-highlight" />
              </GuideIcon>
              <span>{{ t('world.env.time.moonStyle') }}</span>
            </span>
            <button
              type="button"
              class="h-8 px-2.5 rounded-lg border border-border bg-card hover:bg-muted/60 text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors"
              @click="moonStyleModalOpen = true"
            >
              <span class="font-bold text-info-foreground truncate">{{ currentMoonStyleLabel }}</span>
              <span class="inline-flex items-center gap-1 text-[11px] text-muted-foreground shrink-0">
                <span class="font-mono">#{{ p.moonType }}</span>
                <ChevronRight class="w-3.5 h-3.5" />
              </span>
            </button>
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div class="p-3 rounded-xl bg-background border border-border/80 flex flex-col gap-2">
            <div class="flex items-center justify-between text-xs font-bold text-foreground">
              <span class="flex items-center gap-1.5">
                <GuideIcon :item-id="3064" :size="14" />
                <span>{{ t('world.env.time.sundialCooldown') }}</span>
              </span>
              <Button
                variant="outline"
                size="xs"
                class="h-6 text-[11px] px-2 border-border bg-card text-foreground hover:bg-muted"
                @click="p.sundialCooldown = 0; markWorldModified()"
              >
                {{ t('world.env.time.resetZero') }}
              </Button>
            </div>
            <div class="flex items-center justify-between gap-2 text-xs">
              <input
                v-model.number="p.sundialCooldown"
                type="number"
                min="0"
                max="255"
                class="w-20 h-7 text-center font-bold rounded-lg border border-border bg-card text-foreground outline-none"
                @input="markWorldModified()"
              />
              <div class="flex items-center gap-2">
                <span class="text-muted-foreground">{{ t('world.env.time.fastForward') }}</span>
                <Switch
                  :checked="p.fastForwardTimeToDawn"
                  @update:checked="(val: boolean) => { if (p) { p.fastForwardTimeToDawn = val; markWorldModified(); } }"
                />
              </div>
            </div>
          </div>

          <div
            :class="[
              'p-3 rounded-xl bg-background border border-border/80 flex flex-col gap-2',
              worldData.version < 264 ? 'opacity-60' : '',
            ]"
          >
            <div class="flex items-center justify-between text-xs font-bold text-foreground">
              <span class="flex items-center gap-1.5">
                <GuideIcon :item-id="5381" :size="14" />
                <span>{{ t('world.env.time.moondialCooldown') }}</span>
              </span>
              <Button
                variant="outline"
                size="xs"
                :disabled="worldData.version < 264"
                class="h-6 text-[11px] px-2 border-border bg-card text-foreground hover:bg-muted"
                @click="p.moondialCooldown = 0; markWorldModified()"
              >
                {{ t('world.env.time.resetZero') }}
              </Button>
            </div>
            <div class="flex items-center justify-between gap-2 text-xs">
              <input
                v-model.number="p.moondialCooldown"
                type="number"
                min="0"
                max="255"
                :disabled="worldData.version < 264"
                class="w-20 h-7 text-center font-bold rounded-lg border border-border bg-card text-foreground outline-none"
                @input="markWorldModified()"
              />
              <div class="flex items-center gap-2">
                <span class="text-muted-foreground">{{ t('world.env.time.fastForward') }}</span>
                <Switch
                  :checked="p.fastForwardTimeToDusk"
                  :disabled="worldData.version < 264"
                  @update:checked="(val: boolean) => { if (p) { p.fastForwardTimeToDusk = val; markWorldModified(); } }"
                />
              </div>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>

    <Card v-else-if="activeSubTab === 'weather'" class="bg-card border-border shadow-sm">
      <CardHeader class="p-3 pb-2">
        <CardTitle class="text-xs font-bold text-foreground flex items-center gap-1.5">
          <GuideIcon :item-id="3037" :size="14">
            <CloudRain class="w-3.5 h-3.5 text-primary" />
          </GuideIcon>
          <span>{{ t('world.env.titles.weather') }}</span>
        </CardTitle>
      </CardHeader>
      <CardContent class="p-3 pt-0 flex flex-col gap-3">
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <div class="p-3 rounded-xl bg-background border border-border/80 flex flex-col gap-2">
            <span class="text-[11px] font-bold text-muted-foreground">{{ t('world.env.weather.eventsTitle') }}</span>
            <div class="grid grid-cols-2 gap-2">
              <div class="flex items-center justify-between p-2 rounded-lg bg-card border border-border text-xs gap-1">
                <span class="font-medium text-foreground flex items-center gap-1.5 min-w-0">
                  <GuideIcon :item-id="4271" :size="14" />
                  <span class="truncate">{{ t('world.env.weather.bloodMoon') }}</span>
                </span>
                <Switch
                  :checked="p.bloodMoon"
                  @update:checked="(val: boolean) => { if (p) { p.bloodMoon = val; markWorldModified(); } }"
                />
              </div>

              <div class="flex items-center justify-between p-2 rounded-lg bg-card border border-border text-xs gap-1">
                <span class="font-medium text-foreground flex items-center gap-1.5 min-w-0">
                  <GuideIcon :item-id="2767" :size="14" />
                  <span class="truncate">{{ t('world.env.weather.eclipse') }}</span>
                </span>
                <Switch
                  :checked="p.eclipse"
                  @update:checked="(val: boolean) => { if (p) { p.eclipse = val; markWorldModified(); } }"
                />
              </div>

              <div class="flex items-center justify-between p-2 rounded-lg bg-card border border-border text-xs gap-1">
                <span class="font-medium text-foreground flex items-center gap-1.5 min-w-0">
                  <GuideIcon :item-id="765" :size="14" />
                  <span class="truncate">{{ t('world.env.weather.raining') }}</span>
                </span>
                <Switch
                  :checked="p.raining"
                  @update:checked="(val: boolean) => { if (p) { p.raining = val; if (val && p.rainTime <= 0) { p.rainTime = 43200; p.maxRain = 0.5; } markWorldModified(); } }"
                />
              </div>

              <div
                :class="[
                  'flex items-center justify-between p-2 rounded-lg bg-card border border-border text-xs gap-1',
                  worldData.version < 174 ? 'opacity-60' : '',
                ]"
              >
                <span class="font-medium text-foreground flex items-center gap-1.5 min-w-0">
                  <GuideIcon :item-id="857" :size="14" />
                  <span class="truncate">{{ t('world.env.weather.sandstorm') }}</span>
                </span>
                <Switch
                  :checked="p.sandstormHappening"
                  :disabled="worldData.version < 174"
                  @update:checked="(val: boolean) => { if (p) { p.sandstormHappening = val; if (val && p.sandstormTimeLeft <= 0) { p.sandstormTimeLeft = 28800; p.sandstormSeverity = 0.5; p.sandstormIntendedSeverity = 0.5; } markWorldModified(); } }"
                />
              </div>

              <div
                :class="[
                  'flex items-center justify-between p-2 rounded-lg bg-card border border-border text-xs gap-1',
                  worldData.version < 170 ? 'opacity-60' : '',
                ]"
              >
                <span class="font-medium text-foreground flex items-center gap-1.5 min-w-0">
                  <GuideIcon :item-id="3732" :size="14" />
                  <span class="truncate">{{ t('world.env.weather.party') }}</span>
                </span>
                <Switch
                  :checked="p.partyManual || p.partyGenuine"
                  :disabled="worldData.version < 170"
                  @update:checked="(val: boolean) => { if (p) { p.partyManual = val; p.partyGenuine = false; markWorldModified(); } }"
                />
              </div>

              <div
                :class="[
                  'flex items-center justify-between p-2 rounded-lg bg-card border border-border text-xs gap-1',
                  worldData.version < 207 ? 'opacity-60' : '',
                ]"
              >
                <span class="font-medium text-foreground flex items-center gap-1.5 min-w-0">
                  <GuideIcon :item-id="4702" :size="14" />
                  <span class="truncate">{{ t('world.env.weather.lanternNight') }}</span>
                </span>
                <Switch
                  :checked="p.lanternNightManual || p.lanternNightGenuine"
                  :disabled="worldData.version < 207"
                  @update:checked="(val: boolean) => { if (p) { p.lanternNightManual = val; p.lanternNightGenuine = false; markWorldModified(); } }"
                />
              </div>
            </div>
          </div>

          <div class="p-3 rounded-xl bg-secondary/20 border border-highlight/40 flex flex-col gap-2">
            <span class="text-[11px] font-bold text-muted-foreground">{{ t('world.env.weather.holidaysTitle') }}</span>
            <div class="grid grid-cols-2 gap-2">
              <div
                :class="[
                  'flex items-center justify-between p-2 rounded-lg bg-card border border-border text-xs gap-1',
                  worldData.version < 212 ? 'opacity-60' : '',
                ]"
              >
                <span class="font-medium text-foreground flex items-center gap-1.5 min-w-0">
                  <GuideIcon :item-id="1725" :size="14" />
                  <span class="truncate">{{ t('world.env.weather.halloweenToday') }}</span>
                </span>
                <Switch
                  :checked="p.forceHalloweenForToday"
                  :disabled="worldData.version < 212"
                  @update:checked="(val: boolean) => { if (p) { p.forceHalloweenForToday = val; markWorldModified(); } }"
                />
              </div>

              <div
                :class="[
                  'flex items-center justify-between p-2 rounded-lg bg-card border border-border text-xs gap-1',
                  worldData.version < 212 ? 'opacity-60' : '',
                ]"
              >
                <span class="font-medium text-foreground flex items-center gap-1.5 min-w-0">
                  <GuideIcon :item-id="1869" :size="14" />
                  <span class="truncate">{{ t('world.env.weather.xmasToday') }}</span>
                </span>
                <Switch
                  :checked="p.forceXMasForToday"
                  :disabled="worldData.version < 212"
                  @update:checked="(val: boolean) => { if (p) { p.forceXMasForToday = val; markWorldModified(); } }"
                />
              </div>

              <div
                :class="[
                  'flex items-center justify-between p-2 rounded-lg bg-card border border-border text-xs gap-1',
                  worldData.version < 287 ? 'opacity-60' : '',
                ]"
              >
                <span class="font-medium text-foreground flex items-center gap-1.5 min-w-0">
                  <GuideIcon :item-id="1844" :size="14" />
                  <span class="truncate">{{ t('world.env.weather.halloweenForever') }}</span>
                </span>
                <Switch
                  :checked="p.forceHalloweenForever"
                  :disabled="worldData.version < 287"
                  @update:checked="(val: boolean) => { if (p) { p.forceHalloweenForever = val; markWorldModified(); } }"
                />
              </div>

              <div
                :class="[
                  'flex items-center justify-between p-2 rounded-lg bg-card border border-border text-xs gap-1',
                  worldData.version < 287 ? 'opacity-60' : '',
                ]"
              >
                <span class="font-medium text-foreground flex items-center gap-1.5 min-w-0">
                  <GuideIcon :item-id="1958" :size="14" />
                  <span class="truncate">{{ t('world.env.weather.xmasForever') }}</span>
                </span>
                <Switch
                  :checked="p.forceXMasForever"
                  :disabled="worldData.version < 287"
                  @update:checked="(val: boolean) => { if (p) { p.forceXMasForever = val; markWorldModified(); } }"
                />
              </div>
            </div>
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
          <div class="p-2.5 rounded-xl bg-background border border-border/80 flex flex-col gap-2">
            <div class="flex items-center justify-between gap-1">
              <span class="font-semibold text-foreground">{{ t('world.env.weather.rainDurationIntensity') }}</span>
              <button
                type="button"
                :class="[
                  'h-5 px-1.5 rounded text-[10px] border transition-colors cursor-pointer',
                  isPermanentRain
                    ? 'bg-info-soft text-info-foreground border-info-border font-bold'
                    : 'bg-card text-foreground border-border hover:bg-muted',
                ]"
                @click="togglePermanentRain"
              >
                {{ isPermanentRain ? t('world.env.weather.permanentActive') : t('world.env.weather.setPermanent') }}
              </button>
            </div>
            <div class="flex items-center gap-2">
              <input
                v-model.number="rainMinutes"
                type="number"
                min="0"
                :disabled="isPermanentRain"
                class="w-16 h-7 text-center font-bold rounded-lg border border-border bg-card text-foreground outline-none disabled:opacity-50"
              />
              <span class="text-muted-foreground shrink-0">{{ t('world.env.weather.minutes') }}</span>
              <input
                :value="p.maxRain"
                type="range"
                min="0"
                max="1"
                step="0.05"
                class="flex-1 min-w-0 accent-primary cursor-pointer"
                @input="p.maxRain = Number(($event.target as HTMLInputElement).value); markWorldModified()"
              />
              <span class="font-mono text-[11px] text-foreground w-8 text-right shrink-0">
                {{ Math.round((p.maxRain || 0) * 100) }}%
              </span>
            </div>
          </div>

          <div class="p-2.5 rounded-xl bg-background border border-border/80 flex flex-col gap-2">
            <div class="flex items-center justify-between gap-1">
              <span class="font-semibold text-foreground">{{ t('world.env.weather.slimeRain') }}</span>
              <div class="flex items-center gap-1">
                <Button
                  variant="outline"
                  size="xs"
                  class="h-5 text-[10px] px-1.5 border-border bg-card text-foreground"
                  @click="toggleSlimeRain(true)"
                >
                  {{ t('world.env.weather.start') }}
                </Button>
                <Button
                  variant="outline"
                  size="xs"
                  class="h-5 text-[10px] px-1.5 border-border bg-card text-foreground"
                  @click="toggleSlimeRain(false)"
                >
                  {{ t('world.env.weather.stop') }}
                </Button>
              </div>
            </div>
            <div class="flex items-center justify-between gap-2">
              <span class="text-[11px] font-semibold text-info-foreground truncate">{{ slimeRainStatus }}</span>
              <input
                v-model.number="p.slimeRainTime"
                type="number"
                class="w-20 h-7 px-1.5 text-center font-mono font-bold rounded-lg border border-border bg-card text-foreground outline-none"
                @input="markWorldModified()"
              />
            </div>
          </div>

          <div class="p-2.5 rounded-xl bg-background border border-border/80 flex flex-col gap-2">
            <span class="font-semibold text-foreground">{{ t('world.env.weather.cooldownTitle') }}</span>
            <div class="flex items-center gap-1.5">
              <span class="text-muted-foreground shrink-0">{{ t('world.env.weather.partyShort') }}</span>
              <input
                v-model.number="p.partyCooldown"
                type="number"
                min="0"
                class="w-14 h-7 text-center font-bold rounded-lg border border-border bg-card text-foreground outline-none"
                @input="markWorldModified()"
              />
              <span class="text-muted-foreground shrink-0">{{ t('world.env.weather.lanternShort') }}</span>
              <input
                v-model.number="p.lanternNightCooldown"
                type="number"
                min="0"
                class="w-14 h-7 text-center font-bold rounded-lg border border-border bg-card text-foreground outline-none"
                @input="markWorldModified()"
              />
            </div>
            <div
              :class="[
                'flex items-center justify-between pt-1.5 border-t border-border/60 gap-2',
                worldData.version < 207 ? 'opacity-60' : '',
              ]"
              :title="t('world.env.weather.nextNightLanternTitle')"
            >
              <span class="text-[11px] font-medium text-foreground flex items-center gap-1.5">
                <GuideIcon :item-id="4702" :size="13" />
                <span>{{ t('world.env.weather.nextNightLantern') }}</span>
              </span>
              <Switch
                :checked="p.lanternNightNextNightIsGenuine"
                :disabled="worldData.version < 207"
                @update:checked="(val: boolean) => { if (p) { p.lanternNightNextNightIsGenuine = val; markWorldModified(); } }"
              />
            </div>
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
          <div class="p-2.5 rounded-xl bg-background border border-border/80 flex items-center gap-3">
            <span class="font-semibold text-foreground shrink-0">{{ t('world.env.weather.clouds') }}</span>
            <input
              :value="p.numClouds"
              type="range"
              min="0"
              max="200"
              step="5"
              class="flex-1 accent-primary cursor-pointer"
              @input="p.numClouds = Number(($event.target as HTMLInputElement).value); markWorldModified()"
            />
            <span class="font-mono font-bold text-foreground w-10 text-right shrink-0">{{ p.numClouds }}</span>
          </div>

          <div class="p-2.5 rounded-xl bg-background border border-border/80 flex items-center gap-3">
            <span class="font-semibold text-foreground shrink-0">{{ t('world.env.weather.windSpeed') }}</span>
            <input
              :value="p.windSpeedTarget"
              type="range"
              min="-0.8"
              max="0.8"
              step="0.02"
              class="flex-1 accent-primary cursor-pointer"
              @input="p.windSpeedTarget = Number(($event.target as HTMLInputElement).value); markWorldModified()"
            />
            <span class="font-mono font-bold text-foreground w-24 text-right shrink-0">{{ windSpeedText }}</span>
          </div>
        </div>

        <div class="p-3 rounded-xl bg-background border border-border/80 flex flex-col gap-2.5">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2 min-w-0">
              <span class="text-xs font-semibold text-foreground flex items-center gap-1.5 shrink-0">
                <GuideIcon :item-id="361" :size="14">
                  <Swords class="w-3.5 h-3.5 text-primary" />
                </GuideIcon>
                <span>{{ t('world.env.weather.currentInvasion') }}</span>
              </span>
              <button
                type="button"
                class="h-7 px-2.5 rounded-lg border border-border bg-card hover:bg-muted/60 text-xs flex items-center gap-1.5 cursor-pointer transition-colors"
                @click="invasionModalOpen = true"
              >
                <GuideIcon v-if="currentInvasionOption.itemId > 0" :item-id="currentInvasionOption.itemId" :size="13" />
                <span class="font-bold text-info-foreground">{{ currentInvasionOption.label }}</span>
                <span class="text-[11px] text-muted-foreground">{{ t('world.env.weather.change') }}</span>
                <ChevronRight class="w-3.5 h-3.5 text-muted-foreground" />
              </button>
            </div>
            <Button
              variant="outline"
              size="xs"
              class="h-6 text-[11px] px-2 border-border bg-card text-foreground hover:bg-muted"
              @click="clearInvasion"
            >
              {{ t('world.env.weather.clearInvasion') }}
            </Button>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
            <div class="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-card border border-border">
              <span class="text-muted-foreground">{{ t('world.env.weather.invasionRemaining') }}</span>
              <input
                v-model.number="p.invasionSize"
                type="number"
                min="0"
                class="w-20 h-7 text-center font-bold rounded border border-border bg-background text-foreground outline-none"
                @input="markWorldModified()"
              />
            </div>
            <div class="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-card border border-border">
              <span class="text-muted-foreground">{{ t('world.env.weather.invasionDelay') }}</span>
              <input
                v-model.number="p.invasionDelay"
                type="number"
                min="0"
                class="w-20 h-7 text-center font-bold rounded border border-border bg-background text-foreground outline-none"
                @input="markWorldModified()"
              />
            </div>
            <div class="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-card border border-border">
              <span class="text-muted-foreground">{{ t('world.env.weather.invasionCenterX') }}</span>
              <input
                v-model.number="p.invasionX"
                type="number"
                min="0"
                :max="p.maxTilesX"
                class="w-20 h-7 text-center font-mono font-bold rounded border border-border bg-background text-foreground outline-none"
                @input="markWorldModified()"
              />
            </div>
          </div>
        </div>
        <div
          v-if="worldData.version >= 174"
          class="grid grid-cols-1 lg:grid-cols-2 gap-2.5 text-xs"
        >
          <div class="p-2.5 rounded-xl bg-background border border-border/80 flex flex-col gap-2">
            <div class="flex items-center justify-between gap-2">
              <span class="font-semibold text-foreground">{{ t('world.env.weather.sandstormDuration') }}</span>
              <span class="font-mono text-[11px] text-info-foreground">
                {{ Math.round((p.sandstormSeverity || 0) * 100) }}%
              </span>
            </div>
            <div class="flex items-center gap-2">
              <input
                v-model.number="sandstormMinutes"
                type="number"
                min="0"
                class="w-16 h-7 text-center font-bold rounded-lg border border-border bg-card text-foreground outline-none"
              />
              <span class="text-muted-foreground shrink-0">{{ t('world.env.weather.minutes') }}</span>
              <input
                :value="p.sandstormSeverity"
                type="range"
                min="0"
                max="1"
                step="0.05"
                class="flex-1 min-w-0 accent-primary cursor-pointer"
                @input="p.sandstormSeverity = Number(($event.target as HTMLInputElement).value); p.sandstormIntendedSeverity = p.sandstormSeverity; markWorldModified()"
              />
            </div>
          </div>

          <div class="p-2.5 rounded-xl bg-background border border-border/80 flex flex-col gap-2">
            <div class="flex items-center justify-between gap-2">
              <span class="font-semibold text-foreground">{{ t('world.env.weather.extraEvents') }}</span>
              <div v-if="worldData.version >= 170" class="flex items-center gap-1.5">
                <span class="text-[11px] text-muted-foreground">{{ t('world.env.weather.partyingNpcs', { count: p.partyingNpcs.length }) }}</span>
                <Button
                  v-if="p.partyingNpcs.length > 0"
                  variant="outline"
                  size="xs"
                  class="h-5 text-[10px] px-1.5 border-border bg-card text-foreground"
                  @click="p.partyingNpcs = []; markWorldModified()"
                >
                  {{ t('world.env.weather.clear') }}
                </Button>
              </div>
            </div>
            <div v-if="worldData.version >= 291" class="grid grid-cols-2 gap-2">
              <label class="flex items-center justify-between gap-1.5 px-2 py-1 rounded-lg bg-card border border-border">
                <span class="text-muted-foreground">{{ t('world.env.weather.meteorShower') }}</span>
                <input
                  v-model.number="p.tempMeteorShowerCount"
                  type="number"
                  min="0"
                  class="w-16 h-6 text-center font-mono font-bold rounded border border-border bg-background text-foreground outline-none"
                  @input="markWorldModified()"
                />
              </label>
              <label class="flex items-center justify-between gap-1.5 px-2 py-1 rounded-lg bg-card border border-border">
                <span class="text-muted-foreground">{{ t('world.env.weather.coinRain') }}</span>
                <input
                  v-model.number="p.tempCoinRain"
                  type="number"
                  min="0"
                  class="w-16 h-6 text-center font-mono font-bold rounded border border-border bg-background text-foreground outline-none"
                  @input="markWorldModified()"
                />
              </label>
            </div>
            <span v-else class="text-[11px] text-muted-foreground">{{ t('world.env.weather.extraEventsRequires') }}</span>
          </div>
        </div>
      </CardContent>
    </Card>

    <Card v-else-if="activeSubTab === 'world'" class="bg-card border-border shadow-sm">
      <CardHeader class="p-3 pb-2">
        <CardTitle class="text-xs font-bold text-foreground flex items-center gap-1.5">
          <GuideIcon :item-id="393" :size="14">
            <Compass class="w-3.5 h-3.5 text-primary" />
          </GuideIcon>
          <span>{{ t('world.env.titles.world') }}</span>
        </CardTitle>
      </CardHeader>
      <CardContent class="p-3 pt-0 flex flex-col gap-3">
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
          <div class="p-2.5 rounded-xl bg-background border border-border/80 flex flex-col gap-1.5">
            <div class="flex items-center justify-between gap-1.5">
              <span class="font-semibold text-foreground">{{ t('world.env.world.spawnPoint') }}</span>
              <button
                type="button"
                class="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-card hover:bg-info-soft border border-border text-[10px] font-semibold text-info-foreground transition-colors cursor-pointer"
                :title="t('world.env.world.pickSpawnTitle')"
                @click="openInteractiveWorldMap({ pickMode: 'spawn' })"
              >
                <MapPin class="w-3 h-3 text-[#F43F5E]" />
                <span>{{ t('world.env.world.pickOnMap') }}</span>
              </button>
            </div>
            <div class="flex items-center gap-1.5">
              <input
                v-model.number="p.spawnX"
                type="number"
                min="0"
                :max="p.maxTilesX"
                class="w-full h-7 text-center font-mono font-bold rounded-lg border border-border bg-card text-foreground outline-none"
                @input="markWorldModified()"
              />
              <span class="text-muted-foreground">,</span>
              <input
                v-model.number="p.spawnY"
                type="number"
                min="0"
                :max="p.maxTilesY"
                class="w-full h-7 text-center font-mono font-bold rounded-lg border border-border bg-card text-foreground outline-none"
                @input="markWorldModified()"
              />
            </div>
          </div>

          <div class="p-2.5 rounded-xl bg-background border border-border/80 flex flex-col gap-1.5">
            <div class="flex items-center justify-between gap-1.5">
              <span class="font-semibold text-foreground">{{ t('world.env.world.dungeonEntrance') }}</span>
              <button
                type="button"
                class="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-card hover:bg-info-soft border border-border text-[10px] font-semibold text-info-foreground transition-colors cursor-pointer"
                :title="t('world.env.world.pickDungeonTitle')"
                @click="openInteractiveWorldMap({ pickMode: 'dungeon' })"
              >
                <MapPin class="w-3 h-3 text-[#9333EA]" />
                <span>{{ t('world.env.world.pickOnMap') }}</span>
              </button>
            </div>
            <div class="flex items-center gap-1.5">
              <input
                v-model.number="p.dungeonX"
                type="number"
                min="-1"
                :max="p.maxTilesX"
                class="w-full h-7 text-center font-mono font-bold rounded-lg border border-border bg-card text-foreground outline-none"
                @input="markWorldModified()"
              />
              <span class="text-muted-foreground">,</span>
              <input
                v-model.number="p.dungeonY"
                type="number"
                min="-1"
                :max="p.maxTilesY"
                class="w-full h-7 text-center font-mono font-bold rounded-lg border border-border bg-card text-foreground outline-none"
                @input="markWorldModified()"
              />
            </div>
          </div>

          <div class="p-2.5 rounded-xl bg-background border border-border/80 flex flex-col gap-1.5">
            <span class="font-semibold text-foreground">{{ t('world.env.world.layerHeights') }}</span>
            <div class="h-7 px-2.5 rounded-lg border border-border bg-card font-mono text-foreground flex items-center justify-between">
              <span>{{ t('world.env.world.surface', { value: Math.round(p.surfaceLayer) }) }}</span>
              <span class="text-muted-foreground">{{ t('world.env.world.cavern', { value: Math.round(p.rockLayer) }) }}</span>
            </div>
          </div>
        </div>

        <div class="p-3 rounded-xl bg-background border border-border/80 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
          <div class="flex items-center justify-between p-2 rounded-lg bg-card border border-border">
            <span class="font-medium text-foreground flex items-center gap-1.5">
              <GuideIcon :item-id="115" :size="14" />
              <span>{{ t('world.env.world.shadowOrbSmashed') }}</span>
            </span>
            <Switch
              :checked="p.shadowOrbSmashed"
              @update:checked="(val: boolean) => { if (p) { p.shadowOrbSmashed = val; markWorldModified(); } }"
            />
          </div>

          <div class="flex items-center justify-between p-2 rounded-lg bg-card border border-border">
            <span class="font-medium text-foreground flex items-center gap-1.5">
              <GuideIcon :item-id="116" :size="14" />
              <span>{{ t('world.env.world.spawnMeteor') }}</span>
            </span>
            <Switch
              :checked="p.spawnMeteor"
              @update:checked="(val: boolean) => { if (p) { p.spawnMeteor = val; markWorldModified(); } }"
            />
          </div>

          <div class="flex items-center justify-between gap-2 p-2 rounded-lg bg-card border border-border">
            <div class="flex items-center gap-1.5 min-w-0">
              <span class="text-[11px] text-muted-foreground shrink-0">{{ t('world.env.world.orbCount') }}</span>
              <input
                v-model.number="p.shadowOrbCount"
                type="number"
                min="0"
                max="2"
                class="w-11 h-6.5 text-center font-bold rounded border border-border bg-background text-foreground outline-none"
                :title="t('world.env.world.orbCountTitle')"
                @input="markWorldModified()"
              />
            </div>
            <div class="flex items-center gap-1.5 min-w-0">
              <span class="text-[11px] text-muted-foreground shrink-0">{{ t('world.env.world.altarCount') }}</span>
              <input
                v-model.number="p.altarCount"
                type="number"
                min="0"
                class="w-12 h-6.5 text-center font-bold rounded border border-border bg-background text-foreground outline-none"
                :title="t('world.env.world.altarCountTitle')"
                @input="markWorldModified()"
              />
            </div>
          </div>

          <div class="flex items-center justify-between gap-2 p-2 rounded-lg bg-card border border-border">
            <span class="font-medium text-foreground shrink-0">{{ t('world.env.world.cultistDelay') }}</span>
            <div class="flex items-center gap-1">
              <input
                v-model.number="p.cultistDelay"
                type="number"
                min="0"
                class="w-16 h-6.5 text-center font-bold rounded border border-border bg-background text-foreground outline-none"
                @input="markWorldModified()"
              />
              <Button
                variant="outline"
                size="xs"
                class="h-6 text-[10px] px-1.5 border-border bg-card text-foreground"
                @click="p.cultistDelay = 0; markWorldModified(); showToast(t('world.env.toast.cultistReset'))"
              >
                {{ t('world.env.world.resetCultist') }}
              </Button>
            </div>
          </div>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
          <div
            v-if="worldData.version >= 216"
            class="p-3 rounded-xl bg-background border border-border/80 flex flex-col gap-2"
          >
            <span class="font-semibold text-foreground">{{ t('world.env.world.preHardmodeOres') }}</span>
            <div class="grid grid-cols-2 gap-2">
              <div
                v-for="tier in preHardmodeOreTiers"
                :key="tier.key"
                class="p-2 rounded-lg bg-card border border-border flex flex-col gap-1.5"
              >
                <span class="text-[11px] font-semibold text-muted-foreground">{{ tier.label }}</span>
                <div class="grid grid-cols-2 gap-1">
                  <button
                    v-for="opt in tier.options"
                    :key="opt.tileId"
                    type="button"
                    :class="[
                      'py-1 px-1.5 rounded-md border flex items-center justify-center gap-1 transition-colors cursor-pointer',
                      p[tier.key] === opt.tileId
                        ? 'bg-info-soft text-info-foreground border-info-border font-bold'
                        : 'bg-background text-foreground border-border hover:bg-muted',
                    ]"
                    @click="p[tier.key] = opt.tileId; markWorldModified()"
                  >
                    <GuideIcon :item-id="opt.itemId" :size="13" />
                    <span>{{ opt.label }}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div
            :class="[
              'p-3 rounded-xl bg-background border border-border/80 flex flex-col gap-2',
              worldData.version < 216 ? 'lg:col-span-2' : '',
            ]"
          >
            <span class="font-semibold text-foreground">{{ t('world.env.world.hardmodeOres') }}</span>
            <div class="flex flex-col gap-2">
              <div
                v-for="tier in hardmodeOreTiers"
                :key="tier.key"
                class="p-2 rounded-lg bg-card border border-border flex flex-col gap-1.5"
              >
                <span class="text-[11px] font-semibold text-muted-foreground">{{ tier.label }}</span>
                <div class="grid grid-cols-3 gap-1">
                  <button
                    v-for="opt in tier.options"
                    :key="opt.tileId"
                    type="button"
                    :class="[
                      'py-1 px-1 rounded-md border flex items-center justify-center gap-1 transition-colors cursor-pointer text-[11px]',
                      p[tier.key] === opt.tileId
                        ? 'bg-info-soft text-info-foreground border-info-border font-bold'
                        : 'bg-background text-foreground border-border hover:bg-muted',
                    ]"
                    @click="p[tier.key] = opt.tileId; markWorldModified()"
                  >
                    <GuideIcon v-if="opt.itemId > 0" :item-id="opt.itemId" :size="12" />
                    <span class="truncate">{{ opt.label }}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div
          v-if="worldData.version >= 297 && p.teamBasedSpawnsSeed"
          class="p-3 rounded-xl bg-secondary/20 border border-highlight/40 flex flex-col gap-2 text-xs"
        >
          <div class="flex items-center justify-between gap-2">
            <span class="font-semibold text-foreground">{{ t('world.env.world.teamSpawnsTitle') }}</span>
            <Button
              variant="outline"
              size="xs"
              :disabled="p.teamSpawns.length >= 6"
              class="h-6 text-[11px] px-2 border-border bg-card text-foreground gap-1"
              @click="addTeamSpawn"
            >
              <Plus class="w-3 h-3" />
              <span>{{ t('world.env.world.addTeamSpawn') }}</span>
            </Button>
          </div>
          <div v-if="p.teamSpawns.length === 0" class="text-[11px] text-muted-foreground">
            {{ t('world.env.world.noTeamSpawns') }}
          </div>
          <div v-else class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            <div
              v-for="(sp, idx) in p.teamSpawns"
              :key="idx"
              class="p-2 rounded-lg bg-card border border-border flex items-center justify-between gap-1.5"
            >
              <span class="flex items-center gap-1.5 shrink-0 font-medium text-foreground">
                <span
                  class="w-2.5 h-2.5 rounded-full border border-black/15"
                  :style="{ background: TEAM_SPAWN_COLORS[idx]?.dot ?? 'rgb(var(--tf-primary))' }"
                ></span>
                <span>{{ TEAM_SPAWN_COLORS[idx] ? t(TEAM_SPAWN_COLORS[idx].labelKey) : t('world.env.world.teamFallback', { index: idx + 1 }) }}</span>
              </span>
              <div class="flex items-center gap-1">
                <input
                  v-model.number="sp.x"
                  type="number"
                  min="0"
                  :max="p.maxTilesX"
                  class="w-14 h-6 text-center font-mono font-bold rounded border border-border bg-background text-foreground outline-none"
                  @input="markWorldModified()"
                />
                <input
                  v-model.number="sp.y"
                  type="number"
                  min="0"
                  :max="p.maxTilesY"
                  class="w-14 h-6 text-center font-mono font-bold rounded border border-border bg-background text-foreground outline-none"
                  @input="markWorldModified()"
                />
                <button
                  type="button"
                  class="p-1 text-muted-foreground hover:text-danger-foreground cursor-pointer"
                  @click="removeTeamSpawn(idx)"
                >
                  <Trash2 class="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>

    <Card v-else class="bg-card border-border shadow-sm">
      <CardHeader class="p-3 pb-2">
        <CardTitle class="text-xs font-bold text-foreground flex items-center gap-1.5">
          <GuideIcon :item-id="4765" :size="14">
            <Palette class="w-3.5 h-3.5 text-highlight" />
          </GuideIcon>
          <span>{{ t('world.env.titles.appearance') }}</span>
        </CardTitle>
      </CardHeader>
      <CardContent class="p-3 pt-0 grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
        <div class="p-3 rounded-xl bg-background border border-border/80 flex flex-col gap-2">
          <span class="text-[11px] font-bold text-muted-foreground">{{ t('world.env.appearance.surfaceBg') }}</span>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              v-for="field in SURFACE_BG_FIELDS"
              :key="field.id"
              type="button"
              :disabled="worldData.version < field.minVersion"
              :class="[
                'p-2 rounded-lg border bg-card border-border flex items-center justify-between gap-2 transition-colors',
                worldData.version < field.minVersion
                  ? 'opacity-55 cursor-not-allowed'
                  : 'hover:bg-muted/60 cursor-pointer',
              ]"
              @click="worldData.version >= field.minVersion && openBgFieldModal(field)"
            >
              <span class="flex items-center gap-1.5 font-medium text-foreground min-w-0">
                <GuideIcon :item-id="field.itemId" :size="14" />
                <span class="truncate">{{ t(field.labelKey) }}</span>
              </span>
              <span class="inline-flex items-center gap-1 font-mono font-bold text-info-foreground shrink-0">
                <span>#{{ getBgFieldValue(field) }}</span>
                <ChevronRight class="w-3.5 h-3.5 text-muted-foreground" />
              </span>
            </button>
          </div>
        </div>

        <div class="flex flex-col gap-3">
          <div class="p-3 rounded-xl bg-background border border-border/80 flex flex-col gap-2">
            <span class="text-[11px] font-bold text-muted-foreground">{{ t('world.env.appearance.undergroundBg') }}</span>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                v-for="field in UNDERGROUND_BG_FIELDS"
                :key="field.id"
                type="button"
                class="p-2 rounded-lg border bg-card border-border hover:bg-muted/60 flex items-center justify-between gap-2 transition-colors cursor-pointer"
                @click="openBgFieldModal(field)"
              >
                <span class="flex items-center gap-1.5 font-medium text-foreground min-w-0">
                  <GuideIcon :item-id="field.itemId" :size="14" />
                  <span class="truncate">{{ t(field.labelKey) }}</span>
                </span>
                <span class="inline-flex items-center gap-1 font-mono font-bold text-info-foreground shrink-0">
                  <span>#{{ getBgFieldValue(field) }}</span>
                  <ChevronRight class="w-3.5 h-3.5 text-muted-foreground" />
                </span>
              </button>

              <label class="p-2 rounded-lg border bg-card border-border flex items-center justify-between gap-2">
                <span class="font-medium text-foreground">{{ t('world.env.appearance.cloudBg') }}</span>
                <input
                  v-model.number="p.cloudBgActive"
                  type="number"
                  class="w-16 h-6 text-center font-mono font-bold rounded border border-border bg-background text-foreground outline-none"
                  @input="markWorldModified()"
                />
              </label>
            </div>
          </div>

          <div class="p-3 rounded-xl bg-secondary/20 border border-highlight/40 flex flex-col gap-2.5">
            <div class="flex flex-col gap-1.5">
              <div class="flex items-center justify-between">
                <span class="text-[11px] font-bold text-muted-foreground">{{ t('world.env.appearance.treePartitions') }}</span>
                <span class="text-[10px] font-mono text-muted-foreground">
                  {{ t('world.env.appearance.boundaryX', { values: p.treeX.join(' / ') }) }}
                </span>
              </div>
              <div class="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                <button
                  v-for="(val, idx) in p.treeStyle"
                  :key="idx"
                  type="button"
                  class="p-2 rounded-lg border bg-card border-border hover:bg-muted/60 flex items-center justify-between gap-1 cursor-pointer"
                  @click="openPartitionStyleModal('tree', idx)"
                >
                  <span class="text-[11px] text-foreground">{{ t('world.env.appearance.partition', { index: idx + 1 }) }}</span>
                  <span class="font-mono font-bold text-info-foreground">#{{ val }}</span>
                </button>
              </div>
            </div>

            <div class="flex flex-col gap-1.5 pt-2 border-t border-highlight/30">
              <div class="flex items-center justify-between">
                <span class="text-[11px] font-bold text-muted-foreground">{{ t('world.env.appearance.cavePartitions') }}</span>
                <span class="text-[10px] font-mono text-muted-foreground">
                  {{ t('world.env.appearance.boundaryX', { values: p.caveBackX.join(' / ') }) }}
                </span>
              </div>
              <div class="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                <button
                  v-for="(val, idx) in p.caveBackStyle"
                  :key="idx"
                  type="button"
                  class="p-2 rounded-lg border bg-card border-border hover:bg-muted/60 flex items-center justify-between gap-1 cursor-pointer"
                  @click="openPartitionStyleModal('cave', idx)"
                >
                  <span class="text-[11px] text-foreground">{{ t('world.env.appearance.partition', { index: idx + 1 }) }}</span>
                  <span class="font-mono font-bold text-info-foreground">#{{ val }}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
    </div>

    <AppModal
      :open="moonPhaseModalOpen"
      :title="t('world.env.time.moonPhaseModalTitle')"
      max-width-class="max-w-md"
      body-class="p-2.5 overflow-y-auto overscroll-contain grid grid-cols-2 sm:grid-cols-4 gap-1.5 content-start"
      @close="moonPhaseModalOpen = false"
    >
      <template #icon>
        <GuideIcon :item-id="3096" :size="16">
          <Moon class="w-4 h-4 text-primary" />
        </GuideIcon>
      </template>

      <button
        v-for="(label, idx) in moonPhaseOptions"
        :key="idx"
        type="button"
        :class="[
          'p-2 rounded-lg border text-xs flex items-center justify-between gap-1.5 transition-all cursor-pointer',
          p.moonPhase === idx
            ? 'bg-info-soft text-info-foreground border-info-border font-bold shadow-2xs'
            : 'bg-background text-foreground font-semibold border-border hover:bg-muted',
        ]"
        @click="p.moonPhase = idx; markWorldModified(); moonPhaseModalOpen = false"
      >
        <span class="truncate">{{ label }}</span>
        <span class="text-[10px] font-mono opacity-70 shrink-0">#{{ idx }}</span>
      </button>
    </AppModal>

    <AppModal
      :open="moonStyleModalOpen"
      :title="t('world.env.time.moonStyleModalTitle')"
      max-width-class="max-w-md"
      body-class="p-2.5 overflow-y-auto overscroll-contain grid grid-cols-3 gap-1.5 content-start"
      @close="moonStyleModalOpen = false"
    >
      <template #icon>
        <GuideIcon :item-id="5381" :size="16">
          <Moon class="w-4 h-4 text-highlight" />
        </GuideIcon>
      </template>

      <button
        v-for="(label, idx) in moonStyleOptions"
        :key="idx"
        type="button"
        :class="[
          'p-2 rounded-lg border text-xs flex items-center justify-between gap-1.5 transition-all cursor-pointer',
          p.moonType === idx
            ? 'bg-info-soft text-info-foreground border-info-border font-bold shadow-2xs'
            : 'bg-background text-foreground font-semibold border-border hover:bg-muted',
        ]"
        @click="p.moonType = idx; markWorldModified(); moonStyleModalOpen = false"
      >
        <span class="truncate">{{ label }}</span>
        <span class="text-[10px] font-mono opacity-70 shrink-0">#{{ idx }}</span>
      </button>
    </AppModal>

    <AppModal
      :open="invasionModalOpen"
      :title="t('world.env.weather.invasionModalTitle')"
      max-width-class="max-w-sm"
      body-class="p-2.5 overflow-y-auto overscroll-contain grid grid-cols-1 sm:grid-cols-2 gap-1.5 content-start"
      @close="invasionModalOpen = false"
    >
      <template #icon>
        <GuideIcon :item-id="361" :size="16">
          <Swords class="w-4 h-4 text-primary" />
        </GuideIcon>
      </template>

      <button
        v-for="inv in invasionOptions"
        :key="inv.val"
        type="button"
        :class="[
          'p-2 rounded-lg border text-xs flex items-center gap-2 transition-all cursor-pointer text-left',
          p.invasionType === inv.val
            ? 'bg-info-soft text-info-foreground border-info-border font-bold shadow-2xs'
            : 'bg-background text-foreground font-semibold border-border hover:bg-muted',
        ]"
        @click="selectInvasion(inv.val)"
      >
        <GuideIcon v-if="inv.itemId > 0" :item-id="inv.itemId" :size="15" />
        <span class="truncate flex-1">{{ inv.label }}</span>
      </button>
    </AppModal>

    <AppModal
      :open="styleModalTarget !== null"
      :title="styleModalTarget ? styleModalTarget.getTitle() : t('world.env.appearance.styleModalDefault')"
      max-width-class="max-w-sm"
      body-class="p-2.5 overflow-y-auto overscroll-contain grid grid-cols-3 sm:grid-cols-4 gap-1.5 content-start"
      @close="styleModalTarget = null"
    >
      <template v-if="styleModalTarget">
        <button
          v-for="n in styleModalTarget.max + 1"
          :key="n - 1"
          type="button"
          :class="[
            'p-2 rounded-lg border text-xs font-mono flex items-center justify-center transition-all cursor-pointer',
            styleModalTarget.getValue() === n - 1
              ? 'bg-info-soft text-info-foreground border-info-border font-bold shadow-2xs'
              : 'bg-background text-foreground font-semibold border-border hover:bg-muted',
          ]"
          @click="styleModalTarget.setValue(n - 1); styleModalTarget = null"
        >
          {{ t('world.env.appearance.styleOption', { index: n - 1 }) }}
        </button>
      </template>
    </AppModal>
  </div>
</template>
