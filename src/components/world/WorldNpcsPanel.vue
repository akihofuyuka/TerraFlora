<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { ChevronRight, Home, Search, Users } from 'lucide-vue-next';
import { ANGLER_QUEST_FISH } from '@/core/wld';
import { markWorldModified, showToast, store } from '@/store';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import AppModal from '@/components/ui/AppModal.vue';
import GuideIcon from '@/components/guide/GuideIcon.vue';
import WorldTownNpcsPanel from './WorldTownNpcsPanel.vue';
import SlidingIndicator from '@/components/ui/SlidingIndicator.vue';
import { useSlidingTabs } from '@/utils/motion';

const { t } = useI18n();

const worldData = computed(() => store.worldData);
const p = computed(() => store.worldData?.props ?? null);

const activeSubTab = ref<'town' | 'unlocks' | 'live'>('town');
const fishModalOpen = ref(false);
const fishSearch = ref('');

const subTabs = computed(() => {
  const tabs: Array<{ id: 'town' | 'unlocks' | 'live'; label: string; itemId: number }> = [
    { id: 'town', label: t('world.npcs.subTabs.town'), itemId: 2354 },
    { id: 'unlocks', label: t('world.npcs.subTabs.unlocks'), itemId: 3090 },
  ];
  if (worldData.value?.canEditNpcs) {
    tabs.push({
      id: 'live',
      label: t('world.npcs.subTabs.live', { count: worldData.value.npcs?.townNpcs.length ?? 0 }),
      itemId: 267,
    });
  }
  return tabs;
});

const {
  barRef: subTabBarRef,
  indicator: subTabIndicator,
  animClass: subTabAnimClass,
  tabAttr: subTabAttr,
} = useSlidingTabs({
  order: ['town', 'unlocks', 'live'] as const,
  current: () => activeSubTab.value,
  deps: [() => subTabs.value],
  mode: 'underline',
});

const localizedQuestFish = computed(() =>
  ANGLER_QUEST_FISH.map((f) => ({
    ...f,
    name: t(`world.npcs.questFish.${f.questId}`),
  }))
);

const currentQuestFish = computed(() => {
  const qid = p.value?.anglerQuest ?? 0;
  return localizedQuestFish.value.find((f) => f.questId === qid) ?? null;
});

const filteredQuestFish = computed(() => {
  const q = fishSearch.value.trim().toLowerCase();
  if (!q) return localizedQuestFish.value;
  return localizedQuestFish.value.filter(
    (fish) => fish.name.toLowerCase().includes(q) || String(fish.questId).includes(q)
  );
});

const rescuedNpcs = computed(() => [
  { key: 'savedGoblin' as const, label: t('world.npcs.rescued.goblin'), minVersion: 0, itemId: 398 },
  { key: 'savedMech' as const, label: t('world.npcs.rescued.mech'), minVersion: 0, itemId: 530 },
  { key: 'savedWizard' as const, label: t('world.npcs.rescued.wizard'), minVersion: 0, itemId: 487 },
  { key: 'savedAngler' as const, label: t('world.npcs.rescued.angler'), minVersion: 99, itemId: 2354 },
  { key: 'savedStylist' as const, label: t('world.npcs.rescued.stylist'), minVersion: 105, itemId: 3352 },
  { key: 'savedTaxCollector' as const, label: t('world.npcs.rescued.taxCollector'), minVersion: 129, itemId: 3242 },
  { key: 'savedBartender' as const, label: t('world.npcs.rescued.tavernkeep'), minVersion: 178, itemId: 353 },
  { key: 'savedGolfer' as const, label: t('world.npcs.rescued.golfer'), minVersion: 201, itemId: 4039 },
]);

const worldBuffsAndPets = computed(() => [
  { key: 'combatBookWasUsed' as const, label: t('world.npcs.buffs.combatBook'), minVersion: 204, itemId: 4382 },
  { key: 'combatBookVolumeTwoWasUsed' as const, label: t('world.npcs.buffs.combatBook2'), minVersion: 259, itemId: 5336 },
  { key: 'peddlersSatchelWasUsed' as const, label: t('world.npcs.buffs.peddlersSatchel'), minVersion: 260, itemId: 5343 },
  { key: 'boughtCat' as const, label: t('world.npcs.buffs.catLicense'), minVersion: 217, itemId: 4829 },
  { key: 'boughtDog' as const, label: t('world.npcs.buffs.dogLicense'), minVersion: 217, itemId: 4830 },
  { key: 'boughtBunny' as const, label: t('world.npcs.buffs.bunnyLicense'), minVersion: 217, itemId: 4910 },
]);

const townSlimes = computed(() => [
  { key: 'unlockedSlimeBlueSpawn' as const, label: t('world.npcs.slimes.blue'), dotBg: '#5B9BD5', minVersion: 250, itemId: 3090 },
  { key: 'unlockedSlimeGreenSpawn' as const, label: t('world.npcs.slimes.green'), dotBg: '#67B868', minVersion: 261, itemId: 3090 },
  { key: 'unlockedSlimeOldSpawn' as const, label: t('world.npcs.slimes.old'), dotBg: '#9CA3AF', minVersion: 261, itemId: 3090 },
  { key: 'unlockedSlimePurpleSpawn' as const, label: t('world.npcs.slimes.purple'), dotBg: '#A779E9', minVersion: 261, itemId: 3090 },
  { key: 'unlockedSlimeRainbowSpawn' as const, label: t('world.npcs.slimes.rainbow'), dotBg: 'linear-gradient(135deg, #F472B6, #FBBF24, #60A5FA)', minVersion: 261, itemId: 3090 },
  { key: 'unlockedSlimeRedSpawn' as const, label: t('world.npcs.slimes.red'), dotBg: '#E56B6F', minVersion: 261, itemId: 3090 },
  { key: 'unlockedSlimeYellowSpawn' as const, label: t('world.npcs.slimes.yellow'), dotBg: '#F4C542', minVersion: 261, itemId: 3090 },
  { key: 'unlockedSlimeCopperSpawn' as const, label: t('world.npcs.slimes.copper'), dotBg: '#C87D55', minVersion: 261, itemId: 3090 },
]);

const townNpcSpawns = computed(() => [
  { key: 'unlockedMerchantSpawn' as const, label: t('world.npcs.spawns.merchant'), minVersion: 251, itemId: 71 },
  { key: 'unlockedDemolitionistSpawn' as const, label: t('world.npcs.spawns.demolitionist'), minVersion: 251, itemId: 167 },
  { key: 'unlockedPartyGirlSpawn' as const, label: t('world.npcs.spawns.partyGirl'), minVersion: 251, itemId: 3732 },
  { key: 'unlockedDyeTraderSpawn' as const, label: t('world.npcs.spawns.dyeTrader'), minVersion: 251, itemId: 3248 },
  { key: 'unlockedTruffleSpawn' as const, label: t('world.npcs.spawns.truffle'), minVersion: 251, itemId: 183 },
  { key: 'unlockedArmsDealerSpawn' as const, label: t('world.npcs.spawns.armsDealer'), minVersion: 251, itemId: 95 },
  { key: 'unlockedNurseSpawn' as const, label: t('world.npcs.spawns.nurse'), minVersion: 251, itemId: 28 },
  { key: 'unlockedPrincessSpawn' as const, label: t('world.npcs.spawns.princess'), minVersion: 251, itemId: 5065 },
]);

function unlockAllNpcs() {
  if (!p.value || !worldData.value) return;
  const v = worldData.value.version;
  for (const list of [rescuedNpcs.value, worldBuffsAndPets.value, townSlimes.value, townNpcSpawns.value]) {
    for (const item of list) {
      if (v >= item.minVersion) {
        p.value[item.key] = true;
      }
    }
  }
  markWorldModified();
  showToast(t('world.npcs.toast.allUnlocked'));
}

function resetAllNpcs() {
  if (!p.value) return;
  for (const list of [rescuedNpcs.value, worldBuffsAndPets.value, townSlimes.value, townNpcSpawns.value]) {
    for (const item of list) {
      p.value[item.key] = false;
    }
  }
  markWorldModified();
  showToast(t('world.npcs.toast.allReset'));
}

function selectQuestFish(questId: number) {
  if (!p.value) return;
  p.value.anglerQuest = questId;
  markWorldModified();
  fishModalOpen.value = false;
  fishSearch.value = '';
}

function clearAnglersToday() {
  if (!p.value) return;
  p.value.anglerWhoFinishedToday = [];
  markWorldModified();
  showToast(t('world.npcs.toast.todayCleared'));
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
          <Home v-if="tab.id === 'live'" class="w-3.5 h-3.5 text-primary" />
          <Users v-else class="w-3.5 h-3.5 text-primary" />
        </GuideIcon>
        <span>{{ tab.label }}</span>
      </button>
    </div>

    <Card :key="activeSubTab" :class="['bg-card border-border shadow-sm', subTabAnimClass]">
      <CardHeader class="p-3 pb-2 flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle class="text-xs font-bold text-foreground flex items-center gap-1.5">
          <GuideIcon
            :item-id="activeSubTab === 'town' ? 4382 : activeSubTab === 'unlocks' ? 3090 : 267"
            :size="14"
           
          >
            <Users class="w-3.5 h-3.5 text-primary" />
          </GuideIcon>
          <span>
            {{
              activeSubTab === 'town'
                ? t('world.npcs.titles.town')
                : activeSubTab === 'unlocks'
                  ? t('world.npcs.titles.unlocks')
                  : t('world.npcs.titles.live')
            }}
          </span>
        </CardTitle>

        <div v-if="activeSubTab === 'town' || activeSubTab === 'unlocks'" class="flex items-center gap-1.5">
          <Button
            variant="secondary"
            size="xs"
            class="h-6 text-xs text-primary bg-secondary/40 hover:bg-secondary font-semibold"
            @click="unlockAllNpcs"
          >
            {{ t('world.npcs.actions.unlockAll') }}
          </Button>
          <Button
            variant="outline"
            size="xs"
            class="h-6 text-xs border-border bg-card text-muted-foreground hover:text-foreground hover:bg-muted"
            @click="resetAllNpcs"
          >
            {{ t('world.npcs.actions.resetAll') }}
          </Button>
        </div>
      </CardHeader>

      <CardContent v-if="activeSubTab === 'town'" class="p-3 pt-0 flex flex-col gap-3">
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <div class="p-3 rounded-xl bg-background border border-border/80 flex flex-col gap-2">
            <span class="text-[11px] font-bold text-muted-foreground">{{ t('world.npcs.sections.rescued') }}</span>
            <div class="grid grid-cols-2 gap-2">
              <div
                v-for="item in rescuedNpcs"
                :key="item.key"
                :class="[
                  'flex items-center justify-between p-2 rounded-lg bg-card border border-border text-xs gap-1.5',
                  worldData.version < item.minVersion ? 'opacity-60' : '',
                ]"
              >
                <span class="font-medium text-foreground flex items-center gap-1.5 min-w-0">
                  <GuideIcon :item-id="item.itemId" :size="14" />
                  <span class="truncate">{{ item.label }}</span>
                </span>
                <Switch
                  :checked="p[item.key]"
                  :disabled="worldData.version < item.minVersion"
                  @update:checked="(val: boolean) => { if (p) { p[item.key] = val; markWorldModified(); } }"
                />
              </div>
            </div>
          </div>

          <div class="p-3 rounded-xl bg-secondary/20 border border-highlight/40 flex flex-col gap-2">
            <span class="text-[11px] font-bold text-muted-foreground">{{ t('world.npcs.sections.buffsAndPets') }}</span>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div
                v-for="item in worldBuffsAndPets"
                :key="item.key"
                :class="[
                  'flex items-center justify-between p-2 rounded-lg bg-card border border-border text-xs gap-1.5',
                  worldData.version < item.minVersion ? 'opacity-60' : '',
                ]"
              >
                <span class="font-medium text-foreground flex items-center gap-1.5 min-w-0">
                  <GuideIcon :item-id="item.itemId" :size="14" />
                  <span class="truncate">{{ item.label }}</span>
                </span>
                <Switch
                  :checked="p[item.key]"
                  :disabled="worldData.version < item.minVersion"
                  @update:checked="(val: boolean) => { if (p) { p[item.key] = val; markWorldModified(); } }"
                />
              </div>
            </div>
          </div>
        </div>

        <div class="p-3 rounded-xl bg-background border border-border/80 flex flex-col gap-2.5 text-xs">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="font-semibold text-foreground flex items-center gap-1.5">
              <GuideIcon :item-id="currentQuestFish?.itemId ?? 2354" :size="16" />
              <span>{{ t('world.npcs.sections.anglerQuest') }}</span>
            </span>
            <div class="flex flex-wrap items-center gap-2">
              <button
                type="button"
                class="h-7 px-2.5 rounded-lg border border-border bg-card hover:bg-muted/60 text-xs flex items-center gap-1.5 cursor-pointer transition-colors"
                @click="fishModalOpen = true"
              >
                <GuideIcon :item-id="currentQuestFish?.itemId ?? 2354" :size="14" />
                <span class="font-bold text-info-foreground">
                  #{{ p.anglerQuest }} {{ currentQuestFish?.name ?? t('world.npcs.angler.customId') }}
                </span>
                <span class="text-[11px] text-muted-foreground">{{ t('common.actions.select') }}</span>
                <ChevronRight class="w-3.5 h-3.5 text-muted-foreground" />
              </button>
              <Button
                variant="outline"
                size="xs"
                :disabled="p.anglerWhoFinishedToday.length === 0"
                class="h-7 text-[11px] px-2 border-border bg-card text-foreground hover:bg-muted"
                @click="clearAnglersToday"
              >
                {{ t('world.npcs.actions.clearToday') }}
              </Button>
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-1.5">
            <span
              v-if="p.anglerWhoFinishedToday.length === 0"
              class="text-[11px] text-muted-foreground"
            >
              {{ t('world.npcs.angler.emptyToday') }}
            </span>
            <span
              v-for="(playerName, idx) in p.anglerWhoFinishedToday"
              :key="`${playerName}-${idx}`"
              class="px-2 py-0.5 rounded-lg bg-card border border-border text-[11px] font-semibold text-foreground"
            >
              {{ playerName }}
            </span>
          </div>
        </div>
      </CardContent>

      <CardContent v-else-if="activeSubTab === 'unlocks'" class="p-3 pt-0 grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div class="p-3 rounded-xl bg-background border border-border/80 flex flex-col gap-2">
          <div class="flex items-center justify-between">
            <span class="text-[11px] font-bold text-muted-foreground">{{ t('world.npcs.sections.slimes') }}</span>
            <span v-if="worldData.version < 250" class="text-[10px] text-muted-foreground">{{ t('world.npcs.requires144') }}</span>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div
              v-for="item in townSlimes"
              :key="item.key"
              :title="item.label"
              :class="[
                'flex items-center justify-between p-2 rounded-lg bg-card border border-border text-xs gap-1.5',
                worldData.version < item.minVersion ? 'opacity-60' : '',
              ]"
            >
              <span class="font-medium text-foreground flex items-center gap-1.5 min-w-0">
                <GuideIcon :item-id="item.itemId" :size="14" />
                <span
                  class="w-2.5 h-2.5 rounded-full shrink-0 border border-black/15"
                  :style="{ background: item.dotBg }"
                ></span>
                <span class="truncate text-[11px]">{{ item.label }}</span>
              </span>
              <Switch
                :checked="p[item.key]"
                :disabled="worldData.version < item.minVersion"
                @update:checked="(val: boolean) => { if (p) { p[item.key] = val; markWorldModified(); } }"
              />
            </div>
          </div>
        </div>

        <div class="p-3 rounded-xl bg-background border border-border/80 flex flex-col gap-2">
          <div class="flex items-center justify-between">
            <span class="text-[11px] font-bold text-muted-foreground">{{ t('world.npcs.sections.spawns') }}</span>
            <span v-if="worldData.version < 251" class="text-[10px] text-muted-foreground">{{ t('world.npcs.requires144') }}</span>
          </div>
          <div class="grid grid-cols-2 gap-2">
            <div
              v-for="item in townNpcSpawns"
              :key="item.key"
              :class="[
                'flex items-center justify-between p-2 rounded-lg bg-card border border-border text-xs gap-1.5',
                worldData.version < item.minVersion ? 'opacity-60' : '',
              ]"
            >
              <span class="font-medium text-foreground flex items-center gap-1.5 min-w-0">
                <GuideIcon :item-id="item.itemId" :size="14" />
                <span class="truncate">{{ item.label }}</span>
              </span>
              <Switch
                :checked="p[item.key]"
                :disabled="worldData.version < item.minVersion"
                @update:checked="(val: boolean) => { if (p) { p[item.key] = val; markWorldModified(); } }"
              />
            </div>
          </div>
        </div>
      </CardContent>

      <CardContent v-else class="p-3 pt-0">
        <WorldTownNpcsPanel />
      </CardContent>
    </Card>

    <AppModal
      :open="fishModalOpen"
      :title="t('world.npcs.angler.modalTitle')"
      max-width-class="max-w-lg"
      body-class="p-2.5 overflow-y-auto overscroll-contain flex flex-col gap-2"
      @close="fishModalOpen = false; fishSearch = ''"
    >
      <template #icon>
        <GuideIcon :item-id="currentQuestFish?.itemId ?? 2354" :size="16" />
      </template>

      <div class="relative shrink-0">
        <Search class="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <Input
          v-model="fishSearch"
          type="text"
          :placeholder="t('world.npcs.angler.searchPlaceholder')"
          class="h-8 pl-8 text-xs bg-background border-border text-foreground"
        />
      </div>

      <div class="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
        <button
          v-for="fish in filteredQuestFish"
          :key="fish.questId"
          type="button"
          :class="[
            'p-1.5 rounded-lg border text-left flex items-center gap-1.5 transition-all cursor-pointer',
            p.anglerQuest === fish.questId
              ? 'bg-info-soft text-info-foreground border-info-border font-bold shadow-2xs'
              : 'bg-background text-foreground font-semibold border-border hover:bg-muted',
          ]"
          @click="selectQuestFish(fish.questId)"
        >
          <div class="w-6 h-6 rounded-md bg-card border border-border flex items-center justify-center shrink-0">
            <GuideIcon :item-id="fish.itemId" :size="16" />
          </div>
          <div class="flex items-center justify-between min-w-0 flex-1 gap-1">
            <span class="text-xs truncate">{{ fish.name }}</span>
            <span class="text-[10px] font-mono opacity-70 shrink-0">#{{ fish.questId }}</span>
          </div>
        </button>
      </div>
    </AppModal>
  </div>
</template>
