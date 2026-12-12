<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { FolderOpen, FolderSearch, Loader2, Plus, Search, ShieldCheck, X } from 'lucide-vue-next';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import AppModal from '@/components/ui/AppModal.vue';
import SaveBackupModal from '@/components/SaveBackupModal.vue';
import SaveCopyModal from '@/components/SaveCopyModal.vue';
import SaveSourceBar from '@/components/SaveSourceBar.vue';
import PlayerCard from './PlayerCard.vue';
import PlayerMapManagerModal from './PlayerMapManagerModal.vue';
import SaveContextMenu from './SaveContextMenu.vue';
import { createNewPlayer, loadPlrFile, showToast } from '@/store';
import {
  addCustomSaveSource,
  authorizeAndroidShizuku,
  discoverSaveSources,
  getStorageAdapter,
  parentDirFromSavePath,
  listSaveLibrary,
  pickAndroidFolder,
  pickAndroidFolderViaShizuku,
  pickSaveFile,
  pickSaveFolder,
  readActiveSaveSourceId,
  readPathAsFile,
  readSaveAsFile,
  removeCustomSaveSource,
  saveBuiltInSafSource,
  writeActiveSaveSourceId,
  type SaveBackupEntry,
  type SaveLibraryItem,
  type SaveSource,
} from '@/platform/saveStorage';
import {
  getPlayerScreenSnapshot,
  loadPlayerLibrarySummaries,
  setPlayerScreenSnapshot,
  type PlayerLibrarySummary,
} from '@/platform/playerLibrary';
import { readFavorites, removeFavorite, renameFavorite, toggleFavorite } from '@/platform/favorites';
import {
  backupSave,
  deletePath,
  deleteSave,
  renameSave,
  restoreBackup,
  shareSaveFile,
  showInFolder,
} from '@/platform/saveOps';

type SortMode = 'favorite' | 'recent' | 'name';
type TaggedPlayerSummary = PlayerLibrarySummary & { sourceId?: string; sourceLabel?: string };

const cachedScreen = getPlayerScreenSnapshot();
const summaries = ref<TaggedPlayerSummary[]>(cachedScreen?.summaries ?? []);
const sources = ref<SaveSource[]>(cachedScreen?.sources ?? []);
const activeSourceId = ref(readActiveSaveSourceId('player'));
watch(activeSourceId, (id) => writeActiveSaveSourceId('player', id));
const loading = ref(false);
const refreshing = ref(false);
const error = ref<string | null>(null);
const search = ref('');
const sortMode = ref<SortMode>('favorite');
const favorites = ref<Set<string>>(readFavorites('player'));
const fileInput = ref<HTMLInputElement | null>(null);
const adapter = getStorageAdapter();
const isAndroid = adapter.kind === 'android';

const menu = ref<{ open: boolean; x: number; y: number; target: TaggedPlayerSummary | null }>({
  open: false,
  x: 0,
  y: 0,
  target: null,
});

const mapModal = ref<{
  open: boolean;
  parentDir: string;
  playerBase: string;
  playerName: string;
  preferredEdition?: 'relogic' | 'xindong' | 'unknown';
  preferredVersion?: number;
}>({
  open: false,
  parentDir: '',
  playerBase: '',
  playerName: '',
});
const renameOpen = ref(false);
const renameValue = ref('');
const renameTarget = ref<PlayerLibrarySummary | null>(null);
const copyOpen = ref(false);
const copyTarget = ref<TaggedPlayerSummary | null>(null);
const deleteOpen = ref(false);
const deleteTarget = ref<PlayerLibrarySummary | null>(null);
const backupOpen = ref(false);
const backupTargetKey = ref<string | null>(null);

const backupTargetItem = computed<SaveLibraryItem | null>(() => {
  if (!backupTargetKey.value) return null;
  return summaries.value.find((s) => s.item.key === backupTargetKey.value)?.item ?? null;
});

let lastSignature = cachedScreen?.signature ?? '';
let lastLoadAt = 0;
let isPickingNative = false;

function makeLibrarySignature(items: SaveLibraryItem[]): string {
  return items
    .map(
      (it) =>
        `${it.key}:${it.primary?.path ?? ''}:${it.primary?.size ?? 0}:${it.primary?.modifiedMs ?? 0}:${it.backups
          .map((b) => `${b.name}|${b.size}|${b.modifiedMs}`)
          .join(',')}`
    )
    .join(';');
}

const displayOf = (s: PlayerLibrarySummary) => s.player?.name || s.item.ownerBase;
const needsAndroidAuth = computed(
  () => isAndroid && sources.value.length === 0 && !loading.value && !error.value
);
const sourceCounts = computed(() => {
  const counts = new Map<string, number>();
  for (const s of summaries.value) {
    if (s.sourceId) counts.set(s.sourceId, (counts.get(s.sourceId) ?? 0) + 1);
  }
  return counts;
});
const activeSource = computed(
  () => sources.value.find((s) => s.id === activeSourceId.value) ?? null
);

const visible = computed(() => {
  const q = search.value.trim().toLowerCase();
  let list = summaries.value.filter((s) => {
    if (activeSourceId.value !== 'all' && s.sourceId !== activeSourceId.value) {
      return false;
    }
    if (!q) return true;
    return (
      displayOf(s).toLowerCase().includes(q) ||
      s.item.ownerBase.toLowerCase().includes(q) ||
      s.previewName.toLowerCase().includes(q)
    );
  });
  const fav = favorites.value;
  if (sortMode.value === 'favorite') {
    list = list.slice().sort((a, b) => {
      const fa = a.item.primary && fav.has(a.item.primary.path) ? 1 : 0;
      const fb = b.item.primary && fav.has(b.item.primary.path) ? 1 : 0;
      if (fa !== fb) return fb - fa;
      if (a.item.isOrphan !== b.item.isOrphan) return a.item.isOrphan ? 1 : -1;
      return b.modifiedMs - a.modifiedMs || displayOf(a).localeCompare(displayOf(b), 'zh');
    });
  } else if (sortMode.value === 'recent') {
    list = list.slice().sort((a, b) => b.modifiedMs - a.modifiedMs);
  } else {
    list = list.slice().sort((a, b) => displayOf(a).localeCompare(displayOf(b), 'zh'));
  }
  return list;
});

async function load(options: { silent?: boolean; force?: boolean } = {}) {
  const silent = Boolean(options.silent);
  const force = Boolean(options.force);
  if (silent) {
    if (typeof document !== 'undefined' && document.hidden) return;
    if (
      loading.value ||
      refreshing.value ||
      isPickingNative ||
      menu.value.open ||
      renameOpen.value ||
      deleteOpen.value ||
      backupOpen.value
    ) {
      return;
    }
    if (!force && Date.now() - lastLoadAt < 1500) return;
  }

  lastLoadAt = Date.now();
  if (!silent && summaries.value.length === 0) {
    loading.value = true;
  } else if (!silent) {
    refreshing.value = true;
  }
  if (!silent) error.value = null;

  try {
    const nextSources = await discoverSaveSources('player');
    sources.value = nextSources;
    if (activeSourceId.value !== 'all' && !nextSources.some((s) => s.id === activeSourceId.value)) {
      activeSourceId.value = 'all';
    }
    const perSource = await Promise.all(
      nextSources.map(async (src) => ({ src, items: await listSaveLibrary(src.path, 'player') }))
    );
    const sig = `${nextSources.map((s) => `${s.id}:${s.path}`).join('|')}#${makeLibrarySignature(
      perSource.flatMap((x) => x.items)
    )}`;
    if (!force && sig === lastSignature) {
      favorites.value = readFavorites('player');
      return;
    }
    const showBadge = isAndroid || nextSources.length > 1;
    const loaded = await Promise.all(
      perSource.map(async ({ src, items }) => {
        const list = await loadPlayerLibrarySummaries(items);
        return list.map((sum) => ({
          ...sum,
          sourceId: src.id,
          sourceLabel: showBadge ? src.label : undefined,
        }));
      })
    );
    const nextSummaries = loaded.flat();
    summaries.value = nextSummaries;
    lastSignature = sig;
    setPlayerScreenSnapshot({ signature: sig, sources: nextSources, summaries: nextSummaries });
    favorites.value = readFavorites('player');
  } catch (err: any) {
    if (!silent) {
      error.value = err?.message || '读取存档目录失败';
      summaries.value = [];
    }
  } finally {
    loading.value = false;
    refreshing.value = false;
  }
}

async function authorizeViaShizuku() {
  isPickingNative = true;
  try {
    const granted = await authorizeAndroidShizuku();
    if (!granted) {
      showToast('未获得 Shizuku 授权');
      return;
    }
    lastSignature = '';
    await load({ force: true });
    if (sources.value.length === 0) {
      showToast('未检测到主流服存档，可点击“添加目录”手动添加');
    }
  } catch (err: any) {
    showToast(err?.message || 'Shizuku 授权失败');
  } finally {
    isPickingNative = false;
  }
}

async function authorizeBuiltInSaf(editionKey: 'global' | 'cn') {
  isPickingNative = true;
  try {
    const initialPath =
      editionKey === 'global'
        ? 'Android/data/com.and.games505.TerrariaPaid/Players'
        : 'Android/data/com.xd.terraria';
    const uri = await pickAndroidFolder(initialPath);
    if (!uri) return;
    saveBuiltInSafSource('player', editionKey, uri);
    activeSourceId.value = editionKey === 'global' ? 'global' : 'cn:saf';
    lastSignature = '';
    await load({ force: true });
  } catch (err: any) {
    showToast(`授权失败：${err?.message || '未知错误'}`);
  } finally {
    isPickingNative = false;
  }
}

async function selectCustomFolderPath(path: string) {
  const added = addCustomSaveSource('player', path);
  activeSourceId.value = added.id;
  lastSignature = '';
  await load({ force: true });
}

async function addCustomFolder() {
  isPickingNative = true;
  try {
    const path = isAndroid
      ? await pickAndroidFolderViaShizuku('player')
      : await pickSaveFolder();
    if (!path) return;
    await selectCustomFolderPath(path);
  } catch (err: any) {
    showToast(`添加目录失败：${err?.message || '未知错误'}`);
  } finally {
    isPickingNative = false;
  }
}

async function removeCustomFolder(id: string) {
  removeCustomSaveSource('player', id);
  if (activeSourceId.value === id) activeSourceId.value = 'all';
  lastSignature = '';
  await load({ force: true });
}

function onCreateNewPlayer() {
  const target = activeSource.value ?? sources.value[0] ?? null;
  createNewPlayer('Player', target?.edition ?? 'relogic', target?.path ?? null);
}

async function openPlayer(s: PlayerLibrarySummary) {
  try {
    if (s.item.primary) {
      await loadPlrFile(await readSaveAsFile(s.item.primary), { sourcePath: s.item.primary.path });
      return;
    }
    const latest = s.item.backups[0];
    if (!latest) return;
    await openBackupCopy(latest);
  } catch (err: any) {
    showToast(`载入失败：${err?.message || '未知错误'}`);
  }
}

async function openBackupCopy(backup: SaveBackupEntry) {
  try {
    const file = await readPathAsFile(backup.path, backup.name, backup.modifiedMs);
    await loadPlrFile(file, { sourcePath: null });
    showToast('已打开备份副本（保存时将提示选择位置，不会覆盖原备份）', 3200);
  } catch (err: any) {
    showToast(`读取备份失败：${err?.message || '未知错误'}`);
  }
}

function onToggleFavorite(s: PlayerLibrarySummary) {
  if (!s.item.primary) return;
  toggleFavorite(s.item.primary.path, 'player');
  favorites.value = readFavorites('player');
}

async function triggerFile() {
  if (adapter.capabilities.pickFile) {
    isPickingNative = true;
    try {
      const picked = await pickSaveFile('player');
      if (picked) {
        await loadPlrFile(picked.file, { sourcePath: picked.sourcePath });
      }
    } catch (err: any) {
      showToast(`打开文件失败：${err?.message || '未知错误'}`);
    } finally {
      isPickingNative = false;
    }
    return;
  }
  fileInput.value?.click();
}

function onFileSelected(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (file) loadPlrFile(file);
  input.value = '';
}

function openMenu(target: TaggedPlayerSummary, pos: { x: number; y: number }) {
  menu.value = { open: true, x: pos.x, y: pos.y, target };
}

function openMapFolder() {
  const target = menu.value.target;
  if (!target || target.item.isOrphan) return;
  const matchedSrc = target.sourceId
    ? sources.value.find((src) => src.id === target.sourceId)
    : undefined;
  const parentDir = matchedSrc?.path || parentDirFromSavePath(target.previewPath);
  if (!parentDir) {
    showToast('无法定位该角色的小地图目录', 2800, 'error');
    return;
  }
  mapModal.value = {
    open: true,
    parentDir,
    playerBase: target.item.ownerBase,
    playerName: displayOf(target),
    preferredEdition: target.player?.edition,
    preferredVersion: target.player?.version,
  };
}

function openBackupsModal(target: PlayerLibrarySummary) {
  backupTargetKey.value = target.item.key;
  backupOpen.value = true;
}

function openRename() {
  const target = menu.value.target;
  if (!target?.item.primary) return;
  renameTarget.value = target;
  renameValue.value = target.item.ownerBase;
  renameOpen.value = true;
}

async function confirmRename() {
  const target = renameTarget.value;
  const next = renameValue.value.trim();
  renameOpen.value = false;
  if (!target?.item.primary || !next || next === target.item.ownerBase) return;
  try {
    const newPath = await renameSave(target.item.primary, next);
    renameFavorite(target.item.primary.path, newPath, 'player');
    await load({ force: true });
  } catch (err: any) {
    showToast(`重命名失败：${err?.message || '未知错误'}`);
  }
}

function openCopy() {
  const target = menu.value.target;
  if (!target?.item.primary) return;
  copyTarget.value = target;
  copyOpen.value = true;
}

async function onShare() {
  const target = menu.value.target;
  if (!target) return;
  const path = target.item.primary?.path ?? target.previewPath;
  const fileName = target.item.primary?.name ?? target.previewName;
  if (!path) return;
  try {
    const shared = await shareSaveFile(path, fileName, `分享角色存档 ${displayOf(target)}`);
    if (!shared) {
      showToast('当前环境不支持系统分享');
    }
  } catch (err: any) {
    showToast(`分享失败：${err?.message || '未知错误'}`);
  }
}

async function onBackup() {
  const target = menu.value.target;
  if (!target?.item.primary) return;
  try {
    await backupSave(target.item.primary);
    showToast('已创建快照备份 (.terraflora.plr.bak)');
    await load({ force: true });
  } catch (err: any) {
    showToast(`备份失败：${err?.message || '未知错误'}`);
  }
}

async function onQuickRestore(target: PlayerLibrarySummary | null) {
  const latest = target?.item.backups[0];
  if (!latest) return;
  try {
    const res = await restoreBackup(latest);
    showToast(`已恢复为主存档：${target?.item.ownerBase ?? latest.ownerBase}${res.backupPath ? '（已备份原文件）' : ''}`, 3000);
    await load({ force: true });
  } catch (err: any) {
    showToast(`恢复失败：${err?.message || '未知错误'}`);
  }
}

async function onReveal() {
  const target = menu.value.target;
  if (!target) return;
  try {
    await showInFolder(target.previewPath);
  } catch (err: any) {
    showToast(`打开位置失败：${err?.message || '未知错误'}`);
  }
}

function openDelete() {
  deleteTarget.value = menu.value.target;
  deleteOpen.value = true;
}

async function confirmDelete() {
  const target = deleteTarget.value;
  deleteOpen.value = false;
  if (!target) return;
  try {
    if (target.item.primary) {
      await deleteSave(target.item.primary);
      removeFavorite(target.item.primary.path, 'player');
    } else {
      for (const b of target.item.backups) {
        await deletePath(b.path);
      }
    }
    await load({ force: true });
  } catch (err: any) {
    showToast(`删除失败：${err?.message || '未知错误'}`);
  }
}

function onFocusOrVisible() {
  load({ silent: true });
}

function onRefreshLibrary() {
  lastSignature = '';
  void load({ force: true });
}

onMounted(() => {
  load(cachedScreen ? { silent: false } : { force: true });
  window.addEventListener('focus', onFocusOrVisible);
  document.addEventListener('visibilitychange', onFocusOrVisible);
  window.addEventListener('terraflora-refresh-library', onRefreshLibrary);
});

onUnmounted(() => {
  window.removeEventListener('focus', onFocusOrVisible);
  document.removeEventListener('visibilitychange', onFocusOrVisible);
  window.removeEventListener('terraflora-refresh-library', onRefreshLibrary);
});
</script>

<template>
  <div class="w-full flex flex-col gap-2.5 sm:gap-3">
    <input ref="fileInput" type="file" accept=".plr, application/octet-stream, application/*" class="hidden" @change="onFileSelected" />

    <!-- 目录来源与操作栏 -->
    <div v-if="!needsAndroidAuth" class="flex flex-col gap-2">
      <SaveSourceBar
        :sources="sources"
        :active-source-id="activeSourceId"
        :total-count="summaries.length"
        :source-counts="sourceCounts"
        :loading="loading"
        :refreshing="refreshing"
        refresh-title="刷新角色列表"
        @select="activeSourceId = $event"
        @add="addCustomFolder"
        @remove="removeCustomFolder"
        @pick-file="triggerFile"
        @refresh="load({ force: true })"
      />

      <!-- 搜索、分段排序与主操作 -->
      <div class="flex flex-wrap items-center gap-2 bg-white rounded-2xl border border-[#EADFD9] p-2 sm:px-3 sm:py-2.5 shadow-2xs">
        <div class="relative w-full sm:w-auto sm:flex-1 sm:min-w-[180px] sm:max-w-xs">
          <Search class="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#B0A6A2] pointer-events-none" />
          <Input
            v-model="search"
            placeholder="搜索角色名或文件名"
            class="h-8 pl-8 pr-7 text-xs bg-[#FFF7F2]/70 border-[#EADFD9] text-[#4A3F3D] focus-visible:ring-[#739CBF]"
          />
          <button
            v-if="search"
            type="button"
            class="absolute right-2 top-1/2 -translate-y-1/2 text-[#B0A6A2] hover:text-[#4A3F3D] cursor-pointer"
            title="清空搜索"
            @click="search = ''"
          >
            <X class="w-3.5 h-3.5" />
          </button>
        </div>

        <div class="inline-flex items-center bg-[#FFF7F2] border border-[#EADFD9] rounded-xl p-0.5 text-xs mr-auto">
          <button
            v-for="opt in [
              { id: 'favorite', label: '收藏优先' },
              { id: 'recent', label: '最近修改' },
              { id: 'name', label: '名称' },
            ] as const"
            :key="opt.id"
            type="button"
            :class="[
              'px-2.5 py-1 rounded-lg transition-colors cursor-pointer font-medium',
              sortMode === opt.id
                ? 'bg-white text-[#4A3F3D] shadow-2xs font-semibold'
                : 'text-[#8E807C] hover:text-[#4A3F3D]'
            ]"
            @click="sortMode = opt.id"
          >
            {{ opt.label }}
          </button>
        </div>

        <Button
          size="xs"
          class="h-8 px-3.5 text-xs font-semibold bg-[#739CBF] hover:bg-[#5f87a8] text-white shadow-2xs gap-1.5 shrink-0"
          @click="onCreateNewPlayer"
        >
          <Plus class="w-3.5 h-3.5" />
          <span>新建角色</span>
        </Button>
      </div>
    </div>

    <div v-if="loading" class="py-16 flex items-center justify-center gap-2 text-xs text-[#8E807C]">
      <Loader2 class="w-4 h-4 animate-spin text-[#739CBF]" />
      <span>正在读取角色...</span>
    </div>

    <div v-else-if="error" class="py-16 text-center text-xs text-[#B84A5A]">{{ error }}</div>

    <div
      v-else-if="needsAndroidAuth"
      class="bg-white rounded-2xl border border-[#EADFD9] p-6 sm:p-8 text-center flex flex-col items-center gap-3 shadow-2xs"
    >
      <div class="w-10 h-10 rounded-full bg-[#EEF4F8] text-[#739CBF] flex items-center justify-center">
        <ShieldCheck class="w-5 h-5" />
      </div>
      <div class="space-y-1 max-w-md">
        <div class="text-sm font-semibold text-[#4A3F3D]">授权角色存档目录</div>
        <p class="text-xs text-[#8E807C] leading-relaxed">
          使用 Shizuku 自动读取国际服与国服角色，也可手动授权目录或打开单文件。
        </p>
      </div>
      <div class="flex flex-col items-center gap-2 pt-1 w-full max-w-xs">
        <Button size="sm" class="w-full bg-[#739CBF] hover:bg-[#5f87a8] text-white gap-1.5" @click="authorizeViaShizuku">
          <ShieldCheck class="w-4 h-4" />
          <span>Shizuku 授权</span>
        </Button>
        <div class="grid grid-cols-2 gap-2 w-full">
          <Button
            variant="outline"
            size="sm"
            class="border-[#EADFD9] bg-white text-[#4A3F3D] hover:bg-[#EFE7E2]"
            @click="authorizeBuiltInSaf('global')"
          >
            授权国际服
          </Button>
          <Button
            variant="outline"
            size="sm"
            class="border-[#EADFD9] bg-white text-[#4A3F3D] hover:bg-[#EFE7E2]"
            @click="authorizeBuiltInSaf('cn')"
          >
            授权国服
          </Button>
        </div>
        <div class="grid grid-cols-2 gap-2 w-full">
          <Button
            variant="outline"
            size="sm"
            class="border-[#EADFD9] bg-white text-[#4A3F3D] hover:bg-[#EFE7E2] gap-1"
            @click="addCustomFolder"
          >
            <FolderSearch class="w-3.5 h-3.5" />
            <span>添加目录</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            class="border-[#EADFD9] bg-white text-[#4A3F3D] hover:bg-[#EFE7E2] gap-1"
            @click="triggerFile"
          >
            <FolderOpen class="w-3.5 h-3.5" />
            <span>打开单文件</span>
          </Button>
        </div>
      </div>
      <button
        type="button"
        class="text-xs text-[#739CBF] hover:text-[#5f87a8] hover:underline cursor-pointer pt-0.5"
        @click="onCreateNewPlayer"
      >
        或从零新建角色
      </button>
    </div>

    <div v-else-if="visible.length === 0" class="py-16 text-center text-xs text-[#8E807C]">
      {{ search ? '没有匹配的角色' : '该目录下没有角色存档或备份' }}
    </div>

    <div v-else class="grid grid-cols-1 md:grid-cols-2 gap-2 sm:gap-2.5 pb-4">
      <PlayerCard
        v-for="s in visible"
        :key="s.item.key + ':' + (s.sourceId || '')"
        :summary="s"
        :favorite="Boolean(s.item.primary && favorites.has(s.item.primary.path))"
        :hide-edition-badge="isAndroid"
        :source-badge="activeSourceId === 'all' ? s.sourceLabel : undefined"
        @open="openPlayer(s)"
        @menu="(pos) => openMenu(s, pos)"
        @toggle-favorite="onToggleFavorite(s)"
        @open-backups="openBackupsModal(s)"
        @restore="onQuickRestore(s)"
      />
    </div>

    <SaveContextMenu
      :open="menu.open"
      :x="menu.x"
      :y="menu.y"
      :title="menu.target ? displayOf(menu.target) : undefined"
      :show-in-folder="adapter.capabilities.showInFolder"
      :share-file="adapter.capabilities.shareFile"
      :backup-count="menu.target?.item.backups.length ?? 0"
      :is-orphan="Boolean(menu.target?.item.isOrphan)"
      :map-folder="Boolean(menu.target && !menu.target.item.isOrphan)"
      @rename="openRename"
      @copy="openCopy"
      @share="onShare"
      @backup="onBackup"
      @backups="menu.target && openBackupsModal(menu.target)"
      @restore="onQuickRestore(menu.target)"
      @map-folder="openMapFolder"
      @reveal="onReveal"
      @delete="openDelete"
      @close="menu.open = false"
    />

    <SaveCopyModal
      :open="copyOpen"
      kind="player"
      :entry="copyTarget?.item.primary ?? null"
      :display-name="copyTarget ? displayOf(copyTarget) : ''"
      :source-id="copyTarget?.sourceId"
      :sources="sources"
      :source-edition="copyTarget?.player?.edition"
      :source-version="copyTarget?.player?.version"
      @close="copyOpen = false"
      @copied="load({ force: true })"
    />

    <PlayerMapManagerModal
      :open="mapModal.open"
      :parent-dir="mapModal.parentDir"
      :player-base="mapModal.playerBase"
      :player-name="mapModal.playerName"
      :preferred-edition="mapModal.preferredEdition"
      :preferred-version="mapModal.preferredVersion"
      @close="mapModal.open = false"
    />

    <SaveBackupModal
      :open="backupOpen"
      :item="backupTargetItem"
      @close="backupOpen = false"
      @open-backup="openBackupCopy"
      @restored="load({ force: true })"
      @deleted="load({ force: true })"
    />

    <AppModal :open="renameOpen" title="重命名角色存档及 .map 文件夹" max-width-class="max-w-sm" @close="renameOpen = false">
      <div class="p-4 flex flex-col gap-3 text-xs">
        <p class="text-[11px] text-[#8E807C] leading-relaxed">
          将同步重命名 <code class="font-mono text-[#4A3F3D]">.plr</code> 存档文件与同名小地图文件夹（不会修改游戏内角色名）。
        </p>
        <Input v-model="renameValue" placeholder="输入新的存档文件名" class="h-9 md:h-8 bg-white border-[#EADFD9] text-[#4A3F3D]" @keyup.enter="confirmRename" />
        <div class="flex justify-end gap-2">
          <Button variant="outline" size="xs" class="h-8 md:h-7 border-[#EADFD9] bg-white text-[#4A3F3D]" @click="renameOpen = false">取消</Button>
          <Button size="xs" class="h-8 md:h-7 bg-[#739CBF] hover:bg-[#5f87a8] text-white" @click="confirmRename">确定</Button>
        </div>
      </div>
    </AppModal>

    <AppModal :open="deleteOpen" :title="deleteTarget?.item.isOrphan ? '删除孤本备份' : '删除角色'" max-width-class="max-w-sm" @close="deleteOpen = false">
      <div class="p-4 flex flex-col gap-3 text-xs">
        <p class="text-[#4A3F3D]">
          <template v-if="deleteTarget?.item.isOrphan">
            确定删除 <b>{{ deleteTarget.item.ownerBase }}</b> 的全部 {{ deleteTarget.item.backups.length }} 份孤本备份吗？此操作不可撤销。
          </template>
          <template v-else>
            确定删除 <b>{{ deleteTarget?.previewName }}</b> 吗？此操作不可撤销。
          </template>
        </p>
        <div class="flex justify-end gap-2">
          <Button variant="outline" size="xs" class="h-8 md:h-7 border-[#EADFD9] bg-white text-[#4A3F3D]" @click="deleteOpen = false">取消</Button>
          <Button size="xs" class="h-8 md:h-7 bg-[#C0392B] hover:bg-[#a5321f] text-white" @click="confirmDelete">删除</Button>
        </div>
      </div>
    </AppModal>
  </div>
</template>
