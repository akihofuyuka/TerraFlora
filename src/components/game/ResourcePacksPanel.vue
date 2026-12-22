<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { FolderOpen, RefreshCw, Search, Trash2 } from 'lucide-vue-next';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import ResourcePackRow from './ResourcePackRow.vue';
import { showToast, store, touchGameConfig } from '@/store';
import { getItemSpriteStyle } from '@/utils/sprite';
import { getResourcePacksConfig, setResourcePacksConfig } from '@/core/gameConfig';
import {
  mergeResourcePacks,
  resourcePacksDirFor,
  scanDiskResourcePacks,
  toResourcePackConfigEntries,
  type DiskResourcePackMeta,
  type MergedResourcePack,
} from '@/platform/resourcePacks';
import { isDesktopApp, openDesktopFolder } from '@/platform/guidePaths';

const props = defineProps<{
  configDir: string | null;
  workshopPacksDir?: string | null;
  refreshTick?: number;
}>();

const { t } = useI18n();
const desktop = isDesktopApp();
const diskPacks = ref<DiskResourcePackMeta[]>([]);
const scannedDisk = ref(false);
const scanning = ref(false);
const originFilter = ref<'all' | 'local' | 'workshop'>('all');
const search = ref('');
const expandedKey = ref<string | null>(null);
let scanToken = 0;

function toggleExpand(key: string) {
  expandedKey.value = expandedKey.value === key ? null : key;
}

const packs = computed<MergedResourcePack[]>(() => {
  void store.gameConfigVersion;
  if (!store.gameConfig) return [];
  return mergeResourcePacks(getResourcePacksConfig(store.gameConfig), diskPacks.value);
});

const localTotalCount = computed(() => packs.value.filter((p) => p.source === 'local').length);
const workshopTotalCount = computed(() => packs.value.filter((p) => p.source === 'workshop').length);
const enabledPacks = computed(() => packs.value.filter((p) => p.enabled));

function matchesQuery(p: MergedResourcePack): boolean {
  const q = search.value.trim().toLowerCase();
  if (!q) return true;
  return (
    p.name.toLowerCase().includes(q) ||
    p.author.toLowerCase().includes(q) ||
    p.description.toLowerCase().includes(q) ||
    p.fileName.toLowerCase().includes(q)
  );
}

const filteredEnabledPacks = computed(() =>
  enabledPacks.value.filter(
    (p) => (originFilter.value === 'all' || p.source === originFilter.value) && matchesQuery(p)
  )
);

const disabledLocalPacks = computed(() =>
  packs.value.filter((p) => !p.enabled && p.source === 'local' && matchesQuery(p))
);

const disabledWorkshopPacks = computed(() =>
  packs.value.filter((p) => !p.enabled && p.source === 'workshop' && matchesQuery(p))
);

const missingCount = computed(() =>
  scannedDisk.value ? packs.value.filter((p) => p.inConfig && !p.existsOnDisk).length : 0
);

function enabledIndexOf(fileName: string): number {
  return enabledPacks.value.findIndex((p) => p.fileName.toLowerCase() === fileName.toLowerCase());
}

function commitPacks(next: MergedResourcePack[]) {
  if (!store.gameConfig) return;
  setResourcePacksConfig(store.gameConfig, toResourcePackConfigEntries(next));
  touchGameConfig();
}

function togglePack(fileName: string, nextEnabled: boolean) {
  const list = packs.value.map((p) =>
    p.fileName.toLowerCase() === fileName.toLowerCase()
      ? { ...p, enabled: nextEnabled, sortingOrder: nextEnabled ? enabledPacks.value.length : 0 }
      : p
  );
  commitPacks(list);
}

function moveEnabledPack(fileName: string, delta: -1 | 1) {
  const enabled = [...enabledPacks.value];
  const idx = enabled.findIndex((p) => p.fileName.toLowerCase() === fileName.toLowerCase());
  const targetIdx = idx + delta;
  if (idx < 0 || targetIdx < 0 || targetIdx >= enabled.length) return;
  const [moved] = enabled.splice(idx, 1);
  enabled.splice(targetIdx, 0, moved);
  commitPacks([...enabled, ...packs.value.filter((p) => !p.enabled)]);
}

function removePackFromConfig(fileName: string) {
  commitPacks(packs.value.filter((p) => p.fileName.toLowerCase() !== fileName.toLowerCase()));
}

function cleanupMissingPacks() {
  commitPacks(packs.value.filter((p) => p.existsOnDisk));
  showToast(t('common.gameConfig.packs.cleanedMissingToast'));
}

async function refreshDiskPacks() {
  const token = ++scanToken;
  if (!desktop || (!props.configDir && !props.workshopPacksDir)) {
    diskPacks.value = [];
    scannedDisk.value = false;
    scanning.value = false;
    return;
  }
  scanning.value = true;
  try {
    const result = await scanDiskResourcePacks(props.configDir || '', props.workshopPacksDir);
    if (token !== scanToken) return;
    diskPacks.value = result;
    scannedDisk.value = true;
  } finally {
    if (token === scanToken) scanning.value = false;
  }
}

async function openFolder(path: string | null | undefined) {
  if (!desktop || !path) return;
  try {
    await openDesktopFolder(path);
  } catch {
    showToast(t('common.gameConfig.packs.openFolderFailed'));
  }
}

watch(
  () => [props.configDir, props.workshopPacksDir, props.refreshTick],
  () => {
    void refreshDiskPacks();
  }
);

onMounted(() => {
  void refreshDiskPacks();
});
</script>

<template>
  <Card class="bg-card border-border shadow-sm">
    <CardHeader class="p-3 pb-2 flex flex-row flex-wrap items-center justify-between gap-2">
      <CardTitle class="text-xs font-bold text-foreground flex items-center gap-1.5">
        <span :style="getItemSpriteStyle(1071, 14)"></span>
        <span>{{ t('common.gameConfig.packs.title') }}</span>
        <span class="px-1.5 py-0.2 rounded-md text-[10px] font-semibold bg-info-soft text-info-foreground border border-info-border">
          {{ enabledPacks.length }} / {{ packs.length }}
        </span>
      </CardTitle>

      <div class="flex items-center gap-1.5 flex-wrap">
        <Button
          v-if="missingCount > 0"
          variant="outline"
          size="xs"
          class="h-6 text-[11px] px-2 border-highlight/60 bg-secondary/40 text-danger-foreground hover:bg-secondary/70 gap-1"
          @click="cleanupMissingPacks"
        >
          <Trash2 class="w-3 h-3" />
          <span>{{ t('common.gameConfig.packs.cleanMissing', { count: missingCount }) }}</span>
        </Button>
        <button
          v-if="desktop && (configDir || workshopPacksDir)"
          type="button"
          class="inline-flex items-center justify-center w-6 h-6 rounded-lg text-foreground-soft hover:text-foreground hover:bg-muted/70 transition-colors cursor-pointer disabled:opacity-50"
          :disabled="scanning"
          :title="t('common.sourceBar.refreshList')"
          @click="refreshDiskPacks"
        >
          <RefreshCw class="w-3.5 h-3.5" :class="scanning ? 'animate-spin' : ''" />
        </button>
      </div>
    </CardHeader>

    <CardContent class="p-3 pt-0 flex flex-col gap-3">
      <!-- 筛选与搜索条 -->
      <div class="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-background border border-border/80">
        <div class="flex items-center gap-1.5 flex-wrap">
          <button
            v-for="tab in [
              { id: 'all' as const, label: `${t('common.status.all')} (${packs.length})` },
              { id: 'local' as const, label: `${t('common.gameConfig.packs.originLocal')} (${localTotalCount})` },
              { id: 'workshop' as const, label: `${t('common.gameConfig.packs.originWorkshop')} (${workshopTotalCount})` },
            ]"
            :key="tab.id"
            type="button"
            :class="[
              'px-2.5 py-1 rounded-lg text-xs border transition-colors cursor-pointer',
              originFilter === tab.id
                ? 'bg-info-soft text-info-foreground border-info-border font-bold shadow-2xs'
                : 'bg-card text-foreground border-border font-semibold hover:bg-muted'
            ]"
            @click="originFilter = tab.id"
          >
            {{ tab.label }}
          </button>
        </div>

        <div class="relative flex-1 sm:flex-initial sm:w-52">
          <Search class="w-3.5 h-3.5 text-ink-subtle absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            v-model="search"
            type="text"
            :placeholder="t('common.gameConfig.packs.searchPlaceholder')"
            class="h-8 pl-8 pr-2.5 text-xs bg-card border-border text-foreground"
          />
        </div>
      </div>

      <!-- 1. 已启用（按加载优先级） -->
      <div
        v-if="filteredEnabledPacks.length > 0"
        class="p-3 rounded-xl bg-background border border-info-border/80 flex flex-col gap-2"
      >
        <div class="text-xs font-bold text-info-foreground">
          {{ t('common.gameConfig.packs.enabledSectionTitle') }} ({{ enabledPacks.length }})
        </div>
        <div class="flex flex-col gap-1.5">
          <ResourcePackRow
            v-for="pack in filteredEnabledPacks"
            :key="'en:' + pack.fileName"
            :pack="pack"
            :expanded="expandedKey === 'en:' + pack.fileName"
            :scanned-disk="scannedDisk"
            :enabled-rank="enabledIndexOf(pack.fileName)"
            :total-enabled="enabledPacks.length"
            show-origin-badge
            @toggle-expand="toggleExpand('en:' + pack.fileName)"
            @toggle-enabled="togglePack(pack.fileName, $event)"
            @move="moveEnabledPack(pack.fileName, $event)"
            @remove="removePackFromConfig(pack.fileName)"
          />
        </div>
      </div>

      <!-- 2. 本地资源包（未启用） -->
      <div
        v-if="originFilter !== 'workshop' && (disabledLocalPacks.length > 0 || (desktop && configDir))"
        class="p-3 rounded-xl bg-background border border-border/80 flex flex-col gap-2"
      >
        <div class="flex items-center justify-between gap-2">
          <span class="text-xs font-bold text-foreground">
            {{ t('common.gameConfig.packs.localSectionTitle') }} ({{ disabledLocalPacks.length }})
          </span>
          <Button
            v-if="desktop && configDir"
            variant="outline"
            size="xs"
            class="h-6 text-[11px] px-2 border-border bg-card text-foreground hover:bg-muted gap-1"
            @click="openFolder(configDir ? resourcePacksDirFor(configDir) : null)"
          >
            <FolderOpen class="w-3 h-3" />
            <span>{{ t('common.gameConfig.packs.openFolder') }}</span>
          </Button>
        </div>

        <div v-if="disabledLocalPacks.length === 0" class="py-3 text-center text-xs text-muted-foreground">
          {{ t('common.gameConfig.packs.empty') }}
        </div>
        <div v-else class="flex flex-col gap-1.5">
          <ResourcePackRow
            v-for="pack in disabledLocalPacks"
            :key="'loc:' + pack.fileName"
            :pack="pack"
            :expanded="expandedKey === 'loc:' + pack.fileName"
            :scanned-disk="scannedDisk"
            @toggle-expand="toggleExpand('loc:' + pack.fileName)"
            @toggle-enabled="togglePack(pack.fileName, $event)"
            @remove="removePackFromConfig(pack.fileName)"
          />
        </div>
      </div>

      <!-- 3. Steam 创意工坊（未启用） -->
      <div
        v-if="originFilter !== 'local' && (disabledWorkshopPacks.length > 0 || (desktop && workshopPacksDir))"
        class="p-3 rounded-xl bg-background border border-border/80 flex flex-col gap-2"
      >
        <div class="flex items-center justify-between gap-2">
          <span class="text-xs font-bold text-info-foreground">
            {{ t('common.gameConfig.packs.workshopSectionTitle') }} ({{ disabledWorkshopPacks.length }})
          </span>
          <Button
            v-if="desktop && workshopPacksDir"
            variant="outline"
            size="xs"
            class="h-6 text-[11px] px-2 border-border bg-card text-foreground hover:bg-muted gap-1"
            @click="openFolder(workshopPacksDir)"
          >
            <FolderOpen class="w-3 h-3" />
            <span>{{ t('common.gameConfig.packs.openWorkshop') }}</span>
          </Button>
        </div>

        <div v-if="disabledWorkshopPacks.length === 0" class="py-3 text-center text-xs text-muted-foreground">
          {{ t('common.gameConfig.packs.empty') }}
        </div>
        <div v-else class="flex flex-col gap-1.5">
          <ResourcePackRow
            v-for="pack in disabledWorkshopPacks"
            :key="'ws:' + pack.fileName"
            :pack="pack"
            :expanded="expandedKey === 'ws:' + pack.fileName"
            :scanned-disk="scannedDisk"
            @toggle-expand="toggleExpand('ws:' + pack.fileName)"
            @toggle-enabled="togglePack(pack.fileName, $event)"
            @remove="removePackFromConfig(pack.fileName)"
          />
        </div>
      </div>
    </CardContent>
  </Card>
</template>
