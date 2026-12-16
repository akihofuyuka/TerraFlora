import { renderWorldMap, type WldMapPalette } from "./wldMapRenderer";
import { scanWorldRadar, type RadarCluster, type RadarTargetSpec } from "./wldRadar";

export interface WldMapWorkerRenderRequest {
  type?: "render";
  token: number;
  sec1Bytes: Uint8Array;
  tfiRaw: Uint8Array;
  width: number;
  height: number;
  surfaceLayer: number;
  rockLayer: number;
  palette: WldMapPalette;
  skipTileGrid: boolean;
  downsample?: number;
  buildColumnIndex?: boolean;
  collectCounts?: boolean;
  /** 是否在 Worker 侧缓存当前 Section 1 引用，供后续雷达零拷贝秒搜 */
  cacheSec1?: boolean;
}

export interface WldMapWorkerRadarRequest {
  type: "radar";
  token: number;
  /** 若 Worker 已缓存同一世界的 sec1Bytes，可省略避免重复跨线程拷贝 */
  sec1Bytes?: Uint8Array;
  tfiRaw?: Uint8Array;
  width: number;
  height: number;
  target: RadarTargetSpec;
  spawnX?: number;
  spawnY?: number;
  bucketSize?: number;
  maskScale?: number;
  maxClusters?: number;
}

export type WldMapWorkerRequest = WldMapWorkerRenderRequest | WldMapWorkerRadarRequest;

export interface WldMapWorkerRenderResponse {
  type: "render";
  token: number;
  width: number;
  height: number;
  worldWidth: number;
  worldHeight: number;
  downsample: number;
  pixels: Uint8ClampedArray;
  tileGrid: Uint16Array;
  colOffsets: Uint32Array;
  colSkips: Uint16Array;
  tileCounts: Uint32Array;
  liquidCounts: Uint32Array;
  wallCounts: Uint32Array;
  renderMs: number;
}

export interface WldMapWorkerRadarResponse {
  type: "radar";
  token: number;
  totalMatches: number;
  clusters: RadarCluster[];
  clustersTruncated: boolean;
  maskScale: number;
  maskWidth: number;
  maskHeight: number;
  mask: Uint8Array;
  scanMs: number;
}

export interface WldMapWorkerErrorResponse {
  type: "error";
  token: number;
  message: string;
}

export type WldMapWorkerResponse =
  | WldMapWorkerRenderResponse
  | WldMapWorkerRadarResponse
  | WldMapWorkerErrorResponse;

let cachedSec1: Uint8Array | null = null;
let cachedTfi: Uint8Array | null = null;
let cachedWidth = 0;
let cachedHeight = 0;

self.onmessage = (e: MessageEvent<WldMapWorkerRequest>) => {
  const msg = e.data;
  try {
    if (msg.type === "radar") {
      const sec1 = msg.sec1Bytes ?? (cachedWidth === msg.width && cachedHeight === msg.height ? cachedSec1 : null);
      const tfi = msg.tfiRaw ?? cachedTfi;
      if (!sec1 || !tfi) {
        throw new Error("[TF_ERR:CORE_WORKER_NO_CACHE]");
      }
      if (msg.sec1Bytes && msg.tfiRaw) {
        cachedSec1 = msg.sec1Bytes;
        cachedTfi = msg.tfiRaw;
        cachedWidth = msg.width;
        cachedHeight = msg.height;
      }
      const res = scanWorldRadar(sec1, tfi, msg.width, msg.height, msg.target, {
        spawnX: msg.spawnX,
        spawnY: msg.spawnY,
        bucketSize: msg.bucketSize,
        maskScale: msg.maskScale,
        maxClusters: msg.maxClusters,
      });
      const transfers: Transferable[] = [res.mask.buffer as ArrayBuffer];
      (self as unknown as Worker).postMessage(
        {
          type: "radar",
          token: msg.token,
          totalMatches: res.totalMatches,
          clusters: res.clusters,
          clustersTruncated: res.clustersTruncated,
          maskScale: res.maskScale,
          maskWidth: res.maskWidth,
          maskHeight: res.maskHeight,
          mask: res.mask,
          scanMs: res.scanMs,
        } satisfies WldMapWorkerRadarResponse,
        transfers
      );
      return;
    }

    if (msg.cacheSec1 !== false) {
      cachedSec1 = msg.sec1Bytes;
      cachedTfi = msg.tfiRaw;
      cachedWidth = msg.width;
      cachedHeight = msg.height;
    }

    const res = renderWorldMap(
      msg.sec1Bytes,
      msg.tfiRaw,
      msg.width,
      msg.height,
      msg.surfaceLayer,
      msg.rockLayer,
      msg.palette,
      {
        skipTileGrid: msg.skipTileGrid,
        downsample: msg.downsample,
        buildColumnIndex: msg.buildColumnIndex,
        collectCounts: msg.collectCounts,
      }
    );

    const transfers: Transferable[] = [res.pixels.buffer as ArrayBuffer];
    if (res.tileGrid.byteLength > 0) transfers.push(res.tileGrid.buffer as ArrayBuffer);
    if (res.colOffsets.byteLength > 0) transfers.push(res.colOffsets.buffer as ArrayBuffer);
    if (res.colSkips.byteLength > 0) transfers.push(res.colSkips.buffer as ArrayBuffer);
    if (res.tileCounts.byteLength > 0) transfers.push(res.tileCounts.buffer as ArrayBuffer);
    if (res.liquidCounts.byteLength > 0) transfers.push(res.liquidCounts.buffer as ArrayBuffer);
    if (res.wallCounts.byteLength > 0) transfers.push(res.wallCounts.buffer as ArrayBuffer);

    (self as unknown as Worker).postMessage(
      {
        type: "render",
        token: msg.token,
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
      } satisfies WldMapWorkerRenderResponse,
      transfers
    );
  } catch (err: any) {
    (self as unknown as Worker).postMessage({
      type: "error",
      token: msg.token,
      message: err?.message || "[TF_ERR:CORE_WORKER_FAILED]",
    } satisfies WldMapWorkerErrorResponse);
  }
};
