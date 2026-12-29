<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { FolderOpen, Plus, RefreshCw, Upload, X } from 'lucide-vue-next';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import GameSettingsPanel from './GameSettingsPanel.vue';
import GameSecretSeedsCard from './GameSecretSeedsCard.vue';
import GameRawConfigCard from './GameRawConfigCard.vue';
import ResourcePacksPanel from './ResourcePacksPanel.vue';
import AchievementsPanel from './AchievementsPanel.vue';
import ServersPanel from './ServersPanel.vue';
import FavoritesPanel from './FavoritesPanel.vue';
import ControlsPanel from './ControlsPanel.vue';
import {
  clearAllGameStates,
  isAnyGameFileModified,
  setAchievementsState,
  setFavoritesState,
  setGameConfigState,
  setInputProfilesState,
  setMobileLayoutState,
  setServersState,
  showToast,
  store,
} from '@/store';
import { parseAchievementsBytes } from '@/core/achievements';
import { parseServersDat } from '@/core/serversDat';
import { parseFavoritesJson } from '@/core/favoritesJson';
import { parseInputProfiles } from '@/core/inputProfiles';
import { getResourcePacksConfig, parseGameConfig } from '@/core/gameConfig';
import { getItemSpriteStyle } from '@/utils/sprite';
import SlidingIndicator from '@/components/ui/SlidingIndicator.vue';
import { useSlidingTabs } from '@/utils/motion';
import {
  addCustomGameRoot,
  discoverGameRootSources,
  formatGameRootLabel,
  pickGameRootFolder,
  readAchievementsRawBytes,
  readActiveGameRootId,
  readFavoritesText,
  readGameConfigText,
  readInputProfilesText,
  readMobileLayoutText,
  readServersRawBytes,
  removeCustomGameRoot,
  writeActiveGameRootId,
  type GameRootSource,
} from '@/platform/gameRoot';
import { hasNativeLibrary } from '@/platform/saveStorage';

const { t } = useI18n();
const nativeLibrary = hasNativeLibrary();

const SINGLE_FILE_SOURCE_ID = '__single_file__';

const sources = ref<GameRootSource[]>([]);
const activeSourceId = ref('');
const loadingSources = ref(false);
const loadingConfig = ref(false);
const loadError = ref<string | null>(null);
const refreshTick = ref(0);
const fileInputRef = ref<HTMLInputElement | null>(null);
let loadToken = 0;
let discoverToken = 0;

const activeSource = computed<GameRootSource | null>(
  () => sources.value.find((s) => s.id === activeSourceId.value) ?? null
);
const config = computed(() => store.gameConfig);

const showPacksTab = computed(() => {
  void store.gameConfigVersion;
  if (!config.value) return false;
  return config.value.platform === 'pc' || getResourcePacksConfig(config.value).length > 0;
});

const enabledPacksCount = computed(() => {
  void store.gameConfigVersion;
  if (!config.value) return 0;
  return getResourcePacksConfig(config.value).filter((p) => p.Enabled).length;
});

const gameSubTabs = computed(() =>
  [
    { id: 'settings' as const, itemId: 1344, label: t('common.gameConfig.tabs.settings'), visible: true, badge: 0 },
    { id: 'packs' as const, itemId: 1071, label: t('common.gameConfig.tabs.packs'), visible: showPacksTab.value, badge: enabledPacksCount.value },
    { id: 'achievements' as const, itemId: 1360, label: t('common.gameConfig.tabs.achievements'), visible: true, badge: 0 },
    { id: 'servers' as const, itemId: 3099, label: t('common.gameConfig.tabs.servers'), visible: true, badge: 0 },
    { id: 'favorites' as const, itemId: 75, label: t('common.gameConfig.tabs.favorites'), visible: true, badge: 0 },
    { id: 'controls' as const, itemId: 3611, label: t('common.gameConfig.tabs.controls'), visible: true, badge: 0 },
  ].filter((tab) => tab.visible)
);

const {
  barRef: subTabBarRef,
  indicator: subTabIndicator,
  animClass: subTabAnimClass,
  tabAttr: subTabAttr,
} = useSlidingTabs({
  order: ['settings', 'packs', 'achievements', 'servers', 'favorites', 'controls'] as const,
  current: () => store.gameActiveSubTab,
  deps: [() => gameSubTabs.value],
  mode: 'underline',
});

async function applySettled<T>(
  result: PromiseSettledResult<T>,
  onOk: (val: T) => void | Promise<void>,
  onFail: () => void
) {
  if (result.status !== 'fulfilled') {
    onFail();
    return;
  }
  try {
    await onOk(result.value);
  } catch {
    onFail();
  }
}

function confirmIfDirty(action: () => void) {
  if (isAnyGameFileModified()) {
    store.unsavedConfirm = {
      message: t('common.gameConfig.unsavedSwitchConfirm'),
      onConfirm: action,
    };
    return;
  }
  action();
}

async function loadFromSource(source: GameRootSource) {
  const token = ++loadToken;
  loadingConfig.value = true;
  loadError.value = null;
  try {
    const isMobile = source.platformHint === 'mobile';
    const layoutKind = store.mobileLayoutKind;
    const [cfgRes, achRes, favRes, srvRes, inpRes, layoutRes] = await Promise.allSettled([
      readGameConfigText(source),
      readAchievementsRawBytes(source),
      readFavoritesText(source),
      readServersRawBytes(source),
      isMobile ? Promise.reject(new Error('skip')) : readInputProfilesText(source),
      isMobile ? readMobileLayoutText(source, layoutKind) : Promise.reject(new Error('skip')),
    ]);
    if (token !== loadToken) return;

    const steamAccountId = source.kindTag === 'steam' ? source.accountId : undefined;
    let parsedAch: Awaited<ReturnType<typeof parseAchievementsBytes>> | null = null;
    if (achRes.status === 'fulfilled') {
      try {
        parsedAch = await parseAchievementsBytes(
          achRes.value.bytes,
          steamAccountId ? { steamAccountId } : undefined
        );
      } catch {
        parsedAch = null;
      }
    }
    if (token !== loadToken) return;

    store.gameLoadedSourceId = source.id;

    await applySettled(
      cfgRes,
      (v) => setGameConfigState(parseGameConfig(v.text), { fileName: 'config.json', source }),
      () => {
        setGameConfigState(null);
        loadError.value = t('common.gameConfig.configNotFound');
      }
    );

    if (parsedAch) {
      setAchievementsState(parsedAch, {
        fileName: source.achievementsFileName || 'achievements.dat',
        source,
      });
    } else {
      setAchievementsState(null);
    }

    await applySettled(
      favRes,
      (v) => setFavoritesState(parseFavoritesJson(v.text), { fileName: 'favorites.json', source }),
      () => setFavoritesState(null)
    );

    await applySettled(
      srvRes,
      (v) =>
        setServersState(parseServersDat(v.bytes), {
          fileName: v.fileName || 'servers.dat',
          relPath: v.relPath || v.fileName || 'servers.dat',
          source,
        }),
      () => setServersState(null)
    );

    if (isMobile) {
      setInputProfilesState(null);
      setMobileLayoutState(layoutRes.status === 'fulfilled' ? layoutRes.value.text : null, {
        kind: layoutKind,
        source,
        modified: false,
      });
    } else {
      setMobileLayoutState(null, { kind: 'virtualControls', source: null });
      await applySettled(
        inpRes,
        (v) =>
          setInputProfilesState(parseInputProfiles(v.text), {
            fileName: 'input profiles.json',
            source,
          }),
        () => setInputProfilesState(null)
      );
    }
  } finally {
    if (token === loadToken) loadingConfig.value = false;
  }
}

async function syncSources(options: { forceReload: boolean; preferredId?: string }) {
  if (!nativeLibrary) return;
  const dToken = ++discoverToken;
  loadingSources.value = true;
  try {
    const list = await discoverGameRootSources();
    if (dToken !== discoverToken) return;
    sources.value = list;
    if (!options.forceReload && store.gameLoadedSourceId === SINGLE_FILE_SOURCE_ID && store.gameConfig) {
      activeSourceId.value = '';
      return;
    }
    const savedId = options.preferredId ?? readActiveGameRootId();
    const matched = list.find((s) => s.id === savedId) ?? list[0] ?? null;
    activeSourceId.value = matched ? matched.id : '';
    if (matched) {
      writeActiveGameRootId(matched.id);
      if (options.forceReload || store.gameLoadedSourceId !== matched.id) {
        await loadFromSource(matched);
      }
    } else {
      loadToken++;
      clearAllGameStates();
    }
  } finally {
    if (dToken === discoverToken) loadingSources.value = false;
  }
}

function handleRefreshSources() {
  confirmIfDirty(() => {
    refreshTick.value++;
    void syncSources({ forceReload: true });
  });
}

function selectSource(id: string) {
  const target = sources.value.find((s) => s.id === id);
  if (!target) return;
  if (id === activeSourceId.value && store.gameLoadedSourceId === id) return;
  confirmIfDirty(() => {
    activeSourceId.value = id;
    writeActiveGameRootId(id);
    void loadFromSource(target);
  });
}

async function handleAddFolder() {
  const dir = await pickGameRootFolder();
  if (!dir) return;
  const added = addCustomGameRoot(dir);
  const dToken = ++discoverToken;
  const list = await discoverGameRootSources();
  if (dToken !== discoverToken) return;
  sources.value = list;
  selectSource(added.id);
}

async function handleRemoveFolder(id: string) {
  const doRemove = async () => {
    removeCustomGameRoot(id);
    const wasActive = activeSourceId.value === id;
    if (wasActive) {
      activeSourceId.value = '';
      writeActiveGameRootId('');
      await syncSources({ forceReload: true });
    } else {
      const dToken = ++discoverToken;
      const list = await discoverGameRootSources();
      if (dToken === discoverToken) sources.value = list;
    }
  };
  if (activeSourceId.value === id) {
    confirmIfDirty(() => {
      void doRemove();
    });
    return;
  }
  await doRemove();
}

function triggerPickSingleFile() {
  confirmIfDirty(() => {
    fileInputRef.value?.click();
  });
}

async function onSingleFileSelected(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  try {
    const parsed = parseGameConfig(await file.text());
    loadToken++;
    clearAllGameStates();
    activeSourceId.value = '';
    store.gameLoadedSourceId = SINGLE_FILE_SOURCE_ID;
    setGameConfigState(parsed, { fileName: file.name || 'config.json', source: null });
    store.gameActiveSubTab = 'settings';
    loadError.value = null;
    showToast(t('common.gameConfig.loadedSingleFileToast', { name: file.name || 'config.json' }));
  } catch (err: unknown) {
    showToast(
      t('common.gameConfig.parseFailedToast', {
        error: err instanceof Error ? err.message : String(err),
      })
    );
  }
}

watch(showPacksTab, (visible) => {
  if (!visible && store.gameActiveSubTab === 'packs') {
    store.gameActiveSubTab = 'settings';
  }
});

onMounted(() => {
  if (nativeLibrary) void syncSources({ forceReload: false });
});
</script>

<template>
  <div class="flex flex-col gap-3">
    <input
      ref="fileInputRef"
      type="file"
      accept=".json,application/json"
      class="hidden"
      @change="onSingleFileSelected"
    />

    <!-- 紧凑目录源栏 -->
    <div v-if="nativeLibrary" class="flex items-center gap-1.5">
      <div class="flex items-center gap-1.5 flex-1 min-w-0 overflow-x-auto pb-0.5 no-scrollbar">
        <div
          v-for="src in sources"
          :key="src.id"
          :title="src.configDir || src.accountDir"
          :class="[
            'inline-flex items-center rounded-full text-xs font-medium whitespace-nowrap border transition-colors shrink-0',
            activeSourceId === src.id
              ? 'bg-primary border-primary text-white shadow-2xs font-semibold'
              : 'bg-card border-border text-foreground-soft hover:bg-background'
          ]"
        >
          <button
            type="button"
            class="px-2.5 py-1 cursor-pointer"
            :class="src.isCustom ? 'pr-1' : ''"
            @click="selectSource(src.id)"
          >
            {{ formatGameRootLabel(src, sources) }}
          </button>
          <button
            v-if="src.isCustom"
            type="button"
            :title="t('common.sourceBar.removeFolder')"
            class="pr-2 pl-0.5 py-1 opacity-75 hover:opacity-100 cursor-pointer"
            @click.stop="handleRemoveFolder(src.id)"
          >
            <X class="w-3 h-3" />
          </button>
        </div>

        <button
          type="button"
          class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap border border-dashed border-border bg-background/80 text-foreground-soft hover:text-foreground hover:border-primary transition-colors cursor-pointer shrink-0"
          @click="handleAddFolder"
        >
          <Plus class="w-3 h-3" />
          <span>{{ t('common.sourceBar.addFolder') }}</span>
        </button>
      </div>

      <div class="flex items-center gap-1 shrink-0">
        <button
          type="button"
          :title="t('common.gameConfig.openSingleConfig')"
          class="inline-flex items-center justify-center w-7 h-7 rounded-lg text-foreground-soft hover:text-foreground hover:bg-muted/70 transition-colors cursor-pointer"
          @click="triggerPickSingleFile"
        >
          <FolderOpen class="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          class="inline-flex items-center justify-center w-7 h-7 rounded-lg text-foreground-soft hover:text-foreground hover:bg-muted/70 transition-colors cursor-pointer disabled:opacity-50"
          :title="t('common.sourceBar.refreshList')"
          :disabled="loadingSources || loadingConfig"
          @click="handleRefreshSources"
        >
          <RefreshCw class="w-3.5 h-3.5" :class="loadingSources || loadingConfig ? 'animate-spin' : ''" />
        </button>
      </div>
    </div>

    <!-- 子标签页 -->
    <div ref="subTabBarRef" class="relative flex items-center gap-1 shadow-[inset_0_-1px_0_0_rgb(var(--tf-border))] overflow-x-auto overflow-y-hidden no-scrollbar">
      <SlidingIndicator :state="subTabIndicator" class="bg-primary" />
      <button
        v-for="tab in gameSubTabs"
        :key="tab.id"
        type="button"
        :data-tab-active="subTabAttr(tab.id)"
        :class="[
          'relative flex items-center gap-1.5 px-3 py-2 text-xs whitespace-nowrap transition-colors duration-150 cursor-pointer border-b-2 rounded-t-lg shrink-0',
          store.gameActiveSubTab === tab.id
            ? ['text-info-foreground bg-card/80 font-semibold', subTabIndicator.fallback('border-primary', 'border-transparent')]
            : 'border-transparent text-muted-foreground font-semibold hover:text-foreground hover:bg-muted/40'
        ]"
        @click="store.gameActiveSubTab = tab.id"
      >
        <span
          class="inline-block shrink-0 drop-shadow-[0_1px_1px_rgba(0,0,0,0.12)]"
          :style="getItemSpriteStyle(tab.itemId, 16)"
        ></span>
        <span>{{ tab.label }}</span>
        <span
          v-if="tab.badge > 0"
          class="px-1.5 py-0.2 rounded-full text-[10px] bg-info-soft text-info-foreground font-semibold"
        >
          {{ tab.badge }}
        </span>
      </button>
    </div>

    <div :key="store.gameActiveSubTab" :class="subTabAnimClass">
    <AchievementsPanel v-if="store.gameActiveSubTab === 'achievements'" />
    <ServersPanel v-else-if="store.gameActiveSubTab === 'servers'" :source="activeSource" />
    <FavoritesPanel
      v-else-if="store.gameActiveSubTab === 'favorites'"
      :source="activeSource"
      :refresh-tick="refreshTick"
    />
    <ControlsPanel v-else-if="store.gameActiveSubTab === 'controls'" :source="activeSource" />

    <!-- 空状态 / Web 单文件导入 -->
    <Card v-else-if="!config" class="bg-card border-dashed border-border shadow-sm">
      <CardContent class="p-8 text-center flex flex-col items-center gap-3">
        <span :style="getItemSpriteStyle(1344, 32)"></span>
        <p class="text-xs font-bold text-foreground">
          {{ loadError || t('common.gameConfig.emptyTitle') }}
        </p>
        <div class="flex items-center gap-2 flex-wrap justify-center">
          <Button
            variant="default"
            size="sm"
            class="h-8 text-xs bg-primary hover:bg-primary-hover text-white gap-1.5"
            @click="triggerPickSingleFile"
          >
            <Upload class="w-3.5 h-3.5" />
            <span>{{ t('common.gameConfig.pickConfigFile') }}</span>
          </Button>
          <Button
            v-if="nativeLibrary"
            variant="outline"
            size="sm"
            class="h-8 text-xs border-border bg-card text-foreground hover:bg-muted gap-1.5"
            @click="handleAddFolder"
          >
            <Plus class="w-3.5 h-3.5" />
            <span>{{ t('common.sourceBar.addFolder') }}</span>
          </Button>
        </div>
      </CardContent>
    </Card>

    <template v-else>
      <ResourcePacksPanel
        v-if="store.gameActiveSubTab === 'packs' && showPacksTab"
        :config-dir="activeSource?.configDir ?? null"
        :workshop-packs-dir="activeSource?.workshopPacksDir ?? null"
        :refresh-tick="refreshTick"
      />

      <div v-else class="flex flex-col gap-3">
        <GameSettingsPanel />
        <GameSecretSeedsCard />
        <GameRawConfigCard />
      </div>
    </template>
    </div>
  </div>
</template>
