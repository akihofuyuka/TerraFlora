<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { ChevronDown, Copy, Globe, RefreshCw, Shield, Sparkles, Star } from 'lucide-vue-next';
import WorldMapPreviewPanel from './WorldMapPreviewPanel.vue';
import WorldSeedsPanel from './WorldSeedsPanel.vue';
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
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import GuideIcon from '@/components/guide/GuideIcon.vue';
import { copyText as copyClipboardText } from '@/platform/clipboard';
import SlidingIndicator from '@/components/ui/SlidingIndicator.vue';
import { useSlidingTabs } from '@/utils/motion';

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

const subTabs = computed(() => [
  { id: 'info' as const, label: t('world.basic.subTabs.info'), itemId: 4766 },
  { id: 'seeds' as const, label: t('world.basic.subTabs.seeds'), itemId: 4956 },
]);

const {
  barRef: subTabBarRef,
  indicator: subTabIndicator,
  animClass: subTabAnimClass,
  tabAttr: subTabAttr,
} = useSlidingTabs({
  order: ['info', 'seeds'] as const,
  current: () => activeSubTab.value,
  deps: [() => subTabs.value, () => worldData.value?.canEditProperties],
  mode: 'underline',
});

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
      ref="subTabBarRef"
      class="relative flex items-center gap-1 shadow-[inset_0_-1px_0_0_rgb(var(--tf-border))] overflow-x-auto overflow-y-hidden no-scrollbar"
    >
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
          <Globe v-if="tab.id === 'info'" class="w-3.5 h-3.5 text-primary" />
          <Sparkles v-else class="w-3.5 h-3.5 text-highlight" />
        </GuideIcon>
        <span>{{ tab.label }}</span>
      </button>
    </div>

    <div :key="activeSubTab" :class="subTabAnimClass">
    <Card v-if="activeSubTab === 'info' || !worldData.canEditProperties || !p" class="bg-card border-border shadow-sm">
      <CardHeader class="p-3 pb-2">
        <div class="flex items-center justify-between gap-2">
          <CardTitle class="text-xs font-bold text-foreground flex items-center gap-1.5">
            <GuideIcon :item-id="4766" :size="14">
              <Globe class="w-3.5 h-3.5 text-primary" />
            </GuideIcon>
            <span>{{ t('world.basic.cardTitle') }}</span>
          </CardTitle>
          <span class="text-[11px] font-mono text-muted-foreground truncate">
            {{ worldData.fileName }} · {{ formatFileSize(worldData.fileSize) }}
            <template v-if="worldData.revision > 0"> · #{{ worldData.revision }}</template>
          </span>
        </div>
      </CardHeader>

      <CardContent class="p-3 pt-0 flex flex-col gap-3">
        <div class="p-3 rounded-xl bg-background border border-border/80 flex flex-col gap-3">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div class="flex flex-col gap-1.5">
              <label class="text-xs font-semibold text-foreground">{{ t('world.basic.worldName') }}</label>
              <Input
                v-if="worldData.canEditProperties && p"
                :model-value="p.worldName"
                type="text"
                class="h-8 text-xs bg-card border-border text-foreground"
                @update:model-value="updateWorldName"
              />
              <div
                v-else
                class="h-8 px-2.5 rounded-lg border border-border bg-card text-xs font-semibold text-foreground flex items-center truncate"
              >
                <span class="truncate">{{ worldData.worldName || worldData.fileName }}</span>
              </div>
            </div>

            <div class="flex flex-col gap-1.5">
              <label class="text-xs font-semibold text-foreground">{{ t('world.basic.gameMode') }}</label>
              <div class="grid grid-cols-4 gap-1.5">
                <button
                  v-for="mode in gameModeOptions"
                  :key="mode.val"
                  type="button"
                  :disabled="isModeDisabled(mode.minVersion, mode.val)"
                  :class="[
                    'h-8 px-1 rounded-lg text-[11px] sm:text-xs border text-center transition-all select-none truncate',
                    (p ? p.gameMode : worldData.gameMode) === mode.val
                      ? 'bg-info-soft text-info-foreground border-info-border font-bold shadow-2xs'
                      : isModeDisabled(mode.minVersion, mode.val)
                        ? 'bg-card/60 text-muted-foreground/60 border-border/70 cursor-not-allowed opacity-65'
                        : 'bg-card text-foreground font-semibold border-border hover:bg-muted cursor-pointer',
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
              <label class="text-xs font-semibold text-foreground">{{ t('world.basic.worldId') }}</label>
              <Input
                v-if="worldData.canEditProperties && p"
                :model-value="p.worldId"
                type="number"
                class="h-8 text-xs font-mono bg-card border-border text-foreground"
                @update:model-value="updateWorldId"
              />
              <div
                v-else
                class="h-8 px-2.5 rounded-lg border border-border bg-card text-xs font-mono text-foreground flex items-center truncate"
              >
                {{ worldData.worldId ?? '-' }}
              </div>
            </div>

            <div class="flex flex-col gap-1.5">
              <label class="text-xs font-semibold text-foreground">{{ t('world.basic.seed') }}</label>
              <div v-if="worldData.canEditProperties && p && worldData.version >= 179" class="relative flex items-center">
                <Input
                  :model-value="p.seed"
                  type="text"
                  class="h-8 pr-8 text-xs font-mono bg-card border-border text-foreground"
                  @update:model-value="updateSeed"
                />
                <button
                  type="button"
                  class="absolute right-1.5 p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer transition-colors"
                  :title="t('world.basic.copySeedTitle')"
                  @click="copyText(p.seed, t('world.basic.seed'))"
                >
                  <Copy class="w-3.5 h-3.5" />
                </button>
              </div>
              <button
                v-else-if="worldData.seed"
                type="button"
                class="h-8 px-2.5 rounded-lg border border-border bg-card hover:bg-muted/50 text-xs font-mono text-foreground flex items-center justify-between gap-1.5 cursor-pointer transition-colors text-left"
                :title="t('world.basic.clickCopySeedTitle')"
                @click="copyText(worldData.seed!, t('world.basic.seed'))"
              >
                <span class="truncate">{{ worldData.seed }}</span>
                <Copy class="w-3 h-3 shrink-0 text-muted-foreground" />
              </button>
              <div
                v-else
                class="h-8 px-2.5 rounded-lg border border-border bg-card text-xs font-mono text-muted-foreground flex items-center"
              >
                -
              </div>
              <button
                v-if="fullShareSeed"
                type="button"
                class="inline-flex items-center justify-between gap-1.5 px-2 py-1 rounded-md bg-card/90 hover:bg-card border border-border text-[10px] font-mono text-muted-foreground hover:text-info-foreground cursor-pointer transition-colors"
                :title="t('world.basic.fullSeedTitle')"
                @click="copyText(fullShareSeed, t('world.basic.fullSeedLabel'))"
              >
                <span class="truncate">{{ t('world.basic.fullSeed', { seed: fullShareSeed }) }}</span>
                <Copy class="w-3 h-3 shrink-0" />
              </button>
            </div>
          </div>

          <div v-if="!worldData.canEditProperties || !p" class="flex flex-col gap-1.5">
            <label class="text-xs font-semibold text-foreground">{{ t('world.basic.worldSize') }}</label>
            <div class="h-8 px-2.5 rounded-lg border border-border bg-card text-xs flex items-center justify-between gap-1.5">
              <span class="font-semibold text-foreground">{{ worldSizeText }}</span>
              <span v-if="worldData.maxTilesX && worldData.maxTilesY" class="font-mono text-[11px] text-muted-foreground">
                {{ worldData.maxTilesX }} × {{ worldData.maxTilesY }}
              </span>
            </div>
          </div>
        </div>

        <div class="p-3 rounded-xl bg-background border border-border/80 flex flex-col gap-2.5">
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs font-semibold text-foreground flex items-center gap-1.5">
              <GuideIcon :item-id="5011" :size="14">
                <Globe class="w-3.5 h-3.5 text-primary" />
              </GuideIcon>
              <span>{{ t('world.basic.versionSectionTitle') }}</span>
            </span>

            <button
              v-if="canConvertVersion && store.worldTargetEdition === 'relogic'"
              type="button"
              class="flex items-center gap-1 px-2 py-1 rounded-lg bg-card border border-border text-[11px] font-semibold text-foreground hover:bg-muted transition-colors cursor-pointer"
              @click="versionPanelOpen = !versionPanelOpen"
            >
              <span>{{ t('world.basic.toggleTargetVersion') }}</span>
              <ChevronDown
                :class="['w-3.5 h-3.5 text-muted-foreground transition-transform', versionPanelOpen ? 'rotate-180' : '']"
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
                  ? 'bg-info-soft text-info-foreground border-info-border font-bold shadow-2xs'
                  : 'bg-card text-foreground font-semibold border-border hover:bg-muted',
              ]"
              @click="setWorldTargetEdition(ed.id)"
            >
              <span class="font-bold truncate text-xs">{{ t(`world.basic.editions.${ed.id}.label`) }}</span>
              <span class="text-[11px] opacity-80 truncate">{{ t(`world.basic.editions.${ed.id}.desc`) }}</span>
            </button>
          </div>

          <!-- 目标版本状态条 -->
          <div class="flex flex-col gap-1 px-2.5 py-2 rounded-lg bg-card border border-border text-xs">
            <div class="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2">
              <div class="flex items-center gap-1.5 shrink-0">
                <span class="text-xs font-bold text-muted-foreground">{{ t('world.basic.targetProtocol') }}</span>
                <span class="px-2 h-6.5 inline-flex items-center justify-center font-mono font-bold text-xs rounded-lg border border-border bg-background text-foreground">
                  v{{ store.worldTargetVersion }}
                </span>
              </div>
              <div class="flex items-center gap-2 min-w-0">
                <span class="font-bold text-info-foreground truncate text-xs">
                  Terraria {{ targetVersionInfo ? targetVersionInfo.gameVersion : `v${store.worldTargetVersion}` }}
                </span>
                <span class="text-[11px] text-muted-foreground truncate hidden sm:inline">
                  {{ t('world.basic.originalVersion', { version: versionInfo ? versionInfo.gameVersion : `v${worldData.version}` }) }}
                </span>
                <button
                  v-if="canConvertVersion && store.worldTargetEdition === 'relogic' && store.worldTargetVersion !== worldData.version"
                  type="button"
                  class="px-1.5 py-0.5 rounded-md border border-border bg-background hover:bg-muted text-[11px] font-semibold text-foreground cursor-pointer transition-colors shrink-0"
                  @click="setWorldTargetVersion(worldData.version)"
                >
                  {{ t('world.basic.restoreOriginalVersion') }}
                </button>
              </div>
            </div>
            <p v-if="!canConvertVersion" class="text-[11px] text-muted-foreground">
              {{ t('world.basic.convertRangeHint', { min: WLD_CONVERT_MIN_GAME_VERSION, max: WLD_CONVERT_MAX_GAME_VERSION }) }}
            </p>
            <p v-else-if="store.worldTargetEdition === 'xindong'" class="text-[11px] text-muted-foreground">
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
                    ? 'bg-info-soft text-info-foreground border-info-border font-bold shadow-2xs'
                    : item.highlight
                      ? 'bg-secondary/65 text-foreground border-highlight/70 hover:bg-secondary'
                      : 'bg-card text-foreground border-border hover:bg-muted',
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
            class="px-2.5 py-2 rounded-lg bg-secondary/35 border border-highlight/60 text-[11px] text-foreground leading-relaxed flex flex-col gap-0.5"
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
          class="p-3 rounded-xl bg-background border border-border/80 flex flex-col gap-3"
        >
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div class="flex flex-col gap-1.5">
              <label class="text-xs font-semibold text-foreground">{{ t('world.basic.evilType') }}</label>
              <div class="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  :class="[
                    'h-8 rounded-lg text-xs border flex items-center justify-center gap-1.5 transition-colors cursor-pointer',
                    !p.isCrimson
                      ? 'bg-info-soft text-info-foreground border-info-border font-bold shadow-2xs'
                      : 'bg-card text-foreground font-semibold border-border hover:bg-muted',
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
                      ? 'bg-danger-soft text-danger-foreground border-danger-border font-bold shadow-2xs'
                      : 'bg-card text-foreground font-semibold border-border hover:bg-muted',
                  ]"
                  @click="p.isCrimson = true; markWorldModified()"
                >
                  <GuideIcon :item-id="2171" :size="14" />
                  <span>{{ t('world.basic.crimsonBiome') }}</span>
                </button>
              </div>
            </div>

            <div class="flex flex-col gap-1.5">
              <label class="text-xs font-semibold text-foreground">{{ t('world.basic.worldSize') }}</label>
              <div class="h-8 px-2.5 rounded-lg border border-border bg-card text-xs flex items-center justify-between gap-1.5">
                <span class="font-semibold text-foreground">{{ worldSizeText }}</span>
                <span v-if="worldData.maxTilesX && worldData.maxTilesY" class="font-mono text-[11px] text-muted-foreground">
                  {{ worldData.maxTilesX }} × {{ worldData.maxTilesY }}
                </span>
              </div>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div class="flex items-center justify-between p-2.5 rounded-lg bg-card border border-border text-xs">
              <span class="font-medium text-foreground flex items-center gap-1.5 min-w-0">
                <GuideIcon :item-id="267" :size="14">
                  <Shield class="w-3.5 h-3.5 text-danger-foreground" />
                </GuideIcon>
                <span class="truncate">{{ t('world.basic.hardModeLabel') }}</span>
              </span>
              <Switch
                :checked="p.hardMode"
                @update:checked="(val: boolean) => { if (p) { p.hardMode = val; markWorldModified(); } }"
              />
            </div>

            <div class="flex items-center justify-between p-2.5 rounded-lg bg-card border border-border text-xs">
              <span class="font-medium text-foreground flex items-center gap-1.5 min-w-0">
                <GuideIcon :item-id="184" :size="14">
                  <Star class="w-3.5 h-3.5 text-primary" />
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
                'flex items-center justify-between p-2.5 rounded-lg bg-card border border-border text-xs',
                worldData.version < 257 ? 'opacity-60' : '',
              ]"
              :title="t('world.basic.afterPartyOfDoomTitle')"
            >
              <span class="font-medium text-foreground flex items-center gap-1.5 min-w-0">
                <GuideIcon :item-id="3732" :size="14">
                  <Sparkles class="w-3.5 h-3.5 text-highlight" />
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
                <label class="text-[11px] font-semibold text-muted-foreground">{{ t('world.basic.creationTime') }}</label>
                <button
                  type="button"
                  class="text-[11px] text-primary hover:underline cursor-pointer"
                  @click="setTimestampNow('creationTime')"
                >
                  {{ t('world.basic.setNow') }}
                </button>
              </div>
              <input
                v-model="createdAtInput"
                type="datetime-local"
                class="h-8 px-2.5 rounded-lg border border-border bg-card font-mono text-xs text-foreground outline-none"
              />
            </div>

            <div v-if="worldData.version >= 284" class="flex flex-col gap-1">
              <div class="flex items-center justify-between">
                <label class="text-[11px] font-semibold text-muted-foreground">{{ t('world.basic.lastPlayed') }}</label>
                <button
                  type="button"
                  class="text-[11px] text-primary hover:underline cursor-pointer"
                  @click="setTimestampNow('lastPlayed')"
                >
                  {{ t('world.basic.setNow') }}
                </button>
              </div>
              <input
                v-model="lastPlayedInput"
                type="datetime-local"
                class="h-8 px-2.5 rounded-lg border border-border bg-card font-mono text-xs text-foreground outline-none"
              />
            </div>
          </div>

          <div v-if="worldData.version >= 181" class="flex flex-col gap-1">
            <div class="flex items-center justify-between">
              <label class="text-[11px] font-semibold text-muted-foreground">
                {{ t('world.basic.worldGuid') }}
                <span v-if="guidInvalid" class="text-danger-foreground ml-1">{{ t('world.basic.guidInvalidHint') }}</span>
              </label>
              <div class="flex items-center gap-2">
                <button
                  type="button"
                  class="inline-flex items-center gap-1 text-[11px] text-primary hover:underline cursor-pointer"
                  @click="randomizeGuid"
                >
                  <RefreshCw class="w-3 h-3" />
                  <span>{{ t('world.basic.randomize') }}</span>
                </button>
                <button
                  type="button"
                  class="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground cursor-pointer"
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
                'h-8 text-xs font-mono bg-card text-foreground',
                guidInvalid ? 'border-highlight focus-visible:ring-highlight' : 'border-border',
              ]"
              @update:model-value="onGuidInput"
            />
          </div>
        </div>
      </CardContent>
    </Card>

    <WorldSeedsPanel v-else />
    </div>
  </div>
</template>
