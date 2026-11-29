<script setup lang="ts">
import { computed } from 'vue';
import { Sparkles } from 'lucide-vue-next';
import { markWorldModified, showToast, store } from '@/store';
import {
  CREATIVE_POWER_IDS,
  getCreativePowerBool,
  getCreativePowerFloat,
  getGameModeLabel,
  setCreativePowerBool,
  setCreativePowerFloat,
} from '@/core/wld';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import GuideIcon from '@/components/guide/GuideIcon.vue';

defineProps<{
  standalone?: boolean;
}>();

const worldData = computed(() => store.worldData);
const p = computed(() => store.worldData?.props ?? null);
const powers = computed(() => store.worldData?.creativePowers ?? []);

const boolPowers = [
  { id: CREATIVE_POWER_IDS.time_setfrozen, label: '冻结时间流动', itemId: 17 },
  { id: CREATIVE_POWER_IDS.biomespread_setfrozen, label: '禁止邪恶生物群落蔓延', itemId: 59 },
  { id: CREATIVE_POWER_IDS.rain_setfrozen, label: '锁定降雨与天气变化', itemId: 765 },
  { id: CREATIVE_POWER_IDS.wind_setfrozen, label: '锁定风向与风速变化', itemId: 857 },
] as const;

const timeSpeedFloat = computed(() =>
  getCreativePowerFloat(powers.value, CREATIVE_POWER_IDS.time_setspeed, 0)
);
const timeSpeedMultiplier = computed(() => Math.round((1 + timeSpeedFloat.value * 23) * 10) / 10);

const difficultyFloat = computed(() =>
  getCreativePowerFloat(powers.value, CREATIVE_POWER_IDS.setdifficulty, 0)
);
const difficultyMultiplier = computed(() => {
  const f = difficultyFloat.value;
  if (f <= 1 / 3) {
    return (0.5 + f * 1.5).toFixed(2);
  }
  return (1 + ((f - 1 / 3) / (2 / 3)) * 2).toFixed(2);
});

const difficultyPresets = [
  { label: '旅途 0.5x', val: 0 },
  { label: '经典 1.0x', val: 1 / 3 },
  { label: '专家 2.0x', val: 2 / 3 },
  { label: '大师 3.0x', val: 1 },
] as const;

const timeSpeedPresets = [
  { label: '1x', val: 0 },
  { label: '6x', val: 5 / 23 },
  { label: '12x', val: 11 / 23 },
  { label: '24x', val: 1 },
] as const;

function switchToJourneyMode() {
  if (!worldData.value || !p.value) return;
  p.value.gameMode = 3;
  worldData.value.gameMode = 3;
  worldData.value.gameModeLabel = getGameModeLabel(3);
  markWorldModified();
  showToast('已将世界切换为旅途模式');
}

function togglePower(id: number, val: boolean) {
  if (!worldData.value) return;
  setCreativePowerBool(worldData.value.creativePowers, id, val);
  markWorldModified();
}

function updateFloatPower(id: number, val: number) {
  if (!worldData.value) return;
  setCreativePowerFloat(worldData.value.creativePowers, id, val);
  markWorldModified();
}
</script>

<template>
  <Card v-if="worldData && p && worldData.hasCreativePowers" class="bg-white border-[#EADFD9] shadow-sm">
    <CardHeader class="p-3 pb-2">
      <CardTitle class="text-xs font-bold text-[#4A3F3D] flex items-center gap-1.5">
        <GuideIcon :item-id="5437" :size="14" :standalone="standalone">
          <Sparkles class="w-3.5 h-3.5 text-[#739CBF]" />
        </GuideIcon>
        <span>旅途模式世界权限</span>
      </CardTitle>
    </CardHeader>

    <CardContent class="p-3 pt-0 flex flex-col gap-3">
      <div
        v-if="p.gameMode !== 3"
        class="p-2.5 rounded-xl bg-[#F9D6DB]/35 border border-[#E598A3]/60 flex flex-wrap items-center justify-between gap-2 text-xs text-[#4A3F3D]"
      >
        <span>非旅途模式世界，切换后权限生效。</span>
        <Button
          variant="secondary"
          size="xs"
          class="h-6 text-[11px] px-2.5 bg-white border border-[#E598A3]/60 text-[#4A3F3D] hover:bg-[#F9D6DB]/50 font-semibold"
          @click="switchToJourneyMode"
        >
          切换为旅途模式
        </Button>
      </div>

      <div class="p-3 rounded-xl bg-[#FFF7F2] border border-[#EADFD9]/80 flex flex-col gap-2">
        <span class="text-[11px] font-bold text-[#8E807C]">环境与蔓延开关</span>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div
            v-for="item in boolPowers"
            :key="item.id"
            class="flex items-center justify-between p-2 rounded-lg bg-white border border-[#EADFD9] text-xs"
          >
            <span class="font-medium text-[#4A3F3D] flex items-center gap-1.5">
              <GuideIcon :item-id="item.itemId" :size="14" :standalone="standalone" />
              <span>{{ item.label }}</span>
            </span>
            <Switch
              :checked="getCreativePowerBool(powers, item.id)"
              @update:checked="(val: boolean) => togglePower(item.id, val)"
            />
          </div>
        </div>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div class="p-3 rounded-xl bg-[#FFF7F2] border border-[#EADFD9]/80 flex flex-col gap-2 text-xs">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="font-semibold text-[#4A3F3D]">时间流速 ({{ timeSpeedMultiplier }}x)</span>
            <div class="flex items-center gap-1">
              <button
                v-for="preset in timeSpeedPresets"
                :key="preset.label"
                type="button"
                :class="[
                  'h-5 text-[10px] px-1.5 rounded border transition-colors cursor-pointer',
                  Math.abs(timeSpeedFloat - preset.val) < 0.02
                    ? 'bg-[#EEF4F9] text-[#2F658D] border-[#C4D6E5] font-bold'
                    : 'bg-white text-[#4A3F3D] border-[#EADFD9] hover:bg-[#EFE7E2]',
                ]"
                @click="updateFloatPower(CREATIVE_POWER_IDS.time_setspeed, preset.val)"
              >
                {{ preset.label }}
              </button>
            </div>
          </div>
          <input
            :value="timeSpeedFloat"
            type="range"
            min="0"
            max="1"
            step="0.01"
            class="w-full accent-[#739CBF] cursor-pointer"
            @input="updateFloatPower(CREATIVE_POWER_IDS.time_setspeed, Number(($event.target as HTMLInputElement).value))"
          />
        </div>

        <div class="p-3 rounded-xl bg-[#FFF7F2] border border-[#EADFD9]/80 flex flex-col gap-2 text-xs">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="font-semibold text-[#4A3F3D]">难度倍率 ({{ difficultyMultiplier }}x)</span>
            <div class="flex items-center gap-1">
              <button
                v-for="preset in difficultyPresets"
                :key="preset.label"
                type="button"
                :class="[
                  'h-5 text-[10px] px-1.5 rounded border transition-colors cursor-pointer',
                  Math.abs(difficultyFloat - preset.val) < 0.02
                    ? 'bg-[#EEF4F9] text-[#2F658D] border-[#C4D6E5] font-bold'
                    : 'bg-white text-[#4A3F3D] border-[#EADFD9] hover:bg-[#EFE7E2]',
                ]"
                @click="updateFloatPower(CREATIVE_POWER_IDS.setdifficulty, preset.val)"
              >
                {{ preset.label }}
              </button>
            </div>
          </div>
          <input
            :value="difficultyFloat"
            type="range"
            min="0"
            max="1"
            step="0.01"
            class="w-full accent-[#739CBF] cursor-pointer"
            @input="updateFloatPower(CREATIVE_POWER_IDS.setdifficulty, Number(($event.target as HTMLInputElement).value))"
          />
        </div>
      </div>
    </CardContent>
  </Card>
</template>
