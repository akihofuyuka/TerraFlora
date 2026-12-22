<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { Loader2, Plus, Search, Star, Trash2, Upload, X } from 'lucide-vue-next';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import WorldTreeIcon from '@/components/world/WorldTreeIcon.vue';
import { setFavoritesState, showToast, store, touchFavorites } from '@/store';
import {
  createEmptyFavoritesFile,
  listFavoriteEntries,
  parseFavoritesJson,
  pruneUnstarredFavorites,
  removeFavoriteEntry,
  setFavoriteEntry,
  type FavoriteCategory,
} from '@/core/favoritesJson';
import { getWorldSizeKind, type WldHeaderInfo } from '@/core/wld';
import {
  difficultyLabel,
  getCachedAvatar,
  getPlayerScreenSnapshot,
  loadPlayerLibrarySummaries,
  setCachedAvatar,
  type PlayerLibrarySummary,
} from '@/platform/playerLibrary';
import {
  loadWorldLibrarySummaries,
  type WorldLibrarySummary,
} from '@/platform/worldLibrary';
import { listGameRootSaveLibrary, type GameRootSource } from '@/platform/gameRoot';
import { AVATAR_HEIGHT, AVATAR_WIDTH, prepareCharacterAvatar } from '@/utils/avatar';
import { getItemSpriteStyle } from '@/utils/sprite';

const DIR_CACHE_TTL_MS = 30_000;

const dirSummaryCache = new Map<
  string,
  { players: PlayerLibrarySummary[]; worlds: WorldLibrarySummary[]; fetchedAt: number }
>();

function normDir(p: string): string {
  return p.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
}

interface UnifiedFavoriteRow {
  cat: FavoriteCategory;
  fileName: string;
  displayName: string;
  showFileName: boolean;
  metaText: string;
  metaToneClass: string;
  starred: boolean;
  inFavoritesFile: boolean;
  existsOnDisk: boolean;
  modifiedMs: number;
  avatarUrl: string | null;
  worldHeader: WldHeaderInfo | null;
}

const props = defineProps<{
  source: GameRootSource | null;
  refreshTick?: number;
}>();

const { t } = useI18n();

const search = ref('');
const statusFilter = ref<'all' | 'starred' | 'unstarred'>('all');
const showManualAdd = ref(false);
const addCategory = ref<FavoriteCategory>('Player');
const addFileName = ref('');
const fileInputRef = ref<HTMLInputElement | null>(null);

const scanning = ref(false);
const avatarTick = ref(0);
const playerSummaries = ref<PlayerLibrarySummary[]>([]);
const worldSummaries = ref<WorldLibrarySummary[]>([]);

let scanToken = 0;

const file = computed(() => store.favorites);

function stripSaveExt(name: string): string {
  return name.replace(/\.(plr|wld)$/i, '');
}

function playerDifficultyTone(code: number): string {
  switch (code) {
    case 3:
      return 'bg-info-soft text-info-foreground border-info-border';
    case 2:
      return 'bg-danger-soft text-danger-foreground border-highlight/60';
    case 1:
      return 'bg-warning-soft text-warning-foreground border-[#F0D5A8]';
    default:
      return 'bg-background text-foreground-soft border-border';
  }
}

const WORLD_MODE_KEYS: Record<number, string> = {
  0: 'world.mode.classicShort',
  1: 'world.mode.expertShort',
  2: 'world.mode.masterShort',
  3: 'world.mode.journeyShort',
};

const WORLD_SIZE_KEYS: Record<string, string> = {
  small: 'world.size.smallShort',
  medium: 'world.size.mediumShort',
  large: 'world.size.largeShort',
  custom: 'world.size.customShort',
};

function worldModeLabel(mode: number | null | undefined): string {
  return mode !== null && mode !== undefined && WORLD_MODE_KEYS[mode] ? t(WORLD_MODE_KEYS[mode]) : '';
}

function worldSizeLabel(header: WldHeaderInfo | null): string {
  if (!header) return '';
  const kind = header.sizeKind ?? getWorldSizeKind(header.maxTilesX, header.maxTilesY);
  return kind && WORLD_SIZE_KEYS[kind] ? t(WORLD_SIZE_KEYS[kind]) : '';
}

interface DiskRowInput {
  fileName: string;
  inGameName: string;
  metaText: string;
  metaToneClass: string;
  modifiedMs: number;
  avatarUrl: string | null;
  worldHeader: WldHeaderInfo | null;
}

function mergeFavoriteRows(cat: FavoriteCategory, diskItems: DiskRowInput[]): UnifiedFavoriteRow[] {
  const favEntries = file.value ? listFavoriteEntries(file.value, cat) : [];
  const favMap = new Map(favEntries.map((f) => [f.fileName.toLowerCase(), f]));
  const seen = new Set<string>();
  const rows: UnifiedFavoriteRow[] = [];

  for (const item of diskItems) {
    const key = item.fileName.toLowerCase();
    seen.add(key);
    const fav = favMap.get(key);
    const baseName = stripSaveExt(item.fileName);
    rows.push({
      cat,
      fileName: fav?.fileName ?? item.fileName,
      displayName: item.inGameName || baseName,
      showFileName: Boolean(item.inGameName && item.inGameName.toLowerCase() !== baseName.toLowerCase()),
      metaText: item.metaText,
      metaToneClass: item.metaToneClass,
      starred: fav?.starred ?? false,
      inFavoritesFile: Boolean(fav),
      existsOnDisk: true,
      modifiedMs: item.modifiedMs,
      avatarUrl: item.avatarUrl,
      worldHeader: item.worldHeader,
    });
  }

  for (const f of favEntries) {
    if (seen.has(f.fileName.toLowerCase())) continue;
    rows.push({
      cat,
      fileName: f.fileName,
      displayName: stripSaveExt(f.fileName),
      showFileName: false,
      metaText: '',
      metaToneClass: '',
      starred: f.starred,
      inFavoritesFile: true,
      existsOnDisk: false,
      modifiedMs: 0,
      avatarUrl: null,
      worldHeader: null,
    });
  }

  return sortRows(rows);
}

const allPlayerRows = computed<UnifiedFavoriteRow[]>(() => {
  void store.favoritesVersion;
  void avatarTick.value;
  const diskItems: DiskRowInput[] = [];
  for (const s of playerSummaries.value) {
    const fileName = s.item.primary?.name ?? s.previewName;
    if (!fileName) continue;
    diskItems.push({
      fileName,
      inGameName: s.player?.name?.trim() || '',
      metaText: s.player ? difficultyLabel(s.player.difficulty) : '',
      metaToneClass: s.player ? playerDifficultyTone(s.player.difficulty) : '',
      modifiedMs: s.modifiedMs,
      avatarUrl: getCachedAvatar(s.cacheKey),
      worldHeader: null,
    });
  }
  return mergeFavoriteRows('Player', diskItems);
});

const allWorldRows = computed<UnifiedFavoriteRow[]>(() => {
  void store.favoritesVersion;
  const diskItems: DiskRowInput[] = [];
  for (const s of worldSummaries.value) {
    const fileName = s.item.primary?.name ?? s.previewName;
    if (!fileName) continue;
    const parts = [worldModeLabel(s.header?.gameMode), worldSizeLabel(s.header)].filter(Boolean);
    diskItems.push({
      fileName,
      inGameName: s.header?.worldName?.trim() || '',
      metaText: parts.join(' · '),
      metaToneClass: 'bg-background text-foreground-soft border-border',
      modifiedMs: s.modifiedMs,
      avatarUrl: null,
      worldHeader: s.header,
    });
  }
  return mergeFavoriteRows('World', diskItems);
});

function sortRows(rows: UnifiedFavoriteRow[]): UnifiedFavoriteRow[] {
  return rows.sort((a, b) => {
    if (a.starred !== b.starred) return a.starred ? -1 : 1;
    if (a.existsOnDisk !== b.existsOnDisk) return a.existsOnDisk ? -1 : 1;
    if (a.modifiedMs !== b.modifiedMs) return b.modifiedMs - a.modifiedMs;
    return a.displayName.localeCompare(b.displayName);
  });
}

function applyFilters(rows: UnifiedFavoriteRow[]): UnifiedFavoriteRow[] {
  const q = search.value.trim().toLowerCase();
  return rows.filter((row) => {
    if (statusFilter.value === 'starred' && !row.starred) return false;
    if (statusFilter.value === 'unstarred' && row.starred) return false;
    if (!q) return true;
    return (
      row.displayName.toLowerCase().includes(q) ||
      row.fileName.toLowerCase().includes(q)
    );
  });
}

const filteredPlayerRows = computed(() => applyFilters(allPlayerRows.value));
const filteredWorldRows = computed(() => applyFilters(allWorldRows.value));

const totalStarredCount = computed(
  () =>
    allPlayerRows.value.filter((r) => r.starred).length +
    allWorldRows.value.filter((r) => r.starred).length
);

const totalRowCount = computed(
  () => allPlayerRows.value.length + allWorldRows.value.length
);

const unstarredInFileCount = computed(() => {
  void store.favoritesVersion;
  if (!file.value) return 0;
  return (
    listFavoriteEntries(file.value, 'Player').filter((f) => !f.starred).length +
    listFavoriteEntries(file.value, 'World').filter((f) => !f.starred).length
  );
});

const groups = computed(() => [
  {
    cat: 'Player' as const,
    label: t('common.nav.player'),
    spriteId: 29,
    allCount: allPlayerRows.value.length,
    starredCount: allPlayerRows.value.filter((r) => r.starred).length,
    items: filteredPlayerRows.value,
  },
  {
    cat: 'World' as const,
    label: t('common.nav.world'),
    spriteId: 27,
    allCount: allWorldRows.value.length,
    starredCount: allWorldRows.value.filter((r) => r.starred).length,
    items: filteredWorldRows.value,
  },
]);

function ensureFile() {
  if (!store.favorites) {
    setFavoritesState(createEmptyFavoritesFile(), {
      fileName: 'favorites.json',
      source: props.source,
    });
  }
}

function normalizeName(raw: string, cat: FavoriteCategory): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const ext = cat === 'Player' ? '.plr' : '.wld';
  return trimmed.toLowerCase().endsWith(ext) ? trimmed : `${trimmed}${ext}`;
}

function addFavorite() {
  const fileName = normalizeName(addFileName.value, addCategory.value);
  if (!fileName) return;
  ensureFile();
  setFavoriteEntry(store.favorites!, addCategory.value, fileName, true);
  addFileName.value = '';
  touchFavorites();
}

function toggleRowStar(row: UnifiedFavoriteRow) {
  ensureFile();
  setFavoriteEntry(store.favorites!, row.cat, row.fileName, !row.starred);
  touchFavorites();
}

function removeFav(cat: FavoriteCategory, fileName: string) {
  if (!store.favorites) return;
  removeFavoriteEntry(store.favorites, cat, fileName);
  touchFavorites();
}

function pruneUnstarred() {
  if (!store.favorites) return;
  const count = pruneUnstarredFavorites(store.favorites);
  if (count > 0) {
    touchFavorites();
    showToast(t('common.gameConfig.extras.prunedFavoritesToast', { count }));
  }
}

async function onImportFile(e: Event) {
  const input = e.target as HTMLInputElement;
  const picked = input.files?.[0];
  input.value = '';
  if (!picked) return;
  try {
    const parsed = parseFavoritesJson(await picked.text());
    setFavoritesState(parsed, {
      fileName: picked.name || 'favorites.json',
      source: props.source,
    });
    if (props.source) touchFavorites();
    showToast(t('common.gameConfig.loadedSingleFileToast', { name: picked.name }));
  } catch (err: unknown) {
    showToast(
      t('common.gameConfig.extras.parseFailedToast', {
        name: picked.name,
        error: err instanceof Error ? err.message : String(err),
      })
    );
  }
}

async function hydrateMissingAvatars(summaries: PlayerLibrarySummary[], token: number) {
  const missing = summaries.filter((s) => s.player && !getCachedAvatar(s.cacheKey));
  if (missing.length === 0 || typeof document === 'undefined') return;
  const canvas = document.createElement('canvas');
  canvas.width = AVATAR_WIDTH;
  canvas.height = AVATAR_HEIGHT;
  for (const s of missing) {
    if (token !== scanToken || !s.player) return;
    if (getCachedAvatar(s.cacheKey)) continue;
    try {
      const prepared = await prepareCharacterAvatar(s.player, {
        showGear: true,
        loadoutIndex: s.player.currentLoadoutIndex ?? 0,
      });
      if (token !== scanToken) return;
      prepared.drawFrame(canvas);
      setCachedAvatar(s.cacheKey, canvas.toDataURL());
      avatarTick.value++;
    } catch {
      // ignore avatar render error for single character
    }
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
}

async function scanDirectorySaves(src: GameRootSource | null, forceRefresh = false) {
  const token = ++scanToken;
  if (!src || !src.accountDir) {
    playerSummaries.value = [];
    worldSummaries.value = [];
    return;
  }

  const dirKey = normDir(src.accountDir);
  if (forceRefresh) {
    dirSummaryCache.delete(dirKey);
  }
  const cachedDir = dirSummaryCache.get(dirKey);
  if (cachedDir && Date.now() - cachedDir.fetchedAt < DIR_CACHE_TTL_MS) {
    playerSummaries.value = cachedDir.players;
    worldSummaries.value = cachedDir.worlds;
    void hydrateMissingAvatars(cachedDir.players, token);
    return;
  }

  // Directly reuse PlayerSelectScreen snapshot if it already scanned this Players directory (unless forceRefresh)
  const expectedPlayersPrefix = `${dirKey}/players/`;
  const snapshot = forceRefresh ? null : getPlayerScreenSnapshot();
  const reusedPlayers = snapshot
    ? snapshot.summaries.filter((s) => normDir(s.previewPath).startsWith(expectedPlayersPrefix))
    : [];

  playerSummaries.value = reusedPlayers;
  worldSummaries.value = [];

  scanning.value = true;
  try {
    const [pItems, wItems] = await Promise.all([
      reusedPlayers.length > 0 ? Promise.resolve(null) : listGameRootSaveLibrary(src, 'player'),
      listGameRootSaveLibrary(src, 'world'),
    ]);
    if (token !== scanToken) return;

    const primaryPlayers = pItems ? pItems.filter((i) => i.primary) : [];
    const primaryWorlds = wItems.filter((i) => i.primary);
    const toBase = (item: (typeof primaryWorlds)[number]) => {
      const f = item.primary!;
      return {
        item,
        previewPath: f.path,
        previewName: f.name,
        size: f.size,
        modifiedMs: f.modifiedMs,
        cacheKey: `${f.path}|${f.size}|${f.modifiedMs}`,
      };
    };

    if (reusedPlayers.length === 0) {
      playerSummaries.value = primaryPlayers.map((item) => ({ ...toBase(item), player: null }));
    }
    worldSummaries.value = primaryWorlds.map((item) => ({ ...toBase(item), header: null }));

    const [pLoaded, wLoaded] = await Promise.all([
      reusedPlayers.length > 0
        ? Promise.resolve(reusedPlayers)
        : loadPlayerLibrarySummaries(primaryPlayers),
      loadWorldLibrarySummaries(primaryWorlds),
    ]);
    if (token !== scanToken) return;
    playerSummaries.value = pLoaded;
    worldSummaries.value = wLoaded;
    dirSummaryCache.set(dirKey, { players: pLoaded, worlds: wLoaded, fetchedAt: Date.now() });
    void hydrateMissingAvatars(pLoaded, token);
  } finally {
    if (token === scanToken) scanning.value = false;
  }
}

watch(
  () => props.source,
  (src) => {
    void scanDirectorySaves(src);
  }
);

watch(
  () => props.refreshTick,
  () => {
    void scanDirectorySaves(props.source, true);
  }
);

onMounted(() => {
  void scanDirectorySaves(props.source);
});
</script>

<template>
  <Card class="bg-card border-border shadow-sm">
    <input ref="fileInputRef" type="file" accept=".json" class="hidden" @change="onImportFile" />

    <CardHeader class="p-3 pb-2 flex flex-row flex-wrap items-center justify-between gap-2">
      <CardTitle class="text-xs font-bold text-foreground flex items-center gap-2">
        <span :style="getItemSpriteStyle(75, 14)"></span>
        <span>{{ t('common.gameConfig.extras.favoritesTitle') }}</span>
        <span class="px-1.5 py-0.2 rounded-md text-[10px] font-semibold bg-info-soft text-info-foreground border border-info-border">
          {{ totalStarredCount }} / {{ totalRowCount }}
        </span>
        <Loader2 v-if="scanning" class="w-3.5 h-3.5 animate-spin text-primary" />
      </CardTitle>

      <div class="flex items-center gap-1.5 flex-wrap">
        <Button
          v-if="unstarredInFileCount > 0"
          variant="outline"
          size="xs"
          class="h-6 text-[11px] px-2 border-highlight/60 bg-secondary/40 text-danger-foreground hover:bg-secondary/70 gap-1"
          @click="pruneUnstarred"
        >
          <Trash2 class="w-3 h-3" />
          <span>{{ t('common.gameConfig.extras.pruneUnstarred', { count: unstarredInFileCount }) }}</span>
        </Button>
        <Button
          variant="outline"
          size="xs"
          :class="[
            'h-6 text-[11px] px-2 gap-1',
            showManualAdd
              ? 'border-info-border bg-info-soft text-info-foreground hover:bg-info-hover'
              : 'border-border bg-card text-foreground hover:bg-muted'
          ]"
          @click="showManualAdd = !showManualAdd"
        >
          <Plus class="w-3 h-3" />
          <span>{{ t('common.gameConfig.extras.manualAdd') }}</span>
        </Button>
        <Button
          variant="outline"
          size="xs"
          class="h-6 text-[11px] px-2 border-border bg-card text-foreground hover:bg-muted gap-1"
          @click="fileInputRef?.click()"
        >
          <Upload class="w-3 h-3" />
          <span>{{ t('common.gameConfig.extras.import') }}</span>
        </Button>
      </div>
    </CardHeader>

    <CardContent class="p-3 pt-0 flex flex-col gap-3">
      <!-- 筛选与搜索条 -->
      <div class="p-2.5 rounded-xl bg-background border border-border/80 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
        <div class="relative flex-1">
          <Search class="w-3.5 h-3.5 text-ink-subtle absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            v-model="search"
            type="text"
            :placeholder="t('common.gameConfig.extras.favoritesSearchPlaceholder')"
            class="h-8 pl-8 pr-7 text-xs bg-card border-border text-foreground"
          />
          <button
            v-if="search"
            type="button"
            class="absolute right-2 top-1/2 -translate-y-1/2 text-ink-subtle hover:text-foreground cursor-pointer"
            @click="search = ''"
          >
            <X class="w-3.5 h-3.5" />
          </button>
        </div>

        <div class="inline-flex items-center bg-card border border-border rounded-lg p-0.5 text-xs self-start sm:self-auto shrink-0">
          <button
            v-for="opt in [
              { id: 'all' as const, label: t('common.status.all') },
              { id: 'starred' as const, label: t('common.gameConfig.extras.favFilterStarred') },
              { id: 'unstarred' as const, label: t('common.gameConfig.extras.favFilterUnstarred') },
            ]"
            :key="opt.id"
            type="button"
            :class="[
              'px-2.5 py-1 rounded-md transition-colors cursor-pointer',
              statusFilter === opt.id
                ? 'bg-info-soft text-info-foreground font-bold'
                : 'text-muted-foreground font-medium hover:text-foreground'
            ]"
            @click="statusFilter = opt.id"
          >
            {{ opt.label }}
          </button>
        </div>
      </div>

      <!-- 可折叠手动添加栏（仅在点击「手动添加」时展开） -->
      <div
        v-if="showManualAdd"
        class="p-2.5 rounded-xl bg-background border border-info-border flex flex-wrap items-center gap-1.5"
      >
        <div class="inline-flex items-center bg-card border border-border rounded-lg p-0.5 text-xs shrink-0">
          <button
            v-for="opt in [
              { id: 'Player' as const, label: t('common.nav.playerShort') },
              { id: 'World' as const, label: t('common.nav.worldShort') },
            ]"
            :key="opt.id"
            type="button"
            :class="[
              'px-2.5 py-1 rounded-md transition-colors cursor-pointer',
              addCategory === opt.id
                ? 'bg-info-soft text-info-foreground font-bold'
                : 'text-muted-foreground font-medium hover:text-foreground'
            ]"
            @click="addCategory = opt.id"
          >
            {{ opt.label }}
          </button>
        </div>

        <Input
          v-model="addFileName"
          type="text"
          :placeholder="
            addCategory === 'Player'
              ? t('common.gameConfig.extras.favPlayerPlaceholder')
              : t('common.gameConfig.extras.favWorldPlaceholder')
          "
          class="h-8 text-xs bg-card border-border text-foreground flex-1 min-w-[160px]"
          @keyup.enter="addFavorite"
        />

        <Button
          variant="outline"
          size="sm"
          class="h-8 text-xs border-info-border bg-info-soft text-info-foreground hover:bg-info-hover font-semibold gap-1"
          @click="addFavorite"
        >
          <Plus class="w-3.5 h-3.5" />
          <span>{{ t('common.gameConfig.addSeed') }}</span>
        </Button>
      </div>

      <div
        v-if="totalRowCount === 0 && !scanning"
        class="p-6 rounded-xl bg-background border border-border/80 text-center text-xs text-muted-foreground"
      >
        {{ t('common.gameConfig.extras.favoritesEmpty') }}
      </div>

      <!-- 双栏：角色 & 地图（合并目录真实存档与 favorites.json，点击整行直接星标/取消） -->
      <div v-else class="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div
          v-for="group in groups"
          :key="group.cat"
          class="p-3 rounded-xl bg-background border border-border/80 flex flex-col gap-2"
        >
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-1.5">
              <span :style="getItemSpriteStyle(group.spriteId, 14)"></span>
              <span class="text-xs font-bold text-foreground">{{ group.label }}</span>
            </div>
            <span class="px-1.5 py-0.2 rounded-md text-[10px] font-semibold bg-card text-info-foreground border border-border">
              {{ group.starredCount }} / {{ group.allCount }}
            </span>
          </div>

          <div
            v-if="group.items.length === 0"
            class="py-6 text-center text-[11px] text-muted-foreground"
          >
            {{ t('common.gameConfig.extras.favoritesColumnEmpty') }}
          </div>

          <div v-else class="flex flex-col gap-1.5 max-h-[26rem] overflow-y-auto pr-0.5">
            <div
              v-for="row in group.items"
              :key="row.cat + ':' + row.fileName"
              role="button"
              tabindex="0"
              :class="[
                'flex items-center gap-2.5 px-2.5 py-2 rounded-lg border transition-colors cursor-pointer select-none',
                row.starred
                  ? 'bg-info-soft/80 border-info-border'
                  : row.existsOnDisk
                    ? 'bg-card border-border hover:border-info-border hover:bg-[#FFFBF8]'
                    : 'bg-card/70 border-border/80 opacity-80 hover:opacity-100'
              ]"
              @click="toggleRowStar(row)"
              @keyup.enter="toggleRowStar(row)"
              @keyup.space.prevent="toggleRowStar(row)"
            >
              <!-- 左侧图标：角色头像缓存 / 世界树图标 / 原版像素图标 -->
              <div class="w-8 h-8 rounded-lg border border-border bg-background flex items-center justify-center shrink-0 overflow-hidden">
                <img
                  v-if="row.cat === 'Player' && row.avatarUrl"
                  :src="row.avatarUrl"
                  :alt="row.displayName"
                  class="w-full h-full object-contain [image-rendering:pixelated]"
                />
                <span
                  v-else-if="row.cat === 'Player'"
                  :style="getItemSpriteStyle(29, 18)"
                ></span>
                <div
                  v-else-if="row.worldHeader"
                  class="w-8 h-8 flex items-center justify-center scale-[0.46] origin-center"
                >
                  <WorldTreeIcon :header="row.worldHeader" />
                </div>
                <span
                  v-else
                  :style="getItemSpriteStyle(27, 18)"
                ></span>
              </div>

              <!-- 中间名称与元信息 -->
              <div class="min-w-0 flex-1 flex flex-col gap-0.5">
                <div class="flex items-center gap-1.5 min-w-0">
                  <span
                    class="text-xs truncate"
                    :class="row.starred ? 'font-bold text-info-foreground' : 'font-semibold text-foreground'"
                  >
                    {{ row.displayName }}
                  </span>
                  <span
                    v-if="row.metaText"
                    :class="[
                      'px-1.5 py-0.2 rounded text-[10px] font-semibold border shrink-0',
                      row.metaToneClass
                    ]"
                  >
                    {{ row.metaText }}
                  </span>
                  <span
                    v-if="!row.existsOnDisk"
                    class="px-1.5 py-0.2 rounded text-[10px] font-semibold bg-secondary/45 text-danger-foreground border border-highlight/50 shrink-0"
                  >
                    {{ t('common.gameConfig.extras.missingOnDisk') }}
                  </span>
                </div>
                <span
                  v-if="row.showFileName || !row.existsOnDisk"
                  class="text-[10px] font-mono text-muted-foreground truncate"
                >
                  {{ row.fileName }}
                </span>
              </div>

              <!-- 右侧星标与清理按钮 -->
              <div class="flex items-center gap-0.5 shrink-0">
                <span
                  class="w-7 h-7 inline-flex items-center justify-center rounded-md"
                  :class="row.starred ? 'text-[#D99B26]' : 'text-[#C8BCB7]'"
                >
                  <Star class="w-4 h-4" :fill="row.starred ? 'currentColor' : 'none'" />
                </span>
                <button
                  v-if="row.inFavoritesFile"
                  type="button"
                  class="w-6 h-6 inline-flex items-center justify-center rounded-md text-ink-subtle hover:text-danger-foreground hover:bg-danger-soft cursor-pointer"
                  :title="t('common.gameConfig.extras.removeFromFavorites')"
                  @click.stop="removeFav(row.cat, row.fileName)"
                >
                  <Trash2 class="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </CardContent>
  </Card>
</template>
