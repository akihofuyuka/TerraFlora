<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { Check, Copy } from 'lucide-vue-next';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import AppSelect from '@/components/ui/AppSelect.vue';
import { showToast, store, touchGameConfig } from '@/store';
import { copyText } from '@/platform/clipboard';
import { getItemSpriteStyle } from '@/utils/sprite';
import {
  TERRARIA_LANGUAGE_OPTIONS,
  getClientUuid,
  getGameLanguage,
  getMappedBool,
  getMouseBorderColor,
  getMouseColor,
  getRawBool,
  getRawNumber,
  getRawString,
  hexToRgb,
  rgbToHex,
  setClientUuid,
  setGameLanguage,
  setMappedBool,
  setMouseBorderColor,
  setMouseColor,
  setRawBool,
  setRawFloat,
  setRawInt,
  setRawString,
  type MappedBoolSetting,
} from '@/core/gameConfig';

const { t } = useI18n();
const uuidCopied = ref(false);

const config = computed(() => store.gameConfig);

const currentLanguage = computed(() => {
  void store.gameConfigVersion;
  return config.value ? getGameLanguage(config.value) : 'en-US';
});

const currentClientUuid = computed(() => {
  void store.gameConfigVersion;
  return config.value ? getClientUuid(config.value) : '';
});

const mouseColorHex = computed(() => {
  void store.gameConfigVersion;
  return config.value ? rgbToHex(getMouseColor(config.value)) : '#ff325f';
});

const mouseBorderColor = computed(() => {
  void store.gameConfigVersion;
  return config.value ? getMouseBorderColor(config.value) : { r: 64, g: 64, b: 64, a: 64 };
});

const mouseBorderHex = computed(() => rgbToHex(mouseBorderColor.value));

const hasVolumeVoice = computed(() => {
  void store.gameConfigVersion;
  return Boolean(config.value && 'VolumeVoice' in config.value.raw);
});

function getMapped(key: MappedBoolSetting): boolean {
  void store.gameConfigVersion;
  return config.value ? getMappedBool(config.value, key) : false;
}

function setMapped(key: MappedBoolSetting, val: boolean) {
  if (!config.value) return;
  setMappedBool(config.value, key, val);
  touchGameConfig();
}

function getBool(key: string, fallback = false): boolean {
  void store.gameConfigVersion;
  return config.value ? getRawBool(config.value, key, fallback) : fallback;
}

function setBool(key: string, val: boolean) {
  if (!config.value) return;
  setRawBool(config.value, key, val);
  touchGameConfig();
}

function getNum(key: string, fallback = 0): number {
  void store.gameConfigVersion;
  return config.value ? getRawNumber(config.value, key, fallback) : fallback;
}

function getStr(key: string, fallback = ''): string {
  void store.gameConfigVersion;
  return config.value ? getRawString(config.value, key, fallback) : fallback;
}

function setStr(key: string, value: string) {
  if (!config.value) return;
  setRawString(config.value, key, value);
  touchGameConfig();
}

function setInt(key: string, rawVal: string | number, min: number, max: number) {
  if (!config.value) return;
  setRawInt(config.value, key, Number(rawVal), min, max);
  touchGameConfig();
}

function setFloat(key: string, rawVal: string | number, min: number, max: number, digits = 2) {
  if (!config.value) return;
  setRawFloat(config.value, key, Number(rawVal), min, max, digits);
  touchGameConfig();
}

function onLanguageChange(code: string) {
  if (!config.value) return;
  setGameLanguage(config.value, code);
  touchGameConfig();
}

function onClientUuidInput(value: string) {
  if (!config.value) return;
  setClientUuid(config.value, value);
  touchGameConfig();
}

async function copyClientUuid() {
  const val = currentClientUuid.value;
  if (!val) return;
  const ok = await copyText(val, 'TerraFlora');
  if (ok) {
    uuidCopied.value = true;
    setTimeout(() => {
      uuidCopied.value = false;
    }, 1500);
  } else {
    showToast(t('common.gameConfig.copyFailed'));
  }
}

function onMouseColorChange(hex: string) {
  if (!config.value) return;
  const rgb = hexToRgb(hex);
  if (!rgb) return;
  setMouseColor(config.value, rgb);
  touchGameConfig();
}

function onMouseBorderHexChange(hex: string) {
  if (!config.value) return;
  const rgb = hexToRgb(hex);
  if (!rgb) return;
  setMouseBorderColor(config.value, { ...rgb, a: mouseBorderColor.value.a });
  touchGameConfig();
}

function onMouseBorderAlphaChange(alpha: number) {
  if (!config.value) return;
  setMouseBorderColor(config.value, { ...mouseBorderColor.value, a: alpha });
  touchGameConfig();
}

const languageSelectOptions = computed(() => {
  const base = TERRARIA_LANGUAGE_OPTIONS.map((o) => ({
    value: o.code,
    label: o.label,
    hint: o.code,
  }));
  if (currentLanguage.value && !base.some((o) => o.value === currentLanguage.value)) {
    base.push({ value: currentLanguage.value, label: currentLanguage.value, hint: '' });
  }
  return base;
});

type PrimaryToggleItem =
  | { kind: 'raw'; key: string; label: string }
  | { kind: 'mapped'; key: MappedBoolSetting; label: string };

const primaryToggleItems = computed<PrimaryToggleItem[]>(() => {
  if (config.value?.platform === 'mobile') {
    return [
      { kind: 'raw', key: 'UnlockMusicSwap', label: t('common.gameConfig.fields.unlockMusicSwap') },
      { kind: 'raw', key: 'UPNP', label: t('common.gameConfig.fields.upnp') },
      { kind: 'raw', key: 'NetSafetyDisabled', label: t('common.gameConfig.fields.netSafetyDisabled') },
      { kind: 'raw', key: 'FilterNetworkText', label: t('common.gameConfig.fields.filterNetworkText') },
      { kind: 'mapped', key: 'disableLeftShiftTrash', label: t('common.gameConfig.fields.disableLeftShiftTrash') },
      { kind: 'raw', key: 'AutoSwing', label: t('common.gameConfig.fields.autoSwing') },
      { kind: 'raw', key: 'FrameRateEnabled', label: t('common.gameConfig.fields.showFps') },
      { kind: 'raw', key: 'BatterySavingEnabled', label: t('common.gameConfig.fields.batterySaving') },
      { kind: 'raw', key: 'AutoSave', label: t('common.gameConfig.fields.autoSave') },
      { kind: 'raw', key: 'CraftFromNearbyChests', label: t('common.gameConfig.fields.craftFromNearbyChests') },
      { kind: 'raw', key: 'Use4PageInventory', label: t('common.gameConfig.fields.use4PageInventory') },
      { kind: 'raw', key: 'UseHorizontalHotbar', label: t('common.gameConfig.fields.useHorizontalHotbar') },
      { kind: 'raw', key: 'EnableMagnify', label: t('common.gameConfig.fields.enableMagnify') },
      { kind: 'raw', key: 'AllowLANPlay', label: t('common.gameConfig.fields.allowLanPlay') },
      { kind: 'raw', key: 'AllowOnlinePlay', label: t('common.gameConfig.fields.allowOnlinePlay') },
      { kind: 'raw', key: 'PinchZoomEnabled', label: t('common.gameConfig.fields.pinchZoom') },
      { kind: 'mapped', key: 'screenShake', label: t('common.gameConfig.fields.screenShake') },
      { kind: 'raw', key: 'GoreVisualsAllowed', label: t('common.gameConfig.fields.goreVisuals') },
    ];
  }
  return [
    { kind: 'raw', key: 'PlayWhenUnfocused', label: t('common.gameConfig.fields.playWhenUnfocused') },
    { kind: 'raw', key: 'QuickLaunch', label: t('common.gameConfig.fields.quickLaunch') },
    { kind: 'raw', key: 'UnpinFromCore0', label: t('common.gameConfig.fields.unpinFromCore0') },
    { kind: 'raw', key: 'Support4K', label: t('common.gameConfig.fields.support4K') },
    { kind: 'raw', key: 'UseExperimentalFeatures', label: t('common.gameConfig.fields.experimentalFeatures') },
    { kind: 'raw', key: 'SettingsUnlock_WorldEvil', label: t('common.gameConfig.fields.unlockWorldEvil') },
    { kind: 'raw', key: 'UnlockMusicSwap', label: t('common.gameConfig.fields.unlockMusicSwap') },
    { kind: 'raw', key: 'AssetFileWatcherEnabled', label: t('common.gameConfig.fields.assetFileWatcher') },
    { kind: 'mapped', key: 'disableLeftShiftTrash', label: t('common.gameConfig.fields.disableLeftShiftTrash') },
    { kind: 'raw', key: 'DisableQuickTrash', label: t('common.gameConfig.fields.disableQuickTrash') },
    { kind: 'raw', key: 'SettingDontScaleMainMenuUp', label: t('common.gameConfig.fields.dontScaleMainMenu') },
    { kind: 'raw', key: 'SettingBlockGamepadsEntirely', label: t('common.gameConfig.fields.blockGamepads') },
    { kind: 'raw', key: 'AllowUnfocusedInputOnGamepad', label: t('common.gameConfig.fields.allowUnfocusedGamepad') },
    { kind: 'raw', key: 'SettingsEnabled_AutoReuseAllItems', label: t('common.gameConfig.fields.autoReuseAllItems') },
    { kind: 'raw', key: 'AutoPause', label: t('common.gameConfig.fields.autoPause') },
    { kind: 'raw', key: 'AutoSave', label: t('common.gameConfig.fields.autoSave') },
    { kind: 'raw', key: 'CraftFromNearbyChests', label: t('common.gameConfig.fields.craftFromNearbyChests') },
    { kind: 'raw', key: 'Fullscreen', label: t('common.gameConfig.fields.fullscreen') },
    { kind: 'raw', key: 'WindowBorderless', label: t('common.gameConfig.fields.windowBorderless') },
    { kind: 'raw', key: 'ShowBossBarHealthText', label: t('common.gameConfig.fields.showBossBarHealthText') },
    { kind: 'raw', key: 'GoreVisualsAllowed', label: t('common.gameConfig.fields.goreVisuals') },
  ];
});

type SelectFieldSpec =
  | { kind: 'string'; key: string; label: string; fallback: string; options: Array<{ value: string; label: string }> }
  | { kind: 'int'; key: string; label: string; fallback: number; min: number; max: number; options: Array<{ value: number; label: string }> };

const selectFields = computed<SelectFieldSpec[]>(() => {
  const shared: SelectFieldSpec[] = [
    {
      kind: 'string',
      key: 'PlayerResourcesSet',
      label: t('common.gameConfig.fields.playerResourcesSet'),
      fallback: 'New',
      options: [
        { value: 'New', label: t('common.gameConfig.options.resNew') },
        { value: 'NewWithText', label: t('common.gameConfig.options.resNewText') },
        { value: 'HorizontalBars', label: t('common.gameConfig.options.resBars') },
        { value: 'HorizontalBarsWithText', label: t('common.gameConfig.options.resBarsText') },
        { value: 'HorizontalBarsWithFullText', label: t('common.gameConfig.options.resBarsFullText') },
        { value: 'Classic', label: t('common.gameConfig.options.resClassic') },
      ],
    },
    {
      kind: 'string',
      key: 'MinimapFrame',
      label: t('common.gameConfig.fields.minimapFrame'),
      fallback: 'Default',
      options: [
        { value: 'Default', label: t('common.gameConfig.options.mapDefault') },
        { value: 'Golden', label: t('common.gameConfig.options.mapGolden') },
        { value: 'Remix', label: t('common.gameConfig.options.mapRemix') },
        { value: 'Sticks', label: t('common.gameConfig.options.mapSticks') },
        { value: 'StoneGold', label: t('common.gameConfig.options.mapStoneGold') },
        { value: 'TwigLeaf', label: t('common.gameConfig.options.mapTwigLeaf') },
        { value: 'Leaf', label: t('common.gameConfig.options.mapLeaf') },
        { value: 'Retro', label: t('common.gameConfig.options.mapRetro') },
        { value: 'Valkyrie', label: t('common.gameConfig.options.mapValkyrie') },
      ],
    },
    {
      kind: 'int',
      key: 'LightingMode',
      label: t('common.gameConfig.fields.lightingMode'),
      fallback: 0,
      min: 0,
      max: 3,
      options: [
        { value: 0, label: t('common.gameConfig.options.lightingColor') },
        { value: 1, label: t('common.gameConfig.options.lightingWhite') },
        { value: 2, label: t('common.gameConfig.options.lightingRetro') },
        { value: 3, label: t('common.gameConfig.options.lightingTrippy') },
      ],
    },
    {
      kind: 'int',
      key: 'GraphicsQuality',
      label: t('common.gameConfig.fields.graphicsQuality'),
      fallback: 0,
      min: 0,
      max: 3,
      options: [
        { value: 0, label: t('common.gameConfig.options.qualityAuto') },
        { value: 1, label: t('common.gameConfig.options.qualityLow') },
        { value: 2, label: t('common.gameConfig.options.qualityMedium') },
        { value: 3, label: t('common.gameConfig.options.qualityHigh') },
      ],
    },
  ];

  if (config.value?.platform === 'pc') {
    shared.push(
      {
        kind: 'int',
        key: 'FrameSkipMode',
        label: t('common.gameConfig.fields.frameSkipMode'),
        fallback: 2,
        min: 0,
        max: 2,
        options: [
          { value: 0, label: t('common.gameConfig.options.off') },
          { value: 1, label: t('common.gameConfig.options.frameSkipSubtle') },
          { value: 2, label: t('common.gameConfig.options.on') },
        ],
      },
      {
        kind: 'int',
        key: 'DoorAutoOpeningMode',
        label: t('common.gameConfig.fields.doorAutoOpeningMode'),
        fallback: 2,
        min: 0,
        max: 2,
        options: [
          { value: 0, label: t('common.gameConfig.options.off') },
          { value: 1, label: t('common.gameConfig.options.gamepadOnly') },
          { value: 2, label: t('common.gameConfig.options.on') },
        ],
      }
    );
  } else {
    shared.push({
      kind: 'int',
      key: 'AutoPauseMode',
      label: t('common.gameConfig.fields.autoPause'),
      fallback: 1,
      min: 0,
      max: 2,
      options: [
        { value: 0, label: t('common.gameConfig.options.off') },
        { value: 1, label: t('common.gameConfig.options.menusOnly') },
        { value: 2, label: t('common.gameConfig.options.on') },
      ],
    });
  }
  return shared;
});

interface NumberFieldSpec {
  key: string;
  label: string;
  min: number;
  max: number;
  step?: number;
  fallback: number;
}

const numberFields = computed<NumberFieldSpec[]>(() => {
  const shared: NumberFieldSpec[] = [
    { key: 'WorldRollbacksToKeep', label: t('common.gameConfig.fields.worldRollbacks'), min: 0, max: 20, fallback: 2 },
    { key: 'TeamNameplateDistance', label: t('common.gameConfig.fields.teamNameplateDistance'), min: 0, max: 10000, step: 100, fallback: 2000 },
    { key: 'MultiplayerNPCSmoothingRange', label: t('common.gameConfig.fields.multiplayerNpcSmoothing'), min: 0, max: 2000, step: 50, fallback: 300 },
  ];
  if (config.value?.platform === 'pc') {
    shared.push(
      { key: 'WaterfallDrawLimit', label: t('common.gameConfig.fields.waterfallDrawLimit'), min: 0, max: 10000, step: 100, fallback: 1000 },
      { key: 'FilterLimit', label: t('common.gameConfig.fields.filterLimit'), min: 0, max: 64, fallback: 16 },
      { key: 'DisplayWidth', label: t('common.gameConfig.fields.displayWidth'), min: 640, max: 7680, fallback: 1920 },
      { key: 'DisplayHeight', label: t('common.gameConfig.fields.displayHeight'), min: 480, max: 4320, fallback: 1080 }
    );
  } else {
    shared.push({
      key: 'AutoSaveFrequency',
      label: t('common.gameConfig.fields.autoSaveFreq'),
      min: 1,
      max: 60,
      fallback: 10,
    });
  }
  return shared;
});

interface RangeFieldSpec {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  fallback: number;
  wideOnMobile?: boolean;
}

const rangeFields = computed<RangeFieldSpec[]>(() =>
  config.value?.platform === 'pc'
    ? [
        { key: 'Zoom', label: t('common.gameConfig.fields.zoom'), min: 1, max: 2, step: 0.01, fallback: 1 },
        { key: 'UIScale', label: t('common.gameConfig.fields.uiScale'), min: 0.5, max: 2, step: 0.01, fallback: 1 },
      ]
    : [
        { key: 'DefaultWorldZoomScale', label: t('common.gameConfig.fields.mobileZoom'), min: 0.5, max: 3, step: 0.05, fallback: 1.5, wideOnMobile: true },
      ]
);

const volumeFields = computed(() => [
  { key: 'VolumeSound', label: t('common.gameConfig.fields.volSound') },
  { key: 'VolumeMusic', label: t('common.gameConfig.fields.volMusic') },
  { key: 'VolumeAmbient', label: t('common.gameConfig.fields.volAmbient') },
  ...(hasVolumeVoice.value ? [{ key: 'VolumeVoice', label: t('common.gameConfig.fields.volVoice') }] : []),
]);

function onSelectFieldChange(field: SelectFieldSpec, val: string | number) {
  if (field.kind === 'string') setStr(field.key, String(val));
  else setInt(field.key, val, field.min, field.max);
}

function onNumberFieldChange(field: NumberFieldSpec, e: Event) {
  const input = e.target as HTMLInputElement;
  const raw = input.value.trim();
  if (!raw || !Number.isFinite(Number(raw))) {
    input.value = String(getNum(field.key, field.fallback));
    return;
  }
  setInt(field.key, raw, field.min, field.max);
  input.value = String(getNum(field.key, field.fallback));
}
</script>

<template>
  <Card v-if="config" class="bg-white border-[#EADFD9] shadow-sm">
    <CardHeader class="p-3 pb-2">
      <CardTitle class="text-xs font-bold text-[#4A3F3D] flex items-center gap-1.5">
        <span :style="getItemSpriteStyle(1344, 14)"></span>
        <span>
          {{
            config.platform === 'mobile'
              ? t('common.gameConfig.mobileSectionTitle')
              : t('common.gameConfig.pcSectionTitle')
          }}
        </span>
      </CardTitle>
    </CardHeader>

    <CardContent class="p-3 pt-0 flex flex-col gap-3">
      <!-- 游戏语言与客户端 UUID（仅支持手动编辑与复制） -->
      <div class="p-3 rounded-xl bg-[#FFF7F2] border border-[#EADFD9]/80 grid grid-cols-1 md:grid-cols-12 gap-2.5">
        <div class="md:col-span-4 flex flex-col gap-1 text-xs">
          <span class="font-semibold text-[#4A3F3D]">{{ t('common.gameConfig.fields.language') }}</span>
          <AppSelect
            :model-value="currentLanguage"
            :options="languageSelectOptions"
            @update:model-value="onLanguageChange(String($event))"
          />
        </div>

        <div class="md:col-span-8 flex flex-col gap-1 text-xs">
          <span class="font-semibold text-[#4A3F3D]">{{ t('common.gameConfig.fields.clientUuid') }}</span>
          <div class="flex items-center gap-1.5">
            <Input
              :model-value="currentClientUuid"
              type="text"
              :placeholder="t('common.gameConfig.fields.clientUuidPlaceholder')"
              class="h-8 text-xs font-mono bg-white border-[#EADFD9] text-[#4A3F3D] flex-1 min-w-0"
              @update:model-value="onClientUuidInput(String($event))"
            />
            <Button
              variant="outline"
              size="sm"
              class="h-8 px-2.5 text-xs border-[#EADFD9] bg-white text-[#4A3F3D] hover:bg-[#EFE7E2] gap-1 shrink-0"
              :disabled="!currentClientUuid"
              :title="t('common.actions.copy')"
              @click="copyClientUuid"
            >
              <Check v-if="uuidCopied" class="w-3.5 h-3.5 text-emerald-600" />
              <Copy v-else class="w-3.5 h-3.5" />
            </Button>
          </div>
        </div>
      </div>

      <!-- 隐藏项与高频实用开关 -->
      <div class="p-3 rounded-xl bg-[#FFF7F2] border border-[#EADFD9]/80 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
        <div
          v-for="item in primaryToggleItems"
          :key="item.key"
          class="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-white border border-[#EADFD9] text-xs"
        >
          <span class="font-medium text-[#4A3F3D] truncate">{{ item.label }}</span>
          <Switch
            class="shrink-0"
            :checked="item.kind === 'mapped' ? getMapped(item.key) : getBool(item.key)"
            @update:checked="item.kind === 'mapped' ? setMapped(item.key, $event) : setBool(item.key, $event)"
          />
        </div>
      </div>

      <!-- 常用界面风格与画质下拉 -->
      <div class="p-3 rounded-xl bg-[#FFF7F2] border border-[#EADFD9]/80 grid grid-cols-2 sm:grid-cols-3 gap-2.5">
        <div v-for="field in selectFields" :key="field.key" class="flex flex-col gap-1 text-xs">
          <span class="font-semibold text-[#4A3F3D]">{{ field.label }}</span>
          <AppSelect
            :model-value="field.kind === 'string' ? getStr(field.key, field.fallback) : getNum(field.key, field.fallback)"
            :options="field.options"
            @update:model-value="onSelectFieldChange(field, $event)"
          />
        </div>
      </div>

      <!-- 隐藏数值上限、音量与光标配色 -->
      <div class="p-3 rounded-xl bg-[#FFF7F2] border border-[#EADFD9]/80 flex flex-col gap-3">
        <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
          <label v-for="field in numberFields" :key="field.key" class="flex flex-col gap-1 text-xs">
            <span class="font-semibold text-[#4A3F3D]">{{ field.label }}</span>
            <input
              type="number"
              :min="field.min"
              :max="field.max"
              :step="field.step ?? 1"
              :value="getNum(field.key, field.fallback)"
              class="h-8 px-2.5 rounded-lg border border-[#EADFD9] bg-white text-[#4A3F3D] font-semibold text-xs outline-none"
              @change="onNumberFieldChange(field, $event)"
            />
          </label>

          <label
            v-for="field in rangeFields"
            :key="field.key"
            :class="['flex flex-col gap-1 text-xs', field.wideOnMobile ? 'col-span-2 sm:col-span-1' : '']"
          >
            <span class="font-semibold text-[#4A3F3D]">
              {{ field.label }} ({{ getNum(field.key, field.fallback).toFixed(2) }})
            </span>
            <div class="h-8 px-2.5 rounded-lg border border-[#EADFD9] bg-white flex items-center">
              <input
                type="range"
                :min="field.min"
                :max="field.max"
                :step="field.step"
                :value="getNum(field.key, field.fallback)"
                class="w-full accent-[#739CBF]"
                @input="setFloat(field.key, ($event.target as HTMLInputElement).value, field.min, field.max, 2)"
              />
            </div>
          </label>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div :class="['grid gap-2 p-2.5 rounded-lg bg-white border border-[#EADFD9]', hasVolumeVoice ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3']">
            <label v-for="vol in volumeFields" :key="vol.key" class="flex flex-col gap-1 text-[11px]">
              <span class="font-semibold text-[#4A3F3D]">
                {{ vol.label }} {{ Math.round(getNum(vol.key, 0.75) * 100) }}%
              </span>
              <input
                type="range"
                min="0"
                max="1"
                step="0.01"
                :value="getNum(vol.key, 0.75)"
                class="accent-[#739CBF]"
                @input="setFloat(vol.key, ($event.target as HTMLInputElement).value, 0, 1, 2)"
              />
            </label>
          </div>

          <div class="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-white border border-[#EADFD9] text-xs text-[#4A3F3D]">
            <label class="flex items-center gap-1.5 font-semibold">
              <span>{{ t('common.gameConfig.fields.cursorFill') }}</span>
              <input
                type="color"
                :value="mouseColorHex"
                class="w-6 h-6 rounded cursor-pointer border border-[#EADFD9]"
                @input="onMouseColorChange(($event.target as HTMLInputElement).value)"
              />
            </label>

            <label class="flex items-center gap-1.5 font-semibold">
              <span>{{ t('common.gameConfig.fields.cursorBorder') }}</span>
              <input
                type="color"
                :value="mouseBorderHex"
                class="w-6 h-6 rounded cursor-pointer border border-[#EADFD9]"
                @input="onMouseBorderHexChange(($event.target as HTMLInputElement).value)"
              />
            </label>

            <label class="flex items-center gap-1.5 text-[11px] font-semibold">
              <span>{{ t('common.gameConfig.fields.cursorBorderAlpha') }} {{ mouseBorderColor.a }}</span>
              <input
                type="range"
                min="0"
                max="255"
                :value="mouseBorderColor.a"
                class="w-16 accent-[#739CBF]"
                @input="onMouseBorderAlphaChange(Number(($event.target as HTMLInputElement).value))"
              />
            </label>
          </div>
        </div>
      </div>
    </CardContent>
  </Card>
</template>
