<script setup lang="ts">
import {
  computed,
  markRaw,
  nextTick,
  onMounted,
  onUnmounted,
  ref,
  shallowRef,
  watch,
} from 'vue';
import { useI18n } from 'vue-i18n';
import {
  Eye,
  EyeOff,
  ImagePlus,
  Moon,
  RotateCcw,
  SlidersHorizontal,
  Sun,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-vue-next';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { showToast } from '@/store';
import { getActiveLocale } from '@/i18n';
import { activeGameOverlay, loadGameLocaleOverlay, localizeRawMaterials } from '@/i18n/gameData';
import { formatNativeError } from '@/i18n/nativeErrors';
import { getItemSpriteStyle } from '@/utils/sprite';
import {
  DEFAULT_TOP_N,
  MAX_BATCH_CELLS,
  MaterialsRepository,
  PixelArtMatcher,
  batchConvertRgba,
  buildBatchPreviewCanvas,
  buildImagePlan,
  clampViewport,
  fitViewport,
  letterbox,
  loadSampledImageCanvas,
  normalizeColorOverrides,
  parseHexColor,
  sampleCellHexFromRgba,
  transformViewport,
  type BatchConvertResult,
  type CellPick,
  type ColorOverrideMap,
  type FilterMode,
  type ImagePlan,
  type MatchCandidate,
  type MatchOptions,
  type RawMaterialsDatabase,
  type SampleStyle,
  type ScaleMode,
  type Viewport,
} from '@/core/pixelArt';
import PixelArtResultPanel from './PixelArtResultPanel.vue';
import PixelArtScaleModal from './PixelArtScaleModal.vue';
import PixelArtResultModal from './PixelArtResultModal.vue';
import PixelArtBatchPanel from './PixelArtBatchPanel.vue';

type InputMode = 'color' | 'image';
type CanvasBackdrop = 'paper' | 'charcoal';

const { t } = useI18n();

const canvasBackdrop = ref<CanvasBackdrop>('paper');

const RECENT_COLORS_KEY = 'terraflora_pixelart_recent_colors';
const EXCLUDED_MATERIALS_KEY = 'terraflora_pixelart_excluded_materials';
const INCLUDED_MATERIALS_KEY = 'terraflora_pixelart_included_materials';
const FILTER_MODE_KEY = 'terraflora_pixelart_filter_mode';
const COLOR_OVERRIDES_KEY = 'terraflora_pixelart_color_overrides';

/* ==================== 材料库加载 ==================== */
const rawMaterialsData = shallowRef<RawMaterialsDatabase | null>(null);
const repository = shallowRef<MaterialsRepository | null>(null);
const matcher = computed(() =>
  repository.value ? markRaw(new PixelArtMatcher(repository.value)) : null
);
const dataLoading = ref(true);
const dataError = ref<string | null>(null);

function rebuildLocalizedRepository() {
  if (!rawMaterialsData.value) return;
  const localized = localizeRawMaterials(rawMaterialsData.value, activeGameOverlay.value);
  repository.value = markRaw(MaterialsRepository.fromRaw(localized));
}

watch(activeGameOverlay, () => {
  rebuildLocalizedRepository();
});

async function loadMaterials() {
  dataLoading.value = true;
  dataError.value = null;
  try {
    const base = import.meta.env.BASE_URL || './';
    const prefix = base.endsWith('/') ? base : `${base}/`;
    const [res, overlay] = await Promise.all([
      fetch(`${prefix}data/materials.json`),
      activeGameOverlay.value ? Promise.resolve(activeGameOverlay.value) : loadGameLocaleOverlay(getActiveLocale()),
    ]);
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const raw = (await res.json()) as RawMaterialsDatabase;
    rawMaterialsData.value = markRaw(raw);
    if (overlay && !activeGameOverlay.value) {
      activeGameOverlay.value = overlay;
    }
    rebuildLocalizedRepository();
  } catch (err: any) {
    dataError.value = formatNativeError(err, 'pixelart.view.loadFailed');
  } finally {
    dataLoading.value = false;
  }
}

function loadSavedStringArray(storageKey: string): string[] {
  try {
    const raw = localStorage.getItem(storageKey);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((v) => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

function loadSavedFilterMode(): FilterMode {
  try {
    return localStorage.getItem(FILTER_MODE_KEY) === 'include' ? 'include' : 'exclude';
  } catch {
    return 'exclude';
  }
}

function loadSavedColorOverrides(): ColorOverrideMap {
  try {
    const raw = localStorage.getItem(COLOR_OVERRIDES_KEY);
    return raw ? normalizeColorOverrides(JSON.parse(raw)) : {};
  } catch {
    return {};
  }
}

/* ==================== 模式与共享筛选选项 ==================== */
const mode = ref<InputMode>('image');
const matchOptions = ref<MatchOptions>({
  filter: 'all',
  includePaint: true,
  algorithm: 'lab',
  topN: DEFAULT_TOP_N,
  includeFalling: false,
  includeSolidTop: false,
  includeUnsafeWalls: false,
  includeSpecial: false,
  filterMode: loadSavedFilterMode(),
  excludedMaterialKeys: loadSavedStringArray(EXCLUDED_MATERIALS_KEY),
  includedMaterialKeys: loadSavedStringArray(INCLUDED_MATERIALS_KEY),
  colorOverrides: loadSavedColorOverrides(),
});

watch(
  () => [
    matchOptions.value.filterMode,
    matchOptions.value.excludedMaterialKeys,
    matchOptions.value.includedMaterialKeys,
    matchOptions.value.colorOverrides,
  ],
  ([fMode, excluded, included, overrides]) => {
    try {
      localStorage.setItem(FILTER_MODE_KEY, fMode === 'include' ? 'include' : 'exclude');
      const exArr = excluded instanceof Set ? Array.from(excluded) : (excluded ?? []);
      const inArr = included instanceof Set ? Array.from(included) : (included ?? []);
      localStorage.setItem(EXCLUDED_MATERIALS_KEY, JSON.stringify(exArr));
      localStorage.setItem(INCLUDED_MATERIALS_KEY, JSON.stringify(inArr));
      localStorage.setItem(COLOR_OVERRIDES_KEY, JSON.stringify(overrides ?? {}));
    } catch {
      // ignore
    }
  },
  { deep: true }
);

/* ==================== 色号输入模式 ==================== */
const colorInput = ref('#4A90E2');
const matchedHex = ref('4A90E2');
const colorError = ref<string | null>(null);
const recentColors = ref<string[]>(loadSavedStringArray(RECENT_COLORS_KEY));

const colorPresets = [
  '4A90E2',
  'E598A3',
  '739CBF',
  'F59E0B',
  '10B981',
  '8B5CF6',
  'EF4444',
  'FFFFFF',
  '1F2937',
];

function recordRecentColor(hex: string) {
  const next = [hex, ...recentColors.value.filter((c) => c !== hex)].slice(0, 10);
  recentColors.value = next;
  try {
    localStorage.setItem(RECENT_COLORS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
}

const pickerColorValue = computed(() => {
  const valid = parseHexColor(colorInput.value) ?? matchedHex.value;
  return `#${valid}`;
});

function onColorInputChange(val: string | number) {
  const text = String(val);
  colorInput.value = text;
  colorError.value = null;
  const parsed = parseHexColor(text);
  if (parsed) {
    matchedHex.value = parsed;
  }
}

function onNativeColorPick(e: Event) {
  const val = (e.target as HTMLInputElement).value.toUpperCase();
  colorInput.value = val;
  colorError.value = null;
  const parsed = parseHexColor(val);
  if (parsed) {
    matchedHex.value = parsed;
    recordRecentColor(parsed);
  }
}

function applyColorMatch() {
  const parsed = parseHexColor(colorInput.value);
  if (!parsed) {
    colorError.value = t('pixelart.view.invalidHexHint');
    return;
  }
  colorError.value = null;
  colorInput.value = `#${parsed}`;
  matchedHex.value = parsed;
  recordRecentColor(parsed);
}

function selectPreset(hex: string) {
  colorInput.value = `#${hex}`;
  colorError.value = null;
  matchedHex.value = hex;
  recordRecentColor(hex);
}

/* ==================== 图片取色 & 全图批量转换 ==================== */
const imageFileInputRef = ref<HTMLInputElement | null>(null);
const sourceCanvas = shallowRef<HTMLCanvasElement | null>(null);
const plan = shallowRef<ImagePlan | null>(null);
const imageLoading = ref(false);
const imageError = ref<string | null>(null);
const isDragOver = ref(false);

const scaleModalOpen = ref(false);
const showOverview = ref(true);
const viewport = ref<Viewport | null>(null);
const picked = ref<CellPick | null>(null);
const resultModalOpen = ref(false);
const hoverCell = ref<{ col: number; row: number } | null>(null);

// 全图批量转换状态（≤30万格时导入后自动开启）
const batchMode = ref(false);
const batchDithering = ref(false);
const batchSkipTransparent = ref(true);
const batchMaxColors = ref<number | null>(null);
const batchDespeckle = ref(false);
const previewLayer = ref<'converted' | 'original'>('converted');

const batchResult = computed<BatchConvertResult | null>(() => {
  if (!batchMode.value || !repository.value || !plan.value) return null;
  return markRaw(
    batchConvertRgba(
      repository.value,
      plan.value.imageData.data,
      plan.value.columns,
      plan.value.rows,
      matchOptions.value,
      {
        dithering: batchDithering.value,
        skipTransparent: batchSkipTransparent.value,
        maxColors: batchMaxColors.value,
        despeckle: batchDespeckle.value,
      }
    )
  );
});

const batchPreviewCanvas = computed<HTMLCanvasElement | null>(() => {
  if (!batchResult.value) return null;
  return markRaw(buildBatchPreviewCanvas(batchResult.value));
});

const activeDisplayCanvas = computed<HTMLCanvasElement | null>(() => {
  if (!plan.value) return null;
  if (batchMode.value && previewLayer.value === 'converted' && batchPreviewCanvas.value) {
    return batchPreviewCanvas.value;
  }
  return plan.value.canvas;
});

function samplePlanCell(curPlan: ImagePlan, col: number, row: number) {
  return sampleCellHexFromRgba(curPlan.imageData.data, curPlan.columns, col, row);
}

const hoverPreview = computed<{
  col: number;
  row: number;
  hex: string;
  transparent: boolean;
  topMatch: MatchCandidate | null;
} | null>(() => {
  if (!hoverCell.value || !plan.value || !matcher.value) return null;
  const { col, row } = hoverCell.value;
  const res = samplePlanCell(plan.value, col, row);
  let topMatch: MatchCandidate | null = null;
  if (batchResult.value) {
    topMatch = batchResult.value.cells[row * plan.value.columns + col] ?? null;
  } else if (!res.transparent) {
    const list = matcher.value.matchCandidates(res.hex, { ...matchOptions.value, topN: 1 });
    topMatch = list[0] ?? null;
  }
  return { col, row, hex: res.hex, transparent: res.transparent, topMatch };
});

const pickedMatch = computed<MatchCandidate | null>(() => {
  if (!picked.value || !plan.value || !matcher.value) return null;
  if (batchResult.value) {
    return batchResult.value.cells[picked.value.row * plan.value.columns + picked.value.col] ?? null;
  }
  if (picked.value.transparent) return null;
  return matcher.value.matchCandidates(picked.value.hex, { ...matchOptions.value, topN: 1 })[0] ?? null;
});

const viewerWrapRef = ref<HTMLDivElement | null>(null);
const viewerCanvasRef = ref<HTMLCanvasElement | null>(null);
const overviewCanvasRef = ref<HTMLCanvasElement | null>(null);
const viewerSize = ref({ width: 0, height: 0 });
const overviewSize = ref({ width: 0, height: 0 });

let resizeObserver: ResizeObserver | null = null;

function triggerImagePicker() {
  imageFileInputRef.value?.click();
}

function onImageFileSelected(e: Event) {
  const target = e.target as HTMLInputElement;
  if (target.files && target.files.length > 0) {
    handleImageFile(target.files[0]);
    target.value = '';
  }
}

function onDropImage(e: DragEvent) {
  isDragOver.value = false;
  const file = e.dataTransfer?.files?.[0];
  if (file) handleImageFile(file);
}

function onPasteImage(e: ClipboardEvent) {
  if (mode.value !== 'image') return;
  const items = e.clipboardData?.items;
  if (!items) return;
  for (const item of items) {
    if (item.type.startsWith('image/')) {
      const file = item.getAsFile();
      if (file) {
        e.preventDefault();
        handleImageFile(file);
        return;
      }
    }
  }
}

async function handleImageFile(file: Blob) {
  imageLoading.value = true;
  imageError.value = null;
  try {
    const decoded = await loadSampledImageCanvas(file);
    sourceCanvas.value = markRaw(decoded);
    picked.value = null;
    resultModalOpen.value = false;
    scaleModalOpen.value = true;
  } catch {
    imageError.value = t('pixelart.view.imageDecodeError');
    showToast(t('pixelart.view.imageReadFailed'));
  } finally {
    imageLoading.value = false;
  }
}

function onScaleConfirm(payload: {
  mode: ScaleMode;
  sampleStyle: SampleStyle;
  columns: number;
  rows: number;
}) {
  if (!sourceCanvas.value) return;
  const nextPlan = buildImagePlan(
    sourceCanvas.value,
    payload.mode,
    payload.columns,
    payload.rows,
    payload.sampleStyle
  );
  plan.value = markRaw(nextPlan);
  const withinBatchLimit = nextPlan.columns * nextPlan.rows <= MAX_BATCH_CELLS;
  batchMode.value = withinBatchLimit;
  if (!withinBatchLimit) {
    showToast(t('pixelart.view.batchLimitToast', { max: MAX_BATCH_CELLS.toLocaleString() }));
  }
  picked.value = null;
  resultModalOpen.value = false;
  scaleModalOpen.value = false;
  nextTick(() => {
    resetViewport();
  });
}

function onScaleClose() {
  scaleModalOpen.value = false;
  if (!plan.value) {
    sourceCanvas.value = null;
  }
}

function resetViewport() {
  if (!plan.value) return;
  const { width, height } = viewerSize.value;
  if (width > 0 && height > 0) {
    viewport.value = fitViewport(plan.value.columns, plan.value.rows, width, height);
  }
}

function zoomBy(factor: number) {
  const curPlan = plan.value;
  const vp = viewport.value;
  const { width: boxW, height: boxH } = viewerSize.value;
  if (!curPlan || !vp || boxW <= 0 || boxH <= 0) return;
  viewport.value = transformViewport(
    vp,
    curPlan.columns,
    curPlan.rows,
    boxW / 2,
    boxH / 2,
    0,
    0,
    factor,
    boxW,
    boxH
  );
}

/* ==================== Canvas 绘制 ==================== */
function drawViewer() {
  const canvas = viewerCanvasRef.value;
  const curPlan = plan.value;
  const dispCanvas = activeDisplayCanvas.value;
  const vp = viewport.value;
  const { width: boxW, height: boxH } = viewerSize.value;
  if (!canvas || !curPlan || !dispCanvas || !vp || boxW <= 0 || boxH <= 0) return;

  const dpr = window.devicePixelRatio || 1;
  const targetW = Math.round(boxW * dpr);
  const targetH = Math.round(boxH * dpr);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const isCharcoal = canvasBackdrop.value === 'charcoal';
  ctx.fillStyle = isCharcoal ? '#3B3331' : '#FFF7F2';
  ctx.fillRect(0, 0, boxW, boxH);

  // scale 为每 1 图格占用的屏幕 CSS 像素数
  const scale = boxW / vp.visibleW;
  const imgX = -vp.originX * scale;
  const imgY = -vp.originY * scale;
  const imgW = curPlan.columns * scale;
  const imgH = curPlan.rows * scale;

  // 在图像区域内绘制低对比暖色棋盘格，衬托透明与浅色像素
  ctx.save();
  ctx.beginPath();
  ctx.rect(imgX, imgY, imgW, imgH);
  ctx.clip();
  const checkerSize = 12;
  const xStart = Math.max(0, Math.floor(imgX / checkerSize) * checkerSize);
  const yStart = Math.max(0, Math.floor(imgY / checkerSize) * checkerSize);
  const xEnd = Math.min(boxW, imgX + imgW);
  const yEnd = Math.min(boxH, imgY + imgH);
  ctx.fillStyle = isCharcoal ? '#463D3B' : '#F3EAE4';
  for (let cy = yStart; cy < yEnd; cy += checkerSize) {
    const rowParity = Math.floor(cy / checkerSize) & 1;
    for (let cx = xStart; cx < xEnd; cx += checkerSize) {
      const colParity = Math.floor(cx / checkerSize) & 1;
      if ((rowParity ^ colParity) === 1) {
        ctx.fillRect(cx, cy, checkerSize, checkerSize);
      }
    }
  }
  ctx.restore();

  ctx.imageSmoothingEnabled = scale < 1;
  ctx.drawImage(dispCanvas, imgX, imgY, imgW, imgH);

  // 图像外缘 1px 暖灰描边
  ctx.strokeStyle = isCharcoal ? '#5A4E4B' : '#D8C8C0';
  ctx.lineWidth = 1;
  ctx.strokeRect(imgX, imgY, imgW, imgH);

  if (scale >= 4) {
    ctx.strokeStyle = isCharcoal ? 'rgba(234, 223, 217, 0.32)' : 'rgba(142, 128, 124, 0.35)';
    ctx.lineWidth = 1 / dpr;
    ctx.beginPath();
    const firstCol = Math.max(0, Math.floor(vp.originX));
    const lastCol = Math.min(curPlan.columns, Math.ceil(vp.originX + vp.visibleW));
    for (let col = firstCol; col <= lastCol; col++) {
      const x = (col - vp.originX) * scale;
      ctx.moveTo(x, 0);
      ctx.lineTo(x, boxH);
    }
    const firstRow = Math.max(0, Math.floor(vp.originY));
    const lastRow = Math.min(curPlan.rows, Math.ceil(vp.originY + vp.visibleH));
    for (let row = firstRow; row <= lastRow; row++) {
      const y = (row - vp.originY) * scale;
      ctx.moveTo(0, y);
      ctx.lineTo(boxW, y);
    }
    ctx.stroke();
  }

  if (hoverCell.value) {
    const hx = (hoverCell.value.col - vp.originX) * scale;
    const hy = (hoverCell.value.row - vp.originY) * scale;
    ctx.strokeStyle = isCharcoal ? 'rgba(255, 247, 242, 0.9)' : '#2F658D';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(hx, hy, scale, scale);
  }

  if (picked.value) {
    const x0 = Math.max(picked.value.col, vp.originX);
    const x1 = Math.min(picked.value.col + 1, vp.originX + vp.visibleW);
    const y0 = Math.max(picked.value.row, vp.originY);
    const y1 = Math.min(picked.value.row + 1, vp.originY + vp.visibleH);
    if (x1 > x0 && y1 > y0) {
      ctx.strokeStyle = '#D9536A';
      ctx.lineWidth = 2;
      ctx.strokeRect(
        (x0 - vp.originX) * scale,
        (y0 - vp.originY) * scale,
        (x1 - x0) * scale,
        (y1 - y0) * scale
      );
    }
  }
}

function drawOverview() {
  const canvas = overviewCanvasRef.value;
  const curPlan = plan.value;
  const dispCanvas = activeDisplayCanvas.value;
  const vp = viewport.value;
  const { width: boxW, height: boxH } = overviewSize.value;
  if (!canvas || !curPlan || !dispCanvas || !vp || boxW <= 0 || boxH <= 0) return;

  const dpr = window.devicePixelRatio || 1;
  const targetW = Math.round(boxW * dpr);
  const targetH = Math.round(boxH * dpr);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const isCharcoal = canvasBackdrop.value === 'charcoal';
  ctx.fillStyle = isCharcoal ? '#3B3331' : '#FFF7F2';
  ctx.fillRect(0, 0, boxW, boxH);

  const box = letterbox(boxW, boxH, curPlan.columns, curPlan.rows);
  if (box.width <= 0 || box.height <= 0) return;

  ctx.fillStyle = isCharcoal ? '#463D3B' : '#EFE7E2';
  ctx.fillRect(box.left, box.top, box.width, box.height);
  ctx.imageSmoothingEnabled = dispCanvas.width > box.width;
  ctx.drawImage(dispCanvas, box.left, box.top, box.width, box.height);

  const sx = box.width / curPlan.columns;
  const sy = box.height / curPlan.rows;
  const vx0 = Math.max(0, vp.originX);
  const vx1 = Math.min(curPlan.columns, vp.originX + vp.visibleW);
  const vy0 = Math.max(0, vp.originY);
  const vy1 = Math.min(curPlan.rows, vp.originY + vp.visibleH);
  if (vx1 > vx0 && vy1 > vy0) {
    ctx.strokeStyle = '#D9536A';
    ctx.lineWidth = 2;
    ctx.strokeRect(
      box.left + vx0 * sx,
      box.top + vy0 * sy,
      (vx1 - vx0) * sx,
      (vy1 - vy0) * sy
    );
  }
}

watch(
  [plan, activeDisplayCanvas, viewport, viewerSize, picked, hoverCell, canvasBackdrop],
  () => drawViewer(),
  { deep: true }
);
watch([plan, activeDisplayCanvas, viewport, overviewSize, showOverview, canvasBackdrop], () => drawOverview(), {
  deep: true,
});

/* ==================== 指针交互 ==================== */
const activePointers = new Map<number, { x: number; y: number }>();
let tapStartPos: { x: number; y: number; pointerId: number; time: number; moved: boolean } | null = null;
let lastMultiTouchAt = 0;
let lastPanMid: { x: number; y: number } | null = null;
let lastPinchDist = 0;

function pointerLocalPos(e: PointerEvent, el: HTMLElement): { x: number; y: number } {
  const rect = el.getBoundingClientRect();
  return { x: e.clientX - rect.left, y: e.clientY - rect.top };
}

function getTwoPointerStats() {
  const pts = Array.from(activePointers.values());
  const a = pts[0];
  const b = pts[1];
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const dist = Math.hypot(a.x - b.x, a.y - b.y);
  return { mid, dist };
}

let removeGhostClickGuard: (() => void) | null = null;

function suppressNextGhostClick() {
  removeGhostClickGuard?.();
  const cleanup = () => {
    window.clearTimeout(timer);
    window.removeEventListener('click', onGhostClick, true);
    window.removeEventListener('pointerdown', onNextPointerDown, true);
    if (removeGhostClickGuard === cleanup) {
      removeGhostClickGuard = null;
    }
  };
  const onGhostClick = (ev: MouseEvent) => {
    ev.preventDefault();
    ev.stopPropagation();
    cleanup();
  };
  // 真实的新一次点击一定会先触发 pointerdown，立即放行以避免影响用户后续点击
  const onNextPointerDown = () => {
    cleanup();
  };
  const timer = window.setTimeout(cleanup, 450);
  window.addEventListener('click', onGhostClick, true);
  window.addEventListener('pointerdown', onNextPointerDown, true);
  removeGhostClickGuard = cleanup;
}

function pickAtCanvasPoint(localX: number, localY: number, isTouchTap = false) {
  const curPlan = plan.value;
  const vp = viewport.value;
  const { width: boxW, height: boxH } = viewerSize.value;
  if (!curPlan || !vp || boxW <= 0 || boxH <= 0) return;

  const gridX = vp.originX + (localX / boxW) * vp.visibleW;
  const gridY = vp.originY + (localY / boxH) * vp.visibleH;
  if (gridX < 0 || gridX >= curPlan.columns || gridY < 0 || gridY >= curPlan.rows) return;

  const col = Math.floor(gridX);
  const row = Math.floor(gridY);
  const res = samplePlanCell(curPlan, col, row);
  const sameCell = picked.value && picked.value.col === col && picked.value.row === row;
  picked.value = { col, row, hex: res.hex, transparent: res.transparent };
  if (sameCell) {
    if (isTouchTap) {
      suppressNextGhostClick();
    }
    resultModalOpen.value = true;
  }
}

function onViewerPointerDown(e: PointerEvent) {
  const el = viewerCanvasRef.value;
  if (!el) return;
  el.setPointerCapture(e.pointerId);
  const pos = pointerLocalPos(e, el);
  activePointers.set(e.pointerId, pos);

  if (activePointers.size === 1) {
    tapStartPos = { x: pos.x, y: pos.y, pointerId: e.pointerId, time: performance.now(), moved: false };
    lastPanMid = pos;
    lastPinchDist = 0;
  } else if (activePointers.size >= 2) {
    tapStartPos = null;
    lastMultiTouchAt = performance.now();
    const stats = getTwoPointerStats();
    lastPanMid = stats.mid;
    lastPinchDist = stats.dist;
  }
}

function onViewerPointerMove(e: PointerEvent) {
  const el = viewerCanvasRef.value;
  const curPlan = plan.value;
  const vp = viewport.value;
  const { width: boxW, height: boxH } = viewerSize.value;
  if (!el || !curPlan || !vp || boxW <= 0 || boxH <= 0) return;

  const pos = pointerLocalPos(e, el);

  if (activePointers.size === 0) {
    const gridX = vp.originX + (pos.x / boxW) * vp.visibleW;
    const gridY = vp.originY + (pos.y / boxH) * vp.visibleH;
    if (gridX >= 0 && gridX < curPlan.columns && gridY >= 0 && gridY < curPlan.rows) {
      hoverCell.value = {
        col: Math.max(0, Math.min(curPlan.columns - 1, Math.floor(gridX))),
        row: Math.max(0, Math.min(curPlan.rows - 1, Math.floor(gridY))),
      };
    } else {
      hoverCell.value = null;
    }
  }

  if (!activePointers.has(e.pointerId)) return;
  activePointers.set(e.pointerId, pos);

  if (tapStartPos && tapStartPos.pointerId === e.pointerId) {
    if (Math.hypot(pos.x - tapStartPos.x, pos.y - tapStartPos.y) >= 4) {
      tapStartPos.moved = true;
    }
  }

  if (activePointers.size >= 2) {
    lastMultiTouchAt = performance.now();
    const { mid, dist } = getTwoPointerStats();
    const panX = lastPanMid ? mid.x - lastPanMid.x : 0;
    const panY = lastPanMid ? mid.y - lastPanMid.y : 0;
    const zoom = lastPinchDist > 4 && dist > 4 ? dist / lastPinchDist : 1;
    viewport.value = transformViewport(
      vp,
      curPlan.columns,
      curPlan.rows,
      mid.x,
      mid.y,
      panX,
      panY,
      zoom,
      boxW,
      boxH
    );
    lastPanMid = mid;
    lastPinchDist = dist;
    return;
  }

  if (lastPanMid) {
    const panX = pos.x - lastPanMid.x;
    const panY = pos.y - lastPanMid.y;
    viewport.value = transformViewport(
      vp,
      curPlan.columns,
      curPlan.rows,
      pos.x,
      pos.y,
      panX,
      panY,
      1,
      boxW,
      boxH
    );
    lastPanMid = pos;
  }
}

function onViewerPointerUp(e: PointerEvent) {
  const el = viewerCanvasRef.value;
  if (el && el.hasPointerCapture(e.pointerId)) {
    el.releasePointerCapture(e.pointerId);
  }
  const pos = el ? pointerLocalPos(e, el) : null;
  const now = performance.now();

  if (
    e.type !== 'pointercancel' &&
    tapStartPos &&
    tapStartPos.pointerId === e.pointerId &&
    !tapStartPos.moved &&
    pos &&
    e.button === 0 &&
    now - tapStartPos.time < 250 &&
    now - lastMultiTouchAt > 200
  ) {
    const moved = Math.hypot(pos.x - tapStartPos.x, pos.y - tapStartPos.y);
    if (moved < 4) {
      pickAtCanvasPoint(pos.x, pos.y, e.pointerType !== 'mouse');
    }
  }

  activePointers.delete(e.pointerId);
  if (activePointers.size === 1) {
    const remaining = Array.from(activePointers.values())[0];
    lastPanMid = remaining;
    lastPinchDist = 0;
  } else {
    lastPanMid = null;
    lastPinchDist = 0;
    tapStartPos = null;
  }
}

function onViewerPointerLeave() {
  hoverCell.value = null;
}

function onViewerWheel(e: WheelEvent) {
  const el = viewerCanvasRef.value;
  const curPlan = plan.value;
  const vp = viewport.value;
  const { width: boxW, height: boxH } = viewerSize.value;
  if (!el || !curPlan || !vp || boxW <= 0 || boxH <= 0) return;

  const rect = el.getBoundingClientRect();
  const cx = e.clientX - rect.left;
  const cy = e.clientY - rect.top;
  const zoom = Math.exp(-e.deltaY * 0.0015);
  viewport.value = transformViewport(
    vp,
    curPlan.columns,
    curPlan.rows,
    cx,
    cy,
    0,
    0,
    zoom,
    boxW,
    boxH
  );
}

/* ==================== 预览图缩略跳转 ==================== */
let overviewDragging = false;

function jumpFromOverview(e: PointerEvent) {
  const el = overviewCanvasRef.value;
  const curPlan = plan.value;
  const vp = viewport.value;
  const { width: boxW, height: boxH } = overviewSize.value;
  if (!el || !curPlan || !vp || boxW <= 0 || boxH <= 0) return;

  const box = letterbox(boxW, boxH, curPlan.columns, curPlan.rows);
  if (box.width <= 0 || box.height <= 0) return;

  const pos = pointerLocalPos(e, el);
  const cx = Math.max(
    0,
    Math.min(curPlan.columns, ((pos.x - box.left) / box.width) * curPlan.columns)
  );
  const cy = Math.max(
    0,
    Math.min(curPlan.rows, ((pos.y - box.top) / box.height) * curPlan.rows)
  );
  viewport.value = clampViewport(
    {
      originX: cx - vp.visibleW / 2,
      originY: cy - vp.visibleH / 2,
      visibleW: vp.visibleW,
      visibleH: vp.visibleH,
    },
    curPlan.columns,
    curPlan.rows
  );
}

function onOverviewPointerDown(e: PointerEvent) {
  const el = overviewCanvasRef.value;
  if (!el) return;
  el.setPointerCapture(e.pointerId);
  overviewDragging = true;
  jumpFromOverview(e);
}

function onOverviewPointerMove(e: PointerEvent) {
  if (!overviewDragging) return;
  jumpFromOverview(e);
}

function onOverviewPointerUp(e: PointerEvent) {
  const el = overviewCanvasRef.value;
  if (el && el.hasPointerCapture(e.pointerId)) {
    el.releasePointerCapture(e.pointerId);
  }
  overviewDragging = false;
}

/* ==================== 容器尺寸监听 ==================== */
function observeCanvases() {
  if (resizeObserver) resizeObserver.disconnect();
  resizeObserver = new ResizeObserver(() => {
    if (viewerWrapRef.value) {
      const rect = viewerWrapRef.value.getBoundingClientRect();
      const prevW = viewerSize.value.width;
      const prevH = viewerSize.value.height;
      viewerSize.value = { width: rect.width, height: rect.height };
      if (plan.value && rect.width > 0 && rect.height > 0 && (prevW === 0 || prevH === 0 || !viewport.value)) {
        viewport.value = fitViewport(
          plan.value.columns,
          plan.value.rows,
          rect.width,
          rect.height
        );
      }
    }
    if (overviewCanvasRef.value) {
      const rect = overviewCanvasRef.value.getBoundingClientRect();
      overviewSize.value = { width: rect.width, height: rect.height };
    }
  });
  if (viewerWrapRef.value) resizeObserver.observe(viewerWrapRef.value);
  if (overviewCanvasRef.value) resizeObserver.observe(overviewCanvasRef.value);
}

watch([plan, showOverview, mode, batchMode], () => {
  nextTick(() => {
    observeCanvases();
    drawViewer();
    drawOverview();
  });
});

onMounted(() => {
  loadMaterials();
  window.addEventListener('paste', onPasteImage);
  nextTick(() => observeCanvases());
});

onUnmounted(() => {
  removeGhostClickGuard?.();
  window.removeEventListener('paste', onPasteImage);
  if (resizeObserver) resizeObserver.disconnect();
});
</script>

<template>
  <div class="flex flex-col gap-3 md:gap-4 flex-1">
    <!-- 顶部二级导航栏 -->
    <div class="flex flex-col gap-2">
      <nav class="bg-white border border-[#EADFD9] rounded-xl p-1.5 grid grid-cols-2 gap-1.5 shadow-2xs select-none">
        <button
          type="button"
          :class="[
            'flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs whitespace-nowrap transition-all duration-150 cursor-pointer border',
            mode === 'image'
              ? 'bg-[#EEF4F9] text-[#2F658D] border-[#C4D6E5] font-bold shadow-2xs'
              : 'text-[#4A3F3D] font-semibold border-transparent hover:bg-[#EFE7E2]/70'
          ]"
          @click="mode = 'image'"
        >
          <span :style="getItemSpriteStyle(149, 16)"></span>
          <span>{{ t('pixelart.view.modeImage') }}</span>
        </button>

        <button
          type="button"
          :class="[
            'flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs whitespace-nowrap transition-all duration-150 cursor-pointer border',
            mode === 'color'
              ? 'bg-[#EEF4F9] text-[#2F658D] border-[#C4D6E5] font-bold shadow-2xs'
              : 'text-[#4A3F3D] font-semibold border-transparent hover:bg-[#EFE7E2]/70'
          ]"
          @click="mode = 'color'"
        >
          <span :style="getItemSpriteStyle(1073, 16)"></span>
          <span>{{ t('pixelart.view.modeColor') }}</span>
        </button>
      </nav>
    </div>

    <!-- 材料库加载 / 失败状态 -->
    <Card v-if="dataLoading" class="border-[#EADFD9]">
      <CardContent class="py-12 flex flex-col items-center justify-center gap-3 text-xs text-[#8E807C]">
        <div class="w-7 h-7 border-2 border-[#EADFD9] border-t-[#739CBF] rounded-full animate-spin"></div>
        <span>{{ t('pixelart.view.loadingMaterials') }}</span>
      </CardContent>
    </Card>

    <Card v-else-if="dataError || !matcher" class="border-[#EADFD9]">
      <CardContent class="py-10 flex flex-col items-center justify-center gap-3 text-xs">
        <p class="text-rose-700 font-semibold">{{ t('pixelart.view.loadFailedWithError', { error: dataError }) }}</p>
        <Button
          size="sm"
          class="bg-[#739CBF] hover:bg-[#5f87a8] text-white text-xs h-8 px-4"
          @click="loadMaterials"
        >
          {{ t('pixelart.view.retryLoad') }}
        </Button>
      </CardContent>
    </Card>

    <!-- 模式一：色号输入 -->
    <div v-else-if="mode === 'color'" class="grid grid-cols-1 md:grid-cols-[320px_1fr] gap-4 items-start">
      <Card class="border-[#EADFD9]">
        <CardContent class="p-4 flex flex-col gap-3.5">
          <div class="flex items-center gap-2">
            <span :style="getItemSpriteStyle(1071, 18)"></span>
            <h2 class="text-sm font-bold text-[#4A3F3D]">{{ t('pixelart.view.targetColorHeading') }}</h2>
          </div>

          <div class="flex items-center gap-2">
            <label
              class="relative w-10 h-10 rounded-lg border-2 border-white ring-1 ring-[#EADFD9] shadow-xs shrink-0 cursor-pointer overflow-hidden"
              :style="{ backgroundColor: pickerColorValue }"
              :title="t('pixelart.view.openColorPicker')"
            >
              <input
                type="color"
                :value="pickerColorValue"
                class="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
                @input="onNativeColorPick"
              />
            </label>

            <Input
              :model-value="colorInput"
              placeholder="#4A90E2"
              class="bg-[#FFF7F2] border-[#EADFD9] font-mono text-sm h-10 uppercase"
              @update:model-value="onColorInputChange"
              @keyup.enter="applyColorMatch"
            />

            <Button
              variant="default"
              size="sm"
              class="h-10 px-3.5 text-xs font-bold bg-[#739CBF] hover:bg-[#5f87a8] text-white shrink-0"
              @click="applyColorMatch"
            >
              {{ t('pixelart.view.matchAction') }}
            </Button>
          </div>

          <p v-if="colorError" class="text-xs text-[#B84A5A] font-medium">
            {{ colorError }}
          </p>

          <div v-if="recentColors.length > 0" class="flex flex-col gap-1.5 pt-1 border-t border-[#EADFD9]/70">
            <span class="text-[11px] font-semibold text-[#8E807C]">{{ t('pixelart.view.recentColors') }}</span>
            <div class="flex items-center gap-1.5 flex-wrap">
              <button
                v-for="hex in recentColors"
                :key="hex"
                type="button"
                class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-[#FFF7F2] border border-[#EADFD9] hover:bg-[#F9D6DB]/40 text-[11px] font-mono text-[#4A3F3D] cursor-pointer"
                @click="selectPreset(hex)"
              >
                <span class="w-3 h-3 rounded-sm border border-[#EADFD9]" :style="{ backgroundColor: `#${hex}` }"></span>
                <span>#{{ hex }}</span>
              </button>
            </div>
          </div>

          <div class="flex flex-col gap-1.5 pt-1 border-t border-[#EADFD9]/70">
            <span class="text-[11px] font-semibold text-[#8E807C]">{{ t('pixelart.view.sampleColors') }}</span>
            <div class="flex items-center gap-1.5 flex-wrap">
              <button
                v-for="hex in colorPresets"
                :key="hex"
                type="button"
                class="w-6 h-6 rounded-lg border border-[#EADFD9] shadow-2xs hover:scale-110 transition-transform cursor-pointer"
                :style="{ backgroundColor: `#${hex}` }"
                :title="`#${hex}`"
                @click="selectPreset(hex)"
              ></button>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card class="border-[#EADFD9]">
        <CardContent class="p-4">
          <PixelArtResultPanel
            :matcher="matcher"
            :target-hex="matchedHex"
            :options="matchOptions"
            :tag-counts="repository?.tagCounts"
            max-list-height-class="max-h-[540px]"
            @update:options="matchOptions = $event"
          />
        </CardContent>
      </Card>
    </div>

    <!-- 模式二：图片取色 & 全图批量转换 -->
    <div v-else class="flex flex-col gap-3 flex-1">
      <input
        ref="imageFileInputRef"
        type="file"
        accept="image/*"
        class="hidden"
        @change="onImageFileSelected"
      />

      <Card v-if="!plan" class="border-[#EADFD9]">
        <CardContent class="p-5 md:p-8 flex flex-col items-center gap-4">
          <div
            :class="[
              'w-full max-w-xl border-2 border-dashed rounded-2xl p-8 text-center flex flex-col items-center gap-2.5 cursor-pointer transition-colors',
              isDragOver
                ? 'border-[#739CBF] bg-[#F9D6DB]/50'
                : 'border-[#739CBF]/60 bg-[#FFF7F2] hover:bg-[#F9D6DB]/35'
            ]"
            @click="triggerImagePicker"
            @dragover.prevent="isDragOver = true"
            @dragleave="isDragOver = false"
            @drop.prevent="onDropImage"
          >
            <div class="w-12 h-12 rounded-xl bg-[#F9D6DB]/35 border border-[#E598A3]/50 flex items-center justify-center shadow-2xs">
              <div
                v-if="!imageLoading"
                :style="getItemSpriteStyle(1071, 32)"
              ></div>
              <div v-else class="w-5 h-5 border-2 border-[#EADFD9] border-t-[#739CBF] rounded-full animate-spin"></div>
            </div>
            <div class="text-sm font-bold text-[#739CBF]">
              {{ imageLoading ? t('pixelart.view.decodingImage') : t('pixelart.view.uploadPrompt') }}
            </div>
            <p class="text-xs text-[#8E807C]">
              {{ t('pixelart.view.uploadSubtitle') }}
            </p>
          </div>

          <p v-if="imageError" class="text-xs text-rose-600 font-medium">
            {{ imageError }}
          </p>
        </CardContent>
      </Card>

      <template v-else>
        <!-- 工具条：尺寸/换图 + 交互提示 + 缩略图 -->
        <Card class="border-[#EADFD9]">
          <CardContent class="p-2.5 sm:p-3 flex items-center justify-between gap-2 flex-wrap">
            <div class="flex items-center gap-1.5 flex-wrap">
              <Button
                variant="outline"
                size="sm"
                class="h-8 text-xs font-semibold border-[#EADFD9] text-[#4A3F3D] hover:bg-[#F9D6DB]/40 px-2.5 gap-1.5"
                @click="scaleModalOpen = true"
              >
                <SlidersHorizontal class="w-3.5 h-3.5 text-[#739CBF]" />
                <span>{{ t('pixelart.view.gridSizeButton', { cols: plan.columns, rows: plan.rows }) }}</span>
              </Button>

              <Button
                variant="outline"
                size="sm"
                class="h-8 text-xs font-semibold border-[#EADFD9] text-[#4A3F3D] hover:bg-[#F9D6DB]/40 px-2.5 gap-1.5"
                @click="triggerImagePicker"
              >
                <ImagePlus class="w-3.5 h-3.5 text-[#739CBF]" />
                <span>{{ t('pixelart.view.changeImage') }}</span>
              </Button>

              <span
                v-if="!batchMode"
                class="text-[11px] px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-700 font-medium"
              >
                {{ t('pixelart.view.batchLimitBadge', { max: MAX_BATCH_CELLS.toLocaleString() }) }}
              </span>
            </div>

            <Button
              variant="outline"
              size="sm"
              :class="[
                'h-8 text-xs font-semibold px-2.5 gap-1.5',
                showOverview
                  ? 'border-[#EADFD9] bg-[#FFF7F2] text-[#4A3F3D] hover:bg-[#EFE7E2]/70'
                  : 'border-[#EADFD9] bg-white text-[#8E807C] hover:bg-[#EFE7E2]/70'
              ]"
              @click="showOverview = !showOverview"
            >
              <Eye v-if="showOverview" class="w-3.5 h-3.5" />
              <EyeOff v-else class="w-3.5 h-3.5" />
              <span>{{ t('pixelart.view.minimap') }}</span>
            </Button>
          </CardContent>
        </Card>

        <!-- 工作区：全图转换模式下桌面端左右并排，无需上下滚动对比 -->
        <div
          :class="[
            'flex flex-col gap-3',
            batchMode ? 'lg:grid lg:grid-cols-[1fr_410px] lg:gap-4 lg:items-start' : ''
          ]"
        >
          <div :class="['flex flex-col gap-3 min-w-0', batchMode ? 'lg:sticky lg:top-20' : '']">
            <!-- 画布查看器 + 右侧缩略定位面板 -->
            <div
              :class="[
                'rounded-2xl border border-[#EADFD9] overflow-hidden shadow-sm flex h-[54vh] min-h-[320px] max-h-[640px] transition-colors',
                canvasBackdrop === 'paper' ? 'bg-[#FFF7F2]' : 'bg-[#3B3331]'
              ]"
              @dragover.prevent="isDragOver = true"
              @dragleave="isDragOver = false"
              @drop.prevent="onDropImage"
            >
              <div ref="viewerWrapRef" class="relative flex-1 min-w-0 h-full">
                <canvas
                  ref="viewerCanvasRef"
                  class="w-full h-full block touch-none select-none cursor-grab active:cursor-grabbing"
                  @pointerdown="onViewerPointerDown"
                  @pointermove="onViewerPointerMove"
                  @pointerup="onViewerPointerUp"
                  @pointercancel="onViewerPointerUp"
                  @pointerleave="onViewerPointerLeave"
                  @wheel.prevent="onViewerWheel"
                  @contextmenu.prevent
                ></canvas>

                <!-- 顶部右侧浮动图层对比切换（暖米白磨砂） -->
                <div
                  v-if="batchMode"
                  class="absolute top-2.5 right-2.5 flex items-center bg-[#FFF7F2]/90 backdrop-blur-md border border-[#EADFD9] rounded-xl p-0.5 gap-0.5 text-[11px] shadow-sm"
                >
                  <button
                    type="button"
                    :class="[
                      'px-2.5 py-1 rounded-lg transition-all cursor-pointer select-none border',
                      previewLayer === 'converted'
                        ? 'bg-[#EEF4F9] text-[#2F658D] border-[#C4D6E5] font-bold'
                        : 'text-[#4A3F3D] font-semibold border-transparent hover:bg-[#EFE7E2]'
                    ]"
                    @click="previewLayer = 'converted'"
                  >
                    {{ t('pixelart.view.layerConverted') }}
                  </button>
                  <button
                    type="button"
                    :class="[
                      'px-2.5 py-1 rounded-lg transition-all cursor-pointer select-none border',
                      previewLayer === 'original'
                        ? 'bg-[#EEF4F9] text-[#2F658D] border-[#C4D6E5] font-bold'
                        : 'text-[#4A3F3D] font-semibold border-transparent hover:bg-[#EFE7E2]'
                    ]"
                    @click="previewLayer = 'original'"
                  >
                    {{ t('pixelart.view.layerOriginal') }}
                  </button>
                </div>

                <!-- 底部右侧浮动缩放与底色控制（暖米白磨砂） -->
                <div class="absolute bottom-2.5 right-2.5 flex items-center bg-[#FFF7F2]/90 backdrop-blur-md border border-[#EADFD9] rounded-xl p-0.5 gap-0.5 text-[#4A3F3D] shadow-sm">
                  <button
                    type="button"
                    class="px-2 py-1 rounded-lg hover:bg-[#F9D6DB]/45 transition-colors cursor-pointer inline-flex items-center gap-1 text-[11px] font-semibold"
                    :title="canvasBackdrop === 'paper' ? t('pixelart.view.backdropToCharcoalTitle') : t('pixelart.view.backdropToPaperTitle')"
                    @click="canvasBackdrop = canvasBackdrop === 'paper' ? 'charcoal' : 'paper'"
                  >
                    <Moon v-if="canvasBackdrop === 'paper'" class="w-3.5 h-3.5 text-[#739CBF]" />
                    <Sun v-else class="w-3.5 h-3.5 text-[#E598A3]" />
                    <span class="hidden sm:inline">{{ canvasBackdrop === 'paper' ? t('pixelart.view.backdropPaper') : t('pixelart.view.backdropCharcoal') }}</span>
                  </button>
                  <span class="w-px h-4 bg-[#EADFD9] mx-0.5"></span>
                  <button
                    type="button"
                    class="p-1.5 rounded-lg hover:bg-[#EFE7E2] transition-colors cursor-pointer"
                    :title="t('pixelart.view.zoomIn')"
                    @click="zoomBy(1.4)"
                  >
                    <ZoomIn class="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    class="p-1.5 rounded-lg hover:bg-[#EFE7E2] transition-colors cursor-pointer"
                    :title="t('pixelart.view.zoomOut')"
                    @click="zoomBy(1 / 1.4)"
                  >
                    <ZoomOut class="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    class="p-1.5 rounded-lg hover:bg-[#EFE7E2] transition-colors cursor-pointer"
                    :title="t('pixelart.view.fitToView')"
                    @click="resetViewport"
                  >
                    <RotateCcw class="w-3.5 h-3.5" />
                  </button>
                </div>

                <!-- 桌面悬停 HUD -->
                <div
                  v-if="hoverPreview"
                  class="hidden sm:flex items-center gap-2 absolute bottom-2.5 left-2.5 bg-[#FFF7F2]/95 backdrop-blur-md border border-[#EADFD9] rounded-xl px-2.5 py-1.5 shadow-sm pointer-events-none text-xs text-[#4A3F3D]"
                >
                  <span
                    class="w-4 h-4 rounded-md border border-[#EADFD9] shrink-0"
                    :style="{ backgroundColor: `#${hoverPreview.hex}` }"
                  ></span>
                  <span class="font-mono font-semibold">
                    ({{ hoverPreview.col }}, {{ hoverPreview.row }}) #{{ hoverPreview.hex }}
                  </span>
                  <template v-if="hoverPreview.topMatch">
                    <span class="text-[#EADFD9]">|</span>
                    <span :style="getItemSpriteStyle(hoverPreview.topMatch.material.itemId, 16)"></span>
                    <span class="font-bold">{{ hoverPreview.topMatch.material.name }}</span>
                    <span v-if="hoverPreview.topMatch.paintId > 0" class="text-[#2F658D] font-medium">
                      · {{ hoverPreview.topMatch.paintName }}
                    </span>
                  </template>
                </div>
              </div>

              <div
                v-if="showOverview"
                :class="[
                  'w-24 sm:w-32 md:w-36 shrink-0 h-full border-l transition-colors',
                  canvasBackdrop === 'paper' ? 'border-[#EADFD9] bg-[#FFF7F2]' : 'border-[#5A4E4B] bg-[#3B3331]'
                ]"
              >
                <canvas
                  ref="overviewCanvasRef"
                  class="w-full h-full block touch-none select-none cursor-pointer"
                  @pointerdown="onOverviewPointerDown"
                  @pointermove="onOverviewPointerMove"
                  @pointerup="onOverviewPointerUp"
                  @pointercancel="onOverviewPointerUp"
                ></canvas>
              </div>
            </div>

            <!-- 底部当前选中图格状态条 -->
            <div
              v-if="picked"
              class="bg-white border border-[#EADFD9] rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 flex-wrap text-xs"
            >
              <div class="flex items-center gap-2 flex-wrap min-w-0">
                <div
                  class="w-6 h-6 rounded-lg border border-[#EADFD9] shrink-0"
                  :style="{ backgroundColor: `#${picked.hex}` }"
                ></div>
                <span class="font-bold text-[#4A3F3D]">
                  ({{ picked.col }}, {{ picked.row }})
                </span>
                <span class="font-mono text-[#2F658D] font-semibold">#{{ picked.hex }}</span>
                <template v-if="pickedMatch">
                  <span class="text-[#EADFD9]">|</span>
                  <span :style="getItemSpriteStyle(pickedMatch.material.itemId, 16)"></span>
                  <span class="font-bold text-[#4A3F3D]">{{ pickedMatch.material.name }}</span>
                  <span v-if="pickedMatch.paintId > 0" class="text-[#2F658D] font-medium">
                    · {{ pickedMatch.paintName }}
                  </span>
                </template>
                <span
                  v-if="matchOptions.colorOverrides?.[picked.hex]"
                  class="px-1.5 py-0.5 rounded bg-[#EEF4F9] text-[#2F658D] border border-[#C4D6E5] text-[10px] font-semibold"
                >
                  {{ t('pixelart.view.overrideLockedBadge') }}
                </span>
              </div>
              <div class="flex items-center gap-1.5 shrink-0">
                <Button
                  variant="default"
                  size="sm"
                  class="h-7 text-xs font-semibold bg-[#739CBF] hover:bg-[#5f87a8] text-white px-3"
                  @click="resultModalOpen = true"
                >
                  {{ t('pixelart.view.viewTopCandidates') }}
                </Button>
                <button
                  type="button"
                  class="p-1 rounded-lg text-[#8E807C] hover:text-[#4A3F3D] hover:bg-[#EFE7E2] cursor-pointer"
                  :title="t('pixelart.view.deselect')"
                  @click="picked = null"
                >
                  <X class="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          <!-- 全图批量转换 & 材料清单面板 -->
          <PixelArtBatchPanel
            v-if="batchMode && batchResult && repository"
            :result="batchResult"
            :preview-canvas="batchPreviewCanvas"
            :options="matchOptions"
            :repository="repository"
            :tag-counts="repository.tagCounts"
            :dithering="batchDithering"
            :skip-transparent="batchSkipTransparent"
            :max-colors="batchMaxColors"
            :despeckle="batchDespeckle"
            @update:options="matchOptions = $event"
            @update:dithering="batchDithering = $event"
            @update:skip-transparent="batchSkipTransparent = $event"
            @update:max-colors="batchMaxColors = $event"
            @update:despeckle="batchDespeckle = $event"
          />
        </div>
      </template>
    </div>

    <!-- 尺寸设置弹窗 -->
    <PixelArtScaleModal
      v-if="sourceCanvas"
      :open="scaleModalOpen"
      :source-canvas="sourceCanvas"
      :source-width="sourceCanvas.width"
      :source-height="sourceCanvas.height"
      :initial-mode="plan?.mode"
      :initial-sample-style="plan?.sampleStyle"
      :initial-columns="plan?.columns"
      :initial-rows="plan?.rows"
      @close="onScaleClose"
      @confirm="onScaleConfirm"
    />

    <!-- 点格取色推荐弹窗 -->
    <PixelArtResultModal
      v-if="matcher && picked"
      :open="resultModalOpen"
      :title="t('pixelart.view.cellModalTitle', { col: picked.col, row: picked.row })"
      :target-hex="picked.hex"
      :transparent-hint="picked.transparent"
      :matcher="matcher"
      :options="matchOptions"
      @close="resultModalOpen = false"
      @update:options="matchOptions = $event"
    />
  </div>
</template>
