<script lang="ts">
interface MapPreviewCache {
  file: File | Blob;
  revision: number;
  width: number;
  height: number;
  renderMs: number;
  canvas: HTMLCanvasElement;
  tileGrid: Uint16Array | null;
  pngBlob: Blob | null;
}

let cachedMap: MapPreviewCache | null = null;
</script>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue';
import {
  Compass,
  Download,
  Loader2,
  Map as MapIcon,
  Maximize2,
  ZoomIn,
  ZoomOut,
} from 'lucide-vue-next';
import {
  describeMapCell,
  renderWorldMap,
  type WldMapPalette,
  type WldMapRenderResult,
} from '@/core/wldMapRenderer';
import WldMapWorker from '@/core/wldMapWorker?worker&inline';
import type { WldMapWorkerRequest, WldMapWorkerResponse } from '@/core/wldMapWorker';
import { ensureWorldMapPalette, showToast, store } from '@/store';
import { exportFile, formatExportToast } from '@/platform/exportFile';
import { TOWN_NPC_META } from '@/data/worldStyles';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import AppModal from '@/components/ui/AppModal.vue';
import GuideIcon from '@/components/guide/GuideIcon.vue';
import WorldMapExportPanel from '@/components/world/WorldMapExportPanel.vue';

const props = defineProps<{
  standalone?: boolean;
  compact?: boolean;
}>();

const worldFile = computed(() => store.worldFile);
const worldData = computed(() => store.worldData);
const p = computed(() => store.worldData?.props ?? null);

const canvasWrapRef = ref<HTMLDivElement | null>(null);
const canvasRef = ref<HTMLCanvasElement | null>(null);
const compactCanvasRef = ref<HTMLCanvasElement | null>(null);
const offscreenCanvas = shallowRef<HTMLCanvasElement | null>(null);
const tileGrid = shallowRef<Uint16Array | null>(null);
const palette = shallowRef<WldMapPalette | null>(null);

const isRendering = ref(false);
const isExportingPng = ref(false);
const showMapExportModal = ref(false);
const renderError = ref<string | null>(null);
const renderMs = ref(0);
const mapWidth = ref(0);
const mapHeight = ref(0);

// 视口变换状态（世界坐标 (0,0) 在画布上的偏移与缩放倍率）
const view = ref({ x: 0, y: 0, scale: 0.15 });
const fitScale = ref(0.15);

// 图层开关
const showMarkers = ref(true);
const showNpcs = ref(true);
const showChests = ref(false);
const showSigns = ref(false);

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
let activeWorker: Worker | null = null;

function stopWorker() {
  if (activeWorker) {
    activeWorker.terminate();
    activeWorker = null;
  }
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
    ctx.fillStyle = 'rgba(255, 247, 242, 0.92)';
    ctx.fillRect(bx - 3, by - 2, textW + 6, 15);
    ctx.strokeStyle = 'rgba(74, 63, 61, 0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(bx - 3, by - 2, textW + 6, 15);
    ctx.fillStyle = '#4A3F3D';
    ctx.textBaseline = 'top';
    ctx.fillText(label, bx, by);
  }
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
  ctx.imageSmoothingEnabled = scale < 1.1;
  ctx.drawImage(off, vx, vy, mapWidth.value * scale, mapHeight.value * scale);

  // 绘制层高参考虚线（地表/洞穴/地狱）当视野足够清晰时轻度描边边框
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 1;
  ctx.strokeRect(vx, vy, mapWidth.value * scale, mapHeight.value * scale);

  // 箱子标记
  if (showChests.value && worldData.value?.chests) {
    ctx.fillStyle = 'rgba(245, 158, 11, 0.9)';
    ctx.strokeStyle = '#78350F';
    ctx.lineWidth = 1;
    const r = scale >= 1 ? 4 : 2.5;
    for (const c of worldData.value.chests.chests) {
      const sx = vx + (c.x + 1) * scale;
      const sy = vy + (c.y + 1) * scale;
      if (sx < -8 || sy < -8 || sx > cssW + 8 || sy > cssH + 8) continue;
      ctx.fillRect(sx - r, sy - r, r * 2, r * 2);
      if (scale >= 0.8) ctx.strokeRect(sx - r, sy - r, r * 2, r * 2);
    }
  }

  // 标牌类标记
  if (showSigns.value && worldData.value?.signs) {
    const r = scale >= 1 ? 3.5 : 2.2;
    for (const s of worldData.value.signs) {
      const sx = vx + (s.x + 1) * scale;
      const sy = vy + (s.y + 1) * scale;
      if (sx < -8 || sy < -8 || sx > cssW + 8 || sy > cssH + 8) continue;
      drawMarkerPin(ctx, sx, sy, '#38BDF8', '#0C4A6E', r);
    }
  }

  // 城镇 NPC
  if (showNpcs.value && worldData.value?.npcs) {
    const showName = scale >= 0.65;
    for (const npc of worldData.value.npcs.townNpcs) {
      const tx = npc.posX / 16;
      const ty = npc.posY / 16;
      const sx = vx + tx * scale;
      const sy = vy + ty * scale;
      if (sx < -40 || sy < -20 || sx > cssW + 40 || sy > cssH + 20) continue;
      const roleName = TOWN_NPC_META[npc.spriteId]?.name ?? store.worldMeta?.npcs[String(npc.spriteId)] ?? `NPC#${npc.spriteId}`;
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

  // 出生点与地牢标记
  if (showMarkers.value && p.value) {
    const spawnSx = vx + p.value.spawnX * scale;
    const spawnSy = vy + p.value.spawnY * scale;
    drawMarkerPin(ctx, spawnSx, spawnSy, '#F43F5E', '#FFFFFF', 5, '出生点');

    if (p.value.dungeonX > 0 && p.value.dungeonY > 0) {
      const dunSx = vx + p.value.dungeonX * scale;
      const dunSy = vy + p.value.dungeonY * scale;
      drawMarkerPin(ctx, dunSx, dunSy, '#A855F7', '#FFFFFF', 4.5, '地牢');
    }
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

function renderInWorker(payload: WldMapWorkerRequest): Promise<WldMapRenderResult> {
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
      { skipTileGrid: payload.skipTileGrid }
    );

  if (props.standalone || typeof Worker === 'undefined') {
    return Promise.resolve(runSync());
  }

  return new Promise((resolve) => {
    try {
      const worker = new WldMapWorker();
      activeWorker = worker;
      worker.onmessage = (ev: MessageEvent<WldMapWorkerResponse>) => {
        if (activeWorker === worker) activeWorker = null;
        worker.terminate();
        resolve(ev.data);
      };
      worker.onerror = () => {
        if (activeWorker === worker) activeWorker = null;
        worker.terminate();
        resolve(runSync());
      };
      worker.postMessage(payload);
    } catch {
      resolve(runSync());
    }
  });
}

async function generatePreview() {
  const file = worldFile.value;
  const w = worldData.value;
  if (!file || !w || !w.canEditProperties || !w.props || w.sectionPointers.length < 3) {
    if (!file) cachedMap = null;
    return;
  }

  const rev = store.worldTilesRevision;
  const skipTileGrid = Boolean(props.compact);

  const pal = await ensureWorldMapPalette();
  if (!pal) {
    renderError.value = '未能加载小地图配色表（map-palette.min.json）';
    return;
  }
  palette.value = pal;

  if (
    cachedMap &&
    cachedMap.file === file &&
    cachedMap.revision === rev &&
    (skipTileGrid || cachedMap.tileGrid !== null)
  ) {
    offscreenCanvas.value = cachedMap.canvas;
    tileGrid.value = cachedMap.tileGrid;
    mapWidth.value = cachedMap.width;
    mapHeight.value = cachedMap.height;
    renderMs.value = cachedMap.renderMs;
    renderError.value = null;
    isRendering.value = false;
    await nextTick();
    if (props.compact) {
      paintCompactPreview();
    } else {
      fitToView();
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

    const width = w.maxTilesX ?? w.props.maxTilesX;
    const height = w.maxTilesY ?? w.props.maxTilesY;
    const rendered = await renderInWorker({
      token,
      sec1Bytes,
      tfiRaw: w.rawTileFrameImportant,
      width,
      height,
      surfaceLayer: w.props.surfaceLayer,
      rockLayer: w.props.rockLayer,
      palette: pal,
      skipTileGrid,
    });
    if (token !== renderToken) return;

    const off = document.createElement('canvas');
    off.width = width;
    off.height = height;
    const offCtx = off.getContext('2d');
    if (!offCtx) throw new Error('浏览器不支持 Canvas 2D');
    const imgData = new ImageData(rendered.pixels as Uint8ClampedArray<ArrayBuffer>, width, height);
    offCtx.putImageData(imgData, 0, 0);

    const grid = rendered.tileGrid.byteLength > 0 ? rendered.tileGrid : null;
    cachedMap = {
      file,
      revision: rev,
      width,
      height,
      renderMs: rendered.renderMs,
      canvas: off,
      tileGrid: grid,
      pngBlob: null,
    };

    offscreenCanvas.value = off;
    tileGrid.value = grid;
    mapWidth.value = width;
    mapHeight.value = height;
    renderMs.value = rendered.renderMs;

    await nextTick();
    if (props.compact) {
      paintCompactPreview();
    } else {
      fitToView();
    }
  } catch (err: any) {
    renderError.value = err?.message || '地图渲染失败';
  } finally {
    if (token === renderToken) {
      isRendering.value = false;
    }
  }
}

function updateHoverAtClient(clientX: number, clientY: number) {
  const canvas = canvasRef.value;
  const grid = tileGrid.value;
  const pal = palette.value;
  const wProps = p.value;
  if (!canvas || !grid || !pal || !wProps) return;

  const rect = canvas.getBoundingClientRect();
  const sx = clientX - rect.left;
  const sy = clientY - rect.top;
  const wx = Math.floor((sx - view.value.x) / view.value.scale);
  const wy = Math.floor((sy - view.value.y) / view.value.scale);

  if (wx < 0 || wy < 0 || wx >= mapWidth.value || wy >= mapHeight.value) {
    hoverInfo.value = null;
    return;
  }

  const code = grid[wy * mapWidth.value + wx];
  const desc = describeMapCell(
    code,
    wy,
    mapHeight.value,
    wProps.surfaceLayer,
    wProps.rockLayer,
    pal
  );

  let extra = '';
  const hitRadius = Math.max(4, Math.ceil(6 / view.value.scale));
  if (showNpcs.value && worldData.value?.npcs) {
    for (const npc of worldData.value.npcs.townNpcs) {
      const nx = npc.posX / 16;
      const ny = npc.posY / 16;
      if (Math.abs(nx - wx) <= hitRadius && Math.abs(ny - wy) <= hitRadius) {
        const role = TOWN_NPC_META[npc.spriteId]?.name ?? `NPC#${npc.spriteId}`;
        extra = npc.displayName ? `${role}（${npc.displayName}）` : role;
        break;
      }
    }
  }
  if (!extra && showChests.value && worldData.value?.chests) {
    for (const c of worldData.value.chests.chests) {
      if (Math.abs(c.x + 1 - wx) <= hitRadius && Math.abs(c.y + 1 - wy) <= hitRadius) {
        const nonEmpty = c.items.filter((it) => it.stack > 0 && it.id > 0).length;
        extra = `${c.name || '宝箱'}（${nonEmpty} 格有物品）`;
        break;
      }
    }
  }
  if (!extra && showSigns.value && worldData.value?.signs) {
    for (const s of worldData.value.signs) {
      if (Math.abs(s.x + 1 - wx) <= hitRadius && Math.abs(s.y + 1 - wy) <= hitRadius) {
        const snippet = s.text.replace(/\s+/g, ' ').slice(0, 24);
        extra = `标牌: ${snippet || '(空)'}`;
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
    if (Math.abs(dx) > 2 || Math.abs(dy) > 2) dragMoved = true;
    view.value = { ...view.value, x: dragViewX + dx, y: dragViewY + dy };
    scheduleDraw();
  }
  updateHoverAtClient(e.clientX, e.clientY);
}

function onMouseUp() {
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
    if (Math.abs(dx) > 2 || Math.abs(dy) > 2) dragMoved = true;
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
      updateHoverAtClient(e.changedTouches[0].clientX, e.changedTouches[0].clientY);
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
  if (!off || !worldData.value || isExportingPng.value) return;
  isExportingPng.value = true;
  try {
    let blob = cachedMap?.canvas === off ? cachedMap.pngBlob : null;
    if (!blob) {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      blob = await new Promise<Blob | null>((resolve) => off.toBlob(resolve, 'image/png'));
      if (blob && cachedMap?.canvas === off) {
        cachedMap.pngBlob = blob;
      }
    }
    if (!blob) {
      showToast('地图全景图导出失败');
      return;
    }
    const baseName = (worldData.value?.worldName || worldData.value?.fileName || 'world').replace(/\.wld$/i, '');
    const res = await exportFile({
      fileName: `${baseName}_map.png`,
      mimeType: 'image/png',
      category: 'image',
      data: blob,
    });
    if (!res.cancelled) {
      showToast(formatExportToast('地图全景图', res));
    }
  } finally {
    isExportingPng.value = false;
  }
}

watch(compactCanvasRef, (el) => {
  if (el && offscreenCanvas.value) paintCompactPreview();
});

watch([showMarkers, showNpcs, showChests, showSigns], () => {
  if (!props.compact) scheduleDraw();
});

watch(
  () => [worldFile.value, store.worldTilesRevision],
  () => {
    if (!worldFile.value) {
      cachedMap = null;
      return;
    }
    generatePreview();
  }
);

onMounted(() => {
  generatePreview();
  if (!props.compact && canvasWrapRef.value) {
    resizeObserver = new ResizeObserver(() => scheduleDraw());
    resizeObserver.observe(canvasWrapRef.value);
  }
});

onUnmounted(() => {
  renderToken++;
  stopWorker();
  if (rafId) cancelAnimationFrame(rafId);
  resizeObserver?.disconnect();
  offscreenCanvas.value = null;
  tileGrid.value = null;
});
</script>

<template>
  <div
    v-if="compact && worldData && worldData.canEditProperties"
    class="p-3 rounded-xl bg-[#FFF7F2] border border-[#EADFD9]/80 flex flex-col gap-2.5"
  >
    <div class="flex items-center justify-between gap-2">
      <span class="text-xs font-semibold text-[#4A3F3D] flex items-center gap-1.5">
        <GuideIcon :item-id="893" :size="14" :standalone="standalone">
          <Compass class="w-3.5 h-3.5 text-[#739CBF]" />
        </GuideIcon>
        <span>世界地图预览</span>
        <span v-if="mapWidth > 0" class="text-[11px] font-mono font-normal text-[#8E807C]">
          ({{ mapWidth }} × {{ mapHeight }})
        </span>
      </span>

      <div class="flex items-center gap-1.5">
        <Button
          variant="secondary"
          size="xs"
          class="h-7 px-2.5 bg-[#F9D6DB]/60 hover:bg-[#F9D6DB] text-[#4A3F3D] border border-[#E598A3]/50 font-semibold text-[11px]"
          :disabled="!offscreenCanvas || isRendering || isExportingPng"
          @click="exportMapPng"
        >
          <Loader2 v-if="isExportingPng" class="w-3.5 h-3.5 mr-1 animate-spin text-[#739CBF]" />
          <Download v-else class="w-3.5 h-3.5 mr-1 text-[#739CBF]" />
          {{ isExportingPng ? '导出中...' : '下载 PNG' }}
        </Button>
        <Button
          variant="outline"
          size="xs"
          class="h-7 px-2.5 bg-[#EEF4F9] hover:bg-[#DFEBF5] text-[#2F658D] border-[#C4D6E5] font-semibold text-[11px]"
          @click="showMapExportModal = true"
        >
          <MapIcon class="w-3.5 h-3.5 mr-1 text-[#739CBF]" />
          玩家视野 .map
        </Button>
      </div>
    </div>

    <div class="relative w-full rounded-lg overflow-hidden border border-[#EADFD9] bg-[#1E2430] min-h-[120px] flex items-center justify-center">
      <canvas
        v-show="offscreenCanvas"
        ref="compactCanvasRef"
        class="w-full h-auto max-h-[380px] object-contain block [image-rendering:pixelated]"
      />
      <div
        v-if="isRendering"
        class="absolute inset-0 bg-[#1E2430]/80 backdrop-blur-2xs flex flex-col items-center justify-center gap-1.5 text-white text-xs"
      >
        <Loader2 class="w-5 h-5 animate-spin text-[#739CBF]" />
        <span>正在生成地图预览...</span>
      </div>
      <div
        v-else-if="renderError"
        class="absolute inset-0 bg-[#1E2430]/90 flex flex-col items-center justify-center gap-2 text-[#F9D6DB] text-xs p-3 text-center"
      >
        <span>{{ renderError }}</span>
        <Button variant="secondary" size="xs" @click="generatePreview">重试</Button>
      </div>
    </div>
  </div>

  <Card v-else-if="worldData && worldData.canEditProperties" class="bg-white border-[#EADFD9] shadow-sm">
    <CardHeader class="p-3 pb-2 flex flex-row flex-wrap items-center justify-between gap-2">
      <CardTitle class="text-xs font-bold text-[#4A3F3D] flex items-center gap-1.5">
        <GuideIcon :item-id="893" :size="14" :standalone="standalone">
          <Compass class="w-3.5 h-3.5 text-[#739CBF]" />
        </GuideIcon>
        <span>世界地图全景预览</span>
        <span v-if="mapWidth > 0" class="text-[11px] font-mono font-normal text-[#8E807C]">
          ({{ mapWidth }} × {{ mapHeight }})
        </span>
      </CardTitle>

      <div class="flex flex-wrap items-center gap-1.5 text-xs">
        <button
          type="button"
          :class="[
            'px-2 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors',
            showMarkers ? 'bg-[#EEF4F9] text-[#2F658D] border-[#C4D6E5]' : 'bg-[#FFF7F2] text-[#8E807C] border-[#EADFD9]',
          ]"
          @click="showMarkers = !showMarkers"
        >
          出生点/地牢
        </button>
        <button
          type="button"
          :class="[
            'px-2 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors',
            showNpcs ? 'bg-[#EEF4F9] text-[#2F658D] border-[#C4D6E5]' : 'bg-[#FFF7F2] text-[#8E807C] border-[#EADFD9]',
          ]"
          @click="showNpcs = !showNpcs"
        >
          NPC
        </button>
        <button
          type="button"
          :class="[
            'px-2 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors',
            showChests ? 'bg-[#EEF4F9] text-[#2F658D] border-[#C4D6E5]' : 'bg-[#FFF7F2] text-[#8E807C] border-[#EADFD9]',
          ]"
          @click="showChests = !showChests"
        >
          箱子
        </button>
        <button
          type="button"
          :class="[
            'px-2 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors',
            showSigns ? 'bg-[#EEF4F9] text-[#2F658D] border-[#C4D6E5]' : 'bg-[#FFF7F2] text-[#8E807C] border-[#EADFD9]',
          ]"
          @click="showSigns = !showSigns"
        >
          标牌
        </button>

        <div class="h-4 w-px bg-[#EADFD9] mx-0.5 hidden sm:block"></div>

        <Button
          variant="outline"
          size="xs"
          class="h-7 px-2 border-[#EADFD9] bg-white text-[#4A3F3D] hover:bg-[#EFE7E2]"
          title="缩小"
          @click="zoomBy(0.75)"
        >
          <ZoomOut class="w-3.5 h-3.5" />
        </Button>
        <Button
          variant="outline"
          size="xs"
          class="h-7 px-2 border-[#EADFD9] bg-white text-[#4A3F3D] hover:bg-[#EFE7E2] text-[11px]"
          title="适应窗口"
          @click="fitToView"
        >
          <Maximize2 class="w-3 h-3 mr-1" />
          适应
        </Button>
        <Button
          variant="outline"
          size="xs"
          class="h-7 px-2 border-[#EADFD9] bg-white text-[#4A3F3D] hover:bg-[#EFE7E2]"
          title="放大"
          @click="zoomBy(1.33)"
        >
          <ZoomIn class="w-3.5 h-3.5" />
        </Button>
        <Button
          variant="secondary"
          size="xs"
          class="h-7 px-2.5 bg-[#F9D6DB]/60 hover:bg-[#F9D6DB] text-[#4A3F3D] border border-[#E598A3]/50 font-semibold text-[11px]"
          :disabled="!offscreenCanvas || isRendering || isExportingPng"
          @click="exportMapPng"
        >
          <Loader2 v-if="isExportingPng" class="w-3.5 h-3.5 mr-1 animate-spin text-[#739CBF]" />
          <Download v-else class="w-3.5 h-3.5 mr-1 text-[#739CBF]" />
          {{ isExportingPng ? '导出中...' : '导出 PNG' }}
        </Button>
        <Button
          variant="outline"
          size="xs"
          class="h-7 px-2.5 bg-[#EEF4F9] hover:bg-[#DFEBF5] text-[#2F658D] border-[#C4D6E5] font-semibold text-[11px]"
          @click="showMapExportModal = true"
        >
          <MapIcon class="w-3.5 h-3.5 mr-1 text-[#739CBF]" />
          导出玩家视野 (.map)
        </Button>
      </div>
    </CardHeader>

    <CardContent class="p-3 pt-0 flex flex-col gap-2.5">
      <!-- 主预览画布 -->
      <div
        ref="canvasWrapRef"
        class="relative w-full h-[50vh] sm:h-[60vh] min-h-[340px] max-h-[680px] rounded-xl overflow-hidden border border-[#EADFD9] bg-[#1E2430] select-none touch-none"
      >
        <canvas
          ref="canvasRef"
          class="w-full h-full block cursor-grab active:cursor-grabbing"
          @mousedown="onMouseDown"
          @mousemove="onMouseMove"
          @mouseup="onMouseUp"
          @mouseleave="onMouseUp"
          @wheel.prevent="onWheel"
          @touchstart.prevent="onTouchStart"
          @touchmove.prevent="onTouchMove"
          @touchend="onTouchEnd"
        />

        <div
          v-if="isRendering"
          class="absolute inset-0 bg-[#1E2430]/80 backdrop-blur-2xs flex flex-col items-center justify-center gap-2 text-white text-xs"
        >
          <Loader2 class="w-6 h-6 animate-spin text-[#739CBF]" />
          <span>正在解码并绘制世界地貌...</span>
        </div>

        <div
          v-else-if="renderError"
          class="absolute inset-0 bg-[#1E2430]/90 flex flex-col items-center justify-center gap-2 text-[#F9D6DB] text-xs p-4 text-center"
        >
          <span>{{ renderError }}</span>
          <Button variant="secondary" size="xs" @click="generatePreview">重试渲染</Button>
        </div>
      </div>

      <!-- 底部坐标状态栏 -->
      <div class="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#FFF7F2] border border-[#EADFD9] text-[11px] text-[#4A3F3D]">
        <div v-if="hoverInfo" class="flex flex-wrap items-center gap-2 min-w-0">
          <span class="font-mono font-bold text-[#2F658D]">({{ hoverInfo.x }}, {{ hoverInfo.y }})</span>
          <span class="px-1.5 py-0.2 rounded bg-white border border-[#EADFD9] text-[#8E807C]">
            {{ hoverInfo.depthLabel }}
          </span>
          <span class="font-semibold truncate">{{ hoverInfo.name }}</span>
          <span v-if="hoverInfo.extra" class="text-[#B84A5A] font-semibold truncate">
            · {{ hoverInfo.extra }}
          </span>
        </div>
        <span v-else class="text-[#8E807C]">
          滚轮/双指缩放，拖拽平移；移动指针或轻点查看坐标与物块名称
        </span>

        <span v-if="renderMs > 0" class="font-mono text-[#8E807C] shrink-0">
          缩放 {{ Math.round(view.scale * 100) }}% · 渲染 {{ renderMs }}ms
        </span>
      </div>
    </CardContent>
  </Card>

  <AppModal
    :open="showMapExportModal"
    title="导出视野 (.map)"
    max-width-class="max-w-xl"
    @close="showMapExportModal = false"
  >
    <WorldMapExportPanel embedded :standalone="standalone" />
  </AppModal>
</template>
