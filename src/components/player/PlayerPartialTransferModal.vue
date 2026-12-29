<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  Download,
  FileJson,
  FolderOpen,
  Loader2,
  RefreshCw,
  Search,
  Upload,
} from 'lucide-vue-next';
import AppModal from '@/components/ui/AppModal.vue';
import SlidingIndicator from '@/components/ui/SlidingIndicator.vue';
import { useSlidingTabs } from '@/utils/motion';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { decryptPlr } from '@/core/crypto';
import { findVersionInfo, parsePlr, type PlayerData } from '@/core/plr';
import {
  PARTIAL_MODULE_DEFS,
  PARTIAL_MODULE_GROUPS,
  PARTIAL_MODULE_MAP,
  PARTIAL_QUICK_PRESETS,
  PERMANENT_UNLOCK_TOTAL,
  buildPartialPresetJson,
  countNonEmptyItems,
  countPermanentUnlocks,
  detectPlayerEdition,
  extractModulePayload,
  extractPartialSourceFromPlayer,
  formatPlayTimeCompact,
  parsePlayerPartialPreset,
  previewPartialImport,
  type BuffsPayload,
  type CreativePowersPayload,
  type ItemListPayload,
  type LoadoutGearPayload,
  type LoadoutVanityPayload,
  type MiscEquipsPayload,
  type ParsedPartialSource,
  type PartialImportSelection,
  type PartialImportSummary,
  type PartialMergeMode,
  type PartialModuleDef,
  type PartialModuleId,
  type PermanentPayload,
  type PreferencesPayload,
  type ResearchPayload,
  type SpawnsPayload,
  type StatsPayload,
  type VitalsPayload,
} from '@/core/plrPartial';
import { exportFile, formatExportToast } from '@/platform/exportFile';
import {
  getPlayerScreenSnapshot,
  loadPlayerLibrarySummaries,
  type PlayerLibrarySummary,
} from '@/platform/playerLibrary';
import {
  discoverSaveSources,
  formatSaveSourceLabel,
  getStorageAdapter,
  hasNativeLibrary,
  listSaveLibrary,
  readActiveSaveSourceId,
  readSaveBytes,
  type SaveSource,
} from '@/platform/saveStorage';
import { applyPlayerPartialImport, showToast, store } from '@/store';
import PartialModuleChecklist, { type PartialModuleGroupView } from './PartialModuleChecklist.vue';

const props = defineProps<{
  open: boolean;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
}>();

const { t } = useI18n();
const adapter = getStorageAdapter();
const nativeLibrary = hasNativeLibrary();

type TransferTab = 'import' | 'export';
type PresetKind = 'outfit' | 'gearAndStorage' | 'journey';
type TaggedSummary = PlayerLibrarySummary & { sourceId?: string; sourceLabel?: string };

const activeTab = ref<TransferTab>('import');
const {
  barRef: modeTabBarRef,
  indicator: modeTabIndicator,
  animClass: tabAnimClass,
  tabAttr: modeTabAttr,
} = useSlidingTabs({
  order: ['import', 'export'] as const,
  current: () => activeTab.value,
  deps: [() => props.open],
});
const parsedSource = ref<ParsedPartialSource | null>(null);
const sourceError = ref<string | null>(null);
const sourceLoading = ref(false);
const dragOver = ref(false);
const fileInputRef = ref<HTMLInputElement | null>(null);

const librarySources = ref<SaveSource[]>([]);
const activeSourceId = ref<string>('all');
const libraryItems = ref<TaggedSummary[]>([]);
const libraryLoading = ref(false);
const libraryError = ref<string | null>(null);
const librarySearch = ref('');

const globalMode = ref<PartialMergeMode>('merge-keep');
const importSelection = ref<PartialImportSelection>({});
const exportSelected = ref<Set<PartialModuleId>>(new Set(['appearance', 'loadout1Vanity']));
const exportFileName = ref('player_preset.json');
const exporting = ref(false);

const currentPlayer = computed(() => store.player);

function normalizePath(p: string | null | undefined): string {
  return (p || '').trim().replace(/\\/g, '/').toLowerCase();
}

function sanitizeStem(raw: string): string {
  const cleaned = (raw || '').trim().replace(/[<>:"/\\|?*\x00-\x1f]+/g, '_');
  return cleaned || 'player';
}

function ensureJsonExt(raw: string): string {
  const trimmed = (raw || '').trim().replace(/[<>:"/\\|?*\x00-\x1f]+/g, '_');
  const base = trimmed || `${sanitizeStem(currentPlayer.value?.name || 'player')}_preset`;
  return base.toLowerCase().endsWith('.json') ? base : `${base}.json`;
}

function resetExportDefaultName() {
  exportFileName.value = `${sanitizeStem(currentPlayer.value?.name || 'player')}_preset.json`;
}

function clearSource() {
  parsedSource.value = null;
  importSelection.value = {};
  sourceError.value = null;
}

watch(
  () => [store.plrSourcePath, store.fileName],
  () => {
    clearSource();
    resetExportDefaultName();
  }
);

watch(
  () => props.open,
  (isOpen) => {
    if (!isOpen) return;
    clearSource();
    libraryError.value = null;
    librarySearch.value = '';
    resetExportDefaultName();
    if (nativeLibrary) {
      const snap = getPlayerScreenSnapshot();
      const hasSeed = Boolean(snap && snap.summaries.length > 0);
      if (snap) {
        librarySources.value = snap.sources;
      }
      const savedSourceId = readActiveSaveSourceId('player');
      activeSourceId.value =
        savedSourceId !== 'all' && librarySources.value.some((s) => s.id === savedSourceId)
          ? savedSourceId
          : 'all';
      if (hasSeed && snap) {
        libraryItems.value = snap.summaries;
      }
      void loadLocalLibrary(hasSeed);
    }
  },
  { immediate: true }
);

const excludedPath = computed(() => normalizePath(store.plrSourcePath));

const selectableLibrary = computed(() =>
  libraryItems.value
    .filter((item) => {
      if (!item.item.primary) return false;
      if (excludedPath.value && normalizePath(item.previewPath) === excludedPath.value) {
        return false;
      }
      return true;
    })
    .slice()
    .sort((a, b) => b.modifiedMs - a.modifiedMs)
);

const sourceCounts = computed(() => {
  const counts = new Map<string, number>();
  for (const s of selectableLibrary.value) {
    if (s.sourceId) counts.set(s.sourceId, (counts.get(s.sourceId) ?? 0) + 1);
  }
  return counts;
});

function sourceLabelOf(entry: TaggedSummary): string {
  if (!entry.sourceId) return entry.sourceLabel || '';
  const src = librarySources.value.find((s) => s.id === entry.sourceId);
  return src ? formatSaveSourceLabel(src, librarySources.value) : entry.sourceLabel || '';
}

const filteredLibrary = computed(() => {
  const q = librarySearch.value.trim().toLowerCase();
  return selectableLibrary.value.filter((item) => {
    if (activeSourceId.value !== 'all' && item.sourceId !== activeSourceId.value) {
      return false;
    }
    if (!q) return true;
    const name = (item.player?.name || item.item.ownerBase || '').toLowerCase();
    const file = (item.previewName || '').toLowerCase();
    const label = sourceLabelOf(item).toLowerCase();
    return name.includes(q) || file.includes(q) || label.includes(q);
  });
});

async function loadLocalLibrary(silent = false) {
  if (!nativeLibrary) return;
  if (!silent) libraryLoading.value = true;
  libraryError.value = null;
  try {
    const sources = await discoverSaveSources('player');
    librarySources.value = sources;
    if (activeSourceId.value !== 'all' && !sources.some((s) => s.id === activeSourceId.value)) {
      activeSourceId.value = 'all';
    }
    const allTagged: TaggedSummary[] = [];
    for (const src of sources) {
      try {
        const items = await listSaveLibrary(src.path, 'player');
        if (items.length === 0) continue;
        const sums = await loadPlayerLibrarySummaries(items);
        const label = formatSaveSourceLabel(src, sources);
        for (const s of sums) {
          if (s) allTagged.push({ ...s, sourceId: src.id, sourceLabel: label });
        }
      } catch {
        // skip unreadable source
      }
    }
    libraryItems.value = allTagged;
  } catch (err: unknown) {
    if (!silent) {
      libraryError.value =
        err instanceof Error && err.message ? err.message : t('player.partial.libraryLoadFailed');
    }
  } finally {
    if (!silent) libraryLoading.value = false;
  }
}

function defaultModeForModule(id: PartialModuleId, preferred: PartialMergeMode): PartialMergeMode {
  const allowed = PARTIAL_MODULE_MAP[id].modes;
  if (allowed.includes(preferred)) return preferred;
  if (preferred === 'merge-prefer' && allowed.includes('merge-keep')) return 'merge-keep';
  return allowed[0];
}

function applyParsedSource(source: ParsedPartialSource) {
  parsedSource.value = source;
  sourceError.value = null;
  const nextSelection: PartialImportSelection = {};
  if (source.kind === 'preset') {
    for (const id of source.availableModules) {
      nextSelection[id] = defaultModeForModule(id, globalMode.value);
    }
  }
  importSelection.value = nextSelection;
}

async function selectLibraryPlayer(entry: TaggedSummary) {
  sourceError.value = null;
  sourceLoading.value = true;
  try {
    // 始终从磁盘读取最新字节，避免复用列表缓存的旧数据
    const raw = await readSaveBytes(entry.previewPath);
    const player: PlayerData = parsePlr(await decryptPlr(raw));
    applyParsedSource(extractPartialSourceFromPlayer(player, detectPlayerEdition(player)));
  } catch (err: unknown) {
    sourceError.value =
      err instanceof Error && err.message ? err.message : t('player.partial.parseSourceFailed');
  } finally {
    sourceLoading.value = false;
  }
}

async function loadSourceFile(file: File) {
  sourceError.value = null;
  sourceLoading.value = true;
  try {
    const buffer = new Uint8Array(await file.arrayBuffer());
    const looksLikeJson =
      file.name.toLowerCase().endsWith('.json') ||
      new TextDecoder('utf-8', { fatal: false }).decode(buffer.subarray(0, 64)).trimStart().startsWith('{');
    if (looksLikeJson) {
      const text = new TextDecoder('utf-8').decode(buffer);
      applyParsedSource(parsePlayerPartialPreset(text));
    } else {
      const player = parsePlr(await decryptPlr(buffer));
      applyParsedSource(extractPartialSourceFromPlayer(player, detectPlayerEdition(player)));
    }
  } catch (err: unknown) {
    sourceError.value =
      err instanceof Error && err.message ? err.message : t('player.partial.parseSourceFailed');
  } finally {
    sourceLoading.value = false;
  }
}

function triggerFilePick() {
  fileInputRef.value?.click();
}

async function onFileChange(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (file) await loadSourceFile(file);
}

async function onDropFile(e: DragEvent) {
  dragOver.value = false;
  const file = e.dataTransfer?.files?.[0];
  if (file) await loadSourceFile(file);
}

const availableSet = computed<Set<PartialModuleId>>(
  () => new Set(parsedSource.value?.availableModules ?? [])
);

const allGroups = computed<PartialModuleGroupView[]>(() =>
  PARTIAL_MODULE_GROUPS.map((id) => ({
    id,
    defs: PARTIAL_MODULE_DEFS.filter((d) => d.group === id),
  }))
);

const visibleImportGroups = computed<PartialModuleGroupView[]>(() =>
  allGroups.value
    .map((g) => ({
      id: g.id,
      defs: g.defs.filter((d) => availableSet.value.has(d.id)),
    }))
    .filter((g) => g.defs.length > 0)
);

const quickPresetButtons = computed<Array<{ key: PresetKind; label: string }>>(() => {
  const all = [
    { key: 'outfit' as const, label: t('player.partial.presetOutfit') },
    { key: 'gearAndStorage' as const, label: t('player.partial.presetGearStorage') },
    { key: 'journey' as const, label: t('player.partial.presetJourney') },
  ];
  if (activeTab.value === 'export') return all;
  return all.filter((p) => PARTIAL_QUICK_PRESETS[p.key].some((id) => availableSet.value.has(id)));
});

function toggleImportModule(id: PartialModuleId) {
  if (!availableSet.value.has(id)) return;
  const next = { ...importSelection.value };
  if (next[id]) delete next[id];
  else next[id] = defaultModeForModule(id, globalMode.value);
  importSelection.value = next;
}

function toggleImportGroup(ids: PartialModuleId[], selectAll: boolean) {
  const next = { ...importSelection.value };
  for (const id of ids) {
    if (!availableSet.value.has(id)) continue;
    if (selectAll) {
      if (!next[id]) next[id] = defaultModeForModule(id, globalMode.value);
    } else {
      delete next[id];
    }
  }
  importSelection.value = next;
}

function setModuleMode(id: PartialModuleId, mode: PartialMergeMode) {
  if (!availableSet.value.has(id)) return;
  importSelection.value = {
    ...importSelection.value,
    [id]: defaultModeForModule(id, mode),
  };
}

function setGlobalMode(mode: PartialMergeMode) {
  globalMode.value = mode;
  const next: PartialImportSelection = { ...importSelection.value };
  for (const key of Object.keys(next) as PartialModuleId[]) {
    if (next[key]) next[key] = defaultModeForModule(key, mode);
  }
  importSelection.value = next;
}

function applyImportPreset(kind: PresetKind | 'all' | 'clear') {
  if (kind === 'clear') {
    importSelection.value = {};
    return;
  }
  const ids =
    kind === 'all'
      ? parsedSource.value?.availableModules ?? []
      : PARTIAL_QUICK_PRESETS[kind].filter((id) => availableSet.value.has(id));
  if (ids.length === 0) return;
  const next: PartialImportSelection = {};
  for (const id of ids) next[id] = defaultModeForModule(id, globalMode.value);
  importSelection.value = next;
}

function toggleExportModule(id: PartialModuleId) {
  const next = new Set(exportSelected.value);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  exportSelected.value = next;
}

function toggleExportGroup(ids: PartialModuleId[], selectAll: boolean) {
  const next = new Set(exportSelected.value);
  for (const id of ids) {
    if (selectAll) next.add(id);
    else next.delete(id);
  }
  exportSelected.value = next;
}

function applyExportPreset(kind: PresetKind | 'all' | 'clear') {
  if (kind === 'clear') {
    exportSelected.value = new Set();
    return;
  }
  const ids =
    kind === 'all' ? PARTIAL_MODULE_DEFS.map((d) => d.id) : PARTIAL_QUICK_PRESETS[kind];
  exportSelected.value = new Set(ids);
}

function summarizePayload(id: PartialModuleId, payload: unknown): string {
  if (!payload) return '';
  switch (id) {
    case 'appearance':
      return `#${(payload as { hair: number }).hair + 1}`;
    case 'vitals': {
      const p = payload as VitalsPayload;
      return `${p.statLifeMax}/${p.statManaMax}`;
    }
    case 'permanent':
      return `${countPermanentUnlocks(payload as PermanentPayload)}/${PERMANENT_UNLOCK_TOTAL}`;
    case 'loadout1Gear':
    case 'loadout2Gear':
    case 'loadout3Gear':
      return t('player.partial.summaryItems', {
        count: countNonEmptyItems((payload as LoadoutGearPayload).armor),
      });
    case 'loadout1Vanity':
    case 'loadout2Vanity':
    case 'loadout3Vanity': {
      const p = payload as LoadoutVanityPayload;
      return t('player.partial.summaryItems', {
        count: countNonEmptyItems(p.vanity) + countNonEmptyItems(p.dye),
      });
    }
    case 'miscEquips': {
      const p = payload as MiscEquipsPayload;
      return t('player.partial.summaryItems', {
        count: countNonEmptyItems(p.miscEquips) + countNonEmptyItems(p.miscDyes),
      });
    }
    case 'inventory':
    case 'bank':
    case 'bank2':
    case 'bank3':
    case 'bank4':
      return t('player.partial.summaryItems', {
        count: countNonEmptyItems((payload as ItemListPayload).items),
      });
    case 'buffs':
      return t('player.partial.summaryCount', { count: (payload as BuffsPayload).buffs.length });
    case 'research':
      return t('player.partial.summaryCount', { count: (payload as ResearchPayload).unlocks.length });
    case 'creativePowers':
      return t('player.partial.summaryCount', { count: (payload as CreativePowersPayload).powers.length });
    case 'spawns':
      return t('player.partial.summaryCount', { count: (payload as SpawnsPayload).spawns.length });
    case 'preferences': {
      const p = payload as PreferencesPayload;
      const hidden = p.hideInfo ? p.hideInfo.filter(Boolean).length : 0;
      return hidden > 0 ? t('player.partial.summaryHidden', { count: hidden }) : '';
    }
    case 'stats': {
      const p = payload as StatsPayload;
      return p.playTime !== undefined ? formatPlayTimeCompact(p.playTime) : '';
    }
  }
}

function getImportMeta(def: PartialModuleDef): string {
  const src = parsedSource.value;
  if (!src) return '';
  const srcText = summarizePayload(def.id, src.payloads[def.id]);
  if (currentPlayer.value && (def.id === 'vitals' || def.id === 'permanent')) {
    const dstText = summarizePayload(def.id, extractModulePayload(currentPlayer.value, def.id));
    return `${dstText} → ${srcText}`;
  }
  return srcText;
}

function getExportMeta(def: PartialModuleDef): string {
  return currentPlayer.value ? summarizePayload(def.id, extractModulePayload(currentPlayer.value, def.id)) : '';
}

const sourceMetaText = computed(() => {
  const src = parsedSource.value;
  if (!src) return '';
  const ed = t(src.sourceEdition === 'xindong' ? 'common.edition.xindong' : 'common.edition.relogic');
  return `${ed} · ${findVersionInfo(src.sourceVersion).gameVersion}`;
});

const selectedImportCount = computed(
  () => Object.keys(importSelection.value).filter((k) => Boolean(importSelection.value[k as PartialModuleId])).length
);

const importPreview = computed<PartialImportSummary | null>(() => {
  if (!parsedSource.value || !currentPlayer.value || selectedImportCount.value === 0) return null;
  return previewPartialImport(
    currentPlayer.value,
    parsedSource.value,
    importSelection.value,
    store.targetVersion,
    store.targetEdition
  );
});

function formatSummaryParts(summary: PartialImportSummary): string {
  const parts: string[] = [];
  if (summary.overwriteModules > 0) parts.push(t('player.partial.previewOverwriteModules', { count: summary.overwriteModules }));
  if (summary.itemsInserted > 0) parts.push(t('player.partial.previewItemsAdd', { count: summary.itemsInserted }));
  if (summary.itemsOverwritten > 0) parts.push(t('player.partial.previewItemsOver', { count: summary.itemsOverwritten }));
  if (summary.itemsSkippedOverflow > 0) parts.push(t('player.partial.previewItemsSkip', { count: summary.itemsSkippedOverflow }));
  if (summary.researchAdded > 0) parts.push(t('player.partial.previewResearchAdd', { count: summary.researchAdded }));
  if (summary.researchUpdated > 0) parts.push(t('player.partial.previewResearchUpd', { count: summary.researchUpdated }));
  if (summary.buffsAdded > 0) parts.push(t('player.partial.previewBuffsAdd', { count: summary.buffsAdded }));
  if (summary.buffsUpdated > 0) parts.push(t('player.partial.previewBuffsUpd', { count: summary.buffsUpdated }));
  if (summary.buffsSkippedOverflow > 0) parts.push(t('player.partial.previewBuffsSkip', { count: summary.buffsSkippedOverflow }));
  if (summary.spawnsAdded > 0) parts.push(t('player.partial.previewSpawnsAdd', { count: summary.spawnsAdded }));
  if (summary.spawnsUpdated > 0) parts.push(t('player.partial.previewSpawnsUpd', { count: summary.spawnsUpdated }));
  if (summary.incompatibleCleaned > 0) parts.push(t('player.partial.previewCleaned', { count: summary.incompatibleCleaned }));
  return parts.join(' · ') || t('player.partial.previewModules', { count: summary.appliedModules });
}

function difficultyLabel(diff: number): string {
  if (diff === 1) return t('player.difficulty.mediumcore');
  if (diff === 2) return t('player.difficulty.hardcore');
  if (diff === 3) return t('player.difficulty.journey');
  return t('player.difficulty.classic');
}

function globalModeLabel(mode: PartialMergeMode): string {
  if (mode === 'overwrite') return t('player.partial.modeOverwrite');
  if (mode === 'merge-keep') return t('player.partial.modeMergeKeep');
  return t('player.partial.modeMergePrefer');
}

function onConfirmImport() {
  if (!parsedSource.value || !currentPlayer.value || selectedImportCount.value === 0) return;
  const summary = applyPlayerPartialImport(parsedSource.value, importSelection.value);
  if (!summary || summary.appliedModules === 0) return;
  emit('close');
  showToast(t('player.partial.importAppliedToast', { summary: formatSummaryParts(summary) }), 4000);
}

const exportHintText = computed(() => {
  if (adapter.kind === 'tauri') return t('player.partial.exportHintDesktop');
  if (adapter.kind === 'android') return t('player.partial.exportHintAndroid');
  return t('player.partial.exportHintWeb');
});

async function onConfirmExport() {
  const player = currentPlayer.value;
  if (!player || exportSelected.value.size === 0 || exporting.value) return;
  exporting.value = true;
  try {
    const json = buildPartialPresetJson(
      player,
      Array.from(exportSelected.value),
      store.targetEdition,
      store.targetVersion
    );
    const res = await exportFile({
      fileName: ensureJsonExt(exportFileName.value),
      mimeType: 'application/json;charset=utf-8',
      category: 'json',
      data: json,
    });
    if (!res.cancelled) {
      showToast(
        formatExportToast(t('player.partial.exportLabel', { count: exportSelected.value.size }), res),
        3600
      );
      if (res.saved) emit('close');
    }
  } catch (err: unknown) {
    showToast(err instanceof Error && err.message ? err.message : t('player.partial.exportFailed'), 3600);
  } finally {
    exporting.value = false;
  }
}

function onClose() {
  if (exporting.value) return;
  emit('close');
}
</script>

<template>
  <AppModal
    :open="open"
    variant="dialog"
    max-width-class="max-w-2xl"
    body-class="p-0 flex flex-col overflow-hidden flex-1 min-h-0 text-xs"
    z-index-class="z-[90]"
    @close="onClose"
  >
    <template #header>
      <div class="flex items-center gap-3 min-w-0">
        <h3 class="text-sm font-bold text-foreground whitespace-nowrap">
          {{ t('player.partial.modalTitle') }}
        </h3>
        <div ref="modeTabBarRef" class="relative inline-flex rounded-lg border border-border bg-card p-0.5 shrink-0">
          <SlidingIndicator :state="modeTabIndicator" class="rounded-md bg-info-soft shadow-2xs" />
          <button
            type="button"
            :data-tab-active="modeTabAttr('import')"
            :class="[
              'relative z-10 inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap',
              activeTab === 'import'
                ? ['text-info-foreground', modeTabIndicator.fallback('bg-info-soft')]
                : 'text-muted-foreground hover:text-foreground',
            ]"
            @click="activeTab = 'import'"
          >
            <Download class="w-3.5 h-3.5" />
            <span>{{ t('player.partial.tabImport') }}</span>
          </button>
          <button
            type="button"
            :data-tab-active="modeTabAttr('export')"
            :class="[
              'relative z-10 inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap',
              activeTab === 'export'
                ? ['text-info-foreground', modeTabIndicator.fallback('bg-info-soft')]
                : 'text-muted-foreground hover:text-foreground',
            ]"
            @click="activeTab = 'export'"
          >
            <Upload class="w-3.5 h-3.5" />
            <span>{{ t('player.partial.tabExport') }}</span>
          </button>
        </div>
      </div>
    </template>

    <input
      ref="fileInputRef"
      type="file"
      accept=".plr,.json,application/json,application/octet-stream"
      class="hidden"
      @change="onFileChange"
    />

    <!-- IMPORT TAB -->
    <div v-if="activeTab === 'import'" key="import" :class="['flex flex-col flex-1 min-h-0 overflow-hidden', tabAnimClass]">
      <!-- Unified Source Picker -->
      <div
        v-if="!parsedSource"
        :class="[
          'p-3.5 flex flex-col gap-2.5 overflow-y-auto flex-1 transition-colors',
          dragOver ? 'bg-info-soft/40' : '',
        ]"
        @dragover.prevent="dragOver = true"
        @dragleave.self="dragOver = false"
        @drop.prevent="onDropFile"
      >
        <template v-if="nativeLibrary">
          <div class="flex items-center gap-1.5 flex-wrap">
            <div v-if="selectableLibrary.length > 4" class="relative flex-1 min-w-[160px]">
              <Search class="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                v-model="librarySearch"
                class="h-8 pl-8 text-xs bg-background border-border"
                :placeholder="t('player.partial.librarySearchPlaceholder')"
              />
            </div>
            <Button
              variant="outline"
              size="sm"
              class="h-8 px-2.5 text-xs border-border bg-card text-foreground hover:bg-muted shrink-0"
              :disabled="libraryLoading"
              @click="loadLocalLibrary(false)"
            >
              <RefreshCw :class="['w-3.5 h-3.5', libraryLoading ? 'animate-spin' : '']" />
            </Button>
            <Button
              variant="outline"
              size="sm"
              class="h-8 px-2.5 text-xs border-border bg-card text-foreground hover:bg-muted gap-1.5 shrink-0"
              :disabled="sourceLoading"
              @click="triggerFilePick"
            >
              <FileJson class="w-3.5 h-3.5 text-primary" />
              <span>{{ t('player.partial.pickFileShort') }}</span>
            </Button>
          </div>

          <!-- Folder classification pills matching SaveSourceBar -->
          <div
            v-if="librarySources.length > 0"
            class="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar shrink-0"
          >
            <button
              v-if="librarySources.length > 1"
              type="button"
              :class="[
                'inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap border transition-colors cursor-pointer shrink-0',
                activeSourceId === 'all'
                  ? 'bg-primary border-primary text-white shadow-2xs font-semibold'
                  : 'bg-card border-border text-foreground-soft hover:bg-background',
              ]"
              @click="activeSourceId = 'all'"
            >
              <span>{{ t('common.status.all') }} ({{ selectableLibrary.length }})</span>
            </button>
            <button
              v-for="src in librarySources"
              :key="src.id"
              type="button"
              :title="src.path"
              :class="[
                'inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap border transition-colors cursor-pointer shrink-0',
                librarySources.length === 1 || activeSourceId === src.id
                  ? 'bg-primary border-primary text-white shadow-2xs font-semibold'
                  : 'bg-card border-border text-foreground-soft hover:bg-background',
              ]"
              @click="activeSourceId = librarySources.length === 1 ? 'all' : src.id"
            >
              {{ formatSaveSourceLabel(src, librarySources) }} ({{ sourceCounts.get(src.id) ?? 0 }})
            </button>
          </div>

          <div
            v-if="libraryLoading && libraryItems.length === 0"
            class="py-8 flex items-center justify-center gap-2 text-muted-foreground"
          >
            <Loader2 class="w-4 h-4 animate-spin" />
            <span>{{ t('player.partial.libraryLoading') }}</span>
          </div>

          <div
            v-else-if="libraryError"
            class="rounded-xl border border-danger-border bg-danger-soft px-3 py-2 text-danger-foreground"
          >
            {{ libraryError }}
          </div>

          <div v-else-if="filteredLibrary.length > 0" class="flex flex-col gap-1.5">
            <button
              v-for="entry in filteredLibrary"
              :key="entry.previewPath"
              type="button"
              :disabled="sourceLoading"
              class="w-full text-left px-3 py-2 rounded-xl border border-border bg-card hover:bg-background hover:border-primary/60 transition-colors cursor-pointer flex items-center justify-between gap-2 disabled:opacity-60"
              @click="selectLibraryPlayer(entry)"
            >
              <div class="min-w-0 flex flex-col">
                <span class="font-bold text-foreground truncate">
                  {{ entry.player?.name || entry.item.ownerBase }}
                </span>
                <span class="text-[11px] text-muted-foreground truncate font-mono">
                  {{ entry.previewName }}
                  <template v-if="activeSourceId === 'all' && librarySources.length > 1 && sourceLabelOf(entry)">
                    · {{ sourceLabelOf(entry) }}
                  </template>
                </span>
              </div>
              <div v-if="entry.player" class="flex items-center gap-1 shrink-0">
                <span class="px-1.5 py-0.5 rounded-md text-[10px] font-medium bg-background border border-border text-foreground-soft">
                  {{ difficultyLabel(entry.player.difficulty) }}
                </span>
                <span class="px-1.5 py-0.5 rounded-md text-[10px] font-medium bg-muted text-foreground-soft">
                  {{ findVersionInfo(entry.player.version).gameVersion }}
                </span>
              </div>
            </button>
          </div>

          <div
            v-else-if="selectableLibrary.length > 0"
            class="py-8 text-center text-muted-foreground rounded-xl border border-dashed border-border bg-background/60 px-4"
          >
            {{ librarySearch.trim() ? t('player.select.emptySearch') : t('player.select.emptyFolder') }}
          </div>

          <button
            v-else
            type="button"
            :disabled="sourceLoading"
            :class="[
              'w-full py-9 px-4 rounded-xl border-2 border-dashed transition-colors cursor-pointer flex flex-col items-center justify-center gap-1.5 text-center',
              dragOver ? 'border-primary bg-info-soft/50' : 'border-border bg-background/60 hover:border-primary/60',
            ]"
            @click="triggerFilePick"
          >
            <Loader2 v-if="sourceLoading" class="w-6 h-6 text-primary animate-spin" />
            <FolderOpen v-else class="w-6 h-6 text-primary" />
            <span class="font-bold text-foreground">{{ t('player.partial.pickFileShort') }}</span>
            <span class="text-[11px] text-muted-foreground">{{ t('player.partial.dropHint') }}</span>
          </button>
        </template>

        <button
          v-else
          type="button"
          :disabled="sourceLoading"
          :class="[
            'w-full py-12 px-4 rounded-xl border-2 border-dashed transition-colors cursor-pointer flex flex-col items-center justify-center gap-2 text-center',
            dragOver ? 'border-primary bg-info-soft/50' : 'border-border bg-background/60 hover:border-primary/60',
          ]"
          @click="triggerFilePick"
        >
          <Loader2 v-if="sourceLoading" class="w-7 h-7 text-primary animate-spin" />
          <FolderOpen v-else class="w-7 h-7 text-primary" />
          <span class="font-bold text-foreground">{{ t('player.partial.pickFileShort') }}</span>
          <span class="text-[11px] text-muted-foreground">{{ t('player.partial.dropHint') }}</span>
        </button>

        <div
          v-if="sourceError"
          class="rounded-xl border border-danger-border bg-danger-soft px-3 py-2 text-danger-foreground"
        >
          {{ sourceError }}
        </div>
      </div>

      <!-- Loaded Source Checklist -->
      <template v-else>
        <div class="px-3.5 py-2 border-b border-border bg-background/70 flex items-center justify-between gap-2 shrink-0">
          <div class="flex items-center gap-2 min-w-0">
            <span
              class="shrink-0 px-1.5 py-0.5 rounded text-[10px] font-bold border"
              :class="
                parsedSource.kind === 'preset'
                  ? 'bg-info-soft text-info-foreground border-info-border'
                  : 'bg-muted text-foreground border-border'
              "
            >
              {{ parsedSource.kind === 'preset' ? 'JSON' : '.PLR' }}
            </span>
            <span class="font-bold text-foreground truncate">{{ parsedSource.sourceName }}</span>
            <span class="text-[11px] text-muted-foreground truncate">{{ sourceMetaText }}</span>
          </div>
          <Button
            variant="outline"
            size="xs"
            class="h-6 text-[11px] px-2 border-border bg-card text-foreground hover:bg-muted shrink-0"
            @click="clearSource"
          >
            {{ t('player.partial.changeSource') }}
          </Button>
        </div>

        <div class="px-3.5 py-2 border-b border-border bg-card flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div class="flex flex-wrap items-center gap-1">
            <button
              v-for="p in quickPresetButtons"
              :key="p.key"
              type="button"
              class="px-2 py-0.5 rounded-md border border-border bg-background hover:bg-muted text-[11px] font-medium text-foreground cursor-pointer"
              @click="applyImportPreset(p.key)"
            >
              {{ p.label }}
            </button>
            <button
              type="button"
              class="px-2 py-0.5 rounded-md border border-border bg-background hover:bg-muted text-[11px] font-medium text-foreground cursor-pointer"
              @click="applyImportPreset('all')"
            >
              {{ t('player.partial.selectAll') }}
            </button>
            <button
              type="button"
              class="px-2 py-0.5 rounded-md border border-border bg-background hover:bg-muted text-[11px] font-medium text-muted-foreground cursor-pointer"
              @click="applyImportPreset('clear')"
            >
              {{ t('player.partial.clearAll') }}
            </button>
          </div>

          <div class="inline-flex items-center gap-1 bg-background border border-border rounded-lg p-0.5 shrink-0">
            <span class="text-[10px] text-muted-foreground px-1">{{ t('player.partial.mergeStrategyLabel') }}</span>
            <button
              v-for="m in (['overwrite', 'merge-keep', 'merge-prefer'] as const)"
              :key="m"
              type="button"
              :class="[
                'px-1.5 py-0.5 rounded text-[10px] font-semibold transition-colors cursor-pointer whitespace-nowrap',
                globalMode === m
                  ? 'bg-info-soft text-info-foreground'
                  : 'text-foreground-soft hover:text-foreground',
              ]"
              @click="setGlobalMode(m)"
            >
              {{ globalModeLabel(m) }}
            </button>
          </div>
        </div>

        <PartialModuleChecklist
          :groups="visibleImportGroups"
          mode="import"
          :selected-import="importSelection"
          :get-meta="getImportMeta"
          @toggle="toggleImportModule"
          @toggle-group="toggleImportGroup"
          @set-mode="setModuleMode"
        />

        <div
          v-if="importPreview"
          class="px-3.5 py-1.5 border-t border-info-border bg-info-soft text-[11px] text-info-foreground shrink-0"
        >
          {{ formatSummaryParts(importPreview) }}
        </div>
      </template>
    </div>

    <!-- EXPORT TAB -->
    <div v-else key="export" :class="['flex flex-col flex-1 min-h-0 overflow-hidden', tabAnimClass]">
      <div class="px-3.5 py-2 border-b border-border bg-card flex flex-wrap items-center gap-1 shrink-0">
        <button
          v-for="p in quickPresetButtons"
          :key="p.key"
          type="button"
          class="px-2 py-0.5 rounded-md border border-border bg-background hover:bg-muted text-[11px] font-medium text-foreground cursor-pointer"
          @click="applyExportPreset(p.key)"
        >
          {{ p.label }}
        </button>
        <button
          type="button"
          class="px-2 py-0.5 rounded-md border border-border bg-background hover:bg-muted text-[11px] font-medium text-foreground cursor-pointer"
          @click="applyExportPreset('all')"
        >
          {{ t('player.partial.selectAll') }}
        </button>
        <button
          type="button"
          class="px-2 py-0.5 rounded-md border border-border bg-background hover:bg-muted text-[11px] font-medium text-muted-foreground cursor-pointer"
          @click="applyExportPreset('clear')"
        >
          {{ t('player.partial.clearAll') }}
        </button>
      </div>

      <PartialModuleChecklist
        :groups="allGroups"
        mode="export"
        :selected-export="exportSelected"
        :get-meta="getExportMeta"
        @toggle="toggleExportModule"
        @toggle-group="toggleExportGroup"
      />

      <div class="px-3.5 py-2 border-t border-border bg-background/70 flex items-center gap-2 shrink-0 flex-wrap">
        <span class="text-[11px] font-semibold text-foreground shrink-0">{{ t('player.partial.exportFileName') }}</span>
        <Input
          v-model="exportFileName"
          class="h-7 text-xs bg-card border-border font-mono flex-1 min-w-[160px]"
          placeholder="player_preset.json"
        />
        <span class="text-[10px] text-muted-foreground shrink-0">{{ exportHintText }}</span>
      </div>
    </div>

    <template #footer>
      <div class="flex items-center justify-end gap-2 w-full">
        <Button
          variant="ghost"
          size="sm"
          class="text-xs text-foreground-soft"
          :disabled="exporting"
          @click="onClose"
        >
          {{ t('player.common.cancel') }}
        </Button>

        <Button
          v-if="activeTab === 'import'"
          size="sm"
          class="text-xs bg-primary hover:bg-primary-hover text-white gap-1.5"
          :disabled="!parsedSource || selectedImportCount === 0"
          @click="onConfirmImport"
        >
          <Download class="w-3.5 h-3.5" />
          <span>{{ t('player.partial.applyBtnCount', { count: selectedImportCount }) }}</span>
        </Button>

        <Button
          v-else
          size="sm"
          class="text-xs bg-primary hover:bg-primary-hover text-white gap-1.5"
          :disabled="exportSelected.size === 0 || exporting"
          @click="onConfirmExport"
        >
          <Loader2 v-if="exporting" class="w-3.5 h-3.5 animate-spin" />
          <Upload v-else class="w-3.5 h-3.5" />
          <span>{{ t('player.partial.exportBtn', { count: exportSelected.size }) }}</span>
        </Button>
      </div>
    </template>
  </AppModal>
</template>
