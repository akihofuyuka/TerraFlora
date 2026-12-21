/**
 * Terraria `servers.dat` (PC) & `dedServers.dat` (Mobile DR Studios) binary parser & serializer.
 *
 * PC `servers.dat` format (Terraria 1.4.5+):
 * - Header: int32 LE (version, e.g. 326)
 * - Repeated until EOF:
 *   - name: 7-bit length-prefixed UTF-8 string
 *   - ip:   7-bit length-prefixed UTF-8 string
 *   - port: int32 LE (1..65535)
 *
 * Mobile `dedServers.dat` format (Android / iOS DR Studios):
 * - Header: int32 LE (version, e.g. 329)
 * - Fixed slot array (10 slots by default), each slot:
 *   - worldName:  7-bit string (e.g. cached world name / placeholder; "" when slot empty)
 *   - ip:         7-bit string ("" when slot empty)
 *   - port:       int32 LE (0 when slot empty)
 *   - metaBytes:  9 raw bytes (cached server/world flags; all 0 before first join)
 *   - customName: 7-bit string (user-entered server nickname, may be "")
 *   - tailByte:   uint8 (0/1 flag, preserved losslessly)
 */

import { BinaryReader, BinaryWriter } from './binary';

export type ServersFileFormat = 'pc' | 'mobile-ded';

export interface ServerEntry {
  name: string;
  ip: string;
  port: number;
  /** Mobile dedServers.dat: cached world name/info slot field (preserved losslessly) */
  worldName?: string;
  /** Mobile dedServers.dat: user-defined custom label slot field */
  customName?: string;
  /** Mobile dedServers.dat: 9 raw metadata bytes preserved losslessly */
  metaBytes?: Uint8Array;
  /** Mobile dedServers.dat: trailing 1-byte flag preserved losslessly */
  tailByte?: number;
}

export interface ParsedServersFile {
  version: number;
  format?: ServersFileFormat;
  slotCount?: number;
  entries: ServerEntry[];
}

export function createEmptyServersFile(
  version = 329,
  format: ServersFileFormat = 'pc'
): ParsedServersFile {
  return {
    version,
    format,
    slotCount: format === 'mobile-ded' ? 10 : undefined,
    entries: [],
  };
}

function tryParsePcServers(bytes: Uint8Array): ParsedServersFile | null {
  try {
    const r = new BinaryReader(bytes);
    const version = r.readInt32();
    if (version <= 0 || version > 10000) return null;
    const entries: ServerEntry[] = [];
    while (r.remaining > 0) {
      const name = r.readString();
      const ip = r.readString();
      const port = r.readInt32();
      if (!ip || port < 1 || port > 65535) return null;
      if (/[\x00-\x1f]/.test(ip)) return null;
      entries.push({ name, ip, port });
    }
    return { version, format: 'pc', entries };
  } catch {
    return null;
  }
}

function tryParseMobileDedServers(bytes: Uint8Array): ParsedServersFile | null {
  try {
    const r = new BinaryReader(bytes);
    const version = r.readInt32();
    if (version <= 0 || version > 10000) return null;

    const entries: ServerEntry[] = [];
    let slotCount = 0;

    while (r.remaining > 0) {
      const worldName = r.readString();
      const ip = r.readString();
      const port = r.readInt32();
      if (r.remaining < 10) return null;
      const metaBytes = new Uint8Array(r.readBytes(9));
      const customName = r.readString();
      if (r.remaining < 1) return null;
      const tailByte = r.readUInt8();

      slotCount++;
      if (ip || port > 0) {
        if (port < 0 || port > 65535) return null;
        if (/[\x00-\x1f]/.test(ip)) return null;
        entries.push({
          name: customName || worldName || ip,
          ip,
          port: port || 7777,
          worldName,
          customName,
          metaBytes,
          tailByte,
        });
      }
    }

    if (slotCount === 0) return null;
    return { version, format: 'mobile-ded', slotCount, entries };
  } catch {
    return null;
  }
}

export function parseServersDat(bytes: Uint8Array): ParsedServersFile {
  if (!bytes || bytes.length < 4) {
    throw new Error('Invalid servers.dat: file too short');
  }
  const pc = tryParsePcServers(bytes);
  if (pc) return pc;

  const mobile = tryParseMobileDedServers(bytes);
  if (mobile) return mobile;

  throw new Error('Unrecognized servers.dat / dedServers.dat binary format');
}

export function serializeServersDat(file: ParsedServersFile): Uint8Array {
  const w = new BinaryWriter();
  w.writeInt32(Math.max(1, Math.floor(file.version || 329)));

  if (file.format === 'mobile-ded') {
    const active = file.entries.filter((item) => item.ip.trim().length > 0);
    const totalSlots = Math.max(file.slotCount ?? 10, active.length);

    for (let i = 0; i < totalSlots; i++) {
      const item = active[i];
      if (!item) {
        // Empty 17-byte slot
        w.writeString('');
        w.writeString('');
        w.writeInt32(0);
        w.writeBytes(new Uint8Array(9));
        w.writeString('');
        w.writeUInt8(0);
        continue;
      }

      const ip = item.ip.trim();
      const port = Math.max(1, Math.min(65535, Math.floor(item.port || 7777)));
      const worldName = item.worldName ?? '';
      const customName =
        item.customName !== undefined
          ? item.customName
          : worldName && item.name === worldName
            ? ''
            : item.name.trim();
      const meta =
        item.metaBytes && item.metaBytes.length === 9 ? item.metaBytes : new Uint8Array(9);
      const tailByte = typeof item.tailByte === 'number' ? item.tailByte & 0xff : 0;

      w.writeString(worldName);
      w.writeString(ip);
      w.writeInt32(port);
      w.writeBytes(meta);
      w.writeString(customName);
      w.writeUInt8(tailByte);
    }

    return w.toUint8Array();
  }

  for (const item of file.entries) {
    const ip = item.ip.trim();
    if (!ip) continue;
    const name = item.name.trim() || ip;
    const port = Math.max(1, Math.min(65535, Math.floor(item.port || 7777)));
    w.writeString(name);
    w.writeString(ip);
    w.writeInt32(port);
  }
  return w.toUint8Array();
}
