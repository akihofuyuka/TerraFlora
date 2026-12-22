import { formatByteSize } from "../../utils/format";
import type {
  WldCreativePowerEntry,
  WldWorldProperties,
  WorldSizeKind,
} from "./types";

export function matchSequenceAt(source: Uint8Array, target: Uint8Array, offset: number): boolean {
  if (offset < 0 || offset + target.length > source.length) return false;
  for (let i = 0; i < target.length; i++) {
    if (source[offset + i] !== target[i]) return false;
  }
  return true;
}

export function indexOfSequence(source: Uint8Array, target: Uint8Array, maxStart: number): number {
  const limit = Math.min(source.length - target.length, maxStart);
  for (let i = 0; i <= limit; i++) {
    if (matchSequenceAt(source, target, i)) return i;
  }
  return -1;
}

export function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export function toInt(val: unknown, min = -2147483648, max = 2147483647, fallback = 0): number {
  const n = typeof val === "number" ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  const truncated = Math.trunc(n);
  return Math.max(min, Math.min(max, truncated));
}

export function toFloat(val: unknown, fallback = 0): number {
  const n = typeof val === "number" ? val : Number(val);
  return Number.isFinite(n) ? n : fallback;
}

export function formatWorldUuid(uuid: Uint8Array): string {
  if (!uuid || uuid.length !== 16) return "-";
  const hex = (b: number) => b.toString(16).padStart(2, "0");
  // .NET Guid: 前 4、2、2 字节为小端序，后 8 字节为大端序
  const p1 = `${hex(uuid[3])}${hex(uuid[2])}${hex(uuid[1])}${hex(uuid[0])}`;
  const p2 = `${hex(uuid[5])}${hex(uuid[4])}`;
  const p3 = `${hex(uuid[7])}${hex(uuid[6])}`;
  const p4 = `${hex(uuid[8])}${hex(uuid[9])}`;
  const p5 = `${hex(uuid[10])}${hex(uuid[11])}${hex(uuid[12])}${hex(uuid[13])}${hex(uuid[14])}${hex(uuid[15])}`;
  return `${p1}-${p2}-${p3}-${p4}-${p5}`;
}

export function parseWorldUuid(input: string): Uint8Array | null {
  const cleaned = input.trim().replace(/^\{|\}$/g, "").replace(/-/g, "");
  if (!/^[0-9a-fA-F]{32}$/.test(cleaned)) return null;
  const raw = new Uint8Array(16);
  for (let i = 0; i < 16; i++) {
    raw[i] = Number.parseInt(cleaned.slice(i * 2, i * 2 + 2), 16);
  }
  const out = new Uint8Array(16);
  out[0] = raw[3];
  out[1] = raw[2];
  out[2] = raw[1];
  out[3] = raw[0];
  out[4] = raw[5];
  out[5] = raw[4];
  out[6] = raw[7];
  out[7] = raw[6];
  for (let i = 8; i < 16; i++) {
    out[i] = raw[i];
  }
  return out;
}

export function generateRandomWorldUuid(): Uint8Array {
  let uuidStr = "";
  if (typeof globalThis.crypto?.randomUUID === "function") {
    uuidStr = globalThis.crypto.randomUUID();
  } else {
    const bytes = new Uint8Array(16);
    if (typeof globalThis.crypto?.getRandomValues === "function") {
      globalThis.crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const h = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    uuidStr = `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  }
  return parseWorldUuid(uuidStr)!;
}

export function formatDotNetTimestamp(binary: bigint): string {
  if (!binary || binary === 0n) return "-";
  // .NET DateTime.ToBinary() 低 62 位为自 0001-01-01 00:00:00 起的 ticks (100ns)
  const ticks = binary & ((1n << 62n) - 1n);
  const unixEpochTicks = 621355968000000000n;
  const ms = Number((ticks - unixEpochTicks) / 10000n);
  if (!Number.isFinite(ms)) return "-";
  const date = new Date(ms);
  if (Number.isNaN(date.getTime()) || date.getUTCFullYear() < 2000 || date.getUTCFullYear() > 2100) {
    return "-";
  }
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  return `${y}-${m}-${d} ${hh}:${mm}`;
}

export function dotNetTimestampToLocalInput(binary: bigint): string {
  const text = formatDotNetTimestamp(binary);
  return text === "-" ? "" : text.replace(" ", "T");
}

export function localInputToDotNetTimestamp(value: string, prevBinary: bigint = 0n): bigint {
  const trimmed = value.trim();
  if (!trimmed) return 0n;
  const date = new Date(trimmed);
  const ms = date.getTime();
  if (Number.isNaN(ms)) return prevBinary;
  const unixEpochTicks = 621355968000000000n;
  const ticks = BigInt(ms) * 10000n + unixEpochTicks;
  const kindBits = prevBinary !== 0n ? prevBinary & (3n << 62n) : 1n << 62n;
  return kindBits | (ticks & ((1n << 62n) - 1n));
}

export function getWorldSizeKind(
  maxTilesX: number | null,
  maxTilesY: number | null
): WorldSizeKind | null {
  if (!maxTilesX || !maxTilesY || maxTilesX <= 0 || maxTilesY <= 0) return null;
  if (maxTilesX === 4200 && maxTilesY === 1200) return "small";
  if (maxTilesX === 6400 && maxTilesY === 1800) return "medium";
  if (maxTilesX === 8400 && maxTilesY === 2400) return "large";
  return "custom";
}

export function formatFullWorldSeed(props: WldWorldProperties, version: number): string | null {
  if (version < 179 || !props.seed) return null;
  let sizeCode = 0;
  if (props.maxTilesX === 4200 && props.maxTilesY === 1200) sizeCode = 1;
  else if (props.maxTilesX === 6400 && props.maxTilesY === 1800) sizeCode = 2;
  else if (props.maxTilesX === 8400 && props.maxTilesY === 2400) sizeCode = 3;
  if (sizeCode === 0) return null;

  const diffCode = Math.max(1, Math.min(4, toInt(props.gameMode) + 1));
  const evilCode = props.isCrimson ? 2 : 1;

  if (version >= 289) {
    let mask = 0;
    if (props.drunkWorld) mask |= 1;
    if (props.notTheBeesWorld) mask |= 2;
    if (props.getGoodWorld) mask |= 4;
    if (props.tenthAnniversaryWorld) mask |= 8;
    if (props.dontStarveWorld) mask |= 16;
    if (props.remixWorld) mask |= 32;
    if (props.noTrapsWorld) mask |= 64;
    if (props.zenithWorld) mask |= 255;
    if (props.skyblockWorld) mask |= 256;
    return `${sizeCode}.${diffCode}.${evilCode}.${mask}.${props.seed}`;
  }
  return `${sizeCode}.${diffCode}.${evilCode}.${props.seed}`;
}

export function formatWorldClock(time: number, dayTime: boolean): string {
  const baseSeconds = dayTime ? 4.5 * 3600 : 19.5 * 3600;
  const maxTime = dayTime ? 54000 : 32400;
  const clamped = Math.max(0, Math.min(maxTime, Number.isFinite(time) ? time : 0));
  const totalSeconds = Math.floor(baseSeconds + clamped) % 86400;
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

export function getCreativePowerBool(entries: WldCreativePowerEntry[], id: number): boolean {
  const entry = entries.find((e) => e.id === id && e.kind === "bool");
  return entry ? Boolean(entry.value) : false;
}

export function setCreativePowerBool(entries: WldCreativePowerEntry[], id: number, val: boolean): void {
  const existing = entries.find((e) => e.id === id && e.kind === "bool");
  if (existing) {
    existing.value = val;
  } else {
    entries.push({ id, kind: "bool", value: val });
  }
}

export function getCreativePowerFloat(entries: WldCreativePowerEntry[], id: number, fallback = 0): number {
  const entry = entries.find((e) => e.id === id && e.kind === "float");
  return entry && typeof entry.value === "number" ? entry.value : fallback;
}

export function setCreativePowerFloat(entries: WldCreativePowerEntry[], id: number, val: number): void {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(val) ? val : 0));
  const existing = entries.find((e) => e.id === id && e.kind === "float");
  if (existing) {
    existing.value = clamped;
  } else {
    entries.push({ id, kind: "float", value: clamped });
  }
}

export function formatFileSize(bytes: number): string {
  return formatByteSize(bytes);
}
