<script setup lang="ts">
import { computed, ref } from 'vue';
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

defineProps<{
  standalone?: boolean;
}>();

const worldData = computed(() => store.worldData);
const p = computed(() => store.worldData?.props ?? null);

const activeSubTab = ref<'town' | 'unlocks' | 'live'>('town');
const fishModalOpen = ref(false);
const fishSearch = ref('');

const subTabs = computed(() => {
  const tabs: Array<{ id: 'town' | 'unlocks' | 'live'; label: string; itemId: number }> = [
    { id: 'town', label: '受困 NPC 与任务鱼', itemId: 2354 },
    { id: 'unlocks', label: '城镇解锁', itemId: 3090 },
  ];
  if (worldData.value?.canEditNpcs) {
    tabs.push({ id: 'live', label: `当前城镇 NPC (${worldData.value.npcs?.townNpcs.length ?? 0})`, itemId: 267 });
  }
  return tabs;
});

const currentQuestFish = computed(() => {
  const qid = p.value?.anglerQuest ?? 0;
  return ANGLER_QUEST_FISH.find((f) => f.questId === qid) ?? null;
});

const filteredQuestFish = computed(() => {
  const q = fishSearch.value.trim().toLowerCase();
  if (!q) return ANGLER_QUEST_FISH;
  return ANGLER_QUEST_FISH.filter(
    (fish) => fish.name.toLowerCase().includes(q) || String(fish.questId).includes(q)
  );
});

const rescuedNpcs = [
  { key: 'savedGoblin' as const, label: '哥布林工匠', minVersion: 0, itemId: 398 },
  { key: 'savedMech' as const, label: '机械师', minVersion: 0, itemId: 530 },
  { key: 'savedWizard' as const, label: '巫师', minVersion: 0, itemId: 487 },
  { key: 'savedAngler' as const, label: '渔夫', minVersion: 99, itemId: 2354 },
  { key: 'savedStylist' as const, label: '发型师', minVersion: 105, itemId: 3352 },
  { key: 'savedTaxCollector' as const, label: '税收官', minVersion: 129, itemId: 3242 },
  { key: 'savedBartender' as const, label: '酒馆老板', minVersion: 178, itemId: 353 },
  { key: 'savedGolfer' as const, label: '高尔夫球手', minVersion: 201, itemId: 4039 },
] as const;

const worldBuffsAndPets = [
  { key: 'combatBookWasUsed' as const, label: '先进战斗技术', minVersion: 204, itemId: 4382 },
  { key: 'combatBookVolumeTwoWasUsed' as const, label: '先进战斗技术：卷二', minVersion: 259, itemId: 5336 },
  { key: 'peddlersSatchelWasUsed' as const, label: '商贩背包', minVersion: 260, itemId: 5343 },
  { key: 'boughtCat' as const, label: '城镇猫咪许可证', minVersion: 217, itemId: 4829 },
  { key: 'boughtDog' as const, label: '城镇狗狗许可证', minVersion: 217, itemId: 4830 },
  { key: 'boughtBunny' as const, label: '城镇兔兔许可证', minVersion: 217, itemId: 4910 },
] as const;

const townSlimes = [
  { key: 'unlockedSlimeBlueSpawn' as const, label: '书呆子史莱姆 (蓝)', dotBg: '#5B9BD5', minVersion: 250, itemId: 3090 },
  { key: 'unlockedSlimeGreenSpawn' as const, label: '酷酷史莱姆 (绿)', dotBg: '#67B868', minVersion: 261, itemId: 3090 },
  { key: 'unlockedSlimeOldSpawn' as const, label: '长者史莱姆 (老)', dotBg: '#9CA3AF', minVersion: 261, itemId: 3090 },
  { key: 'unlockedSlimePurpleSpawn' as const, label: '笨拙史莱姆 (紫)', dotBg: '#A779E9', minVersion: 261, itemId: 3090 },
  { key: 'unlockedSlimeRainbowSpawn' as const, label: '天后史莱姆 (彩)', dotBg: 'linear-gradient(135deg, #F472B6, #FBBF24, #60A5FA)', minVersion: 261, itemId: 3090 },
  { key: 'unlockedSlimeRedSpawn' as const, label: '暴躁史莱姆 (红)', dotBg: '#E56B6F', minVersion: 261, itemId: 3090 },
  { key: 'unlockedSlimeYellowSpawn' as const, label: '神秘史莱姆 (黄)', dotBg: '#F4C542', minVersion: 261, itemId: 3090 },
  { key: 'unlockedSlimeCopperSpawn' as const, label: '侍卫史莱姆 (铜)', dotBg: '#C87D55', minVersion: 261, itemId: 3090 },
] as const;

const townNpcSpawns = [
  { key: 'unlockedMerchantSpawn' as const, label: '商人', minVersion: 251, itemId: 71 },
  { key: 'unlockedDemolitionistSpawn' as const, label: '爆破专家', minVersion: 251, itemId: 167 },
  { key: 'unlockedPartyGirlSpawn' as const, label: '派对女孩', minVersion: 251, itemId: 3732 },
  { key: 'unlockedDyeTraderSpawn' as const, label: '染料商', minVersion: 251, itemId: 3248 },
  { key: 'unlockedTruffleSpawn' as const, label: '松露人', minVersion: 251, itemId: 183 },
  { key: 'unlockedArmsDealerSpawn' as const, label: '军火商', minVersion: 251, itemId: 95 },
  { key: 'unlockedNurseSpawn' as const, label: '护士', minVersion: 251, itemId: 28 },
  { key: 'unlockedPrincessSpawn' as const, label: '公主', minVersion: 251, itemId: 5065 },
] as const;

function unlockAllNpcs() {
  if (!p.value || !worldData.value) return;
  const v = worldData.value.version;
  for (const list of [rescuedNpcs, worldBuffsAndPets, townSlimes, townNpcSpawns]) {
    for (const item of list) {
      if (v >= item.minVersion) {
        p.value[item.key] = true;
      }
    }
  }
  markWorldModified();
  showToast('已一键解锁全部 NPC 与增益');
}

function resetAllNpcs() {
  if (!p.value) return;
  for (const list of [rescuedNpcs, worldBuffsAndPets, townSlimes, townNpcSpawns]) {
    for (const item of list) {
      p.value[item.key] = false;
    }
  }
  markWorldModified();
  showToast('已重置 NPC 与城镇解锁状态');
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
  showToast('已清空今日渔夫任务完成名单');
}
</script>

<template>
  <div v-if="worldData && p" class="flex flex-col gap-3">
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
          <Home v-if="tab.id === 'live'" class="w-3.5 h-3.5 text-[#739CBF]" />
          <Users v-else class="w-3.5 h-3.5 text-[#739CBF]" />
        </GuideIcon>
        <span>{{ tab.label }}</span>
      </button>
    </div>

    <Card class="bg-white border-[#EADFD9] shadow-sm">
      <CardHeader class="p-3 pb-2 flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle class="text-xs font-bold text-[#4A3F3D] flex items-center gap-1.5">
          <GuideIcon
            :item-id="activeSubTab === 'town' ? 4382 : activeSubTab === 'unlocks' ? 3090 : 267"
            :size="14"
            :standalone="standalone"
          >
            <Users class="w-3.5 h-3.5 text-[#739CBF]" />
          </GuideIcon>
          <span>
            {{
              activeSubTab === 'town'
                ? '受困 NPC、世界增益与渔夫任务'
                : activeSubTab === 'unlocks'
                  ? '城镇史莱姆与 NPC 入住解锁'
                  : '当前世界活跃城镇 NPC'
            }}
          </span>
        </CardTitle>

        <div v-if="activeSubTab === 'town' || activeSubTab === 'unlocks'" class="flex items-center gap-1.5">
          <Button
            variant="secondary"
            size="xs"
            class="h-6 text-xs text-[#739CBF] bg-[#F9D6DB]/40 hover:bg-[#F9D6DB] font-semibold"
            @click="unlockAllNpcs"
          >
            一键全解锁
          </Button>
          <Button
            variant="outline"
            size="xs"
            class="h-6 text-xs border-[#EADFD9] bg-white text-[#8E807C] hover:text-[#4A3F3D] hover:bg-[#EFE7E2]"
            @click="resetAllNpcs"
          >
            全部重置
          </Button>
        </div>
      </CardHeader>

      <CardContent v-if="activeSubTab === 'town'" class="p-3 pt-0 flex flex-col gap-3">
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <div class="p-3 rounded-xl bg-[#FFF7F2] border border-[#EADFD9]/80 flex flex-col gap-2">
            <span class="text-[11px] font-bold text-[#8E807C]">已解救的受困 NPC</span>
            <div class="grid grid-cols-2 gap-2">
              <div
                v-for="item in rescuedNpcs"
                :key="item.key"
                :class="[
                  'flex items-center justify-between p-2 rounded-lg bg-white border border-[#EADFD9] text-xs gap-1.5',
                  worldData.version < item.minVersion ? 'opacity-60' : '',
                ]"
              >
                <span class="font-medium text-[#4A3F3D] flex items-center gap-1.5 min-w-0">
                  <GuideIcon :item-id="item.itemId" :size="14" :standalone="standalone" />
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

          <div class="p-3 rounded-xl bg-[#F9D6DB]/20 border border-[#E598A3]/40 flex flex-col gap-2">
            <span class="text-[11px] font-bold text-[#8E807C]">世界永久增益与城镇宠物</span>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div
                v-for="item in worldBuffsAndPets"
                :key="item.key"
                :class="[
                  'flex items-center justify-between p-2 rounded-lg bg-white border border-[#EADFD9] text-xs gap-1.5',
                  worldData.version < item.minVersion ? 'opacity-60' : '',
                ]"
              >
                <span class="font-medium text-[#4A3F3D] flex items-center gap-1.5 min-w-0">
                  <GuideIcon :item-id="item.itemId" :size="14" :standalone="standalone" />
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

        <div class="p-3 rounded-xl bg-[#FFF7F2] border border-[#EADFD9]/80 flex flex-col gap-2.5 text-xs">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="font-semibold text-[#4A3F3D] flex items-center gap-1.5">
              <GuideIcon :item-id="currentQuestFish?.itemId ?? 2354" :size="16" :standalone="standalone" />
              <span>渔夫今日任务鱼</span>
            </span>
            <div class="flex flex-wrap items-center gap-2">
              <button
                type="button"
                class="h-7 px-2.5 rounded-lg border border-[#EADFD9] bg-white hover:bg-[#EFE7E2]/60 text-xs flex items-center gap-1.5 cursor-pointer transition-colors"
                @click="fishModalOpen = true"
              >
                <GuideIcon :item-id="currentQuestFish?.itemId ?? 2354" :size="14" :standalone="standalone" />
                <span class="font-bold text-[#2F658D]">
                  #{{ p.anglerQuest }} {{ currentQuestFish?.name ?? '自定义任务编号' }}
                </span>
                <span class="text-[11px] text-[#8E807C]">选择</span>
                <ChevronRight class="w-3.5 h-3.5 text-[#8E807C]" />
              </button>
              <Button
                variant="outline"
                size="xs"
                :disabled="p.anglerWhoFinishedToday.length === 0"
                class="h-7 text-[11px] px-2 border-[#EADFD9] bg-white text-[#4A3F3D] hover:bg-[#EFE7E2]"
                @click="clearAnglersToday"
              >
                清空今日名单
              </Button>
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-1.5">
            <span
              v-if="p.anglerWhoFinishedToday.length === 0"
              class="text-[11px] text-[#8E807C]"
            >
              今日暂无已完成玩家
            </span>
            <span
              v-for="(playerName, idx) in p.anglerWhoFinishedToday"
              :key="`${playerName}-${idx}`"
              class="px-2 py-0.5 rounded-lg bg-white border border-[#EADFD9] text-[11px] font-semibold text-[#4A3F3D]"
            >
              {{ playerName }}
            </span>
          </div>
        </div>
      </CardContent>

      <CardContent v-else-if="activeSubTab === 'unlocks'" class="p-3 pt-0 grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div class="p-3 rounded-xl bg-[#FFF7F2] border border-[#EADFD9]/80 flex flex-col gap-2">
          <div class="flex items-center justify-between">
            <span class="text-[11px] font-bold text-[#8E807C]">城镇史莱姆解锁</span>
            <span v-if="worldData.version < 250" class="text-[10px] text-[#8E807C]">需 1.4.4+</span>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div
              v-for="item in townSlimes"
              :key="item.key"
              :title="item.label"
              :class="[
                'flex items-center justify-between p-2 rounded-lg bg-white border border-[#EADFD9] text-xs gap-1.5',
                worldData.version < item.minVersion ? 'opacity-60' : '',
              ]"
            >
              <span class="font-medium text-[#4A3F3D] flex items-center gap-1.5 min-w-0">
                <GuideIcon :item-id="item.itemId" :size="14" :standalone="standalone" />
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

        <div class="p-3 rounded-xl bg-[#FFF7F2] border border-[#EADFD9]/80 flex flex-col gap-2">
          <div class="flex items-center justify-between">
            <span class="text-[11px] font-bold text-[#8E807C]">城镇 NPC 入住条件解锁</span>
            <span v-if="worldData.version < 251" class="text-[10px] text-[#8E807C]">需 1.4.4+</span>
          </div>
          <div class="grid grid-cols-2 gap-2">
            <div
              v-for="item in townNpcSpawns"
              :key="item.key"
              :class="[
                'flex items-center justify-between p-2 rounded-lg bg-white border border-[#EADFD9] text-xs gap-1.5',
                worldData.version < item.minVersion ? 'opacity-60' : '',
              ]"
            >
              <span class="font-medium text-[#4A3F3D] flex items-center gap-1.5 min-w-0">
                <GuideIcon :item-id="item.itemId" :size="14" :standalone="standalone" />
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
        <WorldTownNpcsPanel :standalone="standalone" />
      </CardContent>
    </Card>

    <AppModal
      :open="fishModalOpen"
      title="选择渔夫今日任务鱼"
      max-width-class="max-w-lg"
      body-class="p-2.5 overflow-y-auto overscroll-contain flex flex-col gap-2"
      @close="fishModalOpen = false; fishSearch = ''"
    >
      <template #icon>
        <GuideIcon :item-id="currentQuestFish?.itemId ?? 2354" :size="16" :standalone="standalone" />
      </template>

      <div class="relative shrink-0">
        <Search class="w-3.5 h-3.5 text-[#8E807C] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <Input
          v-model="fishSearch"
          type="text"
          placeholder="搜索任务鱼名称或编号..."
          class="h-8 pl-8 text-xs bg-[#FFF7F2] border-[#EADFD9] text-[#4A3F3D]"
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
              ? 'bg-[#EEF4F9] text-[#2F658D] border-[#C4D6E5] font-bold shadow-2xs'
              : 'bg-[#FFF7F2] text-[#4A3F3D] font-semibold border-[#EADFD9] hover:bg-[#EFE7E2]',
          ]"
          @click="selectQuestFish(fish.questId)"
        >
          <div class="w-6 h-6 rounded-md bg-white border border-[#EADFD9] flex items-center justify-center shrink-0">
            <GuideIcon :item-id="fish.itemId" :size="16" :standalone="standalone" />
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
