<script setup lang="ts">
import { FolderOpen, Plus, RefreshCw, X } from 'lucide-vue-next';
import type { SaveSource } from '@/platform/types';

defineProps<{
  sources: SaveSource[];
  activeSourceId: string;
  totalCount: number;
  sourceCounts: Map<string, number>;
  loading?: boolean;
  refreshing?: boolean;
  refreshTitle?: string;
}>();

const emit = defineEmits<{
  (e: 'select', id: string): void;
  (e: 'add'): void;
  (e: 'remove', id: string): void;
  (e: 'pick-file'): void;
  (e: 'refresh'): void;
}>();
</script>

<template>
  <div class="flex items-center gap-1.5">
    <div class="flex items-center gap-1.5 flex-1 min-w-0 overflow-x-auto pb-0.5 no-scrollbar">
      <button
        v-if="sources.length > 1"
        type="button"
        :class="[
          'inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap border transition-colors cursor-pointer shrink-0',
          activeSourceId === 'all'
            ? 'bg-[#739CBF] border-[#739CBF] text-white shadow-2xs font-semibold'
            : 'bg-white border-[#EADFD9] text-[#5E504D] hover:bg-[#FFF7F2]'
        ]"
        @click="emit('select', 'all')"
      >
        <span>全部 ({{ totalCount }})</span>
      </button>

      <div
        v-for="src in sources"
        :key="src.id"
        :title="src.path"
        :class="[
          'inline-flex items-center rounded-full text-xs font-medium whitespace-nowrap border transition-colors shrink-0',
          (sources.length === 1 || activeSourceId === src.id)
            ? 'bg-[#739CBF] border-[#739CBF] text-white shadow-2xs font-semibold'
            : 'bg-white border-[#EADFD9] text-[#5E504D] hover:bg-[#FFF7F2]'
        ]"
      >
        <button
          type="button"
          class="px-2.5 py-1 cursor-pointer"
          :class="src.isCustom ? 'pr-1' : ''"
          @click="emit('select', sources.length === 1 ? 'all' : src.id)"
        >
          {{ src.label }} ({{ sourceCounts.get(src.id) ?? 0 }})
        </button>
        <button
          v-if="src.isCustom"
          type="button"
          title="移除目录"
          class="pr-2 pl-0.5 py-1 opacity-75 hover:opacity-100 cursor-pointer"
          @click.stop="emit('remove', src.id)"
        >
          <X class="w-3 h-3" />
        </button>
      </div>

      <button
        type="button"
        class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap border border-dashed border-[#D8CAC4] bg-[#FFF7F2]/80 text-[#6E625F] hover:text-[#4A3F3D] hover:border-[#739CBF] transition-colors cursor-pointer shrink-0"
        @click="emit('add')"
      >
        <Plus class="w-3 h-3" />
        <span>添加目录</span>
      </button>
    </div>

    <div class="flex items-center gap-1 shrink-0">
      <button
        type="button"
        title="打开单文件"
        class="inline-flex items-center justify-center w-7 h-7 rounded-lg text-[#6E625F] hover:text-[#4A3F3D] hover:bg-[#EFE7E2]/70 transition-colors cursor-pointer"
        @click="emit('pick-file')"
      >
        <FolderOpen class="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        class="inline-flex items-center justify-center w-7 h-7 rounded-lg text-[#6E625F] hover:text-[#4A3F3D] hover:bg-[#EFE7E2]/70 transition-colors cursor-pointer disabled:opacity-50"
        :title="refreshTitle || '刷新存档列表'"
        :disabled="loading || refreshing"
        @click="emit('refresh')"
      >
        <RefreshCw class="w-3.5 h-3.5" :class="loading || refreshing ? 'animate-spin' : ''" />
      </button>
    </div>
  </div>
</template>
