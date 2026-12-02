<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { ArrowUp, ChevronRight, Folder, FolderOpen, Loader2, RefreshCw } from 'lucide-vue-next';
import AppModal from '@/components/ui/AppModal.vue';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { listAndroidShizukuDir, type SaveKind } from '@/platform/saveStorage';

const props = withDefaults(
  defineProps<{
    open: boolean;
    kind: SaveKind;
    initialPath?: string;
  }>(),
  {
    initialPath: '/storage/emulated/0/Android/data',
  }
);

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'select', path: string): void;
  (e: 'fallbackSaf'): void;
}>();

const QUICK_PATHS = [
  { label: 'Android/data', path: '/storage/emulated/0/Android/data' },
  { label: '内部存储', path: '/storage/emulated/0' },
  { label: 'Download', path: '/storage/emulated/0/Download' },
];

const currentPath = ref(props.initialPath);
const dirs = ref<string[]>([]);
const saveCount = ref(0);
const filterQuery = ref('');
const loading = ref(false);
const error = ref<string | null>(null);

const canGoUp = computed(() => currentPath.value !== '/' && currentPath.value !== '/storage/emulated/0');

const filteredDirs = computed(() => {
  const q = filterQuery.value.trim().toLowerCase();
  if (!q) return dirs.value;
  return dirs.value.filter((name) => name.toLowerCase().includes(q));
});

let loadSeq = 0;

async function browse(targetPath: string) {
  const seq = ++loadSeq;
  loading.value = true;
  error.value = null;
  try {
    const res = await listAndroidShizukuDir(targetPath, props.kind);
    if (seq !== loadSeq) return;
    currentPath.value = res.path;
    dirs.value = res.dirs;
    saveCount.value = res.saveCount;
    filterQuery.value = '';
  } catch (err: any) {
    if (seq !== loadSeq) return;
    error.value = err?.message || '读取目录失败';
  } finally {
    if (seq === loadSeq) {
      loading.value = false;
    }
  }
}

function goUp() {
  if (!canGoUp.value || loading.value) return;
  const idx = currentPath.value.lastIndexOf('/');
  const parent = idx > 0 ? currentPath.value.slice(0, idx) : '/';
  browse(parent);
}

function enterDir(name: string) {
  if (loading.value) return;
  const next = currentPath.value === '/' ? `/${name}` : `${currentPath.value}/${name}`;
  browse(next);
}

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      browse(props.initialPath || '/storage/emulated/0/Android/data');
    }
  }
);
</script>

<template>
  <AppModal
    :open="open"
    title="选择存档目录（Shizuku）"
    max-width-class="max-w-lg"
    body-class="p-3.5 flex flex-col gap-2.5 overflow-hidden flex-1"
    z-index-class="z-[75]"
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
        @click="browse(q.path)"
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
        <span>上级</span>
      </button>
      <span class="font-mono text-[#4A3F3D] truncate flex-1 select-text" :title="currentPath">
        {{ currentPath }}
      </span>
      <button
        type="button"
        class="p-1 rounded text-[#8E807C] hover:text-[#4A3F3D] cursor-pointer shrink-0"
        title="刷新当前目录"
        :disabled="loading"
        @click="browse(currentPath)"
      >
        <RefreshCw :class="['w-3.5 h-3.5', loading && 'animate-spin']" />
      </button>
    </div>

    <!-- 存档检测提示 -->
    <div
      v-if="saveCount > 0"
      class="px-2.5 py-1.5 rounded-lg bg-[#EEF4F9] border border-[#C4D6E5] text-[11px] text-[#2F658D] font-medium"
    >
      当前目录检测到 {{ saveCount }} 个{{ kind === 'world' ? '地图 (.wld)' : '角色 (.plr)' }} 存档，可直接点右下角「选择此目录」
    </div>

    <!-- 子目录过滤 -->
    <Input
      v-model="filterQuery"
      placeholder="筛选子目录（如 terraria、Players、Worlds）..."
      class="h-8 text-xs bg-white border-[#EADFD9] text-[#4A3F3D]"
    />

    <!-- 目录列表 -->
    <div class="border border-[#EADFD9] rounded-xl bg-white flex-1 min-h-[180px] max-h-[42dvh] overflow-y-auto overscroll-contain divide-y divide-[#EADFD9]/60">
      <div v-if="loading" class="h-36 flex items-center justify-center gap-2 text-xs text-[#8E807C]">
        <Loader2 class="w-4 h-4 animate-spin text-[#739CBF]" />
        <span>正在读取目录...</span>
      </div>

      <div v-else-if="error" class="h-36 flex flex-col items-center justify-center gap-2 p-4 text-center text-xs text-[#B84A5A]">
        <span>{{ error }}</span>
        <Button variant="outline" size="xs" class="border-[#EADFD9]" @click="browse(currentPath)">重试</Button>
      </div>

      <div v-else-if="filteredDirs.length === 0" class="h-28 flex items-center justify-center text-xs text-[#8E807C] px-4 text-center">
        {{ dirs.length === 0 ? '该目录下没有子文件夹' : '没有匹配的子目录' }}
      </div>

      <button
        v-else
        v-for="dirName in filteredDirs"
        :key="dirName"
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
    </div>

    <template #footer>
      <div class="flex items-center justify-between gap-2">
        <Button
          variant="outline"
          size="sm"
          class="h-8 text-xs border-[#EADFD9] bg-white text-[#8E807C] hover:text-[#4A3F3D] px-2.5"
          @click="emit('fallbackSaf')"
        >
          系统选择器
        </Button>

        <div class="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            class="h-8 text-xs border-[#EADFD9] bg-white text-[#4A3F3D] px-3"
            @click="emit('close')"
          >
            取消
          </Button>
          <Button
            variant="default"
            size="sm"
            class="h-8 text-xs font-bold bg-[#739CBF] hover:bg-[#5f87a8] text-white px-3.5"
            :disabled="loading"
            @click="emit('select', currentPath)"
          >
            选择此目录
          </Button>
        </div>
      </div>
    </template>
  </AppModal>
</template>
