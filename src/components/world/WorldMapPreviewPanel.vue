<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  getCachedWorldMap,
  setCachedWorldMap,
} from '@/components/world/worldMapCache';
import {
  Compass,
  Crosshair,
  Download,
  Loader2,
  Map as MapIcon,
  MapPin,
  Maximize2,
  Radar,
  ZoomIn,
  ZoomOut,
} from 'lucide-vue-next';
import {
  getDepthLayerKey,
  lookupMapCellAt,
  renderWorldMap,
  type WldMapPalette,
  type WldMapRenderResult,
} from '@/core/wldMapRenderer';
import { formatNativeError } from '@/i18n/nativeErrors';
import {
  findRadarPresetById,
  scanWorldRadar,
  type RadarCluster,
  type WldRadarScanResult,
} from '@/core/wldRadar';
import WldMapWorker from '@/core/wldMapWorker?worker&inline';
import type {
  WldMapWorkerRadarRequest,
  WldMapWorkerRadarResponse,
  WldMapWorkerRenderRequest,
  WldMapWorkerRenderResponse,
  WldMapWorkerResponse,
} from '@/core/wldMapWorker';
import { ensureWorldMapPalette, markWorldModified, showToast, store } from '@/store';
import { exportFile, formatExportToast } from '@/platform/exportFile';
import { getTownNpcMetaName } from '@/data/worldStyles';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import AppModal from '@/components/ui/AppModal.vue';
import GuideIcon from '@/components/guide/GuideIcon.vue';
import { readThemeRgb, themeState } from '@/utils/theme';
import WorldMapExportPanel from '@/components/world/WorldMapExportPanel.vue';
import WorldMapRadarBar, { type ActiveRadarQuery } from '@/components/world/WorldMapRadarBar.vue';
import {
  openInteractiveWorldMap,
  type MapFocusPoint,
  type MapPickTarget,
} from '@/components/world/worldMapModal';

const { t, locale } = useI18n();

const props = defineProps<{
  compact?: boolean;
  embedded?: boolean;
  title?: string;
  initialPickMode?: MapPickTarget;
  initialRadarPreset?: string | null;
  initialFocusPoint?: MapFocusPoint | null;
  requestSeq?: number;
}>();

const worldFile = computed(() => store.worldFile);
const worldData = computed(() => store.worldData);
const p = computed(() => store.worldData?.props ?? null);

const canvasWrapRef = ref<HTMLDivElement | null>(null);
const canvasRef = ref<HTMLCanvasElement | null>(null);
const compactCanvasRef = ref<HTMLCanvasElement | null>(null);

const offscreenCanvas = shallowRef<HTMLCanvasElement | null>(null);
const sec1BytesRef = shallowRef<Uint8Array | null>(null);
const colOffsetsRef = shallowRef<Uint32Array | null>(null);
const colSkipsRef = shallowRef<Uint16Array | null>(null);
const tileCountsRef = shallowRef<Uint32Array | null>(null);
const liquidCountsRef = shallowRef<Uint32Array | null>(null);
const wallCountsRef = shallowRef<Uint32Array | null>(null);
const palette = shallowRef<WldMapPalette | null>(null);

const isRendering = ref(false);
const isExportingPng = ref(false);
const showMapExportModal = ref(false);
const renderError = ref<string | null>(null);
const renderMs = ref(0);
const mapWidth = ref(0);
const mapHeight = ref(0);
const previewDownsample = ref(1);

// 视口变换状态（世界图格坐标 (0,0) 在画布上的偏移与缩放倍率）
const view = ref({ x: 0, y: 0, scale: 0.15 });
const fitScale = ref(0.15);

// 图层开关
const showMarkers = ref(true);
const showNpcs = ref(true);

// 地图选点模式（设出生点 / 设地牢）
const pickMode = ref<MapPickTarget>(props.initialPickMode ?? 'none');

// 雷达状态
const radarScanning = ref(false);
const activeRadarQuery = ref<ActiveRadarQuery | null>(null);
const radarResult = shallowRef<WldRadarScanResult | null>(null);
const radarMaskCanvas = shallowRef<HTMLCanvasElement | null>(null);
const showRadarMask = ref(true);
const dimRadarTerrain = ref(true);
const activeClusterIndex = ref(-1);

// 聚焦定位点（点击雷达点位 / 箱子定位 / 刚设好的出生点）
const focusedPoint = ref<{ x: number; y: number; label?: string; color?: string } | null>(null);

// 悬停/点击坐标检查
const hoverInfo = ref<{
  x: number;
  y: number;
  name: string;
  depthLabel: string;
  extra: string;
} | null>(null);

let rafId = 0;
let resizeObserver: ResizeObserver | null = null;
let renderToken = 0;
let radarToken = 0;

// 持久 Worker 实例：缓存当前世界 sec1Bytes，使后续自定义雷达扫描免拷贝
let persistentWorker: Worker | null = null;
let workerHasSec1ForRev: { file: File | Blob; rev: number } | null = null;
let sec1BytesMeta: { file: File | Blob; rev: number } | null = null;
const pendingWorkerRequests = new Map<
  number,
  {
    resolve: (res: WldMapWorkerResponse) => void;
    reject: (err: Error) => void;
  }
>();

function stopWorker() {
  if (persistentWorker) {
    persistentWorker.terminate();
    persistentWorker = null;
  }
  workerHasSec1ForRev = null;
  for (const [, pending] of pendingWorkerRequests) {
    pending.reject(new Error(t('world.map.error.workerReset')));
  }
  pendingWorkerRequests.clear();
}

function getOrCreateWorker(): Worker {
  if (persistentWorker) return persistentWorker;
  const worker = new WldMapWorker();
  worker.onmessage = (ev: MessageEvent<WldMapWorkerResponse>) => {
    const msg = ev.data;
    const pending = pendingWorkerRequests.get(msg.token);
    if (!pending) return;
    pendingWorkerRequests.delete(msg.token);
    if (msg.type === 'error') {
      pending.reject(new Error(msg.message));
    } else {
      pending.resolve(msg);
    }
  };
  worker.onerror = (err) => {
    const error = new Error(err?.message ? formatNativeError(err) : t('world.map.error.workerError'));
    for (const [, pending] of pendingWorkerRequests) {
      pending.reject(error);
    }
    pendingWorkerRequests.clear();
    persistentWorker?.terminate();
    persistentWorker = null;
    workerHasSec1ForRev = null;
  };
  persistentWorker = worker;
  return worker;
}

// 交互指针状态（鼠标拖拽与双指缩放）
let dragging = false;
let dragMoved = false;
let dragStartX = 0;
let dragStartY = 0;
let dragViewX = 0;
let dragViewY = 0;
let pinchDist = 0;
let pinchCenterX = 0;
let pinchCenterY = 0;

function scheduleDraw() {
  if (rafId) return;
  rafId = requestAnimationFrame(() => {
    rafId = 0;
    drawViewport();
  });
}

function fitToView() {
  const wrap = canvasWrapRef.value;
  if (!wrap || mapWidth.value <= 0 || mapHeight.value <= 0) return;
  const cw = Math.max(200, wrap.clientWidth);
  const ch = Math.max(200, wrap.clientHeight);
  const scale = Math.min((cw - 16) / mapWidth.value, (ch - 16) / mapHeight.value);
  fitScale.value = scale;
  view.value = {
    scale,
    x: (cw - mapWidth.value * scale) / 2,
    y: (ch - mapHeight.value * scale) / 2,
  };
  scheduleDraw();
}

function centerOnWorldPoint(wx: number, wy: number, minZoom = 1.6) {
  const wrap = canvasWrapRef.value;
  if (!wrap || mapWidth.value <= 0 || mapHeight.value <= 0) return;
  const cw = Math.max(200, wrap.clientWidth);
  const ch = Math.max(200, wrap.clientHeight);
  const nextS = Math.min(24, Math.max(view.value.scale, minZoom));
  view.value = {
    scale: nextS,
    x: cw / 2 - wx * nextS,
    y: ch / 2 - wy * nextS,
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

  const worldX = (cx - view.value.x) / oldS;
  const worldY = (cy - view.value.y) / oldS;
  view.value = {
    scale: nextS,
    x: cx - worldX * nextS,
    y: cy - worldY * nextS,
  };
  scheduleDraw();
}

const markerThemeColors = {
  labelBg: 'rgba(255, 247, 242, 0.94)',
  labelBorder: 'rgba(74, 63, 61, 0.35)',
  labelText: '#4A3F3D',
};

function refreshMarkerThemeColors() {
  markerThemeColors.labelBg = readThemeRgb('--tf-canvas', 'rgba(255, 247, 242, 0.94)', 0.94);
  markerThemeColors.labelBorder = readThemeRgb('--tf-ink', 'rgba(74, 63, 61, 0.35)', 0.35);
  markerThemeColors.labelText = readThemeRgb('--tf-ink', '#4A3F3D');
}

function drawMarkerPin(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  fill: string,
  stroke: string,
  radius: number,
  label?: string
) {
  ctx.beginPath();
  ctx.arc(sx, sy, radius, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = stroke;
  ctx.stroke();

  if (label) {
    ctx.font = 'bold 11px system-ui, -apple-system, sans-serif';
    const textW = ctx.measureText(label).width;
    const bx = sx + radius + 4;
    const by = sy - 8;
    ctx.fillStyle = markerThemeColors.labelBg;
    ctx.fillRect(bx - 3, by - 2, textW + 6, 15);
    ctx.strokeStyle = markerThemeColors.labelBorder;
    ctx.lineWidth = 1;
    ctx.strokeRect(bx - 3, by - 2, textW + 6, 15);
    ctx.fillStyle = markerThemeColors.labelText;
    ctx.textBaseline = 'top';
    ctx.fillText(label, bx, by);
  }
}

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length === 6) {
    const n = parseInt(clean, 16);
    if (!Number.isNaN(n)) {
      return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
    }
  }
  return [34, 211, 238];
}

function buildRadarMaskCanvas(res: WldRadarScanResult, hexColor: string): HTMLCanvasElement | null {
  if (res.totalMatches <= 0 || res.maskWidth <= 0 || res.maskHeight <= 0) return null;
  const c = document.createElement('canvas');
  c.width = res.maskWidth;
  c.height = res.maskHeight;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const img = ctx.createImageData(res.maskWidth, res.maskHeight);
  const data = img.data;
  const [r, g, b] = parseHexRgb(hexColor);
  const mask = res.mask;
  for (let i = 0; i < mask.length; i++) {
    if (mask[i]) {
      const p4 = i << 2;
      data[p4] = r;
      data[p4 + 1] = g;
      data[p4 + 2] = b;
      data[p4 + 3] = 245;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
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
  const drawW = mapWidth.value * scale;
  const drawH = mapHeight.value * scale;

  ctx.imageSmoothingEnabled = scale < 1.1;
  ctx.drawImage(off, vx, vy, drawW, drawH);

  // 雷达激活且开启掩码时：轻度压暗底图并叠高亮掩码层，目标一目了然
  if (activeRadarQuery.value && radarResult.value && radarResult.value.totalMatches > 0) {
    if (showRadarMask.value && dimRadarTerrain.value) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.48)';
      ctx.fillRect(vx, vy, drawW, drawH);
    }
    if (showRadarMask.value && radarMaskCanvas.value) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(radarMaskCanvas.value, vx, vy, drawW, drawH);
    }
  }

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 1;
  ctx.strokeRect(vx, vy, drawW, drawH);

  // 城镇 NPC
  if (showNpcs.value && worldData.value?.npcs) {
    const showName = scale >= 0.65;
    for (const npc of worldData.value.npcs.townNpcs) {
      const tx = npc.posX / 16;
      const ty = npc.posY / 16;
      const sx = vx + tx * scale;
      const sy = vy + ty * scale;
      if (sx < -40 || sy < -20 || sx > cssW + 40 || sy > cssH + 20) continue;
      const roleName =
        getTownNpcMetaName(npc.spriteId) ??
        store.worldMeta?.npcs[String(npc.spriteId)] ??
        `NPC#${npc.spriteId}`;
      drawMarkerPin(
        ctx,
        sx,
        sy,
        '#34D399',
        '#064E3B',
        scale >= 1 ? 4.5 : 3.5,
        showName ? roleName : undefined
      );
    }
  }

  // 雷达离散点位圆环（命中簇 <= 180 或高倍率放大时绘制，防止海量物块遮挡画面）
  if (activeRadarQuery.value && radarResult.value && radarResult.value.clusters.length > 0) {
    const clusters = radarResult.value.clusters;
    if (clusters.length <= 180 || scale >= 0.8) {
      const accent = activeRadarQuery.value.color;
      for (let i = 0; i < clusters.length; i++) {
        const c = clusters[i];
        const sx = vx + c.x * scale;
        const sy = vy + c.y * scale;
        if (sx < -16 || sy < -16 || sx > cssW + 16 || sy > cssH + 16) continue;
        const isSelected = i === activeClusterIndex.value;
        ctx.beginPath();
        ctx.arc(sx, sy, isSelected ? 8 : 5, 0, Math.PI * 2);
        ctx.fillStyle = isSelected ? accent : 'rgba(15, 23, 42, 0.55)';
        ctx.fill();
        ctx.lineWidth = isSelected ? 2.5 : 1.75;
        ctx.strokeStyle = isSelected ? '#FFFFFF' : accent;
        ctx.stroke();
      }
    }
  }

  // 出生点与地牢标记
  if (showMarkers.value && p.value) {
    const spawnSx = vx + p.value.spawnX * scale;
    const spawnSy = vy + p.value.spawnY * scale;
    drawMarkerPin(ctx, spawnSx, spawnSy, '#F43F5E', '#FFFFFF', 5, t('world.map.spawnMarker'));

    if (p.value.dungeonX > 0 && p.value.dungeonY > 0) {
      const dunSx = vx + p.value.dungeonX * scale;
      const dunSy = vy + p.value.dungeonY * scale;
      drawMarkerPin(ctx, dunSx, dunSy, '#A855F7', '#FFFFFF', 4.5, t('world.map.dungeonMarker'));
    }
  }

  // 聚焦目标准星（来自雷达点击 / 箱子标牌定位 / 选点确认）
  if (focusedPoint.value) {
    const fx = vx + focusedPoint.value.x * scale;
    const fy = vy + focusedPoint.value.y * scale;
    const color = focusedPoint.value.color || '#22D3EE';
    ctx.save();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(fx, fy, 12, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(fx, fy, 12, 0, Math.PI * 2);
    ctx.moveTo(fx - 18, fy);
    ctx.lineTo(fx - 7, fy);
    ctx.moveTo(fx + 7, fy);
    ctx.lineTo(fx + 18, fy);
    ctx.moveTo(fx, fy - 18);
    ctx.lineTo(fx, fy - 7);
    ctx.moveTo(fx, fy + 7);
    ctx.lineTo(fx, fy + 18);
    ctx.stroke();

    if (focusedPoint.value.label) {
      drawMarkerPin(ctx, fx, fy, color, '#FFFFFF', 3.5, focusedPoint.value.label);
    }
    ctx.restore();
  }
}

function paintCompactPreview() {
  const dst = compactCanvasRef.value;
  const src = offscreenCanvas.value;
  if (!dst || !src) return;
  const w = src.width;
  const h = src.height;
  const dw = Math.min(w, 1680);
  const dh = Math.max(1, Math.round((h * dw) / w));
  if (dst.width !== dw) dst.width = dw;
  if (dst.height !== dh) dst.height = dh;
  const ctx = dst.getContext('2d');
  if (!ctx) return;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, dw, dh);
  ctx.drawImage(src, 0, 0, dw, dh);
}

function runRenderInWorker(payload: WldMapWorkerRenderRequest): Promise<WldMapRenderResult> {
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

  const worker = getOrCreateWorker();

  return new Promise((resolve) => {
    pendingWorkerRequests.set(payload.token, {
      resolve: (msg) => {
        const res = msg as WldMapWorkerRenderResponse;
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
      },
      reject: () => resolve(runSync()),
    });
    worker.postMessage(payload);
  });
}

function runRadarInWorker(
  payload: WldMapWorkerRadarRequest,
  fallbackSec1: Uint8Array,
  fallbackTfi: Uint8Array
): Promise<WldRadarScanResult> {
  const runSync = () =>
    scanWorldRadar(fallbackSec1, fallbackTfi, payload.width, payload.height, payload.target, {
      spawnX: payload.spawnX,
      spawnY: payload.spawnY,
      bucketSize: payload.bucketSize,
      maskScale: payload.maskScale,
      maxClusters: payload.maxClusters,
    });

  const worker = getOrCreateWorker();

  return new Promise((resolve) => {
    pendingWorkerRequests.set(payload.token, {
      resolve: (msg) => {
        const res = msg as WldMapWorkerRadarResponse;
        resolve({
          totalMatches: res.totalMatches,
          clusters: res.clusters,
          clustersTruncated: res.clustersTruncated,
          maskScale: res.maskScale,
          maskWidth: res.maskWidth,
          maskHeight: res.maskHeight,
          mask: res.mask,
          scanMs: res.scanMs,
        });
      },
      reject: () => resolve(runSync()),
    });
    worker.postMessage(payload);
  });
}

async function applyIncomingOpenDirectives() {
  if (props.compact) return;
  if (props.initialPickMode) {
    pickMode.value = props.initialPickMode;
  }
  if (props.initialFocusPoint) {
    const fp = props.initialFocusPoint;
    focusedPoint.value = { x: fp.x, y: fp.y, label: fp.label, color: '#22D3EE' };
    centerOnWorldPoint(fp.x, fp.y, fp.zoom ?? 1.8);
  }
  if (props.initialRadarPreset) {
    const preset = findRadarPresetById(props.initialRadarPreset);
    if (preset) {
      const presetLabel =
        preset.id === 'shimmer' || preset.id === 'planteraBulb'
          ? t(`world.radar.presets.${preset.id}`)
          : t(`world.radar.specialShort.${preset.id}`);
      await executeRadarQuery({
        id: preset.id,
        label: presetLabel,
        color: preset.color,
        bucketSize: preset.bucketSize,
        target: preset.target,
      });
    }
  }
}

async function generatePreview() {
  const file = worldFile.value;
  const w = worldData.value;
  if (!file || !w || !w.canEditProperties || !w.props || w.sectionPointers.length < 3) {
    if (!file) setCachedWorldMap(null);
    return;
  }

  const rev = store.worldTilesRevision;
  const pal = await ensureWorldMapPalette();
  if (!pal) {
    renderError.value = t('world.map.error.paletteLoadFailed');
    return;
  }
  palette.value = pal;

  // 紧凑预览与全屏交互共享同一份缓存（含 50KB 列索引 + 物块计数），打开交互弹窗零重复渲染
  const cachedMap = getCachedWorldMap();
  if (cachedMap && cachedMap.file === file && cachedMap.revision === rev) {
    offscreenCanvas.value = cachedMap.canvas;
    sec1BytesRef.value = cachedMap.sec1Bytes;
    sec1BytesMeta = { file, rev };
    colOffsetsRef.value = cachedMap.colOffsets;
    colSkipsRef.value = cachedMap.colSkips;
    tileCountsRef.value = cachedMap.tileCounts;
    liquidCountsRef.value = cachedMap.liquidCounts;
    wallCountsRef.value = cachedMap.wallCounts;
    mapWidth.value = cachedMap.worldWidth;
    mapHeight.value = cachedMap.worldHeight;
    previewDownsample.value = cachedMap.downsample;
    renderMs.value = cachedMap.renderMs;
    renderError.value = null;
    isRendering.value = false;
    await nextTick();
    if (props.compact) {
      paintCompactPreview();
    } else {
      fitToView();
      await applyIncomingOpenDirectives();
    }
    return;
  }

  const token = ++renderToken;
  isRendering.value = true;
  renderError.value = null;
  sec1BytesRef.value = null;
  sec1BytesMeta = null;

  try {
    const sec1Bytes =
      store.worldModifiedTiles ??
      new Uint8Array(await file.slice(w.sectionPointers[1], w.sectionPointers[2]).arrayBuffer());
    if (token !== renderToken) return;

    const worldWidth = w.maxTilesX ?? w.props.maxTilesX;
    const worldHeight = w.maxTilesY ?? w.props.maxTilesY;
    // 大地图交互预览默认 1/2 降采样，显存从 80MB 降至 20MB；导出 PNG 时按需 1:1 渲染
    const downsample = worldWidth >= 6000 ? 2 : 1;

    const rendered = await runRenderInWorker({
      type: 'render',
      token,
      sec1Bytes,
      tfiRaw: w.rawTileFrameImportant,
      width: worldWidth,
      height: worldHeight,
      surfaceLayer: w.props.surfaceLayer,
      rockLayer: w.props.rockLayer,
      palette: pal,
      skipTileGrid: true,
      downsample,
      buildColumnIndex: true,
      collectCounts: true,
      cacheSec1: true,
    });
    if (token !== renderToken) return;

    workerHasSec1ForRev = { file, rev };

    const off = document.createElement('canvas');
    off.width = rendered.width;
    off.height = rendered.height;
    const offCtx = off.getContext('2d');
    if (!offCtx) throw new Error(t('world.map.error.canvasUnsupported'));
    const imgData = new ImageData(
      rendered.pixels as Uint8ClampedArray<ArrayBuffer>,
      rendered.width,
      rendered.height
    );
    offCtx.putImageData(imgData, 0, 0);

    setCachedWorldMap({
      file,
      revision: rev,
      width: rendered.width,
      height: rendered.height,
      worldWidth,
      worldHeight,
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
    sec1BytesMeta = { file, rev };
    colOffsetsRef.value = rendered.colOffsets;
    colSkipsRef.value = rendered.colSkips;
    tileCountsRef.value = rendered.tileCounts;
    liquidCountsRef.value = rendered.liquidCounts;
    wallCountsRef.value = rendered.wallCounts;
    mapWidth.value = worldWidth;
    mapHeight.value = worldHeight;
    previewDownsample.value = rendered.downsample;
    renderMs.value = rendered.renderMs;

    await nextTick();
    if (props.compact) {
      paintCompactPreview();
    } else {
      fitToView();
      await applyIncomingOpenDirectives();
    }
  } catch (err: any) {
    renderError.value = formatNativeError(err, 'world.map.error.renderFailed');
  } finally {
    if (token === renderToken) {
      isRendering.value = false;
    }
  }
}

async function executeRadarQuery(query: ActiveRadarQuery) {
  const file = worldFile.value;
  const w = worldData.value;
  if (!file || !w || !w.props || w.sectionPointers.length < 3) return;

  activeRadarQuery.value = query;
  activeClusterIndex.value = -1;
  radarScanning.value = true;
  const token = ++radarToken + 100000;
  const rev = store.worldTilesRevision;

  try {
    const sec1 =
      store.worldModifiedTiles ??
      (sec1BytesMeta?.file === file && sec1BytesMeta.rev === rev && sec1BytesRef.value
        ? sec1BytesRef.value
        : new Uint8Array(await file.slice(w.sectionPointers[1], w.sectionPointers[2]).arrayBuffer()));
    if (token !== radarToken + 100000) return;

    const needTransfer =
      !workerHasSec1ForRev ||
      workerHasSec1ForRev.file !== file ||
      workerHasSec1ForRev.rev !== rev;

    const res = await runRadarInWorker(
      {
        type: 'radar',
        token,
        sec1Bytes: needTransfer ? sec1 : undefined,
        tfiRaw: needTransfer ? w.rawTileFrameImportant : undefined,
        width: mapWidth.value,
        height: mapHeight.value,
        target: query.target,
        spawnX: w.props.spawnX,
        spawnY: w.props.spawnY,
        bucketSize: query.bucketSize,
      },
      sec1,
      w.rawTileFrameImportant
    );
    if (token !== radarToken + 100000) return;

    if (needTransfer) {
      workerHasSec1ForRev = { file, rev };
    }
    radarResult.value = res;
    radarMaskCanvas.value = buildRadarMaskCanvas(res, query.color);
    showRadarMask.value = true;

    // 若结果仅有 1~3 个精确点位（如微光湖、附魔剑冢、神庙祭坛），自动聚焦到第一处
    if (res.clusters.length > 0 && res.clusters.length <= 3) {
      focusRadarCluster(0, res.clusters[0]);
    } else {
      scheduleDraw();
    }
  } catch (err: any) {
    showToast(
      t('world.map.toast.radarFailed', {
        error: formatNativeError(err, 'world.select.toast.unknownError'),
      })
    );
  } finally {
    if (token === radarToken + 100000) {
      radarScanning.value = false;
    }
  }
}

function clearRadar() {
  radarToken++;
  radarScanning.value = false;
  activeRadarQuery.value = null;
  radarResult.value = null;
  radarMaskCanvas.value = null;
  activeClusterIndex.value = -1;
  focusedPoint.value = null;
  scheduleDraw();
}

function focusRadarCluster(index: number, cluster: RadarCluster) {
  activeClusterIndex.value = index;
  focusedPoint.value = {
    x: cluster.x,
    y: cluster.y,
    label: `${activeRadarQuery.value?.label || t('world.map.targetFallback')} #${index + 1}`,
    color: activeRadarQuery.value?.color || '#22D3EE',
  };
  centerOnWorldPoint(cluster.x, cluster.y, 1.5);
}

function clientToWorld(clientX: number, clientY: number): { wx: number; wy: number } | null {
  const canvas = canvasRef.value;
  if (!canvas || mapWidth.value <= 0 || mapHeight.value <= 0) return null;
  const rect = canvas.getBoundingClientRect();
  const sx = clientX - rect.left;
  const sy = clientY - rect.top;
  const wx = Math.floor((sx - view.value.x) / view.value.scale);
  const wy = Math.floor((sy - view.value.y) / view.value.scale);
  if (wx < 0 || wy < 0 || wx >= mapWidth.value || wy >= mapHeight.value) return null;
  return { wx, wy };
}

function handlePickAtClient(clientX: number, clientY: number) {
  if (pickMode.value === 'none' || !p.value || !worldData.value) return;
  const coord = clientToWorld(clientX, clientY);
  if (!coord) return;
  const { wx, wy } = coord;

  if (pickMode.value === 'spawn') {
    p.value.spawnX = wx;
    p.value.spawnY = wy;
    markWorldModified();
    showMarkers.value = true;
    focusedPoint.value = { x: wx, y: wy, label: t('world.map.newSpawnMarker'), color: '#F43F5E' };

    let hasSolidAbove = false;
    const sec1 = sec1BytesRef.value;
    const offsets = colOffsetsRef.value;
    const skips = colSkipsRef.value;
    if (sec1 && offsets && skips && wy > 0) {
      const above = lookupMapCellAt(
        sec1,
        worldData.value.rawTileFrameImportant,
        offsets,
        skips,
        mapWidth.value,
        mapHeight.value,
        wx,
        wy - 1
      );
      if (above?.hasTile && !above.actuated) {
        hasSolidAbove = true;
      }
    }
    showToast(
      hasSolidAbove
        ? t('world.map.toast.spawnSetSolidWarning', { x: wx, y: wy })
        : t('world.map.toast.spawnSet', { x: wx, y: wy }),
      hasSolidAbove ? 3800 : 2500
    );
    pickMode.value = 'none';
    scheduleDraw();
  } else if (pickMode.value === 'dungeon') {
    p.value.dungeonX = wx;
    p.value.dungeonY = wy;
    markWorldModified();
    showMarkers.value = true;
    focusedPoint.value = { x: wx, y: wy, label: t('world.map.newDungeonMarker'), color: '#A855F7' };
    showToast(t('world.map.toast.dungeonSet', { x: wx, y: wy }));
    pickMode.value = 'none';
    scheduleDraw();
  }
}

function localizeMapCell(
  code: number,
  y: number,
  height: number,
  surfaceLayer: number,
  rockLayer: number,
  pal: WldMapPalette
): { name: string; depthLabel: string } {
  const depthLabel = t(`world.map.depth.${getDepthLayerKey(y, height, surfaceLayer, rockLayer)}`);
  if (code === 0) {
    return { name: t('world.map.cell.air'), depthLabel };
  }
  if (code >= 1 && code < 2000) {
    const tid = code - 1;
    return {
      name: pal.tn[String(tid)] || t('world.map.cell.tile', { id: tid }),
      depthLabel,
    };
  }
  if (code >= 2000 && code <= 2003) {
    return {
      name: t(`world.map.liquids.${code - 2000}`),
      depthLabel,
    };
  }
  if (code >= 3000) {
    return {
      name: t('world.map.cell.wall', { id: code - 3000 }),
      depthLabel,
    };
  }
  return { name: t('common.status.unknown'), depthLabel };
}

function updateHoverAtClient(clientX: number, clientY: number) {
  const pal = palette.value;
  const wProps = p.value;
  const sec1 = sec1BytesRef.value;
  const offsets = colOffsetsRef.value;
  const skips = colSkipsRef.value;
  const w = worldData.value;
  if (!pal || !wProps || !sec1 || !offsets || !skips || !w) return;

  const coord = clientToWorld(clientX, clientY);
  if (!coord) {
    hoverInfo.value = null;
    return;
  }
  const { wx, wy } = coord;

  const cell = lookupMapCellAt(
    sec1,
    w.rawTileFrameImportant,
    offsets,
    skips,
    mapWidth.value,
    mapHeight.value,
    wx,
    wy
  );
  const desc = localizeMapCell(
    cell ? cell.cellCode : 0,
    wy,
    mapHeight.value,
    wProps.surfaceLayer,
    wProps.rockLayer,
    pal
  );

  let extra = '';
  const hitRadius = Math.max(4, Math.ceil(6 / view.value.scale));
  if (showNpcs.value && w.npcs) {
    for (const npc of w.npcs.townNpcs) {
      const nx = npc.posX / 16;
      const ny = npc.posY / 16;
      if (Math.abs(nx - wx) <= hitRadius && Math.abs(ny - wy) <= hitRadius) {
        const role = getTownNpcMetaName(npc.spriteId) ?? `NPC#${npc.spriteId}`;
        extra = npc.displayName ? `${role} (${npc.displayName})` : role;
        break;
      }
    }
  }

  hoverInfo.value = { x: wx, y: wy, name: desc.name, depthLabel: desc.depthLabel, extra };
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
  if (dragging) {
    const dx = e.clientX - dragStartX;
    const dy = e.clientY - dragStartY;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) dragMoved = true;
    view.value = { ...view.value, x: dragViewX + dx, y: dragViewY + dy };
    scheduleDraw();
  }
  updateHoverAtClient(e.clientX, e.clientY);
}

function onMouseUp(e: MouseEvent) {
  const wasClick = dragging && !dragMoved;
  dragging = false;
  if (wasClick && pickMode.value !== 'none') {
    handlePickAtClient(e.clientX, e.clientY);
  }
}

function onMouseLeave() {
  dragging = false;
}

function onWheel(e: WheelEvent) {
  const canvas = canvasRef.value;
  if (!canvas) return;
  const rect = canvas.getBoundingClientRect();
  const cx = e.clientX - rect.left;
  const cy = e.clientY - rect.top;
  const factor = e.deltaY < 0 ? 1.22 : 1 / 1.22;
  zoomBy(factor, cx, cy);
}

function getTouchDist(t1: Touch, t2: Touch): number {
  return Math.hypot(t1.clientX - t2.clientX, t1.clientY - t2.clientY);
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
    pinchDist = getTouchDist(e.touches[0], e.touches[1]);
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
    const nextDist = getTouchDist(e.touches[0], e.touches[1]);
    const factor = nextDist / pinchDist;
    pinchDist = nextDist;
    zoomBy(factor, pinchCenterX, pinchCenterY);
  }
}

function onTouchEnd(e: TouchEvent) {
  if (e.touches.length === 0) {
    if (dragging && !dragMoved && e.changedTouches.length === 1) {
      const tx = e.changedTouches[0].clientX;
      const ty = e.changedTouches[0].clientY;
      updateHoverAtClient(tx, ty);
      if (pickMode.value !== 'none') {
        handlePickAtClient(tx, ty);
      }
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

async function exportMapPng() {
  const off = offscreenCanvas.value;
  const w = worldData.value;
  const pal = palette.value;
  const sec1 = sec1BytesRef.value;
  if (!off || !w || !w.props || !pal || isExportingPng.value) return;
  isExportingPng.value = true;
  try {
    const currentCache = getCachedWorldMap();
    let blob = currentCache?.canvas === off ? currentCache.pngBlob : null;
    if (!blob) {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      // 若预览为 1/2 降采样，导出 PNG 时按需在 Worker 渲染一次 1:1 完整原图
      let exportCanvas: HTMLCanvasElement = off;
      if (previewDownsample.value > 1 && sec1) {
        const full = await runRenderInWorker({
          type: 'render',
          token: ++renderToken + 500000,
          sec1Bytes: sec1,
          tfiRaw: w.rawTileFrameImportant,
          width: mapWidth.value,
          height: mapHeight.value,
          surfaceLayer: w.props.surfaceLayer,
          rockLayer: w.props.rockLayer,
          palette: pal,
          skipTileGrid: true,
          downsample: 1,
          buildColumnIndex: false,
          collectCounts: false,
          cacheSec1: false,
        });
        const fullCanvas = document.createElement('canvas');
        fullCanvas.width = full.width;
        fullCanvas.height = full.height;
        const fullCtx = fullCanvas.getContext('2d');
        if (fullCtx) {
          fullCtx.putImageData(
            new ImageData(full.pixels as Uint8ClampedArray<ArrayBuffer>, full.width, full.height),
            0,
            0
          );
          exportCanvas = fullCanvas;
        }
      }
      blob = await new Promise<Blob | null>((resolve) => exportCanvas.toBlob(resolve, 'image/png'));
      if (blob && currentCache?.canvas === off) {
        currentCache.pngBlob = blob;
      }
    }
    if (!blob) {
      showToast(t('world.map.toast.pngFailed'));
      return;
    }
    const baseName = (w.worldName || w.fileName || 'world').replace(/\.wld$/i, '');
    const res = await exportFile({
      fileName: `${baseName}_map.png`,
      mimeType: 'image/png',
      category: 'image',
      data: blob,
    });
    if (!res.cancelled) {
      showToast(formatExportToast(t('world.map.pngExportLabel'), res));
    }
  } finally {
    isExportingPng.value = false;
  }
}

function togglePickMode(mode: MapPickTarget) {
  pickMode.value = pickMode.value === mode ? 'none' : mode;
}

watch(compactCanvasRef, (el) => {
  if (el && offscreenCanvas.value) paintCompactPreview();
});

watch([showMarkers, showNpcs, showRadarMask, dimRadarTerrain, locale], () => {
  if (!props.compact) scheduleDraw();
});

watch(
  () => [themeState.palette, themeState.resolvedDark],
  () => {
    refreshMarkerThemeColors();
    if (!props.compact) scheduleDraw();
  }
);

watch(
  () => props.requestSeq,
  () => {
    if (!props.compact && offscreenCanvas.value) {
      void applyIncomingOpenDirectives();
    }
  }
);

watch(
  () => [worldFile.value, store.worldTilesRevision],
  () => {
    if (!worldFile.value) {
      setCachedWorldMap(null);
      clearRadar();
      return;
    }
    clearRadar();
    generatePreview();
  }
);

onMounted(() => {
  refreshMarkerThemeColors();
  generatePreview();
  if (!props.compact && canvasWrapRef.value) {
    resizeObserver = new ResizeObserver(() => scheduleDraw());
    resizeObserver.observe(canvasWrapRef.value);
  }
});

onUnmounted(() => {
  renderToken++;
  radarToken++;
  stopWorker();
  if (rafId) cancelAnimationFrame(rafId);
  resizeObserver?.disconnect();
  offscreenCanvas.value = null;
  radarMaskCanvas.value = null;
});
</script>

<template>
  <!-- 紧凑模式（嵌入基础信息卡片，点击即可秒开全屏交互雷达） -->
  <div
    v-if="compact && worldData && worldData.canEditProperties"
    class="p-3 rounded-xl bg-background border border-border/80 flex flex-col gap-2.5"
  >
    <div class="flex flex-wrap items-center justify-between gap-2">
      <span class="text-xs font-semibold text-foreground flex items-center gap-1.5">
        <GuideIcon :item-id="893" :size="14">
          <Compass class="w-3.5 h-3.5 text-primary" />
        </GuideIcon>
        <span>{{ t('world.map.compactTitle') }}</span>
        <span v-if="mapWidth > 0" class="text-[11px] font-mono font-normal text-muted-foreground">
          ({{ mapWidth }} × {{ mapHeight }})
        </span>
      </span>

      <div class="flex flex-wrap items-center gap-1.5">
        <Button
          variant="default"
          size="xs"
          class="h-7 px-2.5 bg-primary hover:bg-primary-hover text-white font-semibold text-[11px]"
          :disabled="!offscreenCanvas || isRendering"
          @click="openInteractiveWorldMap()"
        >
          <Radar class="w-3.5 h-3.5 mr-1" />
          {{ t('world.map.radarAndPick') }}
        </Button>
        <Button
          variant="secondary"
          size="xs"
          class="h-7 px-2.5 bg-secondary/60 hover:bg-secondary text-foreground border border-highlight/50 font-semibold text-[11px]"
          :disabled="!offscreenCanvas || isRendering || isExportingPng"
          @click="exportMapPng"
        >
          <Loader2 v-if="isExportingPng" class="w-3.5 h-3.5 mr-1 animate-spin text-primary" />
          <Download v-else class="w-3.5 h-3.5 mr-1 text-primary" />
          {{ isExportingPng ? t('world.map.exportingPng') : t('world.map.downloadPng') }}
        </Button>
        <Button
          variant="outline"
          size="xs"
          class="h-7 px-2.5 bg-info-soft hover:bg-info-hover text-info-foreground border-info-border font-semibold text-[11px]"
          @click="showMapExportModal = true"
        >
          <MapIcon class="w-3.5 h-3.5 mr-1 text-primary" />
          {{ t('world.map.playerMapBtn') }}
        </Button>
      </div>
    </div>

    <div
      class="group relative w-full rounded-lg overflow-hidden border border-border bg-[#1E2430] min-h-[120px] flex items-center justify-center cursor-pointer"
      :title="t('world.map.compactCanvasTitle')"
      @click="offscreenCanvas && !isRendering && openInteractiveWorldMap()"
    >
      <canvas
        v-show="offscreenCanvas"
        ref="compactCanvasRef"
        class="w-full h-auto max-h-[380px] object-contain block [image-rendering:pixelated]"
      />
      <div
        v-if="offscreenCanvas && !isRendering"
        class="pointer-events-none absolute bottom-2 right-2 px-2 py-1 rounded-md bg-[#1E2430]/80 text-white/95 text-[11px] font-medium opacity-85 group-hover:opacity-100 transition-opacity flex items-center gap-1 shadow-sm"
      >
        <Radar class="w-3 h-3 text-[#38BDF8]" />
        <span>{{ t('world.map.compactOverlayHint') }}</span>
      </div>
      <div
        v-if="isRendering"
        class="absolute inset-0 bg-[#1E2430]/80 backdrop-blur-2xs flex flex-col items-center justify-center gap-1.5 text-white text-xs"
      >
        <Loader2 class="w-5 h-5 animate-spin text-primary" />
        <span>{{ t('world.map.generating') }}</span>
      </div>
      <div
        v-else-if="renderError"
        class="absolute inset-0 bg-[#1E2430]/90 flex flex-col items-center justify-center gap-2 text-secondary text-xs p-3 text-center"
        @click.stop
      >
        <span>{{ renderError }}</span>
        <Button variant="secondary" size="xs" @click="generatePreview">{{ t('world.map.retry') }}</Button>
      </div>
    </div>
  </div>

  <!-- 完整交互模式（支持弹窗嵌入或独立卡片） -->
  <component
    :is="embedded ? 'div' : Card"
    v-else-if="worldData && worldData.canEditProperties"
    :class="embedded ? 'flex flex-col gap-2.5' : 'bg-card border-border shadow-sm'"
  >
    <div :class="embedded ? 'flex flex-wrap items-center justify-between gap-2' : 'p-3 pb-2 flex flex-row flex-wrap items-center justify-between gap-2'">
      <div v-if="!embedded" class="text-xs font-bold text-foreground flex items-center gap-1.5">
        <GuideIcon :item-id="props.title ? 3102 : 893" :size="14">
          <Radar v-if="props.title" class="w-3.5 h-3.5 text-primary" />
          <Compass v-else class="w-3.5 h-3.5 text-primary" />
        </GuideIcon>
        <span>{{ props.title || t('world.map.fullTitle') }}</span>
        <span v-if="mapWidth > 0" class="text-[11px] font-mono font-normal text-muted-foreground">
          ({{ mapWidth }} × {{ mapHeight }})
        </span>
      </div>

      <!-- 图层开关 + 选点按钮 -->
      <div class="flex flex-wrap items-center gap-1.5 text-xs">
        <button
          type="button"
          :class="[
            'px-2 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors',
            showMarkers ? 'bg-info-soft text-info-foreground border-info-border' : 'bg-background text-muted-foreground border-border',
          ]"
          @click="showMarkers = !showMarkers"
        >
          {{ t('world.map.markersBtn') }}
        </button>
        <button
          type="button"
          :class="[
            'px-2 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors',
            showNpcs ? 'bg-info-soft text-info-foreground border-info-border' : 'bg-background text-muted-foreground border-border',
          ]"
          @click="showNpcs = !showNpcs"
        >
          {{ t('world.map.npcsBtn') }}
        </button>

        <div class="h-4 w-px bg-border mx-0.5 hidden sm:block"></div>

        <button
          type="button"
          :class="[
            'inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors',
            pickMode === 'spawn'
              ? 'bg-[#F43F5E] text-white border-[#E11D48] shadow-2xs'
              : 'bg-background text-danger-foreground border-highlight/60 hover:bg-secondary/50',
          ]"
          @click="togglePickMode('spawn')"
        >
          <MapPin class="w-3 h-3" />
          <span>{{ pickMode === 'spawn' ? t('world.map.cancelPickSpawn') : t('world.map.pickSpawn') }}</span>
        </button>
        <button
          type="button"
          :class="[
            'inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors',
            pickMode === 'dungeon'
              ? 'bg-[#9333EA] text-white border-[#7E22CE] shadow-2xs'
              : 'bg-background text-[#6B21A8] border-[#D8B4FE] hover:bg-[#F3E8FF]',
          ]"
          @click="togglePickMode('dungeon')"
        >
          <Crosshair class="w-3 h-3" />
          <span>{{ pickMode === 'dungeon' ? t('world.map.cancelPickDungeon') : t('world.map.pickDungeon') }}</span>
        </button>
      </div>

      <!-- 缩放与导出控制 -->
      <div class="flex flex-wrap items-center gap-1.5 text-xs">
        <Button
          variant="outline"
          size="xs"
          class="h-7 px-2 border-border bg-card text-foreground hover:bg-muted"
          :title="t('world.map.zoomOut')"
          @click="zoomBy(0.75)"
        >
          <ZoomOut class="w-3.5 h-3.5" />
        </Button>
        <Button
          variant="outline"
          size="xs"
          class="h-7 px-2 border-border bg-card text-foreground hover:bg-muted text-[11px]"
          :title="t('world.map.fitTitle')"
          @click="fitToView"
        >
          <Maximize2 class="w-3 h-3 mr-1" />
          {{ t('world.map.fit') }}
        </Button>
        <Button
          variant="outline"
          size="xs"
          class="h-7 px-2 border-border bg-card text-foreground hover:bg-muted"
          :title="t('world.map.zoomIn')"
          @click="zoomBy(1.33)"
        >
          <ZoomIn class="w-3.5 h-3.5" />
        </Button>
        <Button
          variant="secondary"
          size="xs"
          class="h-7 px-2.5 bg-secondary/60 hover:bg-secondary text-foreground border border-highlight/50 font-semibold text-[11px]"
          :disabled="!offscreenCanvas || isRendering || isExportingPng"
          @click="exportMapPng"
        >
          <Loader2 v-if="isExportingPng" class="w-3.5 h-3.5 mr-1 animate-spin text-primary" />
          <Download v-else class="w-3.5 h-3.5 mr-1 text-primary" />
          {{ isExportingPng ? t('world.map.exportingPng') : t('world.map.exportPng') }}
        </Button>
        <Button
          variant="outline"
          size="xs"
          class="h-7 px-2.5 bg-info-soft hover:bg-info-hover text-info-foreground border-info-border font-semibold text-[11px]"
          @click="showMapExportModal = true"
        >
          <MapIcon class="w-3.5 h-3.5 mr-1 text-primary" />
          {{ t('world.map.exportMap') }}
        </Button>
        <Button
          v-if="!embedded"
          variant="outline"
          size="xs"
          class="h-7 px-2 border-border bg-card text-foreground hover:bg-muted text-[11px]"
          :title="t('world.map.expandTitle')"
          @click="openInteractiveWorldMap()"
        >
          <Maximize2 class="w-3 h-3 mr-1 text-primary" />
          {{ t('world.map.expand') }}
        </Button>
      </div>
    </div>

    <div :class="embedded ? 'flex flex-col gap-2.5' : 'p-3 pt-0 flex flex-col gap-2.5'">
      <!-- 选点模式横幅提示 -->
      <div
        v-if="pickMode !== 'none'"
        :class="[
          'px-3 py-1.5 rounded-lg border text-xs flex items-center justify-between gap-2',
          pickMode === 'spawn'
            ? 'bg-[#FFF1F2] border-[#FECDD3] text-[#BE123C]'
            : 'bg-[#FAF5FF] border-[#E9D5FF] text-[#7E22CE]',
        ]"
      >
        <span class="font-semibold">
          {{
            pickMode === 'spawn'
              ? t('world.map.pickSpawnBanner')
              : t('world.map.pickDungeonBanner')
          }}
        </span>
        <button
          type="button"
          class="underline text-[11px] font-bold cursor-pointer shrink-0"
          @click="pickMode = 'none'"
        >
          {{ t('world.map.exitPick') }}
        </button>
      </div>

      <!-- 自定义物块雷达栏 -->
      <WorldMapRadarBar
        :palette="palette"
        :tile-counts="tileCountsRef"
        :liquid-counts="liquidCountsRef"
        :wall-counts="wallCountsRef"
        :world-height="mapHeight"
        :surface-layer="p?.surfaceLayer ?? 0"
        :rock-layer="p?.rockLayer ?? 0"
        :spawn-x="p?.spawnX ?? Math.floor(mapWidth / 2)"
        :spawn-y="p?.spawnY ?? Math.floor(mapHeight / 3)"
       
        :scanning="radarScanning"
        :active-query="activeRadarQuery"
        :result="radarResult"
        :active-cluster-index="activeClusterIndex"
        :show-mask="showRadarMask"
        :dim-terrain="dimRadarTerrain"
        @run-query="executeRadarQuery"
        @clear="clearRadar"
        @focus-cluster="focusRadarCluster"
        @update:show-mask="showRadarMask = $event"
        @update:dim-terrain="dimRadarTerrain = $event"
      />

      <!-- 主预览画布 -->
      <div
        ref="canvasWrapRef"
        class="relative w-full h-[46vh] sm:h-[52vh] min-h-[280px] max-h-[600px] rounded-xl overflow-hidden border border-border bg-[#1E2430] select-none touch-none"
      >
        <canvas
          ref="canvasRef"
          :class="[
            'w-full h-full block',
            pickMode !== 'none' ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing',
          ]"
          @mousedown="onMouseDown"
          @mousemove="onMouseMove"
          @mouseup="onMouseUp"
          @mouseleave="onMouseLeave"
          @wheel.prevent="onWheel"
          @touchstart.prevent="onTouchStart"
          @touchmove.prevent="onTouchMove"
          @touchend="onTouchEnd"
        />

        <div
          v-if="isRendering"
          class="absolute inset-0 bg-[#1E2430]/80 backdrop-blur-2xs flex flex-col items-center justify-center gap-2 text-white text-xs"
        >
          <Loader2 class="w-6 h-6 animate-spin text-primary" />
          <span>{{ t('world.map.rendering') }}</span>
        </div>

        <div
          v-else-if="renderError"
          class="absolute inset-0 bg-[#1E2430]/90 flex flex-col items-center justify-center gap-2 text-secondary text-xs p-4 text-center"
        >
          <span>{{ renderError }}</span>
          <Button variant="secondary" size="xs" @click="generatePreview">{{ t('world.map.retryRender') }}</Button>
        </div>
      </div>

      <!-- 底部坐标状态栏 -->
      <div class="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-background border border-border text-[11px] text-foreground">
        <div v-if="hoverInfo" class="flex flex-wrap items-center gap-2 min-w-0">
          <span class="font-mono font-bold text-info-foreground">({{ hoverInfo.x }}, {{ hoverInfo.y }})</span>
          <span class="px-1.5 py-0.2 rounded bg-card border border-border text-muted-foreground">
            {{ hoverInfo.depthLabel }}
          </span>
          <span class="font-semibold truncate">{{ hoverInfo.name }}</span>
          <span v-if="hoverInfo.extra" class="text-danger-foreground font-semibold truncate">
            · {{ hoverInfo.extra }}
          </span>
        </div>
        <span v-else class="text-muted-foreground">
          {{ t('world.map.statusHint') }}
        </span>

        <span v-if="renderMs > 0" class="font-mono text-muted-foreground shrink-0">
          {{ t('world.map.statusZoomRender', { zoom: Math.round(view.scale * 100), ms: renderMs }) }}
        </span>
      </div>
    </div>
  </component>

  <AppModal
    :open="showMapExportModal"
    :title="t('world.mapExport.title')"
    max-width-class="max-w-xl"
    @close="showMapExportModal = false"
  >
    <WorldMapExportPanel embedded />
  </AppModal>
</template>
