<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { ArchiveRestore, MoreHorizontal, Star } from 'lucide-vue-next';
import { formatFileSize, getWorldSizeKind } from '@/core/wld';
import type { WorldLibrarySummary } from '@/platform/worldLibrary';
import WorldTreeIcon from './WorldTreeIcon.vue';

const { t } = useI18n();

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
  Boolean(
    header.value?.worldName &&
      header.value.worldName.trim().toLowerCase() !== props.summary.item.ownerBase.trim().toLowerCase()
  )
);

const sizeKind = computed(() => {
  const h = header.value;
  if (!h) return null;
  return h.sizeKind ?? getWorldSizeKind(h.maxTilesX, h.maxTilesY);
});

const sizeText = computed(() => {
  switch (sizeKind.value) {
    case 'small':
      return t('world.size.smallShort');
    case 'medium':
      return t('world.size.mediumShort');
    case 'large':
      return t('world.size.largeShort');
    case 'custom':
      return t('world.size.customShort');
    default:
      return t('world.size.unknown');
  }
});

const gameMode = computed(() => header.value?.gameMode ?? null);

const modeText = computed(() => {
  switch (gameMode.value) {
    case 0:
      return t('world.mode.classicShort');
    case 1:
      return t('world.mode.expertShort');
    case 2:
      return t('world.mode.masterShort');
    case 3:
      return t('world.mode.journeyShort');
    default:
      return t('world.mode.unknown');
  }
});

const modeClass = computed(() => {
  switch (gameMode.value) {
    case 3:
      return 'bg-info-soft text-info-foreground';
    case 2:
      return 'bg-danger-soft text-danger-foreground';
    case 1:
      return 'bg-warning-soft text-warning-foreground';
    default:
      return 'bg-surface text-foreground-soft';
  }
});

const evilText = computed(() => {
  const h = header.value;
  if (!h) return '';
  if (h.drunkWorld) return t('world.evil.drunk');
  return h.isCrimson ? t('world.evil.crimson') : t('world.evil.corruption');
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
      'world-card group relative flex items-center gap-2.5 sm:gap-3 rounded-2xl border bg-card p-2 sm:p-2.5 select-none cursor-pointer transition-[border-color,box-shadow] duration-150 hover:shadow-sm',
      isOrphan ? 'border-amber-200 hover:border-amber-300' : 'border-border hover:border-info-border'
    ]"
    @click="emit('open')"
    @contextmenu.prevent.stop="openMenu"
    @pointerdown="startPress"
    @pointerup="cancelPress"
    @pointerleave="cancelPress"
    @pointermove="cancelPress"
    @pointercancel="cancelPress"
  >
    <div class="relative w-16 h-16 shrink-0 flex items-center justify-center rounded-xl bg-surface/90 overflow-hidden">
      <div class="absolute bottom-1 w-10 h-1.5 rounded-full bg-[#4A5568]/15 blur-[1px] pointer-events-none"></div>
      <WorldTreeIcon :header="header" class="relative z-10" />
    </div>

    <div class="flex flex-col flex-1 min-w-0 min-h-[54px] sm:min-h-[60px] justify-between">
      <div class="flex items-start justify-between gap-1.5">
        <div class="flex items-baseline gap-1.5 min-w-0 flex-wrap">
          <span class="text-sm sm:text-[15px] font-bold text-foreground group-hover:text-info-foreground transition-colors truncate max-w-full leading-tight">
            {{ displayName }}
          </span>
          <span v-if="showFile" class="text-[11px] font-mono text-ink-subtle truncate max-w-[110px] sm:max-w-[150px]">
            {{ summary.previewName }}
          </span>
          <span
            v-if="sourceBadge"
            class="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-info-soft text-info-foreground shrink-0"
          >
            {{ sourceBadge }}
          </span>
          <span
            v-if="isXindong"
            class="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-secondary/55 text-danger-foreground shrink-0"
          >
            {{ t('common.edition.xindong') }}
          </span>
          <button
            v-if="isOrphan"
            type="button"
            class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-amber-50 border border-amber-200 text-amber-800 hover:bg-amber-100 transition-colors cursor-pointer shrink-0"
            :title="t('common.status.backupOnlyTitle')"
            @click.stop="emit('open-backups')"
          >
            {{ t('common.status.backupOnly') }}
          </button>
        </div>

        <div class="flex items-center gap-0.5 shrink-0 -mr-1 -mt-0.5">
          <button
            v-if="!isOrphan"
            type="button"
            class="p-1 rounded-lg hover:bg-surface transition-colors cursor-pointer"
            :class="favorite ? 'opacity-100' : 'opacity-45 group-hover:opacity-100'"
            :title="favorite ? t('common.actions.unfavorite') : t('common.actions.favorite')"
            @click.stop="emit('toggle-favorite')"
          >
            <Star
              class="w-3.5 h-3.5 sm:w-4 sm:h-4"
              :class="favorite ? 'fill-[#E9B949] text-[#E9B949]' : 'text-ink-subtle'"
            />
          </button>
          <button
            type="button"
            class="p-1 rounded-lg hover:bg-surface text-muted-foreground opacity-60 group-hover:opacity-100 transition-all cursor-pointer"
            :title="t('common.actions.more')"
            @click.stop="openMenu"
          >
            <MoreHorizontal class="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </button>
        </div>
      </div>

      <div class="flex items-center justify-between gap-1.5 pt-1.5 border-t border-border/60 text-xs">
        <div class="flex items-center gap-1.5 min-w-0 flex-wrap">
          <span class="px-1.5 py-0.5 rounded text-[10px] sm:text-[11px] font-semibold bg-surface text-foreground-soft shrink-0 leading-none">
            {{ sizeText }}
          </span>
          <span :class="['px-1.5 py-0.5 rounded text-[10px] sm:text-[11px] font-semibold shrink-0 leading-none', modeClass]">
            {{ modeText }}
          </span>
          <span
            v-if="evilText"
            class="px-1.5 py-0.5 rounded text-[10px] sm:text-[11px] font-semibold bg-surface text-foreground-soft shrink-0 leading-none"
          >
            {{ evilText }}{{ header?.hardMode ? ` · ${t('world.hardMode')}` : '' }}
          </span>
        </div>

        <button
          v-if="isOrphan"
          type="button"
          class="px-2 py-0.5 rounded-md border border-amber-300 bg-amber-50 hover:bg-amber-100 text-[10px] sm:text-[11px] font-semibold text-amber-900 inline-flex items-center gap-1 cursor-pointer transition-colors shrink-0"
          :title="t('common.actions.restoreLatestBackupTitle')"
          @click.stop="emit('restore')"
        >
          <ArchiveRestore class="w-3 h-3" />
          <span>{{ t('common.actions.restoreSave') }}</span>
        </button>
        <span v-else class="hidden sm:inline font-mono text-[11px] tabular-nums text-ink-subtle shrink-0">
          {{ fileSizeText }}
        </span>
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
