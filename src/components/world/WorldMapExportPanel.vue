<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  Check,
  ChevronDown,
  Download,
  FolderInput,
  Loader2,
  Map as MapIcon,
  Plus,
  RefreshCw,
  Search,
} from 'lucide-vue-next';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import GuideIcon from '@/components/guide/GuideIcon.vue';
import { showToast, store } from '@/store';
import { exportFile, formatExportToast } from '@/platform/exportFile';
import {
  addCustomSaveSource,
  discoverSaveSources,
  getStorageAdapter,
  hasNativeLibrary,
  listSaveLibrary,
  parentDirFromSavePath,
  pickAndroidFolderViaShizuku,
  pickSaveFolder,
  playerMapFolderBase,
  writePlayerMapFile,
  type SaveSource,
} from '@/platform/saveStorage';
import { loadPlayerLibrarySummaries } from '@/platform/playerLibrary';
import {
  MAP_TARGET_VERSIONS,
  XINDONG_CURRENT_VERSION,
  buildWorldMapFile,
  clampSupportedMapVersion,
  formatMapGameVersion,
  resolveEditionTargetVersion,
  resolveWorldMapFileName,
  type MapEdition,
} from '@/core/worldMapFile';

const { t } = useI18n();

const props = withDefaults(
  defineProps<{
    embedded?: boolean;
  }>(),
  {
    embedded: false,
  }
);

type EditionChoice = 'auto' | MapEdition;
type VersionChoice = 'auto' | number;

interface PlayerImportTarget {
  key: string;
  sourceId: string;
  sourceLabel: string;
  sourcePath: string;
  playerBase: string;
  playerName: string;
  edition: MapEdition;
  playerVersion: number;
}

const editionChoice = ref<EditionChoice>('auto');
const versionChoice = ref<VersionChoice>('auto');
const versionPanelOpen = ref(false);
const exportingFile = ref(false);
const importingTargets = ref(false);
const loadingPlayers = ref(false);
const sources = ref<SaveSource[]>([]);
const activeSourceId = ref('all');
const targets = ref<PlayerImportTarget[]>([]);
const selectedKeys = ref<Set<string>>(new Set());
const searchQuery = ref('');
const hasLoadedTargets = ref(false);

const worldData = computed(() => store.worldData);
const worldFile = computed(() => store.worldFile);
const nativeAvailable = computed(() => hasNativeLibrary());
const isAndroid = computed(() => getStorageAdapter().kind === 'android');

const canGenerateMap = computed(() => {
  const w = worldData.value;
  return Boolean(worldFile.value && w && w.props && w.sectionPointers.length >= 3);
});

const resolvedFileName = computed(() => {
  const w = worldData.value;
  if (!w?.props) return 'world.map';
  return resolveWorldMapFileName(w);
});

const worldEdition = computed<MapEdition>(() =>
  worldData.value?.edition === 'xindong' ? 'xindong' : 'relogic'
);

const worldEditionLabel = computed(() =>
  worldData.value?.edition === 'xindong'
    ? t('common.edition.xindong')
    : worldData.value?.edition === 'relogic'
      ? t('common.edition.relogic')
      : t('common.status.unknown')
);

const editionOptions = computed(() => [
  { id: 'auto' as const, label: t('world.mapExport.editionAuto') },
  { id: 'relogic' as const, label: t('common.edition.relogic') },
  { id: 'xindong' as const, label: t('common.edition.xindong') },
]);

const worldVersionLabel = computed(() =>
  formatMapGameVersion(worldData.value?.version || 0, worldEdition.value)
);

const sourceCounts = computed(() => {
  const counts = new Map<string, number>();
  for (const item of targets.value) {
    counts.set(item.sourceId, (counts.get(item.sourceId) ?? 0) + 1);
  }
  return counts;
});

const showTargetSourceBadge = computed(
  () => activeSourceId.value === 'all' && (isAndroid.value || sources.value.length > 1)
);

const filteredTargets = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();
  return targets.value.filter((item) => {
    if (activeSourceId.value !== 'all' && item.sourceId !== activeSourceId.value) return false;
    if (!q) return true;
    return (
      item.playerName.toLowerCase().includes(q) ||
      item.playerBase.toLowerCase().includes(q) ||
      item.sourceLabel.toLowerCase().includes(q)
    );
  });
});

const selectedTargets = computed(() =>
  targets.value.filter((item) => selectedKeys.value.has(item.key))
);

function toggleTarget(key: string) {
  const next = new Set(selectedKeys.value);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  selectedKeys.value = next;
}

function selectAllFiltered() {
  const next = new Set(selectedKeys.value);
  for (const item of filteredTargets.value) next.add(item.key);
  selectedKeys.value = next;
}

function clearSelection() {
  selectedKeys.value = new Set();
}

async function getCurrentSection1Bytes(): Promise<Uint8Array | null> {
  if (store.worldModifiedTiles) {
    return store.worldModifiedTiles;
  }
  const file = worldFile.value;
  const w = worldData.value;
  if (!file || !w || w.sectionPointers.length < 3) return null;
  const buf = await file.slice(w.sectionPointers[1], w.sectionPointers[2]).arrayBuffer();
  return new Uint8Array(buf);
}

async function loadPlayerTargets() {
  if (!nativeAvailable.value) return;
  loadingPlayers.value = true;
  try {
    const discovered: SaveSource[] = await discoverSaveSources('player');
    sources.value = discovered;
    if (activeSourceId.value !== 'all' && !discovered.some((s) => s.id === activeSourceId.value)) {
      activeSourceId.value = 'all';
    }
    const collected: PlayerImportTarget[] = [];

    for (const src of discovered) {
      if (!src.path) continue;
      const library = await listSaveLibrary(src.path, 'player').catch(() => []);
      const validItems = library.filter((item) => !item.isOrphan);
      if (validItems.length === 0) continue;

      const summaries = await loadPlayerLibrarySummaries(validItems).catch(() => []);
      for (let i = 0; i < validItems.length; i++) {
        const item = validItems[i];
        const summary = summaries[i];
        const rawEd = summary?.player?.edition;
        const ed: MapEdition =
          rawEd === 'xindong'
            ? 'xindong'
            : rawEd === 'relogic'
              ? 'relogic'
              : src.edition;
        collected.push({
          key: `${src.id}::${item.ownerBase}`,
          sourceId: src.id,
          sourceLabel: src.label,
          sourcePath: src.path,
          playerBase: item.ownerBase,
          playerName: summary?.player?.name || item.ownerBase,
          edition: ed,
          playerVersion: clampSupportedMapVersion(summary?.player?.version),
        });
      }
    }

    targets.value = collected;
    hasLoadedTargets.value = true;

    // Auto-select currently loaded character if its folder matches
    if (selectedKeys.value.size === 0 && store.plrSourcePath && store.fileName) {
      const activeDir = parentDirFromSavePath(store.plrSourcePath);
      const activeBase = playerMapFolderBase(store.fileName).toLowerCase();
      const match = collected.find(
        (item) =>
          item.playerBase.toLowerCase() === activeBase &&
          (!activeDir || item.sourcePath === activeDir)
      );
      if (match) {
        selectedKeys.value = new Set([match.key]);
      }
    }
  } finally {
    loadingPlayers.value = false;
  }
}

async function selectCustomFolderPath(path: string) {
  const added = addCustomSaveSource('player', path);
  activeSourceId.value = added.id;
  await loadPlayerTargets();
}

async function addCustomFolder() {
  try {
    const path = isAndroid.value
      ? await pickAndroidFolderViaShizuku('player')
      : await pickSaveFolder();
    if (!path) return;
    await selectCustomFolderPath(path);
  } catch (err: any) {
    showToast(
      t('world.mapExport.toast.addFolderFailed', {
        error: err?.message || t('world.select.toast.unknownError'),
      }),
      3000,
      'error'
    );
  }
}

async function handleExportStandalone() {
  const w = worldData.value;
  if (!canGenerateMap.value || !w || exportingFile.value) return;
  exportingFile.value = true;
  try {
    const sec1 = await getCurrentSection1Bytes();
    if (!sec1) {
      showToast(t('world.mapExport.toast.readTilesFailed'), 3000, 'error');
      return;
    }
    const targetEdition: MapEdition =
      editionChoice.value === 'auto' ? worldEdition.value : editionChoice.value;
    const targetVersion =
      targetEdition === 'xindong'
        ? resolveEditionTargetVersion('xindong', w.version, worldEdition.value)
        : versionChoice.value === 'auto'
          ? clampSupportedMapVersion(w.version)
          : versionChoice.value;
    const bytes = await buildWorldMapFile(w, sec1, {
      edition: targetEdition,
      targetVersion,
    });
    const res = await exportFile({
      fileName: resolvedFileName.value,
      mimeType: 'application/octet-stream',
      category: 'file',
      data: bytes,
    });
    showToast(formatExportToast(t('world.mapExport.exportLabel'), res), 3200, res.saved ? 'success' : 'info');
  } catch (err: any) {
    showToast(err?.message || t('world.mapExport.toast.buildFailed'), 3500, 'error');
  } finally {
    exportingFile.value = false;
  }
}

async function handleImportToPlayers() {
  const w = worldData.value;
  if (!canGenerateMap.value || !w || selectedTargets.value.length === 0 || importingTargets.value) {
    return;
  }
  importingTargets.value = true;
  try {
    const sec1 = await getCurrentSection1Bytes();
    if (!sec1) {
      showToast(t('world.mapExport.toast.readTilesFailed'), 3000, 'error');
      return;
    }

    const builtCache = new Map<string, Uint8Array>();
    const fileName = resolvedFileName.value;
    let successCount = 0;
    const failedNames: string[] = [];

    for (const target of selectedTargets.value) {
      const ed: MapEdition =
        editionChoice.value === 'auto' ? target.edition : editionChoice.value;
      const ver =
        ed === 'xindong'
          ? resolveEditionTargetVersion('xindong', target.playerVersion, target.edition)
          : versionChoice.value === 'auto'
            ? target.playerVersion
            : versionChoice.value;
      const cacheKey = `${ed}:${ver}`;
      let bytes = builtCache.get(cacheKey);
      if (!bytes) {
        bytes = await buildWorldMapFile(w, sec1, { edition: ed, targetVersion: ver });
        builtCache.set(cacheKey, bytes);
      }
      try {
        await writePlayerMapFile(target.sourcePath, target.playerBase, fileName, bytes);
        successCount++;
      } catch {
        failedNames.push(target.playerName);
      }
    }

    const sep = t('world.mapExport.toast.nameSeparator');
    if (successCount > 0 && failedNames.length === 0) {
      showToast(t('world.mapExport.toast.writeSuccess', { fileName, count: successCount }), 3200, 'success');
    } else if (successCount > 0) {
      showToast(
        t('world.mapExport.toast.writePartial', {
          success: successCount,
          failed: failedNames.length,
          names: failedNames.join(sep),
        }),
        4000,
        'warning'
      );
    } else {
      showToast(
        t('world.mapExport.toast.writeFailed', { names: failedNames.join(sep) }),
        3500,
        'error'
      );
    }
  } catch (err: any) {
    showToast(err?.message || t('world.mapExport.toast.exportWriteFailed'), 3500, 'error');
  } finally {
    importingTargets.value = false;
  }
}

onMounted(() => {
  if (nativeAvailable.value) {
    loadPlayerTargets();
  }
});

watch(
  () => worldData.value?.props?.worldId,
  () => {
    if (nativeAvailable.value && !hasLoadedTargets.value) {
      loadPlayerTargets();
    }
  }
);
</script>

<template>
  <component
    :is="embedded ? 'div' : Card"
    :class="embedded ? 'flex flex-col gap-3' : 'bg-card border-border shadow-sm'"
  >
    <CardHeader v-if="!embedded" class="p-3 pb-2 border-b border-border/60">
      <CardTitle class="text-sm font-bold text-foreground flex items-center gap-2">
        <GuideIcon :item-id="893" :size="16">
          <MapIcon class="w-4 h-4 text-primary" />
        </GuideIcon>
        <span>{{ t('world.mapExport.title') }}</span>
      </CardTitle>
    </CardHeader>

    <component
      :is="embedded ? 'div' : CardContent"
      :class="embedded ? 'flex flex-col gap-2.5' : 'p-3 flex flex-col gap-2.5'"
    >
      <div
        v-if="!canGenerateMap"
        class="rounded-xl border border-border bg-background px-3 py-4 text-xs text-muted-foreground text-center"
      >
        {{ t('world.mapExport.unavailable') }}
      </div>

      <template v-else>
        <!-- 世界名称、文件名与版本 -->
        <div class="rounded-xl border border-border bg-background px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div class="flex items-center gap-2 min-w-0">
            <span class="font-bold text-foreground truncate">
              {{ worldData?.props?.worldName || worldData?.fileName }}
            </span>
            <code class="px-1.5 py-0.5 rounded bg-card border border-border font-mono text-[11px] text-foreground truncate max-w-[240px]">
              {{ resolvedFileName }}
            </code>
          </div>
          <span class="text-[11px] font-semibold text-info-foreground shrink-0">
            {{ worldEditionLabel }} · {{ worldVersionLabel }}
          </span>
        </div>

        <!-- 区服、版本 + 导出按钮 -->
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-1.5">
            <div class="inline-flex rounded-lg border border-border bg-background p-0.5 text-xs">
              <button
                v-for="opt in editionOptions"
                :key="opt.id"
                type="button"
                :class="[
                  'px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer',
                  editionChoice === opt.id
                    ? 'bg-card text-info-foreground shadow-2xs border border-border'
                    : 'text-foreground-soft hover:text-foreground',
                ]"
                @click="
                  editionChoice = opt.id;
                  if (opt.id === 'xindong') {
                    versionChoice = 'auto';
                    versionPanelOpen = false;
                  }
                "
              >
                {{ opt.label }}
              </button>
            </div>

            <span
              v-if="editionChoice === 'xindong'"
              class="h-8 px-2.5 rounded-lg border border-border bg-background text-xs font-semibold text-foreground-soft inline-flex items-center"
            >
              {{ t('world.mapExport.versionXindong', { version: formatMapGameVersion(XINDONG_CURRENT_VERSION, 'xindong') }) }}
            </span>

            <button
              v-else
              type="button"
              :class="[
                'h-8 px-2.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer',
                versionChoice !== 'auto'
                  ? 'bg-info-soft text-info-foreground border-info-border'
                  : 'bg-background text-foreground border-border hover:bg-muted',
              ]"
              @click="versionPanelOpen = !versionPanelOpen"
            >
              <span>{{ t('world.mapExport.versionLabel', { version: versionChoice === 'auto' ? t('world.mapExport.versionAuto') : formatMapGameVersion(versionChoice) }) }}</span>
              <ChevronDown :class="['w-3.5 h-3.5 transition-transform', versionPanelOpen ? 'rotate-180' : '']" />
            </button>
          </div>

          <Button
            size="sm"
            variant="secondary"
            class="h-8 px-3 bg-secondary/70 hover:bg-secondary text-foreground border border-highlight/60 font-bold"
            :disabled="exportingFile"
            @click="handleExportStandalone"
          >
            <Loader2 v-if="exportingFile" class="w-3.5 h-3.5 mr-1.5 animate-spin text-primary" />
            <Download v-else class="w-3.5 h-3.5 mr-1.5 text-primary" />
            {{ exportingFile ? t('world.mapExport.exporting') : t('world.mapExport.exportBtn') }}
          </Button>
        </div>

        <div
          v-if="editionChoice !== 'xindong' && versionPanelOpen"
          class="rounded-xl border border-border bg-background p-2 flex flex-wrap gap-1.5"
        >
          <button
            type="button"
            :class="[
              'px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-all cursor-pointer',
              versionChoice === 'auto'
                ? 'bg-info-soft text-info-foreground border-info-border font-bold shadow-2xs'
                : 'bg-card text-foreground border-border hover:bg-muted',
            ]"
            @click="versionChoice = 'auto'; versionPanelOpen = false"
          >
            {{ t('world.mapExport.versionAuto') }}
          </button>
          <button
            v-for="v in MAP_TARGET_VERSIONS"
            :key="v.version"
            type="button"
            :class="[
              'px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-all cursor-pointer',
              versionChoice === v.version
                ? 'bg-info-soft text-info-foreground border-info-border font-bold shadow-2xs'
                : v.highlight
                  ? 'bg-secondary/55 text-foreground border-highlight/70 hover:bg-secondary'
                  : 'bg-card text-foreground border-border hover:bg-muted',
            ]"
            @click="versionChoice = v.version; versionPanelOpen = false"
          >
            {{ v.gameVersion }}
          </button>
        </div>

        <!-- 写入角色目录 -->
        <div
          v-if="nativeAvailable"
          class="rounded-xl border border-border bg-[#FFFDFB] p-2.5 flex flex-col gap-2"
        >
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="text-xs font-bold text-foreground flex items-center gap-1.5">
              <FolderInput class="w-3.5 h-3.5 text-primary" />
              <span>{{ t('world.mapExport.writeToPlayersTitle') }}</span>
            </div>

            <div class="flex items-center gap-1">
              <Button
                v-if="filteredTargets.length > 0"
                size="xs"
                variant="outline"
                class="h-6.5 px-2 border-border text-[11px]"
                @click="selectAllFiltered"
              >
                {{ t('world.mapExport.selectAll') }}
              </Button>
              <Button
                v-if="selectedTargets.length > 0"
                size="xs"
                variant="outline"
                class="h-6.5 px-2 border-border text-[11px]"
                @click="clearSelection"
              >
                {{ t('world.mapExport.clearSelection') }}
              </Button>
              <Button
                size="xs"
                variant="outline"
                class="h-6.5 px-2 border-border"
                :disabled="loadingPlayers"
                :title="t('world.mapExport.refreshTitle')"
                @click="loadPlayerTargets"
              >
                <RefreshCw :class="['w-3.5 h-3.5', loadingPlayers ? 'animate-spin' : '']" />
              </Button>
            </div>
          </div>

          <div class="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
            <button
              v-if="sources.length > 1"
              type="button"
              :class="[
                'px-2.5 py-1 rounded-full text-[11px] font-medium whitespace-nowrap border transition-colors cursor-pointer shrink-0',
                activeSourceId === 'all'
                  ? 'bg-primary border-primary text-white font-semibold'
                  : 'bg-card border-border text-foreground-soft hover:bg-background',
              ]"
              @click="activeSourceId = 'all'"
            >
              {{ t('world.mapExport.allSources', { count: targets.length }) }}
            </button>
            <button
              v-for="src in sources"
              :key="src.id"
              type="button"
              :title="src.path"
              :class="[
                'px-2.5 py-1 rounded-full text-[11px] font-medium whitespace-nowrap border transition-colors cursor-pointer shrink-0',
                (sources.length === 1 ? 'all' : activeSourceId) === (sources.length === 1 ? 'all' : src.id)
                  ? 'bg-primary border-primary text-white font-semibold'
                  : 'bg-card border-border text-foreground-soft hover:bg-background',
              ]"
              @click="activeSourceId = sources.length === 1 ? 'all' : src.id"
            >
              {{ src.label }} ({{ sourceCounts.get(src.id) ?? 0 }})
            </button>
            <button
              type="button"
              class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium whitespace-nowrap border border-dashed border-border bg-background/80 text-foreground-soft hover:text-foreground hover:border-primary transition-colors cursor-pointer shrink-0"
              @click="addCustomFolder"
            >
              <Plus class="w-3 h-3" />
              <span>{{ t('world.mapExport.addFolder') }}</span>
            </button>
          </div>

          <div v-if="targets.length > 5" class="relative">
            <Search class="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
            <Input
              v-model="searchQuery"
              :placeholder="t('world.mapExport.searchPlaceholder')"
              class="h-7.5 pl-8 text-xs bg-card border-border"
            />
          </div>

          <div
            v-if="loadingPlayers && targets.length === 0"
            class="py-4 flex items-center justify-center gap-2 text-xs text-muted-foreground"
          >
            <Loader2 class="w-4 h-4 animate-spin text-primary" />
            <span>{{ t('world.mapExport.scanning') }}</span>
          </div>

          <div
            v-else-if="filteredTargets.length === 0"
            class="py-3 text-center text-xs text-muted-foreground bg-background rounded-lg border border-dashed border-border"
          >
            {{ targets.length === 0 ? t('world.mapExport.emptyNoPlayers') : t('world.mapExport.emptyNoMatch') }}
          </div>

          <div v-else class="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-52 overflow-y-auto pr-0.5">
            <button
              v-for="target in filteredTargets"
              :key="target.key"
              type="button"
              :class="[
                'flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left transition-colors cursor-pointer',
                selectedKeys.has(target.key)
                  ? 'bg-info-soft border-primary'
                  : 'bg-card border-border hover:bg-background',
              ]"
              @click="toggleTarget(target.key)"
            >
              <div class="min-w-0 flex-1">
                <div class="text-xs font-bold text-foreground truncate">
                  {{ target.playerName }}
                </div>
                <div class="text-[10px] text-muted-foreground truncate">
                  <template v-if="showTargetSourceBadge">{{ target.sourceLabel }} · </template>
                  {{ target.edition === 'xindong' ? t('common.edition.xindong') : t('common.edition.relogic') }} · {{ formatMapGameVersion(target.playerVersion, target.edition) }}
                </div>
              </div>
              <span
                :class="[
                  'w-4 h-4 rounded flex items-center justify-center shrink-0 border',
                  selectedKeys.has(target.key)
                    ? 'bg-primary border-primary text-white'
                    : 'bg-card border-border',
                ]"
              >
                <Check v-if="selectedKeys.has(target.key)" class="w-3 h-3" />
              </span>
            </button>
          </div>

          <div class="flex items-center justify-end pt-0.5">
            <Button
              size="sm"
              class="h-8 px-3 bg-primary hover:bg-[#5E86A8] text-white font-bold"
              :disabled="selectedTargets.length === 0 || importingTargets"
              @click="handleImportToPlayers"
            >
              <Loader2 v-if="importingTargets" class="w-3.5 h-3.5 mr-1.5 animate-spin" />
              <FolderInput v-else class="w-3.5 h-3.5 mr-1.5" />
              {{ importingTargets ? t('world.mapExport.writing') : t('world.mapExport.writeBtn', { count: selectedTargets.length }) }}
            </Button>
          </div>
        </div>
      </template>
    </component>
  </component>
</template>
