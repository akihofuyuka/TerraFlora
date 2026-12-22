<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  ArrowLeftRight,
  Check,
  ChevronDown,
  Eye,
  FolderOpen,
  FolderPlus,
  Loader2,
  Map as MapIcon,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-vue-next';
import AppModal from '@/components/ui/AppModal.vue';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ensureWorldMapPalette, showToast } from '@/store';
import {
  deletePlayerMapFile,
  getStorageAdapter,
  listPlayerMapFiles,
  overwritePlayerMapFile,
  pickAndroidMapFilesViaShizuku,
  readPlayerMapFileBytes,
  readSaveHeadsBatch,
  revealPlayerMapFolder,
  writePlayerMapFile,
  type PlayerMapFileEntry,
} from '@/platform/saveStorage';
import {
  MAP_TARGET_VERSIONS,
  clampSupportedMapVersion,
  convertMapFile,
  decodeMapPreview,
  formatMapGameVersion,
  normalizeMapBaseVersion,
  parseMapHeader,
  resolveEditionTargetVersion,
  type DecodedMapPreview,
  type MapEdition,
  type MapFileHeader,
} from '@/core/worldMapFile';

const props = defineProps<{
  open: boolean;
  parentDir: string;
  playerBase: string;
  playerName?: string;
  preferredEdition?: 'relogic' | 'xindong' | 'unknown';
  preferredVersion?: number;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
}>();

const { t } = useI18n();

interface ManagedMapRow extends PlayerMapFileEntry {
  header: MapFileHeader | null;
  parseError?: string;
}

interface CachedMapHeaderEntry {
  size: number;
  modifiedMs: number;
  header: MapFileHeader | null;
  parseError?: string;
}

const MAX_MAP_CACHE = 600;
const mapHeaderCache = new Map<string, CachedMapHeaderEntry>();

function cacheMapHeader(path: string, entry: CachedMapHeaderEntry) {
  while (mapHeaderCache.size >= MAX_MAP_CACHE) {
    const oldest = mapHeaderCache.keys().next().value;
    if (oldest === undefined) break;
    mapHeaderCache.delete(oldest);
  }
  mapHeaderCache.set(path, entry);
}

const loading = ref(false);
const rows = ref<ManagedMapRow[]>([]);
const searchQuery = ref('');
const selectedPaths = ref<Set<string>>(new Set());
const busyPath = ref<string | null>(null);
const versionEditPath = ref<string | null>(null);
const importing = ref(false);
const confirmDeletePath = ref<string | null>(null);
const confirmBatchDelete = ref(false);
const importInputRef = ref<HTMLInputElement | null>(null);

// Preview state
const previewTarget = ref<ManagedMapRow | null>(null);
const previewLoading = ref(false);
const previewError = ref<string | null>(null);
const previewResult = ref<DecodedMapPreview | null>(null);
const previewCanvasRef = ref<HTMLCanvasElement | null>(null);

const canRevealFolder = computed(() => getStorageAdapter().capabilities.showInFolder);
const syncingPlayer = ref(false);

const targetPlayerVersion = computed(() =>
  props.preferredVersion && props.preferredVersion > 0
    ? clampSupportedMapVersion(props.preferredVersion)
    : null
);

const targetPlayerEdition = computed<MapEdition | null>(() =>
  props.preferredEdition === 'xindong'
    ? 'xindong'
    : props.preferredEdition === 'relogic'
      ? 'relogic'
      : null
);

const mismatchedRows = computed(() => {
  const tv = targetPlayerVersion.value;
  if (!tv) return [];
  const te = targetPlayerEdition.value;
  const targetBase = normalizeMapBaseVersion(tv, te ?? 'relogic');
  return rows.value.filter((r) => {
    if (!r.header) return false;
    const rowBase = normalizeMapBaseVersion(r.header.version, r.header.edition);
    const verMismatch = rowBase !== targetBase;
    const edMismatch = Boolean(te && r.header.edition !== te);
    return verMismatch || edMismatch;
  });
});

const modalTitle = computed(() => {
  const label = props.playerName?.trim() || props.playerBase || t('player.mapManager.defaultPlayer');
  return t('player.mapManager.modalTitle', { name: label });
});

const filteredRows = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();
  if (!q) return rows.value;
  return rows.value.filter((r) => {
    const worldName = r.header?.worldName?.toLowerCase() ?? '';
    const ed =
      r.header?.edition === 'xindong'
        ? `国服 cn xd xindong ${t('player.mapManager.editionCn').toLowerCase()}`
        : r.header?.edition === 'relogic'
          ? `国际服 global relogic ${t('player.mapManager.editionGlobal').toLowerCase()}`
          : '';
    return (
      worldName.includes(q) ||
      ed.includes(q) ||
      r.name.toLowerCase().includes(q)
    );
  });
});

const exploredPercentLabel = computed(() => {
  const res = previewResult.value;
  if (!res || res.totalPixels <= 0) return '0%';
  const pct = (res.exploredCount / res.totalPixels) * 100;
  return `${pct.toFixed(pct >= 99.9 || pct === 0 ? 1 : 2)}%`;
});

function nearestMapTargetVersion(version: number): number {
  const clamped = clampSupportedMapVersion(version);
  const match = MAP_TARGET_VERSIONS.find((v) => clamped >= v.version);
  return match ? match.version : MAP_TARGET_VERSIONS[MAP_TARGET_VERSIONS.length - 1].version;
}

function formatDate(ms: number): string {
  if (!ms) return t('player.mapManager.unknownTime');
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function editionLabel(header: MapFileHeader | null): { text: string; cls: string } {
  if (!header) return { text: t('player.mapManager.editionUnrecognized'), cls: 'bg-surface text-muted-foreground border-border' };
  if (header.edition === 'xindong') {
    return { text: t('player.mapManager.editionCn'), cls: 'bg-warning-soft text-warning-foreground border-warning-border' };
  }
  if (header.edition === 'relogic') {
    return { text: t('player.mapManager.editionGlobal'), cls: 'bg-info-soft text-info-foreground border-info-border' };
  }
  return { text: t('player.common.unknown'), cls: 'bg-surface text-muted-foreground border-border' };
}

function toggleSelect(path: string) {
  const next = new Set(selectedPaths.value);
  if (next.has(path)) next.delete(path);
  else next.add(path);
  selectedPaths.value = next;
  confirmBatchDelete.value = false;
}

function selectAllFiltered() {
  const next = new Set(selectedPaths.value);
  for (const r of filteredRows.value) next.add(r.path);
  selectedPaths.value = next;
  confirmBatchDelete.value = false;
}

function clearSelection() {
  selectedPaths.value = new Set();
  confirmBatchDelete.value = false;
}

async function loadList() {
  if (!props.open || !props.parentDir || !props.playerBase) {
    rows.value = [];
    return;
  }
  loading.value = true;
  confirmDeletePath.value = null;
  confirmBatchDelete.value = false;

  try {
    const entries = await listPlayerMapFiles(props.parentDir, props.playerBase);
    const list: ManagedMapRow[] = entries.map((e) => ({ ...e, header: null }));
    const uncached: ManagedMapRow[] = [];

    for (const item of list) {
      const cached = mapHeaderCache.get(item.path);
      if (cached && cached.size === item.size && cached.modifiedMs === item.modifiedMs) {
        item.header = cached.header;
        item.parseError = cached.parseError;
      } else {
        uncached.push(item);
      }
    }

    rows.value = list;
    if (uncached.length === 0 || !props.open) return;

    const headChunkSize = 48;
    for (let start = 0; start < uncached.length; start += headChunkSize) {
      if (!props.open) break;
      const batch = uncached.slice(start, start + headChunkSize);
      const heads = await readSaveHeadsBatch(
        batch.map((it) => it.path),
        4096
      );

      for (let i = 0; i < batch.length; i++) {
        if (!props.open) break;
        const item = batch[i];
        let head = heads[i];
        try {
          if (!head) {
            head = await readPlayerMapFileBytes(item.path, 4096);
          }
          try {
            item.header = parseMapHeader(head);
          } catch (err: any) {
            if (err?.code === 'TRUNCATED') {
              const wider = await readPlayerMapFileBytes(item.path, 16384);
              item.header = parseMapHeader(wider);
            } else {
              throw err;
            }
          }
          item.parseError = undefined;
        } catch (err: any) {
          item.header = null;
          item.parseError = err?.message || t('player.mapManager.parseHeaderFailed');
        }
        cacheMapHeader(item.path, {
          size: item.size,
          modifiedMs: item.modifiedMs,
          header: item.header,
          parseError: item.parseError,
        });
      }
      rows.value = [...list];
    }
  } catch (err: any) {
    showToast(err?.message || t('player.mapManager.loadFailed'), 3500, 'error');
  } finally {
    loading.value = false;
  }
}

async function openPreview(row: ManagedMapRow) {
  previewTarget.value = row;
  previewResult.value = null;
  previewError.value = null;
  previewLoading.value = true;

  try {
    const [bytes, palette] = await Promise.all([
      readPlayerMapFileBytes(row.path),
      ensureWorldMapPalette().catch(() => null),
    ]);
    const decoded = await decodeMapPreview(bytes, palette, 960);
    if (previewTarget.value?.path !== row.path) return;
    previewResult.value = decoded;
    await nextTick();
    const canvas = previewCanvasRef.value;
    if (canvas) {
      canvas.width = decoded.width;
      canvas.height = decoded.height;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.putImageData(
          new ImageData(decoded.rgba as Uint8ClampedArray<ArrayBuffer>, decoded.width, decoded.height),
          0,
          0
        );
      }
    }
  } catch (err: any) {
    previewError.value = err?.message || t('player.mapManager.decodeFailed');
  } finally {
    previewLoading.value = false;
  }
}

function closePreview() {
  previewTarget.value = null;
  previewResult.value = null;
  previewError.value = null;
}

async function handleToggleEdition(row: ManagedMapRow) {
  if (!row.header || busyPath.value) return;
  const target: MapEdition = row.header.edition === 'xindong' ? 'relogic' : 'xindong';
  versionEditPath.value = null;
  busyPath.value = row.path;
  try {
    const bytes = await readPlayerMapFileBytes(row.path);
    const targetVersion =
      target === 'xindong'
        ? resolveEditionTargetVersion('xindong', row.header.version, row.header.edition)
        : undefined;
    const patched = await convertMapFile(bytes, { edition: target, targetVersion });
    await overwritePlayerMapFile(row.path, patched);
    row.header = parseMapHeader(patched.subarray(0, Math.min(patched.length, 4096)));
    row.size = patched.length;
    mapHeaderCache.delete(row.path);
    rows.value = [...rows.value];
    showToast(
      t('player.mapManager.toastConvertedEdition', {
        name: row.header.worldName || row.name,
        edition: target === 'xindong' ? t('player.mapManager.editionCn') : t('player.mapManager.editionGlobal'),
      }),
      2600,
      'success'
    );
  } catch (err: any) {
    showToast(err?.message || t('player.mapManager.toggleEditionFailed'), 3500, 'error');
  } finally {
    busyPath.value = null;
  }
}

async function handleConvertVersion(row: ManagedMapRow, targetVersion: number) {
  if (!row.header || busyPath.value || !Number.isFinite(targetVersion)) return;
  versionEditPath.value = null;
  if (clampSupportedMapVersion(normalizeMapBaseVersion(row.header.version, row.header.edition)) === targetVersion) {
    return;
  }
  busyPath.value = row.path;
  try {
    const bytes = await readPlayerMapFileBytes(row.path);
    const converted = await convertMapFile(bytes, { targetVersion });
    await overwritePlayerMapFile(row.path, converted);
    row.header = parseMapHeader(converted.subarray(0, Math.min(converted.length, 4096)));
    row.size = converted.length;
    mapHeaderCache.delete(row.path);
    rows.value = [...rows.value];
    showToast(
      t('player.mapManager.toastConvertedVersion', {
        name: row.header.worldName || row.name,
        version: formatMapGameVersion(row.header.version, row.header.edition) || t('common.status.unknown'),
      }),
      2600,
      'success'
    );
  } catch (err: any) {
    showToast(err?.message || t('player.mapManager.convertVersionFailed'), 3500, 'error');
  } finally {
    busyPath.value = null;
  }
}

async function handleSyncToPlayer() {
  const tv = targetPlayerVersion.value;
  const targets = mismatchedRows.value;
  if (!tv || targets.length === 0 || syncingPlayer.value) return;
  syncingPlayer.value = true;
  let ok = 0;
  try {
    const te = targetPlayerEdition.value;
    const syncVersion =
      te === 'xindong' ? resolveEditionTargetVersion('xindong', tv, 'xindong') : tv;
    for (const row of targets) {
      try {
        const bytes = await readPlayerMapFileBytes(row.path);
        const converted = await convertMapFile(bytes, {
          targetVersion: syncVersion,
          edition: te ?? undefined,
        });
        await overwritePlayerMapFile(row.path, converted);
        row.header = parseMapHeader(converted.subarray(0, Math.min(converted.length, 4096)));
        row.size = converted.length;
        mapHeaderCache.delete(row.path);
        ok++;
      } catch {
        // 单项失败跳过
      }
    }
    rows.value = [...rows.value];
    showToast(
      t('player.mapManager.toastSynced', {
        count: ok,
        version: formatMapGameVersion(syncVersion, te ?? 'relogic') || t('common.status.unknown'),
      }),
      2800,
      ok > 0 ? 'success' : 'error'
    );
  } finally {
    syncingPlayer.value = false;
  }
}

async function handleDeleteRow(row: ManagedMapRow) {
  if (confirmDeletePath.value !== row.path) {
    confirmDeletePath.value = row.path;
    return;
  }
  busyPath.value = row.path;
  try {
    await deletePlayerMapFile(row.path);
    mapHeaderCache.delete(row.path);
    rows.value = rows.value.filter((r) => r.path !== row.path);
    const nextSel = new Set(selectedPaths.value);
    nextSel.delete(row.path);
    selectedPaths.value = nextSel;
    if (previewTarget.value?.path === row.path) closePreview();
    confirmDeletePath.value = null;
    showToast(t('player.mapManager.toastDeleted', { name: row.name }), 2400, 'success');
  } catch (err: any) {
    showToast(err?.message || t('player.mapManager.deleteFailed'), 3500, 'error');
  } finally {
    busyPath.value = null;
  }
}

async function handleBatchDelete() {
  const targets = rows.value.filter((r) => selectedPaths.value.has(r.path));
  if (targets.length === 0) return;
  if (!confirmBatchDelete.value) {
    confirmBatchDelete.value = true;
    return;
  }

  loading.value = true;
  let ok = 0;
  try {
    for (const row of targets) {
      try {
        await deletePlayerMapFile(row.path);
        mapHeaderCache.delete(row.path);
        ok++;
      } catch {
        // 单项失败继续
      }
    }
    selectedPaths.value = new Set();
    confirmBatchDelete.value = false;
    closePreview();
    await loadList();
    showToast(t('player.mapManager.toastBatchDeleted', { count: ok }), 2600, ok > 0 ? 'success' : 'error');
  } finally {
    loading.value = false;
  }
}

async function importMapBytesList(entries: { name: string; bytes: Uint8Array }[]) {
  if (entries.length === 0 || !props.parentDir || !props.playerBase) return;
  importing.value = true;
  let imported = 0;
  const rejected: string[] = [];

  try {
    for (const item of entries) {
      try {
        parseMapHeader(item.bytes);
        await writePlayerMapFile(props.parentDir, props.playerBase, item.name, item.bytes);
        imported++;
      } catch {
        rejected.push(item.name);
      }
    }
    await loadList();
    if (imported > 0 && rejected.length === 0) {
      showToast(t('player.mapManager.toastImportedAll', { count: imported, folder: props.playerBase }), 3000, 'success');
    } else if (imported > 0) {
      showToast(t('player.mapManager.toastImportedPartial', { ok: imported, skipped: rejected.length }), 3500, 'warning');
    } else {
      showToast(t('player.mapManager.toastImportInvalid'), 3500, 'error');
    }
  } finally {
    importing.value = false;
  }
}

async function triggerImportPicker() {
  if (getStorageAdapter().kind === 'android') {
    try {
      const initialPath = props.parentDir.startsWith('/')
        ? props.parentDir
        : '/storage/emulated/0/Android/data';
      const picked = await pickAndroidMapFilesViaShizuku(initialPath);
      if (!picked) return;
      if (picked.fallbackSaf) {
        importInputRef.value?.click();
        return;
      }
      await importMapBytesList(picked.files);
    } catch (err: any) {
      showToast(t('player.mapManager.toastImportFailed', { error: err?.message || t('player.common.unknownError') }), 3500, 'error');
    }
    return;
  }
  importInputRef.value?.click();
}

async function onImportFilesPicked(e: Event) {
  const input = e.target as HTMLInputElement;
  const files = Array.from(input.files ?? []);
  input.value = '';
  if (files.length === 0 || !props.parentDir || !props.playerBase) return;

  importing.value = true;
  try {
    const entries = await Promise.all(
      files.map(async (file) => ({
        name: file.name,
        bytes: new Uint8Array(await file.arrayBuffer()),
      }))
    );
    await importMapBytesList(entries);
  } finally {
    importing.value = false;
  }
}

async function handleRevealFolder() {
  if (!props.parentDir || !props.playerBase) return;
  try {
    await revealPlayerMapFolder(props.parentDir, props.playerBase);
  } catch (err: any) {
    showToast(err?.message || t('player.mapManager.revealFolderFailed'), 3000, 'error');
  }
}

async function handleRevealRow(row: ManagedMapRow) {
  try {
    await getStorageAdapter().showInFolder?.(row.path);
  } catch (err: any) {
    showToast(err?.message || t('player.mapManager.revealFileFailed'), 3000, 'error');
  }
}

watch(
  () => [props.open, props.parentDir, props.playerBase],
  () => {
    if (props.open) {
      selectedPaths.value = new Set();
      searchQuery.value = '';
      versionEditPath.value = null;
      closePreview();
      loadList();
    } else {
      closePreview();
    }
  },
  { immediate: true }
);
</script>

<template>
  <AppModal
    :open="open"
    :title="modalTitle"
    max-width-class="max-w-3xl"
    @close="emit('close')"
  >
    <input
      ref="importInputRef"
      type="file"
      accept=".map"
      multiple
      class="hidden"
      @change="onImportFilesPicked"
    />

    <div class="p-3.5 flex flex-col gap-3 text-xs">
      <!-- 顶部工具栏 -->
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex flex-wrap items-center gap-1.5">
          <Button
            size="xs"
            variant="secondary"
            class="h-7 px-2.5 bg-info-soft hover:bg-info-hover text-info-foreground border border-info-border font-semibold"
            :disabled="importing || !parentDir || !playerBase"
            @click="triggerImportPicker"
          >
            <Loader2 v-if="importing" class="w-3.5 h-3.5 mr-1 animate-spin" />
            <FolderPlus v-else class="w-3.5 h-3.5 mr-1" />
            {{ t('player.mapManager.importBtn') }}
          </Button>
          <Button
            v-if="canRevealFolder && parentDir && playerBase"
            size="xs"
            variant="outline"
            class="h-7 px-2.5 border-border text-foreground"
            @click="handleRevealFolder"
          >
            <FolderOpen class="w-3.5 h-3.5 mr-1 text-primary" />
            {{ t('player.mapManager.openFolderBtn') }}
          </Button>
          <Button
            v-if="mismatchedRows.length > 0 && targetPlayerVersion"
            size="xs"
            variant="secondary"
            class="h-7 px-2.5 bg-warning-soft hover:bg-warning-soft/80 text-warning-foreground border border-warning-border font-semibold"
            :disabled="syncingPlayer || loading"
            @click="handleSyncToPlayer"
          >
            <Loader2 v-if="syncingPlayer" class="w-3.5 h-3.5 mr-1 animate-spin" />
            <ArrowLeftRight v-else class="w-3.5 h-3.5 mr-1" />
            {{ t('player.mapManager.syncToPlayerBtn', { version: formatMapGameVersion(targetPlayerVersion, targetPlayerEdition ?? 'relogic') || t('common.status.unknown'), count: mismatchedRows.length }) }}
          </Button>
          <Button
            size="xs"
            variant="outline"
            class="h-7 px-2 border-border"
            :disabled="loading"
            :title="t('player.mapManager.refreshTitle')"
            @click="loadList"
          >
            <RefreshCw :class="['w-3.5 h-3.5', loading ? 'animate-spin' : '']" />
          </Button>
        </div>

        <div class="flex items-center gap-1.5 flex-wrap">
          <Button
            v-if="filteredRows.length > 0"
            size="xs"
            variant="outline"
            class="h-7 px-2 border-border text-[11px]"
            @click="selectAllFiltered"
          >
            {{ t('player.mapManager.selectAll') }}
          </Button>
          <Button
            v-if="selectedPaths.size > 0"
            size="xs"
            variant="outline"
            class="h-7 px-2 border-border text-[11px]"
            @click="clearSelection"
          >
            {{ t('player.mapManager.clearSelection', { count: selectedPaths.size }) }}
          </Button>
          <Button
            v-if="selectedPaths.size > 0"
            size="xs"
            variant="outline"
            :class="[
              'h-7 px-2.5 text-[11px] font-semibold',
              confirmBatchDelete
                ? 'bg-[#C0392B] text-white border-[#C0392B] hover:bg-[#A93226]'
                : 'btn-danger-soft',
            ]"
            @click="handleBatchDelete"
          >
            <Trash2 class="w-3.5 h-3.5 mr-1" />
            {{ confirmBatchDelete ? t('player.mapManager.confirmBatchDelete', { count: selectedPaths.size }) : t('player.mapManager.deleteSelected', { count: selectedPaths.size }) }}
          </Button>
        </div>
      </div>

      <!-- 搜索栏 -->
      <div v-if="rows.length > 3" class="relative">
        <Search class="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
        <Input
          v-model="searchQuery"
          :placeholder="t('player.mapManager.searchPlaceholder')"
          class="h-8 pl-8 text-xs bg-card border-border"
        />
      </div>

      <!-- 内嵌地图预览面板 -->
      <div
        v-if="previewTarget"
        class="rounded-xl border border-info-border bg-[#1E2430] text-white p-2.5 flex flex-col gap-2"
      >
        <div class="flex items-center justify-between gap-2 text-xs">
          <div class="min-w-0 flex items-center gap-2">
            <MapIcon class="w-4 h-4 text-primary shrink-0" />
            <span class="font-bold truncate">
              {{ previewTarget.header?.worldName || previewTarget.name }}
            </span>
            <span v-if="previewResult" class="text-[11px] text-[#B7C6D6] shrink-0">
              {{ t('player.mapManager.exploredPercent', { percent: exploredPercentLabel }) }}
            </span>
          </div>
          <button
            type="button"
            class="w-6 h-6 rounded-md hover:bg-white/10 flex items-center justify-center cursor-pointer"
            @click="closePreview"
          >
            <X class="w-4 h-4" />
          </button>
        </div>

        <div class="relative min-h-[140px] max-h-[300px] rounded-lg overflow-hidden bg-[#10131C] flex items-center justify-center">
          <div v-if="previewLoading" class="flex items-center gap-2 text-xs text-[#B7C6D6] py-8">
            <Loader2 class="w-4 h-4 animate-spin text-primary" />
            <span>{{ t('player.mapManager.decoding') }}</span>
          </div>
          <div v-else-if="previewError" class="text-xs text-secondary py-8 px-4 text-center">
            {{ previewError }}
          </div>
          <canvas
            v-show="!previewLoading && !previewError"
            ref="previewCanvasRef"
            class="max-w-full max-h-[290px] w-auto h-auto object-contain [image-rendering:pixelated]"
          />
        </div>
      </div>

      <!-- 空态 / 列表 -->
      <div
        v-if="loading && rows.length === 0"
        class="py-10 flex items-center justify-center gap-2 text-muted-foreground"
      >
        <Loader2 class="w-4 h-4 animate-spin text-primary" />
        <span>{{ t('player.mapManager.loadingList') }}</span>
      </div>

      <div
        v-else-if="rows.length === 0"
        class="py-8 px-4 text-center rounded-xl border border-dashed border-border bg-background text-muted-foreground"
      >
        {{ t('player.mapManager.emptyFolder') }}
      </div>

      <div
        v-else-if="filteredRows.length === 0"
        class="py-8 text-center text-muted-foreground rounded-xl border border-border bg-background"
      >
        {{ t('player.mapManager.emptySearch') }}
      </div>

      <div v-else class="flex flex-col gap-1.5 max-h-[48vh] overflow-y-auto pr-0.5">
        <div
          v-for="row in filteredRows"
          :key="row.path"
          :class="[
            'rounded-xl border p-2.5 flex flex-col gap-2 transition-colors',
            selectedPaths.has(row.path)
              ? 'bg-info-soft/60 border-primary'
              : 'bg-card border-border',
          ]"
        >
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div class="flex items-start gap-2.5 min-w-0 flex-1">
              <button
                type="button"
                :class="[
                  'mt-0.5 w-4 h-4 rounded flex items-center justify-center shrink-0 border cursor-pointer',
                  selectedPaths.has(row.path)
                    ? 'bg-primary border-primary text-white'
                    : 'bg-card border-border',
                ]"
                @click="toggleSelect(row.path)"
              >
                <Check v-if="selectedPaths.has(row.path)" class="w-3 h-3" />
              </button>

              <div class="min-w-0 flex-1">
                <div class="flex flex-wrap items-center gap-1.5">
                  <span class="font-bold text-foreground truncate">
                    {{ row.header?.worldName || row.name }}
                  </span>
                  <span
                    :class="['px-1.5 py-0.2 rounded text-[10px] font-semibold border', editionLabel(row.header).cls]"
                  >
                    {{ editionLabel(row.header).text }}
                  </span>
                  <span
                    v-if="row.header"
                    class="px-1.5 py-0.2 rounded text-[10px] font-semibold bg-background text-foreground-soft border border-border"
                  >
                    {{ formatMapGameVersion(row.header.version, row.header.edition) || t('common.status.unknown') }}
                  </span>
                </div>

                <div class="mt-0.5 flex flex-wrap items-center gap-2 text-[10px] text-muted-foreground">
                  <code class="font-mono text-foreground-soft truncate max-w-[260px]">{{ row.name }}</code>
                  <span>{{ formatDate(row.modifiedMs) }}</span>
                  <span v-if="row.parseError" class="text-[#C0392B]">{{ row.parseError }}</span>
                </div>
              </div>
            </div>

            <div class="flex flex-wrap items-center gap-1 shrink-0 pl-6 sm:pl-0">
              <Button
                size="xs"
                variant="outline"
                class="h-7 px-2 border-border text-info-foreground hover:bg-info-soft"
                :disabled="busyPath === row.path || Boolean(row.parseError)"
                :title="t('player.mapManager.previewTitle')"
                @click="openPreview(row)"
              >
                <Eye class="w-3.5 h-3.5 mr-1" />
                {{ t('player.mapManager.previewBtn') }}
              </Button>
              <Button
                v-if="row.header && (row.header.edition === 'relogic' || row.header.edition === 'xindong')"
                size="xs"
                variant="outline"
                class="h-7 px-2 border-border text-foreground"
                :disabled="busyPath === row.path || syncingPlayer"
                :title="row.header.edition === 'xindong' ? t('player.mapManager.switchToGlobalTitle') : t('player.mapManager.switchToCnTitle')"
                @click="handleToggleEdition(row)"
              >
                <Loader2 v-if="busyPath === row.path" class="w-3.5 h-3.5 mr-1 animate-spin" />
                <ArrowLeftRight v-else class="w-3.5 h-3.5 mr-1 text-primary" />
                {{ row.header.edition === 'xindong' ? t('player.mapManager.toGlobalBtn') : t('player.mapManager.toCnBtn') }}
              </Button>
              <Button
                v-if="row.header && row.header.edition !== 'xindong'"
                size="xs"
                variant="outline"
                :class="[
                  'h-7 px-2',
                  versionEditPath === row.path
                    ? 'bg-info-soft text-info-foreground border-info-border'
                    : 'border-border text-foreground',
                ]"
                :disabled="busyPath === row.path || syncingPlayer"
                :title="t('player.mapManager.convertVersionTitle')"
                @click="versionEditPath = versionEditPath === row.path ? null : row.path"
              >
                <span>{{ t('player.mapManager.versionBtn') }}</span>
                <ChevronDown :class="['w-3 h-3 ml-0.5 transition-transform', versionEditPath === row.path ? 'rotate-180' : '']" />
              </Button>
              <Button
                v-if="canRevealFolder"
                size="xs"
                variant="outline"
                class="h-7 px-2 border-border text-foreground"
                :disabled="busyPath === row.path"
                :title="t('player.mapManager.revealRowTitle')"
                @click="handleRevealRow(row)"
              >
                <FolderOpen class="w-3.5 h-3.5 text-primary" />
              </Button>
              <Button
                size="xs"
                variant="outline"
                :class="[
                  'h-7 px-2',
                  confirmDeletePath === row.path
                    ? 'bg-[#C0392B] text-white border-[#C0392B] hover:bg-[#A93226]'
                    : 'btn-danger-soft',
                ]"
                :disabled="busyPath === row.path"
                @click="handleDeleteRow(row)"
              >
                <Trash2 v-if="confirmDeletePath !== row.path" class="w-3.5 h-3.5" />
                <span v-else class="text-[11px] font-semibold">{{ t('player.mapManager.confirmDeleteShort') }}</span>
              </Button>
            </div>
          </div>

          <div
            v-if="row.header && row.header.edition !== 'xindong' && versionEditPath === row.path"
            class="border-t border-border/60 pt-2 pl-6 flex flex-wrap items-center gap-1.5"
          >
            <span class="text-[11px] text-muted-foreground mr-0.5">{{ t('player.mapManager.targetVersionLabel') }}</span>
            <button
              v-for="v in MAP_TARGET_VERSIONS"
              :key="v.version"
              type="button"
              :disabled="busyPath === row.path"
              :class="[
                'px-2 py-0.5 rounded-lg text-[11px] font-semibold border transition-all cursor-pointer disabled:opacity-50',
                nearestMapTargetVersion(row.header.version) === v.version
                  ? 'bg-info-soft text-info-foreground border-info-border font-bold shadow-2xs'
                  : v.highlight
                    ? 'bg-secondary/55 text-foreground border-highlight/70 hover:bg-secondary'
                    : 'bg-card text-foreground border-border hover:bg-muted',
              ]"
              @click="handleConvertVersion(row, v.version)"
            >
              {{ v.gameVersion }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </AppModal>
</template>
