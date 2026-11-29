<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { Copy, Globe, Shield, Sparkles, Star } from 'lucide-vue-next';
import {
  SUPPORTED_EDITIONS,
  findVersionInfo,
  markWorldModified,
  setWorldTargetEdition,
  showToast,
  store,
} from '@/store';
import {
  formatDotNetTimestamp,
  formatFileSize,
  formatWorldUuid,
  getGameModeLabel,
} from '@/core/wld';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import GuideIcon from '@/components/guide/GuideIcon.vue';

defineProps<{
  standalone?: boolean;
}>();

const worldData = computed(() => store.worldData);
const p = computed(() => store.worldData?.props ?? null);
const versionInfo = computed(() =>
  worldData.value && worldData.value.version > 0 ? findVersionInfo(worldData.value.version) : null
);
const worldGuidText = computed(() => (p.value ? formatWorldUuid(p.value.uuid) : '-'));
const createdAtText = computed(() => (p.value ? formatDotNetTimestamp(p.value.creationTime) : '-'));
const lastPlayedText = computed(() => (p.value ? formatDotNetTimestamp(p.value.lastPlayed) : '-'));

const activeSubTab = ref<'info' | 'seeds'>('info');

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

const gameModeOptions = [
  { val: 0, label: '经典', minVersion: 0 },
  { val: 1, label: '专家', minVersion: 112 },
  { val: 2, label: '大师', minVersion: 208 },
  { val: 3, label: '旅途', minVersion: 209 },
] as const;

const specialWorldSeeds = [
  { key: 'drunkWorld' as const, label: '醉酒世界', code: '05162020', minVersion: 222, minGameVersion: '1.4.0+', itemId: 678 },
  { key: 'getGoodWorld' as const, label: '值得的勇者', code: 'for the worthy', minVersion: 227, minGameVersion: '1.4.0.3+', itemId: 43 },
  { key: 'tenthAnniversaryWorld' as const, label: '十周年庆典', code: 'celebrationmk10', minVersion: 238, minGameVersion: '1.4.2.3+', itemId: 3732 },
  { key: 'dontStarveWorld' as const, label: '永恒领域', code: 'the constant', minVersion: 239, minGameVersion: '1.4.3+', itemId: 5120 },
  { key: 'notTheBeesWorld' as const, label: '蜜蜂世界', code: 'not the bees', minVersion: 241, minGameVersion: '1.4.3+', itemId: 1128 },
  { key: 'remixWorld' as const, label: '颠倒世界', code: "don't dig up", minVersion: 249, minGameVersion: '1.4.4+', itemId: 267 },
  { key: 'noTrapsWorld' as const, label: '无陷阱', code: 'no traps', minVersion: 266, minGameVersion: '1.4.4+', itemId: 5776 },
  { key: 'zenithWorld' as const, label: '天顶世界', code: 'get fixed boi', minVersion: 267, minGameVersion: '1.4.4+', itemId: 4956 },
  { key: 'skyblockWorld' as const, label: '空岛世界', code: 'skyblock', minVersion: 302, minGameVersion: '1.4.5+', itemId: 751 },
] as const;

const secretWorldSeeds = [
  { key: 'forceHalloweenForever' as const, label: '永恒万圣节', code: 'hocus pocus', minVersion: 287, minGameVersion: '1.4.5+', itemId: 1725 },
  { key: 'forceXMasForever' as const, label: '永恒圣诞节', code: 'jingle all the way', minVersion: 287, minGameVersion: '1.4.5+', itemId: 1958 },
  { key: 'vampireSeed' as const, label: '吸血鬼症', code: 'what a horrible night to have a curse', minVersion: 288, minGameVersion: '1.4.5+', itemId: 4271 },
  { key: 'infectedSeed' as const, label: '全境感染', code: 'purify this', minVersion: 296, minGameVersion: '1.4.5+', itemId: 59 },
  { key: 'teamBasedSpawnsSeed' as const, label: '团队出生点', code: 'royale with cheese', minVersion: 297, minGameVersion: '1.4.5+', itemId: 224 },
  { key: 'dualDungeonsSeed' as const, label: '双地牢', code: 'double daring dangers', minVersion: 304, minGameVersion: '1.4.5+', itemId: 1307 },
  { key: 'moreLightningSeed' as const, label: '更多雷击', code: 'electric boogaloo', minVersion: 323, minGameVersion: '1.4.5.7+', itemId: 765 },
  { key: 'noLightningSeed' as const, label: '禁用雷击', code: 'calm before the storm', minVersion: 323, minGameVersion: '1.4.5.7+', itemId: 751 },
  { key: 'noSpidersSeed' as const, label: '无蜘蛛洞', code: 'arachnophobia', minVersion: 328, minGameVersion: '1.4.6+', itemId: 4766 },
] as const;

const seedSections = [
  {
    id: 'special',
    title: '特殊世界种子',
    subtitle: '仅改规则标记，不重新生成地形',
    containerClass: 'p-3 rounded-xl bg-[#FFF7F2] border border-[#EADFD9]/80 flex flex-col gap-2',
    iconId: 4766,
    items: specialWorldSeeds,
  },
  {
    id: 'secret',
    title: '秘密世界种子 (1.4.5+)',
    subtitle: '仅含可保存的运行标记',
    containerClass: 'p-3 rounded-xl bg-[#F9D6DB]/20 border border-[#E598A3]/40 flex flex-col gap-2',
    iconId: 4956,
    items: secretWorldSeeds,
  },
] as const;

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
  try {
    await navigator.clipboard.writeText(text);
    showToast(`已复制${label}：${text}`);
  } catch {
    showToast('复制失败，请手动选中复制');
  }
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
            <div v-if="worldData.canEditProperties && p" class="flex flex-col gap-1.5">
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
            </div>
          </div>

          <div v-if="worldData.canEditProperties && p" class="grid grid-cols-1 sm:grid-cols-3 gap-2">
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

          <div
            v-if="worldData.canEditProperties && p"
            class="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white border border-[#EADFD9] text-[11px] text-[#8E807C]"
          >
            <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>创建时间：<strong class="font-mono text-[#4A3F3D]">{{ createdAtText }}</strong></span>
              <span v-if="worldData.version >= 284">
                最后游玩：<strong class="font-mono text-[#4A3F3D]">{{ lastPlayedText }}</strong>
              </span>
            </div>
            <button
              v-if="worldData.version >= 181"
              type="button"
              class="inline-flex items-center gap-1 font-mono text-[11px] text-[#8E807C] hover:text-[#2F658D] cursor-pointer transition-colors"
              title="点击复制世界 GUID"
              @click="copyText(worldGuidText, '世界 GUID')"
            >
              <span>GUID: {{ worldGuidText }}</span>
              <Copy class="w-3 h-3" />
            </button>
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

          <div class="flex flex-col gap-1 px-2.5 py-2 rounded-lg bg-white border border-[#EADFD9] text-xs">
            <div class="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2">
              <div class="flex items-center gap-1.5 min-w-0">
                <span class="text-xs font-bold text-[#8E807C] shrink-0">当前游戏版本:</span>
                <span class="px-2 py-0.5 font-bold text-xs rounded-lg border border-[#C4D6E5] bg-[#EEF4F9] text-[#2F658D] truncate">
                  Terraria {{ versionInfo ? versionInfo.gameVersion : `v${worldData.version}` }}
                </span>
              </div>
              <span class="font-mono text-[11px] text-[#8E807C] shrink-0">
                内部协议 v{{ worldData.version }}
              </span>
            </div>
            <p class="text-[11px] text-[#8E807C]">
              导出时保持原游戏版本与物块数据不变。
            </p>
          </div>
        </div>
      </CardContent>
    </Card>

    <Card v-else class="bg-white border-[#EADFD9] shadow-sm">
      <CardHeader class="p-3 pb-2">
        <CardTitle class="text-xs font-bold text-[#4A3F3D] flex items-center gap-1.5">
          <GuideIcon :item-id="4956" :size="14" :standalone="standalone">
            <Sparkles class="w-3.5 h-3.5 text-[#E598A3]" />
          </GuideIcon>
          <span>特殊与秘密世界种子开关</span>
        </CardTitle>
      </CardHeader>

      <CardContent class="p-3 pt-0 grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div
          v-for="section in seedSections"
          :key="section.id"
          :class="section.containerClass"
        >
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="text-xs font-semibold text-[#4A3F3D] flex items-center gap-1.5">
              <GuideIcon :item-id="section.iconId" :size="14" :standalone="standalone">
                <Sparkles class="w-3.5 h-3.5 text-[#E598A3]" />
              </GuideIcon>
              <span>{{ section.title }}</span>
            </span>
            <span class="text-[11px] text-[#8E807C]">{{ section.subtitle }}</span>
          </div>

          <div class="flex flex-col gap-1.5">
            <div
              v-for="seed in section.items"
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
                  @update:checked="(val: boolean) => { if (p) { p[seed.key] = val; markWorldModified(); } }"
                />
              </div>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  </div>
</template>
