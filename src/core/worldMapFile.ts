import { BinaryReader, BinaryWriter } from './binary';
import { AppError } from './errors';
import {
  XINDONG_CURRENT_VERSION,
  findVersionInfo,
  resolveEditionTargetVersion,
} from './plr';
export { XINDONG_CURRENT_VERSION, resolveEditionTargetVersion };
import {
  LATEST_TILE_LIMITS,
  WLD_CONVERT_MAX_VERSION,
  WLD_CONVERT_MIN_VERSION,
} from './versionConfig';
import { formatWorldUuid, type WldWorldData } from './wld';
import { WLD_TARGET_VERSIONS, type WldVersionItem } from './wldConvert';
import {
  applyPaintAbgr,
  buildRowBackgroundColors,
  lerpRgb,
  type WldMapPalette,
} from './wldMapRenderer';

export type MapEdition = 'relogic' | 'xindong';

export const MIN_SUPPORTED_MAP_VERSION = WLD_CONVERT_MIN_VERSION;
export const MAX_SUPPORTED_MAP_VERSION = WLD_CONVERT_MAX_VERSION;
export const MAP_TARGET_VERSIONS: WldVersionItem[] = WLD_TARGET_VERSIONS;

const XINDONG_VERSION_FLAG = 0x8000;

/**
 * Unmask Xindong high-bit map version (`0x8000 | baseVersion`) to vanilla base version.
 */
export function normalizeMapBaseVersion(
  version: number,
  edition: MapEdition | 'unknown' = 'relogic'
): number {
  if (
    edition === 'xindong' &&
    version > 10000 &&
    (version & XINDONG_VERSION_FLAG) !== 0
  ) {
    return version & 0x7fff;
  }
  return version;
}

/**
 * Encode vanilla base version into Xindong high-bit map version (`0x8000 | baseVersion`).
 */
export function encodeXindongMapVersion(baseVersion: number): number {
  const clamped = clampSupportedMapVersion(baseVersion);
  const mobileBase = clamped === 279 ? 280 : clamped;
  return mobileBase | XINDONG_VERSION_FLAG;
}

export function getMapVersionLimits(
  version: number,
  edition: MapEdition | 'unknown' = 'relogic'
): { tileCount: number; wallCount: number } {
  const base = normalizeMapBaseVersion(version, edition);
  if (base >= 325) {
    return {
      tileCount: edition === 'xindong' ? LATEST_TILE_LIMITS.xindongTileCount : LATEST_TILE_LIMITS.relogicTileCount,
      wallCount: LATEST_TILE_LIMITS.wallCount,
    };
  }
  if (base >= 315) {
    return { tileCount: 753, wallCount: 367 };
  }
  return { tileCount: 693, wallCount: 347 };
}

export function formatMapGameVersion(
  version: number,
  edition: MapEdition | 'unknown' = 'relogic'
): string {
  const base = normalizeMapBaseVersion(version, edition);
  if (base <= 0) return '';
  if (edition === 'xindong' && base === 280) {
    return '1.4.4.9';
  }
  return findVersionInfo(base).gameVersion;
}

export function clampSupportedMapVersion(version: number | null | undefined): number {
  if (typeof version !== 'number' || !Number.isFinite(version) || version <= 0) {
    return MAX_SUPPORTED_MAP_VERSION;
  }
  const unmasked =
    version > 10000 && (version & XINDONG_VERSION_FLAG) !== 0
      ? version & 0x7fff
      : version;
  const normalized = unmasked === 280 ? 279 : unmasked;
  return Math.max(
    MIN_SUPPORTED_MAP_VERSION,
    Math.min(Math.round(normalized), MAX_SUPPORTED_MAP_VERSION)
  );
}

export interface MapFileHeader {
  version: number;
  magic: string;
  edition: MapEdition | 'unknown';
  fileType: number;
  revision: number;
  isFavorite: boolean;
  worldName: string;
  worldId: number;
  maxTilesY: number;
  maxTilesX: number;
  tileTypeCount: number;
  wallTypeCount: number;
  compressedOffset: number;
  tileLookupToId: Uint16Array;
  wallLookupToId: Uint16Array;
}

export interface DecodedMapPreview {
  header: MapFileHeader;
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
  exploredCount: number;
  totalPixels: number;
}

export interface BuildWorldMapOptions {
  edition?: MapEdition;
  targetVersion?: number;
}

export interface ConvertMapFileOptions {
  edition?: MapEdition;
  targetVersion?: number;
}

const MAGIC_BYTES = {
  relogic: new Uint8Array([0x72, 0x65, 0x6c, 0x6f, 0x67, 0x69, 0x63]),
  xindong: new Uint8Array([0x78, 0x69, 0x6e, 0x64, 0x6f, 0x6e, 0x67]),
} as const;

// Default palette matching map-palette.min.json background endpoints
const DEFAULT_FALLBACK_BG: WldMapPalette['bg'] = [
  0x325fff, 0x90b9ff, 0x583d2e, 0x254d7b, 0x4a423c, 0x354661, 0x322c46,
];

function unpackAbgrRgb(abgr: number): [number, number, number] {
  return [abgr & 0xff, (abgr >> 8) & 0xff, (abgr >> 16) & 0xff];
}

function buildLookupTable(
  counts: number[],
): Uint16Array {
  let total = 0;
  for (let i = 0; i < counts.length; i++) total += counts[i];
  const table = new Uint16Array(total);
  let pos = 0;
  for (let id = 0; id < counts.length; id++) {
    const c = counts[id];
    for (let k = 0; k < c; k++) {
      table[pos++] = id;
    }
  }
  return table;
}

/**
 * Resolve player minimap filename (`<uuid>.map` or `<worldId>.map` fallback).
 */
export function resolveWorldMapFileName(worldData: Pick<WldWorldData, 'props'>): string {
  const uuid = worldData.props?.uuid;
  if (uuid && uuid.length === 16 && uuid.some((b) => b !== 0)) {
    return `${formatWorldUuid(uuid)}.map`;
  }
  const id = worldData.props?.worldId ?? 0;
  return `${id}.map`;
}

/**
 * Parse a Terraria player `.map` binary header and lookup tables.
 */
export function parseMapHeader(bytes: Uint8Array): MapFileHeader {
  if (bytes.length < 32) {
    throw new AppError('FILE_FORMAT', '[TF_ERR:CORE_MAP_TOO_SMALL]', {
      context: { length: bytes.length },
    });
  }

  const r = new BinaryReader(bytes);
  const version = r.readInt32();
  const magicBytes = r.readBytes(7);
  const magic = new TextDecoder('ascii').decode(magicBytes);
  const edition: MapEdition | 'unknown' =
    magic === 'relogic' ? 'relogic' : magic === 'xindong' ? 'xindong' : 'unknown';

  const fileType = r.readUInt8();
  if (fileType !== 1) {
    throw new AppError('FILE_FORMAT', `[TF_ERR:CORE_MAP_BAD_TYPE|${fileType}]`, {
      context: { version, magic, fileType },
    });
  }

  const revision = r.readUInt32();
  const isFavorite = r.readUInt64() !== 0n;
  const worldName = r.readString();
  const worldId = r.readInt32();
  const maxTilesY = r.readInt32();
  const maxTilesX = r.readInt32();

  if (maxTilesX <= 0 || maxTilesY <= 0 || maxTilesX > 20000 || maxTilesY > 10000) {
    throw new AppError('FILE_FORMAT', `[TF_ERR:CORE_MAP_BAD_DIM|${maxTilesX}|${maxTilesY}]`, {
      context: { maxTilesX, maxTilesY },
    });
  }

  const tileTypeCount = r.readInt16();
  const wallTypeCount = r.readInt16();
  if (tileTypeCount < 0 || wallTypeCount < 0) {
    throw new AppError('FILE_FORMAT', '[TF_ERR:CORE_MAP_BAD_TABLE]');
  }

  // 4 liquid/misc option counts (4, 256, 256, 256 in vanilla 1.4.x)
  r.readInt16();
  r.readInt16();
  r.readInt16();
  r.readInt16();

  const tileMaskLen = Math.ceil(tileTypeCount / 8);
  const wallMaskLen = Math.ceil(wallTypeCount / 8);
  const tileMask = r.readBytes(tileMaskLen);
  const wallMask = r.readBytes(wallMaskLen);

  const tileCounts = new Array<number>(tileTypeCount);
  for (let i = 0; i < tileTypeCount; i++) {
    tileCounts[i] = (tileMask[i >> 3] & (1 << (i & 7))) !== 0 ? r.readUInt8() : 1;
  }

  const wallCounts = new Array<number>(wallTypeCount);
  for (let i = 0; i < wallTypeCount; i++) {
    wallCounts[i] = (wallMask[i >> 3] & (1 << (i & 7))) !== 0 ? r.readUInt8() : 1;
  }

  return {
    version,
    magic,
    edition,
    fileType,
    revision,
    isFavorite,
    worldName,
    worldId,
    maxTilesY,
    maxTilesX,
    tileTypeCount,
    wallTypeCount,
    compressedOffset: r.pos,
    tileLookupToId: buildLookupTable(tileCounts),
    wallLookupToId: buildLookupTable(wallCounts),
  };
}

/**
 * Patch the 7-byte platform signature (`relogic` / `xindong`) inside an existing `.map` buffer.
 */
export function patchMapEdition(bytes: Uint8Array, edition: MapEdition): Uint8Array {
  parseMapHeader(bytes);
  const out = new Uint8Array(bytes);
  out.set(MAGIC_BYTES[edition], 4);
  return out;
}

/**
 * Convert an existing `.map` file across game versions (1.4.4.9 ~ 1.4.6.2) and/or editions (`relogic` / `xindong`).
 */
export async function convertMapFile(
  bytes: Uint8Array,
  options: ConvertMapFileOptions
): Promise<Uint8Array> {
  const header = parseMapHeader(bytes);
  const targetEdition: MapEdition =
    options.edition ?? (header.edition === 'xindong' ? 'xindong' : 'relogic');
  const baseTargetVersion = clampSupportedMapVersion(
    options.targetVersion ?? normalizeMapBaseVersion(header.version, header.edition)
  );
  const encodedTargetVersion =
    targetEdition === 'xindong'
      ? encodeXindongMapVersion(baseTargetVersion)
      : baseTargetVersion;
  const limits = getMapVersionLimits(encodedTargetVersion, targetEdition);
  const sourceIsChunked = detectChunkedMapBody(bytes, header);
  const targetIsChunked = targetEdition === 'xindong';

  // Zero-recompress fast path when container format and existing ID bounds already match
  if (
    sourceIsChunked === targetIsChunked &&
    header.tileTypeCount <= limits.tileCount &&
    header.wallTypeCount <= limits.wallCount
  ) {
    const out = new Uint8Array(bytes);
    new DataView(out.buffer, out.byteOffset, out.byteLength).setInt32(
      0,
      encodedTargetVersion,
      true
    );
    out.set(MAGIC_BYTES[targetEdition], 4);
    return out;
  }

  const decoded = sourceIsChunked
    ? await decodeXindongChunkedToPacked(bytes, header, limits)
    : await decodePcRleToPacked(bytes, header, limits);

  const compressedBody = targetIsChunked
    ? await encodePackedToXindongChunks(
        decoded.packed,
        decoded.lights,
        header.maxTilesX,
        header.maxTilesY,
        limits
      )
    : await encodePackedToPcRle(
        decoded.packed,
        decoded.lights,
        header.maxTilesX,
        header.maxTilesY
      );

  const xindongCounts = targetIsChunked ? buildXindongCompactOptionMap(limits) : null;

  return writeMapContainer(
    {
      version: encodedTargetVersion,
      edition: targetEdition,
      revision: header.revision || 1,
      isFavorite: header.isFavorite,
      worldName: header.worldName || 'World',
      worldId: header.worldId,
      width: header.maxTilesX,
      height: header.maxTilesY,
      tileTypeCount: limits.tileCount,
      wallTypeCount: limits.wallCount,
      tileCounts: xindongCounts?.tileCounts,
      wallCounts: xindongCounts?.wallCounts,
    },
    compressedBody
  );
}

/**
 * Pure-TS RFC 1951 stored-block DEFLATE fallback when CompressionStream('deflate-raw') is absent.
 */
function deflateRawStoredBlocks(input: Uint8Array): Uint8Array {
  const maxBlock = 65535;
  const blockCount = Math.max(1, Math.ceil(input.length / maxBlock));
  const out = new Uint8Array(input.length + blockCount * 5);
  let srcOff = 0;
  let dstOff = 0;

  for (let i = 0; i < blockCount; i++) {
    const remaining = input.length - srcOff;
    const len = Math.min(maxBlock, remaining);
    const isFinal = i === blockCount - 1 ? 1 : 0;
    const nlen = (~len) & 0xffff;

    out[dstOff++] = isFinal;
    out[dstOff++] = len & 0xff;
    out[dstOff++] = (len >> 8) & 0xff;
    out[dstOff++] = nlen & 0xff;
    out[dstOff++] = (nlen >> 8) & 0xff;

    if (len > 0) {
      out.set(input.subarray(srcOff, srcOff + len), dstOff);
      dstOff += len;
      srcOff += len;
    }
  }

  return out;
}

async function compressDeflateRaw(input: Uint8Array): Promise<Uint8Array> {
  if (typeof CompressionStream !== 'undefined') {
    try {
      const stream = new Blob([input as Uint8Array<ArrayBuffer>])
        .stream()
        .pipeThrough(new CompressionStream('deflate-raw'));
      const buf = await new Response(stream).arrayBuffer();
      return new Uint8Array(buf);
    } catch {
      // Fall back to RFC 1951 stored blocks if runtime lacks 'deflate-raw'
    }
  }
  return deflateRawStoredBlocks(input);
}

async function decompressDeflateRaw(input: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new AppError('FILE_FORMAT', '[TF_ERR:CORE_MAP_NO_DEFLATE_RAW]');
  }
  try {
    const stream = new Blob([input as Uint8Array<ArrayBuffer>])
      .stream()
      .pipeThrough(new DecompressionStream('deflate-raw'));
    const buf = await new Response(stream).arrayBuffer();
    return new Uint8Array(buf);
  } catch (err) {
    throw new AppError('FILE_FORMAT', '[TF_ERR:CORE_MAP_DEFLATE_FAILED]', {
      cause: err,
    });
  }
}

function adler32(data: Uint8Array): number {
  let s1 = 1;
  let s2 = 0;
  for (let i = 0; i < data.length; i++) {
    s1 = (s1 + data[i]) % 65521;
    s2 = (s2 + s1) % 65521;
  }
  return ((s2 << 16) | s1) >>> 0;
}

async function compressZlib(input: Uint8Array): Promise<Uint8Array> {
  if (typeof CompressionStream !== 'undefined') {
    try {
      const stream = new Blob([input as Uint8Array<ArrayBuffer>])
        .stream()
        .pipeThrough(new CompressionStream('deflate'));
      const buf = await new Response(stream).arrayBuffer();
      return new Uint8Array(buf);
    } catch {
      // Fall back to RFC 1950 zlib wrapper over stored DEFLATE blocks
    }
  }
  const raw = deflateRawStoredBlocks(input);
  const out = new Uint8Array(2 + raw.length + 4);
  out[0] = 0x78;
  out[1] = 0x01;
  out.set(raw, 2);
  new DataView(out.buffer).setUint32(2 + raw.length, adler32(input), false);
  return out;
}

async function decompressZlib(input: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new AppError('FILE_FORMAT', '[TF_ERR:CORE_MAP_NO_ZLIB]');
  }
  try {
    const stream = new Blob([input as Uint8Array<ArrayBuffer>])
      .stream()
      .pipeThrough(new DecompressionStream('deflate'));
    const buf = await new Response(stream).arrayBuffer();
    return new Uint8Array(buf);
  } catch (err) {
    throw new AppError('FILE_FORMAT', '[TF_ERR:CORE_MAP_ZLIB_FAILED]', {
      cause: err,
    });
  }
}

function detectChunkedMapBody(bytes: Uint8Array, header: MapFileHeader): boolean {
  const chunkCols = Math.ceil(header.maxTilesX / 64);
  const chunkRows = Math.ceil(header.maxTilesY / 64);
  const totalChunks = chunkCols * chunkRows;
  let off = header.compressedOffset;
  if (off + totalChunks * 4 > bytes.length) return false;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let hasZlibChunk = false;
  for (let i = 0; i < totalChunks; i++) {
    if (off + 4 > bytes.length) return false;
    const len = dv.getInt32(off, true);
    off += 4;
    if (len < 0 || off + len > bytes.length) return false;
    if (len > 0) {
      if (len >= 2 && bytes[off] === 0x78) hasZlibChunk = true;
      off += len;
    }
  }
  return off === bytes.length && (hasZlibChunk || totalChunks * 4 === bytes.length - header.compressedOffset);
}

const XINDONG_ZERO_TILES = new Set([127, 135, 210, 428, 504, 541]);
const XINDONG_ZERO_WALLS = new Set([0, 21, 88, 89, 90, 91, 92, 93, 168, 241, 318]);

function buildXindongCompactOptionMap(limits: { tileCount: number; wallCount: number }) {
  const tileCounts = new Array<number>(limits.tileCount);
  const tileIdToIndex = new Int32Array(limits.tileCount);
  let tileCompactCount = 0;
  for (let i = 0; i < limits.tileCount; i++) {
    if (XINDONG_ZERO_TILES.has(i)) {
      tileCounts[i] = 0;
      tileIdToIndex[i] = -1;
    } else {
      tileCounts[i] = 1;
      tileIdToIndex[i] = tileCompactCount++;
    }
  }

  const wallCounts = new Array<number>(limits.wallCount);
  const wallIdToIndex = new Int32Array(limits.wallCount);
  let wallCompactCount = 0;
  for (let i = 0; i < limits.wallCount; i++) {
    if (XINDONG_ZERO_WALLS.has(i)) {
      wallCounts[i] = 0;
      wallIdToIndex[i] = -1;
    } else {
      wallCounts[i] = 1;
      wallIdToIndex[i] = wallCompactCount++;
    }
  }

  return {
    tileCounts,
    wallCounts,
    tileIdToIndex,
    wallIdToIndex,
    tileCompactCount,
    wallCompactCount,
  };
}

function writeOptionMask(w: BinaryWriter, total: number, counts?: number[]) {
  const mask = new Uint8Array(Math.ceil(total / 8));
  if (counts) {
    for (let i = 0; i < total; i++) {
      if ((counts[i] ?? 1) !== 1) {
        mask[i >> 3] |= 1 << (i & 7);
      }
    }
  }
  w.writeBytes(mask);
}

function writeOptionExtraCounts(w: BinaryWriter, total: number, counts?: number[]) {
  if (!counts) return;
  for (let i = 0; i < total; i++) {
    const c = counts[i] ?? 1;
    if (c !== 1) {
      w.writeUInt8(c & 0xff);
    }
  }
}

function writeMapContainer(
  meta: {
    version: number;
    edition: MapEdition;
    revision: number;
    isFavorite: boolean;
    worldName: string;
    worldId: number;
    width: number;
    height: number;
    tileTypeCount: number;
    wallTypeCount: number;
    tileCounts?: number[];
    wallCounts?: number[];
  },
  bodyBytes: Uint8Array
): Uint8Array {
  const w = new BinaryWriter();
  w.writeInt32(meta.version);
  w.writeBytes(MAGIC_BYTES[meta.edition]);
  w.writeUInt8(1);
  w.writeUInt32(meta.revision);
  w.writeUInt64(meta.isFavorite ? 1n : 0n);
  w.writeString(meta.worldName);
  w.writeInt32(meta.worldId);
  w.writeInt32(meta.height);
  w.writeInt32(meta.width);
  w.writeInt16(meta.tileTypeCount);
  w.writeInt16(meta.wallTypeCount);
  w.writeInt16(4);
  w.writeInt16(256);
  w.writeInt16(256);
  w.writeInt16(256);
  writeOptionMask(w, meta.tileTypeCount, meta.tileCounts);
  writeOptionMask(w, meta.wallTypeCount, meta.wallCounts);
  writeOptionExtraCounts(w, meta.tileTypeCount, meta.tileCounts);
  writeOptionExtraCounts(w, meta.wallTypeCount, meta.wallCounts);
  w.writeBytes(bodyBytes);
  return w.toUint8Array();
}

async function decodePcRleToPacked(
  bytes: Uint8Array,
  header: MapFileHeader,
  limits?: { tileCount: number; wallCount: number }
): Promise<{ packed: Uint32Array; lights: Uint8Array }> {
  const decompressed = await decompressDeflateRaw(bytes.subarray(header.compressedOffset));
  const fullW = header.maxTilesX;
  const fullH = header.maxTilesY;
  const total = fullW * fullH;
  const packed = new Uint32Array(total);
  const lights = new Uint8Array(total);
  const surfApprox = Math.round(fullH * 0.25);
  const hellStart = Math.max(0, fullH - 200);

  let p = 0;
  const len = decompressed.length;
  let x = 0;
  let y = 0;

  while (p < len && y < fullH) {
    const f = decompressed[p++];
    const hasColor = (f & 1) !== 0;
    let kind = (f >> 1) & 7;
    const twoByte = (f & 16) !== 0;
    const hasLight = (f & 32) !== 0;
    const rle1 = (f & 64) !== 0;
    const rle2 = (f & 128) !== 0;

    let paint = hasColor && p < len ? decompressed[p++] : 0;
    let typeId = 0;
    if (kind === 1 || kind === 2) {
      let typeIdx = 0;
      if (twoByte) {
        if (p + 1 >= len) break;
        typeIdx = decompressed[p] | (decompressed[p + 1] << 8);
        p += 2;
      } else {
        if (p >= len) break;
        typeIdx = decompressed[p++];
      }
      if (kind === 1) {
        const resolved = header.tileLookupToId[typeIdx] ?? typeIdx;
        if (limits && resolved >= limits.tileCount) {
          kind = y < surfApprox || y >= hellStart ? 6 : 7;
          paint = 0;
        } else {
          typeId = resolved;
        }
      } else {
        const resolved = header.wallLookupToId[typeIdx] ?? typeIdx;
        if (limits && resolved >= limits.wallCount) {
          kind = y < surfApprox || y >= hellStart ? 6 : 7;
          paint = 0;
        } else {
          typeId = resolved;
        }
      }
    } else if (kind === 7 && p < len) {
      typeId = decompressed[p++];
    }

    const firstLight = kind === 0 ? 0 : hasLight && p < len ? decompressed[p++] : 255;
    let rle = 0;
    if (rle1 && p < len) {
      rle = decompressed[p++];
    } else if (rle2 && p + 1 < len) {
      rle = decompressed[p] | (decompressed[p + 1] << 8);
      p += 2;
    }

    const runLen = 1 + rle;
    const cellVal =
      kind === 0 ? 0 : kind | ((paint & 31) << 3) | ((typeId & 0xffff) << 8);

    for (let k = 0; k < runLen && y < fullH; k++) {
      let light = firstLight;
      if (k > 0 && kind !== 0 && hasLight) {
        light = p < len ? decompressed[p++] : 255;
      }
      if (kind !== 0) {
        const idx = y * fullW + x;
        packed[idx] = cellVal;
        lights[idx] = light;
      }
      x++;
      if (x >= fullW) {
        x = 0;
        y++;
      }
    }
  }

  return { packed, lights };
}

async function decodeXindongChunkedToPacked(
  bytes: Uint8Array,
  header: MapFileHeader,
  limits?: { tileCount: number; wallCount: number }
): Promise<{ packed: Uint32Array; lights: Uint8Array }> {
  const fullW = header.maxTilesX;
  const fullH = header.maxTilesY;
  const total = fullW * fullH;
  const packed = new Uint32Array(total);
  const lights = new Uint8Array(total);

  // Xindong MapTile.Type reserves 0 as empty/unexplored; lookup entries start at 1
  const tilePos = 1;
  const tileLen = header.tileLookupToId.length;
  const wallPos = tilePos + tileLen;
  const wallLen = header.wallLookupToId.length;
  const liqPos = wallPos + wallLen;
  const skyPos = liqPos + 4;
  const dirtPos = skyPos + 256;
  const rockPos = dirtPos + 256;
  const surfApprox = Math.round(fullH * 0.25);
  const hellStart = Math.max(0, fullH - 200);

  const chunkCols = Math.ceil(fullW / 64);
  const chunkRows = Math.ceil(fullH / 64);
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let off = header.compressedOffset;

  for (let cy = 0; cy < chunkRows; cy++) {
    for (let cx = 0; cx < chunkCols; cx++) {
      if (off + 4 > bytes.length) break;
      const compLen = dv.getInt32(off, true);
      off += 4;
      if (compLen <= 0) continue;
      const dec = await decompressZlib(bytes.subarray(off, off + compLen));
      off += compLen;

      const baseX = cx * 64;
      const baseY = cy * 64;
      const maxLy = Math.min(64, fullH - baseY);
      const maxLx = Math.min(64, fullW - baseX);

      for (let ly = 0; ly < maxLy; ly++) {
        const y = baseY + ly;
        const rowOff = y * fullW + baseX;
        const srcRow = ly * 64;
        for (let lx = 0; lx < maxLx; lx++) {
          const s = (srcRow + lx) * 4;
          if (s + 3 >= dec.length) break;
          const light = dec[s + 2];
          if (light === 0) continue;
          const mapType = dec[s] | (dec[s + 1] << 8);
          if (mapType === 0) continue;
          let paint = dec[s + 3] & 31;

          let kind = 0;
          let typeId = 0;
          if (mapType < wallPos) {
            const tileIdx = mapType - tilePos;
            const resolved = header.tileLookupToId[tileIdx] ?? tileIdx;
            if (limits && resolved >= limits.tileCount) {
              kind = y < surfApprox || y >= hellStart ? 6 : 7;
              paint = 0;
            } else {
              kind = 1;
              typeId = resolved;
            }
          } else if (mapType < liqPos) {
            const resolved = header.wallLookupToId[mapType - wallPos] ?? mapType - wallPos;
            if (limits && resolved >= limits.wallCount) {
              kind = y < surfApprox || y >= hellStart ? 6 : 7;
              paint = 0;
            } else {
              kind = 2;
              typeId = resolved;
            }
          } else if (mapType < skyPos) {
            const liqIdx = mapType - liqPos;
            kind = liqIdx === 1 ? 4 : liqIdx === 2 ? 5 : 3;
            paint = 0;
          } else if (mapType < dirtPos) {
            kind = 6;
            paint = 0;
          } else if (mapType < rockPos) {
            kind = 7;
            typeId = 255;
            paint = 0;
          } else if (mapType < rockPos + 256) {
            kind = 7;
            typeId = 0;
            paint = 0;
          } else {
            kind = 6;
            paint = 0;
          }

          const idx = rowOff + lx;
          packed[idx] = kind | (paint << 3) | ((typeId & 0xffff) << 8);
          lights[idx] = light;
        }
      }
    }
  }

  return { packed, lights };
}

async function encodePackedToPcRle(
  packed: Uint32Array,
  lights: Uint8Array | null,
  width: number,
  height: number
): Promise<Uint8Array> {
  const rawStream = new FastByteBuffer(Math.max(4096, Math.floor((width * height) / 4)));
  const total = packed.length;
  let i = 0;
  while (i < total) {
    const val = packed[i];
    const kind = val & 7;
    const paint = (val >> 3) & 31;
    const typeId = (val >> 8) & 0xffff;
    let runLen = 1;
    while (runLen < 65536 && i + runLen < total && packed[i + runLen] === val) {
      runLen++;
    }
    const rle = runLen - 1;
    const useLight = Boolean(lights && kind !== 0);

    let flags = (kind & 7) << 1;
    if (paint > 0) flags |= 1;
    if ((kind === 1 || kind === 2) && typeId >= 256) flags |= 16;
    if (useLight) flags |= 32;
    if (rle > 0) {
      flags |= rle <= 255 ? 64 : 128;
    }

    rawStream.pushByte(flags);
    if (paint > 0) rawStream.pushByte(paint);
    if (kind === 1 || kind === 2) {
      if (typeId >= 256) rawStream.pushUint16(typeId);
      else rawStream.pushByte(typeId);
    } else if (kind === 7) {
      rawStream.pushByte(typeId & 0xff);
    }
    if (useLight && lights) {
      rawStream.pushByte(lights[i]);
    }
    if (rle > 0) {
      if (rle <= 255) rawStream.pushByte(rle);
      else rawStream.pushUint16(rle);
    }
    if (useLight && lights && rle > 0) {
      for (let k = 1; k <= rle; k++) {
        rawStream.pushByte(lights[i + k]);
      }
    }
    i += runLen;
  }
  return compressDeflateRaw(rawStream.toUint8Array());
}

async function encodePackedToXindongChunks(
  packed: Uint32Array,
  lights: Uint8Array | null,
  width: number,
  height: number,
  limits: { tileCount: number; wallCount: number },
  surfaceLayer?: number
): Promise<Uint8Array> {
  const compact = buildXindongCompactOptionMap(limits);
  const tileBase = 1;
  const wallBase = tileBase + compact.tileCompactCount;
  const liqBase = wallBase + compact.wallCompactCount;
  const skyBase = liqBase + 4;
  const dirtBase = skyBase + 256;
  const rockBase = dirtBase + 256;
  const hellBase = rockBase + 256;
  const surfApprox = Math.max(
    1,
    Math.floor(surfaceLayer && surfaceLayer > 0 ? surfaceLayer : Math.round(height * 0.25))
  );
  const hellStart = Math.max(0, height - 200);

  const chunkCols = Math.ceil(width / 64);
  const chunkRows = Math.ceil(height / 64);
  const out = new FastByteBuffer(Math.max(4096, chunkCols * chunkRows * 6));
  const chunkBuf = new Uint8Array(64 * 64 * 4);

  for (let cy = 0; cy < chunkRows; cy++) {
    for (let cx = 0; cx < chunkCols; cx++) {
      chunkBuf.fill(0);
      const baseX = cx * 64;
      const baseY = cy * 64;
      const maxLy = Math.min(64, height - baseY);
      const maxLx = Math.min(64, width - baseX);
      let hasAny = false;

      for (let ly = 0; ly < maxLy; ly++) {
        const y = baseY + ly;
        const rowOff = y * width + baseX;
        const dstRow = ly * 64;
        for (let lx = 0; lx < maxLx; lx++) {
          const idx = rowOff + lx;
          const val = packed[idx];
          let kind = val & 7;
          if (kind === 0) continue;
          const light = lights ? lights[idx] : 255;
          if (light === 0) continue;

          let paint = (val >> 3) & 31;
          const typeId = (val >> 8) & 0xffff;
          let mapType = 0;
          if (kind === 1) {
            const mapped = typeId < compact.tileIdToIndex.length ? compact.tileIdToIndex[typeId] : -1;
            if (mapped >= 0) {
              mapType = tileBase + mapped;
            } else {
              kind = y < surfApprox || y >= hellStart ? 6 : 7;
              paint = 0;
            }
          } else if (kind === 2) {
            const mapped = typeId < compact.wallIdToIndex.length ? compact.wallIdToIndex[typeId] : -1;
            if (mapped >= 0) {
              mapType = wallBase + mapped;
            } else {
              kind = y < surfApprox || y >= hellStart ? 6 : 7;
              paint = 0;
            }
          } else if (kind === 3 || kind === 4 || kind === 5) {
            mapType = liqBase + (kind - 3);
          }

          if (kind === 6) {
            mapType =
              y >= hellStart
                ? hellBase
                : skyBase + Math.min(255, Math.floor((y / surfApprox) * 255));
          } else if (kind === 7) {
            const bgBase = typeId > 0 ? dirtBase : rockBase;
            const depthRatio = Math.max(
              0,
              Math.min(1, (y - surfApprox) / Math.max(1, height - surfApprox))
            );
            mapType = bgBase + Math.min(255, Math.floor(depthRatio * 255));
          }

          const d = (dstRow + lx) * 4;
          chunkBuf[d] = mapType & 0xff;
          chunkBuf[d + 1] = (mapType >> 8) & 0xff;
          chunkBuf[d + 2] = light;
          chunkBuf[d + 3] = paint & 31;
          hasAny = true;
        }
      }

      if (!hasAny) {
        out.pushInt32(0);
      } else {
        const comp = await compressZlib(chunkBuf);
        out.pushInt32(comp.length);
        out.pushBytes(comp);
      }
    }
  }

  return out.toUint8Array();
}

class FastByteBuffer {
  private buf: Uint8Array;
  private len = 0;

  constructor(initialCapacity = 65536) {
    this.buf = new Uint8Array(initialCapacity);
  }

  private ensure(extra: number) {
    if (this.len + extra <= this.buf.length) return;
    let nextCap = this.buf.length * 2;
    while (nextCap < this.len + extra) nextCap *= 2;
    const next = new Uint8Array(nextCap);
    next.set(this.buf.subarray(0, this.len), 0);
    this.buf = next;
  }

  pushByte(b: number) {
    this.ensure(1);
    this.buf[this.len++] = b & 0xff;
  }

  pushUint16(v: number) {
    this.ensure(2);
    this.buf[this.len++] = v & 0xff;
    this.buf[this.len++] = (v >> 8) & 0xff;
  }

  pushInt32(v: number) {
    this.ensure(4);
    this.buf[this.len++] = v & 0xff;
    this.buf[this.len++] = (v >> 8) & 0xff;
    this.buf[this.len++] = (v >> 16) & 0xff;
    this.buf[this.len++] = (v >> 24) & 0xff;
  }

  pushBytes(bytes: Uint8Array) {
    if (bytes.length === 0) return;
    this.ensure(bytes.length);
    this.buf.set(bytes, this.len);
    this.len += bytes.length;
  }

  toUint8Array(): Uint8Array {
    return this.buf.subarray(0, this.len);
  }
}

/**
 * Build a complete explored Terraria `.map` file from loaded world data and Section 1 tile bytes.
 */
export async function buildWorldMapFile(
  worldData: Pick<WldWorldData, 'version' | 'edition' | 'rawTileFrameImportant' | 'props'>,
  section1Bytes: Uint8Array,
  options: BuildWorldMapOptions = {}
): Promise<Uint8Array> {
  const props = worldData.props;
  if (!props) {
    throw new AppError('UNEXPECTED', '[TF_ERR:CORE_MAP_NO_WORLD_PROPS]');
  }

  const width = props.maxTilesX;
  const height = props.maxTilesY;
  if (width <= 0 || height <= 0) {
    throw new AppError('FILE_FORMAT', `[TF_ERR:CORE_MAP_BAD_WORLD_DIM|${width}|${height}]`);
  }

  const targetEdition: MapEdition =
    options.edition ?? (worldData.edition === 'xindong' ? 'xindong' : 'relogic');
  const baseVersion = clampSupportedMapVersion(options.targetVersion ?? worldData.version);
  const mapVersion =
    targetEdition === 'xindong' ? encodeXindongMapVersion(baseVersion) : baseVersion;
  const limits = getMapVersionLimits(mapVersion, targetEdition);

  const tfiRaw = worldData.rawTileFrameImportant;
  const tfiCount = tfiRaw.length >= 2 ? tfiRaw[0] | (tfiRaw[1] << 8) : 0;

  // Packed row-major map cell:
  // bits 0..2 = kind (1=tile, 2=wall, 3=water, 4=lava, 5=honey, 6=sky/hell, 7=underground)
  // bits 3..7 = paint (0..30)
  // bits 8..23 = typeId (tileId / wallId / underground tid)
  const packed = new Uint32Array(width * height);
  const surfaceY = Math.max(0, Math.floor(props.surfaceLayer || 0));
  const rockY = Math.max(surfaceY, Math.floor(props.rockLayer || surfaceY));
  const hellY = Math.max(0, height - 200);

  let p = 0;
  const len = section1Bytes.length;
  let x = 0;
  let y = 0;

  while (p < len && x < width) {
    const f1 = section1Bytes[p++];
    let f2 = 0;
    let f3 = 0;
    let f4 = 0;
    if (f1 & 1) {
      f2 = section1Bytes[p++];
      if (f2 & 1) {
        f3 = section1Bytes[p++];
        if (f3 & 1) {
          f4 = section1Bytes[p++];
        }
      }
    }

    const hasTile = (f1 & 2) !== 0;
    let tileId = 0;
    let tilePaint = 0;
    if (hasTile) {
      if (f1 & 32) {
        tileId = section1Bytes[p] | (section1Bytes[p + 1] << 8);
        p += 2;
      } else {
        tileId = section1Bytes[p++];
      }
      if (tileId < tfiCount && (tfiRaw[2 + (tileId >> 3)] & (1 << (tileId & 7))) !== 0) {
        p += 4; // frameX, frameY
      }
      if (f3 & 8) {
        tilePaint = section1Bytes[p++];
      }
    }

    const hasWall = (f1 & 4) !== 0;
    let wallLo = 0;
    let wallPaint = 0;
    if (hasWall) {
      wallLo = section1Bytes[p++];
      if (f3 & 16) {
        wallPaint = section1Bytes[p++];
      }
    }

    const liqType = (f1 & 24) >> 3;
    if (liqType !== 0) {
      p += 1; // liqAmount
    }

    let wallHi = 0;
    if (f3 & 64) {
      wallHi = section1Bytes[p++];
    }
    const wallId = hasWall ? ((wallHi << 8) | wallLo) : 0;

    const rleType = (f1 & 192) >> 6;
    let rle = 0;
    if (rleType === 1) {
      rle = section1Bytes[p++];
    } else if (rleType === 2) {
      rle = section1Bytes[p] | (section1Bytes[p + 1] << 8);
      p += 2;
    }

    const visibleTile = hasTile && tileId < limits.tileCount && (f4 & 2) === 0;
    const visibleWall = hasWall && wallId > 0 && wallId < limits.wallCount && (f4 & 4) === 0;

    let baseKind = 0;
    let baseTypeId = 0;
    let basePaint = 0;
    if (visibleTile) {
      baseKind = 1;
      baseTypeId = tileId & 0xffff;
      basePaint = tilePaint <= 30 ? tilePaint : 0;
    } else if (liqType !== 0) {
      baseKind = liqType === 2 ? 4 : liqType === 3 ? 5 : 3;
    } else if (visibleWall) {
      baseKind = 2;
      baseTypeId = wallId & 0xffff;
      basePaint = wallPaint <= 30 ? wallPaint : 0;
    }

    let count = 1 + rle;
    while (count > 0 && x < width) {
      if (baseKind !== 0) {
        packed[y * width + x] = baseKind | (basePaint << 3) | (baseTypeId << 8);
      } else {
        const bgKind = y < surfaceY || y >= hellY ? 6 : 7;
        const bgTid = bgKind === 7 && y < rockY ? 255 : 0;
        packed[y * width + x] = bgKind | (bgTid << 8);
      }

      count--;
      y++;
      if (y >= height) {
        y = 0;
        x++;
      }
    }
  }

  // Fill any trailing pixels if Section 1 ended slightly early
  while (x < width) {
    const bgKind = y < surfaceY || y >= hellY ? 6 : 7;
    const bgTid = bgKind === 7 && y < rockY ? 255 : 0;
    packed[y * width + x] = bgKind | (bgTid << 8);
    y++;
    if (y >= height) {
      y = 0;
      x++;
    }
  }

  const isXindong = targetEdition === 'xindong';
  const bodyBytes = isXindong
    ? await encodePackedToXindongChunks(packed, null, width, height, limits, surfaceY)
    : await encodePackedToPcRle(packed, null, width, height);
  const xindongCounts = isXindong ? buildXindongCompactOptionMap(limits) : null;

  return writeMapContainer(
    {
      version: mapVersion,
      edition: targetEdition,
      revision: 1,
      isFavorite: false,
      worldName: props.worldName || 'World',
      worldId: props.worldId,
      width,
      height,
      tileTypeCount: limits.tileCount,
      wallTypeCount: limits.wallCount,
      tileCounts: xindongCounts?.tileCounts,
      wallCounts: xindongCounts?.wallCounts,
    },
    bodyBytes
  );
}

/**
 * Decode and downsample a Terraria player `.map` file into an RGBA preview image.
 */
export async function decodeMapPreview(
  bytes: Uint8Array,
  palette?: WldMapPalette | null,
  maxPreviewSize = 1024,
): Promise<DecodedMapPreview> {
  const header = parseMapHeader(bytes);
  const fullW = header.maxTilesX;
  const fullH = header.maxTilesY;
  const totalPixels = fullW * fullH;
  const scale = Math.max(1, Math.ceil(Math.max(fullW, fullH) / maxPreviewSize));
  const outW = Math.max(1, Math.ceil(fullW / scale));
  const outH = Math.max(1, Math.ceil(fullH / scale));
  const rgba = new Uint8ClampedArray(outW * outH * 4);

  for (let p = 0; p < rgba.length; p += 4) {
    rgba[p] = 16;
    rgba[p + 1] = 19;
    rgba[p + 2] = 28;
    rgba[p + 3] = 255;
  }

  const bgPalette = palette?.bg ?? DEFAULT_FALLBACK_BG;
  const surfaceApprox = Math.max(1, Math.round(fullH * 0.25));
  const rockApprox = Math.max(surfaceApprox + 1, Math.round(fullH * 0.35));
  const hellStart = Math.max(rockApprox + 1, fullH - 200);
  const rowBg = buildRowBackgroundColors(fullH, surfaceApprox, rockApprox, bgPalette);
  const rowBgBytes = new Uint8Array(rowBg.buffer, rowBg.byteOffset, rowBg.byteLength);
  const tileColors = palette?.t;
  const wallColors = palette?.w;
  const liqColors = palette?.l ?? [0x093dbf, 0xfd2003, 0xfec214];

  const isChunked = detectChunkedMapBody(bytes, header);
  const { packed, lights } = isChunked
    ? await decodeXindongChunkedToPacked(bytes, header)
    : await decodePcRleToPacked(bytes, header);

  let exploredCount = 0;
  for (let y = 0; y < fullH; y++) {
    const rowOff = y * fullW;
    const sy = (y / scale) | 0;
    const sampleY = y % scale === 0 && sy < outH;
    for (let x = 0; x < fullW; x++) {
      const idx = rowOff + x;
      const val = packed[idx];
      const kind = val & 7;
      if (kind === 0) continue;
      exploredCount++;

      if (!sampleY || x % scale !== 0) continue;
      const sx = (x / scale) | 0;
      if (sx >= outW) continue;

      const paint = (val >> 3) & 31;
      const typeId = (val >> 8) & 0xffff;
      let baseRgb = 0;
      let useRowBg = false;
      if (kind === 1) {
        const mapped = tileColors ? tileColors[typeId] : 0x8b7e74;
        if (mapped && mapped > 0) baseRgb = mapped;
        else useRowBg = true;
      } else if (kind === 2) {
        const mapped = wallColors ? wallColors[typeId] : 0x3b3542;
        if (mapped && mapped > 0) baseRgb = mapped;
        else useRowBg = true;
      } else if (kind === 3 || kind === 4 || kind === 5) {
        baseRgb = liqColors[kind - 3] ?? 0x093dbf;
      } else {
        useRowBg = true;
      }

      let r = 0;
      let g = 0;
      let b = 0;
      if (useRowBg) {
        if (kind === 6) {
          const abgr =
            y >= hellStart
              ? lerpRgb(bgPalette[6], bgPalette[6], 0)
              : lerpRgb(bgPalette[0], bgPalette[1], Math.min(1, y / surfaceApprox));
          [r, g, b] = unpackAbgrRgb(abgr);
        } else if (kind === 7) {
          if (y >= hellStart) {
            [r, g, b] = unpackAbgrRgb(lerpRgb(bgPalette[6], bgPalette[6], 0));
          } else if (y < surfaceApprox) {
            const abgr =
              typeId === 0
                ? lerpRgb(bgPalette[4], bgPalette[5], 0.3)
                : lerpRgb(bgPalette[2], bgPalette[3], 0.5);
            [r, g, b] = unpackAbgrRgb(abgr);
          } else {
            const rOff = y * 4;
            r = rowBgBytes[rOff];
            g = rowBgBytes[rOff + 1];
            b = rowBgBytes[rOff + 2];
          }
        } else {
          const rOff = y * 4;
          r = rowBgBytes[rOff];
          g = rowBgBytes[rOff + 1];
          b = rowBgBytes[rOff + 2];
        }
      } else if ((kind === 1 || kind === 2) && paint > 0) {
        [r, g, b] = unpackAbgrRgb(applyPaintAbgr(baseRgb, paint, false));
      } else {
        r = (baseRgb >> 16) & 0xff;
        g = (baseRgb >> 8) & 0xff;
        b = baseRgb & 0xff;
      }

      const lf = lights[idx] / 255;
      const off = (sy * outW + sx) * 4;
      rgba[off] = Math.round(r * lf);
      rgba[off + 1] = Math.round(g * lf);
      rgba[off + 2] = Math.round(b * lf);
      rgba[off + 3] = 255;
    }
  }

  return {
    header,
    width: outW,
    height: outH,
    rgba,
    exploredCount: Math.min(totalPixels, exploredCount),
    totalPixels,
  };
}
