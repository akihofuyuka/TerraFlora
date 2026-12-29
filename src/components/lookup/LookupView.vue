<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-vue-next';
import {
  ensureLookupData,
  leaveLookupTool,
  showToast,
  store,
} from '@/store';
import { copyText as writeClipboard } from '@/platform/clipboard';
import { activeGameOverlay } from '@/i18n/gameData';
import { getActiveLocale } from '@/i18n';
import {
  computeScopeCounts,
  createGlobalSearchIndex,
  parseSearchQuery,
  runGlobalSearch,
  type NpcCategory,
  type PermFilterMode,
  type SearchResultItem,
  type SearchScope,
} from '@/core/globalSearch';
import { getCachedParsedSyntax } from '@/core/tshockSyntax';
import { formatPrefixStats, type PrefixCategoryFilter } from '@/data/prefixes';
import { getBuffSpriteStyle, getItemSpriteStyle, getNpcSpriteStyle } from '@/utils/sprite';
import { getItemRarityColor } from '@/utils/itemUi';
import SlidingIndicator from '@/components/ui/SlidingIndicator.vue';
import { useSlidingIndicator } from '@/utils/motion';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import CommandParamBuilder from './CommandParamBuilder.vue';

type NavSection = 'all' | 'tshock' | 'tile' | 'npc' | 'item' | 'buff' | 'prefix';
type TShockViewMode = 'cmd' | 'all' | 'perm' | 'passive';
type IdResultItem = Extract<SearchResultItem, { type: 'tile' | 'npc' | 'item' | 'buff' | 'prefix' }>;

interface QuickAction {
  key: string;
  label: string;
  command: string;
}

const GROUP_ORDER: Array<SearchResultItem['type']> = ['cmd', 'perm', 'tile', 'npc', 'item', 'buff', 'prefix'];
const TSHOCK_MODES: TShockViewMode[] = ['cmd', 'all', 'perm', 'passive'];
const GROUP_PREVIEW_LIMIT = 6;

const { t, locale } = useI18n();

const searchInputRef = ref<InstanceType<typeof Input> | null>(null);
const query = ref('');
const selectedScope = ref<NavSection>('tshock');
const scopeNavRef = ref<HTMLElement | null>(null);
const tshockMode = ref<TShockViewMode>('cmd');
const npcCat = ref<'all' | NpcCategory>('all');
const prefixCat = ref<PrefixCategoryFilter>('all');
const displayLimit = ref(100);
const isLoadingRef = ref(false);
const loadError = ref(false);
const copiedKey = ref<string | null>(null);
let copiedTimer: ReturnType<typeof setTimeout> | null = null;
const manualExpanded = ref<Record<string, boolean>>({});
const openBuilderKey = ref<string | null>(null);

const preferZh = computed(() =>
  (locale.value || getActiveLocale() || 'zh-CN').toLowerCase().startsWith('zh')
);

async function loadDataIfNeeded() {
  if (store.tshockRef && store.idsRef) {
    loadError.value = false;
    return;
  }
  isLoadingRef.value = true;
  loadError.value = false;
  try {
    const res = await ensureLookupData();
    loadError.value = !res.tshock && !res.ids;
  } catch {
    loadError.value = true;
  } finally {
    isLoadingRef.value = false;
  }
}

function focusSearchInput() {
  void nextTick(() => {
    searchInputRef.value?.focus();
    if (query.value) {
      searchInputRef.value?.select();
    }
  });
}

onMounted(() => {
  void loadDataIfNeeded();
  focusSearchInput();
});

onUnmounted(() => {
  if (copiedTimer) {
    clearTimeout(copiedTimer);
    copiedTimer = null;
  }
});

watch(
  () => store.lookupFocusSeq,
  () => {
    void loadDataIfNeeded();
    focusSearchInput();
  }
);

watch([query, selectedScope, tshockMode, npcCat, prefixCat], () => {
  displayLimit.value = 100;
  openBuilderKey.value = null;
  manualExpanded.value = {};
});

const searchIndex = computed(() =>
  createGlobalSearchIndex({
    tshock: store.tshockRef,
    ids: store.idsRef,
    items: store.itemsList,
    buffs: store.buffsList,
    prefixes: store.prefixesList,
    overlay: activeGameOverlay.value,
    preferZh: preferZh.value,
  })
);

// 仅当 NPC 中文名存在重名（如吞噬怪 Head/Body/Tail）时显示内部 key 区分
const duplicateNpcNames = computed(() => {
  const counts = new Map<string, number>();
  for (const n of searchIndex.value.npcs) {
    counts.set(n.displayName, (counts.get(n.displayName) ?? 0) + 1);
  }
  const dups = new Set<string>();
  for (const [nm, c] of counts.entries()) {
    if (c > 1) dups.add(nm);
  }
  return dups;
});

const hasQuery = computed(() => query.value.trim().length > 0);
function resolveTShockScope(mode: TShockViewMode): SearchScope {
  if (mode === 'cmd') return 'cmd';
  if (mode === 'all') return 'tshock';
  return 'perm';
}
const activeQueryScope = computed<SearchScope>(() => {
  if (selectedScope.value === 'all') {
    return hasQuery.value ? 'all' : resolveTShockScope(tshockMode.value);
  }
  if (selectedScope.value === 'tshock') {
    return resolveTShockScope(tshockMode.value);
  }
  return selectedScope.value;
});
const activePermMode = computed<PermFilterMode>(() =>
  tshockMode.value === 'passive' ? 'passive' : 'all'
);

const parsedPreview = computed(() => parseSearchQuery(query.value, activeQueryScope.value));
const isGroupedView = computed(
  () => hasQuery.value && (parsedPreview.value.effectiveScope === 'all' || parsedPreview.value.effectiveScope === 'id')
);

const searchOutput = computed(() =>
  runGlobalSearch(searchIndex.value, query.value, {
    scope: activeQueryScope.value,
    permMode: activePermMode.value,
    npcCat: parsedPreview.value.effectiveScope === 'npc' ? npcCat.value : 'all',
    prefixCat: parsedPreview.value.effectiveScope === 'prefix' ? prefixCat.value : 'all',
    limit: displayLimit.value,
    perTypeLimit: isGroupedView.value ? GROUP_PREVIEW_LIMIT : 0,
  })
);

const effectiveScope = computed<SearchScope>(() => searchOutput.value.parsed.effectiveScope);
const isTShockScope = computed(
  () => effectiveScope.value === 'tshock' || effectiveScope.value === 'cmd' || effectiveScope.value === 'perm'
);
const activeTShockMode = computed<TShockViewMode>(() => {
  if (effectiveScope.value === 'cmd') return 'cmd';
  if (effectiveScope.value === 'perm') return tshockMode.value === 'passive' ? 'passive' : 'perm';
  if (effectiveScope.value === 'tshock') return 'all';
  return tshockMode.value;
});

const activeScopeLoadFailed = computed(() => {
  if (isLoadingRef.value) return false;
  const sc = effectiveScope.value;
  if ((sc === 'tshock' || sc === 'cmd' || sc === 'perm') && !store.tshockRef) return true;
  if ((sc === 'tile' || sc === 'npc') && !store.idsRef) return true;
  return loadError.value && !store.tshockRef && !store.idsRef;
});

const scopeCounts = computed(() => computeScopeCounts(searchIndex.value, query.value));

const tshockTabCount = computed(() => {
  const c = scopeCounts.value;
  if (activeTShockMode.value === 'cmd') return c.cmd;
  if (activeTShockMode.value === 'perm') return c.perm;
  if (activeTShockMode.value === 'passive') {
    return isTShockScope.value ? searchOutput.value.countsByType.perm : c.perm;
  }
  return c.cmd + c.perm;
});

const totalCrossDomainHits = computed(() => {
  const c = scopeCounts.value;
  return c.cmd + c.tile + c.npc + c.item + c.buff + c.prefix;
});

const groupedSections = computed(() => {
  const byType = new Map<SearchResultItem['type'], SearchResultItem[]>();
  for (const item of searchOutput.value.items) {
    let arr = byType.get(item.type);
    if (!arr) {
      arr = [];
      byType.set(item.type, arr);
    }
    arr.push(item);
  }
  return GROUP_ORDER
    .filter((tp) => (byType.get(tp)?.length ?? 0) > 0)
    .map((tp) => {
      const list = byType.get(tp)!;
      return {
        type: tp,
        label: t(`common.lookup.scopes.${tp}`),
        total: searchOutput.value.countsByType[tp] || list.length,
        preview: list.slice(0, GROUP_PREVIEW_LIMIT),
      };
    });
});

const idTabs = computed<Array<{ id: NavSection; label: string; itemId: number; count: number }>>(() => [
  { id: 'tile', label: t('common.lookup.scopes.tile'), itemId: 2, count: scopeCounts.value.tile },
  {
    id: 'npc',
    label: t('common.lookup.scopes.npc'),
    itemId: 1309,
    count:
      parsedPreview.value.effectiveScope === 'npc'
        ? searchOutput.value.countsByType.npc
        : scopeCounts.value.npc,
  },
  { id: 'item', label: t('common.lookup.scopes.item'), itemId: 757, count: scopeCounts.value.item },
  { id: 'buff', label: t('common.lookup.scopes.buff'), itemId: 292, count: scopeCounts.value.buff },
  {
    id: 'prefix',
    label: t('common.lookup.scopes.prefix'),
    itemId: 398,
    count:
      parsedPreview.value.effectiveScope === 'prefix'
        ? searchOutput.value.countsByType.prefix
        : scopeCounts.value.prefix,
  },
]);

const scopeIndicator = useSlidingIndicator(scopeNavRef, [
  () => effectiveScope.value,
  () => isGroupedView.value,
  () => hasQuery.value,
  () => totalCrossDomainHits.value,
  () => tshockTabCount.value,
  () => idTabs.value,
]);

const npcCategories = computed<Array<{ id: 'all' | NpcCategory; label: string }>>(() => [
  { id: 'all', label: t('common.status.all') },
  { id: 'boss', label: t('common.lookup.npcCats.boss') },
  { id: 'enemy', label: t('common.lookup.npcCats.enemy') },
  { id: 'town', label: t('common.lookup.npcCats.town') },
  { id: 'critter', label: t('common.lookup.npcCats.critter') },
]);

const prefixCategories = computed<Array<{ id: PrefixCategoryFilter; label: string }>>(() => [
  { id: 'all', label: t('player.prefix.cat.all') },
  { id: 'god', label: t('player.prefix.cat.god') },
  { id: 'weapon', label: t('player.prefix.cat.weapon') },
  { id: 'accessory', label: t('player.prefix.cat.accessory') },
  { id: 'negative', label: t('player.prefix.cat.negative') },
]);

const otherMatchingScopes = computed(() => {
  if (!hasQuery.value || isGroupedView.value || searchOutput.value.items.length > 0) return [];
  const current = effectiveScope.value;
  return GROUP_ORDER
    .filter((tp) => tp !== current && scopeCounts.value[tp] > 0)
    .map((tp) => ({
      section: (tp === 'cmd' || tp === 'perm' ? 'tshock' : tp) as NavSection,
      mode: tp === 'perm' ? ('perm' as TShockViewMode) : tp === 'cmd' ? ('cmd' as TShockViewMode) : undefined,
      key: tp,
      label: t(`common.lookup.scopes.${tp}`),
      count: scopeCounts.value[tp],
    }));
});

function getIdDisplayName(item: IdResultItem): string {
  return item.type === 'tile' || item.type === 'npc' ? item.displayName : item.record.name;
}

function getIdQuickActions(item: IdResultItem): QuickAction[] {
  const id = item.record.id;
  switch (item.type) {
    case 'tile':
      return [{ key: `tileban:${id}`, label: '/tileban', command: `/tileban add ${id}` }];
    case 'npc':
      return [{ key: `spawnmob:${id}`, label: '/spawnmob', command: `/spawnmob ${id}` }];
    case 'item':
      return [
        { key: `itemcmd:${id}`, label: '/item', command: `/item ${id}` },
        { key: `itemban:${id}`, label: '/itemban', command: `/itemban add ${id}` },
      ];
    case 'buff':
      return [{ key: `buffcmd:${id}`, label: '/buff', command: `/buff ${id} -1` }];
    case 'prefix':
      return [];
  }
}

function selectSection(id: NavSection, mode?: TShockViewMode) {
  selectedScope.value = id;
  if (mode) {
    tshockMode.value = mode;
  }
  if (searchOutput.value.parsed.prefixUsed) {
    query.value = searchOutput.value.parsed.rawTerm;
  }
}

function setTShockMode(mode: TShockViewMode) {
  selectedScope.value = 'tshock';
  tshockMode.value = mode;
  const pfx = searchOutput.value.parsed.prefixUsed;
  if (pfx && ['/', '@', 'cmd:', 'perm:', 'tshock:'].includes(pfx)) {
    query.value = searchOutput.value.parsed.rawTerm;
  }
}

function jumpToCommand(cmdRef: string) {
  selectedScope.value = 'tshock';
  tshockMode.value = 'cmd';
  query.value = cmdRef;
  focusSearchInput();
}

function isCmdExpanded(item: Extract<SearchResultItem, { type: 'cmd' }>): boolean {
  const manual = manualExpanded.value[item.record.id];
  return manual !== undefined ? manual : item.matchedSubNames.length > 0;
}

function toggleCmdExpand(cmdId: string, currentExpanded: boolean) {
  manualExpanded.value = { ...manualExpanded.value, [cmdId]: !currentExpanded };
}

function toggleBuilder(key: string) {
  openBuilderKey.value = openBuilderKey.value === key ? null : key;
}

async function copyText(text: string, badgeKey?: string) {
  const ok = await writeClipboard(text, 'TerraFlora');
  if (!ok) {
    showToast(t('common.about.copyFailed'), 2200);
    return;
  }
  if (badgeKey) {
    copiedKey.value = badgeKey;
    if (copiedTimer) clearTimeout(copiedTimer);
    copiedTimer = setTimeout(() => {
      copiedKey.value = null;
    }, 1200);
  }
  showToast(t('common.lookup.copiedToast', { text }), 1600);
}

function formatRgb(rgb?: number): string {
  if (!rgb || rgb <= 0) return '#94a3b8';
  return `#${rgb.toString(16).padStart(6, '0')}`;
}

function onSearchKeyDown(e: KeyboardEvent) {
  if (e.key !== 'Escape') return;
  if (query.value) {
    e.preventDefault();
    query.value = '';
  } else if (store.lookupReturnTool) {
    e.preventDefault();
    leaveLookupTool();
  }
}
</script>

<template>
  <div class="max-w-4xl w-full mx-auto flex flex-col gap-3">
    <!-- 分类标签栏（与 TabNav / WorldView 同款） -->
    <nav ref="scopeNavRef" class="relative bg-card border border-border rounded-xl p-1.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar shadow-2xs">
      <SlidingIndicator :state="scopeIndicator" class="rounded-lg bg-info-soft border border-info-border shadow-2xs" />
      <button
        v-if="hasQuery"
        type="button"
        :data-tab-active="isGroupedView ? 'true' : undefined"
        :class="[
          'relative z-10 flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs whitespace-nowrap transition-colors duration-150 cursor-pointer select-none border shrink-0',
          isGroupedView
            ? ['text-info-foreground font-semibold', scopeIndicator.fallback('bg-info-soft border-info-border shadow-2xs', 'border-transparent')]
            : 'text-foreground font-semibold border-transparent hover:bg-muted/70'
        ]"
        @click="selectSection('all')"
      >
        <span>{{ t('common.lookup.allMatches') }}</span>
        <span class="text-[10px] font-mono text-muted-foreground tabular-nums">{{ totalCrossDomainHits }}</span>
      </button>

      <button
        type="button"
        :data-tab-active="isTShockScope ? 'true' : undefined"
        :class="[
          'relative z-10 flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs whitespace-nowrap transition-colors duration-150 cursor-pointer select-none border shrink-0',
          isTShockScope
            ? ['text-info-foreground font-semibold', scopeIndicator.fallback('bg-info-soft border-info-border shadow-2xs', 'border-transparent')]
            : 'text-foreground font-semibold border-transparent hover:bg-muted/70'
        ]"
        @click="selectSection('tshock')"
      >
        <span class="inline-block shrink-0" :style="getItemSpriteStyle(3611, 16)"></span>
        <span>{{ t('common.lookup.scopes.tshock') }}</span>
        <span
          v-if="hasQuery"
          :class="['text-[10px] font-mono tabular-nums', tshockTabCount > 0 ? 'text-primary font-bold' : 'text-muted-foreground']"
        >
          {{ tshockTabCount }}
        </span>
      </button>

      <button
        v-for="tab in idTabs"
        :key="tab.id"
        type="button"
        :data-tab-active="effectiveScope === tab.id ? 'true' : undefined"
        :class="[
          'relative z-10 flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs whitespace-nowrap transition-colors duration-150 cursor-pointer select-none border shrink-0',
          effectiveScope === tab.id
            ? ['text-info-foreground font-semibold', scopeIndicator.fallback('bg-info-soft border-info-border shadow-2xs', 'border-transparent')]
            : 'text-foreground font-semibold border-transparent hover:bg-muted/70'
        ]"
        @click="selectSection(tab.id)"
      >
        <span class="inline-block shrink-0" :style="getItemSpriteStyle(tab.itemId, 16)"></span>
        <span>{{ tab.label }}</span>
        <span
          v-if="hasQuery"
          :class="['text-[10px] font-mono tabular-nums', tab.count > 0 ? 'text-primary font-bold' : 'text-muted-foreground']"
        >
          {{ tab.count }}
        </span>
      </button>
    </nav>

    <!-- 主卡片：搜索框与结果合一 -->
    <div class="bg-card border border-border rounded-xl shadow-xs overflow-hidden flex flex-col">
      <!-- 搜索输入 + 仅在权限/NPC 视图下出现的行内过滤 -->
      <div class="p-2.5 border-b border-border/70 flex flex-wrap items-center gap-2">
        <div class="relative flex-1 min-w-[200px]">
          <Search class="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            ref="searchInputRef"
            v-model="query"
            type="text"
            :placeholder="t('common.lookup.placeholder')"
            class="h-8 text-xs pl-8 pr-8 bg-background border-border text-foreground"
            @keydown="onSearchKeyDown"
          />
          <button
            v-if="query"
            type="button"
            class="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
            @click="query = ''; focusSearchInput()"
          >
            <X class="w-3.5 h-3.5" />
          </button>
        </div>

        <div v-if="isTShockScope" class="flex items-center gap-1 shrink-0">
          <button
            v-for="m in TSHOCK_MODES"
            :key="m"
            type="button"
            :class="[
              'text-[11px] px-2 py-1 rounded-lg font-medium transition-colors cursor-pointer border shrink-0',
              activeTShockMode === m
                ? 'bg-info-soft text-info-foreground border-info-border font-bold'
                : 'bg-background text-foreground-soft border-border hover:bg-muted'
            ]"
            @click="setTShockMode(m)"
          >
            {{ t(`common.lookup.tshockModes.${m}`) }}
          </button>
        </div>

        <div v-else-if="effectiveScope === 'npc'" class="flex items-center gap-1 overflow-x-auto no-scrollbar shrink-0">
          <button
            v-for="c in npcCategories"
            :key="c.id"
            type="button"
            :class="[
              'text-[11px] px-2 py-1 rounded-lg font-medium transition-colors cursor-pointer border shrink-0',
              npcCat === c.id
                ? 'bg-info-soft text-info-foreground border-info-border font-bold'
                : 'bg-background text-foreground-soft border-border hover:bg-muted'
            ]"
            @click="npcCat = c.id"
          >
            {{ c.label }}
          </button>
        </div>

        <div v-else-if="effectiveScope === 'prefix'" class="flex items-center gap-1 overflow-x-auto no-scrollbar shrink-0">
          <button
            v-for="c in prefixCategories"
            :key="c.id"
            type="button"
            :class="[
              'text-[11px] px-2 py-1 rounded-lg font-medium transition-colors cursor-pointer border shrink-0',
              prefixCat === c.id
                ? 'bg-info-soft text-info-foreground border-info-border font-bold'
                : 'bg-background text-foreground-soft border-border hover:bg-muted'
            ]"
            @click="prefixCat = c.id"
          >
            {{ c.label }}
          </button>
        </div>
      </div>

      <!-- 默认屏蔽权限提示（仅跨类搜索且命中权限时显示） -->
      <button
        v-if="isGroupedView && searchOutput.hiddenPermCount > 0"
        type="button"
        class="w-full text-left px-3 py-1.5 border-b border-border/70 bg-info-soft/50 hover:bg-info-soft text-info-foreground text-[11px] flex items-center justify-between gap-2 transition-colors cursor-pointer"
        @click="selectSection('tshock', 'perm')"
      >
        <span>{{ t('common.lookup.hiddenPermsHint', { count: searchOutput.hiddenPermCount }) }}</span>
        <span class="font-bold shrink-0">{{ t('common.lookup.viewPermsAction') }} →</span>
      </button>

      <!-- 加载中 / 加载失败 / 空态 -->
      <div v-if="isLoadingRef && searchOutput.items.length === 0" class="py-12 text-center text-xs text-muted-foreground">
        {{ t('common.lookup.loading') }}
      </div>

      <div v-else-if="activeScopeLoadFailed && searchOutput.items.length === 0" class="py-10 px-4 text-center flex flex-col items-center gap-2.5">
        <p class="text-xs text-danger-foreground">{{ t('common.lookup.loadFailed') }}</p>
        <Button
          variant="outline"
          size="sm"
          class="h-7 text-xs border-border bg-background hover:bg-muted"
          @click="loadDataIfNeeded"
        >
          {{ t('common.actions.retry') }}
        </Button>
      </div>

      <div v-else-if="searchOutput.items.length === 0" class="py-10 px-4 text-center flex flex-col items-center gap-2">
        <p class="text-xs text-muted-foreground">{{ t('common.lookup.empty') }}</p>
        <div v-if="otherMatchingScopes.length > 0" class="flex items-center justify-center gap-1.5 flex-wrap">
          <button
            v-for="o in otherMatchingScopes"
            :key="o.key"
            type="button"
            class="text-[11px] px-2.5 py-1 rounded-lg bg-info-soft text-info-foreground border border-info-border font-semibold hover:bg-info-hover cursor-pointer"
            @click="selectSection(o.section, o.mode)"
          >
            {{ o.label }} ({{ o.count }})
          </button>
        </div>
      </div>

      <!-- 跨类分组结果（搜索选「全部结果」时） -->
      <div v-else-if="isGroupedView" class="divide-y divide-border">
        <div v-for="sec in groupedSections" :key="sec.type">
          <div class="px-3 py-1.5 bg-background border-b border-border/60 flex items-center justify-between">
            <span class="text-[11px] font-bold text-foreground-soft">{{ sec.label }}</span>
            <button
              type="button"
              class="text-[11px] font-semibold text-primary hover:underline cursor-pointer"
              @click="selectSection(sec.type === 'cmd' || sec.type === 'perm' ? 'tshock' : (sec.type as NavSection), sec.type === 'perm' ? 'perm' : sec.type === 'cmd' ? 'cmd' : undefined)"
            >
              {{ sec.total > sec.preview.length ? t('common.lookup.viewAllCount', { count: sec.total }) : `${sec.total}` }} →
            </button>
          </div>
          <div class="divide-y divide-border/50">
            <template v-for="item in sec.preview" :key="item.key">
              <div
                v-if="item.type === 'cmd'"
                class="px-3 py-2 flex items-center justify-between gap-3 hover:bg-background cursor-pointer"
                @click="copyText(item.record.syntax, item.key)"
              >
                <div class="min-w-0 flex-1 flex items-baseline gap-2 truncate">
                  <code class="text-xs font-bold font-mono text-primary shrink-0">/{{ item.record.id }}</code>
                  <span class="text-xs text-foreground truncate">{{ preferZh ? item.record.desc : item.record.descEn }}</span>
                </div>
                <Check v-if="copiedKey === item.key" class="w-3.5 h-3.5 text-primary shrink-0" />
                <Copy v-else class="w-3.5 h-3.5 text-muted-foreground shrink-0" />
              </div>

              <div
                v-else-if="item.type === 'perm'"
                class="px-3 py-2 flex items-center justify-between gap-3 hover:bg-background cursor-pointer"
                @click="copyText(item.record.node, item.key)"
              >
                <div class="min-w-0 flex-1 flex items-baseline gap-2 truncate">
                  <code class="text-xs font-semibold font-mono text-primary shrink-0">{{ item.record.node }}</code>
                  <span class="text-xs text-foreground/85 truncate">{{ preferZh ? item.record.desc : item.record.descEn }}</span>
                </div>
                <Check v-if="copiedKey === item.key" class="w-3.5 h-3.5 text-primary shrink-0" />
                <Copy v-else class="w-3.5 h-3.5 text-muted-foreground shrink-0" />
              </div>

              <div
                v-else-if="item.type === 'prefix'"
                class="px-3 py-2 flex items-center justify-between gap-2.5"
              >
                <div class="min-w-0 flex-1 flex items-baseline gap-2">
                  <span class="text-xs font-semibold shrink-0 select-text">{{ item.record.name }}</span>
                  <span
                    v-if="item.record.isGod"
                    class="text-[10px] px-1 rounded font-bold bg-amber-100 text-amber-800 border border-amber-300 shrink-0"
                  >
                    {{ t('player.prefix.bisBadge') }}
                  </span>
                  <span class="text-[11px] text-muted-foreground truncate select-text">
                    {{ formatPrefixStats(item.record.id) || item.record.en }}
                  </span>
                </div>
                <code class="w-12 text-right font-mono text-xs font-bold text-info-foreground tabular-nums shrink-0 select-text">
                  #{{ item.record.id }}
                </code>
              </div>

              <div
                v-else
                class="px-3 py-2 flex items-center justify-between gap-2.5 hover:bg-background cursor-pointer"
                @click="copyText(String(item.record.id), item.key)"
              >
                <div class="flex items-center gap-2.5 min-w-0 flex-1">
                  <div class="w-7 h-7 rounded bg-muted border border-border flex items-center justify-center shrink-0">
                    <div v-if="item.type === 'item'" :style="getItemSpriteStyle(item.record.id, 22)"></div>
                    <div v-else-if="item.type === 'npc'" :style="getNpcSpriteStyle(item.record.id, item.record.spr, 22)"></div>
                    <div v-else-if="item.type === 'buff'" :style="getBuffSpriteStyle(item.record.id, 22)"></div>
                    <div v-else-if="item.type === 'tile' && item.record.itemId" :style="getItemSpriteStyle(item.record.itemId, 22)"></div>
                    <span
                      v-else-if="item.type === 'tile'"
                      class="w-4 h-4 rounded-xs border border-black/15"
                      :style="{ backgroundColor: formatRgb(item.record.color) }"
                    ></span>
                  </div>
                  <div class="min-w-0 flex-1 flex items-baseline gap-2 truncate">
                    <span
                      class="text-xs font-semibold truncate"
                      :style="item.type === 'item' ? { color: getItemRarityColor(item.record.rarity) } : undefined"
                    >
                      {{ getIdDisplayName(item) }}
                    </span>
                    <span
                      v-if="item.type === 'npc' && duplicateNpcNames.has(item.displayName) && item.record.key"
                      class="text-[11px] font-mono text-muted-foreground shrink-0"
                    >
                      {{ item.record.key }}
                    </span>
                  </div>
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                  <button
                    v-for="act in getIdQuickActions(item)"
                    :key="act.key"
                    type="button"
                    class="h-6 px-1.5 rounded text-[11px] font-mono bg-background border border-border text-muted-foreground hover:text-primary hover:border-primary/50 transition-colors cursor-pointer"
                    :title="act.command"
                    @click.stop="copyText(act.command, act.key)"
                  >
                    {{ copiedKey === act.key ? '✓' : act.label }}
                  </button>
                  <code class="w-12 text-right font-mono text-xs font-bold text-info-foreground tabular-nums">
                    {{ copiedKey === item.key ? '✓' : `#${item.record.id}` }}
                  </code>
                </div>
              </div>
            </template>
          </div>
        </div>
      </div>

      <!-- 单类极简列表 -->
      <div v-else class="divide-y divide-border/50">
        <template v-for="item in searchOutput.items" :key="item.key">
          <!-- 1. TShock 指令（支持参数填写器与子指令树） -->
          <div v-if="item.type === 'cmd'" class="px-3 py-2.5 hover:bg-background/50 transition-colors">
            <div class="flex items-start justify-between gap-2">
              <div class="min-w-0 flex-1">
                <div class="flex items-baseline gap-2 flex-wrap">
                  <code class="text-xs font-bold font-mono text-primary select-text">/{{ item.record.id }}</code>
                  <span v-if="item.record.aliases?.length" class="text-[11px] font-mono text-muted-foreground">
                    {{ item.record.aliases.map((a) => `/${a}`).join(' ') }}
                  </span>
                  <span class="text-xs text-foreground select-text">
                    {{ preferZh ? item.record.desc : item.record.descEn }}
                  </span>
                </div>
                <div class="mt-1 flex items-center gap-3 flex-wrap text-[11px] font-mono text-muted-foreground">
                  <button
                    v-if="getCachedParsedSyntax(item.record.syntax, Boolean(item.record.subs?.length)).canFill"
                    type="button"
                    class="text-left text-foreground/85 hover:text-primary transition-colors cursor-pointer"
                    @click.stop="toggleBuilder(`cmd:${item.record.id}`)"
                  >
                    {{ item.record.syntax }}
                  </button>
                  <span v-else class="text-foreground/80 select-text">{{ item.record.syntax }}</span>
                  <button
                    v-for="pNode in item.record.perms"
                    :key="pNode"
                    type="button"
                    class="hover:text-primary transition-colors cursor-pointer"
                    :title="t('common.lookup.copyPermTooltip')"
                    @click.stop="copyText(pNode, `perm:${item.record.id}:${pNode}`)"
                  >
                    {{ pNode }}
                  </button>
                </div>
              </div>

              <div class="flex items-center gap-1 shrink-0">
                <button
                  v-if="getCachedParsedSyntax(item.record.syntax, Boolean(item.record.subs?.length)).canFill"
                  type="button"
                  :class="[
                    'inline-flex items-center gap-1 h-6 px-2 rounded text-[11px] border transition-colors cursor-pointer',
                    openBuilderKey === `cmd:${item.record.id}`
                      ? 'bg-info-soft text-info-foreground border-info-border font-semibold'
                      : 'bg-background text-muted-foreground border-border hover:text-foreground'
                  ]"
                  @click.stop="toggleBuilder(`cmd:${item.record.id}`)"
                >
                  <SlidersHorizontal class="w-3 h-3" />
                  <span>{{ t('common.lookup.fillParams') }}</span>
                </button>
                <button
                  v-if="item.record.subs?.length"
                  type="button"
                  class="inline-flex items-center gap-0.5 h-6 px-1.5 rounded text-[11px] text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                  @click.stop="toggleCmdExpand(item.record.id, isCmdExpanded(item))"
                >
                  <ChevronDown v-if="isCmdExpanded(item)" class="w-3.5 h-3.5" />
                  <ChevronRight v-else class="w-3.5 h-3.5" />
                  <span>{{ item.record.subs.length }}</span>
                </button>
                <button
                  type="button"
                  class="inline-flex items-center justify-center h-6 w-6 rounded text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                  @click.stop="copyText(item.record.syntax, item.key)"
                >
                  <Check v-if="copiedKey === item.key" class="w-3.5 h-3.5 text-primary" />
                  <Copy v-else class="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <CommandParamBuilder
              v-if="openBuilderKey === `cmd:${item.record.id}`"
              :key="`cmd:${item.record.id}`"
              :parsed="getCachedParsedSyntax(item.record.syntax, Boolean(item.record.subs?.length))"
              @copy="(built) => copyText(built, `built:${item.record.id}`)"
            />

            <!-- 子指令缩进列表 -->
            <div
              v-if="item.record.subs?.length && isCmdExpanded(item)"
              class="mt-2 ml-1 pl-3 border-l-2 border-border flex flex-col gap-1"
            >
              <div
                v-for="sub in item.record.subs"
                :key="sub.name"
                :class="[
                  'px-2 py-1.5 rounded text-[11px] transition-colors',
                  item.matchedSubNames.includes(sub.name) ? 'bg-info-soft/70' : 'hover:bg-background'
                ]"
              >
                <div class="flex items-center justify-between gap-2">
                  <div class="min-w-0 flex-1 flex flex-col gap-0.5">
                    <div class="flex items-baseline gap-2 flex-wrap">
                      <button
                        v-if="getCachedParsedSyntax(sub.syntax).canFill"
                        type="button"
                        class="text-left font-mono font-semibold text-foreground hover:text-primary transition-colors cursor-pointer"
                        @click.stop="toggleBuilder(`sub:${item.record.id}:${sub.name}`)"
                      >
                        {{ sub.syntax }}
                      </button>
                      <code v-else class="font-mono font-semibold text-foreground select-text">{{ sub.syntax }}</code>
                      <span class="text-muted-foreground select-text">{{ sub.desc }}</span>
                    </div>
                    <div v-if="sub.perms?.length" class="flex items-center gap-2 flex-wrap">
                      <button
                        v-for="sp in sub.perms"
                        :key="sp"
                        type="button"
                        class="text-[10px] font-mono text-info-foreground hover:underline cursor-pointer"
                        @click.stop="copyText(sp, `subperm:${item.record.id}:${sub.name}:${sp}`)"
                      >
                        {{ sp }}
                      </button>
                    </div>
                  </div>
                  <div class="flex items-center gap-1 shrink-0">
                    <button
                      v-if="getCachedParsedSyntax(sub.syntax).canFill"
                      type="button"
                      :class="[
                        'inline-flex items-center h-5 px-1.5 rounded text-[10px] border transition-colors cursor-pointer',
                        openBuilderKey === `sub:${item.record.id}:${sub.name}`
                          ? 'bg-info-soft text-info-foreground border-info-border font-semibold'
                          : 'bg-background text-muted-foreground border-border hover:text-foreground'
                      ]"
                      @click.stop="toggleBuilder(`sub:${item.record.id}:${sub.name}`)"
                    >
                      {{ t('common.lookup.fillParams') }}
                    </button>
                    <button
                      type="button"
                      class="p-1 rounded text-muted-foreground hover:text-foreground cursor-pointer"
                      @click.stop="copyText(sub.syntax, `sub:${item.record.id}:${sub.name}`)"
                    >
                      <Check v-if="copiedKey === `sub:${item.record.id}:${sub.name}`" class="w-3 h-3 text-primary" />
                      <Copy v-else class="w-3 h-3" />
                    </button>
                  </div>
                </div>

                <CommandParamBuilder
                  v-if="openBuilderKey === `sub:${item.record.id}:${sub.name}`"
                  :key="`sub:${item.record.id}:${sub.name}`"
                  :parsed="getCachedParsedSyntax(sub.syntax)"
                  @copy="(built) => copyText(built, `builtsub:${item.record.id}:${sub.name}`)"
                />
              </div>
            </div>
          </div>

          <!-- 2. TShock 权限（左右平衡两栏排版） -->
          <div
            v-else-if="item.type === 'perm'"
            class="px-3 py-2.5 flex items-center justify-between gap-3 hover:bg-background transition-colors cursor-pointer"
            @click="copyText(item.record.node, item.key)"
          >
            <div class="min-w-0 flex-1 flex flex-col gap-0.5">
              <code class="text-xs font-bold font-mono text-primary select-text break-all">
                {{ item.record.node }}
              </code>
              <p class="text-xs text-foreground/85 leading-snug select-text">
                {{ preferZh ? item.record.desc : item.record.descEn }}
              </p>
            </div>

            <div class="flex items-center gap-1.5 shrink-0">
              <span
                v-if="item.record.kind === 'passive'"
                class="px-1.5 py-0.5 rounded text-[10px] font-medium bg-muted border border-border text-muted-foreground"
              >
                {{ t('common.lookup.commandless') }}
              </span>
              <div v-else-if="item.record.cmds?.length" class="hidden sm:flex items-center gap-1">
                <button
                  v-for="cRef in item.record.cmds.slice(0, 2)"
                  :key="cRef"
                  type="button"
                  class="h-6 px-1.5 rounded text-[11px] font-mono bg-background border border-border text-foreground-soft hover:text-primary hover:border-primary/50 transition-colors cursor-pointer"
                  @click.stop="jumpToCommand(cRef)"
                >
                  /{{ cRef }}
                </button>
              </div>
              <span class="inline-flex items-center justify-center w-6 h-6 text-muted-foreground">
                <Check v-if="copiedKey === item.key" class="w-3.5 h-3.5 text-primary" />
                <Copy v-else class="w-3.5 h-3.5" />
              </span>
            </div>
          </div>

          <!-- 3. 词缀 ID（展示具体属性效果，纯查阅不绑定点按复制） -->
          <div
            v-else-if="item.type === 'prefix'"
            class="px-3 py-2 flex items-center justify-between gap-3"
          >
            <div class="min-w-0 flex-1 flex flex-col gap-0.5">
              <div class="flex items-center gap-1.5 flex-wrap">
                <span class="text-xs font-bold select-text">{{ item.record.name }}</span>
                <span
                  v-if="item.record.isGod"
                  class="text-[10px] px-1 rounded font-bold bg-amber-100 text-amber-800 border border-amber-300 shrink-0"
                >
                  {{ t('player.prefix.bisBadge') }}
                </span>
              </div>
              <p class="text-[11px] text-muted-foreground leading-snug select-text">
                {{ formatPrefixStats(item.record.id) || item.record.en }}
              </p>
            </div>
            <code class="w-12 text-right font-mono text-xs font-bold text-info-foreground tabular-nums shrink-0 select-text">
              #{{ item.record.id }}
            </code>
          </div>

          <!-- 4. 物块 / NPC / 物品 / Buff ID 行 -->
          <div
            v-else
            class="px-3 py-2 flex items-center justify-between gap-2.5 hover:bg-background transition-colors cursor-pointer"
            @click="copyText(String(item.record.id), item.key)"
          >
            <div class="flex items-center gap-2.5 min-w-0 flex-1">
              <div class="w-7 h-7 rounded bg-muted border border-border flex items-center justify-center shrink-0">
                <div v-if="item.type === 'item'" :style="getItemSpriteStyle(item.record.id, 22)"></div>
                <div v-else-if="item.type === 'npc'" :style="getNpcSpriteStyle(item.record.id, item.record.spr, 22)"></div>
                <div v-else-if="item.type === 'buff'" :style="getBuffSpriteStyle(item.record.id, 22)"></div>
                <div v-else-if="item.type === 'tile' && item.record.itemId" :style="getItemSpriteStyle(item.record.itemId, 22)"></div>
                <span
                  v-else-if="item.type === 'tile'"
                  class="w-4 h-4 rounded-xs border border-black/15"
                  :style="{ backgroundColor: formatRgb(item.record.color) }"
                ></span>
              </div>

              <div class="min-w-0 flex-1 flex items-baseline gap-2 truncate">
                <span
                  class="text-xs font-bold truncate select-text"
                  :style="item.type === 'item' ? { color: getItemRarityColor(item.record.rarity) } : undefined"
                >
                  {{ getIdDisplayName(item) }}
                </span>
                <span
                  v-if="item.type === 'npc' && duplicateNpcNames.has(item.displayName) && item.record.key"
                  class="text-[11px] font-mono text-muted-foreground shrink-0"
                >
                  {{ item.record.key }}
                </span>
                <span
                  v-else-if="item.type === 'buff' && item.record.tip"
                  class="text-[11px] text-muted-foreground truncate"
                >
                  {{ item.record.tip }}
                </span>
              </div>
            </div>

            <div class="flex items-center gap-1.5 shrink-0">
              <button
                v-for="act in getIdQuickActions(item)"
                :key="act.key"
                type="button"
                class="h-6 px-1.5 rounded text-[11px] font-mono bg-background border border-border text-muted-foreground hover:text-primary hover:border-primary/50 transition-colors cursor-pointer"
                :title="act.command"
                @click.stop="copyText(act.command, act.key)"
              >
                {{ copiedKey === act.key ? '✓' : act.label }}
              </button>
              <code class="w-12 text-right font-mono text-xs font-bold text-info-foreground tabular-nums">
                {{ copiedKey === item.key ? '✓' : `#${item.record.id}` }}
              </code>
            </div>
          </div>
        </template>

        <div v-if="searchOutput.totalMatched > searchOutput.items.length" class="py-2.5 flex justify-center">
          <Button
            variant="outline"
            size="sm"
            class="h-7 text-xs border-border bg-background hover:bg-muted"
            @click="displayLimit += 120"
          >
            {{ t('common.lookup.loadMore', { shown: searchOutput.items.length, total: searchOutput.totalMatched }) }}
          </Button>
        </div>
      </div>
    </div>
  </div>
</template>
