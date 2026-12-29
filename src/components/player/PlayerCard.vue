<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { ArchiveRestore, Heart, MoreHorizontal, Star } from 'lucide-vue-next';
import {
  AVATAR_HEIGHT,
  AVATAR_WIDTH,
  prepareCharacterAvatar,
  startAvatarAnimationLoop,
} from '@/utils/avatar';
import {
  difficultyLabel,
  formatPlayTime,
  getCachedAvatar,
  setCachedAvatar,
  type PlayerLibrarySummary,
} from '@/platform/playerLibrary';

const props = defineProps<{
  summary: PlayerLibrarySummary;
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

const { t } = useI18n();

const cardElRef = ref<HTMLElement | null>(null);
const canvasRef = ref<HTMLCanvasElement | null>(null);
const cachedUrl = ref<string | null>(getCachedAvatar(props.summary.cacheKey));
const isHoverAnim = ref(false);
let hoverInside = false;
let stopHoverAnim: (() => void) | null = null;
let cardObserver: IntersectionObserver | null = null;
let hasRenderedCurrentKey = false;

function stopHoverLoop() {
  hoverInside = false;
  stopHoverAnim?.();
  stopHoverAnim = null;
  isHoverAnim.value = false;
}

const player = computed(() => props.summary.player);
const isOrphan = computed(() => props.summary.item.isOrphan);
const isXindong = computed(
  () =>
    !props.hideEditionBadge &&
    Boolean(player.value && new TextDecoder().decode(player.value.magic) === 'xindong')
);
const displayName = computed(() => player.value?.name || props.summary.item.ownerBase);
const showFile = computed(() => Boolean(player.value && player.value.name !== props.summary.item.ownerBase));

const lifeMax = computed(() => player.value?.statLifeMax ?? 0);
const manaMax = computed(() => player.value?.statManaMax ?? 0);
const difficultyCode = computed(() => player.value?.difficulty ?? -1);
const difficulty = computed(() =>
  player.value ? difficultyLabel(player.value.difficulty) : t('player.difficulty.unknown')
);
const difficultyClass = computed(() => {
  switch (difficultyCode.value) {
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
const playtime = computed(() => (player.value ? formatPlayTime(player.value.playTime) : '--:--:--'));

async function renderAvatar() {
  stopHoverLoop();
  const hit = getCachedAvatar(props.summary.cacheKey);
  if (hit) {
    cachedUrl.value = hit;
    hasRenderedCurrentKey = true;
    return;
  }
  cachedUrl.value = null;
  hasRenderedCurrentKey = true;
  await nextTick();
  if (!canvasRef.value || !player.value) return;
  const prepared = await prepareCharacterAvatar(player.value, {
    showGear: true,
    loadoutIndex: player.value.currentLoadoutIndex ?? 0,
  });
  if (!canvasRef.value) return;
  prepared.drawFrame(canvasRef.value);
  try {
    const url = canvasRef.value.toDataURL();
    setCachedAvatar(props.summary.cacheKey, url);
    cachedUrl.value = url;
  } catch {
    // Canvas 不可序列化时直接保留 Canvas 显示
  }
}

function scheduleAvatarRender() {
  hasRenderedCurrentKey = false;
  const hit = getCachedAvatar(props.summary.cacheKey);
  if (hit) {
    cachedUrl.value = hit;
    hasRenderedCurrentKey = true;
    return;
  }
  if (typeof IntersectionObserver === 'undefined' || !cardElRef.value) {
    void renderAvatar();
    return;
  }
  cardObserver?.disconnect();
  cardObserver = new IntersectionObserver(
    (entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        cardObserver?.disconnect();
        cardObserver = null;
        if (!hasRenderedCurrentKey) {
          void renderAvatar();
        }
      }
    },
    { rootMargin: '280px 0px' }
  );
  cardObserver.observe(cardElRef.value);
}

async function onCardMouseEnter() {
  if (!player.value || hoverInside) return;
  hoverInside = true;
  const prepared = await prepareCharacterAvatar(player.value, {
    showGear: true,
    loadoutIndex: player.value.currentLoadoutIndex ?? 0,
  });
  if (!hoverInside || !prepared.animated) return;
  isHoverAnim.value = true;
  await nextTick();
  if (!hoverInside || !canvasRef.value) {
    isHoverAnim.value = false;
    return;
  }
  prepared.drawFrame(canvasRef.value);
  stopHoverAnim = startAvatarAnimationLoop(canvasRef.value, prepared, { fps: 20 });
}

onMounted(scheduleAvatarRender);
watch(() => props.summary.cacheKey, scheduleAvatarRender);
onBeforeUnmount(() => {
  cardObserver?.disconnect();
  cardObserver = null;
  stopHoverLoop();
});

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
    ref="cardElRef"
    :class="[
      'player-card group relative flex items-center gap-2.5 sm:gap-3 rounded-2xl border bg-card p-2.5 sm:p-3 select-none cursor-pointer transition-[border-color,box-shadow] duration-150',
      isOrphan
        ? 'border-amber-200 hover:border-amber-300 hover:shadow-[0_6px_18px_-8px_rgba(180,83,9,0.16)]'
        : 'border-border hover:border-primary/60 hover:shadow-[0_6px_18px_-8px_rgba(74,63,61,0.12)]'
    ]"
    @click="emit('open')"
    @contextmenu.prevent.stop="openMenu"
    @pointerenter="(e) => { if (e.pointerType !== 'touch') onCardMouseEnter(); }"
    @pointerdown="startPress"
    @pointerup="cancelPress"
    @pointerleave="cancelPress(); stopHoverLoop()"
    @pointermove="cancelPress"
    @pointercancel="cancelPress(); stopHoverLoop()"
  >
    <!-- 头像视窗：保持 80x80 原像素 1:1 对齐角色中心 -->
    <div class="w-14 h-14 sm:w-16 sm:h-16 shrink-0 rounded-lg relative overflow-hidden flex items-center justify-center bg-muted border border-border">
      <div class="absolute bottom-1 w-9 sm:w-10 h-1.5 rounded-full bg-[#4A5568]/18 blur-[1px] pointer-events-none"></div>
      <img
        v-if="player && cachedUrl && !isHoverAnim"
        :src="cachedUrl"
        alt=""
        class="relative z-10 w-20 h-20 max-w-none shrink-0 -translate-x-[2px] -translate-y-[1px]"
        style="image-rendering: pixelated"
      />
      <canvas
        v-else-if="player"
        ref="canvasRef"
        :width="AVATAR_WIDTH"
        :height="AVATAR_HEIGHT"
        class="relative z-10 w-20 h-20 max-w-none shrink-0 -translate-x-[2px] -translate-y-[1px]"
        style="image-rendering: pixelated"
      ></canvas>
      <span v-else class="text-[10px] text-muted-foreground">{{ t('common.status.parseFailed') }}</span>
    </div>

    <div class="flex flex-col flex-1 min-w-0 min-h-[54px] sm:min-h-[60px] justify-between">
      <!-- 顶部：角色名、文件名与右上角操作 -->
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

      <!-- 底部状态行 -->
      <div class="flex items-center justify-between gap-1.5 pt-1.5 border-t border-border/60 text-xs">
        <div class="flex items-center gap-1.5 sm:gap-2 min-w-0">
          <div class="flex items-center gap-1.5 sm:gap-2 text-foreground font-semibold tabular-nums min-w-0">
            <span class="inline-flex items-center gap-1 min-w-0" :title="t('player.stats.life', { value: lifeMax })">
              <Heart class="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#E25563] fill-[#E25563] shrink-0" />
              <span class="truncate max-w-[64px] sm:max-w-[84px] text-[11px] sm:text-xs">{{ lifeMax }}</span>
            </span>
            <span class="inline-flex items-center gap-0.5 sm:gap-1 shrink-0" :title="t('player.stats.mana', { value: manaMax })">
              <Star class="w-3 h-3 text-[#5B8DEF] fill-[#5B8DEF] shrink-0" />
              <span class="text-[11px] sm:text-xs">{{ manaMax }}</span>
            </span>
          </div>

          <span :class="['px-1.5 py-0.5 rounded text-[10px] sm:text-[11px] font-semibold shrink-0 leading-none', difficultyClass]">
            {{ difficulty }}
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
          {{ playtime }}
        </span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.player-card {
  -webkit-touch-callout: none;
  touch-action: manipulation;
}
</style>
