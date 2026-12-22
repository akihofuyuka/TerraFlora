<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import AppModal from '@/components/ui/AppModal.vue';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { getItemSpriteStyle } from '@/utils/sprite';
import {
  MAX_BATCH_CELLS,
  MAX_TILES_HEIGHT,
  MAX_TILES_WIDTH,
  clampGridSize,
  defaultGridSize,
  fitLongSideGridSize,
  keepRatioGridDim,
  resolveGridSize,
  type SampleStyle,
  type ScaleMode,
} from '@/core/pixelArt';

const props = defineProps<{
  open: boolean;
  sourceCanvas: HTMLCanvasElement;
  sourceWidth: number;
  sourceHeight: number;
  initialMode?: ScaleMode;
  initialSampleStyle?: SampleStyle;
  initialColumns?: number;
  initialRows?: number;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (
    e: 'confirm',
    payload: { mode: ScaleMode; sampleStyle: SampleStyle; columns: number; rows: number }
  ): void;
}>();

const { t } = useI18n();

const mode = ref<ScaleMode>('keep_ratio');
const sampleStyle = ref<SampleStyle>('smooth');
const colsText = ref('');
const rowsText = ref('');

const defaultSize = computed(() => defaultGridSize(props.sourceWidth, props.sourceHeight));

watch(
  () => props.open,
  (isOpen) => {
    if (!isOpen) return;
    const [defCols, defRows] = defaultSize.value;
    mode.value = props.initialMode ?? 'keep_ratio';
    sampleStyle.value = props.initialSampleStyle ?? 'smooth';
    colsText.value = String(props.initialColumns ?? defCols);
    rowsText.value = String(props.initialRows ?? defRows);
  },
  { immediate: true }
);

function parseDim(raw: string, fallback: number): number {
  const n = Number.parseInt(raw.trim(), 10);
  return Number.isNaN(n) ? fallback : n;
}

function digitsOnly(val: string | number): string {
  return String(val).replace(/\D/g, '').slice(0, 4);
}

const resolvedTarget = computed(() => {
  const [defCols, defRows] = defaultSize.value;
  return resolveGridSize(
    props.sourceWidth,
    props.sourceHeight,
    mode.value,
    parseDim(colsText.value, defCols),
    parseDim(rowsText.value, defRows)
  );
});

const totalCells = computed(() => resolvedTarget.value[0] * resolvedTarget.value[1]);

const scaleModes = computed<Array<{ value: ScaleMode; label: string; desc: string }>>(() => [
  { value: 'keep_ratio', label: t('pixelart.scale.modes.keep_ratio.label'), desc: t('pixelart.scale.modes.keep_ratio.desc') },
  { value: 'fill', label: t('pixelart.scale.modes.fill.label'), desc: t('pixelart.scale.modes.fill.desc') },
  { value: 'manual', label: t('pixelart.scale.modes.manual.label'), desc: t('pixelart.scale.modes.manual.desc') },
]);

function selectMode(nextMode: ScaleMode) {
  mode.value = nextMode;
  if (nextMode === 'keep_ratio') {
    const reqCols = parseDim(colsText.value, defaultSize.value[0]);
    const r = clampGridSize(
      keepRatioGridDim(props.sourceWidth, props.sourceHeight, reqCols, 0),
      MAX_TILES_HEIGHT
    );
    rowsText.value = String(r);
  }
}

function onColsInput(val: string | number) {
  const clean = digitsOnly(val);
  colsText.value = clean;
  if (mode.value === 'keep_ratio') {
    const c = parseDim(clean, defaultSize.value[0]);
    const r = clampGridSize(
      keepRatioGridDim(props.sourceWidth, props.sourceHeight, c, 0),
      MAX_TILES_HEIGHT
    );
    rowsText.value = String(r);
  }
}

function onRowsInput(val: string | number) {
  const clean = digitsOnly(val);
  rowsText.value = clean;
  if (mode.value === 'keep_ratio') {
    const r = parseDim(clean, defaultSize.value[1]);
    const c = clampGridSize(
      keepRatioGridDim(props.sourceWidth, props.sourceHeight, 0, r),
      MAX_TILES_WIDTH
    );
    colsText.value = String(c);
  }
}

function applyLongSidePreset(maxSide: number) {
  const [c, r] = fitLongSideGridSize(props.sourceWidth, props.sourceHeight, maxSide);
  colsText.value = String(c);
  rowsText.value = String(r);
}

function applyOriginalPreset() {
  const [c, r] = resolveGridSize(
    props.sourceWidth,
    props.sourceHeight,
    mode.value === 'manual' ? 'manual' : 'keep_ratio',
    props.sourceWidth,
    props.sourceHeight
  );
  colsText.value = String(c);
  rowsText.value = String(r);
}

function handleConfirm() {
  const [columns, rows] = resolvedTarget.value;
  emit('confirm', { mode: mode.value, sampleStyle: sampleStyle.value, columns, rows });
}
</script>

<template>
  <AppModal
    :open="open"
    :title="t('pixelart.scale.title')"
    :subtitle="t('pixelart.scale.subtitle', { width: sourceWidth, height: sourceHeight })"
    max-width-class="max-w-md"
    body-class="p-3.5 overflow-y-auto overscroll-contain flex-1 flex flex-col gap-3"
    z-index-class="z-[70]"
    @close="emit('close')"
  >
    <template #icon>
      <div class="w-8 h-8 rounded-lg bg-card flex items-center justify-center shrink-0 border border-border">
        <span :style="getItemSpriteStyle(149, 18)"></span>
      </div>
    </template>

    <div class="flex flex-col gap-1.5">
      <span class="text-xs font-semibold text-foreground">{{ t('pixelart.scale.sampling') }}</span>
      <div class="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          :class="[
            'p-2 rounded-xl border text-left transition-all cursor-pointer',
            sampleStyle === 'smooth'
              ? 'bg-info-soft border-info-border text-info-foreground shadow-2xs'
              : 'bg-background border-border text-muted-foreground hover:text-foreground'
          ]"
          @click="sampleStyle = 'smooth'"
        >
          <div class="text-xs font-bold text-foreground">{{ t('pixelart.scale.sampleSmooth') }}</div>
          <div class="text-[10px] text-muted-foreground mt-0.5">{{ t('pixelart.scale.sampleSmoothDesc') }}</div>
        </button>
        <button
          type="button"
          :class="[
            'p-2 rounded-xl border text-left transition-all cursor-pointer',
            sampleStyle === 'pixel_snap'
              ? 'bg-info-soft border-info-border text-info-foreground shadow-2xs'
              : 'bg-background border-border text-muted-foreground hover:text-foreground'
          ]"
          @click="sampleStyle = 'pixel_snap'"
        >
          <div class="text-xs font-bold text-foreground">{{ t('pixelart.scale.samplePixelSnap') }}</div>
          <div class="text-[10px] text-muted-foreground mt-0.5">{{ t('pixelart.scale.samplePixelSnapDesc') }}</div>
        </button>
      </div>
    </div>

    <div class="flex flex-col gap-1.5">
      <span class="text-xs font-semibold text-foreground">{{ t('pixelart.scale.scaleMode') }}</span>
      <div class="grid grid-cols-3 gap-1.5">
        <button
          v-for="item in scaleModes"
          :key="item.value"
          type="button"
          :class="[
            'p-2 rounded-xl border text-left transition-all cursor-pointer',
            mode === item.value
              ? 'bg-info-soft border-info-border text-info-foreground shadow-2xs'
              : 'bg-background border-border text-muted-foreground hover:text-foreground'
          ]"
          @click="selectMode(item.value)"
        >
          <div class="text-xs font-bold text-foreground">{{ item.label }}</div>
          <div class="text-[10px] text-muted-foreground mt-0.5">{{ item.desc }}</div>
        </button>
      </div>
    </div>

    <div class="grid grid-cols-2 gap-3">
      <div class="flex flex-col gap-1">
        <label class="text-[11px] font-semibold text-muted-foreground">
          {{ t('pixelart.scale.widthLabel', { max: MAX_TILES_WIDTH }) }}
        </label>
        <Input
          :model-value="colsText"
          type="text"
          inputmode="numeric"
          class="bg-background border-border font-mono text-sm h-9"
          @update:model-value="onColsInput"
        />
      </div>
      <div class="flex flex-col gap-1">
        <label class="text-[11px] font-semibold text-muted-foreground">
          {{ t('pixelart.scale.heightLabel', { max: MAX_TILES_HEIGHT }) }}
        </label>
        <Input
          :model-value="rowsText"
          type="text"
          inputmode="numeric"
          class="bg-background border-border font-mono text-sm h-9"
          @update:model-value="onRowsInput"
        />
      </div>
    </div>

    <div class="bg-background border border-border rounded-xl p-3 flex flex-col gap-2 text-xs">
      <div class="flex items-center justify-between gap-2 flex-wrap">
        <span class="text-info-foreground font-bold">
          {{ t('pixelart.scale.totalSummary', { cols: resolvedTarget[0], rows: resolvedTarget[1], total: totalCells.toLocaleString() }) }}
        </span>
        <span class="text-[11px] text-muted-foreground">
          {{ t('pixelart.scale.largeWorldLimit', { maxW: MAX_TILES_WIDTH, maxH: MAX_TILES_HEIGHT }) }}
        </span>
      </div>
      <p v-if="totalCells > MAX_BATCH_CELLS" class="text-[11px] text-amber-700 font-medium">
        {{ t('pixelart.scale.batchLimitWarning', { max: MAX_BATCH_CELLS.toLocaleString() }) }}
      </p>
      <div class="flex items-center gap-1.5 pt-0.5 flex-wrap">
        <button
          type="button"
          class="text-[11px] px-2 py-1 rounded-lg bg-card border border-info-border text-info-foreground font-semibold hover:bg-info-soft cursor-pointer"
          @click="applyOriginalPreset"
        >
          {{ t('pixelart.scale.originalPreset') }}
        </button>
        <button
          v-for="preset in [64, 128, 256, 512]"
          :key="preset"
          type="button"
          class="text-[11px] px-2 py-1 rounded-lg bg-card border border-border text-foreground font-semibold hover:bg-secondary/40 cursor-pointer"
          @click="applyLongSidePreset(preset)"
        >
          {{ t('pixelart.scale.sidePreset', { n: preset }) }}
        </button>
      </div>
    </div>

    <template #footer>
      <div class="flex items-center justify-end gap-2">
        <Button
          variant="outline"
          size="sm"
          class="h-8 text-xs border-border bg-card text-foreground hover:bg-secondary/40 px-3"
          @click="emit('close')"
        >
          {{ t('pixelart.common.cancel') }}
        </Button>
        <Button
          variant="default"
          size="sm"
          class="h-8 text-xs font-bold bg-primary hover:bg-primary-hover text-white px-4"
          @click="handleConfirm"
        >
          {{ t('pixelart.scale.confirm') }}
        </Button>
      </div>
    </template>
  </AppModal>
</template>
