<script setup lang="ts">
import { computed, ref } from 'vue';
import { ChevronRight, Clock, CloudRain, Compass, Moon, Sun, Swords } from 'lucide-vue-next';
import { markWorldModified, showToast, store } from '@/store';
import {
  HARDMODE_ORE_TIERS,
  INVASION_TYPE_OPTIONS,
  MOON_PHASE_LABELS,
  MOON_STYLE_LABELS,
  PRE_HARDMODE_ORE_TIERS,
  WORLD_TIME_PRESETS,
  formatWorldClock,
} from '@/core/wld';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import AppModal from '@/components/ui/AppModal.vue';
import GuideIcon from '@/components/guide/GuideIcon.vue';

defineProps<{
  standalone?: boolean;
}>();

const worldData = computed(() => store.worldData);
const p = computed(() => store.worldData?.props ?? null);

const activeSubTab = ref<'time' | 'weather' | 'world'>('time');
const moonPhaseModalOpen = ref(false);
const moonStyleModalOpen = ref(false);
const invasionModalOpen = ref(false);

const subTabs = [
  { id: 'time' as const, label: '时间与天象', itemId: 3064 },
  { id: 'weather' as const, label: '天气与入侵', itemId: 3037 },
  { id: 'world' as const, label: '坐标与矿物', itemId: 393 },
];

const maxTimeForPhase = computed(() => (p.value?.dayTime ? 54000 : 32400));
const clockText = computed(() => (p.value ? formatWorldClock(p.value.time, p.value.dayTime) : '00:00'));

const currentMoonPhaseLabel = computed(() => {
  const idx = p.value?.moonPhase ?? 0;
  return MOON_PHASE_LABELS[idx] ?? `月相 #${idx}`;
});

const currentMoonStyleLabel = computed(() => {
  const idx = p.value?.moonType ?? 0;
  return MOON_STYLE_LABELS[idx] ?? `样式 #${idx}`;
});

const currentInvasionOption = computed(() => {
  const val = p.value?.invasionType ?? 0;
  return INVASION_TYPE_OPTIONS.find((opt) => opt.val === val) ?? { val, label: `入侵 #${val}`, itemId: 0 };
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
  if (!p.value) return '未开启';
  if (p.value.slimeRainTime > 0) {
    const mins = Math.max(1, Math.round(p.value.slimeRainTime / 3600));
    return `进行中 · 约 ${mins} 分钟`;
  }
  if (p.value.slimeRainTime < 0) return '冷却中';
  return '未开启';
});

const windSpeedText = computed(() => {
  const spd = p.value?.windSpeedTarget ?? 0;
  const mph = Math.round(Math.abs(spd) * 50);
  if (mph === 0) return '0 mph (无风)';
  return `${mph} mph (${spd > 0 ? '东风' : '西风'})`;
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
  showToast('已清除当前世界入侵');
}

function toggleSlimeRain(active: boolean) {
  if (!p.value) return;
  p.value.slimeRainTime = active ? 54000 : 0;
  markWorldModified();
  showToast(active ? '已开启史莱姆雨' : '已结束史莱姆雨');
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
          <Clock v-if="tab.id === 'time'" class="w-3.5 h-3.5 text-[#739CBF]" />
          <CloudRain v-else-if="tab.id === 'weather'" class="w-3.5 h-3.5 text-[#739CBF]" />
          <Compass v-else class="w-3.5 h-3.5 text-[#739CBF]" />
        </GuideIcon>
        <span>{{ tab.label }}</span>
      </button>
    </div>

    <Card v-if="activeSubTab === 'time'" class="bg-white border-[#EADFD9] shadow-sm">
      <CardHeader class="p-3 pb-2">
        <CardTitle class="text-xs font-bold text-[#4A3F3D] flex items-center gap-1.5">
          <GuideIcon :item-id="3064" :size="14" :standalone="standalone">
            <Clock class="w-3.5 h-3.5 text-[#739CBF]" />
          </GuideIcon>
          <span>时间、月相与日/月晷</span>
        </CardTitle>
      </CardHeader>
      <CardContent class="p-3 pt-0 flex flex-col gap-3">
        <div class="p-3 rounded-xl bg-[#FFF7F2] border border-[#EADFD9]/80 flex flex-col gap-2.5">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-1.5">
              <button
                type="button"
                :class="[
                  'inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs border transition-colors cursor-pointer',
                  p.dayTime
                    ? 'bg-[#EEF4F9] text-[#2F658D] border-[#C4D6E5] font-bold shadow-2xs'
                    : 'bg-white text-[#4A3F3D] font-semibold border-[#EADFD9] hover:bg-[#EFE7E2]',
                ]"
                @click="setDayPhase(true)"
              >
                <Sun class="w-3.5 h-3.5" />
                <span>白天</span>
              </button>
              <button
                type="button"
                :class="[
                  'inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs border transition-colors cursor-pointer',
                  !p.dayTime
                    ? 'bg-[#EEF4F9] text-[#2F658D] border-[#C4D6E5] font-bold shadow-2xs'
                    : 'bg-white text-[#4A3F3D] font-semibold border-[#EADFD9] hover:bg-[#EFE7E2]',
                ]"
                @click="setDayPhase(false)"
              >
                <Moon class="w-3.5 h-3.5" />
                <span>黑夜</span>
              </button>
              <span class="px-2 py-1 rounded-lg bg-white border border-[#EADFD9] font-mono text-xs font-bold text-[#2F658D]">
                {{ clockText }}
              </span>
            </div>

            <div class="flex flex-wrap items-center gap-1">
              <Button
                v-for="preset in WORLD_TIME_PRESETS"
                :key="preset.id"
                variant="outline"
                size="xs"
                class="h-6 text-[11px] px-2 border-[#EADFD9] bg-white text-[#4A3F3D] hover:bg-[#EFE7E2]"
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
              class="flex-1 accent-[#739CBF] cursor-pointer"
              @input="p.time = Number(($event.target as HTMLInputElement).value); markWorldModified()"
            />
            <span class="font-mono text-[11px] text-[#8E807C] w-24 text-right shrink-0">
              {{ Math.round(p.time) }} / {{ maxTimeForPhase }}
            </span>
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div class="p-3 rounded-xl bg-[#FFF7F2] border border-[#EADFD9]/80 flex flex-col gap-1.5">
            <span class="text-xs font-semibold text-[#4A3F3D] flex items-center gap-1.5">
              <GuideIcon :item-id="3096" :size="14" :standalone="standalone">
                <Moon class="w-3.5 h-3.5 text-[#739CBF]" />
              </GuideIcon>
              <span>当前月相</span>
            </span>
            <button
              type="button"
              class="h-8 px-2.5 rounded-lg border border-[#EADFD9] bg-white hover:bg-[#EFE7E2]/60 text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors"
              @click="moonPhaseModalOpen = true"
            >
              <span class="font-bold text-[#2F658D] truncate">{{ currentMoonPhaseLabel }}</span>
              <span class="inline-flex items-center gap-1 text-[11px] text-[#8E807C] shrink-0">
                <span class="font-mono">#{{ p.moonPhase }}</span>
                <ChevronRight class="w-3.5 h-3.5" />
              </span>
            </button>
          </div>

          <div class="p-3 rounded-xl bg-[#FFF7F2] border border-[#EADFD9]/80 flex flex-col gap-1.5">
            <span class="text-xs font-semibold text-[#4A3F3D] flex items-center gap-1.5">
              <GuideIcon :item-id="5381" :size="14" :standalone="standalone">
                <Moon class="w-3.5 h-3.5 text-[#E598A3]" />
              </GuideIcon>
              <span>月亮外观样式</span>
            </span>
            <button
              type="button"
              class="h-8 px-2.5 rounded-lg border border-[#EADFD9] bg-white hover:bg-[#EFE7E2]/60 text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors"
              @click="moonStyleModalOpen = true"
            >
              <span class="font-bold text-[#2F658D] truncate">{{ currentMoonStyleLabel }}</span>
              <span class="inline-flex items-center gap-1 text-[11px] text-[#8E807C] shrink-0">
                <span class="font-mono">#{{ p.moonType }}</span>
                <ChevronRight class="w-3.5 h-3.5" />
              </span>
            </button>
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div class="p-3 rounded-xl bg-[#FFF7F2] border border-[#EADFD9]/80 flex flex-col gap-2">
            <div class="flex items-center justify-between text-xs font-bold text-[#4A3F3D]">
              <span class="flex items-center gap-1.5">
                <GuideIcon :item-id="3064" :size="14" :standalone="standalone" />
                <span>附魔日晷冷却 (天)</span>
              </span>
              <Button
                variant="outline"
                size="xs"
                class="h-6 text-[11px] px-2 border-[#EADFD9] bg-white text-[#4A3F3D] hover:bg-[#EFE7E2]"
                @click="p.sundialCooldown = 0; markWorldModified()"
              >
                清零
              </Button>
            </div>
            <div class="flex items-center justify-between gap-2 text-xs">
              <input
                v-model.number="p.sundialCooldown"
                type="number"
                min="0"
                max="255"
                class="w-20 h-7 text-center font-bold rounded-lg border border-[#EADFD9] bg-white text-[#4A3F3D] outline-none"
                @input="markWorldModified()"
              />
              <div class="flex items-center gap-2">
                <span class="text-[#8E807C]">快进中</span>
                <Switch
                  :checked="p.fastForwardTimeToDawn"
                  @update:checked="(val: boolean) => { if (p) { p.fastForwardTimeToDawn = val; markWorldModified(); } }"
                />
              </div>
            </div>
          </div>

          <div
            :class="[
              'p-3 rounded-xl bg-[#FFF7F2] border border-[#EADFD9]/80 flex flex-col gap-2',
              worldData.version < 264 ? 'opacity-60' : '',
            ]"
          >
            <div class="flex items-center justify-between text-xs font-bold text-[#4A3F3D]">
              <span class="flex items-center gap-1.5">
                <GuideIcon :item-id="5381" :size="14" :standalone="standalone" />
                <span>附魔月晷冷却 (天)</span>
              </span>
              <Button
                variant="outline"
                size="xs"
                :disabled="worldData.version < 264"
                class="h-6 text-[11px] px-2 border-[#EADFD9] bg-white text-[#4A3F3D] hover:bg-[#EFE7E2]"
                @click="p.moondialCooldown = 0; markWorldModified()"
              >
                清零
              </Button>
            </div>
            <div class="flex items-center justify-between gap-2 text-xs">
              <input
                v-model.number="p.moondialCooldown"
                type="number"
                min="0"
                max="255"
                :disabled="worldData.version < 264"
                class="w-20 h-7 text-center font-bold rounded-lg border border-[#EADFD9] bg-white text-[#4A3F3D] outline-none"
                @input="markWorldModified()"
              />
              <div class="flex items-center gap-2">
                <span class="text-[#8E807C]">快进中</span>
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

    <Card v-else-if="activeSubTab === 'weather'" class="bg-white border-[#EADFD9] shadow-sm">
      <CardHeader class="p-3 pb-2">
        <CardTitle class="text-xs font-bold text-[#4A3F3D] flex items-center gap-1.5">
          <GuideIcon :item-id="3037" :size="14" :standalone="standalone">
            <CloudRain class="w-3.5 h-3.5 text-[#739CBF]" />
          </GuideIcon>
          <span>天气、事件与入侵</span>
        </CardTitle>
      </CardHeader>
      <CardContent class="p-3 pt-0 flex flex-col gap-3">
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <div class="p-3 rounded-xl bg-[#FFF7F2] border border-[#EADFD9]/80 flex flex-col gap-2">
            <span class="text-[11px] font-bold text-[#8E807C]">夜空与城镇事件</span>
            <div class="grid grid-cols-2 gap-2">
              <div class="flex items-center justify-between p-2 rounded-lg bg-white border border-[#EADFD9] text-xs gap-1">
                <span class="font-medium text-[#4A3F3D] flex items-center gap-1.5 min-w-0">
                  <GuideIcon :item-id="4271" :size="14" :standalone="standalone" />
                  <span class="truncate">血月</span>
                </span>
                <Switch
                  :checked="p.bloodMoon"
                  @update:checked="(val: boolean) => { if (p) { p.bloodMoon = val; markWorldModified(); } }"
                />
              </div>

              <div class="flex items-center justify-between p-2 rounded-lg bg-white border border-[#EADFD9] text-xs gap-1">
                <span class="font-medium text-[#4A3F3D] flex items-center gap-1.5 min-w-0">
                  <GuideIcon :item-id="2767" :size="14" :standalone="standalone" />
                  <span class="truncate">日食</span>
                </span>
                <Switch
                  :checked="p.eclipse"
                  @update:checked="(val: boolean) => { if (p) { p.eclipse = val; markWorldModified(); } }"
                />
              </div>

              <div class="flex items-center justify-between p-2 rounded-lg bg-white border border-[#EADFD9] text-xs gap-1">
                <span class="font-medium text-[#4A3F3D] flex items-center gap-1.5 min-w-0">
                  <GuideIcon :item-id="765" :size="14" :standalone="standalone" />
                  <span class="truncate">正在下雨</span>
                </span>
                <Switch
                  :checked="p.raining"
                  @update:checked="(val: boolean) => { if (p) { p.raining = val; if (val && p.rainTime <= 0) { p.rainTime = 43200; p.maxRain = 0.5; } markWorldModified(); } }"
                />
              </div>

              <div
                :class="[
                  'flex items-center justify-between p-2 rounded-lg bg-white border border-[#EADFD9] text-xs gap-1',
                  worldData.version < 174 ? 'opacity-60' : '',
                ]"
              >
                <span class="font-medium text-[#4A3F3D] flex items-center gap-1.5 min-w-0">
                  <GuideIcon :item-id="857" :size="14" :standalone="standalone" />
                  <span class="truncate">沙尘暴</span>
                </span>
                <Switch
                  :checked="p.sandstormHappening"
                  :disabled="worldData.version < 174"
                  @update:checked="(val: boolean) => { if (p) { p.sandstormHappening = val; if (val && p.sandstormTimeLeft <= 0) { p.sandstormTimeLeft = 28800; p.sandstormSeverity = 0.5; p.sandstormIntendedSeverity = 0.5; } markWorldModified(); } }"
                />
              </div>

              <div
                :class="[
                  'flex items-center justify-between p-2 rounded-lg bg-white border border-[#EADFD9] text-xs gap-1',
                  worldData.version < 170 ? 'opacity-60' : '',
                ]"
              >
                <span class="font-medium text-[#4A3F3D] flex items-center gap-1.5 min-w-0">
                  <GuideIcon :item-id="3732" :size="14" :standalone="standalone" />
                  <span class="truncate">派对进行中</span>
                </span>
                <Switch
                  :checked="p.partyManual || p.partyGenuine"
                  :disabled="worldData.version < 170"
                  @update:checked="(val: boolean) => { if (p) { p.partyManual = val; p.partyGenuine = false; markWorldModified(); } }"
                />
              </div>

              <div
                :class="[
                  'flex items-center justify-between p-2 rounded-lg bg-white border border-[#EADFD9] text-xs gap-1',
                  worldData.version < 207 ? 'opacity-60' : '',
                ]"
              >
                <span class="font-medium text-[#4A3F3D] flex items-center gap-1.5 min-w-0">
                  <GuideIcon :item-id="136" :size="14" :standalone="standalone" />
                  <span class="truncate">灯笼夜</span>
                </span>
                <Switch
                  :checked="p.lanternNightManual || p.lanternNightGenuine"
                  :disabled="worldData.version < 207"
                  @update:checked="(val: boolean) => { if (p) { p.lanternNightManual = val; p.lanternNightGenuine = false; markWorldModified(); } }"
                />
              </div>
            </div>
          </div>

          <div class="p-3 rounded-xl bg-[#F9D6DB]/20 border border-[#E598A3]/40 flex flex-col gap-2">
            <span class="text-[11px] font-bold text-[#8E807C]">强制节日开关</span>
            <div class="grid grid-cols-2 gap-2">
              <div
                :class="[
                  'flex items-center justify-between p-2 rounded-lg bg-white border border-[#EADFD9] text-xs gap-1',
                  worldData.version < 212 ? 'opacity-60' : '',
                ]"
              >
                <span class="font-medium text-[#4A3F3D] flex items-center gap-1.5 min-w-0">
                  <GuideIcon :item-id="1725" :size="14" :standalone="standalone" />
                  <span class="truncate">今日万圣节</span>
                </span>
                <Switch
                  :checked="p.forceHalloweenForToday"
                  :disabled="worldData.version < 212"
                  @update:checked="(val: boolean) => { if (p) { p.forceHalloweenForToday = val; markWorldModified(); } }"
                />
              </div>

              <div
                :class="[
                  'flex items-center justify-between p-2 rounded-lg bg-white border border-[#EADFD9] text-xs gap-1',
                  worldData.version < 212 ? 'opacity-60' : '',
                ]"
              >
                <span class="font-medium text-[#4A3F3D] flex items-center gap-1.5 min-w-0">
                  <GuideIcon :item-id="1958" :size="14" :standalone="standalone" />
                  <span class="truncate">今日圣诞节</span>
                </span>
                <Switch
                  :checked="p.forceXMasForToday"
                  :disabled="worldData.version < 212"
                  @update:checked="(val: boolean) => { if (p) { p.forceXMasForToday = val; markWorldModified(); } }"
                />
              </div>

              <div
                :class="[
                  'flex items-center justify-between p-2 rounded-lg bg-white border border-[#EADFD9] text-xs gap-1',
                  worldData.version < 287 ? 'opacity-60' : '',
                ]"
              >
                <span class="font-medium text-[#4A3F3D] flex items-center gap-1.5 min-w-0">
                  <GuideIcon :item-id="1844" :size="14" :standalone="standalone" />
                  <span class="truncate">永久万圣节</span>
                </span>
                <Switch
                  :checked="p.forceHalloweenForever"
                  :disabled="worldData.version < 287"
                  @update:checked="(val: boolean) => { if (p) { p.forceHalloweenForever = val; markWorldModified(); } }"
                />
              </div>

              <div
                :class="[
                  'flex items-center justify-between p-2 rounded-lg bg-white border border-[#EADFD9] text-xs gap-1',
                  worldData.version < 287 ? 'opacity-60' : '',
                ]"
              >
                <span class="font-medium text-[#4A3F3D] flex items-center gap-1.5 min-w-0">
                  <GuideIcon :item-id="1958" :size="14" :standalone="standalone" />
                  <span class="truncate">永久圣诞节</span>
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
          <div class="p-2.5 rounded-xl bg-[#FFF7F2] border border-[#EADFD9]/80 flex flex-col gap-2">
            <div class="flex items-center justify-between gap-1">
              <span class="font-semibold text-[#4A3F3D]">降雨时长与强度</span>
              <button
                type="button"
                :class="[
                  'h-5 px-1.5 rounded text-[10px] border transition-colors cursor-pointer',
                  isPermanentRain
                    ? 'bg-[#EEF4F9] text-[#2F658D] border-[#C4D6E5] font-bold'
                    : 'bg-white text-[#4A3F3D] border-[#EADFD9] hover:bg-[#EFE7E2]',
                ]"
                @click="togglePermanentRain"
              >
                {{ isPermanentRain ? '永久中' : '设为永久' }}
              </button>
            </div>
            <div class="flex items-center gap-2">
              <input
                v-model.number="rainMinutes"
                type="number"
                min="0"
                :disabled="isPermanentRain"
                class="w-16 h-7 text-center font-bold rounded-lg border border-[#EADFD9] bg-white text-[#4A3F3D] outline-none disabled:opacity-50"
              />
              <span class="text-[#8E807C] shrink-0">分钟</span>
              <input
                :value="p.maxRain"
                type="range"
                min="0"
                max="1"
                step="0.05"
                class="flex-1 min-w-0 accent-[#739CBF] cursor-pointer"
                @input="p.maxRain = Number(($event.target as HTMLInputElement).value); markWorldModified()"
              />
              <span class="font-mono text-[11px] text-[#4A3F3D] w-8 text-right shrink-0">
                {{ Math.round((p.maxRain || 0) * 100) }}%
              </span>
            </div>
          </div>

          <div class="p-2.5 rounded-xl bg-[#FFF7F2] border border-[#EADFD9]/80 flex flex-col gap-2">
            <div class="flex items-center justify-between gap-1">
              <span class="font-semibold text-[#4A3F3D]">史莱姆雨</span>
              <div class="flex items-center gap-1">
                <Button
                  variant="outline"
                  size="xs"
                  class="h-5 text-[10px] px-1.5 border-[#EADFD9] bg-white text-[#4A3F3D]"
                  @click="toggleSlimeRain(true)"
                >
                  开启
                </Button>
                <Button
                  variant="outline"
                  size="xs"
                  class="h-5 text-[10px] px-1.5 border-[#EADFD9] bg-white text-[#4A3F3D]"
                  @click="toggleSlimeRain(false)"
                >
                  结束
                </Button>
              </div>
            </div>
            <div class="flex items-center justify-between gap-2">
              <span class="text-[11px] font-semibold text-[#2F658D] truncate">{{ slimeRainStatus }}</span>
              <input
                v-model.number="p.slimeRainTime"
                type="number"
                class="w-20 h-7 px-1.5 text-center font-mono font-bold rounded-lg border border-[#EADFD9] bg-white text-[#4A3F3D] outline-none"
                @input="markWorldModified()"
              />
            </div>
          </div>

          <div class="p-2.5 rounded-xl bg-[#FFF7F2] border border-[#EADFD9]/80 flex flex-col gap-2">
            <span class="font-semibold text-[#4A3F3D]">派对 / 灯笼夜冷却 (天)</span>
            <div class="flex items-center gap-1.5">
              <span class="text-[#8E807C] shrink-0">派对</span>
              <input
                v-model.number="p.partyCooldown"
                type="number"
                min="0"
                class="w-14 h-7 text-center font-bold rounded-lg border border-[#EADFD9] bg-white text-[#4A3F3D] outline-none"
                @input="markWorldModified()"
              />
              <span class="text-[#8E807C] shrink-0">灯笼</span>
              <input
                v-model.number="p.lanternNightCooldown"
                type="number"
                min="0"
                class="w-14 h-7 text-center font-bold rounded-lg border border-[#EADFD9] bg-white text-[#4A3F3D] outline-none"
                @input="markWorldModified()"
              />
            </div>
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
          <div class="p-2.5 rounded-xl bg-[#FFF7F2] border border-[#EADFD9]/80 flex items-center gap-3">
            <span class="font-semibold text-[#4A3F3D] shrink-0">天空云量</span>
            <input
              :value="p.numClouds"
              type="range"
              min="0"
              max="200"
              step="5"
              class="flex-1 accent-[#739CBF] cursor-pointer"
              @input="p.numClouds = Number(($event.target as HTMLInputElement).value); markWorldModified()"
            />
            <span class="font-mono font-bold text-[#4A3F3D] w-10 text-right shrink-0">{{ p.numClouds }}</span>
          </div>

          <div class="p-2.5 rounded-xl bg-[#FFF7F2] border border-[#EADFD9]/80 flex items-center gap-3">
            <span class="font-semibold text-[#4A3F3D] shrink-0">目标风速</span>
            <input
              :value="p.windSpeedTarget"
              type="range"
              min="-0.8"
              max="0.8"
              step="0.02"
              class="flex-1 accent-[#739CBF] cursor-pointer"
              @input="p.windSpeedTarget = Number(($event.target as HTMLInputElement).value); markWorldModified()"
            />
            <span class="font-mono font-bold text-[#4A3F3D] w-24 text-right shrink-0">{{ windSpeedText }}</span>
          </div>
        </div>

        <div class="p-3 rounded-xl bg-[#FFF7F2] border border-[#EADFD9]/80 flex flex-col gap-2.5">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2 min-w-0">
              <span class="text-xs font-semibold text-[#4A3F3D] flex items-center gap-1.5 shrink-0">
                <GuideIcon :item-id="361" :size="14" :standalone="standalone">
                  <Swords class="w-3.5 h-3.5 text-[#739CBF]" />
                </GuideIcon>
                <span>当前入侵事件</span>
              </span>
              <button
                type="button"
                class="h-7 px-2.5 rounded-lg border border-[#EADFD9] bg-white hover:bg-[#EFE7E2]/60 text-xs flex items-center gap-1.5 cursor-pointer transition-colors"
                @click="invasionModalOpen = true"
              >
                <GuideIcon v-if="currentInvasionOption.itemId > 0" :item-id="currentInvasionOption.itemId" :size="13" :standalone="standalone" />
                <span class="font-bold text-[#2F658D]">{{ currentInvasionOption.label }}</span>
                <span class="text-[11px] text-[#8E807C]">更换</span>
                <ChevronRight class="w-3.5 h-3.5 text-[#8E807C]" />
              </button>
            </div>
            <Button
              variant="outline"
              size="xs"
              class="h-6 text-[11px] px-2 border-[#EADFD9] bg-white text-[#4A3F3D] hover:bg-[#EFE7E2]"
              @click="clearInvasion"
            >
              一键清除入侵
            </Button>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
            <div class="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white border border-[#EADFD9]">
              <span class="text-[#8E807C]">剩余敌人数量</span>
              <input
                v-model.number="p.invasionSize"
                type="number"
                min="0"
                class="w-20 h-7 text-center font-bold rounded border border-[#EADFD9] bg-[#FFF7F2] text-[#4A3F3D] outline-none"
                @input="markWorldModified()"
              />
            </div>
            <div class="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white border border-[#EADFD9]">
              <span class="text-[#8E807C]">入侵触发延迟</span>
              <input
                v-model.number="p.invasionDelay"
                type="number"
                min="0"
                class="w-20 h-7 text-center font-bold rounded border border-[#EADFD9] bg-[#FFF7F2] text-[#4A3F3D] outline-none"
                @input="markWorldModified()"
              />
            </div>
            <div class="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white border border-[#EADFD9]">
              <span class="text-[#8E807C]">入侵中心 X 坐标</span>
              <input
                v-model.number="p.invasionX"
                type="number"
                min="0"
                :max="p.maxTilesX"
                class="w-20 h-7 text-center font-mono font-bold rounded border border-[#EADFD9] bg-[#FFF7F2] text-[#4A3F3D] outline-none"
                @input="markWorldModified()"
              />
            </div>
          </div>
        </div>
      </CardContent>
    </Card>

    <Card v-else class="bg-white border-[#EADFD9] shadow-sm">
      <CardHeader class="p-3 pb-2">
        <CardTitle class="text-xs font-bold text-[#4A3F3D] flex items-center gap-1.5">
          <GuideIcon :item-id="393" :size="14" :standalone="standalone">
            <Compass class="w-3.5 h-3.5 text-[#739CBF]" />
          </GuideIcon>
          <span>关键坐标、世界进度与矿物档位</span>
        </CardTitle>
      </CardHeader>
      <CardContent class="p-3 pt-0 flex flex-col gap-3">
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
          <div class="p-2.5 rounded-xl bg-[#FFF7F2] border border-[#EADFD9]/80 flex flex-col gap-1.5">
            <span class="font-semibold text-[#4A3F3D]">出生点 (X / Y)</span>
            <div class="flex items-center gap-1.5">
              <input
                v-model.number="p.spawnX"
                type="number"
                min="0"
                :max="p.maxTilesX"
                class="w-full h-7 text-center font-mono font-bold rounded-lg border border-[#EADFD9] bg-white text-[#4A3F3D] outline-none"
                @input="markWorldModified()"
              />
              <span class="text-[#8E807C]">,</span>
              <input
                v-model.number="p.spawnY"
                type="number"
                min="0"
                :max="p.maxTilesY"
                class="w-full h-7 text-center font-mono font-bold rounded-lg border border-[#EADFD9] bg-white text-[#4A3F3D] outline-none"
                @input="markWorldModified()"
              />
            </div>
          </div>

          <div class="p-2.5 rounded-xl bg-[#FFF7F2] border border-[#EADFD9]/80 flex flex-col gap-1.5">
            <span class="font-semibold text-[#4A3F3D]">地牢入口 (X / Y)</span>
            <div class="flex items-center gap-1.5">
              <input
                v-model.number="p.dungeonX"
                type="number"
                min="0"
                :max="p.maxTilesX"
                class="w-full h-7 text-center font-mono font-bold rounded-lg border border-[#EADFD9] bg-white text-[#4A3F3D] outline-none"
                @input="markWorldModified()"
              />
              <span class="text-[#8E807C]">,</span>
              <input
                v-model.number="p.dungeonY"
                type="number"
                min="0"
                :max="p.maxTilesY"
                class="w-full h-7 text-center font-mono font-bold rounded-lg border border-[#EADFD9] bg-white text-[#4A3F3D] outline-none"
                @input="markWorldModified()"
              />
            </div>
          </div>

          <div class="p-2.5 rounded-xl bg-[#FFF7F2] border border-[#EADFD9]/80 flex flex-col gap-1.5">
            <span class="font-semibold text-[#4A3F3D]">地表 / 洞穴高度</span>
            <div class="h-7 px-2.5 rounded-lg border border-[#EADFD9] bg-white font-mono text-[#4A3F3D] flex items-center justify-between">
              <span>地表 {{ Math.round(p.surfaceLayer) }}</span>
              <span class="text-[#8E807C]">洞穴 {{ Math.round(p.rockLayer) }}</span>
            </div>
          </div>
        </div>

        <div class="p-3 rounded-xl bg-[#FFF7F2] border border-[#EADFD9]/80 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
          <div class="flex items-center justify-between p-2 rounded-lg bg-white border border-[#EADFD9]">
            <span class="font-medium text-[#4A3F3D] flex items-center gap-1.5">
              <GuideIcon :item-id="115" :size="14" :standalone="standalone" />
              <span>已敲暗影珠/之心</span>
            </span>
            <Switch
              :checked="p.shadowOrbSmashed"
              @update:checked="(val: boolean) => { if (p) { p.shadowOrbSmashed = val; markWorldModified(); } }"
            />
          </div>

          <div class="flex items-center justify-between p-2 rounded-lg bg-white border border-[#EADFD9]">
            <span class="font-medium text-[#4A3F3D] flex items-center gap-1.5">
              <GuideIcon :item-id="116" :size="14" :standalone="standalone" />
              <span>等待陨石降落</span>
            </span>
            <Switch
              :checked="p.spawnMeteor"
              @update:checked="(val: boolean) => { if (p) { p.spawnMeteor = val; markWorldModified(); } }"
            />
          </div>

          <div class="flex items-center justify-between gap-2 p-2 rounded-lg bg-white border border-[#EADFD9]">
            <div class="flex items-center gap-1.5 min-w-0">
              <span class="text-[11px] text-[#8E807C] shrink-0">珠数</span>
              <input
                v-model.number="p.shadowOrbCount"
                type="number"
                min="0"
                max="2"
                class="w-11 h-6.5 text-center font-bold rounded border border-[#EADFD9] bg-[#FFF7F2] text-[#4A3F3D] outline-none"
                title="当前暗影珠/猩红之心周期计数 (0~2)"
                @input="markWorldModified()"
              />
            </div>
            <div class="flex items-center gap-1.5 min-w-0">
              <span class="text-[11px] text-[#8E807C] shrink-0">祭坛</span>
              <input
                v-model.number="p.altarCount"
                type="number"
                min="0"
                class="w-12 h-6.5 text-center font-bold rounded border border-[#EADFD9] bg-[#FFF7F2] text-[#4A3F3D] outline-none"
                title="已敲碎恶魔/猩红祭坛总数"
                @input="markWorldModified()"
              />
            </div>
          </div>

          <div class="flex items-center justify-between gap-2 p-2 rounded-lg bg-white border border-[#EADFD9]">
            <span class="font-medium text-[#4A3F3D] shrink-0">邪教徒延迟</span>
            <div class="flex items-center gap-1">
              <input
                v-model.number="p.cultistDelay"
                type="number"
                min="0"
                class="w-16 h-6.5 text-center font-bold rounded border border-[#EADFD9] bg-[#FFF7F2] text-[#4A3F3D] outline-none"
                @input="markWorldModified()"
              />
              <Button
                variant="outline"
                size="xs"
                class="h-6 text-[10px] px-1.5 border-[#EADFD9] bg-white text-[#4A3F3D]"
                @click="p.cultistDelay = 0; markWorldModified(); showToast('已重置拜月教徒刷新延迟')"
              >
                刷新
              </Button>
            </div>
          </div>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
          <div
            v-if="worldData.version >= 216"
            class="p-3 rounded-xl bg-[#FFF7F2] border border-[#EADFD9]/80 flex flex-col gap-2"
          >
            <span class="font-semibold text-[#4A3F3D]">肉山前矿物</span>
            <div class="grid grid-cols-2 gap-2">
              <div
                v-for="tier in PRE_HARDMODE_ORE_TIERS"
                :key="tier.key"
                class="p-2 rounded-lg bg-white border border-[#EADFD9] flex flex-col gap-1.5"
              >
                <span class="text-[11px] font-semibold text-[#8E807C]">{{ tier.label }}</span>
                <div class="grid grid-cols-2 gap-1">
                  <button
                    v-for="opt in tier.options"
                    :key="opt.tileId"
                    type="button"
                    :class="[
                      'py-1 px-1.5 rounded-md border flex items-center justify-center gap-1 transition-colors cursor-pointer',
                      p[tier.key] === opt.tileId
                        ? 'bg-[#EEF4F9] text-[#2F658D] border-[#C4D6E5] font-bold'
                        : 'bg-[#FFF7F2] text-[#4A3F3D] border-[#EADFD9] hover:bg-[#EFE7E2]',
                    ]"
                    @click="p[tier.key] = opt.tileId; markWorldModified()"
                  >
                    <GuideIcon :item-id="opt.itemId" :size="13" :standalone="standalone" />
                    <span>{{ opt.label }}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div
            :class="[
              'p-3 rounded-xl bg-[#FFF7F2] border border-[#EADFD9]/80 flex flex-col gap-2',
              worldData.version < 216 ? 'lg:col-span-2' : '',
            ]"
          >
            <span class="font-semibold text-[#4A3F3D]">肉山后矿物</span>
            <div class="flex flex-col gap-2">
              <div
                v-for="tier in HARDMODE_ORE_TIERS"
                :key="tier.key"
                class="p-2 rounded-lg bg-white border border-[#EADFD9] flex flex-col gap-1.5"
              >
                <span class="text-[11px] font-semibold text-[#8E807C]">{{ tier.label }}</span>
                <div class="grid grid-cols-3 gap-1">
                  <button
                    v-for="opt in tier.options"
                    :key="opt.tileId"
                    type="button"
                    :class="[
                      'py-1 px-1 rounded-md border flex items-center justify-center gap-1 transition-colors cursor-pointer text-[11px]',
                      p[tier.key] === opt.tileId
                        ? 'bg-[#EEF4F9] text-[#2F658D] border-[#C4D6E5] font-bold'
                        : 'bg-[#FFF7F2] text-[#4A3F3D] border-[#EADFD9] hover:bg-[#EFE7E2]',
                    ]"
                    @click="p[tier.key] = opt.tileId; markWorldModified()"
                  >
                    <GuideIcon v-if="opt.itemId > 0" :item-id="opt.itemId" :size="12" :standalone="standalone" />
                    <span class="truncate">{{ opt.label }}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>

    <AppModal
      :open="moonPhaseModalOpen"
      title="选择当前月相"
      max-width-class="max-w-md"
      body-class="p-2.5 overflow-y-auto overscroll-contain grid grid-cols-2 sm:grid-cols-4 gap-1.5 content-start"
      @close="moonPhaseModalOpen = false"
    >
      <template #icon>
        <GuideIcon :item-id="3096" :size="16" :standalone="standalone">
          <Moon class="w-4 h-4 text-[#739CBF]" />
        </GuideIcon>
      </template>

      <button
        v-for="(label, idx) in MOON_PHASE_LABELS"
        :key="idx"
        type="button"
        :class="[
          'p-2 rounded-lg border text-xs flex items-center justify-between gap-1.5 transition-all cursor-pointer',
          p.moonPhase === idx
            ? 'bg-[#EEF4F9] text-[#2F658D] border-[#C4D6E5] font-bold shadow-2xs'
            : 'bg-[#FFF7F2] text-[#4A3F3D] font-semibold border-[#EADFD9] hover:bg-[#EFE7E2]',
        ]"
        @click="p.moonPhase = idx; markWorldModified(); moonPhaseModalOpen = false"
      >
        <span class="truncate">{{ label }}</span>
        <span class="text-[10px] font-mono opacity-70 shrink-0">#{{ idx }}</span>
      </button>
    </AppModal>

    <AppModal
      :open="moonStyleModalOpen"
      title="选择月亮外观样式"
      max-width-class="max-w-md"
      body-class="p-2.5 overflow-y-auto overscroll-contain grid grid-cols-3 gap-1.5 content-start"
      @close="moonStyleModalOpen = false"
    >
      <template #icon>
        <GuideIcon :item-id="5381" :size="16" :standalone="standalone">
          <Moon class="w-4 h-4 text-[#E598A3]" />
        </GuideIcon>
      </template>

      <button
        v-for="(label, idx) in MOON_STYLE_LABELS"
        :key="idx"
        type="button"
        :class="[
          'p-2 rounded-lg border text-xs flex items-center justify-between gap-1.5 transition-all cursor-pointer',
          p.moonType === idx
            ? 'bg-[#EEF4F9] text-[#2F658D] border-[#C4D6E5] font-bold shadow-2xs'
            : 'bg-[#FFF7F2] text-[#4A3F3D] font-semibold border-[#EADFD9] hover:bg-[#EFE7E2]',
        ]"
        @click="p.moonType = idx; markWorldModified(); moonStyleModalOpen = false"
      >
        <span class="truncate">{{ label }}</span>
        <span class="text-[10px] font-mono opacity-70 shrink-0">#{{ idx }}</span>
      </button>
    </AppModal>

    <AppModal
      :open="invasionModalOpen"
      title="选择当前入侵事件"
      max-width-class="max-w-sm"
      body-class="p-2.5 overflow-y-auto overscroll-contain grid grid-cols-1 sm:grid-cols-2 gap-1.5 content-start"
      @close="invasionModalOpen = false"
    >
      <template #icon>
        <GuideIcon :item-id="361" :size="16" :standalone="standalone">
          <Swords class="w-4 h-4 text-[#739CBF]" />
        </GuideIcon>
      </template>

      <button
        v-for="inv in INVASION_TYPE_OPTIONS"
        :key="inv.val"
        type="button"
        :class="[
          'p-2 rounded-lg border text-xs flex items-center gap-2 transition-all cursor-pointer text-left',
          p.invasionType === inv.val
            ? 'bg-[#EEF4F9] text-[#2F658D] border-[#C4D6E5] font-bold shadow-2xs'
            : 'bg-[#FFF7F2] text-[#4A3F3D] font-semibold border-[#EADFD9] hover:bg-[#EFE7E2]',
        ]"
        @click="selectInvasion(inv.val)"
      >
        <GuideIcon v-if="inv.itemId > 0" :item-id="inv.itemId" :size="15" :standalone="standalone" />
        <span class="truncate flex-1">{{ inv.label }}</span>
      </button>
    </AppModal>
  </div>
</template>
