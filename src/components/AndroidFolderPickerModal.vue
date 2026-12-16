<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  ArrowUp,
  Check,
  ChevronRight,
  FileCode2,
  Folder,
  FolderOpen,
  Loader2,
  RefreshCw,
  ShieldAlert,
} from 'lucide-vue-next';
import AppModal from '@/components/ui/AppModal.vue';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  authorizeAndroidShizuku,
  getAndroidShizukuStatus,
  listAndroidShizukuDir,
  type ShizukuDirFileEntry,
} from '@/platform/saveStorage';
import type { AndroidBrowserKind, AndroidBrowserMode } from '@/platform/androidBrowser';

const props = withDefaults(
  defineProps<{
    open: boolean;
    kind: AndroidBrowserKind;
    mode?: AndroidBrowserMode;
    initialPath?: string;
    extensions?: string[];
    title?: string;
    zIndexClass?: string;
  }>(),
  {
    mode: 'folder',
    initialPath: '/storage/emulated/0/Android/data',
    zIndexClass: 'z-[95]',
  }
);

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'select', path: string): void;
  (e: 'selectFiles', files: ShizukuDirFileEntry[]): void;
  (e: 'fallbackSaf'): void;
}>();

const { t } = useI18n();

const QUICK_PATHS = computed(() => [
  { label: 'Android/data', path: '/storage/emulated/0/Android/data' },
  { label: t('common.edition.internalStorage'), path: '/storage/emulated/0' },
  { label: 'Download', path: '/storage/emulated/0/Download' },
]);

type ShizukuPickerState = 'checking' | 'not_installed' | 'not_running' | 'not_granted' | 'ready';

const currentPath = ref(props.initialPath);
const dirs = ref<string[]>([]);
const files = ref<ShizukuDirFileEntry[]>([]);
const selectedFiles = ref<Map<string, ShizukuDirFileEntry>>(new Map());
const saveCount = ref(0);
const filterQuery = ref('');
const loading = ref(false);
const error = ref<string | null>(null);
const shizukuState = ref<ShizukuPickerState>('checking');

const isFileMode = computed(() => props.mode === 'file' || props.mode === 'files');
const modalTitle = computed(() => {
  if (props.title) return props.title;
  if (props.mode === 'folder') return t('common.shizukuPicker.titleFolder');
  if (props.mode === 'files') {
    return props.kind === 'map'
      ? t('common.shizukuPicker.titleFilesMap')
      : t('common.shizukuPicker.titleFiles');
  }
  if (props.kind === 'world') return t('common.shizukuPicker.titleFileWorld');
  if (props.kind === 'map') return t('common.shizukuPicker.titleFileMap');
  return t('common.shizukuPicker.titleFilePlayer');
});

const canGoUp = computed(
  () => shizukuState.value === 'ready' && currentPath.value !== '/' && currentPath.value !== '/storage/emulated/0'
);

const filteredDirs = computed(() => {
  const q = filterQuery.value.trim().toLowerCase();
  if (!q) return dirs.value;
  return dirs.value.filter((name) => name.toLowerCase().includes(q));
});

const filteredFiles = computed(() => {
  if (!isFileMode.value) return [];
  const q = filterQuery.value.trim().toLowerCase();
  if (!q) return files.value;
  return files.value.filter((f) => f.name.toLowerCase().includes(q));
});

const selectedFileList = computed(() => Array.from(selectedFiles.value.values()));
const allFilteredFilesSelected = computed(
  () =>
    filteredFiles.value.length > 0 &&
    filteredFiles.value.every((f) => selectedFiles.value.has(f.path))
);

function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatModified(ms: number): string {
  if (!ms || ms <= 0) return '';
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}-${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

let loadSeq = 0;

async function fetchDir(targetPath: string, seq: number) {
  const res = await listAndroidShizukuDir(targetPath, props.kind, props.extensions);
  if (seq !== loadSeq) return;
  currentPath.value = res.path;
  dirs.value = res.dirs;
  files.value = res.files;
  saveCount.value = res.saveCount;
  filterQuery.value = '';
}

async function browse(targetPath: string) {
  const seq = ++loadSeq;
  loading.value = true;
  error.value = null;
  try {
    await fetchDir(targetPath, seq);
  } catch (err: any) {
    if (seq !== loadSeq) return;
    error.value = err?.message || t('common.shizukuPicker.readDirFailed');
  } finally {
    if (seq === loadSeq) {
      loading.value = false;
    }
  }
}

async function prepareAndBrowse(targetPath: string, promptPermission = true) {
  const seq = ++loadSeq;
  loading.value = true;
  error.value = null;
  dirs.value = [];
  files.value = [];
  saveCount.value = 0;
  filterQuery.value = '';
  shizukuState.value = 'checking';
  try {
    const status = await getAndroidShizukuStatus().catch(() => ({
      installed: false,
      running: false,
      granted: false,
    }));
    if (seq !== loadSeq) return;

    if (!status.installed && !status.running) {
      shizukuState.value = 'not_installed';
      return;
    }
    if (!status.running) {
      shizukuState.value = 'not_running';
      return;
    }
    if (!status.granted) {
      if (!promptPermission) {
        shizukuState.value = 'not_granted';
        return;
      }
      const granted = await authorizeAndroidShizuku().catch(() => false);
      if (seq !== loadSeq) return;
      if (!granted) {
        shizukuState.value = 'not_granted';
        return;
      }
    }

    shizukuState.value = 'ready';
    await fetchDir(targetPath, seq);
  } catch (err: any) {
    if (seq !== loadSeq) return;
    if (shizukuState.value === 'checking') {
      shizukuState.value = 'not_running';
    }
    error.value = err?.message || t('common.shizukuPicker.readDirFailed');
  } finally {
    if (seq === loadSeq) {
      loading.value = false;
    }
  }
}

function openPath(targetPath: string) {
  if (shizukuState.value !== 'ready') {
    prepareAndBrowse(targetPath, true);
    return;
  }
  browse(targetPath);
}

function goUp() {
  if (!canGoUp.value || loading.value) return;
  const idx = currentPath.value.lastIndexOf('/');
  const parent = idx > 0 ? currentPath.value.slice(0, idx) : '/';
  browse(parent);
}

function enterDir(name: string) {
  if (loading.value || shizukuState.value !== 'ready') return;
  const next = currentPath.value === '/' ? `/${name}` : `${currentPath.value}/${name}`;
  browse(next);
}

function onFileClick(file: ShizukuDirFileEntry) {
  if (loading.value || shizukuState.value !== 'ready') return;
  if (props.mode === 'file') {
    emit('selectFiles', [file]);
    return;
  }
  const next = new Map(selectedFiles.value);
  if (next.has(file.path)) {
    next.delete(file.path);
  } else {
    next.set(file.path, file);
  }
  selectedFiles.value = next;
}

function toggleSelectAllInDir() {
  const list = filteredFiles.value;
  if (list.length === 0) return;
  const next = new Map(selectedFiles.value);
  if (allFilteredFilesSelected.value) {
    for (const f of list) next.delete(f.path);
  } else {
    for (const f of list) next.set(f.path, f);
  }
  selectedFiles.value = next;
}

function confirmSelectedFiles() {
  const list = selectedFileList.value;
  if (list.length === 0) return;
  emit('selectFiles', list);
}

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      selectedFiles.value = new Map();
      const startPath = props.initialPath || '/storage/emulated/0/Android/data';
      currentPath.value = startPath;
      prepareAndBrowse(startPath, true);
    }
  }
);
</script>

<template>
  <AppModal
    :open="open"
    :title="modalTitle"
    max-width-class="max-w-lg"
    body-class="p-3.5 flex flex-col gap-2.5 overflow-hidden flex-1"
    :z-index-class="zIndexClass"
    @close="emit('close')"
  >
    <template #icon>
      <div class="w-8 h-8 rounded-lg bg-[#EEF4F9] border border-[#C4D6E5] flex items-center justify-center shrink-0">
        <FolderOpen class="w-4 h-4 text-[#2F658D]" />
      </div>
    </template>

    <!-- 快捷跳转 -->
    <div class="flex items-center gap-1.5 flex-wrap">
      <button
        v-for="q in QUICK_PATHS"
        :key="q.path"
        type="button"
        :class="[
          'px-2.5 py-1 rounded-full border text-[11px] font-medium transition-colors cursor-pointer',
          currentPath === q.path
            ? 'bg-[#739CBF] text-white border-[#739CBF]'
            : 'bg-white text-[#4A3F3D] border-[#EADFD9] hover:bg-[#FFF7F2]'
        ]"
        @click="openPath(q.path)"
      >
        {{ q.label }}
      </button>
    </div>

    <!-- 当前路径与返回上一级 -->
    <div class="flex items-center gap-1.5 bg-[#FFF7F2] border border-[#EADFD9] rounded-lg px-2.5 py-1.5 text-[11px]">
      <button
        type="button"
        class="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#EADFD9] bg-white text-[#4A3F3D] hover:bg-[#EFE7E2] disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed shrink-0"
        :disabled="!canGoUp || loading"
        @click="goUp"
      >
        <ArrowUp class="w-3 h-3" />
        <span>{{ t('common.shizukuPicker.upDir') }}</span>
      </button>
      <span class="font-mono text-[#4A3F3D] truncate flex-1 select-text" :title="currentPath">
        {{ currentPath }}
      </span>
      <button
        type="button"
        class="p-1 rounded text-[#8E807C] hover:text-[#4A3F3D] cursor-pointer shrink-0"
        :title="t('common.shizukuPicker.refreshDir')"
        :disabled="loading"
        @click="openPath(currentPath)"
      >
        <RefreshCw :class="['w-3.5 h-3.5', loading && 'animate-spin']" />
      </button>
    </div>

    <!-- 存档检测提示（目录选择模式） -->
    <div
      v-if="mode === 'folder' && shizukuState === 'ready' && saveCount > 0"
      class="px-2.5 py-1.5 rounded-lg bg-[#EEF4F9] border border-[#C4D6E5] text-[11px] text-[#2F658D] font-medium"
    >
      {{
        t('common.shizukuPicker.detectedSaves', {
          count: saveCount,
          kind: kind === 'world' ? t('common.shizukuPicker.kindWorld') : t('common.shizukuPicker.kindPlayer'),
        })
      }}
    </div>

    <!-- 多选提示栏（批量导入模式） -->
    <div
      v-else-if="mode === 'files' && shizukuState === 'ready' && (filteredFiles.length > 0 || selectedFileList.length > 0)"
      class="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#EEF4F9] border border-[#C4D6E5] text-[11px] text-[#2F658D]"
    >
      <span class="font-medium">
        {{
          t('common.shizukuPicker.multiSelectSummary', {
            total: filteredFiles.length,
            selected: selectedFileList.length,
          })
        }}
      </span>
      <button
        v-if="filteredFiles.length > 0"
        type="button"
        class="px-2 py-0.5 rounded border border-[#C4D6E5] bg-white text-[#2F658D] font-semibold hover:bg-[#FFF7F2] cursor-pointer shrink-0"
        @click="toggleSelectAllInDir"
      >
        {{ allFilteredFilesSelected ? t('common.shizukuPicker.deselectAll') : t('common.shizukuPicker.selectAllInDir') }}
      </button>
    </div>

    <!-- 过滤 -->
    <Input
      v-model="filterQuery"
      :placeholder="isFileMode ? t('common.shizukuPicker.filterFilesPlaceholder') : t('common.shizukuPicker.filterDirsPlaceholder')"
      class="h-8 text-xs bg-white border-[#EADFD9] text-[#4A3F3D]"
    />

    <!-- 目录列表 -->
    <div class="border border-[#EADFD9] rounded-xl bg-white flex-1 min-h-[180px] max-h-[42dvh] overflow-y-auto overscroll-contain divide-y divide-[#EADFD9]/60">
      <div v-if="loading" class="h-36 flex items-center justify-center gap-2 text-xs text-[#8E807C]">
        <Loader2 class="w-4 h-4 animate-spin text-[#739CBF]" />
        <span>{{ t('common.shizukuPicker.readingDir') }}</span>
      </div>

      <div
        v-else-if="shizukuState !== 'ready'"
        class="min-h-40 flex flex-col items-center justify-center gap-2.5 p-4 text-center"
      >
        <div class="w-9 h-9 rounded-full bg-[#FFF2E8] text-[#B86E2E] flex items-center justify-center">
          <ShieldAlert class="w-4 h-4" />
        </div>
        <div class="space-y-1 max-w-xs">
          <div class="text-xs font-bold text-[#4A3F3D]">
            {{
              shizukuState === 'not_installed'
                ? t('common.shizukuPicker.notInstalledTitle')
                : shizukuState === 'not_running'
                  ? t('common.shizukuPicker.notRunningTitle')
                  : t('common.shizukuPicker.notGrantedTitle')
            }}
          </div>
          <p class="text-[11px] text-[#8E807C] leading-relaxed">
            {{
              shizukuState === 'not_installed'
                ? t('common.shizukuPicker.notInstalledDesc')
                : shizukuState === 'not_running'
                  ? t('common.shizukuPicker.notRunningDesc')
                  : t('common.shizukuPicker.notGrantedDesc')
            }}
          </p>
        </div>
        <div class="flex items-center justify-center gap-2 pt-0.5">
          <Button
            variant="default"
            size="xs"
            class="h-7.5 px-3 text-xs font-semibold bg-[#739CBF] hover:bg-[#5f87a8] text-white"
            @click="prepareAndBrowse(currentPath, true)"
          >
            {{
              shizukuState === 'not_granted'
                ? t('common.shizukuPicker.authorizeShizuku')
                : shizukuState === 'not_running'
                  ? t('common.shizukuPicker.retryShizuku')
                  : t('common.shizukuPicker.recheck')
            }}
          </Button>
          <Button
            variant="outline"
            size="xs"
            class="h-7.5 px-3 text-xs border-[#EADFD9] bg-white text-[#4A3F3D]"
            @click="emit('fallbackSaf')"
          >
            {{ t('common.shizukuPicker.systemPicker') }}
          </Button>
        </div>
      </div>

      <div v-else-if="error" class="h-36 flex flex-col items-center justify-center gap-2 p-4 text-center text-xs text-[#B84A5A]">
        <span>{{ error }}</span>
        <Button variant="outline" size="xs" class="border-[#EADFD9]" @click="prepareAndBrowse(currentPath, true)">{{ t('common.actions.retry') }}</Button>
      </div>

      <div v-else-if="filteredDirs.length === 0 && filteredFiles.length === 0" class="h-28 flex items-center justify-center text-xs text-[#8E807C] px-4 text-center">
        <template v-if="isFileMode">
          {{ dirs.length === 0 && files.length === 0 ? t('common.shizukuPicker.emptyDirWithFiles') : t('common.shizukuPicker.noMatchedFiles') }}
        </template>
        <template v-else>
          {{ dirs.length === 0 ? t('common.shizukuPicker.emptyDir') : t('common.shizukuPicker.noMatchedDirs') }}
        </template>
      </div>

      <template v-else>
        <button
          v-for="dirName in filteredDirs"
          :key="`dir:${dirName}`"
          type="button"
          class="w-full px-3 py-2 flex items-center justify-between gap-2 text-left text-xs text-[#4A3F3D] hover:bg-[#FFF7F2] transition-colors cursor-pointer"
          @click="enterDir(dirName)"
        >
          <span class="flex items-center gap-2 min-w-0">
            <Folder class="w-4 h-4 text-[#739CBF] shrink-0" />
            <span class="truncate">{{ dirName }}</span>
          </span>
          <ChevronRight class="w-3.5 h-3.5 text-[#8E807C] shrink-0" />
        </button>

        <button
          v-for="file in filteredFiles"
          :key="`file:${file.path}`"
          type="button"
          :class="[
            'w-full px-3 py-2 flex items-center justify-between gap-2 text-left text-xs transition-colors cursor-pointer',
            mode === 'files' && selectedFiles.has(file.path)
              ? 'bg-[#EEF4F9] text-[#2F658D]'
              : 'text-[#4A3F3D] hover:bg-[#FFF7F2]',
          ]"
          @click="onFileClick(file)"
        >
          <span class="flex items-center gap-2 min-w-0 flex-1">
            <FileCode2 class="w-4 h-4 text-[#5A86AC] shrink-0" />
            <span class="min-w-0 flex-1">
              <span class="block truncate font-medium">{{ file.name }}</span>
              <span class="block text-[10px] text-[#8E807C] font-mono">
                {{ formatFileSize(file.size) }}
                <template v-if="file.modifiedMs"> · {{ formatModified(file.modifiedMs) }}</template>
              </span>
            </span>
          </span>
          <span
            v-if="mode === 'files'"
            :class="[
              'w-4 h-4 rounded flex items-center justify-center shrink-0 border',
              selectedFiles.has(file.path)
                ? 'bg-[#739CBF] border-[#739CBF] text-white'
                : 'bg-white border-[#DECFC8]',
            ]"
          >
            <Check v-if="selectedFiles.has(file.path)" class="w-3 h-3" />
          </span>
        </button>
      </template>
    </div>

    <template #footer>
      <div class="flex items-center justify-between gap-2">
        <Button
          variant="outline"
          size="sm"
          class="h-8 text-xs border-[#EADFD9] bg-white text-[#8E807C] hover:text-[#4A3F3D] px-2.5"
          @click="emit('fallbackSaf')"
        >
          {{ t('common.shizukuPicker.systemPicker') }}
        </Button>

        <div class="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            class="h-8 text-xs border-[#EADFD9] bg-white text-[#4A3F3D] px-3"
            @click="emit('close')"
          >
            {{ t('common.actions.cancel') }}
          </Button>
          <Button
            v-if="mode === 'folder'"
            variant="default"
            size="sm"
            class="h-8 text-xs font-bold bg-[#739CBF] hover:bg-[#5f87a8] text-white px-3.5"
            :disabled="loading || shizukuState !== 'ready' || Boolean(error)"
            @click="emit('select', currentPath)"
          >
            {{ t('common.shizukuPicker.chooseThisDir') }}
          </Button>
          <Button
            v-else-if="mode === 'files'"
            variant="default"
            size="sm"
            class="h-8 text-xs font-bold bg-[#739CBF] hover:bg-[#5f87a8] text-white px-3.5"
            :disabled="loading || shizukuState !== 'ready' || selectedFileList.length === 0"
            @click="confirmSelectedFiles"
          >
            {{ t('common.shizukuPicker.importSelected', { count: selectedFileList.length }) }}
          </Button>
          <span
            v-else
            class="text-[11px] text-[#8E807C] px-1"
          >
            {{ t('common.shizukuPicker.tapFileToOpen') }}
          </span>
        </div>
      </div>
    </template>
  </AppModal>
</template>
