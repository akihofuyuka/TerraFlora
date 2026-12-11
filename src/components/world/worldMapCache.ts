export interface MapPreviewCache {
  file: File | Blob;
  revision: number;
  width: number;
  height: number;
  worldWidth: number;
  worldHeight: number;
  downsample: number;
  renderMs: number;
  canvas: HTMLCanvasElement;
  sec1Bytes: Uint8Array;
  colOffsets: Uint32Array;
  colSkips: Uint16Array;
  tileCounts: Uint32Array;
  liquidCounts: Uint32Array;
  wallCounts: Uint32Array;
  pngBlob: Blob | null;
}

let cachedWorldMap: MapPreviewCache | null = null;

export function getCachedWorldMap(): MapPreviewCache | null {
  return cachedWorldMap;
}

export function setCachedWorldMap(cache: MapPreviewCache | null) {
  cachedWorldMap = cache;
}
