<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { ChevronDown, Copy, Globe, RefreshCw, Search, Shield, Sparkles, Star } from 'lucide-vue-next';
import WorldMapPreviewPanel from './WorldMapPreviewPanel.vue';
import {
  SUPPORTED_EDITIONS,
  findVersionInfo,
  markWorldModified,
  setWorldTargetEdition,
  setWorldTargetVersion,
  showToast,
  store,
} from '@/store';
import {
  WLD_CONVERT_MAX_GAME_VERSION,
  WLD_CONVERT_MIN_GAME_VERSION,
  WLD_TARGET_VERSIONS,
  dotNetTimestampToLocalInput,
  formatFileSize,
  formatFullWorldSeed,
  formatWorldUuid,
  generateRandomWorldUuid,
  getWldVersionCompatHintCodes,
  getWorldSizeKind,
  isWldConvertibleVersion,
  localInputToDotNetTimestamp,
  parseWorldUuid,
} from '@/core/wld';
import { SECRET_SEED_CATALOG } from '@/data/worldSeeds';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import AppModal from '@/components/ui/AppModal.vue';
import GuideIcon from '@/components/guide/GuideIcon.vue';
import { copyText as copyClipboardText } from '@/platform/clipboard';

const { t } = useI18n();

const worldData = computed(() => store.worldData);
const p = computed(() => store.worldData?.props ?? null);
const worldSizeText = computed(() => {
  const w = worldData.value;
  if (!w) return '-';
  const kind = w.sizeKind ?? (w.maxTilesX && w.maxTilesY ? getWorldSizeKind(w.maxTilesX, w.maxTilesY) : null);
  return kind ? t(`world.size.${kind}`) : '-';
});
const versionInfo = computed(() =>
  worldData.value && worldData.value.version > 0 ? findVersionInfo(worldData.value.version) : null
);
const targetVersionInfo = computed(() =>
  findVersionInfo(store.worldTargetVersion)
);
const canConvertVersion = computed(() =>
  Boolean(worldData.value?.canEditProperties && isWldConvertibleVersion(worldData.value?.version))
);
const versionCompatHints = computed(() =>
  worldData.value
    ? getWldVersionCompatHintCodes(
        worldData.value.version,
        store.worldTargetVersion,
        worldData.value.edition,
        store.worldTargetEdition
      ).map((code) => t(`world.basic.compatHints.${code}`))
    : []
);
const versionPanelOpen = ref(false);
const fullShareSeed = computed(() =>
  worldData.value && p.value ? formatFullWorldSeed(p.value, worldData.value.version) : null
);

const activeSubTab = ref<'info' | 'seeds'>('info');
const allSeedsModalOpen = ref(false);
const secretSeedSearch = ref('');

const subTabs = computed(() => [
  { id: 'info' as const, label: t('world.basic.subTabs.info'), itemId: 4766 },
  { id: 'seeds' as const, label: t('world.basic.subTabs.seeds'), itemId: 4956 },
]);

watch(
  () => worldData.value?.canEditProperties,
  (canEdit) => {
    if (!canEdit) activeSubTab.value = 'info';
  }
);

// UUID 双向绑定与校验
const guidInputText = ref('');
const guidInvalid = ref(false);

watch(
  () => (p.value ? formatWorldUuid(p.value.uuid) : ''),
  (val) => {
    guidInputText.value = val === '-' ? '' : val;
    guidInvalid.value = false;
  },
  { immediate: true }
);

function onGuidInput(val: string | number) {
  if (!p.value) return;
  const text = String(val);
  guidInputText.value = text;
  const parsed = parseWorldUuid(text);
  if (parsed) {
    p.value.uuid = parsed;
    guidInvalid.value = false;
    markWorldModified();
  } else {
    guidInvalid.value = true;
  }
}

function randomizeGuid() {
  if (!p.value) return;
  p.value.uuid = generateRandomWorldUuid();
  guidInputText.value = formatWorldUuid(p.value.uuid);
  guidInvalid.value = false;
  markWorldModified();
  showToast(t('world.basic.toastGuidRandomized'));
}

// 创建时间 / 最后游玩时间双向绑定
const createdAtInput = computed({
  get: () => (p.value ? dotNetTimestampToLocalInput(p.value.creationTime) : ''),
  set: (val: string) => {
    if (!p.value) return;
    p.value.creationTime = localInputToDotNetTimestamp(val, p.value.creationTime);
    markWorldModified();
  },
});

const lastPlayedInput = computed({
  get: () => (p.value ? dotNetTimestampToLocalInput(p.value.lastPlayed) : ''),
  set: (val: string) => {
    if (!p.value) return;
    p.value.lastPlayed = localInputToDotNetTimestamp(val, p.value.lastPlayed);
    markWorldModified();
  },
});

function setTimestampNow(field: 'creationTime' | 'lastPlayed') {
  if (!p.value) return;
  const now = new Date();
  const localStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}T${String(now.getHours()).padStart(2, '0')}:${String(
    now.getMinutes()
  ).padStart(2, '0')}`;
  p.value[field] = localInputToDotNetTimestamp(localStr, p.value[field]);
  markWorldModified();
}

const gameModeOptions = computed(() => [
  { val: 0, label: t('world.mode.classicShort'), minVersion: 0 },
  { val: 1, label: t('world.mode.expertShort'), minVersion: 112 },
  { val: 2, label: t('world.mode.masterShort'), minVersion: 208 },
  { val: 3, label: t('world.mode.journeyShort'), minVersion: 209 },
]);

type SpecialSeedKey =
  | 'drunkWorld'
  | 'getGoodWorld'
  | 'tenthAnniversaryWorld'
  | 'dontStarveWorld'
  | 'notTheBeesWorld'
  | 'remixWorld'
  | 'noTrapsWorld'
  | 'zenithWorld'
  | 'skyblockWorld';

const specialWorldSeeds = computed<ReadonlyArray<{
  key: SpecialSeedKey;
  label: string;
  code: string;
  minVersion: number;
  minGameVersion: string;
  itemId: number;
}>>(() => [
  { key: 'drunkWorld', label: t('world.basic.special.drunkWorld'), code: '05162020', minVersion: 222, minGameVersion: '1.4.0+', itemId: 678 },
  { key: 'getGoodWorld', label: t('world.basic.special.getGoodWorld'), code: 'for the worthy', minVersion: 227, minGameVersion: '1.4.0.3+', itemId: 43 },
  { key: 'tenthAnniversaryWorld', label: t('world.basic.special.tenthAnniversaryWorld'), code: 'celebrationmk10', minVersion: 238, minGameVersion: '1.4.2.3+', itemId: 3732 },
  { key: 'dontStarveWorld', label: t('world.basic.special.dontStarveWorld'), code: 'the constant', minVersion: 239, minGameVersion: '1.4.3+', itemId: 5120 },
  { key: 'notTheBeesWorld', label: t('world.basic.special.notTheBeesWorld'), code: 'not the bees', minVersion: 241, minGameVersion: '1.4.3+', itemId: 1128 },
  { key: 'remixWorld', label: t('world.basic.special.remixWorld'), code: "don't dig up", minVersion: 249, minGameVersion: '1.4.4+', itemId: 1131 },
  { key: 'noTrapsWorld', label: t('world.basic.special.noTrapsWorld'), code: 'no traps', minVersion: 266, minGameVersion: '1.4.4+', itemId: 5776 },
  { key: 'zenithWorld', label: t('world.basic.special.zenithWorld'), code: 'get fixed boi', minVersion: 267, minGameVersion: '1.4.4+', itemId: 4956 },
  { key: 'skyblockWorld', label: t('world.basic.special.skyblockWorld'), code: 'skyblock', minVersion: 302, minGameVersion: '1.4.5+', itemId: 751 },
]);

const secretWorldSeeds = computed(() => [
  { key: 'forceHalloweenForever' as const, label: t('world.basic.secret.forceHalloweenForever'), code: 'hocus pocus', minVersion: 287, minGameVersion: '1.4.5+', itemId: 1844 },
  { key: 'forceXMasForever' as const, label: t('world.basic.secret.forceXMasForever'), code: 'jingle all the way', minVersion: 287, minGameVersion: '1.4.5+', itemId: 1958 },
  { key: 'vampireSeed' as const, label: t('world.basic.secret.vampireSeed'), code: 'what a horrible night to have a curse', minVersion: 288, minGameVersion: '1.4.5+', itemId: 1801 },
  { key: 'infectedSeed' as const, label: t('world.basic.secret.infectedSeed'), code: 'purify this', minVersion: 296, minGameVersion: '1.4.5+', itemId: 59 },
  { key: 'teamBasedSpawnsSeed' as const, label: t('world.basic.secret.teamBasedSpawnsSeed'), code: 'royale with cheese', minVersion: 297, minGameVersion: '1.4.5+', itemId: 224 },
  { key: 'dualDungeonsSeed' as const, label: t('world.basic.secret.dualDungeonsSeed'), code: 'double daring dangers', minVersion: 304, minGameVersion: '1.4.5+', itemId: 1307 },
  { key: 'moreLightningSeed' as const, label: t('world.basic.secret.moreLightningSeed'), code: 'electric boogaloo', minVersion: 323, minGameVersion: '1.4.5.7+', itemId: 765 },
  { key: 'noLightningSeed' as const, label: t('world.basic.secret.noLightningSeed'), code: 'calm before the storm', minVersion: 323, minGameVersion: '1.4.5.7+', itemId: 751 },
  { key: 'noSpidersSeed' as const, label: t('world.basic.secret.noSpidersSeed'), code: 'arachnophobia', minVersion: 328, minGameVersion: '1.4.6+', itemId: 4766 },
]);

function toggleSpecialSeed(key: SpecialSeedKey, val: boolean) {
  if (!p.value) return;
  p.value[key] = val;
  if (key === 'zenithWorld' && val) {
    p.value.drunkWorld = true;
    p.value.notTheBeesWorld = true;
    p.value.getGoodWorld = true;
    p.value.tenthAnniversaryWorld = true;
    p.value.dontStarveWorld = true;
    p.value.remixWorld = true;
    p.value.noTrapsWorld = true;
  }
  markWorldModified();
}

const isRainsForAYear = computed(() =>
  Boolean(p.value && p.value.raining && p.value.rainTime >= 2_000_000_000)
);

function toggleRainsForAYear(val: boolean) {
  if (!p.value) return;
  if (val) {
    p.value.raining = true;
    p.value.rainTime = 2147483647;
    if (p.value.maxRain <= 0) p.value.maxRain = 0.6;
  } else {
    p.value.raining = false;
    p.value.rainTime = 0;
  }
  markWorldModified();
}

const filteredSecretCatalog = computed(() => {
  const q = secretSeedSearch.value.trim().toLowerCase();
  const localized = SECRET_SEED_CATALOG.map((cat) => ({
    id: cat.id,
    title: t(cat.titleKey),
    summary: t(cat.summaryKey),
    items: cat.items.map((item) => ({
      ...item,
      label: t(item.labelKey),
      desc: t(item.descKey),
    })),
  }));
  if (!q) return localized;
  return localized
    .map((cat) => ({
      ...cat,
      items: cat.items.filter(
        (item) =>
          item.label.toLowerCase().includes(q) ||
          item.code.toLowerCase().includes(q) ||
          item.desc.toLowerCase().includes(q) ||
          item.id.toLowerCase().includes(q)
      ),
    }))
    .filter((cat) => cat.items.length > 0);
});

function updateWorldName(val: string | number) {
  if (!worldData.value || !p.value) return;
  const next = String(val);
  p.value.worldName = next;
  worldData.value.worldName = next;
  markWorldModified();
}

function updateSeed(val: string | number) {
  if (!worldData.value || !p.value) return;
  const next = String(val);
  p.value.seed = next;
  worldData.value.seed = next;
  markWorldModified();
}

function updateWorldId(val: string | number) {
  if (!worldData.value || !p.value) return;
  const parsed = Number.parseInt(String(val), 10);
  const next = Number.isFinite(parsed) ? parsed : 0;
  p.value.worldId = next;
  worldData.value.worldId = next;
  markWorldModified();
}

function setGameMode(modeVal: number) {
  if (!worldData.value || !p.value) return;
  if (worldData.value.version < 209 && modeVal === 3) return;
  if (worldData.value.version === 208 && modeVal !== 0 && modeVal !== 2) return;
  if (worldData.value.version < 208 && worldData.value.version >= 112 && modeVal > 1) return;
  p.value.gameMode = modeVal;
  worldData.value.gameMode = modeVal;
  markWorldModified();
}

function isModeDisabled(minVersion: number, val: number): boolean {
  if (!worldData.value || !worldData.value.canEditProperties) return true;
  const v = worldData.value.version;
  if (v < minVersion) return true;
  if (v === 208 && val === 1) return true;
  return false;
}

async function copyText(text: string, label: string) {
  if (!text || text === '-') return;
  const ok = await copyClipboardText(text, 'TerraFlora');
  showToast(ok ? t('world.basic.toastCopied', { label, text }) : t('world.basic.toastCopyFailed'));
}
</script>

<template>
  <div v-if="worldData" class="flex flex-col gap-3">
    <div
      v-if="worldData.canEditProperties && p"
      class="flex items-center gap-1 shadow-[inset_0_-1px_0_0_#EADFD9] overflow-x-auto overflow-y-hidden no-scrollbar"
    >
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
        <GuideIcon :item-id="tab.itemId" :size="15">
          <Globe v-if="tab.id === 'info'" class="w-3.5 h-3.5 text-[#739CBF]" />
          <Sparkles v-else class="w-3.5 h-3.5 text-[#E598A3]" />
        </GuideIcon>
        <span>{{ tab.label }}</span>
      </button>
    </div>

    <Card v-if="activeSubTab === 'info' || !worldData.canEditProperties || !p" class="bg-white border-[#EADFD9] shadow-sm">
      <CardHeader class="p-3 pb-2">
        <div class="flex items-center justify-between gap-2">
          <CardTitle class="text-xs font-bold text-[#4A3F3D] flex items-center gap-1.5">
            <GuideIcon :item-id="4766" :size="14">
              <Globe class="w-3.5 h-3.5 text-[#739CBF]" />
            </GuideIcon>
            <span>{{ t('world.basic.cardTitle') }}</span>
          </CardTitle>
          <span class="text-[11px] font-mono text-[#8E807C] truncate">
            {{ worldData.fileName }} · {{ formatFileSize(worldData.fileSize) }}
            <template v-if="worldData.revision > 0"> · #{{ worldData.revision }}</template>
          </span>
        </div>
      </CardHeader>

      <CardContent class="p-3 pt-0 flex flex-col gap-3">
        <div class="p-3 rounded-xl bg-[#FFF7F2] border border-[#EADFD9]/80 flex flex-col gap-3">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div class="flex flex-col gap-1.5">
              <label class="text-xs font-semibold text-[#4A3F3D]">{{ t('world.basic.worldName') }}</label>
              <Input
                v-if="worldData.canEditProperties && p"
                :model-value="p.worldName"
                type="text"
                class="h-8 text-xs bg-white border-[#EADFD9] text-[#4A3F3D]"
                @update:model-value="updateWorldName"
              />
              <div
                v-else
                class="h-8 px-2.5 rounded-lg border border-[#EADFD9] bg-white text-xs font-semibold text-[#4A3F3D] flex items-center truncate"
              >
                <span class="truncate">{{ worldData.worldName || worldData.fileName }}</span>
              </div>
            </div>

            <div class="flex flex-col gap-1.5">
              <label class="text-xs font-semibold text-[#4A3F3D]">{{ t('world.basic.gameMode') }}</label>
              <div class="grid grid-cols-4 gap-1.5">
                <button
                  v-for="mode in gameModeOptions"
                  :key="mode.val"
                  type="button"
                  :disabled="isModeDisabled(mode.minVersion, mode.val)"
                  :class="[
                    'h-8 px-1 rounded-lg text-[11px] sm:text-xs border text-center transition-all select-none truncate',
                    (p ? p.gameMode : worldData.gameMode) === mode.val
                      ? 'bg-[#EEF4F9] text-[#2F658D] border-[#C4D6E5] font-bold shadow-2xs'
                      : isModeDisabled(mode.minVersion, mode.val)
                        ? 'bg-white/60 text-[#8E807C]/60 border-[#EADFD9]/70 cursor-not-allowed opacity-65'
                        : 'bg-white text-[#4A3F3D] font-semibold border-[#EADFD9] hover:bg-[#EFE7E2] cursor-pointer',
                  ]"
                  @click="setGameMode(mode.val)"
                >
                  {{ mode.label }}
                </button>
              </div>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div class="flex flex-col gap-1.5">
              <label class="text-xs font-semibold text-[#4A3F3D]">{{ t('world.basic.worldId') }}</label>
              <Input
                v-if="worldData.canEditProperties && p"
                :model-value="p.worldId"
                type="number"
                class="h-8 text-xs font-mono bg-white border-[#EADFD9] text-[#4A3F3D]"
                @update:model-value="updateWorldId"
              />
              <div
                v-else
                class="h-8 px-2.5 rounded-lg border border-[#EADFD9] bg-white text-xs font-mono text-[#4A3F3D] flex items-center truncate"
              >
                {{ worldData.worldId ?? '-' }}
              </div>
            </div>

            <div class="flex flex-col gap-1.5">
              <label class="text-xs font-semibold text-[#4A3F3D]">{{ t('world.basic.seed') }}</label>
              <div v-if="worldData.canEditProperties && p && worldData.version >= 179" class="relative flex items-center">
                <Input
                  :model-value="p.seed"
                  type="text"
                  class="h-8 pr-8 text-xs font-mono bg-white border-[#EADFD9] text-[#4A3F3D]"
                  @update:model-value="updateSeed"
                />
                <button
                  type="button"
                  class="absolute right-1.5 p-1 rounded hover:bg-[#EFE7E2] text-[#8E807C] hover:text-[#4A3F3D] cursor-pointer transition-colors"
                  :title="t('world.basic.copySeedTitle')"
                  @click="copyText(p.seed, t('world.basic.seed'))"
                >
                  <Copy class="w-3.5 h-3.5" />
                </button>
              </div>
              <button
                v-else-if="worldData.seed"
                type="button"
                class="h-8 px-2.5 rounded-lg border border-[#EADFD9] bg-white hover:bg-[#EFE7E2]/50 text-xs font-mono text-[#4A3F3D] flex items-center justify-between gap-1.5 cursor-pointer transition-colors text-left"
                :title="t('world.basic.clickCopySeedTitle')"
                @click="copyText(worldData.seed!, t('world.basic.seed'))"
              >
                <span class="truncate">{{ worldData.seed }}</span>
                <Copy class="w-3 h-3 shrink-0 text-[#8E807C]" />
              </button>
              <div
                v-else
                class="h-8 px-2.5 rounded-lg border border-[#EADFD9] bg-white text-xs font-mono text-[#8E807C] flex items-center"
              >
                -
              </div>
              <button
                v-if="fullShareSeed"
                type="button"
                class="inline-flex items-center justify-between gap-1.5 px-2 py-1 rounded-md bg-white/90 hover:bg-white border border-[#EADFD9] text-[10px] font-mono text-[#8E807C] hover:text-[#2F658D] cursor-pointer transition-colors"
                :title="t('world.basic.fullSeedTitle')"
                @click="copyText(fullShareSeed, t('world.basic.fullSeedLabel'))"
              >
                <span class="truncate">{{ t('world.basic.fullSeed', { seed: fullShareSeed }) }}</span>
                <Copy class="w-3 h-3 shrink-0" />
              </button>
            </div>
          </div>

          <div v-if="!worldData.canEditProperties || !p" class="flex flex-col gap-1.5">
            <label class="text-xs font-semibold text-[#4A3F3D]">{{ t('world.basic.worldSize') }}</label>
            <div class="h-8 px-2.5 rounded-lg border border-[#EADFD9] bg-white text-xs flex items-center justify-between gap-1.5">
              <span class="font-semibold text-[#4A3F3D]">{{ worldSizeText }}</span>
              <span v-if="worldData.maxTilesX && worldData.maxTilesY" class="font-mono text-[11px] text-[#8E807C]">
                {{ worldData.maxTilesX }} × {{ worldData.maxTilesY }}
              </span>
            </div>
          </div>
        </div>

        <div class="p-3 rounded-xl bg-[#FFF7F2] border border-[#EADFD9]/80 flex flex-col gap-2.5">
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs font-semibold text-[#4A3F3D] flex items-center gap-1.5">
              <GuideIcon :item-id="5011" :size="14">
                <Globe class="w-3.5 h-3.5 text-[#739CBF]" />
              </GuideIcon>
              <span>{{ t('world.basic.versionSectionTitle') }}</span>
            </span>

            <button
              v-if="canConvertVersion && store.worldTargetEdition === 'relogic'"
              type="button"
              class="flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-[#EADFD9] text-[11px] font-semibold text-[#4A3F3D] hover:bg-[#EFE7E2] transition-colors cursor-pointer"
              @click="versionPanelOpen = !versionPanelOpen"
            >
              <span>{{ t('world.basic.toggleTargetVersion') }}</span>
              <ChevronDown
                :class="['w-3.5 h-3.5 text-[#8E807C] transition-transform', versionPanelOpen ? 'rotate-180' : '']"
              />
            </button>
          </div>

          <div class="grid grid-cols-2 gap-1.5 sm:gap-2">
            <button
              v-for="ed in SUPPORTED_EDITIONS"
              :key="ed.id"
              type="button"
              :class="[
                'p-2 rounded-lg text-xs border transition-all cursor-pointer text-left flex flex-col gap-0.5',
                store.worldTargetEdition === ed.id
                  ? 'bg-[#EEF4F9] text-[#2F658D] border-[#C4D6E5] font-bold shadow-2xs'
                  : 'bg-white text-[#4A3F3D] font-semibold border-[#EADFD9] hover:bg-[#EFE7E2]',
              ]"
              @click="setWorldTargetEdition(ed.id)"
            >
              <span class="font-bold truncate text-xs">{{ t(`world.basic.editions.${ed.id}.label`) }}</span>
              <span class="text-[11px] opacity-80 truncate">{{ t(`world.basic.editions.${ed.id}.desc`) }}</span>
            </button>
          </div>

          <!-- 目标版本状态条 -->
          <div class="flex flex-col gap-1 px-2.5 py-2 rounded-lg bg-white border border-[#EADFD9] text-xs">
            <div class="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2">
              <div class="flex items-center gap-1.5 shrink-0">
                <span class="text-xs font-bold text-[#8E807C]">{{ t('world.basic.targetProtocol') }}</span>
                <span class="px-2 h-6.5 inline-flex items-center justify-center font-mono font-bold text-xs rounded-lg border border-[#EADFD9] bg-[#FFF7F2] text-[#4A3F3D]">
                  v{{ store.worldTargetVersion }}
                </span>
              </div>
              <div class="flex items-center gap-2 min-w-0">
                <span class="font-bold text-[#2F658D] truncate text-xs">
                  Terraria {{ targetVersionInfo ? targetVersionInfo.gameVersion : `v${store.worldTargetVersion}` }}
                </span>
                <span class="text-[11px] text-[#8E807C] truncate hidden sm:inline">
                  {{ t('world.basic.originalVersion', { version: versionInfo ? versionInfo.gameVersion : `v${worldData.version}` }) }}
                </span>
                <button
                  v-if="canConvertVersion && store.worldTargetEdition === 'relogic' && store.worldTargetVersion !== worldData.version"
                  type="button"
                  class="px-1.5 py-0.5 rounded-md border border-[#EADFD9] bg-[#FFF7F2] hover:bg-[#EFE7E2] text-[11px] font-semibold text-[#4A3F3D] cursor-pointer transition-colors shrink-0"
                  @click="setWorldTargetVersion(worldData.version)"
                >
                  {{ t('world.basic.restoreOriginalVersion') }}
                </button>
              </div>
            </div>
            <p v-if="!canConvertVersion" class="text-[11px] text-[#8E807C]">
              {{ t('world.basic.convertRangeHint', { min: WLD_CONVERT_MIN_GAME_VERSION, max: WLD_CONVERT_MAX_GAME_VERSION }) }}
            </p>
            <p v-else-if="store.worldTargetEdition === 'xindong'" class="text-[11px] text-[#8E807C]">
              {{ t('world.basic.xindongLockedHint') }}
            </p>
          </div>

          <!-- 展开的目标版本列表 (仅国际服需要多版本共存/降版) -->
          <div v-if="canConvertVersion && store.worldTargetEdition === 'relogic' && versionPanelOpen" class="flex flex-col gap-2 pt-0.5">
            <div class="flex flex-wrap gap-1.5">
              <button
                v-for="item in WLD_TARGET_VERSIONS"
                :key="item.version"
                type="button"
                :class="[
                  'px-2 py-1 rounded-lg text-[11px] font-semibold border transition-all cursor-pointer flex items-center gap-1',
                  store.worldTargetVersion === item.version
                    ? 'bg-[#EEF4F9] text-[#2F658D] border-[#C4D6E5] font-bold shadow-2xs'
                    : item.highlight
                      ? 'bg-[#F9D6DB]/65 text-[#4A3F3D] border-[#E598A3]/70 hover:bg-[#F9D6DB]'
                      : 'bg-white text-[#4A3F3D] border-[#EADFD9] hover:bg-[#EFE7E2]',
                ]"
                @click="setWorldTargetVersion(item.version)"
              >
                <span>{{ item.gameVersion }}</span>
                <span class="text-[9px] opacity-75 font-mono">v{{ item.version }}</span>
              </button>
            </div>
          </div>

          <div
            v-if="canConvertVersion && versionCompatHints.length > 0"
            class="px-2.5 py-2 rounded-lg bg-[#F9D6DB]/35 border border-[#E598A3]/60 text-[11px] text-[#4A3F3D] leading-relaxed flex flex-col gap-0.5"
          >
            <span v-for="(hint, idx) in versionCompatHints" :key="idx">
              {{ versionCompatHints.length > 1 ? `• ${hint}` : hint }}
            </span>
          </div>
        </div>

        <WorldMapPreviewPanel
          v-if="worldData.canEditProperties && p"
          compact
         
        />

        <div
          v-if="worldData.canEditProperties && p"
          class="p-3 rounded-xl bg-[#FFF7F2] border border-[#EADFD9]/80 flex flex-col gap-3"
        >
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div class="flex flex-col gap-1.5">
              <label class="text-xs font-semibold text-[#4A3F3D]">{{ t('world.basic.evilType') }}</label>
              <div class="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  :class="[
                    'h-8 rounded-lg text-xs border flex items-center justify-center gap-1.5 transition-colors cursor-pointer',
                    !p.isCrimson
                      ? 'bg-[#EEF4F9] text-[#2F658D] border-[#C4D6E5] font-bold shadow-2xs'
                      : 'bg-white text-[#4A3F3D] font-semibold border-[#EADFD9] hover:bg-[#EFE7E2]',
                  ]"
                  @click="p.isCrimson = false; markWorldModified()"
                >
                  <GuideIcon :item-id="59" :size="14" />
                  <span>{{ t('world.basic.corruptionBiome') }}</span>
                </button>
                <button
                  type="button"
                  :class="[
                    'h-8 rounded-lg text-xs border flex items-center justify-center gap-1.5 transition-colors cursor-pointer',
                    p.isCrimson
                      ? 'bg-[#FDECEF] text-[#B84A5A] border-[#F2C4CD] font-bold shadow-2xs'
                      : 'bg-white text-[#4A3F3D] font-semibold border-[#EADFD9] hover:bg-[#EFE7E2]',
                  ]"
                  @click="p.isCrimson = true; markWorldModified()"
                >
                  <GuideIcon :item-id="2171" :size="14" />
                  <span>{{ t('world.basic.crimsonBiome') }}</span>
                </button>
              </div>
            </div>

            <div class="flex flex-col gap-1.5">
              <label class="text-xs font-semibold text-[#4A3F3D]">{{ t('world.basic.worldSize') }}</label>
              <div class="h-8 px-2.5 rounded-lg border border-[#EADFD9] bg-white text-xs flex items-center justify-between gap-1.5">
                <span class="font-semibold text-[#4A3F3D]">{{ worldSizeText }}</span>
                <span v-if="worldData.maxTilesX && worldData.maxTilesY" class="font-mono text-[11px] text-[#8E807C]">
                  {{ worldData.maxTilesX }} × {{ worldData.maxTilesY }}
                </span>
              </div>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div class="flex items-center justify-between p-2.5 rounded-lg bg-white border border-[#EADFD9] text-xs">
              <span class="font-medium text-[#4A3F3D] flex items-center gap-1.5 min-w-0">
                <GuideIcon :item-id="267" :size="14">
                  <Shield class="w-3.5 h-3.5 text-[#B84A5A]" />
                </GuideIcon>
                <span class="truncate">{{ t('world.basic.hardModeLabel') }}</span>
              </span>
              <Switch
                :checked="p.hardMode"
                @update:checked="(val: boolean) => { if (p) { p.hardMode = val; markWorldModified(); } }"
              />
            </div>

            <div class="flex items-center justify-between p-2.5 rounded-lg bg-white border border-[#EADFD9] text-xs">
              <span class="font-medium text-[#4A3F3D] flex items-center gap-1.5 min-w-0">
                <GuideIcon :item-id="184" :size="14">
                  <Star class="w-3.5 h-3.5 text-[#739CBF]" />
                </GuideIcon>
                <span class="truncate">{{ t('world.basic.favoriteWorld') }}</span>
              </span>
              <Switch
                :checked="worldData.isFavorite"
                @update:checked="(val: boolean) => { if (worldData) { worldData.isFavorite = val; markWorldModified(); } }"
              />
            </div>

            <div
              :class="[
                'flex items-center justify-between p-2.5 rounded-lg bg-white border border-[#EADFD9] text-xs',
                worldData.version < 257 ? 'opacity-60' : '',
              ]"
              :title="t('world.basic.afterPartyOfDoomTitle')"
            >
              <span class="font-medium text-[#4A3F3D] flex items-center gap-1.5 min-w-0">
                <GuideIcon :item-id="3732" :size="14">
                  <Sparkles class="w-3.5 h-3.5 text-[#E598A3]" />
                </GuideIcon>
                <span class="truncate">{{ t('world.basic.afterPartyOfDoom') }}</span>
              </span>
              <Switch
                :checked="p.afterPartyOfDoom"
                :disabled="worldData.version < 257"
                @update:checked="(val: boolean) => { if (p) { p.afterPartyOfDoom = val; markWorldModified(); } }"
              />
            </div>
          </div>

          <div class="grid grid-cols-1 lg:grid-cols-2 gap-2.5 text-xs">
            <div v-if="worldData.version >= 141" class="flex flex-col gap-1">
              <div class="flex items-center justify-between">
                <label class="text-[11px] font-semibold text-[#8E807C]">{{ t('world.basic.creationTime') }}</label>
                <button
                  type="button"
                  class="text-[11px] text-[#739CBF] hover:underline cursor-pointer"
                  @click="setTimestampNow('creationTime')"
                >
                  {{ t('world.basic.setNow') }}
                </button>
              </div>
              <input
                v-model="createdAtInput"
                type="datetime-local"
                class="h-8 px-2.5 rounded-lg border border-[#EADFD9] bg-white font-mono text-xs text-[#4A3F3D] outline-none"
              />
            </div>

            <div v-if="worldData.version >= 284" class="flex flex-col gap-1">
              <div class="flex items-center justify-between">
                <label class="text-[11px] font-semibold text-[#8E807C]">{{ t('world.basic.lastPlayed') }}</label>
                <button
                  type="button"
                  class="text-[11px] text-[#739CBF] hover:underline cursor-pointer"
                  @click="setTimestampNow('lastPlayed')"
                >
                  {{ t('world.basic.setNow') }}
                </button>
              </div>
              <input
                v-model="lastPlayedInput"
                type="datetime-local"
                class="h-8 px-2.5 rounded-lg border border-[#EADFD9] bg-white font-mono text-xs text-[#4A3F3D] outline-none"
              />
            </div>
          </div>

          <div v-if="worldData.version >= 181" class="flex flex-col gap-1">
            <div class="flex items-center justify-between">
              <label class="text-[11px] font-semibold text-[#8E807C]">
                {{ t('world.basic.worldGuid') }}
                <span v-if="guidInvalid" class="text-[#B84A5A] ml-1">{{ t('world.basic.guidInvalidHint') }}</span>
              </label>
              <div class="flex items-center gap-2">
                <button
                  type="button"
                  class="inline-flex items-center gap-1 text-[11px] text-[#739CBF] hover:underline cursor-pointer"
                  @click="randomizeGuid"
                >
                  <RefreshCw class="w-3 h-3" />
                  <span>{{ t('world.basic.randomize') }}</span>
                </button>
                <button
                  type="button"
                  class="inline-flex items-center gap-1 text-[11px] text-[#8E807C] hover:text-[#4A3F3D] cursor-pointer"
                  @click="copyText(guidInputText, t('world.basic.worldGuid'))"
                >
                  <Copy class="w-3 h-3" />
                  <span>{{ t('world.basic.copy') }}</span>
                </button>
              </div>
            </div>
            <Input
              :model-value="guidInputText"
              type="text"
              placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
              :class="[
                'h-8 text-xs font-mono bg-white text-[#4A3F3D]',
                guidInvalid ? 'border-[#E598A3] focus-visible:ring-[#E598A3]' : 'border-[#EADFD9]',
              ]"
              @update:model-value="onGuidInput"
            />
          </div>
        </div>
      </CardContent>
    </Card>

    <Card v-else class="bg-white border-[#EADFD9] shadow-sm">
      <CardHeader class="p-3 pb-2 flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle class="text-xs font-bold text-[#4A3F3D] flex items-center gap-1.5">
          <GuideIcon :item-id="4956" :size="14">
            <Sparkles class="w-3.5 h-3.5 text-[#E598A3]" />
          </GuideIcon>
          <span>{{ t('world.basic.seedsCardTitle') }}</span>
        </CardTitle>

        <Button
          variant="outline"
          size="xs"
          class="h-6 text-[11px] px-2 border-[#EADFD9] bg-white text-[#2F658D] hover:bg-[#EEF4F9]"
          @click="allSeedsModalOpen = true"
        >
          {{ t('world.basic.allSeedsBtn') }}
        </Button>
      </CardHeader>

      <CardContent class="p-3 pt-0 grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div class="p-3 rounded-xl bg-[#FFF7F2] border border-[#EADFD9]/80 flex flex-col gap-2">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="text-xs font-semibold text-[#4A3F3D] flex items-center gap-1.5">
              <GuideIcon :item-id="4766" :size="14">
                <Sparkles class="w-3.5 h-3.5 text-[#E598A3]" />
              </GuideIcon>
              <span>{{ t('world.basic.specialSeedsTitle') }}</span>
            </span>
            <span class="text-[11px] text-[#8E807C]">{{ t('world.basic.specialSeedsHint') }}</span>
          </div>

          <div class="flex flex-col gap-1.5">
            <div
              v-for="seed in specialWorldSeeds"
              :key="seed.key"
              :title="t('world.basic.seedTooltip', { label: seed.label, code: seed.code, minGameVersion: seed.minGameVersion, minVersion: seed.minVersion })"
              :class="[
                'flex items-center justify-between p-2 rounded-lg bg-white border border-[#EADFD9] text-xs gap-2',
                worldData.version < seed.minVersion ? 'opacity-60' : '',
              ]"
            >
              <div class="flex items-center gap-1.5 min-w-0">
                <GuideIcon :item-id="seed.itemId" :size="15" />
                <div class="flex flex-col min-w-0">
                  <span class="font-semibold text-[#4A3F3D] leading-tight">{{ seed.label }}</span>
                  <span class="text-[10px] font-mono text-[#8E807C] truncate">{{ seed.code }}</span>
                </div>
              </div>
              <div class="flex items-center gap-1.5 shrink-0">
                <span v-if="worldData.version < seed.minVersion" class="text-[10px] font-mono text-[#8E807C]">
                  {{ t('world.basic.requiresVersion', { version: seed.minGameVersion }) }}
                </span>
                <Switch
                  :checked="p[seed.key]"
                  :disabled="worldData.version < seed.minVersion"
                  @update:checked="(val: boolean) => toggleSpecialSeed(seed.key, val)"
                />
              </div>
            </div>
          </div>
        </div>

        <div class="p-3 rounded-xl bg-[#F9D6DB]/20 border border-[#E598A3]/40 flex flex-col gap-2">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="text-xs font-semibold text-[#4A3F3D] flex items-center gap-1.5">
              <GuideIcon :item-id="4956" :size="14">
                <Sparkles class="w-3.5 h-3.5 text-[#E598A3]" />
              </GuideIcon>
              <span>{{ t('world.basic.secretSeedsTitle') }}</span>
            </span>
            <span class="text-[11px] text-[#8E807C]">{{ t('world.basic.secretSeedsHint') }}</span>
          </div>

          <div class="flex flex-col gap-1.5">
            <div
              class="flex items-center justify-between p-2 rounded-lg bg-white border border-[#EADFD9] text-xs gap-2"
              :title="t('world.basic.rainsForAYearTitle')"
            >
              <div class="flex items-center gap-1.5 min-w-0">
                <GuideIcon :item-id="765" :size="15" />
                <div class="flex flex-col min-w-0">
                  <span class="font-semibold text-[#4A3F3D] leading-tight">{{ t('world.basic.rainsForAYearLabel') }}</span>
                  <span class="text-[10px] font-mono text-[#8E807C] truncate">bring a towel</span>
                </div>
              </div>
              <Switch
                :checked="isRainsForAYear"
                @update:checked="toggleRainsForAYear"
              />
            </div>

            <div
              v-for="seed in secretWorldSeeds"
              :key="seed.key"
              :title="t('world.basic.seedTooltip', { label: seed.label, code: seed.code, minGameVersion: seed.minGameVersion, minVersion: seed.minVersion })"
              :class="[
                'flex items-center justify-between p-2 rounded-lg bg-white border border-[#EADFD9] text-xs gap-2',
                worldData.version < seed.minVersion ? 'opacity-60' : '',
              ]"
            >
              <div class="flex items-center gap-1.5 min-w-0">
                <span v-if="seed.key === 'dualDungeonsSeed'" class="inline-flex items-center -space-x-1.5 shrink-0">
                  <GuideIcon :item-id="1307" :size="14" />
                  <GuideIcon :item-id="1307" :size="14" class="scale-x-[-1]" />
                </span>
                <GuideIcon v-else :item-id="seed.itemId" :size="15" />
                <div class="flex flex-col min-w-0">
                  <span class="font-semibold text-[#4A3F3D] leading-tight">{{ seed.label }}</span>
                  <span class="text-[10px] font-mono text-[#8E807C] truncate">{{ seed.code }}</span>
                </div>
              </div>
              <div class="flex items-center gap-1.5 shrink-0">
                <span v-if="worldData.version < seed.minVersion" class="text-[10px] font-mono text-[#8E807C]">
                  {{ t('world.basic.requiresVersion', { version: seed.minGameVersion }) }}
                </span>
                <Switch
                  :checked="p[seed.key]"
                  :disabled="worldData.version < seed.minVersion"
                  @update:checked="(val: boolean) => { if (p) { p[seed.key] = val; markWorldModified(); } }"
                />
              </div>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>

    <AppModal
      :open="allSeedsModalOpen"
      :title="t('world.basic.allSeedsModalTitle')"
      :subtitle="t('world.basic.allSeedsModalSubtitle')"
      max-width-class="max-w-2xl"
      body-class="p-3 overflow-y-auto overscroll-contain flex flex-col gap-3"
      @close="allSeedsModalOpen = false; secretSeedSearch = ''"
    >
      <template #icon>
        <GuideIcon :item-id="4956" :size="16">
          <Sparkles class="w-4 h-4 text-[#E598A3]" />
        </GuideIcon>
      </template>

      <div class="relative shrink-0">
        <Search class="w-3.5 h-3.5 text-[#8E807C] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <Input
          v-model="secretSeedSearch"
          type="text"
          :placeholder="t('world.basic.allSeedsSearchPlaceholder')"
          class="h-8 pl-8 text-xs bg-[#FFF7F2] border-[#EADFD9] text-[#4A3F3D]"
        />
      </div>

      <div
        v-for="cat in filteredSecretCatalog"
        :key="cat.id"
        class="p-2.5 rounded-xl bg-[#FFF7F2] border border-[#EADFD9] flex flex-col gap-2"
      >
        <div class="flex flex-wrap items-center justify-between gap-2">
          <span class="text-xs font-bold text-[#4A3F3D]">{{ cat.title }} ({{ cat.items.length }})</span>
          <span class="text-[11px] text-[#8E807C]">{{ cat.summary }}</span>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          <button
            v-for="item in cat.items"
            :key="item.id"
            type="button"
            class="p-2 rounded-lg bg-white hover:bg-[#EFE7E2]/60 border border-[#EADFD9] text-left flex flex-col gap-1 transition-colors cursor-pointer"
            @click="copyText(item.code, item.label)"
          >
            <div class="flex items-center justify-between gap-1.5 text-xs">
              <span class="font-bold text-[#4A3F3D] flex items-center gap-1.5 min-w-0">
                <span v-if="item.id === 'dualDungeons'" class="inline-flex items-center -space-x-1.5 shrink-0">
                  <GuideIcon :item-id="1307" :size="13" />
                  <GuideIcon :item-id="1307" :size="13" class="scale-x-[-1]" />
                </span>
                <GuideIcon v-else :item-id="item.itemId" :size="14" />
                <span class="truncate">{{ item.label }}</span>
              </span>
              <span
                v-if="item.editableInSave"
                class="px-1.5 py-0.5 rounded bg-[#EEF4F9] border border-[#C4D6E5] text-[10px] font-semibold text-[#2F658D] shrink-0"
              >
                {{ t('world.basic.editableBadge') }}
              </span>
              <Copy v-else class="w-3 h-3 text-[#8E807C] shrink-0" />
            </div>
            <span class="text-[11px] font-mono text-[#2F658D] truncate">{{ item.code }}</span>
            <span class="text-[11px] text-[#8E807C] leading-snug">{{ item.desc }}</span>
          </button>
        </div>
      </div>
    </AppModal>
  </div>
</template>
