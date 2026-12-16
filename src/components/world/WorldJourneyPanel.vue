<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { Sparkles } from 'lucide-vue-next';
import { markWorldModified, store } from '@/store';
import {
  CREATIVE_POWER_IDS,
  getCreativePowerBool,
  getCreativePowerFloat,
  setCreativePowerBool,
  setCreativePowerFloat,
} from '@/core/wld';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import GuideIcon from '@/components/guide/GuideIcon.vue';

const { t } = useI18n();

const worldData = computed(() => store.worldData);
const p = computed(() => store.worldData?.props ?? null);
const powers = computed(() => store.worldData?.creativePowers ?? []);

const boolPowers = computed(() => [
  { id: CREATIVE_POWER_IDS.time_setfrozen, label: t('world.journey.powers.freezeTime'), itemId: 17 },
  { id: CREATIVE_POWER_IDS.biomespread_setfrozen, label: t('world.journey.powers.freezeBiomeSpread'), itemId: 59 },
  { id: CREATIVE_POWER_IDS.rain_setfrozen, label: t('world.journey.powers.freezeRain'), itemId: 765 },
  { id: CREATIVE_POWER_IDS.wind_setfrozen, label: t('world.journey.powers.freezeWind'), itemId: 857 },
]);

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

const difficultyPresets = computed(() => [
  { label: t('world.journey.difficultyPresets.journey'), val: 0 },
  { label: t('world.journey.difficultyPresets.classic'), val: 1 / 3 },
  { label: t('world.journey.difficultyPresets.expert'), val: 2 / 3 },
  { label: t('world.journey.difficultyPresets.master'), val: 1 },
]);

const timeSpeedPresets = [
  { label: '1x', val: 0 },
  { label: '6x', val: 5 / 23 },
  { label: '12x', val: 11 / 23 },
  { label: '24x', val: 1 },
] as const;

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
        <GuideIcon :item-id="5437" :size="14">
          <Sparkles class="w-3.5 h-3.5 text-[#739CBF]" />
        </GuideIcon>
        <span>{{ t('world.journey.title') }}</span>
      </CardTitle>
    </CardHeader>

    <CardContent class="p-3 pt-0 flex flex-col gap-3">
      <div class="p-3 rounded-xl bg-[#FFF7F2] border border-[#EADFD9]/80 flex flex-col gap-2">
        <span class="text-[11px] font-bold text-[#8E807C]">{{ t('world.journey.envSection') }}</span>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div
            v-for="item in boolPowers"
            :key="item.id"
            class="flex items-center justify-between p-2 rounded-lg bg-white border border-[#EADFD9] text-xs"
          >
            <span class="font-medium text-[#4A3F3D] flex items-center gap-1.5">
              <GuideIcon :item-id="item.itemId" :size="14" />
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
            <span class="font-semibold text-[#4A3F3D]">{{ t('world.journey.timeSpeed', { value: timeSpeedMultiplier }) }}</span>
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
            <span class="font-semibold text-[#4A3F3D]">{{ t('world.journey.difficultyMultiplier', { value: difficultyMultiplier }) }}</span>
            <div class="flex items-center gap-1">
              <button
                v-for="preset in difficultyPresets"
                :key="preset.val"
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
