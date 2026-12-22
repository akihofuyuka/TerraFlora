/**
 * 轻量级纯 TypeScript ZIP 编解码器（支持 STORE 与 DEFLATE-raw，完整 UTF-8 文件名支持）
 * 兼容 Windows 资源管理器、7-Zip、macOS 归档实用工具及各类标准 ZIP 工具。
 */

export interface ZipEntryInput {
  /** ZIP 内部相对路径，统一使用 `/` 分隔 */
  path: string;
  /** 文件原始字节 */
  data: Uint8Array;
  /** 修改时间（毫秒时间戳，可选） */
  modifiedMs?: number;
}

export interface ZipEntryOutput {
  path: string;
  data: Uint8Array;
  size: number;
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function toDosTimeDate(ms?: number): { dosTime: number; dosDate: number } {
  const d = new Date(ms && Number.isFinite(ms) ? ms : Date.now());
  const year = Math.max(1980, Math.min(2107, d.getFullYear()));
  const dosTime =
    ((d.getHours() & 0x1f) << 11) |
    ((d.getMinutes() & 0x3f) << 5) |
    ((Math.floor(d.getSeconds() / 2)) & 0x1f);
  const dosDate =
    (((year - 1980) & 0x7f) << 9) |
    (((d.getMonth() + 1) & 0x0f) << 5) |
    (d.getDate() & 0x1f);
  return { dosTime, dosDate };
}

function normalizeZipPath(raw: string): string {
  return raw
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .split('/')
    .filter((seg) => seg && seg !== '.' && seg !== '..')
    .join('/');
}

async function tryDeflateRaw(data: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined' || data.length < 64) return null;
  try {
    const cs = new CompressionStream('deflate-raw');
    const writer = cs.writable.getWriter();
    const copy = new Uint8Array(data.byteLength);
    copy.set(data);
    void writer.write(copy).then(() => writer.close());
    const buf = await new Response(cs.readable).arrayBuffer();
    const out = new Uint8Array(buf);
    return out.length < data.length ? out : null;
  } catch {
    return null;
  }
}

async function inflateRaw(data: Uint8Array, maxBytes: number): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('DecompressionStream is not supported in this environment');
  }
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  const writePromise = writer.write(copy).then(() => writer.close());

  const reader = ds.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (!value || value.length === 0) continue;
      total += value.length;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new Error('ZIP archive exceeds maximum uncompressed size limit');
      }
      chunks.push(value);
    }
  } finally {
    await writePromise.catch(() => {});
  }

  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

const MAX_ZIP_ENTRIES = 0xffff;
const DEFAULT_MAX_UNCOMPRESSED_BYTES = 2 * 1024 * 1024 * 1024; // 2 GB

/** 将多个文件条目打包为标准 ZIP 字节流（支持 AbortSignal 中断） */
export async function createZip(
  entries: ZipEntryInput[],
  options?: { signal?: AbortSignal; onProgress?: (done: number, total: number) => void }
): Promise<Uint8Array> {
  if (entries.length > MAX_ZIP_ENTRIES) {
    throw new Error(`ZIP entry count exceeds limit (${MAX_ZIP_ENTRIES})`);
  }
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;
  let count = 0;
  const total = entries.length;

  for (let idx = 0; idx < entries.length; idx++) {
    if (options?.signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    const entry = entries[idx];
    const path = normalizeZipPath(entry.path);
    if (!path) continue;
    const nameBytes = encoder.encode(path);
    const rawData = entry.data;
    const deflated = await tryDeflateRaw(rawData);
    const method = deflated ? 8 : 0;
    const payload = deflated ?? rawData;
    const crc = crc32(rawData);
    const { dosTime, dosDate } = toDosTimeDate(entry.modifiedMs);
    const utf8Flag = 0x0800;

    // Local File Header (30 bytes + name)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, utf8Flag, true);
    lv.setUint16(8, method, true);
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, payload.length, true);
    lv.setUint32(22, rawData.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    // Central Directory Header (46 bytes + name)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, utf8Flag, true);
    cv.setUint16(10, method, true);
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, payload.length, true);
    cv.setUint32(24, rawData.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    localParts.push(localHeader, payload);
    centralParts.push(centralHeader);
    offset += localHeader.length + payload.length;
    count++;
    options?.onProgress?.(idx + 1, total);
  }

  const centralSize = centralParts.reduce((sum, p) => sum + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, count, true);
  ev.setUint16(10, count, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalSize = offset + centralSize + eocd.length;
  const result = new Uint8Array(totalSize);
  let cursor = 0;
  for (const part of localParts) {
    result.set(part, cursor);
    cursor += part.length;
  }
  for (const part of centralParts) {
    result.set(part, cursor);
    cursor += part.length;
  }
  result.set(eocd, cursor);
  return result;
}

/** 解析标准 ZIP 字节流（支持 STORE 与 DEFLATE，含 CRC-32 与总解压体积上限校验） */
export async function parseZip(
  zipBytes: Uint8Array,
  options?: { maxUncompressedBytes?: number; maxEntries?: number }
): Promise<ZipEntryOutput[]> {
  const maxUncompressed = options?.maxUncompressedBytes ?? DEFAULT_MAX_UNCOMPRESSED_BYTES;
  const maxEntries = options?.maxEntries ?? 10000;
  if (zipBytes.length < 22) {
    throw new Error('Invalid ZIP archive: file too small');
  }
  const view = new DataView(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength);

  // 从末尾向前查找 End of Central Directory (0x06054b50)
  const minPos = Math.max(0, zipBytes.length - 65557);
  let eocdOffset = -1;
  for (let i = zipBytes.length - 22; i >= minPos; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error('Invalid ZIP archive: EOCD record not found');
  }

  const entryCount = view.getUint16(eocdOffset + 10, true);
  if (entryCount > maxEntries) {
    throw new Error(`ZIP archive exceeds maximum entry count (${maxEntries})`);
  }
  const centralOffset = view.getUint32(eocdOffset + 16, true);
  const decoder = new TextDecoder('utf-8');
  const entries: ZipEntryOutput[] = [];
  let pos = centralOffset;
  let totalUncompressed = 0;

  for (let i = 0; i < entryCount; i++) {
    if (pos + 46 > zipBytes.length || view.getUint32(pos, true) !== 0x02014b50) {
      throw new Error('Invalid ZIP archive: corrupt central directory');
    }
    const method = view.getUint16(pos + 10, true);
    const expectedCrc = view.getUint32(pos + 16, true);
    const compressedSize = view.getUint32(pos + 20, true);
    const uncompressedSize = view.getUint32(pos + 24, true);
    const nameLen = view.getUint16(pos + 28, true);
    const extraLen = view.getUint16(pos + 30, true);
    const commentLen = view.getUint16(pos + 32, true);
    const localHeaderOffset = view.getUint32(pos + 42, true);

    const rawName = decoder.decode(zipBytes.subarray(pos + 46, pos + 46 + nameLen));
    pos += 46 + nameLen + extraLen + commentLen;

    // 跳过目录条目
    if (rawName.endsWith('/')) continue;
    const cleanPath = normalizeZipPath(rawName);
    if (!cleanPath) continue;

    if (uncompressedSize > maxUncompressed || totalUncompressed + uncompressedSize > maxUncompressed) {
      throw new Error('ZIP archive exceeds maximum uncompressed size limit');
    }

    if (localHeaderOffset + 30 > zipBytes.length || view.getUint32(localHeaderOffset, true) !== 0x04034b50) {
      throw new Error(`Invalid ZIP archive: corrupt local header for ${cleanPath}`);
    }
    const localNameLen = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > zipBytes.length) {
      throw new Error(`Invalid ZIP archive: truncated entry ${cleanPath}`);
    }

    const compressed = zipBytes.subarray(dataStart, dataEnd);
    let data: Uint8Array;
    if (method === 0) {
      data = compressed.slice();
    } else if (method === 8) {
      data = await inflateRaw(compressed, maxUncompressed - totalUncompressed);
    } else {
      throw new Error(`Unsupported ZIP compression method ${method} for ${cleanPath}`);
    }

    totalUncompressed += data.length;
    if (totalUncompressed > maxUncompressed) {
      throw new Error('ZIP archive exceeds maximum uncompressed size limit');
    }
    if (crc32(data) !== expectedCrc) {
      throw new Error(`ZIP CRC-32 mismatch for ${cleanPath}`);
    }

    entries.push({
      path: cleanPath,
      data,
      size: uncompressedSize || data.length,
    });
  }

  return entries;
}
