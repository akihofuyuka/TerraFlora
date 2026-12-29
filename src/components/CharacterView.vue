<script setup lang="ts">
import { ref, computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { X } from 'lucide-vue-next';
import {
  store,
  showToast,
  setTargetEdition,
  setTargetVersion
} from '@/store';
import {
  SUPPORTED_EDITIONS,
  VERSION_GROUPS,
  findVersionInfo,
} from '@/core/plr';
import {
  LATEST_RELOGIC_GAME_VERSION,
  LATEST_RELOGIC_VERSION,
} from '@/core/versionConfig';
import AppModal from '@/components/ui/AppModal.vue';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { getItemSpriteStyle, getHairSpriteStyle, HAIR_COUNT } from '@/utils/sprite';
import CharacterAvatar from '@/components/CharacterAvatar.vue';
import CharacterArchivePanel from '@/components/CharacterArchivePanel.vue';
import { useSlidingTabs } from '@/utils/motion';
import SlidingIndicator from '@/components/ui/SlidingIndicator.vue';

const { t } = useI18n();
const p = computed(() => store.player);
const currentVersionInfo = computed(() => findVersionInfo(store.targetVersion));

const subTabs = computed(() => [
  { id: 'base' as const, label: t('player.character.subTabBase'), itemId: 29 },             // 生命水晶
  { id: 'appearance' as const, label: t('player.character.subTabAppearance'), itemId: 239 }, // 便服衬衫
  { id: 'permanent' as const, label: t('player.character.subTabPermanent'), itemId: 3335 },  // 恶魔之心
  { id: 'archive' as const, label: t('player.character.subTabArchive'), itemId: 5437 },      // 贝壳电话
]);

const {
  barRef: subTabBarRef,
  indicator: subTabIndicator,
  animClass: subTabAnimClass,
  tabAttr: subTabAttr,
} = useSlidingTabs({
  order: ['base', 'appearance', 'permanent', 'archive'] as const,
  current: () => store.characterSubTab,
  deps: [() => subTabs.value],
  mode: 'underline',
});

const difficultyOptions = computed(() => [
  { val: 0, label: t('player.difficulty.classic') },
  { val: 1, label: t('player.difficulty.mediumcore') },
  { val: 2, label: t('player.difficulty.hardcore') },
  { val: 3, label: t('player.difficulty.journey') },
]);

const editionOptions = computed(() =>
  SUPPORTED_EDITIONS.map((ed) => ({
    ...ed,
    label: ed.id === 'xindong' ? t('player.character.editionXindongLabel') : t('player.character.editionRelogicLabel'),
    desc: ed.id === 'xindong' ? t('player.character.editionXindongDesc') : t('player.character.editionRelogicDesc'),
  }))
);

const totalVersionsCount = VERSION_GROUPS.reduce((sum, grp) => sum + grp.versions.length, 0);

const VERSION_GROUP_DESC_KEYS: Record<string, string> = {
  '1.4.x': 'player.character.versionGroupDesc14',
  '1.3.x': 'player.character.versionGroupDesc13',
  '1.2.x': 'player.character.versionGroupDesc12',
  '1.1.x': 'player.character.versionGroupDesc11',
  '1.0.x': 'player.character.versionGroupDesc10',
};

const VERSION_DESC_KEYS: Record<number, string> = {
  326: 'player.character.versionDesc326',
  279: 'player.character.versionDesc279',
  269: 'player.character.versionDesc269',
  248: 'player.character.versionDesc248',
  230: 'player.character.versionDesc230',
  225: 'player.character.versionDesc225',
  194: 'player.character.versionDesc194',
  184: 'player.character.versionDesc184',
  146: 'player.character.versionDesc146',
  102: 'player.character.versionDesc102',
  67: 'player.character.versionDesc67',
  39: 'player.character.versionDesc39',
  22: 'player.character.versionDesc22',
};

function getVersionGroupDesc(group: string): string {
  const key = VERSION_GROUP_DESC_KEYS[group];
  return key ? t(key) : '';
}

function getVersionDesc(version: number): string {
  const key = VERSION_DESC_KEYS[version];
  return key ? t(key) : '';
}

const currentVersionDesc = computed(() => getVersionDesc(store.targetVersion));

// ----------------- 折叠状态管理 -----------------
const versionPanelOpen = ref(false); // 版本库折叠
const hairPickerOpen = ref(false);   // 发型全量列表折叠
const permanentPanelOpen = ref(true); // 永久能力卡片

// ----------------- 版本筛选逻辑 -----------------
const versionSearch = ref('');
const onlyShowLandmarks = ref(true); // 默认展示精简里程碑版本

const filteredVersionGroups = computed(() => {
  const query = versionSearch.value.trim().toLowerCase();
  return VERSION_GROUPS.map(grp => {
    let list = grp.versions;
    if (onlyShowLandmarks.value && !query) {
      list = list.filter(v => v.highlight || v.version === store.targetVersion);
    }
    if (query) {
      list = list.filter(v => {
        const localDesc = getVersionDesc(v.version).toLowerCase();
        return (
          v.gameVersion.toLowerCase().includes(query) ||
          v.version.toString().includes(query) ||
          localDesc.includes(query)
        );
      });
    }
    return {
      ...grp,
      localizedDesc: getVersionGroupDesc(grp.group),
      versions: list.map(v => ({
        ...v,
        localizedDesc: getVersionDesc(v.version),
      }))
    };
  }).filter(grp => grp.versions.length > 0);
});

function setFullHealth() {
  if (!p.value) return;
  p.value.statLife = 400;
  p.value.statLifeMax = 400;
  store.isModified = true;
  showToast(t('player.character.toastHealth400'));
}

function setMaxHealthGolden() {
  if (!p.value) return;
  p.value.statLife = 500;
  p.value.statLifeMax = 500;
  store.isModified = true;
  showToast(t('player.character.toastHealth500'));
}

function setFullMana() {
  if (!p.value) return;
  p.value.statMana = 200;
  p.value.statManaMax = 200;
  store.isModified = true;
  showToast(t('player.character.toastMana200'));
}

function getVersionFeatureSummary(v: number): string {
  if (v >= LATEST_RELOGIC_VERSION) return t('player.character.versionSummaryLatest', { gameVersion: LATEST_RELOGIC_GAME_VERSION });
  if (v >= 315) return t('player.character.versionSummary145');
  if (v >= 279) return t('player.character.versionSummary1449');
  if (v >= 262) return t('player.character.versionSummary144');
  if (v >= 248) return t('player.character.versionSummary1436');
  if (v >= 218) return t('player.character.versionSummary1405');
  if (v >= 194) return t('player.character.versionSummary1353');
  if (v >= 182) return t('player.character.versionSummary134');
  return t('player.character.versionSummaryFallback', { version: v });
}

function unlockAllPermanent() {
  if (!p.value) return;
  p.value.extraAccessory = true;
  p.value.unlockedBiomeTorches = true;
  p.value.usingBiomeTorches = true;
  p.value.ateArtisanBread = true;
  p.value.finishedDD2 = true;
  p.value.superCart = (p.value.superCart ?? 0) | 3;
  p.value.aegisCrystal = true;
  p.value.aegisFruit = true;
  p.value.arcaneCrystal = true;
  p.value.galaxyPearl = true;
  p.value.gummyWorm = true;
  p.value.ambrosia = true;
  store.isModified = true;
  showToast(t('player.character.toastUnlockAllPermanent'));
}

// ----------------- 十六进制与 RGB 颜色转换 -----------------
function rgbToHex(r: number, g: number, b: number) {
  const toHex = (n: number) => Math.max(0, Math.min(255, n || 0)).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

function hexToRgb(hex: string) {
  const clean = hex.replace('#', '').trim();
  const result = /^([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(clean);
  return result
    ? {
        r: parseInt(result[1], 16),
        g: parseInt(result[2], 16),
        b: parseInt(result[3], 16),
      }
    : null;
}

type ColorKey = 'hairColor' | 'skinColor' | 'eyeColor' | 'shirtColor' | 'underShirtColor' | 'pantsColor' | 'shoeColor';

const colorFields = computed<{ key: ColorKey; label: string }[]>(() => [
  { key: 'hairColor', label: t('player.character.colorHair') },
  { key: 'skinColor', label: t('player.character.colorSkin') },
  { key: 'eyeColor', label: t('player.character.colorEye') },
  { key: 'shirtColor', label: t('player.character.colorShirt') },
  { key: 'underShirtColor', label: t('player.character.colorUndershirt') },
  { key: 'pantsColor', label: t('player.character.colorPants') },
  { key: 'shoeColor', label: t('player.character.colorShoes') },
]);

function updateColorHex(key: ColorKey, hex: string) {
  if (!p.value) return;
  const rgb = hexToRgb(hex);
  if (rgb) {
    p.value[key].r = rgb.r;
    p.value[key].g = rgb.g;
    p.value[key].b = rgb.b;
    store.isModified = true;
  }
}

// ----------------- 发型调节助手 -----------------
function changeHair(delta: number) {
  if (!p.value) return;
  const next = Math.max(0, Math.min(HAIR_COUNT - 1, (p.value.hair || 0) + delta));
  p.value.hair = next;
  store.isModified = true;
}

function setHair(idx: number) {
  if (!p.value) return;
  p.value.hair = Math.max(0, Math.min(HAIR_COUNT - 1, idx));
  store.isModified = true;
}

// ----------------- 队伍预设 -----------------
const teamOptions = computed(() => [
  { val: 0, label: t('player.character.teamNone'), bg: 'rgb(var(--tf-ink-muted))', border: '#736B69' },
  { val: 1, label: t('player.character.teamRed'), bg: '#ef4444', border: '#dc2626' },
  { val: 2, label: t('player.character.teamGreen'), bg: '#22c55e', border: '#16a34a' },
  { val: 3, label: t('player.character.teamBlue'), bg: '#3b82f6', border: '#2563eb' },
  { val: 4, label: t('player.character.teamYellow'), bg: '#eab308', border: '#ca8a04' },
  { val: 5, label: t('player.character.teamPurple'), bg: '#a855f7', border: '#9333ea' },
]);

// ----------------- 常服体型款式 (skinVariant 0~11) -----------------
const skinVariants = computed(() => [
  { val: 0, label: t('player.character.skinClassic'), gender: 'male' },
  { val: 1, label: t('player.character.skinJacket'), gender: 'male' },
  { val: 2, label: t('player.character.skinCasual'), gender: 'male' },
  { val: 3, label: t('player.character.skinTee'), gender: 'male' },
  { val: 8, label: t('player.character.skinFitted'), gender: 'male' },
  { val: 10, label: t('player.character.skinBaggy'), gender: 'male' },
  { val: 4, label: t('player.character.skinClassic'), gender: 'female' },
  { val: 5, label: t('player.character.skinDress'), gender: 'female' },
  { val: 6, label: t('player.character.skinCasual'), gender: 'female' },
  { val: 7, label: t('player.character.skinTee'), gender: 'female' },
  { val: 9, label: t('player.character.skinFitted'), gender: 'female' },
  { val: 11, label: t('player.character.skinBaggy'), gender: 'female' },
]);

const currentGender = computed<'male' | 'female'>({
  get: () => {
    if (!p.value) return 'female';
    const isMale = [0, 1, 2, 3, 8, 10].includes(p.value.skinVariant ?? 0);
    return isMale ? 'male' : 'female';
  },
  set: (g: 'male' | 'female') => {
    if (!p.value) return;
    const isCurrentlyMale = [0, 1, 2, 3, 8, 10].includes(p.value.skinVariant ?? 0);
    if ((g === 'male' && !isCurrentlyMale) || (g === 'female' && isCurrentlyMale)) {
      const maleMap = [0, 1, 2, 3, 8, 10];
      const femaleMap = [4, 5, 6, 7, 9, 11];
      if (g === 'male') {
        const idx = femaleMap.indexOf(p.value.skinVariant);
        p.value.skinVariant = idx >= 0 ? maleMap[idx] : 0;
        p.value.male = true;
      } else {
        const idx = maleMap.indexOf(p.value.skinVariant);
        p.value.skinVariant = idx >= 0 ? femaleMap[idx] : 4;
        p.value.male = false;
      }
      store.isModified = true;
    }
  }
});

const currentGenderVariants = computed(() => {
  return skinVariants.value.filter(s => s.gender === currentGender.value);
});

// ----------------- 受击音效与语音 (1.4.6 原生字段) -----------------
function updateVoicePitch(val: number) {
  if (!p.value) return;
  p.value.voicePitch = Math.max(-1, Math.min(1, val));
  store.isModified = true;
}

// ----------------- 染发剂预设与弹窗 -----------------
export interface HairDyeOption {
  val: number;
  label: string;
  itemId: number;
}

const hairDyePresets = computed<HairDyeOption[]>(() => [
  { val: 0, label: t('player.character.hairDye0'), itemId: 1990 },
  { val: 1, label: t('player.character.hairDye1'), itemId: 1977 },
  { val: 2, label: t('player.character.hairDye2'), itemId: 1978 },
  { val: 3, label: t('player.character.hairDye3'), itemId: 1979 },
  { val: 4, label: t('player.character.hairDye4'), itemId: 1980 },
  { val: 5, label: t('player.character.hairDye5'), itemId: 1981 },
  { val: 6, label: t('player.character.hairDye6'), itemId: 1982 },
  { val: 7, label: t('player.character.hairDye7'), itemId: 1983 },
  { val: 8, label: t('player.character.hairDye8'), itemId: 1984 },
  { val: 9, label: t('player.character.hairDye9'), itemId: 1985 },
  { val: 10, label: t('player.character.hairDye10'), itemId: 1986 },
  { val: 11, label: t('player.character.hairDye11'), itemId: 2863 },
  { val: 12, label: t('player.character.hairDye12'), itemId: 3259 },
]);

const dyePickerOpen = ref(false);
const currentHairDyeItem = computed(() => {
  const val = p.value?.hairDye || 0;
  return hairDyePresets.value.find(d => d.val === val) || {
    val,
    label: t('player.character.hairDyeCustom', { id: val }),
    itemId: 1990,
  };
});

const shimmerItems = computed(() => [
  { key: 'aegisCrystal' as const, label: t('player.character.shimmerVital'), itemId: 5337 },
  { key: 'aegisFruit' as const, label: t('player.character.shimmerAegis'), itemId: 5338 },
  { key: 'arcaneCrystal' as const, label: t('player.character.shimmerArcane'), itemId: 5339 },
  { key: 'galaxyPearl' as const, label: t('player.character.shimmerGalaxy'), itemId: 5340 },
  { key: 'gummyWorm' as const, label: t('player.character.shimmerGummy'), itemId: 5341 },
  { key: 'ambrosia' as const, label: t('player.character.shimmerAmbrosia'), itemId: 5342 },
]);
</script>

<template>
  <div v-if="p" class="flex flex-col gap-3">
    <!-- 顶部子分类导航栏 (轻量化文字底线) -->
    <div ref="subTabBarRef" class="relative flex items-center gap-1 shadow-[inset_0_-1px_0_0_rgb(var(--tf-border))] overflow-x-auto overflow-y-hidden no-scrollbar">
      <SlidingIndicator :state="subTabIndicator" class="bg-primary" />
      <button
        v-for="tab in subTabs"
        :key="tab.id"
        :data-tab-active="subTabAttr(tab.id)"
        :class="[
          'relative flex items-center gap-1.5 px-3 py-2 text-xs whitespace-nowrap transition-colors duration-150 cursor-pointer border-b-2 rounded-t-lg',
          store.characterSubTab === tab.id
            ? ['text-info-foreground bg-card/80 font-semibold', subTabIndicator.fallback('border-primary', 'border-transparent')]
            : 'border-transparent text-muted-foreground font-semibold hover:text-foreground hover:bg-muted/40'
        ]"
        @click="store.characterSubTab = tab.id"
      >
        <span
          class="inline-block shrink-0 drop-shadow-[0_1px_1px_rgba(0,0,0,0.12)]"
          :style="getItemSpriteStyle(tab.itemId, 16)"
        ></span>
        <span>{{ tab.label }}</span>
      </button>
    </div>

    <div :key="store.characterSubTab" :class="subTabAnimClass">
    <!-- ===================================================================== -->
    <!-- 1. 基础属性 (名称, 版本, 模式, 血量/魔力, 队伍)                        -->
    <!-- ===================================================================== -->
    <Card v-if="store.characterSubTab === 'base'" class="bg-card border-border shadow-sm">
      <CardHeader class="p-3 pb-2">
        <CardTitle class="text-xs font-bold text-foreground flex items-center gap-1.5">
          <span :style="getItemSpriteStyle(29, 14)"></span>
          <span>{{ t('player.character.subTabBase') }}</span>
        </CardTitle>
      </CardHeader>
      <CardContent class="p-3 pt-0 flex flex-col gap-3">
        <!-- 分组 1：角色名称与游戏模式 -->
        <div class="p-3 rounded-xl bg-background border border-border/80 grid grid-cols-1 sm:grid-cols-2 gap-3">
          <!-- 角色名称 -->
          <div class="flex flex-col gap-1.5 min-w-0">
            <label class="text-xs font-semibold text-foreground">{{ t('player.character.name') }}</label>
            <Input
              v-model="p.name"
              type="text"
              class="h-8 text-xs bg-card border-border text-foreground"
              @input="store.isModified = true"
            />
          </div>

          <!-- 游戏模式 -->
          <div class="flex flex-col gap-1.5 min-w-0">
            <label class="text-xs font-semibold text-foreground">{{ t('player.character.difficulty') }}</label>
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              <button
                v-for="d in difficultyOptions"
                :key="d.val"
                :class="[
                  'py-1.5 px-1.5 min-w-0 truncate rounded-lg text-xs font-semibold border transition-all duration-150 cursor-pointer text-center',
                  p.difficulty === d.val
                    ? 'bg-info-soft text-info-foreground border-info-border font-bold shadow-2xs'
                    : 'bg-card text-foreground border-border hover:bg-muted'
                ]"
                :title="d.label"
                @click="p.difficulty = d.val; store.isModified = true"
              >
                {{ d.label }}
              </button>
            </div>
          </div>
        </div>

        <!-- 分组 2：生命与魔力设置 -->
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <!-- 生命值 -->
          <div class="p-3 rounded-xl bg-background border border-border/80 flex flex-col gap-2 min-w-0">
            <div class="flex flex-wrap items-center justify-between gap-1.5 text-xs font-bold text-foreground">
              <div class="flex items-center gap-1.5 min-w-0">
                <span class="shrink-0" :style="getItemSpriteStyle(29, 14)"></span>
                <span class="truncate">{{ t('player.character.health') }}</span>
              </div>
              <div class="flex items-center gap-1 flex-wrap">
                <Button
                  variant="outline"
                  size="xs"
                  class="h-6 text-[11px] px-2 border-border bg-card text-foreground hover:bg-secondary/60 whitespace-nowrap"
                  @click="setFullHealth"
                >
                  {{ t('player.character.health400') }}
                </Button>
                <Button
                  variant="secondary"
                  size="xs"
                  class="h-6 text-[11px] px-2 text-foreground bg-secondary/60 border border-highlight/50 hover:bg-secondary whitespace-nowrap"
                  @click="setMaxHealthGolden"
                >
                  {{ t('player.character.health500') }}
                </Button>
              </div>
            </div>
            <div class="flex flex-wrap items-center gap-2 text-xs">
              <span class="text-muted-foreground shrink-0">{{ t('player.character.currentColon') }}</span>
              <input
                v-model.number="p.statLife"
                type="number"
                class="w-16 h-7 text-center font-bold text-xs rounded-lg border border-border bg-card text-foreground outline-none"
                @input="store.isModified = true"
              />
              <span class="text-muted-foreground shrink-0 ml-1">{{ t('player.character.maxColon') }}</span>
              <input
                v-model.number="p.statLifeMax"
                type="number"
                class="w-16 h-7 text-center font-bold text-xs rounded-lg border border-border bg-card text-foreground outline-none"
                @input="store.isModified = true"
              />
            </div>
          </div>

          <!-- 魔力值 -->
          <div class="p-3 rounded-xl bg-background border border-border/80 flex flex-col gap-2 min-w-0">
            <div class="flex flex-wrap items-center justify-between gap-1.5 text-xs font-bold text-foreground">
              <div class="flex items-center gap-1.5 min-w-0">
                <span class="shrink-0" :style="getItemSpriteStyle(109, 14)"></span>
                <span class="truncate">{{ t('player.character.mana') }}</span>
              </div>
              <Button
                variant="outline"
                size="xs"
                class="h-6 text-[11px] px-2 border-border bg-card text-foreground hover:bg-secondary/60 whitespace-nowrap"
                @click="setFullMana"
              >
                {{ t('player.character.mana200') }}
              </Button>
            </div>
            <div class="flex flex-wrap items-center gap-2 text-xs">
              <span class="text-muted-foreground shrink-0">{{ t('player.character.currentColon') }}</span>
              <input
                v-model.number="p.statMana"
                type="number"
                class="w-16 h-7 text-center font-bold text-xs rounded-lg border border-border bg-card text-foreground outline-none"
                @input="store.isModified = true"
              />
              <span class="text-muted-foreground shrink-0 ml-1">{{ t('player.character.maxColon') }}</span>
              <input
                v-model.number="p.statManaMax"
                type="number"
                class="w-16 h-7 text-center font-bold text-xs rounded-lg border border-border bg-card text-foreground outline-none"
                @input="store.isModified = true"
              />
            </div>
          </div>
        </div>

        <!-- 分组 3：存档版本设置 -->
        <div class="p-3 rounded-xl bg-background border border-border/80 flex flex-col gap-2.5">
          <div class="flex flex-wrap items-center justify-between gap-1.5">
            <span class="text-xs font-semibold text-foreground flex items-center gap-1.5 min-w-0">
              <span class="shrink-0" :style="getItemSpriteStyle(5011, 14)"></span>
              <span class="truncate">{{ t('player.character.versionSectionTitle') }}</span>
            </span>
            <button
              v-if="store.targetEdition === 'relogic'"
              type="button"
              class="text-xs text-info-foreground hover:underline font-medium cursor-pointer shrink-0 whitespace-nowrap"
              @click="versionPanelOpen = !versionPanelOpen"
            >
              {{ versionPanelOpen ? t('player.character.versionCollapse') : t('player.character.versionExpand') }}
            </button>
          </div>

          <!-- 发行版 (国际版 vs 心动版) -->
          <div class="grid grid-cols-2 gap-1.5 sm:gap-2">
            <button
              v-for="ed in editionOptions"
              :key="ed.id"
              :class="[
                'p-2 rounded-lg text-xs border transition-all cursor-pointer text-left flex flex-col gap-0.5 min-w-0',
                store.targetEdition === ed.id
                  ? 'bg-info-soft text-info-foreground border-info-border font-bold shadow-2xs'
                  : 'bg-card text-foreground font-semibold border-border hover:bg-muted'
              ]"
              @click="setTargetEdition(ed.id)"
            >
              <span class="font-bold truncate text-xs">{{ ed.label }}</span>
              <span class="text-[11px] opacity-80 truncate">{{ ed.desc }}</span>
            </button>
          </div>

          <!-- 当前目标版本状态概览条 -->
          <div class="flex flex-col gap-1 px-2.5 py-2 rounded-lg bg-card border border-border text-xs">
            <div class="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2">
              <div class="flex items-center gap-1.5 shrink-0">
                <span class="text-xs font-bold text-muted-foreground">{{ t('player.character.protocolColon') }}</span>
                <input
                  v-if="store.targetEdition === 'relogic'"
                  :value="store.targetVersion"
                  type="number"
                  min="1"
                  class="w-14 h-6.5 text-center font-bold text-xs rounded-lg border border-border bg-background text-foreground outline-none"
                  @input="setTargetVersion(parseInt(($event.target as HTMLInputElement).value) || 1)"
                />
                <span
                  v-else
                  class="px-2 h-6.5 inline-flex items-center justify-center font-mono font-bold text-xs rounded-lg border border-border bg-background text-foreground"
                >
                  v{{ store.targetVersion }}
                </span>
              </div>
              <div class="flex items-center gap-2 min-w-0">
                <span class="font-bold text-info-foreground truncate text-xs">{{ currentVersionInfo.label }}</span>
                <span v-if="currentVersionDesc" class="text-[11px] text-muted-foreground truncate hidden sm:inline">
                  ({{ currentVersionDesc }})
                </span>
              </div>
            </div>
            <span class="text-[11px] text-muted-foreground truncate">
              {{
                store.targetEdition === 'xindong'
                  ? t('player.character.xindongAutoAlign', { gameVersion: currentVersionInfo.gameVersion })
                  : getVersionFeatureSummary(store.targetVersion)
              }}
            </span>
          </div>

          <!-- 展开后展示版本选择库 (仅国际服支持向后兼容历史版本) -->
          <div v-if="store.targetEdition === 'relogic' && versionPanelOpen" class="flex flex-col gap-2 pt-1 border-t border-border/60">
            <!-- 快速筛选与展示切换 -->
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="relative flex-1 min-w-[160px] sm:max-w-xs">
                <input
                  v-model="versionSearch"
                  type="text"
                  :placeholder="t('player.character.versionSearchPlaceholder')"
                  class="w-full h-7.5 text-xs rounded-lg border border-border bg-card text-foreground px-2.5 pr-7 outline-none focus:border-primary"
                />
                <button
                  v-if="versionSearch"
                  @click="versionSearch = ''"
                  class="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X class="w-3.5 h-3.5" />
                </button>
              </div>
              <button
                :class="[
                  'text-[11px] px-2.5 py-1 rounded-lg border font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0',
                  onlyShowLandmarks
                    ? 'bg-info-soft text-info-foreground border-info-border'
                    : 'bg-card text-foreground border-border hover:bg-muted'
                ]"
                @click="onlyShowLandmarks = !onlyShowLandmarks"
              >
                {{ onlyShowLandmarks ? t('player.character.versionLandmarks') : t('player.character.versionShowAll', { count: totalVersionsCount }) }}
              </button>
            </div>

            <!-- 分组版本按钮 -->
            <div class="flex flex-col gap-2 pt-1 max-h-60 overflow-y-auto">
              <div
                v-for="grp in filteredVersionGroups"
                :key="grp.group"
                class="flex flex-col gap-1 text-xs"
              >
                <div class="flex items-center justify-between gap-2 text-[11px] font-bold text-foreground">
                  <span class="flex items-center gap-1 shrink-0">
                    <span class="w-1.5 h-1.5 rounded-full bg-primary"></span>
                    <span>{{ grp.group }}</span>
                    <span class="text-[10px] text-muted-foreground font-normal">{{ t('player.character.versionGroupCount', { count: grp.versions.length }) }}</span>
                  </span>
                  <span class="text-[10px] font-normal text-muted-foreground truncate hidden sm:inline">{{ grp.localizedDesc }}</span>
                </div>
                <div class="flex flex-wrap gap-1.5">
                  <button
                    v-for="v in grp.versions"
                    :key="v.gameVersion + '-' + v.version"
                    :class="[
                      'px-2 py-1 rounded-lg text-[11px] font-semibold border transition-all cursor-pointer flex items-center gap-1',
                      store.targetVersion === v.version
                        ? 'bg-info-soft text-info-foreground border-info-border font-bold shadow-2xs'
                        : v.highlight
                          ? 'bg-secondary/65 text-foreground border-highlight/70 hover:bg-secondary'
                          : 'bg-card text-foreground border-border hover:bg-muted'
                    ]"
                    @click="setTargetVersion(v.version)"
                    :title="v.localizedDesc ? t('player.character.versionProtocolTitle', { desc: v.localizedDesc, version: v.version }) : t('player.character.versionProtocolTitlePlain', { version: v.version })"
                  >
                    <span>{{ v.gameVersion }}</span>
                    <span class="text-[9px] opacity-75 font-mono">v{{ v.version }}</span>
                  </button>
                </div>
              </div>
              <div v-if="filteredVersionGroups.length === 0" class="text-xs text-muted-foreground text-center py-4 bg-card rounded-lg border border-dashed border-border">
                {{ t('player.character.versionNoMatch', { query: versionSearch }) }}
              </div>
            </div>
          </div>
        </div>

        <!-- 分组 4：队伍选择 (PVP / 多人联机组队) -->
        <div class="p-3 rounded-xl bg-background border border-border/80 flex flex-col gap-2">
          <label class="text-xs font-semibold text-foreground">{{ t('player.character.teamTitle') }}</label>
          <div class="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
            <button
              v-for="team in teamOptions"
              :key="team.val"
              :class="[
                'py-1.5 px-1.5 rounded-lg text-xs font-semibold border transition-all cursor-pointer flex items-center justify-center gap-1.5 min-w-0',
                (p.team || 0) === team.val
                  ? 'bg-info-soft text-info-foreground border-info-border font-bold shadow-2xs'
                  : 'bg-card text-foreground border-border hover:bg-muted'
              ]"
              @click="p.team = team.val; store.isModified = true"
            >
              <span
                class="w-2.5 h-2.5 rounded-full shrink-0 shadow-2xs"
                :style="{ backgroundColor: team.bg, borderColor: team.border, borderWidth: '1px' }"
              ></span>
              <span class="truncate">{{ team.label }}</span>
            </button>
          </div>
        </div>
      </CardContent>
    </Card>

    <!-- ===================================================================== -->
    <!-- 2. 外观设置 (外观预览, 发型, 常服款式, 染发剂, 颜色配色)               -->
    <!-- ===================================================================== -->
    <Card v-if="store.characterSubTab === 'appearance'" class="bg-card border-border shadow-sm">
      <CardHeader class="p-3 pb-2">
        <CardTitle class="text-xs font-bold text-foreground flex items-center gap-1.5">
          <span :style="getItemSpriteStyle(239, 14)"></span>
          <span>{{ t('player.character.subTabAppearance') }}</span>
        </CardTitle>
      </CardHeader>
      <CardContent class="p-3 pt-0 flex flex-col gap-3">
        <!-- 桌面端两栏布局: 角色全身纸娃娃 与 发型/染发剂配置左右并排 -->
        <div class="grid grid-cols-1 md:grid-cols-2 gap-3 items-stretch">
          <!-- 角色全身实时外貌与装备渲染纸娃娃 -->
          <CharacterAvatar />

          <!-- 发型预览与染发/声线/音调 (4层紧凑精密面板，与左侧纸娃娃严格等高) -->
          <div class="p-3 rounded-xl bg-background border border-border flex flex-col justify-between gap-2 shadow-2xs overflow-hidden">
            <!-- 1. 发型 -->
            <div class="flex flex-wrap items-center justify-between gap-2 min-w-0">
              <div class="flex items-center gap-2 shrink-0">
                <div class="w-9 h-9 rounded-lg bg-muted border border-border flex items-center justify-center shrink-0 shadow-xs">
                  <div :style="getHairSpriteStyle(p.hair, 32)"></div>
                </div>
                <div class="flex flex-col shrink-0">
                  <span class="text-xs font-bold text-foreground leading-tight">{{ t('player.character.hair') }}</span>
                  <span class="text-[11px] font-mono font-bold text-primary leading-tight">#{{ p.hair }}</span>
                </div>
              </div>

              <!-- 步进调节与图鉴展开 -->
              <div class="flex items-center gap-1 shrink-0">
                <Button
                  variant="outline"
                  size="xs"
                  class="h-6 w-6 p-0 text-xs font-bold border-border text-foreground hover:bg-secondary/60"
                  @click="changeHair(-1)"
                  :disabled="p.hair <= 0"
                  :title="t('player.character.hairPrev')"
                >
                  ‹
                </Button>
                <input
                  v-model.number="p.hair"
                  type="number"
                  min="0"
                  max="227"
                  class="w-11 h-6 text-center font-bold text-xs rounded border border-border bg-card text-foreground outline-none"
                  @input="store.isModified = true"
                />
                <Button
                  variant="outline"
                  size="xs"
                  class="h-6 w-6 p-0 text-xs font-bold border-border text-foreground hover:bg-secondary/60"
                  @click="changeHair(1)"
                  :disabled="p.hair >= HAIR_COUNT - 1"
                  :title="t('player.character.hairNext')"
                >
                  ›
                </Button>
                <Button
                  :variant="hairPickerOpen ? 'default' : 'secondary'"
                  size="xs"
                  class="h-6 text-xs font-semibold px-2 ml-0.5"
                  :class="hairPickerOpen ? 'bg-info-soft text-info-foreground border border-info-border' : 'bg-secondary/50 text-foreground hover:bg-secondary'"
                  @click="hairPickerOpen = !hairPickerOpen"
                >
                  {{ hairPickerOpen ? t('player.common.collapse') : t('player.character.hairGallery') }}
                </Button>
              </div>
            </div>

            <!-- 分割线 -->
            <div class="border-t border-border/70"></div>

            <!-- 2. 染发剂效果 -->
            <div class="flex flex-wrap items-center justify-between gap-2 min-w-0">
              <label class="text-xs font-semibold text-foreground shrink-0">{{ t('player.character.hairDye') }}</label>
              <div class="flex items-center gap-1.5 min-w-0">
                <button
                  class="flex items-center gap-1.5 h-6.5 px-2 rounded-lg border border-border bg-card hover:bg-muted transition-colors cursor-pointer text-xs font-semibold text-foreground shadow-2xs max-w-[170px] truncate"
                  @click="dyePickerOpen = true"
                >
                  <span class="shrink-0" :style="getItemSpriteStyle(currentHairDyeItem.itemId, 16)"></span>
                  <span class="truncate">{{ currentHairDyeItem.label }}</span>
                  <span class="text-[10px] font-mono text-muted-foreground shrink-0">#{{ p.hairDye }}</span>
                </button>
                <input
                  v-model.number="p.hairDye"
                  type="number"
                  min="0"
                  max="64"
                  class="w-10 h-6.5 text-center font-bold text-xs rounded-lg border border-border bg-card text-foreground outline-none shrink-0"
                  @input="store.isModified = true"
                />
              </div>
            </div>

            <!-- 分割线 -->
            <div class="border-t border-border/70"></div>

            <!-- 3. 受击声线 -->
            <div class="flex flex-wrap items-center justify-between gap-2 min-w-0">
              <span class="text-xs font-semibold text-foreground shrink-0">{{ t('player.character.hurtVoice') }}</span>
              <div class="flex items-center gap-1.5 shrink-0">
                <div class="flex items-center rounded-lg bg-muted p-0.5 border border-border">
                  <button
                    :class="[
                      'px-2 py-0.5 text-xs font-bold rounded-md transition-all cursor-pointer border',
                      (p.voiceVariant ?? 0) === 0
                        ? 'bg-info-soft text-info-foreground border-info-border shadow-2xs'
                        : 'border-transparent text-muted-foreground hover:text-foreground'
                    ]"
                    @click="p.voiceVariant = 0; store.isModified = true"
                  >
                    {{ t('player.character.voiceMale') }}
                  </button>
                  <button
                    :class="[
                      'px-2 py-0.5 text-xs font-bold rounded-md transition-all cursor-pointer border',
                      p.voiceVariant === 1
                        ? 'bg-info-soft text-info-foreground border-info-border shadow-2xs'
                        : 'border-transparent text-muted-foreground hover:text-foreground'
                    ]"
                    @click="p.voiceVariant = 1; store.isModified = true"
                  >
                    {{ t('player.character.voiceFemale') }}
                  </button>
                  <button
                    :class="[
                      'px-2 py-0.5 text-xs font-bold rounded-md transition-all cursor-pointer border',
                      (p.voiceVariant ?? 0) > 1
                        ? 'bg-info-soft text-info-foreground border-info-border shadow-2xs'
                        : 'border-transparent text-muted-foreground hover:text-foreground'
                    ]"
                    @click="if ((p.voiceVariant ?? 0) <= 1) { p.voiceVariant = 2; } store.isModified = true"
                  >
                    {{ t('player.character.voiceCustom') }}
                  </button>
                </div>
                <input
                  v-model.number="p.voiceVariant"
                  type="number"
                  min="0"
                  max="255"
                  class="w-10 h-6 text-center font-bold font-mono text-xs rounded border border-border bg-card text-foreground outline-none"
                  :title="t('player.character.voiceIdTitle')"
                  @input="store.isModified = true"
                />
              </div>
            </div>

            <!-- 分割线 -->
            <div class="border-t border-border/70"></div>

            <!-- 4. 音调微调 (步进按钮防误触) -->
            <div class="flex flex-wrap items-center justify-between gap-2 min-w-0">
              <span class="text-xs font-semibold text-foreground shrink-0">{{ t('player.character.voicePitch') }}</span>
              <div class="flex items-center gap-1 shrink-0">
                <Button
                  variant="outline"
                  size="xs"
                  class="h-6 w-6 p-0 text-xs font-bold border-border bg-card text-foreground hover:bg-secondary/60"
                  :disabled="(p.voicePitch ?? 0) <= -1"
                  :title="t('player.character.pitchLower')"
                  @click="updateVoicePitch(Number(((p.voicePitch ?? 0) - 0.1).toFixed(2)))"
                >
                  −
                </Button>
                <input
                  type="number"
                  min="-1"
                  max="1"
                  step="0.05"
                  :value="Number((p.voicePitch ?? 0).toFixed(2))"
                  class="w-14 h-6 text-center font-mono font-bold text-xs rounded-lg border border-border bg-card text-info-foreground outline-none"
                  :title="t('player.character.pitchRangeTitle')"
                  @change="updateVoicePitch(parseFloat(($event.target as HTMLInputElement).value) || 0)"
                />
                <Button
                  variant="outline"
                  size="xs"
                  class="h-6 w-6 p-0 text-xs font-bold border-border bg-card text-foreground hover:bg-secondary/60"
                  :disabled="(p.voicePitch ?? 0) >= 1"
                  :title="t('player.character.pitchRaise')"
                  @click="updateVoicePitch(Number(((p.voicePitch ?? 0) + 0.1).toFixed(2)))"
                >
                  +
                </Button>
                <button
                  type="button"
                  class="text-[10px] px-1.5 py-0.5 rounded-md border border-border bg-card text-muted-foreground hover:text-foreground shrink-0 cursor-pointer font-medium ml-0.5"
                  @click="updateVoicePitch(0)"
                  :title="t('player.character.pitchResetTitle')"
                >
                  {{ t('player.common.reset') }}
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- 全部发型可视化预览展开网格 (折叠) -->
        <div
          v-if="hairPickerOpen"
          class="p-2.5 rounded-xl bg-background border border-border flex flex-col gap-2 transition-all max-h-72 overflow-y-auto"
        >
          <div class="grid grid-cols-6 sm:grid-cols-10 md:grid-cols-12 gap-1.5">
            <button
              v-for="hIdx in HAIR_COUNT"
              :key="hIdx - 1"
              :class="[
                'p-1 rounded-lg border transition-all cursor-pointer flex flex-col items-center justify-center gap-0.5',
                p.hair === (hIdx - 1)
                  ? 'bg-info-soft border-primary ring-1 ring-primary shadow-2xs'
                  : 'bg-card border-border hover:bg-muted'
              ]"
              @click="setHair(hIdx - 1)"
              :title="t('player.character.hairTitle', { id: hIdx - 1 })"
            >
              <div :style="getHairSpriteStyle(hIdx - 1, 32)"></div>
              <span class="text-[9px] font-mono font-semibold opacity-75">#{{ hIdx - 1 }}</span>
            </button>
          </div>
        </div>

        <!-- 常服体型款式 (按性别折叠，仅渲染 6 款式) -->
        <div class="p-3 rounded-xl bg-background border border-border/80 flex flex-col gap-2">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2 min-w-0">
              <label class="text-xs font-semibold text-foreground shrink-0">{{ t('player.character.outfitTitle') }}</label>
              <span class="text-[11px] font-mono text-info-foreground truncate">
                #{{ p.skinVariant }} ({{ skinVariants.find(s => s.val === p?.skinVariant)?.label || t('player.character.voiceCustom') }})
              </span>
            </div>
            <!-- 性别切换分段按钮 -->
            <div class="flex items-center rounded-lg bg-muted p-0.5 border border-border shrink-0">
              <button
                :class="[
                  'px-2.5 py-0.5 text-xs font-bold rounded-md transition-all cursor-pointer border',
                  currentGender === 'male'
                    ? 'bg-info-soft text-info-foreground border-info-border shadow-2xs'
                    : 'border-transparent text-muted-foreground hover:text-foreground'
                ]"
                @click="currentGender = 'male'"
              >
                {{ t('player.character.genderMale') }}
              </button>
              <button
                :class="[
                  'px-2.5 py-0.5 text-xs font-bold rounded-md transition-all cursor-pointer border',
                  currentGender === 'female'
                    ? 'bg-info-soft text-info-foreground border-info-border shadow-2xs'
                    : 'border-transparent text-muted-foreground hover:text-foreground'
                ]"
                @click="currentGender = 'female'"
              >
                {{ t('player.character.genderFemale') }}
              </button>
            </div>
          </div>
          <!-- 6 款式两行紧凑排布 -->
          <div class="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
            <button
              v-for="sv in currentGenderVariants"
              :key="sv.val"
              :class="[
                'py-1.5 px-2 rounded-lg text-xs font-semibold border transition-all cursor-pointer text-center flex flex-col items-center justify-center min-w-0',
                p.skinVariant === sv.val
                  ? 'bg-info-soft text-info-foreground border-info-border font-bold shadow-2xs'
                  : 'bg-card text-foreground border-border hover:bg-muted'
              ]"
              @click="p.skinVariant = sv.val; store.isModified = true"
            >
              <span class="truncate max-w-full">{{ sv.label }}</span>
            </button>
          </div>
        </div>

        <!-- 角色外观配色 (紧凑微缩色块卡片，确保标题清晰与零溢出) -->
        <div class="p-3 rounded-xl bg-background border border-border/80 flex flex-col gap-2">
          <div class="flex items-center justify-between text-xs text-muted-foreground">
            <span class="font-semibold text-foreground">{{ t('player.character.colorsTitle') }}</span>
          </div>
          <div class="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-1.5 sm:gap-2">
            <div
              v-for="field in colorFields"
              :key="field.key"
              class="p-1.5 sm:p-2 rounded-xl bg-card border border-border flex flex-col gap-1.5 shadow-2xs min-w-0"
            >
              <!-- 顶部：分类名称 + 取色器色块 -->
              <div class="flex items-center justify-between gap-1 min-w-0">
                <span class="text-xs font-bold text-foreground truncate">{{ field.label }}</span>
                <div
                  class="relative w-5 h-5 rounded-md border border-border shrink-0 overflow-hidden cursor-pointer shadow-2xs transition-transform active:scale-95"
                  :style="{ backgroundColor: rgbToHex(p[field.key].r, p[field.key].g, p[field.key].b) }"
                  :title="t('player.character.colorPickTitle', { label: field.label })"
                >
                  <input
                    type="color"
                    :value="rgbToHex(p[field.key].r, p[field.key].g, p[field.key].b)"
                    class="absolute -inset-2 w-10 h-10 cursor-pointer bg-transparent border-none p-0 opacity-0"
                    @input="updateColorHex(field.key, ($event.target as HTMLInputElement).value)"
                  />
                </div>
              </div>

              <!-- 底部：16进制颜色输入框 -->
              <input
                type="text"
                maxlength="7"
                :value="rgbToHex(p[field.key].r, p[field.key].g, p[field.key].b)"
                class="w-full h-5.5 text-center font-mono text-[10px] font-bold rounded-md border border-border bg-card text-foreground outline-none uppercase focus:border-primary shadow-2xs"
                @change="updateColorHex(field.key, ($event.target as HTMLInputElement).value)"
              />
            </div>
          </div>
        </div>
      </CardContent>
    </Card>

    <!-- ===================================================================== -->
    <!-- 3. 永久物品 (恶魔之心, 火把神, 工匠面包, 撒旦军团, 6款微光)            -->
    <!-- ===================================================================== -->
    <Card v-if="store.characterSubTab === 'permanent'" class="bg-card border-border shadow-sm">
      <CardHeader class="p-3 pb-2 flex flex-row items-center justify-between gap-2">
        <CardTitle class="text-xs font-bold text-foreground flex items-center gap-1.5 min-w-0">
          <span class="shrink-0" :style="getItemSpriteStyle(5337, 14)"></span>
          <span class="truncate">{{ t('player.character.permanentTitle') }}</span>
        </CardTitle>
        <div class="flex items-center gap-2 shrink-0">
          <Button
            variant="secondary"
            size="xs"
            class="h-6 text-xs text-primary bg-secondary/40 hover:bg-secondary font-semibold"
            @click="unlockAllPermanent"
          >
            {{ t('player.character.unlockAllBtn') }}
          </Button>
          <button
            class="text-xs text-muted-foreground hover:text-foreground cursor-pointer"
            @click="permanentPanelOpen = !permanentPanelOpen"
          >
            {{ permanentPanelOpen ? t('player.common.collapse') : t('player.common.expand') }}
          </button>
        </div>
      </CardHeader>
      <CardContent v-if="permanentPanelOpen" class="p-3 pt-0 flex flex-col gap-3">
        <!-- 分组 1：常规永久能力 -->
        <div class="p-3 rounded-xl bg-background border border-border/80 flex flex-col gap-2">
          <span class="text-[11px] font-bold text-muted-foreground">{{ t('player.character.permanentRegular') }}</span>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div class="flex items-center justify-between gap-2 p-2 rounded-lg bg-card border border-border text-xs">
              <span class="font-medium text-foreground flex items-center gap-1.5 min-w-0">
                <span class="shrink-0" :style="getItemSpriteStyle(3335, 14)"></span>
                <span class="truncate">{{ t('player.character.demonHeart') }}</span>
              </span>
              <Switch
                class="shrink-0"
                :checked="p.extraAccessory"
                @update:checked="(val: boolean) => { if (p) { p.extraAccessory = val; store.isModified = true; } }"
              />
            </div>

            <div class="flex items-center justify-between gap-2 p-2 rounded-lg bg-card border border-border text-xs">
              <span class="font-medium text-foreground flex items-center gap-1.5 min-w-0">
                <span class="shrink-0" :style="getItemSpriteStyle(5043, 14)"></span>
                <span class="truncate">{{ t('player.character.torchGod') }}</span>
              </span>
              <Switch
                class="shrink-0"
                :checked="p.unlockedBiomeTorches"
                @update:checked="(val: boolean) => { if (p) { p.unlockedBiomeTorches = val; store.isModified = true; } }"
              />
            </div>

            <div class="flex items-center justify-between gap-2 p-2 rounded-lg bg-card border border-border text-xs">
              <span class="font-medium text-foreground flex items-center gap-1.5 min-w-0">
                <span class="shrink-0" :style="getItemSpriteStyle(5326, 14)"></span>
                <span class="truncate">{{ t('player.character.artisanLoaf') }}</span>
              </span>
              <Switch
                class="shrink-0"
                :checked="p.ateArtisanBread"
                @update:checked="(val: boolean) => { if (p) { p.ateArtisanBread = val; store.isModified = true; } }"
              />
            </div>

            <div class="flex items-center justify-between gap-2 p-2 rounded-lg bg-card border border-border text-xs">
              <span class="font-medium text-foreground flex items-center gap-1.5 min-w-0">
                <span class="shrink-0" :style="getItemSpriteStyle(3813, 14)"></span>
                <span class="truncate">{{ t('player.character.dd2Cleared') }}</span>
              </span>
              <Switch
                class="shrink-0"
                :checked="p.finishedDD2"
                @update:checked="(val: boolean) => { if (p) { p.finishedDD2 = val; store.isModified = true; } }"
              />
            </div>

            <div class="flex items-center justify-between gap-2 p-2 rounded-lg bg-card border border-border text-xs sm:col-span-2">
              <span class="font-medium text-foreground flex items-center gap-1.5 min-w-0">
                <span class="shrink-0" :style="getItemSpriteStyle(5289, 14)"></span>
                <span class="truncate">{{ t('player.character.minecartUpgrade') }}</span>
              </span>
              <Switch
                class="shrink-0"
                :checked="((p.superCart ?? 0) & 1) !== 0"
                @update:checked="(val: boolean) => { if (p) { p.superCart = val ? ((p.superCart ?? 0) | 1) : ((p.superCart ?? 0) & ~1); store.isModified = true; } }"
              />
            </div>
          </div>
        </div>

        <!-- 分组 2：6 个微光永久升级 -->
        <div class="p-3 rounded-xl bg-secondary/20 border border-highlight/40 flex flex-col gap-2">
          <span class="text-[11px] font-bold text-muted-foreground">{{ t('player.character.shimmerTitle') }}</span>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div
              v-for="s in shimmerItems"
              :key="s.key"
              class="flex items-center justify-between gap-2 p-2 rounded-lg bg-card border border-border text-xs"
            >
              <span class="font-medium text-foreground flex items-center gap-1.5 min-w-0">
                <span class="shrink-0" :style="getItemSpriteStyle(s.itemId, 14)"></span>
                <span class="truncate">{{ s.label }}</span>
              </span>
              <Switch
                class="shrink-0"
                :checked="p[s.key]"
                @update:checked="(val: boolean) => { if (p) { p[s.key] = val; store.isModified = true; } }"
              />
            </div>
          </div>
        </div>
      </CardContent>
    </Card>

    <!-- 4. 档案与开关 (游玩统计、矿车/虚空袋、出生点、信息/建筑开关) -->
    <CharacterArchivePanel v-if="store.characterSubTab === 'archive'" />
    </div>

    <!-- 染发剂选择弹窗 -->
    <AppModal
      :open="dyePickerOpen"
      :title="t('player.character.hairDyeModalTitle')"
      max-width-class="max-w-md"
      panel-class="max-h-[80dvh]"
      body-class="p-2.5 overflow-y-auto overscroll-contain grid grid-cols-2 sm:grid-cols-3 gap-1.5 content-start"
      z-index-class="z-[70]"
      @close="dyePickerOpen = false"
    >
      <template #icon>
        <span :style="getItemSpriteStyle(1990, 16)"></span>
      </template>

      <button
        v-for="d in hairDyePresets"
        :key="d.val"
        :class="[
          'p-1.5 rounded-lg border text-left flex items-center gap-1.5 transition-all cursor-pointer',
          p.hairDye === d.val
            ? 'bg-info-soft text-info-foreground border-info-border shadow-2xs'
            : 'bg-background text-foreground border-border hover:bg-muted'
        ]"
        @click="p.hairDye = d.val; store.isModified = true; dyePickerOpen = false"
      >
        <div class="w-6 h-6 rounded-md bg-card border border-border flex items-center justify-center shrink-0">
          <div
            :style="getItemSpriteStyle(d.itemId, 16)"
          ></div>
        </div>
        <div class="flex items-center justify-between min-w-0 flex-1 gap-1">
          <span class="text-xs font-bold truncate">{{ d.label }}</span>
          <span class="text-[10px] font-mono opacity-70 shrink-0">#{{ d.val }}</span>
        </div>
      </button>
    </AppModal>
  </div>
</template>
