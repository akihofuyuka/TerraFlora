<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  Cloud,
  CloudDownload,
  CloudUpload,
  Eye,
  EyeOff,
  FolderArchive,
  HardDriveDownload,
  HardDriveUpload,
  Loader2,
  RefreshCw,
  Settings2,
  Trash2,
} from 'lucide-vue-next';
import { showToast } from '@/store';
import { formatByteSize, formatDateTime } from '@/utils/format';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import AppModal from '@/components/ui/AppModal.vue';
import AppSelect from '@/components/ui/AppSelect.vue';
import { hasNativeLibrary, type SaveSource } from '@/platform/saveStorage';
import {
  createBackupArchive,
  inspectBackupArchive,
  isAbortError,
  pickLocalBackupZip,
  restoreBackupArchive,
  saveLocalBackupZip,
  scanLocalBackupCandidates,
  type LocalBackupCandidate,
  type ParsedBackupArchive,
  type RestoreConflictStrategy,
} from '@/platform/backupArchive';
import {
  deleteWebDavBackup,
  downloadWebDavBackup,
  isWebDavConfigured,
  listWebDavBackups,
  loadWebDavConfig,
  saveWebDavConfig,
  supportsNativeWebDav,
  uploadWebDavBackup,
  type WebDavBackupItem,
  type WebDavConfig,
} from '@/platform/webdav';

const { t } = useI18n();
const isNative = hasNativeLibrary();
const nativeWebDav = supportsNativeWebDav();

// WebDAV 状态
const davConfig = ref<WebDavConfig>(loadWebDavConfig());
const davConfigOpen = ref(false);
const showPassword = ref(false);
const davStatus = ref<'idle' | 'ok' | 'error'>('idle');
const davErrorText = ref('');
const davLoadingList = ref(false);
const davBackups = ref<WebDavBackupItem[]>([]);
const davBusyName = ref<string | null>(null);

// 备份选择弹窗
const backupModalOpen = ref(false);
const backupMode = ref<'local' | 'webdav'>('local');
const scanningLocal = ref(false);
const localPlayers = ref<LocalBackupCandidate[]>([]);
const localWorlds = ref<LocalBackupCandidate[]>([]);
const selectedPlayerIds = ref<string[]>([]);
const selectedWorldIds = ref<string[]>([]);
const backupIncludeMaps = ref(true);
const backupWorking = ref(false);
const backupProgress = ref('');
let backupAbortController: AbortController | null = null;

// 恢复弹窗
const restoreModalOpen = ref(false);
const restoreArchiveName = ref('');
const restoreParsed = ref<ParsedBackupArchive | null>(null);
const restoreSelectedPlayers = ref<string[]>([]);
const restoreSelectedWorlds = ref<string[]>([]);
const restorePlayerSources = ref<SaveSource[]>([]);
const restoreWorldSources = ref<SaveSource[]>([]);
const restorePlayerDir = ref('');
const restoreWorldDir = ref('');
const restoreConflict = ref<RestoreConflictStrategy>('overwrite');
const restoreIncludeMaps = ref(true);
const restoreWorking = ref(false);

const davConfigured = computed(() => isWebDavConfigured(davConfig.value));

const davHostSummary = computed(() => {
  if (!davConfigured.value) return '';
  try {
    const u = new URL(davConfig.value.url.trim());
    const p = u.pathname.replace(/\/+$/, '');
    return `${u.host}${p}`;
  } catch {
    return davConfig.value.url.trim();
  }
});

const selectedBackupCount = computed(
  () => selectedPlayerIds.value.length + selectedWorldIds.value.length
);

const selectedBackupBytes = computed(() => {
  const pSet = new Set(selectedPlayerIds.value);
  const wSet = new Set(selectedWorldIds.value);
  const includeMaps = backupIncludeMaps.value;
  let total = 0;
  for (const p of localPlayers.value) {
    if (pSet.has(p.id)) total += p.size + (includeMaps ? p.mapSize : 0);
  }
  for (const w of localWorlds.value) {
    if (wSet.has(w.id)) total += w.size;
  }
  return total;
});

const restorePlayerOptions = computed(() =>
  restorePlayerSources.value.map((src) => ({ value: src.path, label: src.label }))
);
const restoreWorldOptions = computed(() =>
  restoreWorldSources.value.map((src) => ({ value: src.path, label: src.label }))
);

const selectedRestoreCount = computed(
  () => restoreSelectedPlayers.value.length + restoreSelectedWorlds.value.length
);

const formatSize = formatByteSize;
const formatTime = formatDateTime;

async function onSaveDav() {
  if (!isWebDavConfigured(davConfig.value)) {
    showToast(t('common.settings.backup.configIncomplete'));
    return;
  }
  saveWebDavConfig(davConfig.value);
  davConfigOpen.value = false;
  showToast(t('common.settings.backup.configSaved'));
  void refreshDavList();
}

async function refreshDavList() {
  if (!davConfigured.value) return;
  davLoadingList.value = true;
  try {
    davBackups.value = await listWebDavBackups(davConfig.value);
    davStatus.value = 'ok';
    davErrorText.value = '';
  } catch (err: any) {
    davStatus.value = 'error';
    davErrorText.value = err?.message || String(err);
    showToast(t('common.settings.backup.listFailed', { error: davErrorText.value }));
  } finally {
    davLoadingList.value = false;
  }
}

async function openBackupModal(mode: 'local' | 'webdav') {
  if (mode === 'webdav' && !davConfigured.value) {
    davConfigOpen.value = true;
    return;
  }
  if (!isNative) {
    showToast(t('common.settings.backup.nativeOnlyBackup'));
    return;
  }
  backupMode.value = mode;
  backupModalOpen.value = true;
  scanningLocal.value = true;
  try {
    const res = await scanLocalBackupCandidates();
    localPlayers.value = res.players;
    localWorlds.value = res.worlds;
    selectedPlayerIds.value = res.players.map((p) => p.id);
    selectedWorldIds.value = res.worlds.map((w) => w.id);
  } catch (err: any) {
    showToast(t('common.settings.backup.scanFailed', { error: err?.message || String(err) }));
  } finally {
    scanningLocal.value = false;
  }
}

function toggleAllPlayers() {
  selectedPlayerIds.value =
    selectedPlayerIds.value.length === localPlayers.value.length
      ? []
      : localPlayers.value.map((p) => p.id);
}

function toggleAllWorlds() {
  selectedWorldIds.value =
    selectedWorldIds.value.length === localWorlds.value.length
      ? []
      : localWorlds.value.map((w) => w.id);
}

function cancelBackupModal() {
  if (backupAbortController) {
    backupAbortController.abort();
    backupAbortController = null;
  }
  backupWorking.value = false;
  backupProgress.value = '';
  backupModalOpen.value = false;
}

async function confirmBackup() {
  if (backupWorking.value || selectedBackupCount.value === 0) return;
  const controller = new AbortController();
  backupAbortController = controller;
  backupWorking.value = true;
  backupProgress.value = `0/${selectedBackupCount.value}`;
  try {
    const pSet = new Set(selectedPlayerIds.value);
    const wSet = new Set(selectedWorldIds.value);
    const { fileName, bytes } = await createBackupArchive({
      players: localPlayers.value.filter((p) => pSet.has(p.id)),
      worlds: localWorlds.value.filter((w) => wSet.has(w.id)),
      includeMaps: backupIncludeMaps.value,
      signal: controller.signal,
      onProgress: (done, total) => {
        backupProgress.value = `${done}/${total}`;
      },
    });
    if (controller.signal.aborted) return;

    if (backupMode.value === 'webdav') {
      await uploadWebDavBackup(davConfig.value, fileName, bytes);
      if (controller.signal.aborted) return;
      backupModalOpen.value = false;
      showToast(t('common.settings.backup.uploadSuccess', { name: fileName }));
      await refreshDavList();
    } else {
      const saved = await saveLocalBackupZip(fileName, bytes);
      if (controller.signal.aborted) return;
      backupModalOpen.value = false;
      if (saved) showToast(t('common.settings.backup.exportSuccess', { name: fileName }));
    }
  } catch (err: any) {
    if (isAbortError(err) || controller.signal.aborted) return;
    showToast(t('common.settings.backup.backupFailed', { error: err?.message || String(err) }));
  } finally {
    if (backupAbortController === controller) {
      backupAbortController = null;
      backupWorking.value = false;
      backupProgress.value = '';
    }
  }
}

async function openRestoreFromBytes(name: string, bytes: Uint8Array) {
  if (!isNative) {
    showToast(t('common.settings.backup.nativeOnlyRestore'));
    return;
  }
  const parsed = await inspectBackupArchive(bytes);
  if (parsed.players.length === 0 && parsed.worlds.length === 0) {
    showToast(t('common.settings.backup.archiveEmpty'));
    return;
  }
  const { playerSources, worldSources } = await scanLocalBackupCandidates();
  restoreArchiveName.value = name;
  restoreParsed.value = parsed;
  restoreSelectedPlayers.value = parsed.players.map((p) => p.fileName);
  restoreSelectedWorlds.value = parsed.worlds.map((w) => w.fileName);
  restorePlayerSources.value = playerSources;
  restoreWorldSources.value = worldSources;
  restorePlayerDir.value = playerSources[0]?.path ?? '';
  restoreWorldDir.value = worldSources[0]?.path ?? '';
  restoreConflict.value = 'overwrite';
  restoreIncludeMaps.value = true;
  restoreModalOpen.value = true;
}

async function onPickLocalRestore() {
  if (!isNative) {
    showToast(t('common.settings.backup.nativeOnlyRestore'));
    return;
  }
  try {
    const picked = await pickLocalBackupZip();
    if (picked) await openRestoreFromBytes(picked.name, picked.bytes);
  } catch (err: any) {
    showToast(t('common.settings.backup.restoreFailed', { error: err?.message || String(err) }));
  }
}

async function onRestoreFromDav(item: WebDavBackupItem) {
  if (davBusyName.value) return;
  davBusyName.value = item.name;
  try {
    const bytes = await downloadWebDavBackup(davConfig.value, item.name);
    await openRestoreFromBytes(item.name, bytes);
  } catch (err: any) {
    showToast(t('common.settings.backup.downloadFailed', { error: err?.message || String(err) }));
  } finally {
    davBusyName.value = null;
  }
}

async function onDeleteFromDav(item: WebDavBackupItem) {
  if (davBusyName.value) return;
  davBusyName.value = item.name;
  try {
    await deleteWebDavBackup(davConfig.value, item.name);
    davBackups.value = davBackups.value.filter((b) => b.name !== item.name);
    showToast(t('common.settings.backup.deleteRemoteSuccess', { name: item.name }));
  } catch (err: any) {
    showToast(t('common.settings.backup.deleteRemoteFailed', { error: err?.message || String(err) }));
  } finally {
    davBusyName.value = null;
  }
}

async function confirmRestore() {
  if (!restoreParsed.value || restoreWorking.value || selectedRestoreCount.value === 0) return;
  if (restoreSelectedPlayers.value.length > 0 && !restorePlayerDir.value) {
    showToast(t('common.settings.backup.noPlayerTargetDir'));
    return;
  }
  if (restoreSelectedWorlds.value.length > 0 && !restoreWorldDir.value) {
    showToast(t('common.settings.backup.noWorldTargetDir'));
    return;
  }
  restoreWorking.value = true;
  try {
    const summary = await restoreBackupArchive(restoreParsed.value, {
      selectedPlayerFiles: restoreSelectedPlayers.value,
      selectedWorldFiles: restoreSelectedWorlds.value,
      playerTargetDir: restorePlayerDir.value,
      worldTargetDir: restoreWorldDir.value,
      conflictStrategy: restoreConflict.value,
      includeMaps: restoreIncludeMaps.value,
    });
    restoreModalOpen.value = false;
    window.dispatchEvent(new CustomEvent('terraflora-refresh-library'));
    showToast(
      t('common.settings.backup.restoreSuccess', {
        players: summary.restoredPlayers,
        worlds: summary.restoredWorlds,
        maps: summary.restoredMaps,
        skipped: summary.skipped,
      }),
      4000
    );
  } catch (err: any) {
    showToast(t('common.settings.backup.restoreFailed', { error: err?.message || String(err) }));
  } finally {
    restoreWorking.value = false;
  }
}

onMounted(() => {
  if (davConfigured.value && nativeWebDav) {
    void refreshDavList();
  }
});
</script>

<template>
  <div class="flex flex-col divide-y divide-border">
    <!-- 区块 1：WebDAV 远程备份 -->
    <section class="pb-4 flex flex-col gap-3">
      <div class="flex items-center justify-between gap-2 flex-wrap">
        <div class="flex items-center gap-2.5 min-w-0">
          <Cloud class="w-4 h-4 text-primary shrink-0" />
          <div class="min-w-0">
            <div class="flex items-center gap-2">
              <h3 class="text-sm font-bold text-foreground">{{ t('common.settings.backup.webdavTitle') }}</h3>
              <span
                v-if="davStatus === 'ok'"
                class="w-2 h-2 rounded-full bg-[#2E7D32] shrink-0"
                :title="t('common.settings.backup.testOk')"
              />
              <span
                v-else-if="davStatus === 'error'"
                class="w-2 h-2 rounded-full bg-[#C0392B] shrink-0"
                :title="davErrorText"
              />
            </div>
            <div v-if="davConfigured" class="text-[11px] font-mono text-muted-foreground truncate">
              {{ davHostSummary }}
            </div>
          </div>
        </div>

        <div class="flex items-center gap-1.5 flex-wrap">
          <Button
            variant="outline"
            size="xs"
            class="h-8 border-border bg-card text-foreground hover:bg-muted gap-1"
            @click="davConfigOpen = true"
          >
            <Settings2 class="w-3.5 h-3.5 text-primary" />
            <span>{{ t('common.settings.backup.saveConfig') }}</span>
          </Button>
          <Button
            size="xs"
            class="h-8 bg-primary hover:bg-primary-hover text-white gap-1"
            :disabled="!davConfigured"
            @click="openBackupModal('webdav')"
          >
            <CloudUpload class="w-3.5 h-3.5" />
            <span>{{ t('common.settings.backup.backupToWebdav') }}</span>
          </Button>
          <Button
            v-if="davConfigured"
            variant="outline"
            size="xs"
            class="h-8 w-8 p-0 border-border bg-card text-foreground hover:bg-muted"
            :disabled="davLoadingList"
            :title="t('common.settings.backup.refreshRemote')"
            :aria-label="t('common.settings.backup.refreshRemote')"
            @click="refreshDavList"
          >
            <RefreshCw :class="['w-3.5 h-3.5', davLoadingList && 'animate-spin']" />
          </Button>
        </div>
      </div>

      <!-- 仅在已配置时显示云端列表 -->
      <div v-if="davConfigured" class="rounded-xl border border-border bg-surface/60 overflow-hidden">
        <div v-if="davLoadingList" class="py-3 text-center text-xs text-muted-foreground flex items-center justify-center gap-2">
          <Loader2 class="w-3.5 h-3.5 animate-spin text-primary" />
          <span>{{ t('common.settings.backup.loadingRemote') }}</span>
        </div>
        <div v-else-if="davBackups.length === 0" class="py-3 text-center text-xs text-muted-foreground">
          {{ t('common.settings.backup.remoteEmpty') }}
        </div>
        <ul v-else class="divide-y divide-border/70 max-h-52 overflow-y-auto bg-card">
          <li
            v-for="item in davBackups"
            :key="item.name"
            class="px-3 py-2 flex items-center justify-between gap-2 text-xs hover:bg-background/60"
          >
            <div class="min-w-0 flex-1">
              <div class="font-mono text-foreground truncate">{{ item.name }}</div>
              <div class="text-[11px] text-muted-foreground flex items-center gap-2">
                <span>{{ formatSize(item.size) }}</span>
                <span v-if="item.modifiedMs">{{ formatTime(item.modifiedMs) }}</span>
              </div>
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
              <Button
                variant="outline"
                size="xs"
                class="h-7 border-info-border bg-info-soft text-info-foreground hover:bg-info-hover gap-1"
                :disabled="davBusyName === item.name"
                @click="onRestoreFromDav(item)"
              >
                <Loader2 v-if="davBusyName === item.name" class="w-3 h-3 animate-spin" />
                <CloudDownload v-else class="w-3 h-3" />
                <span>{{ t('common.settings.backup.restoreAction') }}</span>
              </Button>
              <Button
                variant="outline"
                size="xs"
                class="h-7 w-7 p-0 border-danger-border bg-card text-[#C0392B] hover:bg-danger-soft"
                :disabled="davBusyName === item.name"
                :title="t('common.actions.delete')"
                :aria-label="t('common.actions.delete')"
                @click="onDeleteFromDav(item)"
              >
                <Trash2 class="w-3 h-3" />
              </Button>
            </div>
          </li>
        </ul>
      </div>
    </section>

    <!-- 区块 2：本地备份与恢复 -->
    <section class="pt-4 flex items-center justify-between gap-2 flex-wrap">
      <div class="flex items-center gap-2.5">
        <FolderArchive class="w-4 h-4 text-primary shrink-0" />
        <h3 class="text-sm font-bold text-foreground">{{ t('common.settings.backup.localTitle') }}</h3>
      </div>
      <div class="flex items-center gap-1.5 flex-wrap">
        <Button
          size="xs"
          class="h-8 bg-primary hover:bg-primary-hover text-white gap-1"
          @click="openBackupModal('local')"
        >
          <HardDriveUpload class="w-3.5 h-3.5" />
          <span>{{ t('common.settings.backup.exportLocal') }}</span>
        </Button>
        <Button
          variant="outline"
          size="xs"
          class="h-8 border-border bg-card text-foreground hover:bg-muted gap-1"
          @click="onPickLocalRestore"
        >
          <HardDriveDownload class="w-3.5 h-3.5 text-primary" />
          <span>{{ t('common.settings.backup.importLocal') }}</span>
        </Button>
      </div>
    </section>

    <!-- 弹窗 0：WebDAV 配置 -->
    <AppModal
      :open="davConfigOpen"
      :title="t('common.settings.backup.webdavTitle')"
      max-width-class="max-w-md"
      @close="davConfigOpen = false"
    >
      <div class="p-4 flex flex-col gap-3 text-xs">
        <div
          v-if="!nativeWebDav"
          class="rounded-lg border border-warning-border bg-warning-soft px-2.5 py-1.5 text-[11px] text-warning-foreground"
        >
          {{ t('common.settings.backup.webCorsNotice') }}
        </div>

        <label class="flex flex-col gap-1">
          <span class="text-[11px] font-medium text-foreground-soft">{{ t('common.settings.backup.serverUrl') }}</span>
          <Input
            v-model="davConfig.url"
            placeholder="https://example.com/dav/"
            class="h-8 bg-card border-border text-xs text-foreground"
          />
        </label>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <label class="flex flex-col gap-1">
            <span class="text-[11px] font-medium text-foreground-soft">{{ t('common.settings.backup.username') }}</span>
            <Input
              v-model="davConfig.username"
              :placeholder="t('common.settings.backup.usernamePlaceholder')"
              class="h-8 bg-card border-border text-xs text-foreground"
            />
          </label>
          <label class="flex flex-col gap-1">
            <span class="text-[11px] font-medium text-foreground-soft">{{ t('common.settings.backup.password') }}</span>
            <div class="relative">
              <Input
                v-model="davConfig.password"
                :type="showPassword ? 'text' : 'password'"
                :placeholder="t('common.settings.backup.passwordPlaceholder')"
                class="h-8 bg-card border-border text-xs text-foreground pr-8"
              />
              <button
                type="button"
                class="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                :aria-label="t('common.settings.backup.password')"
                @click="showPassword = !showPassword"
              >
                <EyeOff v-if="showPassword" class="w-3.5 h-3.5" />
                <Eye v-else class="w-3.5 h-3.5" />
              </button>
            </div>
          </label>
        </div>

        <div v-if="davStatus === 'error' && davErrorText" class="text-[11px] text-[#C0392B] break-all">
          {{ davErrorText }}
        </div>

        <div class="flex justify-end gap-2 pt-1">
          <Button variant="outline" size="xs" class="h-8 border-border bg-card text-foreground" @click="davConfigOpen = false">
            {{ t('common.actions.cancel') }}
          </Button>
          <Button
            size="xs"
            class="h-8 bg-primary hover:bg-primary-hover text-white"
            @click="onSaveDav"
          >
            {{ t('common.settings.backup.saveButton') }}
          </Button>
        </div>
      </div>
    </AppModal>

    <!-- 弹窗 1：选择要备份的角色与地图 -->
    <AppModal
      :open="backupModalOpen"
      :title="backupMode === 'webdav' ? t('common.settings.backup.backupToWebdav') : t('common.settings.backup.exportLocal')"
      max-width-class="max-w-lg"
      @close="cancelBackupModal"
    >
      <div class="p-4 flex flex-col gap-3 text-xs">
        <div v-if="scanningLocal" class="py-8 text-center text-muted-foreground flex items-center justify-center gap-2">
          <Loader2 class="w-4 h-4 animate-spin text-primary" />
          <span>{{ t('common.settings.backup.scanningSaves') }}</span>
        </div>
        <template v-else>
          <label class="flex items-center gap-2 select-none cursor-pointer rounded-lg border border-border bg-surface px-3 py-2 text-foreground">
            <input v-model="backupIncludeMaps" type="checkbox" class="rounded border-border text-primary" />
            <span>{{ t('common.settings.backup.includeMapsOption') }}</span>
          </label>

          <div class="rounded-lg border border-border bg-card overflow-hidden">
            <div class="px-3 py-1.5 bg-surface border-b border-border flex items-center justify-between">
              <span class="font-semibold text-foreground">
                {{ t('common.nav.player') }} ({{ selectedPlayerIds.length }}/{{ localPlayers.length }})
              </span>
              <button type="button" class="text-[11px] text-primary hover:underline cursor-pointer" @click="toggleAllPlayers">
                {{ selectedPlayerIds.length === localPlayers.length ? t('common.settings.backup.unselectAll') : t('common.settings.backup.selectAll') }}
              </button>
            </div>
            <div v-if="localPlayers.length === 0" class="p-3 text-center text-[11px] text-muted-foreground">
              {{ t('common.settings.backup.noLocalPlayers') }}
            </div>
            <div v-else class="max-h-36 overflow-y-auto divide-y divide-border/60">
              <label
                v-for="p in localPlayers"
                :key="p.id"
                class="px-3 py-1.5 flex items-center justify-between gap-2 cursor-pointer hover:bg-background/60"
              >
                <div class="flex items-center gap-2 min-w-0">
                  <input v-model="selectedPlayerIds" :value="p.id" type="checkbox" class="rounded border-border text-primary" />
                  <span class="font-mono text-foreground truncate">{{ p.fileName }}</span>
                  <span v-if="p.mapCount > 0" class="text-[10px] px-1.5 rounded bg-info-soft text-info-foreground shrink-0">
                    +{{ p.mapCount }} .map
                  </span>
                </div>
                <span class="text-[10px] text-muted-foreground shrink-0">{{ p.sourceLabel }} · {{ formatSize(p.size + (backupIncludeMaps ? p.mapSize : 0)) }}</span>
              </label>
            </div>
          </div>

          <div class="rounded-lg border border-border bg-card overflow-hidden">
            <div class="px-3 py-1.5 bg-surface border-b border-border flex items-center justify-between">
              <span class="font-semibold text-foreground">
                {{ t('common.nav.world') }} ({{ selectedWorldIds.length }}/{{ localWorlds.length }})
              </span>
              <button type="button" class="text-[11px] text-primary hover:underline cursor-pointer" @click="toggleAllWorlds">
                {{ selectedWorldIds.length === localWorlds.length ? t('common.settings.backup.unselectAll') : t('common.settings.backup.selectAll') }}
              </button>
            </div>
            <div v-if="localWorlds.length === 0" class="p-3 text-center text-[11px] text-muted-foreground">
              {{ t('common.settings.backup.noLocalWorlds') }}
            </div>
            <div v-else class="max-h-36 overflow-y-auto divide-y divide-border/60">
              <label
                v-for="w in localWorlds"
                :key="w.id"
                class="px-3 py-1.5 flex items-center justify-between gap-2 cursor-pointer hover:bg-background/60"
              >
                <div class="flex items-center gap-2 min-w-0">
                  <input v-model="selectedWorldIds" :value="w.id" type="checkbox" class="rounded border-border text-primary" />
                  <span class="font-mono text-foreground truncate">{{ w.fileName }}</span>
                </div>
                <span class="text-[10px] text-muted-foreground shrink-0">{{ w.sourceLabel }} · {{ formatSize(w.size) }}</span>
              </label>
            </div>
          </div>

          <div class="flex items-center justify-between gap-2 pt-1">
            <span class="text-[11px] text-muted-foreground">
              {{ t('common.settings.backup.selectedSummary', { count: selectedBackupCount, size: formatSize(selectedBackupBytes) }) }}
            </span>
            <div class="flex items-center gap-2">
              <Button variant="outline" size="xs" class="h-8 border-border bg-card text-foreground" @click="cancelBackupModal">
                {{ t('common.actions.cancel') }}
              </Button>
              <Button
                size="xs"
                class="h-8 bg-primary hover:bg-primary-hover text-white gap-1.5"
                :disabled="backupWorking || selectedBackupCount === 0"
                @click="confirmBackup"
              >
                <Loader2 v-if="backupWorking" class="w-3.5 h-3.5 animate-spin" />
                <span>
                  {{
                    backupWorking && backupProgress
                      ? backupProgress
                      : backupMode === 'webdav'
                        ? t('common.settings.backup.startUpload')
                        : t('common.settings.backup.startExport')
                  }}
                </span>
              </Button>
            </div>
          </div>
        </template>
      </div>
    </AppModal>

    <!-- 弹窗 2：恢复备份 -->
    <AppModal
      :open="restoreModalOpen"
      :title="t('common.settings.backup.restoreModalTitle')"
      max-width-class="max-w-lg"
      @close="restoreModalOpen = false"
    >
      <div v-if="restoreParsed" class="p-4 flex flex-col gap-3 text-xs">
        <div class="rounded-lg border border-border bg-surface px-3 py-2 flex items-center justify-between gap-2 flex-wrap text-[11px] text-foreground-soft">
          <span class="font-mono text-foreground truncate">{{ restoreArchiveName }}</span>
          <span v-if="restoreParsed.createdAt">{{ formatTime(restoreParsed.createdAt) }}</span>
        </div>

        <div v-if="restoreParsed.players.length > 0" class="rounded-lg border border-border bg-card overflow-hidden">
          <div class="px-3 py-1.5 bg-surface border-b border-border flex items-center justify-between gap-2 flex-wrap">
            <span class="font-semibold text-foreground">
              {{ t('common.nav.player') }} ({{ restoreSelectedPlayers.length }}/{{ restoreParsed.players.length }})
            </span>
            <div v-if="restorePlayerOptions.length > 0" class="w-44">
              <AppSelect
                :model-value="restorePlayerDir"
                :options="restorePlayerOptions"
                @update:model-value="(v) => (restorePlayerDir = String(v))"
              />
            </div>
          </div>
          <div class="max-h-32 overflow-y-auto divide-y divide-border/60">
            <label
              v-for="p in restoreParsed.players"
              :key="p.fileName"
              class="px-3 py-1.5 flex items-center justify-between gap-2 cursor-pointer hover:bg-background/60"
            >
              <div class="flex items-center gap-2 min-w-0">
                <input v-model="restoreSelectedPlayers" :value="p.fileName" type="checkbox" class="rounded border-border text-primary" />
                <span class="font-mono text-foreground truncate">{{ p.fileName }}</span>
                <span v-if="p.mapFiles.length > 0" class="text-[10px] px-1.5 rounded bg-info-soft text-info-foreground shrink-0">
                  +{{ p.mapFiles.length }} .map
                </span>
              </div>
              <span class="text-[10px] text-muted-foreground shrink-0">{{ formatSize(p.size) }}</span>
            </label>
          </div>
        </div>

        <div v-if="restoreParsed.worlds.length > 0" class="rounded-lg border border-border bg-card overflow-hidden">
          <div class="px-3 py-1.5 bg-surface border-b border-border flex items-center justify-between gap-2 flex-wrap">
            <span class="font-semibold text-foreground">
              {{ t('common.nav.world') }} ({{ restoreSelectedWorlds.length }}/{{ restoreParsed.worlds.length }})
            </span>
            <div v-if="restoreWorldOptions.length > 0" class="w-44">
              <AppSelect
                :model-value="restoreWorldDir"
                :options="restoreWorldOptions"
                @update:model-value="(v) => (restoreWorldDir = String(v))"
              />
            </div>
          </div>
          <div class="max-h-32 overflow-y-auto divide-y divide-border/60">
            <label
              v-for="w in restoreParsed.worlds"
              :key="w.fileName"
              class="px-3 py-1.5 flex items-center justify-between gap-2 cursor-pointer hover:bg-background/60"
            >
              <div class="flex items-center gap-2 min-w-0">
                <input v-model="restoreSelectedWorlds" :value="w.fileName" type="checkbox" class="rounded border-border text-primary" />
                <span class="font-mono text-foreground truncate">{{ w.fileName }}</span>
              </div>
              <span class="text-[10px] text-muted-foreground shrink-0">{{ formatSize(w.size) }}</span>
            </label>
          </div>
        </div>

        <label
          v-if="restoreParsed.players.some((p) => p.mapFiles.length > 0)"
          class="flex items-center gap-2 select-none cursor-pointer rounded-lg border border-border bg-surface px-3 py-2 text-foreground"
        >
          <input v-model="restoreIncludeMaps" type="checkbox" class="rounded border-border text-primary" />
          <span>{{ t('common.settings.backup.restoreMapsOption') }}</span>
        </label>

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
          <button
            type="button"
            class="text-left rounded-lg border px-2.5 py-2 transition-colors cursor-pointer"
            :class="restoreConflict === 'overwrite' ? 'border-primary bg-primary/10' : 'border-border bg-card hover:bg-surface'"
            @click="restoreConflict = 'overwrite'"
          >
            <div class="font-medium text-foreground">{{ t('common.settings.backup.strategyOverwrite') }}</div>
            <div class="text-[10px] text-muted-foreground mt-0.5 leading-snug">{{ t('common.settings.backup.strategyOverwriteDesc') }}</div>
          </button>
          <button
            type="button"
            class="text-left rounded-lg border px-2.5 py-2 transition-colors cursor-pointer"
            :class="restoreConflict === 'skip' ? 'border-primary bg-primary/10' : 'border-border bg-card hover:bg-surface'"
            @click="restoreConflict = 'skip'"
          >
            <div class="font-medium text-foreground">{{ t('common.settings.backup.strategySkip') }}</div>
            <div class="text-[10px] text-muted-foreground mt-0.5 leading-snug">{{ t('common.settings.backup.strategySkipDesc') }}</div>
          </button>
          <button
            type="button"
            class="text-left rounded-lg border px-2.5 py-2 transition-colors cursor-pointer"
            :class="restoreConflict === 'auto-rename' ? 'border-primary bg-primary/10' : 'border-border bg-card hover:bg-surface'"
            @click="restoreConflict = 'auto-rename'"
          >
            <div class="font-medium text-foreground">{{ t('common.settings.backup.strategyRename') }}</div>
            <div class="text-[10px] text-muted-foreground mt-0.5 leading-snug">{{ t('common.settings.backup.strategyRenameDesc') }}</div>
          </button>
        </div>

        <div class="flex justify-end gap-2 pt-1">
          <Button variant="outline" size="xs" class="h-8 border-border bg-card text-foreground" :disabled="restoreWorking" @click="restoreModalOpen = false">
            {{ t('common.actions.cancel') }}
          </Button>
          <Button
            size="xs"
            class="h-8 bg-primary hover:bg-primary-hover text-white gap-1.5"
            :disabled="restoreWorking || selectedRestoreCount === 0"
            @click="confirmRestore"
          >
            <Loader2 v-if="restoreWorking" class="w-3.5 h-3.5 animate-spin" />
            <span>{{ t('common.settings.backup.confirmRestore') }}</span>
          </Button>
        </div>
      </div>
    </AppModal>
  </div>
</template>
