<script setup lang="ts">
import { computed, ref } from 'vue';
import { BookOpen, Flag, Sparkles, Swords } from 'lucide-vue-next';
import { markWorldModified, showToast, store } from '@/store';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import GuideIcon from '@/components/guide/GuideIcon.vue';
import WorldKillsPanel from './WorldKillsPanel.vue';
import WorldBestiaryPanel from './WorldBestiaryPanel.vue';

defineProps<{
  standalone?: boolean;
}>();

const worldData = computed(() => store.worldData);
const p = computed(() => store.worldData?.props ?? null);

const activeSubTab = ref<'boss' | 'events' | 'kills' | 'bestiary'>('boss');

const subTabs = computed(() => {
  const tabs: Array<{ id: 'boss' | 'events' | 'kills' | 'bestiary'; label: string; itemId: number }> = [
    { id: 'boss', label: 'Boss', itemId: 43 },
    { id: 'events', label: '事件与天界柱', itemId: 3601 },
    { id: 'kills', label: '击杀与旗帜', itemId: 1615 },
  ];
  if (worldData.value?.canEditBestiary) {
    tabs.push({ id: 'bestiary', label: '怪物图鉴', itemId: 4767 });
  }
  return tabs;
});

const preHardmodeBosses = computed(() => [
  { key: 'downedSlimeKing' as const, label: '史莱姆王', minVersion: 118, itemId: 560 },
  { key: 'downedBoss1' as const, label: '克苏鲁之眼', minVersion: 0, itemId: 43 },
  {
    key: 'downedBoss2' as const,
    label: p.value?.isCrimson ? '克苏鲁之脑' : '世界吞噬怪',
    minVersion: 0,
    itemId: p.value?.isCrimson ? 1331 : 70,
  },
  { key: 'downedQueenBee' as const, label: '蜂王', minVersion: 0, itemId: 1133 },
  { key: 'downedBoss3' as const, label: '骷髅王', minVersion: 0, itemId: 1307 },
  { key: 'downedDeerclops' as const, label: '独眼巨鹿', minVersion: 240, itemId: 5120 },
  { key: 'hardMode' as const, label: '血肉墙 (开启困难模式)', minVersion: 0, itemId: 267 },
]);

const hardmodeBosses = [
  { key: 'downedQueenSlime' as const, label: '史莱姆皇后', minVersion: 223, itemId: 4988 },
  { key: 'downedMechBoss1' as const, label: '毁灭者', minVersion: 0, itemId: 556 },
  { key: 'downedMechBoss2' as const, label: '双子魔眼', minVersion: 0, itemId: 544 },
  { key: 'downedMechBoss3' as const, label: '机械骷髅王', minVersion: 0, itemId: 557 },
  { key: 'downedMechBossAny' as const, label: '任意机械 Boss', minVersion: 0, itemId: 556 },
  { key: 'downedPlantBoss' as const, label: '世纪之花', minVersion: 0, itemId: 2109 },
  { key: 'downedGolemBoss' as const, label: '石巨人', minVersion: 0, itemId: 1293 },
  { key: 'downedFishron' as const, label: '猪龙鱼公爵', minVersion: 131, itemId: 2673 },
  { key: 'downedEmpressOfLight' as const, label: '光之女皇', minVersion: 223, itemId: 4961 },
  { key: 'downedAncientCultist' as const, label: '拜月教邪教徒', minVersion: 140, itemId: 3372 },
  { key: 'downedMoonlord' as const, label: '月亮领主', minVersion: 140, itemId: 3601 },
] as const;

const eventBosses = [
  { key: 'downedGoblins' as const, label: '哥布林军队', minVersion: 0, itemId: 361 },
  { key: 'downedFrost' as const, label: '雪人军团', minVersion: 0, itemId: 602 },
  { key: 'downedPirates' as const, label: '海盗入侵', minVersion: 0, itemId: 1315 },
  { key: 'downedClown' as const, label: '小丑 (血月)', minVersion: 0, itemId: 4271 },
  { key: 'downedMartians' as const, label: '火星暴乱', minVersion: 140, itemId: 3358 },
  { key: 'downedHalloweenTree' as const, label: '哀木 (南瓜月)', minVersion: 131, itemId: 1855 },
  { key: 'downedHalloweenKing' as const, label: '南瓜王 (南瓜月)', minVersion: 131, itemId: 1856 },
  { key: 'downedChristmasTree' as const, label: '常绿尖叫怪', minVersion: 140, itemId: 1962 },
  { key: 'downedChristmasSantank' as const, label: '圣诞坦克', minVersion: 140, itemId: 1961 },
  { key: 'downedChristmasIceQueen' as const, label: '冰雪女王', minVersion: 131, itemId: 1960 },
  { key: 'downedDD2InvasionT1' as const, label: '撒旦军队 1 级', minVersion: 178, itemId: 3867 },
  { key: 'downedDD2InvasionT2' as const, label: '撒旦军队 2 级', minVersion: 178, itemId: 3868 },
  { key: 'downedDD2InvasionT3' as const, label: '撒旦军队 3 级', minVersion: 178, itemId: 3866 },
] as const;

const pillarItems = [
  { downedKey: 'downedTowerSolar' as const, activeKey: 'towerActiveSolar' as const, label: '日耀柱', itemId: 3458 },
  { downedKey: 'downedTowerVortex' as const, activeKey: 'towerActiveVortex' as const, label: '星旋柱', itemId: 3456 },
  { downedKey: 'downedTowerNebula' as const, activeKey: 'towerActiveNebula' as const, label: '星云柱', itemId: 3457 },
  { downedKey: 'downedTowerStardust' as const, activeKey: 'towerActiveStardust' as const, label: '星尘柱', itemId: 3459 },
] as const;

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
  showToast('已将肉山前 Boss 全部标记为已击败');
}

function markAllBossesDefeated() {
  if (!p.value || !worldData.value) return;
  const v = worldData.value.version;
  for (const list of [preHardmodeBosses.value, hardmodeBosses, eventBosses]) {
    for (const b of list) {
      if (v >= b.minVersion) {
        p.value[b.key] = true;
      }
    }
  }
  for (const pil of pillarItems) {
    p.value[pil.downedKey] = true;
  }
  markWorldModified();
  showToast('已将全部 Boss 与事件标记为已击败');
}

function resetAllBosses() {
  if (!p.value) return;
  for (const list of [preHardmodeBosses.value, hardmodeBosses, eventBosses]) {
    for (const b of list) {
      p.value[b.key] = false;
    }
  }
  for (const pil of pillarItems) {
    p.value[pil.downedKey] = false;
    p.value[pil.activeKey] = false;
  }
  p.value.lunarApocalypseIsUp = false;
  markWorldModified();
  showToast('已重置全部 Boss 与天界柱进度');
}

function clearLunarEvent() {
  if (!p.value) return;
  for (const pil of pillarItems) {
    p.value[pil.activeKey] = false;
  }
  p.value.lunarApocalypseIsUp = false;
  markWorldModified();
  showToast('已关闭当前天界柱激活状态');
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
          <Swords v-if="tab.id === 'boss'" class="w-3.5 h-3.5 text-[#739CBF]" />
          <Flag v-else-if="tab.id === 'kills'" class="w-3.5 h-3.5 text-[#739CBF]" />
          <BookOpen v-else-if="tab.id === 'bestiary'" class="w-3.5 h-3.5 text-[#739CBF]" />
          <Sparkles v-else class="w-3.5 h-3.5 text-[#E598A3]" />
        </GuideIcon>
        <span>{{ tab.label }}</span>
      </button>
    </div>

    <Card class="bg-white border-[#EADFD9] shadow-sm">
      <CardHeader class="p-3 pb-2 flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle class="text-xs font-bold text-[#4A3F3D] flex items-center gap-1.5">
          <GuideIcon
            :item-id="activeSubTab === 'boss' ? 43 : activeSubTab === 'kills' ? 1615 : activeSubTab === 'bestiary' ? 4767 : 3601"
            :size="14"
            :standalone="standalone"
          >
            <Swords class="w-3.5 h-3.5 text-[#739CBF]" />
          </GuideIcon>
          <span>
            {{
              activeSubTab === 'boss'
                ? 'Boss 击败进度'
                : activeSubTab === 'kills'
                  ? '敌怪击杀数与旗帜记录'
                  : activeSubTab === 'bestiary'
                    ? '世界怪物图鉴编辑'
                    : '事件进度与天界柱'
            }}
          </span>
        </CardTitle>

        <div v-if="activeSubTab === 'boss' || activeSubTab === 'events'" class="flex items-center gap-1.5">
          <Button
            variant="outline"
            size="xs"
            class="h-6 text-xs border-[#EADFD9] bg-white text-[#4A3F3D] hover:bg-[#EFE7E2]"
            @click="markAllPreHardmode"
          >
            全肉前
          </Button>
          <Button
            variant="secondary"
            size="xs"
            class="h-6 text-xs text-[#739CBF] bg-[#F9D6DB]/40 hover:bg-[#F9D6DB] font-semibold"
            @click="markAllBossesDefeated"
          >
            一键全击败
          </Button>
          <Button
            variant="outline"
            size="xs"
            class="h-6 text-xs border-[#EADFD9] bg-white text-[#8E807C] hover:text-[#4A3F3D] hover:bg-[#EFE7E2]"
            @click="resetAllBosses"
          >
            全部重置
          </Button>
        </div>
      </CardHeader>

      <CardContent v-if="activeSubTab === 'boss'" class="p-3 pt-0 grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div class="p-3 rounded-xl bg-[#FFF7F2] border border-[#EADFD9]/80 flex flex-col gap-2">
          <span class="text-[11px] font-bold text-[#8E807C]">肉山前 Boss</span>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div
              v-for="(b, idx) in preHardmodeBosses"
              :key="b.key"
              :class="[
                'flex items-center justify-between p-2 rounded-lg bg-white border border-[#EADFD9] text-xs gap-2',
                idx === preHardmodeBosses.length - 1 ? 'sm:col-span-2' : '',
                worldData.version < b.minVersion ? 'opacity-60' : '',
              ]"
            >
              <span class="font-medium text-[#4A3F3D] flex items-center gap-1.5 min-w-0">
                <GuideIcon :item-id="b.itemId" :size="14" :standalone="standalone" />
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

        <div class="p-3 rounded-xl bg-[#FFF7F2] border border-[#EADFD9]/80 flex flex-col gap-2">
          <span class="text-[11px] font-bold text-[#8E807C]">肉山后 Boss</span>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div
              v-for="b in hardmodeBosses"
              :key="b.key"
              :class="[
                'flex items-center justify-between p-2 rounded-lg bg-white border border-[#EADFD9] text-xs gap-2',
                worldData.version < b.minVersion ? 'opacity-60' : '',
              ]"
            >
              <span class="font-medium text-[#4A3F3D] flex items-center gap-1.5 min-w-0">
                <GuideIcon :item-id="b.itemId" :size="14" :standalone="standalone" />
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
        <div class="p-3 rounded-xl bg-[#FFF7F2] border border-[#EADFD9]/80 flex flex-col gap-2">
          <span class="text-[11px] font-bold text-[#8E807C]">入侵与节日事件</span>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div
              v-for="ev in eventBosses"
              :key="ev.key"
              :class="[
                'flex items-center justify-between p-2 rounded-lg bg-white border border-[#EADFD9] text-xs gap-2',
                worldData.version < ev.minVersion ? 'opacity-60' : '',
              ]"
            >
              <span class="font-medium text-[#4A3F3D] flex items-center gap-1.5 min-w-0">
                <GuideIcon :item-id="ev.itemId" :size="14" :standalone="standalone" />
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

        <div class="p-3 rounded-xl bg-[#F9D6DB]/20 border border-[#E598A3]/40 flex flex-col gap-2">
          <div class="flex items-center justify-between gap-2">
            <span class="text-[11px] font-bold text-[#8E807C]">天界柱与月亮事件</span>
            <Button
              variant="outline"
              size="xs"
              class="h-6 text-[11px] px-2 border-[#EADFD9] bg-white text-[#4A3F3D] hover:bg-[#EFE7E2]"
              @click="clearLunarEvent"
            >
              一键关闭天界事件
            </Button>
          </div>

          <div class="flex flex-col gap-2">
            <div
              v-for="pil in pillarItems"
              :key="pil.downedKey"
              class="flex flex-wrap items-center justify-between p-2 rounded-lg bg-white border border-[#EADFD9] text-xs gap-2"
            >
              <span class="font-medium text-[#4A3F3D] flex items-center gap-1.5">
                <GuideIcon :item-id="pil.itemId" :size="14" :standalone="standalone" />
                <span>{{ pil.label }}</span>
              </span>
              <div class="flex items-center gap-3 shrink-0">
                <label class="flex items-center gap-1.5 text-[11px] text-[#8E807C]">
                  <span>已击败</span>
                  <Switch
                    :checked="p[pil.downedKey]"
                    @update:checked="(val: boolean) => { if (p) { p[pil.downedKey] = val; markWorldModified(); } }"
                  />
                </label>
                <label class="flex items-center gap-1.5 text-[11px] text-[#8E807C]">
                  <span>激活中</span>
                  <Switch
                    :checked="p[pil.activeKey]"
                    @update:checked="(val: boolean) => { if (p) { p[pil.activeKey] = val; markWorldModified(); } }"
                  />
                </label>
              </div>
            </div>
          </div>

          <div class="flex items-center justify-between p-2 rounded-lg bg-white border border-[#EADFD9] text-xs mt-auto">
            <span class="font-medium text-[#4A3F3D] flex items-center gap-1.5">
              <GuideIcon :item-id="3601" :size="14" :standalone="standalone" />
              <span>月亮事件进行中</span>
            </span>
            <Switch
              :checked="p.lunarApocalypseIsUp"
              @update:checked="(val: boolean) => { if (p) { p.lunarApocalypseIsUp = val; markWorldModified(); } }"
            />
          </div>
        </div>
      </CardContent>

      <CardContent v-else-if="activeSubTab === 'kills'" class="p-3 pt-0">
        <WorldKillsPanel :standalone="standalone" />
      </CardContent>

      <CardContent v-else-if="worldData.canEditBestiary" class="p-3 pt-0">
        <WorldBestiaryPanel :standalone="standalone" />
      </CardContent>
    </Card>
  </div>
</template>
