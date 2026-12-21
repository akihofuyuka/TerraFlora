/**
 * Terraria `achievements.dat` AES-128-CBC + BSON lossless parser & serializer.
 *
 * Format verified across PC, Android Global, and Android CN (1.4.4 / 1.4.5):
 * - Encryption: AES-128-CBC with Key = IV = ASCII("RELOGIC-TERRARIA") (16 bytes), PKCS7 padding
 * - Payload: BSON 1.0 document mapping achievement ID -> { Conditions: { <condKey>: { Completed: bool, Value?: int32|double } } }
 */

const ACHIEVEMENTS_KEY_BYTES = new Uint8Array([
  0x52, 0x45, 0x4c, 0x4f, 0x47, 0x49, 0x43, 0x2d,
  0x54, 0x45, 0x52, 0x52, 0x41, 0x52, 0x49, 0x41,
]); // "RELOGIC-TERRARIA"

const STEAM_ID64_BASE = 76561197960265728n;

/**
 * Derive the 16-byte AES-128-CBC key/IV for Steam Cloud `achievements-steam.dat`:
 * Terraria repeats the 8-byte little-endian SteamID64 twice.
 * Accepts either Steam32 accountId (folder name under Steam/userdata/) or full SteamID64.
 */
export function deriveSteamAchievementsKey(steamAccountId: string): Uint8Array {
  const digits = steamAccountId.trim();
  if (!/^\d+$/.test(digits)) {
    throw new Error(`Invalid Steam account ID: ${steamAccountId}`);
  }
  const raw = BigInt(digits);
  const steamId64 = raw >= STEAM_ID64_BASE ? raw : STEAM_ID64_BASE + raw;
  const out = new Uint8Array(16);
  const view = new DataView(out.buffer);
  view.setBigUint64(0, steamId64, true);
  view.setBigUint64(8, steamId64, true);
  return out;
}

export interface AchievementsCryptoOptions {
  /** Steam32 userdata folder ID or SteamID64 when reading/writing `achievements-steam.dat` */
  steamAccountId?: string;
}

function resolveAchievementsKeyBytes(options?: AchievementsCryptoOptions): Uint8Array {
  if (options?.steamAccountId) {
    return deriveSteamAchievementsKey(options.steamAccountId);
  }
  return ACHIEVEMENTS_KEY_BYTES;
}

export const NUMERIC_ACHIEVEMENT_TARGETS: Record<string, number> = {
  BULLDOZER: 10000,
  FREQUENT_FLYER: 10000,
  MARATHON_MEDALIST: 1106688,
  GOOD_LITTLE_SLAVE: 10,
  TROUT_MONKEY: 25,
  FAST_AND_FISHIOUS: 50,
  SUPREME_HELPER_MINION: 200,
  CONSERVATIONIST: 100,
};

// ---------------------------------------------------------------------------
// AES-128-CBC (Web Crypto API)
// ---------------------------------------------------------------------------

async function getAchievementsKey(
  usage: KeyUsage,
  keyBytes: Uint8Array
): Promise<CryptoKey> {
  const copy = new Uint8Array(keyBytes);
  return globalThis.crypto.subtle.importKey(
    'raw',
    copy.buffer as ArrayBuffer,
    { name: 'AES-CBC' },
    false,
    [usage]
  );
}

export async function decryptAchievements(
  rawEncrypted: Uint8Array,
  options?: AchievementsCryptoOptions
): Promise<Uint8Array> {
  if (!rawEncrypted || rawEncrypted.length < 16 || rawEncrypted.length % 16 !== 0) {
    throw new Error('Invalid achievements.dat length');
  }
  const keyBytes = resolveAchievementsKeyBytes(options);
  const key = await getAchievementsKey('decrypt', keyBytes);
  const copy = new Uint8Array(rawEncrypted);
  const ivCopy = new Uint8Array(keyBytes);
  const plainBuf = await globalThis.crypto.subtle.decrypt(
    { name: 'AES-CBC', iv: ivCopy.buffer as ArrayBuffer },
    key,
    copy.buffer as ArrayBuffer
  );
  return new Uint8Array(plainBuf);
}

export async function encryptAchievements(
  plainBson: Uint8Array,
  options?: AchievementsCryptoOptions
): Promise<Uint8Array> {
  const keyBytes = resolveAchievementsKeyBytes(options);
  const key = await getAchievementsKey('encrypt', keyBytes);
  const copy = new Uint8Array(plainBson);
  const ivCopy = new Uint8Array(keyBytes);
  const encBuf = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-CBC', iv: ivCopy.buffer as ArrayBuffer },
    key,
    copy.buffer as ArrayBuffer
  );
  return new Uint8Array(encBuf);
}

// ---------------------------------------------------------------------------
// Lossless Typed BSON 1.0 Codec
// ---------------------------------------------------------------------------

export type BsonEntry =
  | { key: string; type: 0x01; value: number }
  | { key: string; type: 0x02; value: string }
  | { key: string; type: 0x03; value: BsonDoc }
  | { key: string; type: 0x04; value: BsonDoc }
  | { key: string; type: 0x08; value: boolean }
  | { key: string; type: 0x0a; value: null }
  | { key: string; type: 0x10; value: number }
  | { key: string; type: 0x12; value: bigint };

export interface BsonDoc {
  entries: BsonEntry[];
}

const textDecoder = new TextDecoder('utf-8');
const textEncoder = new TextEncoder();

export function parseBsonDocument(bytes: Uint8Array, offset = 0): { doc: BsonDoc; bytesRead: number } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (offset + 5 > bytes.length) {
    throw new Error('Truncated BSON document header');
  }
  const docLen = view.getInt32(offset, true);
  if (docLen < 5 || offset + docLen > bytes.length) {
    throw new Error(`Invalid BSON document length: ${docLen}`);
  }
  const end = offset + docLen - 1;
  if (bytes[end] !== 0) {
    throw new Error('Missing BSON document terminator byte');
  }

  let p = offset + 4;
  const entries: BsonEntry[] = [];

  while (p < end) {
    const type = bytes[p++];
    let z = p;
    while (z < end && bytes[z] !== 0) z++;
    if (z >= end) throw new Error('Unterminated BSON key string');
    const key = textDecoder.decode(bytes.subarray(p, z));
    p = z + 1;

    switch (type) {
      case 0x01: {
        const value = view.getFloat64(p, true);
        p += 8;
        entries.push({ key, type: 0x01, value });
        break;
      }
      case 0x02: {
        const strLen = view.getInt32(p, true);
        p += 4;
        const value = textDecoder.decode(bytes.subarray(p, p + strLen - 1));
        p += strLen;
        entries.push({ key, type: 0x02, value });
        break;
      }
      case 0x03:
      case 0x04: {
        const sub = parseBsonDocument(bytes, p);
        p += sub.bytesRead;
        entries.push({ key, type, value: sub.doc });
        break;
      }
      case 0x08: {
        const value = bytes[p++] !== 0;
        entries.push({ key, type: 0x08, value });
        break;
      }
      case 0x0a: {
        entries.push({ key, type: 0x0a, value: null });
        break;
      }
      case 0x10: {
        const value = view.getInt32(p, true);
        p += 4;
        entries.push({ key, type: 0x10, value });
        break;
      }
      case 0x12: {
        const value = view.getBigInt64(p, true);
        p += 8;
        entries.push({ key, type: 0x12, value });
        break;
      }
      default:
        throw new Error(`Unsupported BSON type 0x${type.toString(16)} for key "${key}"`);
    }
  }

  return { doc: { entries }, bytesRead: docLen };
}

export function serializeBsonDocument(doc: BsonDoc): Uint8Array {
  const chunks: Uint8Array[] = [];
  let bodyLen = 0;

  for (const entry of doc.entries) {
    const keyBytes = textEncoder.encode(entry.key);
    let valBytes: Uint8Array;
    switch (entry.type) {
      case 0x01: {
        valBytes = new Uint8Array(8);
        new DataView(valBytes.buffer).setFloat64(0, entry.value, true);
        break;
      }
      case 0x02: {
        const strBytes = textEncoder.encode(entry.value);
        valBytes = new Uint8Array(4 + strBytes.length + 1);
        new DataView(valBytes.buffer).setInt32(0, strBytes.length + 1, true);
        valBytes.set(strBytes, 4);
        break;
      }
      case 0x03:
      case 0x04: {
        valBytes = serializeBsonDocument(entry.value);
        break;
      }
      case 0x08: {
        valBytes = new Uint8Array([entry.value ? 1 : 0]);
        break;
      }
      case 0x0a: {
        valBytes = new Uint8Array(0);
        break;
      }
      case 0x10: {
        valBytes = new Uint8Array(4);
        new DataView(valBytes.buffer).setInt32(0, entry.value | 0, true);
        break;
      }
      case 0x12: {
        valBytes = new Uint8Array(8);
        new DataView(valBytes.buffer).setBigInt64(0, entry.value, true);
        break;
      }
    }

    const row = new Uint8Array(1 + keyBytes.length + 1 + valBytes.length);
    row[0] = entry.type;
    row.set(keyBytes, 1);
    row[1 + keyBytes.length] = 0;
    row.set(valBytes, 2 + keyBytes.length);
    chunks.push(row);
    bodyLen += row.length;
  }

  const totalLen = 4 + bodyLen + 1;
  const out = new Uint8Array(totalLen);
  new DataView(out.buffer).setInt32(0, totalLen, true);
  let pos = 4;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }
  out[totalLen - 1] = 0;
  return out;
}

// ---------------------------------------------------------------------------
// High-Level Achievements Model
// ---------------------------------------------------------------------------

export interface ParsedAchievementsFile {
  root: BsonDoc;
  /** Preserved when parsed from Steam Cloud `achievements-steam.dat` so write-back uses the same user key */
  steamAccountId?: string;
}

export interface AchievementNumericCondition {
  key: string;
  value: number;
  max: number;
  isDouble: boolean;
}

export interface AchievementSummary {
  id: string;
  displayName: string;
  completed: boolean;
  completedConditions: number;
  totalConditions: number;
  numericCondition: AchievementNumericCondition | null;
}

export async function parseAchievementsBytes(
  encrypted: Uint8Array,
  options?: AchievementsCryptoOptions
): Promise<ParsedAchievementsFile> {
  const plain = await decryptAchievements(encrypted, options);
  const { doc } = parseBsonDocument(plain, 0);
  return { root: doc, steamAccountId: options?.steamAccountId };
}

export async function serializeAchievementsBytes(
  file: ParsedAchievementsFile,
  options?: AchievementsCryptoOptions
): Promise<Uint8Array> {
  const plain = serializeBsonDocument(file.root);
  const steamAccountId = options?.steamAccountId ?? file.steamAccountId;
  return encryptAchievements(plain, steamAccountId ? { steamAccountId } : undefined);
}

export function formatAchievementIdAsTitle(id: string): string {
  return id
    .toLowerCase()
    .split('_')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function getConditionsDoc(achEntry: BsonEntry): BsonDoc | null {
  if (achEntry.type !== 0x03) return null;
  const condEntry = achEntry.value.entries.find((e) => e.key === 'Conditions');
  if (!condEntry || condEntry.type !== 0x03) return null;
  return condEntry.value;
}

export function listAchievements(file: ParsedAchievementsFile): AchievementSummary[] {
  const list: AchievementSummary[] = [];
  for (const entry of file.root.entries) {
    const condsDoc = getConditionsDoc(entry);
    if (!condsDoc) continue;

    let completedConditions = 0;
    let totalConditions = 0;
    let numericCondition: AchievementNumericCondition | null = null;

    for (const cond of condsDoc.entries) {
      if (cond.type !== 0x03) continue;
      totalConditions++;
      const compField = cond.value.entries.find((e) => e.key === 'Completed');
      if (compField?.type === 0x08 && compField.value) {
        completedConditions++;
      }
      const valField = cond.value.entries.find((e) => e.key === 'Value');
      if (valField && (valField.type === 0x10 || valField.type === 0x01)) {
        const knownMax = NUMERIC_ACHIEVEMENT_TARGETS[entry.key] ?? Math.max(1, valField.value);
        numericCondition = {
          key: cond.key,
          value: valField.value,
          max: knownMax,
          isDouble: valField.type === 0x01,
        };
      }
    }

    list.push({
      id: entry.key,
      displayName: formatAchievementIdAsTitle(entry.key),
      completed: totalConditions > 0 && completedConditions === totalConditions,
      completedConditions,
      totalConditions,
      numericCondition,
    });
  }
  return list;
}

export function setAchievementCompleted(
  file: ParsedAchievementsFile,
  id: string,
  completed: boolean
): void {
  const entry = file.root.entries.find((e) => e.key === id);
  if (!entry) return;
  const condsDoc = getConditionsDoc(entry);
  if (!condsDoc) return;

  const targetMax = NUMERIC_ACHIEVEMENT_TARGETS[id];

  for (const cond of condsDoc.entries) {
    if (cond.type !== 0x03) continue;
    for (const field of cond.value.entries) {
      if (field.key === 'Completed' && field.type === 0x08) {
        field.value = completed;
      } else if (field.key === 'Value' && (field.type === 0x10 || field.type === 0x01)) {
        if (completed) {
          if (targetMax !== undefined && field.value < targetMax) {
            field.value = targetMax;
          }
        } else {
          field.value = 0;
        }
      }
    }
  }
}

export function setAchievementNumericValue(
  file: ParsedAchievementsFile,
  id: string,
  rawValue: number
): void {
  const entry = file.root.entries.find((e) => e.key === id);
  if (!entry) return;
  const condsDoc = getConditionsDoc(entry);
  if (!condsDoc) return;

  const targetMax = NUMERIC_ACHIEVEMENT_TARGETS[id];
  const safeVal = Number.isFinite(rawValue) ? Math.max(0, rawValue) : 0;

  for (const cond of condsDoc.entries) {
    if (cond.type !== 0x03) continue;
    const valField = cond.value.entries.find((e) => e.key === 'Value');
    if (!valField || (valField.type !== 0x10 && valField.type !== 0x01)) continue;
    const nextVal = valField.type === 0x10 ? Math.round(safeVal) : safeVal;
    valField.value = nextVal;
    if (targetMax !== undefined) {
      const compField = cond.value.entries.find((e) => e.key === 'Completed');
      if (compField?.type === 0x08) {
        compField.value = nextVal >= targetMax;
      }
    }
  }
}

export function setAllAchievementsCompleted(
  file: ParsedAchievementsFile,
  completed: boolean
): void {
  for (const entry of file.root.entries) {
    setAchievementCompleted(file, entry.key, completed);
  }
}
