<script setup lang="ts">
import { computed, ref, watch } from 'vue';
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
  getGameModeLabel,
  getWldVersionCompatHints,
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

defineProps<{
  standalone?: boolean;
}>();

const worldData = computed(() => store.worldData);
const p = computed(() => store.worldData?.props ?? null);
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
    ? getWldVersionCompatHints(
        worldData.value.version,
        store.worldTargetVersion,
        worldData.value.edition,
        store.worldTargetEdition
      )
    : []
);
const versionPanelOpen = ref(false);
const fullShareSeed = computed(() =>
  worldData.value && p.value ? formatFullWorldSeed(p.value, worldData.value.version) : null
);

const activeSubTab = ref<'info' | 'seeds'>('info');
const allSeedsModalOpen = ref(false);
const secretSeedSearch = ref('');

const subTabs = [
  { id: 'info' as const, label: '基础与版本', itemId: 4766 },
  { id: 'seeds' as const, label: '世界种子', itemId: 4956 },
];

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
  showToast('已生成新的随机世界 GUID');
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

const gameModeOptions = [
  { val: 0, label: '经典', minVersion: 0 },
  { val: 1, label: '专家', minVersion: 112 },
  { val: 2, label: '大师', minVersion: 208 },
  { val: 3, label: '旅途', minVersion: 209 },
] as const;

const specialWorldSeeds = [
  { key: 'drunkWorld' as const, label: '醉酒世界', code: '05162020', minVersion: 222, minGameVersion: '1.4.0+', itemId: 678 },
  { key: 'getGoodWorld' as const, label: '找死...', code: 'for the worthy', minVersion: 227, minGameVersion: '1.4.0.3+', itemId: 43 },
  { key: 'tenthAnniversaryWorld' as const, label: '十周年庆典', code: 'celebrationmk10', minVersion: 238, minGameVersion: '1.4.2.3+', itemId: 3732 },
  { key: 'dontStarveWorld' as const, label: '永恒领域', code: 'the constant', minVersion: 239, minGameVersion: '1.4.3+', itemId: 5120 },
  { key: 'notTheBeesWorld' as const, label: '蜜蜂世界', code: 'not the bees', minVersion: 241, minGameVersion: '1.4.3+', itemId: 1128 },
  { key: 'remixWorld' as const, label: '颠倒世界', code: "don't dig up", minVersion: 249, minGameVersion: '1.4.4+', itemId: 1131 },
  { key: 'noTrapsWorld' as const, label: '无陷阱', code: 'no traps', minVersion: 266, minGameVersion: '1.4.4+', itemId: 5776 },
  { key: 'zenithWorld' as const, label: '天顶世界', code: 'get fixed boi', minVersion: 267, minGameVersion: '1.4.4+', itemId: 4956 },
  { key: 'skyblockWorld' as const, label: '空岛世界', code: 'skyblock', minVersion: 302, minGameVersion: '1.4.5+', itemId: 751 },
] as const;

const secretWorldSeeds = [
  { key: 'forceHalloweenForever' as const, label: '无尽万圣', code: 'hocus pocus', minVersion: 287, minGameVersion: '1.4.5+', itemId: 1844 },
  { key: 'forceXMasForever' as const, label: '无尽圣诞', code: 'jingle all the way', minVersion: 287, minGameVersion: '1.4.5+', itemId: 1958 },
  { key: 'vampireSeed' as const, label: '吸血鬼症', code: 'what a horrible night to have a curse', minVersion: 288, minGameVersion: '1.4.5+', itemId: 1801 },
  { key: 'infectedSeed' as const, label: '世界被感染', code: 'purify this', minVersion: 296, minGameVersion: '1.4.5+', itemId: 59 },
  { key: 'teamBasedSpawnsSeed' as const, label: '团队生成点', code: 'royale with cheese', minVersion: 297, minGameVersion: '1.4.5+', itemId: 224 },
  { key: 'dualDungeonsSeed' as const, label: '对偶地牢', code: 'double daring dangers', minVersion: 304, minGameVersion: '1.4.5+', itemId: 1307 },
  { key: 'moreLightningSeed' as const, label: 'More lightning', code: 'electric boogaloo', minVersion: 323, minGameVersion: '1.4.5.7+', itemId: 765 },
  { key: 'noLightningSeed' as const, label: 'No lightning', code: 'calm before the storm', minVersion: 323, minGameVersion: '1.4.5.7+', itemId: 751 },
  { key: 'noSpidersSeed' as const, label: '无蜘蛛窝', code: 'arachnophobia', minVersion: 328, minGameVersion: '1.4.6+', itemId: 4766 },
] as const;

function toggleSpecialSeed(key: (typeof specialWorldSeeds)[number]['key'], val: boolean) {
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
  if (!q) return SECRET_SEED_CATALOG;
  return SECRET_SEED_CATALOG.map((cat) => ({
    ...cat,
    items: cat.items.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.code.toLowerCase().includes(q) ||
        item.desc.toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q)
    ),
  })).filter((cat) => cat.items.length > 0);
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
  worldData.value.gameModeLabel = getGameModeLabel(modeVal);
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
  showToast(ok ? `已复制${label}：${text}` : '复制失败，请手动选中复制');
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
        <GuideIcon :item-id="tab.itemId" :size="15" :standalone="standalone">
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
            <GuideIcon :item-id="4766" :size="14" :standalone="standalone">
              <Globe class="w-3.5 h-3.5 text-[#739CBF]" />
            </GuideIcon>
            <span>基础信息与版本签名</span>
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
              <label class="text-xs font-semibold text-[#4A3F3D]">世界名称</label>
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
              <label class="text-xs font-semibold text-[#4A3F3D]">世界难度</label>
              <div class="grid grid-cols-4 gap-1.5">
                <button
                  v-for="mode in gameModeOptions"
                  :key="mode.val"
                  type="button"
                  :disabled="isModeDisabled(mode.minVersion, mode.val)"
                  :class="[
                    'h-8 rounded-lg text-xs border text-center transition-all select-none',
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
              <label class="text-xs font-semibold text-[#4A3F3D]">世界 ID</label>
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
              <label class="text-xs font-semibold text-[#4A3F3D]">世界种子</label>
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
                  title="复制世界种子"
                  @click="copyText(p.seed, '世界种子')"
                >
                  <Copy class="w-3.5 h-3.5" />
                </button>
              </div>
              <button
                v-else-if="worldData.seed"
                type="button"
                class="h-8 px-2.5 rounded-lg border border-[#EADFD9] bg-white hover:bg-[#EFE7E2]/50 text-xs font-mono text-[#4A3F3D] flex items-center justify-between gap-1.5 cursor-pointer transition-colors text-left"
                title="点击复制种子"
                @click="copyText(worldData.seed!, '世界种子')"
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
                title="点击复制完整分享种子（含大小/难度/邪恶/特殊掩码）"
                @click="copyText(fullShareSeed, '完整分享种子')"
              >
                <span class="truncate">完整：{{ fullShareSeed }}</span>
                <Copy class="w-3 h-3 shrink-0" />
              </button>
            </div>
          </div>

          <div v-if="!worldData.canEditProperties || !p" class="flex flex-col gap-1.5">
            <label class="text-xs font-semibold text-[#4A3F3D]">地图尺寸</label>
            <div class="h-8 px-2.5 rounded-lg border border-[#EADFD9] bg-white text-xs flex items-center justify-between gap-1.5">
              <span class="font-semibold text-[#4A3F3D]">{{ worldData.sizeLabel || '-' }}</span>
              <span v-if="worldData.maxTilesX && worldData.maxTilesY" class="font-mono text-[11px] text-[#8E807C]">
                {{ worldData.maxTilesX }} × {{ worldData.maxTilesY }}
              </span>
            </div>
          </div>
        </div>

        <div class="p-3 rounded-xl bg-[#FFF7F2] border border-[#EADFD9]/80 flex flex-col gap-2.5">
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs font-semibold text-[#4A3F3D] flex items-center gap-1.5">
              <GuideIcon :item-id="5011" :size="14" :standalone="standalone">
                <Globe class="w-3.5 h-3.5 text-[#739CBF]" />
              </GuideIcon>
              <span>存档版本与服务器签名</span>
            </span>

            <button
              v-if="canConvertVersion && store.worldTargetEdition === 'relogic'"
              type="button"
              class="flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-[#EADFD9] text-[11px] font-semibold text-[#4A3F3D] hover:bg-[#EFE7E2] transition-colors cursor-pointer"
              @click="versionPanelOpen = !versionPanelOpen"
            >
              <span>切换目标版本</span>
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
              <span class="font-bold truncate text-xs">{{ ed.label }}</span>
              <span class="text-[11px] opacity-80 truncate">{{ ed.desc }}</span>
            </button>
          </div>

          <!-- 目标版本状态条 -->
          <div class="flex flex-col gap-1 px-2.5 py-2 rounded-lg bg-white border border-[#EADFD9] text-xs">
            <div class="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2">
              <div class="flex items-center gap-1.5 shrink-0">
                <span class="text-xs font-bold text-[#8E807C]">当前目标协议:</span>
                <span class="px-2 h-6.5 inline-flex items-center justify-center font-mono font-bold text-xs rounded-lg border border-[#EADFD9] bg-[#FFF7F2] text-[#4A3F3D]">
                  v{{ store.worldTargetVersion }}
                </span>
              </div>
              <div class="flex items-center gap-2 min-w-0">
                <span class="font-bold text-[#2F658D] truncate text-xs">
                  Terraria {{ targetVersionInfo ? targetVersionInfo.gameVersion : `v${store.worldTargetVersion}` }}
                </span>
                <span class="text-[11px] text-[#8E807C] truncate hidden sm:inline">
                  (原档 {{ versionInfo ? versionInfo.gameVersion : `v${worldData.version}` }})
                </span>
                <button
                  v-if="canConvertVersion && store.worldTargetEdition === 'relogic' && store.worldTargetVersion !== worldData.version"
                  type="button"
                  class="px-1.5 py-0.5 rounded-md border border-[#EADFD9] bg-[#FFF7F2] hover:bg-[#EFE7E2] text-[11px] font-semibold text-[#4A3F3D] cursor-pointer transition-colors shrink-0"
                  @click="setWorldTargetVersion(worldData.version)"
                >
                  恢复原版
                </button>
              </div>
            </div>
            <p v-if="!canConvertVersion" class="text-[11px] text-[#8E807C]">
              仅支持 {{ WLD_CONVERT_MIN_GAME_VERSION }} ~ {{ WLD_CONVERT_MAX_GAME_VERSION }} 互转，当前版本将原样导出。
            </p>
            <p v-else-if="store.worldTargetEdition === 'xindong'" class="text-[11px] text-[#8E807C]">
              国服有强制更新，目标版本已自动锁定为国服当前版本（支持高版本国际服降级转入）。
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
          :standalone="standalone"
        />

        <div
          v-if="worldData.canEditProperties && p"
          class="p-3 rounded-xl bg-[#FFF7F2] border border-[#EADFD9]/80 flex flex-col gap-3"
        >
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div class="flex flex-col gap-1.5">
              <label class="text-xs font-semibold text-[#4A3F3D]">世界邪恶地形</label>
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
                  <GuideIcon :item-id="59" :size="14" :standalone="standalone" />
                  <span>腐化之地</span>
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
                  <GuideIcon :item-id="2171" :size="14" :standalone="standalone" />
                  <span>猩红之地</span>
                </button>
              </div>
            </div>

            <div class="flex flex-col gap-1.5">
              <label class="text-xs font-semibold text-[#4A3F3D]">地图尺寸</label>
              <div class="h-8 px-2.5 rounded-lg border border-[#EADFD9] bg-white text-xs flex items-center justify-between gap-1.5">
                <span class="font-semibold text-[#4A3F3D]">{{ worldData.sizeLabel || '-' }}</span>
                <span v-if="worldData.maxTilesX && worldData.maxTilesY" class="font-mono text-[11px] text-[#8E807C]">
                  {{ worldData.maxTilesX }} × {{ worldData.maxTilesY }}
                </span>
              </div>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div class="flex items-center justify-between p-2.5 rounded-lg bg-white border border-[#EADFD9] text-xs">
              <span class="font-medium text-[#4A3F3D] flex items-center gap-1.5 min-w-0">
                <GuideIcon :item-id="267" :size="14" :standalone="standalone">
                  <Shield class="w-3.5 h-3.5 text-[#B84A5A]" />
                </GuideIcon>
                <span class="truncate">困难模式 (肉山后)</span>
              </span>
              <Switch
                :checked="p.hardMode"
                @update:checked="(val: boolean) => { if (p) { p.hardMode = val; markWorldModified(); } }"
              />
            </div>

            <div class="flex items-center justify-between p-2.5 rounded-lg bg-white border border-[#EADFD9] text-xs">
              <span class="font-medium text-[#4A3F3D] flex items-center gap-1.5 min-w-0">
                <GuideIcon :item-id="184" :size="14" :standalone="standalone">
                  <Star class="w-3.5 h-3.5 text-[#739CBF]" />
                </GuideIcon>
                <span class="truncate">收藏世界</span>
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
              title="首次击败月亮领主后自动勾选"
            >
              <span class="font-medium text-[#4A3F3D] flex items-center gap-1.5 min-w-0">
                <GuideIcon :item-id="3732" :size="14" :standalone="standalone">
                  <Sparkles class="w-3.5 h-3.5 text-[#E598A3]" />
                </GuideIcon>
                <span class="truncate">通关字幕已播放</span>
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
                <label class="text-[11px] font-semibold text-[#8E807C]">创建时间</label>
                <button
                  type="button"
                  class="text-[11px] text-[#739CBF] hover:underline cursor-pointer"
                  @click="setTimestampNow('creationTime')"
                >
                  设为当前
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
                <label class="text-[11px] font-semibold text-[#8E807C]">最后游玩时间</label>
                <button
                  type="button"
                  class="text-[11px] text-[#739CBF] hover:underline cursor-pointer"
                  @click="setTimestampNow('lastPlayed')"
                >
                  设为当前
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
                世界 GUID
                <span v-if="guidInvalid" class="text-[#B84A5A] ml-1">格式应为 8-4-4-4-12 十六进制</span>
              </label>
              <div class="flex items-center gap-2">
                <button
                  type="button"
                  class="inline-flex items-center gap-1 text-[11px] text-[#739CBF] hover:underline cursor-pointer"
                  @click="randomizeGuid"
                >
                  <RefreshCw class="w-3 h-3" />
                  <span>随机生成</span>
                </button>
                <button
                  type="button"
                  class="inline-flex items-center gap-1 text-[11px] text-[#8E807C] hover:text-[#4A3F3D] cursor-pointer"
                  @click="copyText(guidInputText, '世界 GUID')"
                >
                  <Copy class="w-3 h-3" />
                  <span>复制</span>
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
          <GuideIcon :item-id="4956" :size="14" :standalone="standalone">
            <Sparkles class="w-3.5 h-3.5 text-[#E598A3]" />
          </GuideIcon>
          <span>特殊与秘密世界种子开关</span>
        </CardTitle>

        <Button
          variant="outline"
          size="xs"
          class="h-6 text-[11px] px-2 border-[#EADFD9] bg-white text-[#2F658D] hover:bg-[#EEF4F9]"
          @click="allSeedsModalOpen = true"
        >
          全部 37 个秘密种子图鉴
        </Button>
      </CardHeader>

      <CardContent class="p-3 pt-0 grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div class="p-3 rounded-xl bg-[#FFF7F2] border border-[#EADFD9]/80 flex flex-col gap-2">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="text-xs font-semibold text-[#4A3F3D] flex items-center gap-1.5">
              <GuideIcon :item-id="4766" :size="14" :standalone="standalone">
                <Sparkles class="w-3.5 h-3.5 text-[#E598A3]" />
              </GuideIcon>
              <span>特殊世界种子</span>
            </span>
            <span class="text-[11px] text-[#8E807C]">仅改规则标记，不重新生成地形</span>
          </div>

          <div class="flex flex-col gap-1.5">
            <div
              v-for="seed in specialWorldSeeds"
              :key="seed.key"
              :title="`${seed.label} (${seed.code}) · 需游戏版本 ${seed.minGameVersion} (内部协议 v${seed.minVersion}+)`"
              :class="[
                'flex items-center justify-between p-2 rounded-lg bg-white border border-[#EADFD9] text-xs gap-2',
                worldData.version < seed.minVersion ? 'opacity-60' : '',
              ]"
            >
              <div class="flex items-center gap-1.5 min-w-0">
                <GuideIcon :item-id="seed.itemId" :size="15" :standalone="standalone" />
                <div class="flex flex-col min-w-0">
                  <span class="font-semibold text-[#4A3F3D] leading-tight">{{ seed.label }}</span>
                  <span class="text-[10px] font-mono text-[#8E807C] truncate">{{ seed.code }}</span>
                </div>
              </div>
              <div class="flex items-center gap-1.5 shrink-0">
                <span v-if="worldData.version < seed.minVersion" class="text-[10px] font-mono text-[#8E807C]">
                  需 {{ seed.minGameVersion }}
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
              <GuideIcon :item-id="4956" :size="14" :standalone="standalone">
                <Sparkles class="w-3.5 h-3.5 text-[#E598A3]" />
              </GuideIcon>
              <span>秘密世界种子 (1.4.5+)</span>
            </span>
            <span class="text-[11px] text-[#8E807C]">可保存至存档的运行时效果</span>
          </div>

          <div class="flex flex-col gap-1.5">
            <div
              class="flex items-center justify-between p-2 rounded-lg bg-white border border-[#EADFD9] text-xs gap-2"
              title="雨下整年 (bring a towel) · 对应永久下雨状态"
            >
              <div class="flex items-center gap-1.5 min-w-0">
                <GuideIcon :item-id="765" :size="15" :standalone="standalone" />
                <div class="flex flex-col min-w-0">
                  <span class="font-semibold text-[#4A3F3D] leading-tight">雨下整年</span>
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
              :title="`${seed.label} (${seed.code}) · 需游戏版本 ${seed.minGameVersion} (内部协议 v${seed.minVersion}+)`"
              :class="[
                'flex items-center justify-between p-2 rounded-lg bg-white border border-[#EADFD9] text-xs gap-2',
                worldData.version < seed.minVersion ? 'opacity-60' : '',
              ]"
            >
              <div class="flex items-center gap-1.5 min-w-0">
                <span v-if="seed.key === 'dualDungeonsSeed'" class="inline-flex items-center -space-x-1.5 shrink-0">
                  <GuideIcon :item-id="1307" :size="14" :standalone="standalone" />
                  <GuideIcon :item-id="1307" :size="14" :standalone="standalone" class="scale-x-[-1]" />
                </span>
                <GuideIcon v-else :item-id="seed.itemId" :size="15" :standalone="standalone" />
                <div class="flex flex-col min-w-0">
                  <span class="font-semibold text-[#4A3F3D] leading-tight">{{ seed.label }}</span>
                  <span class="text-[10px] font-mono text-[#8E807C] truncate">{{ seed.code }}</span>
                </div>
              </div>
              <div class="flex items-center gap-1.5 shrink-0">
                <span v-if="worldData.version < seed.minVersion" class="text-[10px] font-mono text-[#8E807C]">
                  需 {{ seed.minGameVersion }}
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
      title="全部 37 个秘密世界种子图鉴 (1.4.5+)"
      subtitle="输入种子不区分大小写、空格与符号；标记「可存档切换」项可直接在本页修改"
      max-width-class="max-w-2xl"
      body-class="p-3 overflow-y-auto overscroll-contain flex flex-col gap-3"
      @close="allSeedsModalOpen = false; secretSeedSearch = ''"
    >
      <template #icon>
        <GuideIcon :item-id="4956" :size="16" :standalone="standalone">
          <Sparkles class="w-4 h-4 text-[#E598A3]" />
        </GuideIcon>
      </template>

      <div class="relative shrink-0">
        <Search class="w-3.5 h-3.5 text-[#8E807C] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <Input
          v-model="secretSeedSearch"
          type="text"
          placeholder="搜索种子名称、英文短语或效果描述..."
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
                  <GuideIcon :item-id="1307" :size="13" :standalone="standalone" />
                  <GuideIcon :item-id="1307" :size="13" :standalone="standalone" class="scale-x-[-1]" />
                </span>
                <GuideIcon v-else :item-id="item.itemId" :size="14" :standalone="standalone" />
                <span class="truncate">{{ item.label }}</span>
              </span>
              <span
                v-if="item.editableInSave"
                class="px-1.5 py-0.5 rounded bg-[#EEF4F9] border border-[#C4D6E5] text-[10px] font-semibold text-[#2F658D] shrink-0"
              >
                可存档切换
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
