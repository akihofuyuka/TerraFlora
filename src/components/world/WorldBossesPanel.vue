<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { BookOpen, Flag, Sparkles, Swords } from 'lucide-vue-next';
import { markWorldModified, showToast, store } from '@/store';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import GuideIcon from '@/components/guide/GuideIcon.vue';
import WorldKillsPanel from './WorldKillsPanel.vue';
import WorldBestiaryPanel from './WorldBestiaryPanel.vue';
import SlidingIndicator from '@/components/ui/SlidingIndicator.vue';
import { useSlidingTabs } from '@/utils/motion';

const { t } = useI18n();

const worldData = computed(() => store.worldData);
const p = computed(() => store.worldData?.props ?? null);

const activeSubTab = ref<'boss' | 'events' | 'kills' | 'bestiary'>('boss');

const subTabs = computed(() => {
  const tabs: Array<{ id: 'boss' | 'events' | 'kills' | 'bestiary'; label: string; itemId: number }> = [
    { id: 'boss', label: t('world.bosses.subTabs.boss'), itemId: 43 },
    { id: 'events', label: t('world.bosses.subTabs.events'), itemId: 3601 },
    { id: 'kills', label: t('world.bosses.subTabs.kills'), itemId: 1615 },
  ];
  if (worldData.value?.canEditBestiary) {
    tabs.push({ id: 'bestiary', label: t('world.bosses.subTabs.bestiary'), itemId: 4767 });
  }
  return tabs;
});

const {
  barRef: subTabBarRef,
  indicator: subTabIndicator,
  animClass: subTabAnimClass,
  tabAttr: subTabAttr,
} = useSlidingTabs({
  order: ['boss', 'events', 'kills', 'bestiary'] as const,
  current: () => activeSubTab.value,
  deps: [() => subTabs.value],
  mode: 'underline',
});

const preHardmodeBosses = computed(() => [
  { key: 'downedSlimeKing' as const, label: t('world.bosses.pre.slimeKing'), minVersion: 118, itemId: 560 },
  { key: 'downedBoss1' as const, label: t('world.bosses.pre.eyeOfCthulhu'), minVersion: 0, itemId: 43 },
  {
    key: 'downedBoss2' as const,
    label: p.value?.isCrimson ? t('world.bosses.pre.brainOfCthulhu') : t('world.bosses.pre.eaterOfWorlds'),
    minVersion: 0,
    itemId: p.value?.isCrimson ? 1331 : 70,
  },
  { key: 'downedQueenBee' as const, label: t('world.bosses.pre.queenBee'), minVersion: 0, itemId: 1133 },
  { key: 'downedBoss3' as const, label: t('world.bosses.pre.skeletron'), minVersion: 0, itemId: 1307 },
  { key: 'downedDeerclops' as const, label: t('world.bosses.pre.deerclops'), minVersion: 240, itemId: 5120 },
  { key: 'hardMode' as const, label: t('world.bosses.pre.wallOfFlesh'), minVersion: 0, itemId: 267 },
]);

const hardmodeBosses = computed(() => [
  { key: 'downedQueenSlime' as const, label: t('world.bosses.hard.queenSlime'), minVersion: 223, itemId: 4988 },
  { key: 'downedMechBoss1' as const, label: t('world.bosses.hard.destroyer'), minVersion: 0, itemId: 556 },
  { key: 'downedMechBoss2' as const, label: t('world.bosses.hard.twins'), minVersion: 0, itemId: 544 },
  { key: 'downedMechBoss3' as const, label: t('world.bosses.hard.skeletronPrime'), minVersion: 0, itemId: 557 },
  { key: 'downedMechBossAny' as const, label: t('world.bosses.hard.anyMech'), minVersion: 0, itemId: 556 },
  { key: 'downedPlantBoss' as const, label: t('world.bosses.hard.plantera'), minVersion: 0, itemId: 2109 },
  { key: 'downedGolemBoss' as const, label: t('world.bosses.hard.golem'), minVersion: 0, itemId: 1293 },
  { key: 'downedFishron' as const, label: t('world.bosses.hard.dukeFishron'), minVersion: 131, itemId: 2673 },
  { key: 'downedEmpressOfLight' as const, label: t('world.bosses.hard.empressOfLight'), minVersion: 223, itemId: 4961 },
  { key: 'downedAncientCultist' as const, label: t('world.bosses.hard.lunaticCultist'), minVersion: 140, itemId: 3372 },
  { key: 'downedMoonlord' as const, label: t('world.bosses.hard.moonLord'), minVersion: 140, itemId: 3601 },
]);

const eventBosses = computed(() => [
  { key: 'downedGoblins' as const, label: t('world.bosses.events.goblins'), minVersion: 0, itemId: 361 },
  { key: 'downedFrost' as const, label: t('world.bosses.events.frostLegion'), minVersion: 0, itemId: 602 },
  { key: 'downedPirates' as const, label: t('world.bosses.events.pirates'), minVersion: 0, itemId: 1315 },
  { key: 'downedClown' as const, label: t('world.bosses.events.clown'), minVersion: 0, itemId: 4271 },
  { key: 'downedMartians' as const, label: t('world.bosses.events.martians'), minVersion: 140, itemId: 3358 },
  { key: 'downedHalloweenTree' as const, label: t('world.bosses.events.mourningWood'), minVersion: 131, itemId: 1855 },
  { key: 'downedHalloweenKing' as const, label: t('world.bosses.events.pumpking'), minVersion: 131, itemId: 1856 },
  { key: 'downedChristmasTree' as const, label: t('world.bosses.events.everscream'), minVersion: 140, itemId: 1962 },
  { key: 'downedChristmasSantank' as const, label: t('world.bosses.events.santaNk1'), minVersion: 140, itemId: 1961 },
  { key: 'downedChristmasIceQueen' as const, label: t('world.bosses.events.iceQueen'), minVersion: 131, itemId: 1960 },
  { key: 'downedDD2InvasionT1' as const, label: t('world.bosses.events.dd2T1'), minVersion: 178, itemId: 3867 },
  { key: 'downedDD2InvasionT2' as const, label: t('world.bosses.events.dd2T2'), minVersion: 178, itemId: 3868 },
  { key: 'downedDD2InvasionT3' as const, label: t('world.bosses.events.dd2T3'), minVersion: 178, itemId: 3866 },
]);

const pillarItems = computed(() => [
  { downedKey: 'downedTowerSolar' as const, activeKey: 'towerActiveSolar' as const, label: t('world.bosses.pillars.solar'), itemId: 3458 },
  { downedKey: 'downedTowerVortex' as const, activeKey: 'towerActiveVortex' as const, label: t('world.bosses.pillars.vortex'), itemId: 3456 },
  { downedKey: 'downedTowerNebula' as const, activeKey: 'towerActiveNebula' as const, label: t('world.bosses.pillars.nebula'), itemId: 3457 },
  { downedKey: 'downedTowerStardust' as const, activeKey: 'towerActiveStardust' as const, label: t('world.bosses.pillars.stardust'), itemId: 3459 },
]);

function toggleBoss(key: keyof NonNullable<typeof p.value>, val: boolean) {
  if (!p.value) return;
  (p.value[key] as boolean) = val;
  if (
    val &&
    (key === 'downedMechBoss1' || key === 'downedMechBoss2' || key === 'downedMechBoss3')
  ) {
    p.value.downedMechBossAny = true;
  }
  markWorldModified();
}

function markAllPreHardmode() {
  if (!p.value || !worldData.value) return;
  for (const b of preHardmodeBosses.value) {
    if (worldData.value.version >= b.minVersion) {
      p.value[b.key] = true;
    }
  }
  markWorldModified();
  showToast(t('world.bosses.toast.preHardmodeMarked'));
}

function markAllBossesDefeated() {
  if (!p.value || !worldData.value) return;
  const v = worldData.value.version;
  for (const list of [preHardmodeBosses.value, hardmodeBosses.value, eventBosses.value]) {
    for (const b of list) {
      if (v >= b.minVersion) {
        p.value[b.key] = true;
      }
    }
  }
  for (const pil of pillarItems.value) {
    p.value[pil.downedKey] = true;
  }
  markWorldModified();
  showToast(t('world.bosses.toast.allMarked'));
}

function resetAllBosses() {
  if (!p.value) return;
  for (const list of [preHardmodeBosses.value, hardmodeBosses.value, eventBosses.value]) {
    for (const b of list) {
      p.value[b.key] = false;
    }
  }
  for (const pil of pillarItems.value) {
    p.value[pil.downedKey] = false;
    p.value[pil.activeKey] = false;
  }
  p.value.lunarApocalypseIsUp = false;
  markWorldModified();
  showToast(t('world.bosses.toast.allReset'));
}

function clearLunarEvent() {
  if (!p.value) return;
  for (const pil of pillarItems.value) {
    p.value[pil.activeKey] = false;
  }
  p.value.lunarApocalypseIsUp = false;
  markWorldModified();
  showToast(t('world.bosses.toast.lunarCleared'));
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
          <Swords v-if="tab.id === 'boss'" class="w-3.5 h-3.5 text-primary" />
          <Flag v-else-if="tab.id === 'kills'" class="w-3.5 h-3.5 text-primary" />
          <BookOpen v-else-if="tab.id === 'bestiary'" class="w-3.5 h-3.5 text-primary" />
          <Sparkles v-else class="w-3.5 h-3.5 text-highlight" />
        </GuideIcon>
        <span>{{ tab.label }}</span>
      </button>
    </div>

    <Card :key="activeSubTab" :class="['bg-card border-border shadow-sm', subTabAnimClass]">
      <CardHeader class="p-3 pb-2 flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle class="text-xs font-bold text-foreground flex items-center gap-1.5">
          <GuideIcon
            :item-id="activeSubTab === 'boss' ? 43 : activeSubTab === 'kills' ? 1615 : activeSubTab === 'bestiary' ? 4767 : 3601"
            :size="14"
           
          >
            <Swords class="w-3.5 h-3.5 text-primary" />
          </GuideIcon>
          <span>
            {{
              activeSubTab === 'boss'
                ? t('world.bosses.titles.boss')
                : activeSubTab === 'kills'
                  ? t('world.bosses.titles.kills')
                  : activeSubTab === 'bestiary'
                    ? t('world.bosses.titles.bestiary')
                    : t('world.bosses.titles.events')
            }}
          </span>
        </CardTitle>

        <div v-if="activeSubTab === 'boss' || activeSubTab === 'events'" class="flex items-center gap-1.5">
          <Button
            variant="outline"
            size="xs"
            class="h-6 text-xs border-border bg-card text-foreground hover:bg-muted"
            @click="markAllPreHardmode"
          >
            {{ t('world.bosses.actions.allPreHardmode') }}
          </Button>
          <Button
            variant="secondary"
            size="xs"
            class="h-6 text-xs text-primary bg-secondary/40 hover:bg-secondary font-semibold"
            @click="markAllBossesDefeated"
          >
            {{ t('world.bosses.actions.defeatAll') }}
          </Button>
          <Button
            variant="outline"
            size="xs"
            class="h-6 text-xs border-border bg-card text-muted-foreground hover:text-foreground hover:bg-muted"
            @click="resetAllBosses"
          >
            {{ t('world.bosses.actions.resetAll') }}
          </Button>
        </div>
      </CardHeader>

      <CardContent v-if="activeSubTab === 'boss'" class="p-3 pt-0 grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div class="p-3 rounded-xl bg-background border border-border/80 flex flex-col gap-2">
          <span class="text-[11px] font-bold text-muted-foreground">{{ t('world.bosses.sections.preHardmode') }}</span>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div
              v-for="(b, idx) in preHardmodeBosses"
              :key="b.key"
              :class="[
                'flex items-center justify-between p-2 rounded-lg bg-card border border-border text-xs gap-2',
                idx === preHardmodeBosses.length - 1 ? 'sm:col-span-2' : '',
                worldData.version < b.minVersion ? 'opacity-60' : '',
              ]"
            >
              <span class="font-medium text-foreground flex items-center gap-1.5 min-w-0">
                <GuideIcon :item-id="b.itemId" :size="14" />
                <span class="truncate">{{ b.label }}</span>
              </span>
              <Switch
                :checked="p[b.key]"
                :disabled="worldData.version < b.minVersion"
                @update:checked="(val: boolean) => toggleBoss(b.key, val)"
              />
            </div>
          </div>
        </div>

        <div class="p-3 rounded-xl bg-background border border-border/80 flex flex-col gap-2">
          <span class="text-[11px] font-bold text-muted-foreground">{{ t('world.bosses.sections.hardmode') }}</span>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div
              v-for="b in hardmodeBosses"
              :key="b.key"
              :class="[
                'flex items-center justify-between p-2 rounded-lg bg-card border border-border text-xs gap-2',
                worldData.version < b.minVersion ? 'opacity-60' : '',
              ]"
            >
              <span class="font-medium text-foreground flex items-center gap-1.5 min-w-0">
                <GuideIcon :item-id="b.itemId" :size="14" />
                <span class="truncate">{{ b.label }}</span>
              </span>
              <Switch
                :checked="p[b.key]"
                :disabled="worldData.version < b.minVersion"
                @update:checked="(val: boolean) => toggleBoss(b.key, val)"
              />
            </div>
          </div>
        </div>
      </CardContent>

      <CardContent v-else-if="activeSubTab === 'events'" class="p-3 pt-0 grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div class="p-3 rounded-xl bg-background border border-border/80 flex flex-col gap-2">
          <span class="text-[11px] font-bold text-muted-foreground">{{ t('world.bosses.sections.invasions') }}</span>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div
              v-for="ev in eventBosses"
              :key="ev.key"
              :class="[
                'flex items-center justify-between p-2 rounded-lg bg-card border border-border text-xs gap-2',
                worldData.version < ev.minVersion ? 'opacity-60' : '',
              ]"
            >
              <span class="font-medium text-foreground flex items-center gap-1.5 min-w-0">
                <GuideIcon :item-id="ev.itemId" :size="14" />
                <span class="truncate">{{ ev.label }}</span>
              </span>
              <Switch
                :checked="p[ev.key]"
                :disabled="worldData.version < ev.minVersion"
                @update:checked="(val: boolean) => toggleBoss(ev.key, val)"
              />
            </div>
          </div>
        </div>

        <div class="p-3 rounded-xl bg-secondary/20 border border-highlight/40 flex flex-col gap-2">
          <div class="flex items-center justify-between gap-2">
            <span class="text-[11px] font-bold text-muted-foreground">{{ t('world.bosses.sections.pillars') }}</span>
            <Button
              variant="outline"
              size="xs"
              class="h-6 text-[11px] px-2 border-border bg-card text-foreground hover:bg-muted"
              @click="clearLunarEvent"
            >
              {{ t('world.bosses.actions.clearLunar') }}
            </Button>
          </div>

          <div class="flex flex-col gap-2">
            <div
              v-for="pil in pillarItems"
              :key="pil.downedKey"
              class="flex flex-wrap items-center justify-between p-2 rounded-lg bg-card border border-border text-xs gap-2"
            >
              <span class="font-medium text-foreground flex items-center gap-1.5">
                <GuideIcon :item-id="pil.itemId" :size="14" />
                <span>{{ pil.label }}</span>
              </span>
              <div class="flex items-center gap-3 shrink-0">
                <label class="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <span>{{ t('world.bosses.pillarStatus.defeated') }}</span>
                  <Switch
                    :checked="p[pil.downedKey]"
                    @update:checked="(val: boolean) => { if (p) { p[pil.downedKey] = val; markWorldModified(); } }"
                  />
                </label>
                <label class="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <span>{{ t('world.bosses.pillarStatus.active') }}</span>
                  <Switch
                    :checked="p[pil.activeKey]"
                    @update:checked="(val: boolean) => { if (p) { p[pil.activeKey] = val; markWorldModified(); } }"
                  />
                </label>
              </div>
            </div>
          </div>

          <div class="flex items-center justify-between p-2 rounded-lg bg-card border border-border text-xs mt-auto">
            <span class="font-medium text-foreground flex items-center gap-1.5">
              <GuideIcon :item-id="3601" :size="14" />
              <span>{{ t('world.bosses.pillarStatus.lunarActive') }}</span>
            </span>
            <Switch
              :checked="p.lunarApocalypseIsUp"
              @update:checked="(val: boolean) => { if (p) { p.lunarApocalypseIsUp = val; markWorldModified(); } }"
            />
          </div>
        </div>
      </CardContent>

      <CardContent v-else-if="activeSubTab === 'kills'" class="p-3 pt-0">
        <WorldKillsPanel />
      </CardContent>

      <CardContent v-else-if="worldData.canEditBestiary" class="p-3 pt-0">
        <WorldBestiaryPanel />
      </CardContent>
    </Card>
  </div>
</template>
