<script setup lang="ts">
import { computed } from 'vue';
import { ArchiveRestore, Globe, MoreHorizontal, Star } from 'lucide-vue-next';
import { formatFileSize } from '@/core/wld';
import type { WorldLibrarySummary } from '@/platform/worldLibrary';
import { getItemSpriteStyle } from '@/utils/sprite';

const props = defineProps<{
  summary: WorldLibrarySummary;
  favorite: boolean;
  hideEditionBadge?: boolean;
  sourceBadge?: string;
}>();

const emit = defineEmits<{
  (e: 'open'): void;
  (e: 'menu', pos: { x: number; y: number }): void;
  (e: 'toggle-favorite'): void;
  (e: 'open-backups'): void;
  (e: 'restore'): void;
}>();

const header = computed(() => props.summary.header);
const isOrphan = computed(() => props.summary.item.isOrphan);
const isXindong = computed(() => !props.hideEditionBadge && header.value?.edition === 'xindong');
const displayName = computed(() => header.value?.worldName || props.summary.item.ownerBase);
const showFile = computed(() =>
  Boolean(header.value?.worldName && header.value.worldName !== props.summary.item.ownerBase)
);

const sizeBadge = computed(() => {
  const s = header.value?.sizeLabel;
  return s ? s.replace('世界', '') : '未知尺寸';
});

const modeBadge = computed(() => {
  const m = header.value?.gameModeLabel;
  return m ? m.replace('模式', '') : '未知难度';
});

const fileSizeText = computed(() => formatFileSize(props.summary.size));

function openMenu(e: MouseEvent) {
  emit('menu', { x: e.clientX, y: e.clientY });
}

let pressTimer: number | null = null;
function startPress(e: PointerEvent) {
  if (e.pointerType === 'mouse') return;
  pressTimer = window.setTimeout(() => emit('menu', { x: e.clientX, y: e.clientY }), 500);
}
function cancelPress() {
  if (pressTimer !== null) {
    clearTimeout(pressTimer);
    pressTimer = null;
  }
}
</script>

<template>
  <div
    :class="[
      'world-card group relative flex gap-3 rounded-2xl border bg-white p-3 select-none cursor-pointer transition-all hover:shadow-sm',
      isOrphan ? 'border-amber-200 hover:border-amber-300' : 'border-[#EADFD9] hover:border-[#C4D6E5]'
    ]"
    @click="emit('open')"
    @contextmenu.prevent.stop="openMenu"
    @pointerdown="startPress"
    @pointerup="cancelPress"
    @pointerleave="cancelPress"
    @pointermove="cancelPress"
    @pointercancel="cancelPress"
  >
    <div class="w-[76px] h-[76px] shrink-0 rounded-xl border border-[#EADFD9] bg-[#FFF7F2] flex items-center justify-center overflow-hidden">
      <span v-if="header" :style="getItemSpriteStyle(893, 38)"></span>
      <Globe v-else class="w-7 h-7 text-[#739CBF]" />
    </div>

    <div class="flex flex-col flex-1 min-w-0">
      <div class="flex items-start justify-between gap-1">
        <div class="flex items-center gap-1.5 min-w-0 flex-wrap">
          <span class="text-sm font-bold text-[#4A3F3D] truncate">{{ displayName }}</span>
          <span v-if="showFile" class="text-[10px] text-[#B0A6A2] truncate">{{ summary.previewName }}</span>
          <span
            v-if="sourceBadge"
            class="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-[#EEF4F8] border border-[#C4D6E5]/70 text-[#2F658D] shrink-0"
          >
            {{ sourceBadge }}
          </span>
          <span
            v-if="isXindong"
            class="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-[#F9D6DB]/55 border border-[#E598A3]/60 text-[#9C3B4B] shrink-0"
          >
            国服
          </span>
          <button
            v-if="isOrphan"
            type="button"
            class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-amber-50 border border-amber-200 text-amber-800 hover:bg-amber-100 transition-colors cursor-pointer shrink-0"
            title="主存档缺失，点击查看或恢复备份"
            @click.stop="emit('open-backups')"
          >
            仅存备份
          </button>
        </div>

        <div class="flex items-center gap-0.5 shrink-0">
          <button
            v-if="!isOrphan"
            type="button"
            class="p-1 md:p-0.5 rounded-md hover:bg-[#EFE7E2] transition-colors cursor-pointer"
            :title="favorite ? '取消收藏' : '收藏'"
            @click.stop="emit('toggle-favorite')"
          >
            <Star
              class="w-4 h-4"
              :class="favorite ? 'fill-[#E9B949] text-[#E9B949]' : 'text-[#C4BCB8]'"
            />
          </button>
          <button
            type="button"
            class="p-1 md:p-0.5 rounded-md hover:bg-[#EFE7E2] transition-colors cursor-pointer"
            title="更多"
            @click.stop="openMenu"
          >
            <MoreHorizontal class="w-4 h-4 text-[#8E807C]" />
          </button>
        </div>
      </div>

      <div class="mt-auto grid grid-cols-3 gap-1.5 pt-3">
        <div class="rounded-lg border border-[#EADFD9] bg-[#FFF7F2] py-1 text-[10px] font-semibold text-center text-[#4A3F3D] truncate px-1">
          {{ sizeBadge }}
        </div>
        <div class="rounded-lg border border-[#EADFD9] bg-[#FFF7F2] py-1 text-[10px] font-semibold text-center text-[#4A3F3D] truncate px-1">
          {{ modeBadge }}
        </div>
        <button
          v-if="isOrphan"
          type="button"
          class="rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 py-1 text-[10px] font-semibold text-center text-amber-900 inline-flex items-center justify-center gap-1 cursor-pointer transition-colors"
          title="恢复最新备份为主存档"
          @click.stop="emit('restore')"
        >
          <ArchiveRestore class="w-3 h-3" />
          <span>恢复存档</span>
        </button>
        <div v-else class="rounded-lg border border-[#EADFD9] bg-[#FFF7F2] py-1 text-[10px] font-mono text-center text-[#4A3F3D]">
          {{ fileSizeText }}
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.world-card {
  -webkit-touch-callout: none;
  touch-action: manipulation;
}
</style>
