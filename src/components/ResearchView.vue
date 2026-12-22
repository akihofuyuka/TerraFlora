<script setup lang="ts">
import { ref, computed } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  store,
  showToast,
  addItemToFirstEmpty,
  type MinItem,
} from '@/store';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { getItemSpriteStyle } from '@/utils/sprite';
import { getItemCategoryLabel } from '@/utils/itemUi';

const { t } = useI18n();
const p = computed(() => store.player);
const isJourney = computed(() => p.value?.difficulty === 3);
const powersPanelOpen = ref(true);

function setJourney() {
  if (p.value) {
    p.value.difficulty = 3;
    store.isModified = true;
    showToast(t('player.research.toastJourneySet'));
  }
}

function getNeededCount(item: MinItem): number {
  return item.sacrifice ?? 1;
}

// ----------------- 旅途研究解锁数据逻辑 -----------------
const unlockedKeyMap = computed(() => {
  const m = new Map<string, number>();
  if (!p.value?.creativeUnlocks) return m;
  for (const u of p.value.creativeUnlocks) {
    m.set(u.k, u.v);
  }
  return m;
});

const totalItemsCount = computed(() => store.itemsList.length);

const researchedCount = computed(() => {
  if (!p.value?.creativeUnlocks) return 0;
  const m = unlockedKeyMap.value;
  let fullCount = 0;
  for (const it of store.itemsList) {
    const k = store.itemKeysMap.get(it.id);
    if (!k) continue;
    const v = m.get(k) || 0;
    if (v >= getNeededCount(it)) fullCount++;
  }
  return fullCount;
});

const progressPercent = computed(() => {
  if (!totalItemsCount.value) return 0;
  return Math.min(100, Math.round((researchedCount.value / totalItemsCount.value) * 100));
});

function unlockAll() {
  if (!p.value) return;
  const unlocks: { k: string; v: number }[] = [];
  for (const it of store.itemsList) {
    const key = store.itemKeysMap.get(it.id);
    if (it.id > 0 && key && key !== 'None') {
      const needed = getNeededCount(it);
      unlocks.push({ k: key, v: Math.max(needed, 999) });
    }
  }
  p.value.creativeUnlocks = unlocks;
  store.isModified = true;
  showToast(t('player.research.toastUnlockedAll', { count: unlocks.length }));
}

function clearAll() {
  if (!p.value) return;
  p.value.creativeUnlocks = [];
  store.isModified = true;
  showToast(t('player.research.toastClearedAll'));
}

// 指定物品已献祭研究数量
function setItemSacrificeCount(item: MinItem, count: number) {
  if (!p.value) return;
  const key = store.itemKeysMap.get(item.id);
  if (!key) return;

  if (!p.value.creativeUnlocks) p.value.creativeUnlocks = [];
  const validCount = Math.max(0, count || 0);
  const idx = p.value.creativeUnlocks.findIndex(u => u.k === key);

  if (validCount <= 0) {
    if (idx !== -1) p.value.creativeUnlocks.splice(idx, 1);
  } else {
    if (idx !== -1) {
      p.value.creativeUnlocks[idx].v = validCount;
    } else {
      p.value.creativeUnlocks.push({ k: key, v: validCount });
    }
  }
  store.isModified = true;
}

// 一键直接解锁单件物品
function unlockItemDirectly(item: MinItem) {
  const needed = getNeededCount(item);
  setItemSacrificeCount(item, Math.max(needed, 999));
  showToast(t('player.research.toastItemUnlocked', { name: item.name, needed }));
}

// 重置单件物品
function resetItemResearch(item: MinItem) {
  setItemSacrificeCount(item, 0);
  showToast(t('player.research.toastItemReset', { name: item.name }));
}

function handleTakeToInventory(item: MinItem) {
  addItemToFirstEmpty(item.id);
}

// ----------------- 旅途专属特权 (Creative Powers) -----------------
const godMode = computed({
  get: () => {
    const cp = p.value?.creativePowers?.find(x => x.id === 5);
    return cp ? !!cp.val : false;
  },
  set: (val: boolean) => {
    if (!p.value) return;
    if (!p.value.creativePowers) p.value.creativePowers = [];
    let cp = p.value.creativePowers.find(x => x.id === 5);
    if (!cp) {
      p.value.creativePowers.push({ id: 5, type: 'bool', val });
    } else {
      cp.val = val;
    }
    store.isModified = true;
    showToast(val ? t('player.research.toastGodModeOn') : t('player.research.toastGodModeOff'));
  }
});

const placementRange = computed({
  get: () => {
    const cp = p.value?.creativePowers?.find(x => x.id === 11);
    return cp ? !!cp.val : false;
  },
  set: (val: boolean) => {
    if (!p.value) return;
    if (!p.value.creativePowers) p.value.creativePowers = [];
    let cp = p.value.creativePowers.find(x => x.id === 11);
    if (!cp) {
      p.value.creativePowers.push({ id: 11, type: 'bool', val });
    } else {
      cp.val = val;
    }
    store.isModified = true;
    showToast(val ? t('player.research.toastRangeOn') : t('player.research.toastRangeOff'));
  }
});

const spawnRate = computed({
  get: () => {
    const cp = p.value?.creativePowers?.find(x => x.id === 14);
    return cp ? Number(cp.val) : 1.0;
  },
  set: (val: number) => {
    if (!p.value) return;
    if (!p.value.creativePowers) p.value.creativePowers = [];
    let cp = p.value.creativePowers.find(x => x.id === 14);
    if (!cp) {
      p.value.creativePowers.push({ id: 14, type: 'float', val });
    } else {
      cp.val = val;
    }
    store.isModified = true;
  }
});

// ----------------- 虚拟列表与物品筛选 -----------------
const searchQuery = ref('');
const selectedCat = ref('all');
const filterStatus = ref<'all' | 'unlocked' | 'progress' | 'locked'>('all');
const scrollTop = ref(0);
const containerHeight = ref(480);
const ROW_HEIGHT = 58;
const BUFFER = 6;

const categories = computed(() => [
  { id: 'all', label: t('player.itemCat.all') },
  { id: 'weapon', label: t('player.itemCat.weapon') },
  { id: 'armor', label: t('player.itemCat.armor') },
  { id: 'accessory', label: t('player.itemCat.accessory') },
  { id: 'tool', label: t('player.itemCat.tool') },
  { id: 'consumable', label: t('player.itemCat.consumable') },
  { id: 'block', label: t('player.itemCat.block') },
  { id: 'misc', label: t('player.itemCat.misc') },
]);

const statusOptions = computed(() => [
  { id: 'all' as const, label: t('player.research.statusAll') },
  { id: 'unlocked' as const, label: t('player.research.statusUnlocked') },
  { id: 'progress' as const, label: t('player.research.statusProgress') },
  { id: 'locked' as const, label: t('player.research.statusLocked') },
]);

const spawnRatePresets = computed(() => [
  { val: 0.0, label: t('player.research.spawnRateZero') },
  { val: 0.5, label: '0.5x' },
  { val: 1.0, label: t('player.research.spawnRateDefault') },
  { val: 2.0, label: '2.0x' },
  { val: 5.0, label: '5.0x' },
  { val: 10.0, label: t('player.research.spawnRateMax') },
]);

const filteredItems = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();
  const qNoSpace = q.replace(/[\s_\-\.]+/g, '');
  const qZhAlias = q.replace(/分型/g, '分形');
  const isPureNum = /^\d+$/.test(q);
  const qNum = isPureNum ? parseInt(q, 10) : null;
  const cat = selectedCat.value;
  const status = filterStatus.value;
  const unlockedMap = unlockedKeyMap.value;
  const keysMap = store.itemKeysMap;

  const list = store.itemsList.filter((it) => {
    if (cat !== 'all' && it.cat !== cat) return false;
    const key = keysMap.get(it.id);
    const count = key ? (unlockedMap.get(key) || 0) : 0;
    const needed = getNeededCount(it);
    const isUnlocked = count >= needed;
    const isProgress = count > 0 && count < needed;

    if (status === 'unlocked' && !isUnlocked) return false;
    if (status === 'progress' && !isProgress) return false;
    if (status === 'locked' && (isUnlocked || isProgress)) return false;

    if (!q) return true;
    const enLower = it.en.toLowerCase();
    const enNoSpace = enLower.replace(/[\s_\-\.]+/g, '');

    return (
      it.name.toLowerCase().includes(q) ||
      it.name.includes(qZhAlias) ||
      Boolean(it.zh && (it.zh.toLowerCase().includes(q) || it.zh.includes(qZhAlias))) ||
      it.py.includes(qNoSpace) ||
      it.pys.includes(qNoSpace) ||
      enLower.includes(q) ||
      enNoSpace.includes(qNoSpace) ||
      (isPureNum && it.id.toString().includes(q))
    );
  });

  if (!q) return list;

  if (isPureNum && qNum !== null) {
    return list.slice().sort((a, b) => {
      const aExact = a.id === qNum;
      const bExact = b.id === qNum;
      if (aExact && !bExact) return -1;
      if (!aExact && bExact) return 1;
      const aStarts = a.id.toString().startsWith(q);
      const bStarts = b.id.toString().startsWith(q);
      if (aStarts && !bStarts) return -1;
      if (!aStarts && bStarts) return 1;
      return a.id - b.id;
    });
  }

  return list;
});

const totalHeight = computed(() => filteredItems.value.length * ROW_HEIGHT);

const startIndex = computed(() => {
  return Math.max(0, Math.floor(scrollTop.value / ROW_HEIGHT) - BUFFER);
});

const endIndex = computed(() => {
  const visibleCount = Math.ceil(containerHeight.value / ROW_HEIGHT);
  return Math.min(filteredItems.value.length, startIndex.value + visibleCount + BUFFER * 2);
});

const visibleItems = computed(() => {
  const unlockedMap = unlockedKeyMap.value;
  const keysMap = store.itemKeysMap;

  return filteredItems.value.slice(startIndex.value, endIndex.value).map((item, idx) => {
    const key = keysMap.get(item.id);
    const count = key ? (unlockedMap.get(key) || 0) : 0;
    const needed = getNeededCount(item);
    const isUnlocked = count >= needed;
    const percent = Math.min(100, Math.round((count / needed) * 100));

    return {
      item,
      key,
      count,
      needed,
      isUnlocked,
      percent,
      offsetY: (startIndex.value + idx) * ROW_HEIGHT,
    };
  });
});

function onScroll(e: Event) {
  const target = e.target as HTMLElement;
  scrollTop.value = target.scrollTop;
}

function getRarityColor(r: number) {
  const colors = [
    'rgb(var(--tf-ink))', // 0 普通常见
    '#3b82f6', // 1 蓝
    '#22c55e', // 2 绿
    '#eab308', // 3 橙
    '#ef4444', // 4 浅红
    '#ec4899', // 5 浅粉
    '#a855f7', // 6 浅紫
    '#84cc16', // 7 青柠
    '#f97316', // 8 黄
    '#06b6d4', // 9 青
    '#dc2626', // 10 红色
    '#7c3aed', // 11 紫色
  ];
  return colors[r] || 'rgb(var(--tf-ink))';
}
</script>

<template>
  <div v-if="p" class="flex flex-col gap-4">
    <!-- 顶部并排：非旅途模式提示 + 研究图鉴总览 -->
    <div :class="['grid gap-3', !isJourney ? 'grid-cols-1 md:grid-cols-[minmax(210px,0.75fr)_1.4fr] items-stretch' : 'grid-cols-1']">
      <!-- 非旅途模式提示 (引导一键切换) -->
      <div
        v-if="!isJourney"
        class="p-3 rounded-xl bg-amber-50/90 border border-amber-200 text-foreground text-xs flex flex-row md:flex-col items-center md:items-start justify-between gap-2 shadow-2xs"
      >
        <div class="flex items-center gap-2">
          <span class="shrink-0" :style="getItemSpriteStyle(5011, 14)"></span>
          <span class="font-semibold">{{ t('player.research.notJourneyBanner', { mode: p.difficulty === 0 ? t('player.difficulty.classic') : p.difficulty === 1 ? t('player.difficulty.mediumcore') : t('player.difficulty.hardcore') }) }}</span>
        </div>
        <Button
          variant="outline"
          size="sm"
          class="h-7 text-xs font-semibold bg-card border-amber-300 text-amber-900 hover:bg-amber-100/60 shrink-0"
          @click="setJourney"
        >
          {{ t('player.research.switchToJourney') }}
        </Button>
      </div>

      <!-- 研究图鉴总览与一键控制卡片 (紧凑压缩结构) -->
      <Card class="bg-card border-border shadow-sm flex flex-col justify-between">
        <CardHeader class="p-2.5 sm:p-3 pb-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div class="flex items-center gap-2 flex-wrap">
            <CardTitle class="text-xs font-bold text-foreground flex items-center gap-1.5">
              <span :style="getItemSpriteStyle(149, 14)"></span>
              <span>{{ t('player.research.title') }}</span>
            </CardTitle>
            <span class="text-[10px] font-mono font-bold text-primary px-1.5 py-0.5 rounded bg-background border border-border">
              {{ researchedCount }} / {{ totalItemsCount }} ({{ progressPercent }}%)
            </span>
          </div>

          <!-- 标题栏右侧操作按钮 -->
          <div class="flex items-center gap-1.5 shrink-0 flex-wrap">
            <Button
              variant="default"
              size="xs"
              class="h-6.5 text-xs font-semibold bg-primary hover:bg-primary-hover text-white shadow-2xs px-2.5"
              @click="unlockAll"
            >
              {{ t('player.research.unlockAll') }}
            </Button>
            <Button
              variant="outline"
              size="xs"
              class="h-6.5 text-xs font-semibold btn-danger-soft px-2.5"
              @click="clearAll"
            >
              {{ t('player.research.clearAll') }}
            </Button>
          </div>
        </CardHeader>
        <CardContent class="p-2.5 sm:p-3 pt-0">
          <!-- 进度条 -->
          <div class="w-full bg-muted h-2 rounded-full overflow-hidden">
            <div
              class="bg-primary h-full transition-all duration-300 rounded-full"
              :style="{ width: `${progressPercent}%` }"
            ></div>
          </div>
        </CardContent>
      </Card>
    </div>

    <!-- 旅途专属特权与世界调控 (支持折叠) -->
    <Card class="bg-card border-border shadow-sm">
      <CardHeader class="p-3 pb-2 flex flex-row items-center justify-between">
        <CardTitle class="text-xs font-bold text-foreground flex items-center gap-1.5">
          <span :style="getItemSpriteStyle(5337, 14)"></span>
          <span>{{ t('player.research.powersTitle') }}</span>
        </CardTitle>
        <button
          class="text-xs text-muted-foreground hover:text-foreground cursor-pointer"
          @click="powersPanelOpen = !powersPanelOpen"
        >
          {{ powersPanelOpen ? t('player.common.collapse') : t('player.common.expand') }}
        </button>
      </CardHeader>
      <CardContent v-if="powersPanelOpen" class="p-3 pt-0 flex flex-col gap-3">
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <!-- 无敌模式 -->
          <div class="flex items-center justify-between p-2.5 rounded-lg bg-background border border-border">
            <div class="flex items-center gap-2">
              <span :style="getItemSpriteStyle(5337, 18)"></span>
              <span class="text-xs font-bold text-foreground">{{ t('player.research.godMode') }}</span>
            </div>
            <Switch :checked="godMode" @update:checked="godMode = $event" />
          </div>

          <!-- 扩大交互与放置范围 -->
          <div class="flex items-center justify-between p-2.5 rounded-lg bg-background border border-border">
            <div class="flex items-center gap-2">
              <span :style="getItemSpriteStyle(5010, 18)"></span>
              <span class="text-xs font-bold text-foreground">{{ t('player.research.placementRange') }}</span>
            </div>
            <Switch :checked="placementRange" @update:checked="placementRange = $event" />
          </div>
        </div>

        <!-- 刷怪倍率调节 -->
        <div class="flex flex-col gap-1.5 p-2.5 rounded-lg bg-background border border-border">
          <div class="flex items-center justify-between">
            <div class="flex items-center gap-1.5">
              <span :style="getItemSpriteStyle(5043, 14)"></span>
              <span class="text-xs font-bold text-foreground">{{ t('player.research.spawnRate') }}</span>
            </div>
            <span class="text-xs font-mono font-bold text-primary">{{ spawnRate.toFixed(1) }}x</span>
          </div>
          <div class="flex items-center gap-2">
            <input
              type="range"
              min="0"
              max="10"
              step="0.1"
              :value="spawnRate"
              class="flex-1 h-1.5 bg-muted rounded-lg appearance-none cursor-pointer accent-primary"
              @input="spawnRate = parseFloat(($event.target as HTMLInputElement).value) || 0"
            />
          </div>
          <div class="flex items-center gap-1.5 flex-wrap pt-0.5">
            <button
              v-for="preset in spawnRatePresets"
              :key="preset.val"
              :class="[
                'text-[10px] px-2 py-0.5 rounded font-semibold border transition-all cursor-pointer',
                Math.abs(spawnRate - preset.val) < 0.05
                  ? 'bg-primary text-white border-primary'
                  : 'bg-card text-foreground border-border hover:bg-muted'
              ]"
              @click="spawnRate = preset.val"
            >
              {{ preset.label }}
            </button>
          </div>
        </div>
      </CardContent>
    </Card>

    <!-- 物品搜索与研究状态检索库 (虚拟滚动) -->
    <Card class="bg-card border-border shadow-sm">
      <CardHeader class="p-3 pb-2">
        <CardTitle class="text-xs font-bold text-foreground flex items-center justify-between">
          <div class="flex items-center gap-1.5">
            <span :style="getItemSpriteStyle(5011, 14)"></span>
            <span>{{ t('player.research.itemListTitle') }}</span>
          </div>
          <span class="text-xs font-normal text-muted-foreground">{{ t('player.research.itemCount', { count: filteredItems.length }) }}</span>
        </CardTitle>
      </CardHeader>
      <CardContent class="p-3 pt-0 flex flex-col gap-2.5">
        <!-- 搜索输入框 -->
        <div class="relative">
          <input
            v-model="searchQuery"
            type="text"
            :placeholder="t('player.itemSearch.placeholder')"
            class="w-full h-8 text-xs rounded-lg border border-border bg-background text-foreground px-2.5 outline-none focus:border-primary transition-colors"
          />
          <button
            v-if="searchQuery"
            @click="searchQuery = ''"
            class="absolute right-2 top-2 text-muted-foreground hover:text-foreground cursor-pointer"
          >
            <svg class="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6L6 18M6 6l12 12"/></svg>
          </button>
        </div>

        <!-- 分类选择与解锁状态筛选 -->
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <!-- 物品分类按钮 -->
          <div class="flex items-center gap-1 overflow-x-auto pb-0.5 scrollbar-none">
            <button
              v-for="cat in categories"
              :key="cat.id"
              :class="[
                'text-[11px] px-2 py-0.5 rounded-lg font-semibold border transition-all cursor-pointer whitespace-nowrap',
                selectedCat === cat.id
                  ? 'bg-info-soft text-info-foreground border-info-border'
                  : 'bg-background text-foreground border-border hover:bg-muted'
              ]"
              @click="selectedCat = cat.id"
            >
              {{ cat.label }}
            </button>
          </div>

          <!-- 解锁状态筛选 -->
          <div class="flex items-center gap-1 shrink-0 overflow-x-auto no-scrollbar">
            <button
              v-for="s in statusOptions"
              :key="s.id"
              :class="[
                'text-[11px] px-2 py-0.5 rounded-lg font-semibold border transition-all cursor-pointer whitespace-nowrap',
                filterStatus === s.id
                  ? 'bg-secondary/70 text-foreground border-highlight/70'
                  : 'bg-background text-muted-foreground border-border hover:bg-muted'
              ]"
              @click="filterStatus = s.id"
            >
              {{ s.label }}
            </button>
          </div>
        </div>

        <!-- 虚拟滚动列表 -->
        <div
          class="relative w-full overflow-y-auto border border-border rounded-lg bg-background"
          :style="{ height: `${containerHeight}px` }"
          @scroll="onScroll"
          data-slot="radix-petal-frame"
        >
          <div :style="{ height: `${totalHeight}px`, position: 'relative', width: '100%' }">
            <div
              v-for="{ item, count, needed, isUnlocked, percent, offsetY } in visibleItems"
              :key="item.id"
              :style="{
                position: 'absolute',
                top: 0,
                left: 0,
                width: '100%',
                height: `${ROW_HEIGHT}px`,
                transform: `translateY(${offsetY}px)`
              }"
              class="flex items-center justify-between px-2.5 py-1.5 border-b border-border/60 hover:bg-muted/50 transition-colors"
            >
              <!-- 物品信息 (图标 + 名称 + 分类 + ID) -->
              <div class="flex items-center gap-2 min-w-0 flex-1 pr-2">
                <div class="w-8 h-8 rounded bg-muted border border-border flex items-center justify-center shrink-0">
                  <div :style="getItemSpriteStyle(item.id, 28)"></div>
                </div>
                <div class="flex flex-col min-w-0">
                  <div class="flex items-center gap-1.5">
                    <span
                      class="text-xs font-bold truncate leading-snug"
                      :style="{ color: getRarityColor(item.rarity) }"
                    >
                      {{ item.name }}
                    </span>
                    <!-- 进度徽章 -->
                    <span
                      v-if="isUnlocked"
                      class="text-[10px] px-1.5 py-0.2 rounded-md bg-success-soft text-success-foreground border border-success-border font-semibold shrink-0"
                    >
                      {{ t('player.research.statusUnlocked') }}
                    </span>
                    <span
                      v-else-if="count > 0"
                      class="text-[9px] px-1 py-0.2 rounded bg-amber-100 text-amber-800 font-semibold shrink-0"
                    >
                      {{ percent }}%
                    </span>
                  </div>
                  <span class="text-[11px] text-muted-foreground truncate">
                    #{{ item.id }} · {{ getItemCategoryLabel(item.cat) }}
                  </span>
                </div>
              </div>

              <!-- 中间/右侧：进度显示与数值编辑 -->
              <div class="flex items-center gap-2 shrink-0">
                <!-- 进度指示器与微型进度条 -->
                <div class="hidden sm:flex flex-col items-end gap-0.5 w-20">
                  <span class="text-[10px] font-mono font-bold text-foreground">
                    {{ count }} / {{ needed }}
                  </span>
                  <div class="w-full bg-border h-1.5 rounded-full overflow-hidden">
                    <div
                      class="h-full rounded-full transition-all"
                      :class="isUnlocked ? 'bg-emerald-500' : 'bg-primary'"
                      :style="{ width: `${percent}%` }"
                    ></div>
                  </div>
                </div>

                <!-- 手动输入已献祭数量 -->
                <div class="flex items-center gap-1">
                  <input
                    type="number"
                    min="0"
                    max="9999"
                    :value="count"
                    class="w-14 h-6 text-center font-mono font-bold text-xs rounded border border-border bg-card text-foreground outline-none shadow-2xs focus:border-primary"
                    @change="setItemSacrificeCount(item, parseInt(($event.target as HTMLInputElement).value) || 0)"
                  />
                  <span class="text-[10px] text-muted-foreground font-mono sm:hidden">/{{ needed }}</span>
                </div>

                <!-- 放入随身背包 -->
                <button
                  class="h-6 px-1.5 text-[10px] font-semibold rounded border border-border bg-card text-foreground hover:bg-secondary/50 transition-colors cursor-pointer hidden md:inline-flex items-center whitespace-nowrap"
                  @click="handleTakeToInventory(item)"
                >
                  {{ t('player.research.takeStack') }}
                </button>

                <!-- 直接解锁 / 重置按钮 -->
                <button
                  v-if="!isUnlocked"
                  class="h-6 px-2 text-[10px] font-semibold rounded border bg-primary text-white hover:bg-primary-hover transition-colors cursor-pointer whitespace-nowrap"
                  @click="unlockItemDirectly(item)"
                >
                  {{ t('player.research.unlockBtn') }}
                </button>
                <button
                  v-else
                  class="h-6 px-2 text-[10px] font-semibold rounded-md border border-success-border bg-success-soft text-success-foreground hover:bg-success-border/50 transition-colors cursor-pointer whitespace-nowrap"
                  @click="resetItemResearch(item)"
                >
                  {{ t('player.research.resetBtn') }}
                </button>
              </div>
            </div>
          </div>

          <div
            v-if="filteredItems.length === 0"
            class="flex items-center justify-center h-full text-xs text-muted-foreground"
          >
            {{ t('player.itemSearch.empty') }}
          </div>
        </div>
      </CardContent>
    </Card>
  </div>
</template>
