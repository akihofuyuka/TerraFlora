<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, shallowRef, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  AlertTriangle,
  Download,
  FolderOpen,
  Globe,
  Loader2,
  Maximize2,
  RotateCcw,
  Save,
  Search,
  Stamp,
  ZoomIn,
  ZoomOut,
} from 'lucide-vue-next';
import {
  getDepthLayerKey,
  renderWorldMap,
  type WldMapRenderResult,
} from '@/core/wldMapRenderer';
import { formatNativeError } from '@/i18n/nativeErrors';
import { getWldVersionLimits } from '@/core/wldConvert';
import type { BatchConvertResult } from '@/core/pixelArt';
import {
  filterContainersAfterStamp,
  findEmptySpotInTilesSection,
  inspectStampOverlaps,
  stampPixelArtIntoTilesSection,
  WORLD_PLAYABLE_BORDER,
} from '@/core/wldStamp';
import WldMapWorker from '@/core/wldMapWorker?worker&inline';
import type {
  WldMapWorkerRenderRequest,
  WldMapWorkerRenderResponse,
  WldMapWorkerResponse,
} from '@/core/wldMapWorker';
import {
  applyWorldTileEditWithUndo,
  ensureWorldMapPalette,
  exportWldFile,
  loadWldFile,
  saveWldToDisk,
  setActiveTool,
  showToast,
  store,
  undoWorldTileEdit,
} from '@/store';
import {
  getCachedWorldMap,
  setCachedWorldMap,
} from '@/components/world/worldMapCache';
import { getStorageAdapter, hasNativeLibrary, hasNativeWriteBack, pickSaveFile } from '@/platform/saveStorage';
import AppModal from '@/components/ui/AppModal.vue';
import { Button } from '@/components/ui/button';

const props = defineProps<{
  open: boolean;
  result: BatchConvertResult;
  previewCanvas: HTMLCanvasElement | null;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
}>();

const { t } = useI18n();

const adapter = getStorageAdapter();
const nativeLibrary = hasNativeLibrary();
const nativeWriteBack = hasNativeWriteBack();

const worldFile = computed(() => store.worldFile);
const worldData = computed(() => store.worldData);
const worldProps = computed(() => store.worldData?.props ?? null);
const canStampWorld = computed(
  () => Boolean(worldFile.value && worldData.value?.canEditProperties && worldProps.value)
);

const worldWidth = computed(() => worldData.value?.maxTilesX ?? worldProps.value?.maxTilesX ?? 0);
const worldHeight = computed(() => worldData.value?.maxTilesY ?? worldProps.value?.maxTilesY ?? 0);
const artCols = computed(() => props.result.columns);
const artRows = computed(() => props.result.rows);
const fitsInWorld = computed(
  () => worldWidth.value >= artCols.value && worldHeight.value >= artRows.value
);
const supportsFullbright = computed(() => (worldData.value?.version ?? 0) >= 269);

const originX = ref(0);
const originY = ref(0);

const clearWallsAndLiquids = ref(true);
const clearTransparent = ref(false);
const fullbright = ref(false);
const removeContainers = ref(true);

const stamping = ref(false);
const isRendering = ref(false);
const renderError = ref<string | null>(null);
const justStamped = ref(false);
const emptySpotNotFound = ref(false);
const fileInputRef = ref<HTMLInputElement | null>(null);

const canvasWrapRef = ref<HTMLDivElement | null>(null);
const canvasRef = ref<HTMLCanvasElement | null>(null);
const offscreenCanvas = shallowRef<HTMLCanvasElement | null>(null);
const sec1BytesRef = shallowRef<Uint8Array | null>(null);

const view = ref({ x: 0, y: 0, scale: 0.15 });
const fitScale = ref(0.15);

let rafId = 0;
let resizeObserver: ResizeObserver | null = null;
let renderToken = 0;
let activeWorker: Worker | null = null;

let dragging = false;
let dragMoved = false;
let dragStartX = 0;
let dragStartY = 0;
let dragViewX = 0;
let dragViewY = 0;
let pinchDist = 0;
let pinchCenterX = 0;
let pinchCenterY = 0;

function stopWorker() {
  if (activeWorker) {
    activeWorker.terminate();
    activeWorker = null;
  }
}

function clampOrigin(nx: number, ny: number) {
  const maxX = Math.max(0, worldWidth.value - artCols.value);
  const maxY = Math.max(0, worldHeight.value - artRows.value);
  originX.value = Math.max(0, Math.min(maxX, Math.round(nx)));
  originY.value = Math.max(0, Math.min(maxY, Math.round(ny)));
  emptySpotNotFound.value = false;
  scheduleDraw();
}

function autoFindEmptySpot(options: { notify?: boolean; fallbackToSpawn?: boolean } = {}) {
  const w = worldData.value;
  const p = worldProps.value;
  const sec1 = store.worldModifiedTiles ?? sec1BytesRef.value;
  if (!w || !p || !sec1) return;

  const found = findEmptySpotInTilesSection(
    sec1,
    w.rawTileFrameImportant,
    worldWidth.value,
    worldHeight.value,
    artCols.value,
    artRows.value,
    {
      preferX: p.spawnX,
      surfaceLayer: p.surfaceLayer,
      preferredMargin: 2,
    }
  );

  if (found) {
    clampOrigin(found.x, found.y);
    centerOnStamp();
    if (options.notify) {
      const layer = t(
        `pixelart.stamp.depth.${getDepthLayerKey(
          found.y + Math.floor(artRows.value / 2),
          worldHeight.value,
          p.surfaceLayer,
          p.rockLayer
        )}`
      );
      showToast(
        layer
          ? t('pixelart.stamp.toasts.emptySpotFoundWithLayer', { x: found.x, y: found.y, layer })
          : t('pixelart.stamp.toasts.emptySpotFound', { x: found.x, y: found.y })
      );
    }
    return;
  }

  if (options.fallbackToSpawn) {
    const targetX = p.spawnX - Math.floor(artCols.value / 2);
    const targetY = Math.max(WORLD_PLAYABLE_BORDER + 8, p.spawnY - artRows.value - 24);
    clampOrigin(targetX, targetY);
    centerOnStamp();
  }
  emptySpotNotFound.value = true;
  if (options.notify) {
    showToast(
      t('pixelart.stamp.toasts.emptySpotNotFound', { cols: artCols.value, rows: artRows.value }),
      3200
    );
  }
}

const targetVersionLimits = computed(() => {
  const w = worldData.value;
  if (!w) return { maxTileId: 65535, maxWallId: 65535 };
  const limits = getWldVersionLimits(store.worldTargetVersion || w.version, store.worldTargetEdition);
  return {
    maxTileId: limits.tileCount - 1,
    maxWallId: limits.wallCount - 1,
  };
});

const overlapReport = computed(() => {
  const w = worldData.value;
  if (!w || !canStampWorld.value) return null;
  return inspectStampOverlaps(
    props.result.cells,
    artCols.value,
    artRows.value,
    originX.value,
    originY.value,
    worldWidth.value,
    worldHeight.value,
    w.rawTileFrameImportant,
    w.chests?.chests ?? [],
    w.signs ?? [],
    {
      clearTransparent: clearTransparent.value,
      maxTileId: targetVersionLimits.value.maxTileId,
      maxWallId: targetVersionLimits.value.maxWallId,
    }
  );
});

const centerDepthLabel = computed(() => {
  const p = worldProps.value;
  if (!p || worldHeight.value <= 0) return '';
  const cy = originY.value + Math.floor(artRows.value / 2);
  return t(`pixelart.stamp.depth.${getDepthLayerKey(cy, worldHeight.value, p.surfaceLayer, p.rockLayer)}`);
});

const hasPixelArtUndo = computed(() => store.worldTileUndo?.kind === 'pixelart');

function scheduleDraw() {
  if (rafId) return;
  rafId = requestAnimationFrame(() => {
    rafId = 0;
    drawViewport();
  });
}

function fitToView() {
  const wrap = canvasWrapRef.value;
  if (!wrap || worldWidth.value <= 0 || worldHeight.value <= 0) return;
  const cw = Math.max(200, wrap.clientWidth);
  const ch = Math.max(200, wrap.clientHeight);
  const scale = Math.min((cw - 16) / worldWidth.value, (ch - 16) / worldHeight.value);
  fitScale.value = scale;
  view.value = {
    scale,
    x: (cw - worldWidth.value * scale) / 2,
    y: (ch - worldHeight.value * scale) / 2,
  };
  scheduleDraw();
}

function centerOnStamp() {
  const wrap = canvasWrapRef.value;
  if (!wrap || worldWidth.value <= 0 || worldHeight.value <= 0) return;
  const cw = Math.max(200, wrap.clientWidth);
  const ch = Math.max(200, wrap.clientHeight);
  const targetScale = Math.min(
    6,
    Math.max(
      fitScale.value,
      Math.min((cw * 0.55) / Math.max(40, artCols.value), (ch * 0.55) / Math.max(40, artRows.value))
    )
  );
  const cx = originX.value + artCols.value / 2;
  const cy = originY.value + artRows.value / 2;
  view.value = {
    scale: targetScale,
    x: cw / 2 - cx * targetScale,
    y: ch / 2 - cy * targetScale,
  };
  scheduleDraw();
}

function zoomBy(factor: number, centerX?: number, centerY?: number) {
  const wrap = canvasWrapRef.value;
  if (!wrap) return;
  const cw = wrap.clientWidth;
  const ch = wrap.clientHeight;
  const cx = centerX ?? cw / 2;
  const cy = centerY ?? ch / 2;

  const minS = Math.max(0.03, fitScale.value * 0.75);
  const maxS = 24;
  const oldS = view.value.scale;
  const nextS = Math.min(maxS, Math.max(minS, oldS * factor));
  if (Math.abs(nextS - oldS) < 1e-6) return;

  const wx = (cx - view.value.x) / oldS;
  const wy = (cy - view.value.y) / oldS;
  view.value = {
    scale: nextS,
    x: cx - wx * nextS,
    y: cy - wy * nextS,
  };
  scheduleDraw();
}

function drawViewport() {
  const canvas = canvasRef.value;
  const wrap = canvasWrapRef.value;
  const off = offscreenCanvas.value;
  if (!canvas || !wrap || !off) return;

  const dpr = window.devicePixelRatio || 1;
  const cssW = Math.max(1, wrap.clientWidth);
  const cssH = Math.max(1, wrap.clientHeight);
  const targetW = Math.round(cssW * dpr);
  const targetH = Math.round(cssH * dpr);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#1E2430';
  ctx.fillRect(0, 0, cssW, cssH);

  const { x: vx, y: vy, scale } = view.value;
  const drawW = worldWidth.value * scale;
  const drawH = worldHeight.value * scale;

  ctx.imageSmoothingEnabled = scale < 1.1;
  ctx.drawImage(off, vx, vy, drawW, drawH);

  // 世界边界与 42 格游戏可见边界参考虚线
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
  ctx.lineWidth = 1;
  ctx.strokeRect(vx, vy, drawW, drawH);

  if (worldWidth.value > WORLD_PLAYABLE_BORDER * 2 && worldHeight.value > WORLD_PLAYABLE_BORDER * 2) {
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.32)';
    ctx.strokeRect(
      vx + WORLD_PLAYABLE_BORDER * scale,
      vy + WORLD_PLAYABLE_BORDER * scale,
      (worldWidth.value - WORLD_PLAYABLE_BORDER * 2) * scale,
      (worldHeight.value - WORLD_PLAYABLE_BORDER * 2) * scale
    );
    ctx.restore();
  }

  // 出生点参考标记
  if (worldProps.value) {
    const sx = vx + worldProps.value.spawnX * scale;
    const sy = vy + worldProps.value.spawnY * scale;
    ctx.beginPath();
    ctx.arc(sx, sy, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = '#F43F5E';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();
  }

  // 像素画实时落点预览（直接叠画 previewCanvas + 醒目边框）
  const rx = vx + originX.value * scale;
  const ry = vy + originY.value * scale;
  const rw = artCols.value * scale;
  const rh = artRows.value * scale;

  if (props.previewCanvas) {
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = 0.94;
    ctx.drawImage(props.previewCanvas, rx, ry, rw, rh);
    ctx.restore();
  }

  ctx.save();
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(rx, ry, Math.max(2, rw), Math.max(2, rh));
  ctx.setLineDash([5, 4]);
  ctx.strokeStyle = '#22D3EE';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(rx, ry, Math.max(2, rw), Math.max(2, rh));

  // 顶部尺寸标签
  const label = `${artCols.value}×${artRows.value} @ (${originX.value}, ${originY.value})`;
  ctx.font = 'bold 11px system-ui, -apple-system, sans-serif';
  const tw = ctx.measureText(label).width;
  const lx = Math.max(6, Math.min(cssW - tw - 12, rx));
  const ly = Math.max(6, ry - 20);
  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
  ctx.fillRect(lx - 4, ly - 2, tw + 8, 17);
  ctx.strokeStyle = '#22D3EE';
  ctx.lineWidth = 1;
  ctx.strokeRect(lx - 4, ly - 2, tw + 8, 17);
  ctx.fillStyle = '#F8FAFC';
  ctx.textBaseline = 'top';
  ctx.fillText(label, lx, ly + 1);
  ctx.restore();
}

function runRenderInWorker(payload: WldMapWorkerRenderRequest): Promise<WldMapRenderResult> {
  stopWorker();
  const runSync = () =>
    renderWorldMap(
      payload.sec1Bytes,
      payload.tfiRaw,
      payload.width,
      payload.height,
      payload.surfaceLayer,
      payload.rockLayer,
      payload.palette,
      {
        skipTileGrid: payload.skipTileGrid,
        downsample: payload.downsample,
        buildColumnIndex: payload.buildColumnIndex,
        collectCounts: payload.collectCounts,
      }
    );

  return new Promise((resolve) => {
    const worker = new WldMapWorker();
    activeWorker = worker;
    worker.onmessage = (ev: MessageEvent<WldMapWorkerResponse>) => {
      if (ev.data.token !== payload.token) return;
      stopWorker();
      if (ev.data.type === 'error') {
        resolve(runSync());
        return;
      }
      const res = ev.data as WldMapWorkerRenderResponse;
      resolve({
        width: res.width,
        height: res.height,
        worldWidth: res.worldWidth,
        worldHeight: res.worldHeight,
        downsample: res.downsample,
        pixels: res.pixels,
        tileGrid: res.tileGrid,
        colOffsets: res.colOffsets,
        colSkips: res.colSkips,
        tileCounts: res.tileCounts,
        liquidCounts: res.liquidCounts,
        wallCounts: res.wallCounts,
        renderMs: res.renderMs,
      });
    };
    worker.onerror = () => {
      stopWorker();
      resolve(runSync());
    };
    worker.postMessage(payload);
  });
}

async function ensureMapPreview(recenter = false) {
  const file = worldFile.value;
  const w = worldData.value;
  if (!props.open || !file || !w || !w.canEditProperties || !w.props || w.sectionPointers.length < 3) {
    return;
  }

  const rev = store.worldTilesRevision;
  const pal = await ensureWorldMapPalette();
  if (!pal) {
    renderError.value = t('pixelart.stamp.errors.paletteFailed');
    return;
  }

  const cached = getCachedWorldMap();
  if (cached && cached.file === file && cached.revision === rev) {
    offscreenCanvas.value = cached.canvas;
    sec1BytesRef.value = cached.sec1Bytes;
    renderError.value = null;
    isRendering.value = false;
    await nextTick();
    if (recenter) {
      fitToView();
      autoFindEmptySpot({ notify: false, fallbackToSpawn: true });
    } else {
      scheduleDraw();
    }
    return;
  }

  const token = ++renderToken;
  isRendering.value = true;
  renderError.value = null;

  try {
    const sec1Bytes =
      store.worldModifiedTiles ??
      new Uint8Array(await file.slice(w.sectionPointers[1], w.sectionPointers[2]).arrayBuffer());
    if (token !== renderToken) return;

    const wW = worldWidth.value;
    const wH = worldHeight.value;
    const downsample = wW >= 6000 ? 2 : 1;

    const rendered = await runRenderInWorker({
      type: 'render',
      token,
      sec1Bytes,
      tfiRaw: w.rawTileFrameImportant,
      width: wW,
      height: wH,
      surfaceLayer: w.props.surfaceLayer,
      rockLayer: w.props.rockLayer,
      palette: pal,
      skipTileGrid: true,
      downsample,
      buildColumnIndex: true,
      collectCounts: true,
      cacheSec1: false,
    });
    if (token !== renderToken) return;

    const off = document.createElement('canvas');
    off.width = rendered.width;
    off.height = rendered.height;
    const offCtx = off.getContext('2d');
    if (!offCtx) throw new Error(t('pixelart.stamp.errors.noCanvas2d'));
    offCtx.putImageData(
      new ImageData(
        rendered.pixels as Uint8ClampedArray<ArrayBuffer>,
        rendered.width,
        rendered.height
      ),
      0,
      0
    );

    setCachedWorldMap({
      file,
      revision: rev,
      width: rendered.width,
      height: rendered.height,
      worldWidth: wW,
      worldHeight: wH,
      downsample: rendered.downsample,
      renderMs: rendered.renderMs,
      canvas: off,
      sec1Bytes,
      colOffsets: rendered.colOffsets,
      colSkips: rendered.colSkips,
      tileCounts: rendered.tileCounts,
      liquidCounts: rendered.liquidCounts,
      wallCounts: rendered.wallCounts,
      pngBlob: null,
    });

    offscreenCanvas.value = off;
    sec1BytesRef.value = sec1Bytes;
    await nextTick();
    if (recenter) {
      fitToView();
      autoFindEmptySpot({ notify: false, fallbackToSpawn: true });
    } else {
      scheduleDraw();
    }
  } catch (err: any) {
    renderError.value = formatNativeError(err, 'pixelart.stamp.errors.renderFailed');
  } finally {
    if (token === renderToken) {
      isRendering.value = false;
    }
  }
}

function placeCenteredAtClient(clientX: number, clientY: number) {
  const canvas = canvasRef.value;
  if (!canvas || worldWidth.value <= 0 || worldHeight.value <= 0) return;
  const rect = canvas.getBoundingClientRect();
  const sx = clientX - rect.left;
  const sy = clientY - rect.top;
  const wx = Math.floor((sx - view.value.x) / view.value.scale);
  const wy = Math.floor((sy - view.value.y) / view.value.scale);
  clampOrigin(wx - Math.floor(artCols.value / 2), wy - Math.floor(artRows.value / 2));
}

function onMouseDown(e: MouseEvent) {
  if (e.button !== 0) return;
  dragging = true;
  dragMoved = false;
  dragStartX = e.clientX;
  dragStartY = e.clientY;
  dragViewX = view.value.x;
  dragViewY = view.value.y;
}

function onMouseMove(e: MouseEvent) {
  if (!dragging) return;
  const dx = e.clientX - dragStartX;
  const dy = e.clientY - dragStartY;
  if (Math.abs(dx) > 3 || Math.abs(dy) > 3) dragMoved = true;
  view.value = { ...view.value, x: dragViewX + dx, y: dragViewY + dy };
  scheduleDraw();
}

function onMouseUp(e: MouseEvent) {
  const wasClick = dragging && !dragMoved;
  dragging = false;
  if (wasClick) {
    placeCenteredAtClient(e.clientX, e.clientY);
  }
}

function onMouseLeave() {
  dragging = false;
}

function onWheel(e: WheelEvent) {
  const canvas = canvasRef.value;
  if (!canvas) return;
  const rect = canvas.getBoundingClientRect();
  const factor = e.deltaY < 0 ? 1.22 : 1 / 1.22;
  zoomBy(factor, e.clientX - rect.left, e.clientY - rect.top);
}

function onTouchStart(e: TouchEvent) {
  if (e.touches.length === 1) {
    dragging = true;
    dragMoved = false;
    dragStartX = e.touches[0].clientX;
    dragStartY = e.touches[0].clientY;
    dragViewX = view.value.x;
    dragViewY = view.value.y;
  } else if (e.touches.length === 2) {
    dragging = false;
    pinchDist = Math.hypot(
      e.touches[0].clientX - e.touches[1].clientX,
      e.touches[0].clientY - e.touches[1].clientY
    );
    const rect = canvasRef.value?.getBoundingClientRect();
    if (rect) {
      pinchCenterX = (e.touches[0].clientX + e.touches[1].clientX) / 2 - rect.left;
      pinchCenterY = (e.touches[0].clientY + e.touches[1].clientY) / 2 - rect.top;
    }
  }
}

function onTouchMove(e: TouchEvent) {
  if (e.touches.length === 1 && dragging) {
    const dx = e.touches[0].clientX - dragStartX;
    const dy = e.touches[0].clientY - dragStartY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) dragMoved = true;
    view.value = { ...view.value, x: dragViewX + dx, y: dragViewY + dy };
    scheduleDraw();
  } else if (e.touches.length === 2 && pinchDist > 0) {
    const nextDist = Math.hypot(
      e.touches[0].clientX - e.touches[1].clientX,
      e.touches[0].clientY - e.touches[1].clientY
    );
    const factor = nextDist / pinchDist;
    pinchDist = nextDist;
    zoomBy(factor, pinchCenterX, pinchCenterY);
  }
}

function onTouchEnd(e: TouchEvent) {
  if (e.touches.length === 0) {
    if (dragging && !dragMoved && e.changedTouches.length === 1) {
      placeCenteredAtClient(e.changedTouches[0].clientX, e.changedTouches[0].clientY);
    }
    dragging = false;
    pinchDist = 0;
  } else if (e.touches.length === 1) {
    pinchDist = 0;
    dragging = true;
    dragStartX = e.touches[0].clientX;
    dragStartY = e.touches[0].clientY;
    dragViewX = view.value.x;
    dragViewY = view.value.y;
  }
}

async function performStamp() {
  const file = worldFile.value;
  const w = worldData.value;
  if (!file || !w || !w.canEditProperties || !fitsInWorld.value || stamping.value || store.isLoading) return;

  stamping.value = true;
  try {
    const prevTiles = store.worldModifiedTiles;
    const prevModified = store.worldModified;
    const srcSec1 =
      prevTiles ??
      sec1BytesRef.value ??
      new Uint8Array(await file.slice(w.sectionPointers[1], w.sectionPointers[2]).arrayBuffer());

    const res = stampPixelArtIntoTilesSection(
      srcSec1,
      w.rawTileFrameImportant,
      worldWidth.value,
      worldHeight.value,
      props.result.cells,
      artCols.value,
      artRows.value,
      {
        originX: originX.value,
        originY: originY.value,
        clearWallsAndLiquids: clearWallsAndLiquids.value,
        clearTransparent: clearTransparent.value,
        fullbright: supportsFullbright.value && fullbright.value,
        maxTileId: targetVersionLimits.value.maxTileId,
        maxWallId: targetVersionLimits.value.maxWallId,
      }
    );

    if (!res.modified) {
      showToast(t('pixelart.stamp.toasts.noValidCells'));
      return;
    }

    let prevChestsSnapshot = undefined;
    let removedChestsSnapshot = undefined;
    let prevSignsSnapshot = undefined;
    let removedSignsSnapshot = undefined;
    let removedNote = '';

    if (removeContainers.value && overlapReport.value) {
      const ov = overlapReport.value;
      if (ov.chestIndices.length > 0 || ov.signIndices.length > 0) {
        const curChests = w.chests?.chests ?? [];
        const curSigns = w.signs ?? [];
        prevChestsSnapshot = curChests.slice();
        removedChestsSnapshot = ov.chestIndices.map((idx) => curChests[idx]).filter(Boolean);
        prevSignsSnapshot = curSigns.slice();
        removedSignsSnapshot = ov.signIndices.map((idx) => curSigns[idx]).filter(Boolean);
        const filtered = filterContainersAfterStamp(curChests, curSigns, ov);
        if (w.chests) w.chests.chests = filtered.chests;
        w.signs = filtered.signs;
        if (filtered.removedChests > 0 && filtered.removedSigns > 0) {
          removedNote = t('pixelart.stamp.toasts.removedBoth', {
            chests: filtered.removedChests,
            signs: filtered.removedSigns,
          });
        } else if (filtered.removedChests > 0) {
          removedNote = t('pixelart.stamp.toasts.removedChests', {
            chests: filtered.removedChests,
          });
        } else if (filtered.removedSigns > 0) {
          removedNote = t('pixelart.stamp.toasts.removedSigns', {
            signs: filtered.removedSigns,
          });
        }
      }
    }

    applyWorldTileEditWithUndo(res.bytes, {
      kind: 'pixelart',
      prevTiles,
      prevChests: prevChestsSnapshot,
      removedChests: removedChestsSnapshot,
      prevSigns: prevSignsSnapshot,
      removedSigns: removedSignsSnapshot,
      prevModified,
      count: res.cellsWritten,
    });

    justStamped.value = true;
    const skipNote =
      res.skippedOutOfVersion > 0
        ? t('pixelart.stamp.toasts.skippedOutOfVersion', { count: res.skippedOutOfVersion })
        : '';
    showToast(
      t('pixelart.stamp.toasts.stampSuccess', {
        count: res.cellsWritten.toLocaleString(),
        x: originX.value,
        y: originY.value,
        removedNote,
        skipNote,
        ms: res.stampMs,
      }),
      3600
    );
  } catch (err: any) {
    showToast(
      t('pixelart.stamp.toasts.stampFailed', {
        reason: formatNativeError(err, 'pixelart.common.unknownError'),
      }),
      3500
    );
  } finally {
    stamping.value = false;
  }
}

function handleUndoStamp() {
  const snap = undoWorldTileEdit();
  if (snap) {
    justStamped.value = false;
    showToast(t('pixelart.stamp.toasts.undoSuccess', { count: snap.count.toLocaleString() }));
  }
}

async function pickWldDirectly() {
  if (adapter.capabilities.pickFile) {
    try {
      const picked = await pickSaveFile('world');
      if (picked) {
        await loadWldFile(picked.file, { sourcePath: picked.sourcePath });
      }
    } catch (err: any) {
      showToast(
        t('pixelart.stamp.toasts.openWorldFailed', {
          reason: formatNativeError(err, 'pixelart.common.unknownError'),
        })
      );
    }
    return;
  }
  fileInputRef.value?.click();
}

function onWldInputSelected(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (file) {
    void loadWldFile(file);
  }
}

function goToWorldTab() {
  emit('close');
  setActiveTool('wld');
}

async function handleSaveOrExport() {
  if (nativeWriteBack && store.worldSourcePath) {
    await saveWldToDisk();
  } else {
    await exportWldFile();
  }
}

watch(
  () => props.open,
  async (open) => {
    if (open) {
      justStamped.value = false;
      await nextTick();
      if (canvasWrapRef.value) {
        resizeObserver?.disconnect();
        resizeObserver = new ResizeObserver(() => scheduleDraw());
        resizeObserver.observe(canvasWrapRef.value);
      }
      await ensureMapPreview(true);
    } else {
      stopWorker();
      resizeObserver?.disconnect();
      resizeObserver = null;
    }
  }
);

watch(
  () => [worldFile.value, store.worldTilesRevision],
  () => {
    if (props.open && canStampWorld.value) {
      void ensureMapPreview(offscreenCanvas.value === null);
    }
  }
);

onUnmounted(() => {
  renderToken++;
  stopWorker();
  if (rafId) cancelAnimationFrame(rafId);
  resizeObserver?.disconnect();
});
</script>

<template>
  <AppModal
    :open="open"
    :title="t('pixelart.stamp.title')"
    :subtitle="canStampWorld && worldData
      ? t('pixelart.stamp.subtitleLoaded', {
          name: worldData.worldName || worldData.fileName,
          worldW: worldWidth,
          worldH: worldHeight,
          artW: artCols,
          artH: artRows,
        })
      : t('pixelart.stamp.subtitleEmpty', {
          artW: artCols,
          artH: artRows,
          cells: result.filledCells.toLocaleString(),
        })"
    max-width-class="max-w-5xl"
    panel-class="max-h-[94dvh]"
    body-class="p-3 overflow-y-auto overscroll-contain flex-1 min-h-0"
    @close="emit('close')"
  >
    <input
      ref="fileInputRef"
      type="file"
      accept=".wld, application/octet-stream, application/*"
      class="hidden"
      @change="onWldInputSelected"
    />

    <!-- 未加载可编辑地图时的快捷引导 -->
    <div
      v-if="!canStampWorld"
      class="py-8 px-4 rounded-xl bg-[#FFF7F2] border border-[#EADFD9] flex flex-col items-center text-center gap-3"
    >
      <Globe class="w-9 h-9 text-[#739CBF]" />
      <div class="flex flex-col gap-1">
        <p class="text-sm font-bold text-[#4A3F3D]">
          {{ worldFile ? t('pixelart.stamp.unsupportedTitle') : t('pixelart.stamp.noWorldTitle') }}
        </p>
        <p class="text-xs text-[#8E807C] max-w-md">
          {{
            worldFile
              ? (worldData?.editDisabledCode
                  ? t(`world.view.editDisabled.${worldData.editDisabledCode}`)
                  : t('pixelart.stamp.unsupportedDefaultDesc'))
              : t('pixelart.stamp.noWorldDesc')
          }}
        </p>
      </div>
      <div class="flex flex-wrap items-center justify-center gap-2 mt-1">
        <Button
          v-if="nativeLibrary"
          variant="default"
          size="sm"
          class="h-8 text-xs font-bold bg-[#739CBF] hover:bg-[#5f87a8] text-white px-3.5 gap-1.5"
          @click="goToWorldTab"
        >
          <FolderOpen class="w-3.5 h-3.5" />
          <span>{{ t('pixelart.stamp.chooseFromLocal') }}</span>
        </Button>
        <Button
          :variant="nativeLibrary ? 'outline' : 'default'"
          size="sm"
          :class="[
            'h-8 text-xs font-bold px-3.5 gap-1.5',
            nativeLibrary
              ? 'border-[#EADFD9] bg-white text-[#4A3F3D] hover:bg-[#EFE7E2]'
              : 'bg-[#739CBF] hover:bg-[#5f87a8] text-white',
          ]"
          @click="pickWldDirectly"
        >
          <Globe class="w-3.5 h-3.5" />
          <span>{{ t('pixelart.stamp.pickWldFile') }}</span>
        </Button>
      </div>
    </div>

    <!-- 主放置界面 -->
    <div v-else class="flex flex-col gap-2.5">
      <div
        v-if="!fitsInWorld"
        class="px-3 py-2 rounded-xl bg-[#F9D6DB]/45 border border-[#E598A3] text-xs text-[#B84A5A] flex items-center gap-2"
      >
        <AlertTriangle class="w-4 h-4 shrink-0" />
        <span>
          {{
            t('pixelart.stamp.exceedsWorldSize', {
              artW: artCols,
              artH: artRows,
              worldW: worldWidth,
              worldH: worldHeight,
            })
          }}
        </span>
      </div>

      <!-- 坐标定位与快捷落点控制条 -->
      <div
        v-if="emptySpotNotFound && fitsInWorld"
        class="px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-300/80 text-xs text-amber-800 flex items-center gap-2"
      >
        <AlertTriangle class="w-3.5 h-3.5 shrink-0" />
        <span>
          {{ t('pixelart.stamp.noEmptySpotBanner', { artW: artCols, artH: artRows }) }}
        </span>
      </div>

      <div class="p-2.5 rounded-xl bg-[#FFF7F2] border border-[#EADFD9] flex flex-wrap items-center justify-between gap-2 text-xs">
        <div class="flex flex-wrap items-center gap-2">
          <span class="font-bold text-[#4A3F3D]">{{ t('pixelart.stamp.topLeftCoords') }}</span>
          <div class="flex items-center gap-1">
            <span class="text-[11px] text-[#8E807C] font-mono">X</span>
            <input
              :value="originX"
              type="number"
              min="0"
              :max="Math.max(0, worldWidth - artCols)"
              class="w-20 h-7 text-center font-mono font-bold rounded-lg border border-[#EADFD9] bg-white text-[#4A3F3D] outline-none focus:border-[#739CBF]"
              @input="clampOrigin(parseInt(($event.target as HTMLInputElement).value) || 0, originY)"
            />
            <span class="text-[11px] text-[#8E807C] font-mono ml-1">Y</span>
            <input
              :value="originY"
              type="number"
              min="0"
              :max="Math.max(0, worldHeight - artRows)"
              class="w-20 h-7 text-center font-mono font-bold rounded-lg border border-[#EADFD9] bg-white text-[#4A3F3D] outline-none focus:border-[#739CBF]"
              @input="clampOrigin(originX, parseInt(($event.target as HTMLInputElement).value) || 0)"
            />
          </div>
          <span v-if="centerDepthLabel" class="px-1.5 py-0.5 rounded bg-white border border-[#EADFD9] text-[11px] text-[#8E807C]">
            {{ centerDepthLabel }}
          </span>
        </div>

        <div class="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            class="h-7 px-2.5 rounded-lg border border-[#EADFD9] bg-white hover:bg-[#EEF4F9] text-[11px] font-semibold text-[#4A3F3D] inline-flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            :disabled="!fitsInWorld || isRendering"
            @click="autoFindEmptySpot({ notify: true })"
          >
            <Search class="w-3 h-3 text-[#739CBF]" />
            <span>{{ t('pixelart.stamp.findEmptySpot') }}</span>
          </button>

          <div class="h-4 w-px bg-[#EADFD9] mx-0.5 hidden sm:block"></div>

          <Button
            variant="outline"
            size="xs"
            class="h-7 px-2 border-[#EADFD9] bg-white text-[#4A3F3D] hover:bg-[#EFE7E2]"
            :title="t('pixelart.stamp.zoomOut')"
            @click="zoomBy(0.75)"
          >
            <ZoomOut class="w-3.5 h-3.5" />
          </Button>
          <Button
            variant="outline"
            size="xs"
            class="h-7 px-2 border-[#EADFD9] bg-white text-[#4A3F3D] hover:bg-[#EFE7E2] text-[11px]"
            :title="t('pixelart.stamp.fitWorldTitle')"
            @click="fitToView"
          >
            <Maximize2 class="w-3 h-3 mr-1" />
            {{ t('pixelart.stamp.fitWorld') }}
          </Button>
          <Button
            variant="outline"
            size="xs"
            class="h-7 px-2 border-[#EADFD9] bg-white text-[#4A3F3D] hover:bg-[#EFE7E2]"
            :title="t('pixelart.stamp.zoomIn')"
            @click="zoomBy(1.33)"
          >
            <ZoomIn class="w-3.5 h-3.5" />
          </Button>
        </div>
      </div>

      <!-- 交互式落点预览画布 -->
      <div
        ref="canvasWrapRef"
        class="relative w-full h-[42vh] sm:h-[48vh] min-h-[260px] max-h-[540px] rounded-xl overflow-hidden border border-[#EADFD9] bg-[#1E2430] select-none touch-none"
      >
        <canvas
          ref="canvasRef"
          class="w-full h-full block cursor-crosshair"
          @mousedown="onMouseDown"
          @mousemove="onMouseMove"
          @mouseup="onMouseUp"
          @mouseleave="onMouseLeave"
          @wheel.prevent="onWheel"
          @touchstart.prevent="onTouchStart"
          @touchmove.prevent="onTouchMove"
          @touchend="onTouchEnd"
        />

        <div class="pointer-events-none absolute bottom-2 left-2 px-2 py-1 rounded-md bg-[#1E2430]/82 text-white/90 text-[11px]">
          {{ t('pixelart.stamp.canvasHint') }}
        </div>

        <div
          v-if="isRendering"
          class="absolute inset-0 bg-[#1E2430]/80 backdrop-blur-2xs flex flex-col items-center justify-center gap-2 text-white text-xs"
        >
          <Loader2 class="w-6 h-6 animate-spin text-[#739CBF]" />
          <span>{{ t('pixelart.stamp.renderingMap') }}</span>
        </div>

        <div
          v-else-if="renderError"
          class="absolute inset-0 bg-[#1E2430]/90 flex flex-col items-center justify-center gap-2 text-[#F9D6DB] text-xs p-4 text-center"
        >
          <span>{{ renderError }}</span>
          <Button variant="secondary" size="xs" @click="ensureMapPreview(true)">{{ t('pixelart.common.retry') }}</Button>
        </div>
      </div>

      <!-- 覆盖选项与碰撞提示 -->
      <div class="p-2.5 rounded-xl bg-[#FFF7F2] border border-[#EADFD9] flex flex-col gap-2 text-xs">
        <div class="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[#4A3F3D]">
          <label class="inline-flex items-center gap-1.5 cursor-pointer select-none">
            <input v-model="clearWallsAndLiquids" type="checkbox" class="rounded accent-[#739CBF]" />
            <span>{{ t('pixelart.stamp.clearWallsAndLiquids') }}</span>
          </label>
          <label class="inline-flex items-center gap-1.5 cursor-pointer select-none">
            <input v-model="clearTransparent" type="checkbox" class="rounded accent-[#739CBF]" />
            <span>{{ t('pixelart.stamp.clearTransparent') }}</span>
          </label>
          <label
            v-if="supportsFullbright"
            class="inline-flex items-center gap-1.5 cursor-pointer select-none"
            :title="t('pixelart.stamp.fullbrightTitle')"
          >
            <input v-model="fullbright" type="checkbox" class="rounded accent-[#739CBF]" />
            <span>{{ t('pixelart.stamp.fullbright') }}</span>
          </label>
          <label class="inline-flex items-center gap-1.5 cursor-pointer select-none">
            <input v-model="removeContainers" type="checkbox" class="rounded accent-[#739CBF]" />
            <span>{{ t('pixelart.stamp.removeContainers') }}</span>
          </label>
        </div>

        <div
          v-if="
            overlapReport &&
            (overlapReport.chestIndices.length > 0 ||
              overlapReport.signIndices.length > 0 ||
              overlapReport.touchesWorldEdgeBorder ||
              overlapReport.outOfVersionCells > 0)
          "
          class="flex flex-wrap items-center gap-2 text-[11px] pt-1 border-t border-[#EADFD9]/70"
        >
          <span
            v-if="overlapReport.chestIndices.length > 0 || overlapReport.signIndices.length > 0"
            class="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-300/80 text-amber-800 font-medium"
          >
            {{
              t('pixelart.stamp.overlapContainers', {
                chests: overlapReport.chestIndices.length,
                signs: overlapReport.signIndices.length,
              })
            }}
          </span>
          <span
            v-if="overlapReport.touchesWorldEdgeBorder"
            class="px-2 py-0.5 rounded-md bg-[#F9D6DB]/45 border border-[#E598A3]/70 text-[#B84A5A] font-medium"
          >
            {{ t('pixelart.stamp.touchesBorder') }}
          </span>
          <span
            v-if="overlapReport.outOfVersionCells > 0"
            class="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-300/80 text-amber-800 font-medium"
          >
            {{ t('pixelart.stamp.outOfVersionCells', { count: overlapReport.outOfVersionCells }) }}
          </span>
        </div>
      </div>
    </div>

    <template v-if="canStampWorld" #footer>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-1.5">
          <Button
            v-if="hasPixelArtUndo"
            variant="outline"
            size="sm"
            class="h-8 text-xs font-semibold border-[#EADFD9] bg-white text-[#4A3F3D] hover:bg-[#EFE7E2] gap-1"
            :disabled="stamping || store.isLoading"
            @click="handleUndoStamp"
          >
            <RotateCcw class="w-3.5 h-3.5" />
            <span>{{ t('pixelart.stamp.undoStamp') }}</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            class="h-8 text-xs font-semibold border-[#EADFD9] bg-white text-[#4A3F3D] hover:bg-[#EFE7E2] gap-1"
            @click="pickWldDirectly"
          >
            <Globe class="w-3.5 h-3.5 text-[#739CBF]" />
            <span>{{ t('pixelart.stamp.switchWorld') }}</span>
          </Button>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <Button
            v-if="justStamped || store.worldModified"
            variant="outline"
            size="sm"
            class="h-8 text-xs font-semibold border-[#C4D6E5] bg-[#EEF4F9] text-[#2F658D] hover:bg-[#DFEBF5] gap-1.5"
            :disabled="stamping || store.isLoading"
            @click="handleSaveOrExport"
          >
            <Save v-if="nativeWriteBack && store.worldSourcePath" class="w-3.5 h-3.5" />
            <Download v-else class="w-3.5 h-3.5" />
            <span>{{ nativeWriteBack && store.worldSourcePath ? t('pixelart.stamp.saveWld') : t('pixelart.stamp.exportWld') }}</span>
          </Button>
          <Button
            variant="default"
            size="sm"
            class="h-8 text-xs font-bold bg-[#739CBF] hover:bg-[#5f87a8] text-white px-3.5 gap-1.5"
            :disabled="!fitsInWorld || stamping || isRendering || store.isLoading"
            @click="performStamp"
          >
            <Loader2 v-if="stamping" class="w-3.5 h-3.5 animate-spin" />
            <Stamp v-else class="w-3.5 h-3.5" />
            <span>{{ stamping ? t('pixelart.stamp.stamping') : t('pixelart.stamp.confirmStamp') }}</span>
          </Button>
        </div>
      </div>
    </template>
  </AppModal>
</template>
