<script setup lang="ts">
import { ref, computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { Map as MapIcon } from 'lucide-vue-next';
import { store, showToast, handleSlotClick, deselectSlot, togglePlayerFavorite } from '@/store';
import { unpackTempSlots } from '@/core/plr';
import { hasNativeLibrary, parentDirFromSavePath, playerMapFolderBase } from '@/platform/saveStorage';
import ItemSlot from './ItemSlot.vue';
import PlayerMapManagerModal from './player/PlayerMapManagerModal.vue';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { getItemSpriteStyle } from '@/utils/sprite';

const { t } = useI18n();

const tempOpen = ref(false);
const refundsOpen = ref(false);
const dialoguesOpen = ref(false);
const mapManagerOpen = ref(false);

const activeMapParentDir = computed(() => parentDirFromSavePath(store.plrSourcePath));
const activeMapPlayerBase = computed(() => playerMapFolderBase(store.fileName || p.value?.name || ''));
const canManageMaps = computed(
  () => hasNativeLibrary() && Boolean(activeMapParentDir.value && activeMapPlayerBase.value)
);

const p = computed(() => store.player);
const v = computed(() => store.targetVersion);

const versionCompatHints = computed(() => {
  if (store.targetEdition === 'xindong') return [];
  const hints: string[] = [];
  if (v.value < 310) hints.push(t('player.archive.hintDialogues'));
  if (v.value < 300) hints.push(t('player.archive.hintRefunds'));
  if (v.value < 254) hints.push(t('player.archive.hintDeaths'));
  if (v.value < 253) hints.push(t('player.archive.hintSuperCart'));
  if (v.value < 230) hints.push(t('player.archive.hintBiomeTorch'));
  if (v.value < 229) hints.push(t('player.archive.hintTorchGod'));
  if (v.value < 214) hints.push(t('player.archive.hintTempSlots'));
  if (v.value < 206) hints.push(t('player.archive.hintGolf'));
  if (v.value < 200) hints.push(t('player.archive.hintRespawn'));
  if (v.value < 181) hints.push(t('player.archive.hintBartender'));
  if (v.value < 164) hints.push(t('player.archive.hintBuilderAcc'));
  if (v.value < 138) hints.push(t('player.archive.hintPlayTime'));
  if (v.value < 128) hints.push(t('player.archive.hintTaxMoney'));
  if (v.value < 115) hints.push(t('player.archive.hintHideInfo'));
  if (v.value < 98) hints.push(t('player.archive.hintAngler'));
  return hints;
});

const TICKS_PER_SECOND = 10_000_000n;

const playHours = computed({
  get: () => {
    const secs = Number((p.value?.playTime ?? 0n) / TICKS_PER_SECOND);
    return Math.floor(Math.max(0, secs) / 3600);
  },
  set: (hours: number) => updatePlayTime(Math.max(0, Math.floor(hours || 0)), playMinutes.value),
});

const playMinutes = computed({
  get: () => {
    const secs = Number((p.value?.playTime ?? 0n) / TICKS_PER_SECOND);
    return Math.floor((Math.max(0, secs) % 3600) / 60);
  },
  set: (mins: number) => updatePlayTime(playHours.value, Math.max(0, Math.min(59, Math.floor(mins || 0)))),
});

function updatePlayTime(hours: number, minutes: number) {
  if (!p.value) return;
  const totalSeconds = BigInt(Math.max(0, hours) * 3600 + Math.max(0, minutes) * 60);
  p.value.playTime = totalSeconds * TICKS_PER_SECOND;
  store.isModified = true;
}

const safeTaxCopper = computed(() => Math.max(0, Math.floor(p.value?.taxMoney || 0)));

const taxGold = computed({
  get: () => Math.floor(safeTaxCopper.value / 10_000),
  set: (gold: number) => updateTaxCoins(gold, taxSilver.value, taxCopper.value),
});

const taxSilver = computed({
  get: () => Math.floor((safeTaxCopper.value % 10_000) / 100),
  set: (silver: number) => updateTaxCoins(taxGold.value, silver, taxCopper.value),
});

const taxCopper = computed({
  get: () => safeTaxCopper.value % 100,
  set: (copper: number) => updateTaxCoins(taxGold.value, taxSilver.value, copper),
});

function updateTaxCoins(gold: number, silver: number, copper: number) {
  if (!p.value) return;
  const g = Math.max(0, Math.floor(gold || 0));
  const s = Math.max(0, Math.min(99, Math.floor(silver || 0)));
  const c = Math.max(0, Math.min(99, Math.floor(copper || 0)));
  p.value.taxMoney = g * 10_000 + s * 100 + c;
  store.isModified = true;
}

const safePveDeaths = computed({
  get: () => Math.max(0, Math.floor(p.value?.pveDeaths || 0)),
  set: (val: number) => {
    if (!p.value) return;
    p.value.pveDeaths = Math.max(0, Math.floor(val || 0));
    store.isModified = true;
  },
});

const safePvpDeaths = computed({
  get: () => Math.max(0, Math.floor(p.value?.pvpDeaths || 0)),
  set: (val: number) => {
    if (!p.value) return;
    p.value.pvpDeaths = Math.max(0, Math.floor(val || 0));
    store.isModified = true;
  },
});

const bartenderStatus = computed({
  get: () => Math.max(0, Math.min(255, Math.floor(p.value?.bartender ?? 0))),
  set: (val: number) => {
    if (!p.value) return;
    p.value.bartender = Math.max(0, Math.min(255, Math.floor(val || 0)));
    store.isModified = true;
  },
});

const superCartUnlocked = computed(() => ((p.value?.superCart ?? 0) & 1) !== 0);

const superCartEnabled = computed({
  get: () => ((p.value?.superCart ?? 0) & 2) !== 0,
  set: (val: boolean) => {
    if (!p.value) return;
    p.value.superCart = val ? (p.value.superCart | 2) : (p.value.superCart & ~2);
    store.isModified = true;
  },
});

const respawnSeconds = computed({
  get: () => Math.max(0, Math.min(1000, Math.round((p.value?.respawnTimer ?? 0) / 60))),
  set: (sec: number) => {
    if (!p.value) return;
    const clamped = Math.max(0, Math.min(1000, Math.round(Number(sec) || 0)));
    p.value.respawnTimer = clamped * 60;
    store.isModified = true;
  },
});

function toggleDeadState(val: boolean) {
  if (!p.value) return;
  p.value.dead = val;
  p.value.respawnTimer = val ? (p.value.respawnTimer > 0 ? p.value.respawnTimer : 600) : 0;
  store.isModified = true;
}

function revivePlayer() {
  if (!p.value) return;
  p.value.dead = false;
  p.value.respawnTimer = 0;
  store.isModified = true;
  showToast(t('player.archive.toastRevived'));
}

function markModified() {
  store.isModified = true;
}

function addSpawn() {
  if (!p.value) return;
  p.value.spawns.push({ sx: 0, sy: 0, wid: 0, sname: 'NewWorld' });
  store.isModified = true;
}

function removeSpawn(idx: number) {
  if (!p.value) return;
  p.value.spawns.splice(idx, 1);
  store.isModified = true;
  showToast(t('player.archive.toastSpawnRemoved'));
}

function clearSpawns() {
  if (!p.value) return;
  p.value.spawns = [];
  store.isModified = true;
  showToast(t('player.archive.toastSpawnsCleared'));
}

const tempSlotLabels = computed(() => [
  t('player.archive.tempCursor'),
  t('player.archive.tempResearch'),
  t('player.archive.tempGuide'),
  t('player.archive.tempReforge'),
]);

const unpackedTempSlots = computed(() =>
  p.value ? unpackTempSlots(p.value.tempBitmask, p.value.tempItems) : []
);

function addRefundSlot() {
  if (!p.value) return;
  p.value.refunds.push({ id: 0, stack: 0, prefix: 0 });
  const newIdx = p.value.refunds.length - 1;
  store.isModified = true;
  handleSlotClick('refundSlot', newIdx);
}

function removeRefundItem(idx: number) {
  if (!p.value) return;
  if (store.selectedSlot?.slotType === 'refundSlot') {
    deselectSlot();
  }
  p.value.refunds.splice(idx, 1);
  store.isModified = true;
}

function addDialogue() {
  if (!p.value) return;
  p.value.dialogues.push('');
  store.isModified = true;
}

function removeDialogue(idx: number) {
  if (!p.value) return;
  p.value.dialogues.splice(idx, 1);
  store.isModified = true;
}

function clearTempItems() {
  if (!p.value) return;
  if (store.selectedSlot?.slotType === 'tempSlot') {
    deselectSlot();
  }
  p.value.tempBitmask = 0;
  p.value.tempItems = [];
  store.isModified = true;
  showToast(t('player.archive.toastTempCleared'));
}

function clearRefunds() {
  if (!p.value) return;
  if (store.selectedSlot?.slotType === 'refundSlot') {
    deselectSlot();
  }
  p.value.refunds = [];
  store.isModified = true;
  showToast(t('player.archive.toastRefundsCleared'));
}

function clearDialogues() {
  if (!p.value) return;
  p.value.dialogues = [];
  store.isModified = true;
  showToast(t('player.archive.toastDialoguesCleared'));
}

interface PdaAccessoryItem {
  index: number;
  label: string;
  itemId: number;
}

interface PdaGroup {
  id: string;
  title: string;
  itemId: number;
  items: PdaAccessoryItem[];
}

const pdaGroups = computed<PdaGroup[]>(() => [
  {
    id: 'gps',
    title: t('player.archive.pdaGps'),
    itemId: 395,
    items: [
      { index: 0, label: t('player.archive.pdaWatch'), itemId: 17 },
      { index: 4, label: t('player.archive.pdaDepthMeter'), itemId: 18 },
      { index: 3, label: t('player.archive.pdaCompass'), itemId: 393 },
    ],
  },
  {
    id: 'fish',
    title: t('player.archive.pdaFishFinder'),
    itemId: 3036,
    items: [
      { index: 1, label: t('player.archive.pdaWeatherRadio'), itemId: 3037 },
      { index: 7, label: t('player.archive.pdaSextant'), itemId: 3096 },
      { index: 2, label: t('player.archive.pdaFishGuide'), itemId: 3120 },
    ],
  },
  {
    id: 'goblin',
    title: t('player.archive.pdaGoblinTech'),
    itemId: 3121,
    items: [
      { index: 9, label: t('player.archive.pdaStopwatch'), itemId: 3099 },
      { index: 12, label: t('player.archive.pdaDpsMeter'), itemId: 3119 },
      { index: 10, label: t('player.archive.pdaMetalDetector'), itemId: 3102 },
    ],
  },
  {
    id: 'rek',
    title: t('player.archive.pdaRek'),
    itemId: 3122,
    items: [
      { index: 5, label: t('player.archive.pdaRadar'), itemId: 3084 },
      { index: 11, label: t('player.archive.pdaLifeform'), itemId: 3118 },
      { index: 6, label: t('player.archive.pdaTallyCounter'), itemId: 3095 },
    ],
  },
]);

function toggleInfoDisplay(index: number) {
  if (!p.value) return;
  p.value.hideInfo[index] = !p.value.hideInfo[index];
  store.isModified = true;
}

function showAllInfoDisplays() {
  if (!p.value) return;
  p.value.hideInfo = p.value.hideInfo.map(() => false);
  store.isModified = true;
  showToast(t('player.archive.toastInfoShowAll'));
}

function hideAllInfoDisplays() {
  if (!p.value) return;
  p.value.hideInfo = p.value.hideInfo.map(() => true);
  store.isModified = true;
  showToast(t('player.archive.toastInfoHideAll'));
}

const builderAccToggleDefs = computed<{ index: number; label: string; itemId: number; tip: string }[]>(() => [
  { index: 0, label: t('player.archive.builderRuler'), itemId: 486, tip: t('player.archive.builderRulerTip') },
  { index: 1, label: t('player.archive.builderGrid'), itemId: 2799, tip: t('player.archive.builderGridTip') },
  { index: 2, label: t('player.archive.builderPresserator'), itemId: 3624, tip: t('player.archive.builderPresseratorTip') },
  { index: 3, label: t('player.archive.builderSprayer'), itemId: 2216, tip: t('player.archive.builderSprayerTip') },
  { index: 8, label: t('player.archive.builderForceWire'), itemId: 3611, tip: t('player.archive.builderForceWireTip') },
  { index: 10, label: t('player.archive.builderBlockSwap'), itemId: 2214, tip: t('player.archive.builderBlockSwapTip') },
  { index: 11, label: t('player.archive.builderBiomeTorch'), itemId: 5043, tip: t('player.archive.builderBiomeTorchTip') },
]);

const builderAccTierDefs = computed<{ index: number; label: string; itemId: number }[]>(() => [
  { index: 4, label: t('player.archive.wireRed'), itemId: 509 },
  { index: 5, label: t('player.archive.wireGreen'), itemId: 851 },
  { index: 6, label: t('player.archive.wireBlue'), itemId: 850 },
  { index: 7, label: t('player.archive.wireYellow'), itemId: 3612 },
  { index: 9, label: t('player.archive.wireActuator'), itemId: 849 },
]);

const wireTierOptions = computed(() => [
  { value: 0, label: t('player.archive.wireBright') },
  { value: 1, label: t('player.archive.wireNormal') },
  { value: 2, label: t('player.archive.wireFaded') },
  { value: 3, label: t('player.archive.wireHidden') },
]);

function setBuilderAccValue(index: number, val: number) {
  if (!p.value) return;
  while (p.value.builderAcc.length < 12) {
    p.value.builderAcc.push(0);
  }
  p.value.builderAcc[index] = val;
  if (index === 11) {
    p.value.usingBiomeTorches = val === 0;
  }
  store.isModified = true;
}

function toggleBuilderAcc(index: number) {
  if (!p.value) return;
  const isOn = (p.value.builderAcc[index] ?? 0) === 0;
  setBuilderAccValue(index, isOn ? 1 : 0);
}

function cycleBuilderAccTier(index: number) {
  if (!p.value) return;
  const current = p.value.builderAcc[index] ?? 1;
  const next = (current + 1) % 4;
  setBuilderAccValue(index, next);
}

function getWireTierClass(tier: number): string {
  switch (tier) {
    case 0:
      return 'bg-[#739CBF]/18 border-[#739CBF]/70 text-[#4A3F3D]';
    case 1:
      return 'bg-[#FFF7F2] border-[#EADFD9] text-[#4A3F3D] hover:bg-[#EFE7E2]/70';
    case 2:
      return 'bg-[#EFE7E2]/75 border-[#EADFD9] text-[#8E807C] hover:bg-[#EFE7E2]';
    default:
      return 'bg-[#EFE7E2]/50 border-[#EADFD9] text-[#8E807C] hover:bg-[#EFE7E2]/80';
  }
}

function getWireTierIconClass(tier: number): string {
  if (tier === 2) return 'opacity-65';
  if (tier >= 3) return 'opacity-35 grayscale';
  return '';
}

function getWireTierLabel(tier: number): string {
  return wireTierOptions.value.find(opt => opt.value === tier)?.label ?? t('player.archive.wireNormal');
}

function resetBuilderAcc() {
  if (!p.value) return;
  p.value.builderAcc = [1, ...Array(11).fill(0)];
  p.value.usingBiomeTorches = true;
  store.isModified = true;
  showToast(t('player.archive.toastBuilderReset'));
}
</script>

<template>
  <div v-if="p" class="flex flex-col gap-3">
    <!-- 低版本导出兼容提示 -->
    <div
      v-if="versionCompatHints.length > 0"
      class="px-3 py-2 rounded-xl bg-[#F9D6DB]/35 border border-[#E598A3]/60 text-[11px] text-[#4A3F3D] leading-relaxed"
    >
      <strong>{{ t('player.archive.compatLead', { version: v }) }}</strong>{{ t('player.archive.compatBody', { fields: versionCompatHints.join(t('player.archive.listSep')) }) }}
    </div>

    <!-- 1. 游玩统计 -->
    <Card class="bg-white border-[#EADFD9] shadow-sm">
      <CardHeader class="p-3 pb-2">
        <CardTitle class="text-xs font-bold text-[#4A3F3D] flex items-center gap-1.5">
          <span :style="getItemSpriteStyle(3036, 14)"></span>
          <span>{{ t('player.archive.playStatsTitle') }}</span>
        </CardTitle>
      </CardHeader>
      <CardContent class="p-3 pt-0 text-xs">
        <!-- 游玩统计 -->
        <div class="grid grid-cols-2 lg:grid-cols-3 gap-2">
          <!-- 游玩时长 -->
          <div class="col-span-2 sm:col-span-1 p-2.5 rounded-lg bg-[#FFF7F2]/80 flex flex-col justify-between gap-1.5 min-w-0">
            <div class="flex items-center justify-between gap-2">
              <span class="font-bold text-[#4A3F3D] flex items-center gap-1.5 whitespace-nowrap">
                <span class="shrink-0" :style="getItemSpriteStyle(17, 14)"></span>
                <span>{{ t('player.archive.playTime') }}</span>
              </span>
              <Button
                variant="outline"
                size="xs"
                class="h-5 text-[10px] px-1.5 border-[#EADFD9] text-[#4A3F3D] hover:bg-[#EFE7E2] shrink-0"
                @click="updatePlayTime(0, 0)"
              >
                {{ t('player.archive.zeroOut') }}
              </Button>
            </div>
            <div class="flex items-center gap-1.5 whitespace-nowrap">
              <input
                v-model.number="playHours"
                type="number"
                min="0"
                class="w-14 h-7 text-center font-bold rounded border border-[#EADFD9] bg-white text-[#4A3F3D] outline-none"
              />
              <span class="text-[#8E807C] shrink-0">{{ t('player.archive.hours') }}</span>
              <input
                v-model.number="playMinutes"
                type="number"
                min="0"
                max="59"
                class="w-12 h-7 text-center font-bold rounded border border-[#EADFD9] bg-white text-[#4A3F3D] outline-none"
              />
              <span class="text-[#8E807C] shrink-0">{{ t('player.archive.minutes') }}</span>
            </div>
          </div>

          <!-- 渔夫任务次数 -->
          <div class="col-span-2 sm:col-span-1 p-2.5 rounded-lg bg-[#FFF7F2]/80 flex flex-col justify-between gap-1.5 min-w-0">
            <div class="flex flex-wrap items-center justify-between gap-1.5">
              <span class="font-bold text-[#4A3F3D] flex items-center gap-1.5 whitespace-nowrap">
                <span class="shrink-0" :style="getItemSpriteStyle(3120, 14)"></span>
                <span>{{ t('player.archive.anglerQuests') }}</span>
              </span>
              <div class="flex items-center gap-1 shrink-0">
                <Button
                  variant="outline"
                  size="xs"
                  class="h-5 text-[10px] px-1.5 border-[#EADFD9] text-[#4A3F3D] hover:bg-[#EFE7E2]"
                  @click="p.anglerQuestsFinished = 30; store.isModified = true"
                >
                  {{ t('player.archive.angler30') }}
                </Button>
                <Button
                  variant="outline"
                  size="xs"
                  class="h-5 text-[10px] px-1.5 border-[#EADFD9] text-[#4A3F3D] hover:bg-[#EFE7E2]"
                  @click="p.anglerQuestsFinished = 200; store.isModified = true"
                >
                  {{ t('player.archive.angler200') }}
                </Button>
              </div>
            </div>
            <input
              v-model.number="p.anglerQuestsFinished"
              type="number"
              min="0"
              class="w-full h-7 px-2 font-bold rounded border border-[#EADFD9] bg-white text-[#4A3F3D] outline-none"
              @input="store.isModified = true"
            />
          </div>

          <!-- 税收官待领钱币 (金/银/铜三格) -->
          <div class="col-span-2 sm:col-span-1 p-2.5 rounded-lg bg-[#FFF7F2]/80 flex flex-col justify-between gap-1.5 min-w-0">
            <div class="flex flex-wrap items-center justify-between gap-1.5">
              <span class="font-bold text-[#4A3F3D] flex items-center gap-1.5 whitespace-nowrap">
                <span class="shrink-0" :style="getItemSpriteStyle(73, 14)"></span>
                <span>{{ t('player.archive.taxMoney') }}</span>
              </span>
              <div class="flex items-center gap-1 shrink-0">
                <Button
                  variant="outline"
                  size="xs"
                  class="h-5 text-[10px] px-1.5 border-[#EADFD9] text-[#4A3F3D] hover:bg-[#EFE7E2]"
                  @click="p.taxMoney = 250000; store.isModified = true"
                >
                  {{ t('player.archive.taxCap') }}
                </Button>
                <Button
                  variant="outline"
                  size="xs"
                  class="h-5 text-[10px] px-1.5 border-[#EADFD9] text-[#4A3F3D] hover:bg-[#EFE7E2]"
                  @click="p.taxMoney = 0; store.isModified = true"
                >
                  {{ t('player.archive.zeroOut') }}
                </Button>
              </div>
            </div>
            <div class="flex flex-wrap items-center gap-1.5">
              <div class="flex items-center gap-1">
                <input
                  v-model.number="taxGold"
                  type="number"
                  min="0"
                  class="w-12 h-7 px-1 text-center font-bold rounded border border-[#EADFD9] bg-white text-[#4A3F3D] outline-none"
                />
                <span class="shrink-0" :style="getItemSpriteStyle(73, 13)" :title="t('player.archive.coinGold')"></span>
              </div>
              <div class="flex items-center gap-1">
                <input
                  v-model.number="taxSilver"
                  type="number"
                  min="0"
                  max="99"
                  class="w-10 h-7 px-1 text-center font-bold rounded border border-[#EADFD9] bg-white text-[#4A3F3D] outline-none"
                />
                <span class="shrink-0" :style="getItemSpriteStyle(72, 13)" :title="t('player.archive.coinSilver')"></span>
              </div>
              <div class="flex items-center gap-1">
                <input
                  v-model.number="taxCopper"
                  type="number"
                  min="0"
                  max="99"
                  class="w-10 h-7 px-1 text-center font-bold rounded border border-[#EADFD9] bg-white text-[#4A3F3D] outline-none"
                />
                <span class="shrink-0" :style="getItemSpriteStyle(71, 13)" :title="t('player.archive.coinCopper')"></span>
              </div>
            </div>
          </div>

          <!-- 高尔夫积分 -->
          <div class="col-span-1 p-2.5 rounded-lg bg-[#FFF7F2]/80 flex flex-col justify-between gap-1.5 min-w-0">
            <div class="flex flex-wrap items-center justify-between gap-1">
              <span class="font-bold text-[#4A3F3D] flex items-center gap-1.5 whitespace-nowrap">
                <span class="shrink-0" :style="getItemSpriteStyle(4039, 14)"></span>
                <span>{{ t('player.archive.golfScore') }}</span>
              </span>
              <Button
                variant="outline"
                size="xs"
                class="h-5 text-[10px] px-1.5 border-[#EADFD9] text-[#4A3F3D] hover:bg-[#EFE7E2] shrink-0"
                @click="p.golferScore = 2000; store.isModified = true"
              >
                {{ t('player.archive.golfMax') }}
              </Button>
            </div>
            <input
              v-model.number="p.golferScore"
              type="number"
              min="0"
              class="w-full h-7 px-2 font-bold rounded border border-[#EADFD9] bg-white text-[#4A3F3D] outline-none"
              @input="store.isModified = true"
            />
          </div>

          <!-- 酒馆老板引导 -->
          <div class="col-span-1 p-2.5 rounded-lg bg-[#FFF7F2]/80 flex flex-col justify-between gap-1.5 min-w-0">
            <div class="flex flex-wrap items-center justify-between gap-1">
              <span class="text-[11px] font-semibold text-[#4A3F3D] flex items-center gap-1 whitespace-nowrap">
                <span class="shrink-0" :style="getItemSpriteStyle(3817, 13)"></span>
                <span>{{ t('player.archive.bartenderQuest') }}</span>
              </span>
              <Button
                variant="outline"
                size="xs"
                :disabled="bartenderStatus === 0"
                class="h-5 text-[10px] px-1.5 border-[#EADFD9] text-[#4A3F3D] hover:bg-[#EFE7E2] disabled:opacity-45 disabled:cursor-not-allowed shrink-0"
                @click="bartenderStatus = 0"
              >
                {{ t('player.archive.resetZero') }}
              </Button>
            </div>
            <div class="flex items-center gap-1.5 min-w-0">
              <input
                v-model.number="bartenderStatus"
                type="number"
                min="0"
                max="255"
                class="w-12 h-7 px-1 text-center font-bold rounded border border-[#EADFD9] bg-white text-[#4A3F3D] outline-none shrink-0"
              />
              <span class="text-[10px] text-[#8E807C] truncate">
                {{ bartenderStatus === 0 ? t('player.archive.bartenderUnclaimed') : t('player.archive.bartenderStage', { stage: bartenderStatus }) }}
              </span>
            </div>
          </div>

          <!-- PvE 死亡次数 -->
          <div class="col-span-1 p-2.5 rounded-lg bg-[#FFF7F2]/80 flex flex-col justify-between gap-1.5 min-w-0">
            <div class="flex items-center justify-between gap-1">
              <span class="text-[11px] font-semibold text-[#8E807C] whitespace-nowrap">{{ t('player.archive.pveDeaths') }}</span>
              <Button
                variant="outline"
                size="xs"
                :disabled="safePveDeaths === 0"
                class="h-5 text-[10px] px-1.5 border-[#EADFD9] text-[#4A3F3D] hover:bg-[#EFE7E2] disabled:opacity-45 disabled:cursor-not-allowed shrink-0"
                @click="safePveDeaths = 0"
              >
                {{ t('player.archive.zeroOut') }}
              </Button>
            </div>
            <input
              v-model.number="safePveDeaths"
              type="number"
              min="0"
              class="w-full h-7 px-2 font-bold rounded border border-[#EADFD9] bg-white text-[#4A3F3D] outline-none"
            />
          </div>

          <!-- PvP 死亡次数 -->
          <div class="col-span-1 p-2.5 rounded-lg bg-[#FFF7F2]/80 flex flex-col justify-between gap-1.5 min-w-0">
            <div class="flex items-center justify-between gap-1">
              <span class="text-[11px] font-semibold text-[#8E807C] whitespace-nowrap">{{ t('player.archive.pvpDeaths') }}</span>
              <Button
                variant="outline"
                size="xs"
                :disabled="safePvpDeaths === 0"
                class="h-5 text-[10px] px-1.5 border-[#EADFD9] text-[#4A3F3D] hover:bg-[#EFE7E2] disabled:opacity-45 disabled:cursor-not-allowed shrink-0"
                @click="safePvpDeaths = 0"
              >
                {{ t('player.archive.zeroOut') }}
              </Button>
            </div>
            <input
              v-model.number="safePvpDeaths"
              type="number"
              min="0"
              class="w-full h-7 px-2 font-bold rounded border border-[#EADFD9] bg-white text-[#4A3F3D] outline-none"
            />
          </div>
        </div>
      </CardContent>
    </Card>

    <!-- 2. 杂项状态 -->
    <Card class="bg-white border-[#EADFD9] shadow-sm">
      <CardHeader class="p-3 pb-2">
        <CardTitle class="text-xs font-bold text-[#4A3F3D] flex items-center gap-1.5">
          <span :style="getItemSpriteStyle(5289, 14)"></span>
          <span>{{ t('player.archive.miscStatusTitle') }}</span>
        </CardTitle>
      </CardHeader>
      <CardContent class="p-3 pt-0 flex flex-col divide-y divide-[#EADFD9]/60 text-xs">
        <div class="flex items-center justify-between gap-2 py-2 first:pt-0.5">
          <div class="flex flex-col min-w-0">
            <span class="font-medium text-[#4A3F3D] flex items-center gap-1.5">
              <span :style="getItemSpriteStyle(75, 14)"></span>
              <span>{{ t('player.archive.favoriteTitle') }}</span>
            </span>
            <span class="text-[10px] text-[#8E807C] truncate">{{ t('player.archive.favoriteDesc') }}</span>
          </div>
          <Switch class="shrink-0" :checked="(p.isFavorite ?? 0n) !== 0n" @update:checked="togglePlayerFavorite" />
        </div>

        <div class="flex items-center justify-between gap-2 py-2">
          <div class="flex flex-col min-w-0">
            <span class="font-medium text-[#4A3F3D] flex items-center gap-1.5">
              <span :style="getItemSpriteStyle(5289, 14)"></span>
              <span>{{ t('player.archive.superCartTitle') }}</span>
            </span>
            <span class="text-[10px] text-[#8E807C] truncate">
              <template v-if="superCartUnlocked">{{ t('player.archive.superCartUnlocked') }}</template>
              <template v-else>
                {{ t('player.archive.superCartLockedPrefix') }}<button
                  type="button"
                  class="text-[#739CBF] hover:underline font-medium mx-0.5 cursor-pointer"
                  @click="store.characterSubTab = 'permanent'"
                >{{ t('player.archive.superCartLockedLink') }}</button>{{ t('player.archive.superCartLockedSuffix') }}
              </template>
            </span>
          </div>
          <Switch class="shrink-0" :checked="superCartEnabled" @update:checked="superCartEnabled = $event" />
        </div>

        <div
          :class="[
            'flex items-center justify-between gap-2 py-2 last:pb-0.5 rounded-lg transition-colors',
            p.dead ? 'bg-rose-50/80 px-2 -mx-2' : ''
          ]"
        >
          <div class="flex flex-col min-w-0">
            <span class="font-medium text-[#4A3F3D]">{{ t('player.archive.respawnTitle') }}</span>
            <span class="text-[10px] text-[#8E807C]">
              {{ p.dead ? t('player.archive.respawnRemaining', { sec: respawnSeconds, ticks: p.respawnTimer }) : t('player.archive.respawnAlive') }}
            </span>
          </div>
          <div class="flex items-center gap-2 shrink-0">
            <template v-if="p.dead">
              <input
                v-model.number="respawnSeconds"
                type="number"
                min="0"
                max="1000"
                class="w-14 h-6 text-center font-mono font-bold text-xs rounded border border-rose-200 bg-white text-[#4A3F3D] outline-none"
                :title="t('player.archive.respawnInputTitle')"
              />
              <span class="text-[11px] text-[#8E807C]">{{ t('player.archive.secUnit') }}</span>
              <Button
                variant="destructive"
                size="xs"
                class="h-6 text-[10px] px-2"
                @click="revivePlayer"
              >
                {{ t('player.archive.reviveBtn') }}
              </Button>
            </template>
            <Switch class="shrink-0" :checked="p.dead" @update:checked="toggleDeadState" />
          </div>
        </div>
      </CardContent>
    </Card>

    <!-- 3. 信息饰品 -->
    <Card class="bg-white border-[#EADFD9] shadow-sm">
      <CardHeader class="p-3 pb-2 flex flex-row items-center justify-between">
        <CardTitle class="text-xs font-bold text-[#4A3F3D] flex items-center gap-1.5">
          <span :style="getItemSpriteStyle(3123, 14)"></span>
          <span>{{ t('player.archive.infoAccTitle') }}</span>
        </CardTitle>
        <div class="flex items-center gap-1.5 shrink-0">
          <Button variant="outline" size="xs" class="h-5 text-[10px] px-2 border-[#EADFD9] text-[#4A3F3D] hover:bg-[#EFE7E2]" @click="showAllInfoDisplays">
            {{ t('player.archive.showAll') }}
          </Button>
          <Button variant="outline" size="xs" class="h-5 text-[10px] px-2 border-[#EADFD9] text-[#4A3F3D] hover:bg-[#EFE7E2]" @click="hideAllInfoDisplays">
            {{ t('player.archive.hideAll') }}
          </Button>
        </div>
      </CardHeader>
      <CardContent class="p-3 pt-0 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
        <div
          v-for="grp in pdaGroups"
          :key="grp.id"
          class="flex flex-col gap-1.5 p-2 rounded-lg bg-[#FFF7F2]/65"
        >
          <div class="flex items-center gap-1.5 text-[11px] font-bold text-[#4A3F3D]">
            <span :style="getItemSpriteStyle(grp.itemId, 14)"></span>
            <span>{{ grp.title }}</span>
          </div>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="item in grp.items"
              :key="item.index"
              type="button"
              :class="[
                'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium transition-all cursor-pointer select-none border',
                !p.hideInfo[item.index]
                  ? 'bg-[#EEF4F9] text-[#2F658D] border-[#C4D6E5]'
                  : 'bg-[#EFE7E2]/70 text-[#8E807C] border-[#EADFD9] opacity-80 hover:opacity-100'
              ]"
              :title="!p.hideInfo[item.index] ? t('player.archive.infoShownTip', { label: item.label }) : t('player.archive.infoHiddenTip', { label: item.label })"
              @click="toggleInfoDisplay(item.index)"
            >
              <span
                :class="!p.hideInfo[item.index] ? '' : 'opacity-45 grayscale'"
                :style="getItemSpriteStyle(item.itemId, 14)"
              ></span>
              <span>{{ item.label }}</span>
            </button>
          </div>
        </div>
      </CardContent>
    </Card>

    <!-- 4. 建筑与电线 -->
    <Card class="bg-white border-[#EADFD9] shadow-sm">
      <CardHeader class="p-3 pb-2 flex flex-row items-center justify-between">
        <CardTitle class="text-xs font-bold text-[#4A3F3D] flex items-center gap-1.5">
          <span :style="getItemSpriteStyle(3611, 14)"></span>
          <span>{{ t('player.archive.builderTitle') }}</span>
        </CardTitle>
        <Button variant="outline" size="xs" class="h-5 text-[10px] px-2 border-[#EADFD9] text-[#4A3F3D] hover:bg-[#EFE7E2]" @click="resetBuilderAcc">
          {{ t('player.archive.restoreDefault') }}
        </Button>
      </CardHeader>
      <CardContent class="p-3 pt-0 flex flex-col gap-2.5 text-xs">
        <div class="flex flex-wrap items-center gap-1.5 p-2 rounded-lg bg-[#FFF7F2]/75">
          <button
            v-for="b in builderAccToggleDefs"
            :key="b.index"
            type="button"
            :title="(p.builderAcc[b.index] ?? 0) === 0 ? t('player.archive.builderToggleTipOn', { label: b.label, tip: b.tip }) : t('player.archive.builderToggleTipOff', { label: b.label, tip: b.tip })"
            :class="[
              'flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11px] font-medium border transition-all cursor-pointer select-none',
              (p.builderAcc[b.index] ?? 0) === 0
                ? 'bg-[#739CBF]/15 border-[#739CBF]/60 text-[#4A3F3D]'
                : 'bg-[#EFE7E2]/65 border-[#EADFD9] text-[#8E807C] hover:bg-[#EFE7E2]'
            ]"
            @click="toggleBuilderAcc(b.index)"
          >
            <span
              :class="(p.builderAcc[b.index] ?? 0) === 0 ? '' : 'opacity-40 grayscale'"
              :style="getItemSpriteStyle(b.itemId, 16)"
            ></span>
            <span>{{ b.label }}</span>
          </button>
        </div>

        <div class="flex flex-wrap items-center gap-1.5 p-2 rounded-lg bg-[#FFF7F2]/75">
          <button
            v-for="b in builderAccTierDefs"
            :key="b.index"
            type="button"
            :title="t('player.archive.wireCycleTip', { label: b.label, tier: getWireTierLabel(p.builderAcc[b.index] ?? 1) })"
            :class="[
              'flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-all cursor-pointer select-none whitespace-nowrap',
              getWireTierClass(p.builderAcc[b.index] ?? 1)
            ]"
            @click="cycleBuilderAccTier(b.index)"
          >
            <span
              class="shrink-0"
              :class="getWireTierIconClass(p.builderAcc[b.index] ?? 1)"
              :style="getItemSpriteStyle(b.itemId, 15)"
            ></span>
            <span>{{ b.label }}</span>
            <span
              :class="(p.builderAcc[b.index] ?? 1) === 0 ? 'text-[10px] font-bold' : 'text-[10px] opacity-75'"
            >
              · {{ getWireTierLabel(p.builderAcc[b.index] ?? 1) }}
            </span>
          </button>
        </div>
      </CardContent>
    </Card>

    <!-- 5. 出生点 (支持编辑与增删) -->
    <Card class="bg-white border-[#EADFD9] shadow-sm">
      <CardHeader class="p-3 pb-2 flex flex-row items-center justify-between gap-2">
        <CardTitle class="text-xs font-bold text-[#4A3F3D] flex items-center gap-1.5">
          <span :style="getItemSpriteStyle(224, 14)"></span>
          <span>{{ t('player.archive.spawnsTitle', { count: p.spawns.length }) }}</span>
        </CardTitle>
        <div class="flex items-center gap-1.5 shrink-0">
          <Button
            variant="outline"
            size="xs"
            class="h-5 text-[10px] px-2 border-[#EADFD9] text-[#4A3F3D] hover:bg-[#EFE7E2]"
            @click="addSpawn"
          >
            {{ t('player.archive.addSpawn') }}
          </Button>
          <Button
            variant="outline"
            size="xs"
            :disabled="p.spawns.length === 0"
            class="h-5 text-[10px] px-2 btn-danger-soft disabled:opacity-45 disabled:cursor-not-allowed"
            @click="clearSpawns"
          >
            {{ t('player.archive.clearAll') }}
          </Button>
        </div>
      </CardHeader>
      <CardContent class="p-3 pt-0 flex flex-col gap-2 text-xs">
        <div v-if="p.spawns.length === 0" class="text-[11px] text-[#8E807C] py-1.5 px-2.5 rounded-lg bg-[#FFF7F2]/60">
          {{ t('player.archive.spawnsEmpty') }}
        </div>
        <div v-else class="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-72 overflow-y-auto">
          <div
            v-for="(sp, idx) in p.spawns"
            :key="idx"
            class="flex flex-col gap-1.5 p-2 rounded-lg bg-[#FFF7F2]/80 min-w-0"
          >
            <div class="flex items-center gap-1.5">
              <input
                v-model="sp.sname"
                type="text"
                :placeholder="t('player.archive.worldNamePlaceholder')"
                class="flex-1 min-w-0 h-6 px-2 text-xs font-bold rounded border border-[#EADFD9] bg-white text-[#4A3F3D] outline-none"
                @input="markModified"
              />
              <button
                type="button"
                class="p-1 rounded text-[#8E807C] hover:text-rose-700 hover:bg-rose-50 cursor-pointer shrink-0 transition-colors"
                :title="t('player.archive.removeSpawnTitle')"
                @click="removeSpawn(idx)"
              >
                <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div class="grid grid-cols-3 gap-1.5 text-[10px]">
              <label class="flex items-center gap-1 text-[#8E807C] min-w-0">
                <span class="shrink-0">ID</span>
                <input
                  v-model.number="sp.wid"
                  type="number"
                  class="w-full min-w-0 h-6 px-1 text-center font-mono rounded border border-[#EADFD9] bg-white text-[#4A3F3D] outline-none"
                  @input="markModified"
                />
              </label>
              <label class="flex items-center gap-1 text-[#8E807C] min-w-0">
                <span class="shrink-0">X</span>
                <input
                  v-model.number="sp.sx"
                  type="number"
                  class="w-full min-w-0 h-6 px-1 text-center font-mono rounded border border-[#EADFD9] bg-white text-[#4A3F3D] outline-none"
                  @input="markModified"
                />
              </label>
              <label class="flex items-center gap-1 text-[#8E807C] min-w-0">
                <span class="shrink-0">Y</span>
                <input
                  v-model.number="sp.sy"
                  type="number"
                  class="w-full min-w-0 h-6 px-1 text-center font-mono rounded border border-[#EADFD9] bg-white text-[#4A3F3D] outline-none"
                  @input="markModified"
                />
              </label>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>

    <!-- 6. 底层暂存与记录编辑 (三项默认折叠，展开可改) -->
    <Card class="bg-white border-[#EADFD9] shadow-sm">
      <CardHeader class="p-3 pb-2">
        <CardTitle class="text-xs font-bold text-[#4A3F3D] flex items-center gap-1.5">
          <span :style="getItemSpriteStyle(3099, 14)"></span>
          <span>{{ t('player.archive.lowLevelTitle') }}</span>
        </CardTitle>
      </CardHeader>
      <CardContent class="p-3 pt-0 flex flex-col divide-y divide-[#EADFD9]/60 text-xs">
        <!-- 6.1 界面临时占用 (4 固定槽位) -->
        <div class="py-2 first:pt-0.5 flex flex-col gap-2">
          <div class="flex items-center justify-between gap-2">
            <span class="text-[11px] text-[#4A3F3D] whitespace-nowrap">
              {{ t('player.archive.tempSlotsLabel') }} <strong>{{ p.tempItems.length }}</strong>/4
              <span class="text-[10px] text-[#8E807C] ml-1 hidden sm:inline">{{ t('player.archive.tempSlotsHint') }}</span>
            </span>
            <div class="flex items-center gap-1.5 shrink-0">
              <Button
                variant="outline"
                size="xs"
                class="h-5 text-[10px] px-1.5 border-[#EADFD9] text-[#4A3F3D] hover:bg-[#EFE7E2]"
                @click="tempOpen = !tempOpen"
              >
                {{ tempOpen ? t('player.common.collapse') : t('player.common.edit') }}
              </Button>
              <Button
                variant="outline"
                size="xs"
                :disabled="p.tempItems.length === 0"
                class="h-5 text-[10px] px-1.5 btn-danger-soft disabled:opacity-45 disabled:cursor-not-allowed"
                @click="clearTempItems"
              >
                {{ t('player.common.clear') }}
              </Button>
            </div>
          </div>
          <div v-if="tempOpen" class="flex flex-col gap-2 pt-1">
            <span class="text-[10px] text-[#8E807C]">{{ t('player.archive.tempSlotsGuide') }}</span>
            <div class="grid grid-cols-4 gap-2 max-w-xs" data-slot="radix-petal-frame">
              <div
                v-for="(slot, idx) in unpackedTempSlots"
                :key="idx"
                class="flex flex-col items-center gap-1"
              >
                <ItemSlot
                  :item="slot"
                  slot-type="tempSlot"
                  :index="idx"
                  :label="`${idx + 1}`"
                />
                <span class="text-[10px] text-[#8E807C] whitespace-nowrap">{{ tempSlotLabels[idx] }}</span>
              </div>
            </div>
          </div>
        </div>

        <!-- 6.2 跨箱合成待退还 -->
        <div class="py-2 flex flex-col gap-2">
          <div class="flex items-center justify-between gap-2">
            <span class="text-[11px] text-[#4A3F3D] whitespace-nowrap">
              {{ t('player.archive.refundsLabel') }} <strong>{{ p.refunds.length }}</strong>
            </span>
            <div class="flex items-center gap-1.5 shrink-0">
              <Button
                variant="outline"
                size="xs"
                class="h-5 text-[10px] px-1.5 border-[#EADFD9] text-[#4A3F3D] hover:bg-[#EFE7E2]"
                @click="refundsOpen = !refundsOpen"
              >
                {{ refundsOpen ? t('player.common.collapse') : t('player.common.edit') }}
              </Button>
              <Button
                variant="outline"
                size="xs"
                :disabled="p.refunds.length === 0"
                class="h-5 text-[10px] px-1.5 btn-danger-soft disabled:opacity-45 disabled:cursor-not-allowed"
                @click="clearRefunds"
              >
                {{ t('player.common.clear') }}
              </Button>
            </div>
          </div>
          <div v-if="refundsOpen" class="flex flex-col gap-2 pt-1">
            <div class="flex items-center justify-between gap-2">
              <span class="text-[10px] text-[#8E807C]">{{ t('player.archive.refundsGuide') }}</span>
              <Button
                variant="outline"
                size="xs"
                class="h-5 text-[10px] px-2 border-[#EADFD9] text-[#4A3F3D] hover:bg-[#EFE7E2] shrink-0"
                @click="addRefundSlot"
              >
                {{ t('player.archive.addRefundSlot') }}
              </Button>
            </div>
            <div v-if="p.refunds.length === 0" class="text-[10px] text-[#8E807C] px-2 py-1 rounded bg-[#FFF7F2]/60">
              {{ t('player.archive.refundsEmpty') }}
            </div>
            <div v-else class="flex flex-wrap gap-2" data-slot="radix-petal-frame">
              <div
                v-for="(rf, idx) in p.refunds"
                :key="idx"
                class="relative group"
              >
                <ItemSlot
                  :item="rf"
                  slot-type="refundSlot"
                  :index="idx"
                  :label="`${idx + 1}`"
                />
                <button
                  type="button"
                  class="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-white border border-[#EADFD9] text-[#8E807C] hover:text-rose-600 hover:border-rose-300 flex items-center justify-center shadow-2xs cursor-pointer z-20"
                  :title="t('player.archive.removeRefundTitle')"
                  @click.stop="removeRefundItem(idx)"
                >
                  <svg class="w-2.5 h-2.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- 6.3 NPC 首次对话记录 -->
        <div class="py-2 last:pb-0.5 flex flex-col gap-2">
          <div class="flex items-center justify-between gap-2">
            <span class="text-[11px] text-[#4A3F3D] whitespace-nowrap">
              {{ t('player.archive.dialoguesLabel') }} <strong>{{ p.dialogues.length }}</strong>
            </span>
            <div class="flex items-center gap-1.5 shrink-0">
              <Button
                variant="outline"
                size="xs"
                class="h-5 text-[10px] px-1.5 border-[#EADFD9] text-[#4A3F3D] hover:bg-[#EFE7E2]"
                @click="dialoguesOpen = !dialoguesOpen"
              >
                {{ dialoguesOpen ? t('player.common.collapse') : t('player.common.edit') }}
              </Button>
              <Button
                variant="outline"
                size="xs"
                :disabled="p.dialogues.length === 0"
                class="h-5 text-[10px] px-1.5 btn-danger-soft disabled:opacity-45 disabled:cursor-not-allowed"
                @click="clearDialogues"
              >
                {{ t('player.common.reset') }}
              </Button>
            </div>
          </div>
          <div v-if="dialoguesOpen" class="flex flex-col gap-1.5 pt-1">
            <div class="flex items-center justify-between gap-2">
              <span class="text-[10px] text-[#8E807C]">{{ t('player.archive.dialoguesGuide') }}</span>
              <Button
                variant="outline"
                size="xs"
                class="h-5 text-[10px] px-2 border-[#EADFD9] text-[#4A3F3D] hover:bg-[#EFE7E2] shrink-0"
                @click="addDialogue"
              >
                {{ t('player.archive.addDialogueKey') }}
              </Button>
            </div>
            <div v-if="p.dialogues.length === 0" class="text-[10px] text-[#8E807C] px-2 py-1 rounded bg-[#FFF7F2]/60">
              {{ t('player.archive.dialoguesEmpty') }}
            </div>
            <div
              v-for="(_, idx) in p.dialogues"
              :key="idx"
              class="flex items-center gap-1.5"
            >
              <input
                v-model="p.dialogues[idx]"
                type="text"
                :placeholder="t('player.archive.dialoguePlaceholder')"
                class="flex-1 min-w-0 h-6.5 px-2 text-[11px] font-mono rounded border border-[#EADFD9] bg-white text-[#4A3F3D] outline-none"
                @input="markModified"
              />
              <button
                type="button"
                class="p-1 rounded text-[#8E807C] hover:text-rose-700 hover:bg-rose-50 cursor-pointer shrink-0"
                :title="t('player.archive.removeDialogueTitle')"
                @click="removeDialogue(idx)"
              >
                <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>

    <Card v-if="canManageMaps" class="bg-white border-[#EADFD9] shadow-sm">
      <CardContent class="p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div class="font-bold text-[#4A3F3D] flex items-center gap-1.5">
          <MapIcon class="w-3.5 h-3.5 text-[#739CBF]" />
          <span>{{ t('player.archive.minimapTitle') }}</span>
        </div>
        <Button
          size="xs"
          variant="secondary"
          class="h-7 px-2.5 bg-[#EEF4F9] hover:bg-[#DFEBF5] text-[#2F658D] border border-[#C4D6E5] font-semibold shrink-0"
          @click="mapManagerOpen = true"
        >
          {{ t('player.archive.manageMapBtn') }}
        </Button>
      </CardContent>
    </Card>

    <PlayerMapManagerModal
      :open="mapManagerOpen"
      :parent-dir="activeMapParentDir"
      :player-base="activeMapPlayerBase"
      :player-name="p.name"
      :preferred-edition="p.edition"
      :preferred-version="v"
      @close="mapManagerOpen = false"
    />
  </div>
</template>
