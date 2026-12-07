import { BinaryReader, BinaryWriter } from "./binary";

export const STANDARD_CHEST_SLOTS = 40;
const SPARSE_CHEST_THRESHOLD = 200;
const ZERO_SLOT_BYTES = new Uint8Array(8192);

export interface WldChestItem {
  stack: number;
  id: number;
  prefix: number;
}

export interface WldChestOverflowItem extends WldChestItem {
  slot: number;
}

export interface WldChest {
  x: number;
  y: number;
  name: string;
  maxItems: number;
  items: WldChestItem[];
  overflowItems?: WldChestOverflowItem[];
}

export interface OversizedChestsReport {
  affectedCount: number;
  maxSlots: number;
  reclaimableBytes: number;
}

export interface RepairOversizedChestsResult {
  repairedCount: number;
  rescuedItems: number;
  droppedItems: number;
  reclaimedBytes: number;
}

export interface WldChestsSection {
  legacyMaxItems: number;
  chests: WldChest[];
}

export interface WldSign {
  text: string;
  x: number;
  y: number;
}

export interface WldTownNpc {
  spriteId: number;
  rawTypeName: string | null;
  displayName: string;
  posX: number;
  posY: number;
  isHomeless: boolean;
  homeX: number;
  homeY: number;
  variationBits: number;
  variationIndex: number;
  homelessDespawn: boolean;
}

export interface WldMob {
  spriteId: number;
  rawTypeName: string | null;
  posX: number;
  posY: number;
}

export interface WldNpcsSection {
  shimmeredTownNpcs: number[];
  townNpcs: WldTownNpc[];
  mobs: WldMob[];
}

export interface WldBestiaryKill {
  key: string;
  count: number;
}

export interface WldBestiary {
  kills: WldBestiaryKill[];
  sightings: string[];
  chats: string[];
}

function safeInt(val: number, fallback = 0): number {
  return Number.isFinite(val) ? Math.trunc(val) : fallback;
}

function safeFloat(val: number, fallback = 0): number {
  return Number.isFinite(val) ? val : fallback;
}

function writeZeroInt16s(w: BinaryWriter, count: number): void {
  let remainingBytes = count * 2;
  while (remainingBytes > 0) {
    if (remainingBytes >= ZERO_SLOT_BYTES.length) {
      w.writeBytes(ZERO_SLOT_BYTES);
      remainingBytes -= ZERO_SLOT_BYTES.length;
    } else {
      w.writeBytes(ZERO_SLOT_BYTES.subarray(0, remainingBytes));
      remainingBytes = 0;
    }
  }
}

export function parseChestsSection(bytes: Uint8Array, version: number): WldChestsSection {
  const r = new BinaryReader(bytes);
  const totalChests = r.readInt16();
  const legacyMaxItems = version < 294 ? r.readInt16() : STANDARD_CHEST_SLOTS;
  const chests: WldChest[] = [];

  for (let i = 0; i < totalChests; i++) {
    const x = r.readInt32();
    const y = r.readInt32();
    const name = r.readString();
    const maxItems = version >= 294 ? r.readInt32() : legacyMaxItems;
    const denseLimit = maxItems > SPARSE_CHEST_THRESHOLD ? STANDARD_CHEST_SLOTS : maxItems;
    const items: WldChestItem[] = [];
    let overflowItems: WldChestOverflowItem[] | undefined;

    for (let slot = 0; slot < maxItems; slot++) {
      const stack = r.readInt16();
      if (stack > 0) {
        const id = r.readInt32();
        const prefix = r.readUInt8();
        if (slot < denseLimit) {
          items.push({ stack, id, prefix });
        } else {
          if (!overflowItems) overflowItems = [];
          overflowItems.push({ slot, stack, id, prefix });
        }
      } else if (slot < denseLimit) {
        items.push({ stack: 0, id: 0, prefix: 0 });
      }
    }

    const chest: WldChest = { x, y, name, maxItems, items };
    if (overflowItems && overflowItems.length > 0) {
      chest.overflowItems = overflowItems;
    }
    chests.push(chest);
  }

  if (r.pos !== bytes.length) {
    throw new Error(`Chests section length mismatch: ${r.pos} !== ${bytes.length}`);
  }
  return { legacyMaxItems, chests };
}

export function serializeChestsSection(sec: WldChestsSection, version: number): Uint8Array {
  const w = new BinaryWriter();
  w.writeInt16(sec.chests.length);
  const legacyMax = Math.max(0, safeInt(sec.legacyMaxItems, STANDARD_CHEST_SLOTS));
  if (version < 294) {
    w.writeInt16(legacyMax);
  }

  for (const chest of sec.chests) {
    w.writeInt32(safeInt(chest.x));
    w.writeInt32(safeInt(chest.y));
    w.writeString(chest.name ?? "");
    const itemCount = version >= 294 ? Math.max(0, safeInt(chest.maxItems, STANDARD_CHEST_SLOTS)) : legacyMax;
    if (version >= 294) {
      w.writeInt32(itemCount);
    }

    const denseCount = Math.min(itemCount, chest.items.length);
    for (let slot = 0; slot < denseCount; slot++) {
      const it = chest.items[slot];
      const stack = it ? safeInt(it.stack) : 0;
      const id = it ? safeInt(it.id) : 0;
      if (stack > 0) {
        w.writeInt16(Math.max(1, Math.min(32767, stack)));
        w.writeInt32(id);
        w.writeUInt8(Math.max(0, Math.min(255, safeInt(it.prefix))));
      } else {
        w.writeInt16(0);
      }
    }

    if (itemCount > denseCount) {
      const validOverflow = (chest.overflowItems ?? [])
        .filter((ov) => ov.slot >= denseCount && ov.slot < itemCount && safeInt(ov.stack) > 0)
        .sort((a, b) => a.slot - b.slot);

      let cursor = denseCount;
      for (const ov of validOverflow) {
        if (ov.slot < cursor) continue;
        if (ov.slot > cursor) {
          writeZeroInt16s(w, ov.slot - cursor);
        }
        w.writeInt16(Math.max(1, Math.min(32767, safeInt(ov.stack))));
        w.writeInt32(safeInt(ov.id));
        w.writeUInt8(Math.max(0, Math.min(255, safeInt(ov.prefix))));
        cursor = ov.slot + 1;
      }
      if (itemCount > cursor) {
        writeZeroInt16s(w, itemCount - cursor);
      }
    }
  }

  return w.toUint8Array();
}

export function inspectOversizedChests(
  sec: WldChestsSection | null | undefined,
  version: number,
  threshold = STANDARD_CHEST_SLOTS
): OversizedChestsReport | null {
  if (!sec) return null;
  let affectedCount = 0;
  let maxSlots = 0;
  let reclaimableBytes = 0;

  if (version < 294) {
    if (sec.legacyMaxItems > threshold) {
      affectedCount = sec.chests.length;
      maxSlots = sec.legacyMaxItems;
      reclaimableBytes = sec.chests.length * (sec.legacyMaxItems - threshold) * 2;
      return { affectedCount: Math.max(1, affectedCount), maxSlots, reclaimableBytes };
    }
    return null;
  }

  for (const chest of sec.chests) {
    if (chest.maxItems > threshold) {
      affectedCount++;
      if (chest.maxItems > maxSlots) maxSlots = chest.maxItems;
      reclaimableBytes += (chest.maxItems - threshold) * 2;
    }
  }

  return affectedCount > 0 ? { affectedCount, maxSlots, reclaimableBytes } : null;
}

export function repairOversizedChests(
  sec: WldChestsSection,
  version: number,
  targetSlots = STANDARD_CHEST_SLOTS
): RepairOversizedChestsResult {
  let repairedCount = 0;
  let rescuedItems = 0;
  let droppedItems = 0;
  let reclaimedBytes = 0;

  const isLegacyOversized = version < 294 && sec.legacyMaxItems > targetSlots;

  for (const chest of sec.chests) {
    const oldMax = version < 294 ? sec.legacyMaxItems : chest.maxItems;
    if (oldMax <= targetSlots && !isLegacyOversized) continue;

    const overflow: WldChestItem[] = [];
    for (let i = targetSlots; i < chest.items.length; i++) {
      const it = chest.items[i];
      if (it && safeInt(it.stack) > 0 && safeInt(it.id) > 0) {
        overflow.push({ stack: safeInt(it.stack), id: safeInt(it.id), prefix: safeInt(it.prefix) });
      }
    }
    if (chest.overflowItems) {
      for (const ov of chest.overflowItems) {
        if (safeInt(ov.stack) > 0 && safeInt(ov.id) > 0) {
          overflow.push({ stack: safeInt(ov.stack), id: safeInt(ov.id), prefix: safeInt(ov.prefix) });
        }
      }
    }

    const nextItems: WldChestItem[] = [];
    for (let i = 0; i < targetSlots; i++) {
      const it = chest.items[i];
      nextItems.push(
        it
          ? { stack: safeInt(it.stack), id: safeInt(it.id), prefix: safeInt(it.prefix) }
          : { stack: 0, id: 0, prefix: 0 }
      );
    }

    for (const ov of overflow) {
      const emptyIdx = nextItems.findIndex((it) => it.stack <= 0 || it.id <= 0);
      if (emptyIdx >= 0) {
        nextItems[emptyIdx] = ov;
        rescuedItems++;
      } else {
        droppedItems++;
      }
    }

    chest.items = nextItems;
    chest.maxItems = targetSlots;
    delete chest.overflowItems;
    repairedCount++;
    if (oldMax > targetSlots) {
      reclaimedBytes += (oldMax - targetSlots) * 2;
    }
  }

  if (isLegacyOversized) {
    sec.legacyMaxItems = targetSlots;
    if (repairedCount === 0) repairedCount = 1;
  }

  return { repairedCount, rescuedItems, droppedItems, reclaimedBytes };
}

export function parseSignsSection(bytes: Uint8Array): WldSign[] {
  const r = new BinaryReader(bytes);
  const total = r.readInt16();
  const signs: WldSign[] = [];
  for (let i = 0; i < total; i++) {
    const text = r.readString();
    const x = r.readInt32();
    const y = r.readInt32();
    signs.push({ text, x, y });
  }
  if (r.pos !== bytes.length) {
    throw new Error(`Signs section length mismatch: ${r.pos} !== ${bytes.length}`);
  }
  return signs;
}

export function serializeSignsSection(signs: WldSign[]): Uint8Array {
  const w = new BinaryWriter();
  w.writeInt16(signs.length);
  for (const s of signs) {
    w.writeString(s.text ?? "");
    w.writeInt32(safeInt(s.x));
    w.writeInt32(safeInt(s.y));
  }
  return w.toUint8Array();
}

export function parseNpcsSection(bytes: Uint8Array, version: number): WldNpcsSection {
  const r = new BinaryReader(bytes);
  const shimmeredTownNpcs: number[] = [];
  if (version >= 268) {
    const shimmerCount = r.readInt32();
    for (let i = 0; i < shimmerCount; i++) {
      shimmeredTownNpcs.push(r.readInt32());
    }
  }

  const townNpcs: WldTownNpc[] = [];
  while (r.readBoolean()) {
    let spriteId = 0;
    let rawTypeName: string | null = null;
    if (version >= 190) {
      spriteId = r.readInt32();
    } else {
      rawTypeName = r.readString();
    }
    const displayName = r.readString();
    const posX = r.readFloat();
    const posY = r.readFloat();
    const isHomeless = r.readBoolean();
    const homeX = r.readInt32();
    const homeY = r.readInt32();

    let variationBits = 0;
    let variationIndex = 0;
    if (version >= 213) {
      variationBits = r.readUInt8();
      if ((variationBits & 1) !== 0) {
        variationIndex = r.readInt32();
      }
    }

    let homelessDespawn = false;
    if (version >= 315) {
      homelessDespawn = r.readBoolean();
    }

    townNpcs.push({
      spriteId,
      rawTypeName,
      displayName,
      posX,
      posY,
      isHomeless,
      homeX,
      homeY,
      variationBits,
      variationIndex,
      homelessDespawn,
    });
  }

  const mobs: WldMob[] = [];
  if (version >= 140) {
    while (r.readBoolean()) {
      let spriteId = 0;
      let rawTypeName: string | null = null;
      if (version >= 190) {
        spriteId = r.readInt32();
      } else {
        rawTypeName = r.readString();
      }
      const posX = r.readFloat();
      const posY = r.readFloat();
      mobs.push({ spriteId, rawTypeName, posX, posY });
    }
  }

  if (r.pos !== bytes.length) {
    throw new Error(`NPCs section length mismatch: ${r.pos} !== ${bytes.length}`);
  }
  return { shimmeredTownNpcs, townNpcs, mobs };
}

export function serializeNpcsSection(sec: WldNpcsSection, version: number): Uint8Array {
  const w = new BinaryWriter();
  if (version >= 268) {
    w.writeInt32(sec.shimmeredTownNpcs.length);
    for (const id of sec.shimmeredTownNpcs) {
      w.writeInt32(safeInt(id));
    }
  }

  for (const npc of sec.townNpcs) {
    w.writeBoolean(true);
    if (version >= 190) {
      w.writeInt32(safeInt(npc.spriteId));
    } else {
      w.writeString(npc.rawTypeName ?? "");
    }
    w.writeString(npc.displayName ?? "");
    w.writeFloat(safeFloat(npc.posX));
    w.writeFloat(safeFloat(npc.posY));
    w.writeBoolean(Boolean(npc.isHomeless));
    w.writeInt32(safeInt(npc.homeX));
    w.writeInt32(safeInt(npc.homeY));

    if (version >= 213) {
      const bits = npc.variationBits | (npc.variationIndex !== 0 ? 1 : 0);
      w.writeUInt8(bits & 0xff);
      if ((bits & 1) !== 0) {
        w.writeInt32(safeInt(npc.variationIndex));
      }
    }

    if (version >= 315) {
      w.writeBoolean(Boolean(npc.homelessDespawn));
    }
  }
  w.writeBoolean(false);

  if (version >= 140) {
    for (const mob of sec.mobs) {
      w.writeBoolean(true);
      if (version >= 190) {
        w.writeInt32(safeInt(mob.spriteId));
      } else {
        w.writeString(mob.rawTypeName ?? "");
      }
      w.writeFloat(safeFloat(mob.posX));
      w.writeFloat(safeFloat(mob.posY));
    }
    w.writeBoolean(false);
  }

  return w.toUint8Array();
}

export function parseBestiarySection(bytes: Uint8Array): WldBestiary {
  const r = new BinaryReader(bytes);
  const killsCount = r.readInt32();
  const kills: WldBestiaryKill[] = [];
  for (let i = 0; i < killsCount; i++) {
    const key = r.readString();
    const count = r.readInt32();
    kills.push({ key, count });
  }

  const sightingsCount = r.readInt32();
  const sightings: string[] = [];
  for (let i = 0; i < sightingsCount; i++) {
    sightings.push(r.readString());
  }

  const chatsCount = r.readInt32();
  const chats: string[] = [];
  for (let i = 0; i < chatsCount; i++) {
    chats.push(r.readString());
  }

  if (r.pos !== bytes.length) {
    throw new Error(`Bestiary section length mismatch: ${r.pos} !== ${bytes.length}`);
  }
  return { kills, sightings, chats };
}

export function serializeBestiarySection(bestiary: WldBestiary): Uint8Array {
  const w = new BinaryWriter();
  w.writeInt32(bestiary.kills.length);
  for (const k of bestiary.kills) {
    w.writeString(k.key);
    w.writeInt32(safeInt(k.count));
  }

  w.writeInt32(bestiary.sightings.length);
  for (const s of bestiary.sightings) {
    w.writeString(s);
  }

  w.writeInt32(bestiary.chats.length);
  for (const c of bestiary.chats) {
    w.writeString(c);
  }

  return w.toUint8Array();
}
