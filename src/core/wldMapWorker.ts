import { renderWorldMap, type WldMapPalette } from './wldMapRenderer';

export interface WldMapWorkerRequest {
  token: number;
  sec1Bytes: Uint8Array;
  tfiRaw: Uint8Array;
  width: number;
  height: number;
  surfaceLayer: number;
  rockLayer: number;
  palette: WldMapPalette;
  skipTileGrid: boolean;
}

export interface WldMapWorkerResponse {
  token: number;
  width: number;
  height: number;
  pixels: Uint8ClampedArray;
  tileGrid: Uint16Array;
  renderMs: number;
}

self.onmessage = (e: MessageEvent<WldMapWorkerRequest>) => {
  const { token, sec1Bytes, tfiRaw, width, height, surfaceLayer, rockLayer, palette, skipTileGrid } = e.data;
  const res = renderWorldMap(sec1Bytes, tfiRaw, width, height, surfaceLayer, rockLayer, palette, {
    skipTileGrid,
  });
  const transfers: Transferable[] = [res.pixels.buffer as ArrayBuffer];
  if (res.tileGrid.byteLength > 0) {
    transfers.push(res.tileGrid.buffer as ArrayBuffer);
  }
  (self as unknown as Worker).postMessage(
    {
      token,
      width: res.width,
      height: res.height,
      pixels: res.pixels,
      tileGrid: res.tileGrid,
      renderMs: res.renderMs,
    } satisfies WldMapWorkerResponse,
    transfers
  );
};
