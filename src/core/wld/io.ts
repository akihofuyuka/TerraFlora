import { BinaryReader } from "../binary";
import { AppError, toAppError } from "../errors";
import type { EditionType } from "../plr";
import {
  type WldBestiary,
  type WldChestsSection,
  type WldNpcsSection,
  type WldSign,
  parseBestiarySection,
  parseChestsSection,
  parseNpcsSection,
  parseSignsSection,
  serializeBestiarySection,
  serializeChestsSection,
  serializeNpcsSection,
  serializeSignsSection,
} from "../wldSections";
import {
  buildTargetTileFrameImportant,
  getWldVersionLimits,
  isWldConvertibleVersion,
  sanitizeChestsForVersion,
  sanitizeHeaderForVersion,
  sanitizeNpcsForVersion,
  sanitizeTileEntitiesSection,
  sanitizeTilesSection,
  sanitizeTownManagerSection,
  verifyTileEntitiesSection,
  type WldConvertReport,
} from "../wldConvert";
import { VANILLA_1461_TILE_FRAME_BOUNDS } from "../../data/wldTileBounds";
import {
  LATEST_TILE_LIMITS,
  WLD_CONVERT_MAX_GAME_VERSION,
  WLD_CONVERT_MAX_VERSION,
  WLD_CONVERT_MIN_GAME_VERSION,
  WLD_CONVERT_MIN_VERSION,
} from "../versionConfig";
import {
  SIG_CHINA_BYTES,
  SIG_GLOBAL_BYTES,
  WLD_HEADER_SLICE_BYTES,
  type WldCreativePowerEntry,
  type WldEditDisabledCode,
  type WldHeaderInfo,
  type WldWorldData,
  type WldWorldProperties,
} from "./types";
import { bytesEqual, getWorldSizeKind, toInt } from "./helpers";
import {
  parseCreativePowersSection,
  parseHeaderFlagsSection,
  parseWldHeader,
  serializeCreativePowersSection,
  serializeFooterBytes,
  serializeHeaderFlagsSection,
  serializeSectionHeaderBytes,
} from "./header";

/**
 * 完整解析 .wld 地图头、旅途权限与文件尾校验（仅按需读取头部和尾部切片，不加载中间物块数据）
 */
export async function parseWldFile(file: File | Blob, fileNameOverride?: string): Promise<WldWorldData> {
  const fileName = fileNameOverride ?? (file instanceof File ? file.name : "world.wld");
  const fileSize = file.size;

  const initialEnd = Math.min(fileSize, WLD_HEADER_SLICE_BYTES);
  const headBytes = new Uint8Array(await file.slice(0, initialEnd).arrayBuffer());
  const baseHeader = parseWldHeader(headBytes, fileName, fileSize);

  const fallbackResult = (code: WldEditDisabledCode): WldWorldData => ({
    ...baseHeader,
    rawFlags: 0n,
    sectionPointers: [],
    rawTileFrameImportant: new Uint8Array(0),
    canEditProperties: false,
    editDisabledCode: code,
    props: null,
    canEditChests: false,
    chests: null,
    canEditSigns: false,
    signs: [],
    canEditNpcs: false,
    npcs: null,
    canEditBestiary: false,
    bestiary: null,
    hasCreativePowers: false,
    creativePowers: [],
    footerVerified: false,
    footerStart: 0,
    footerEnd: 0,
  });

  if (baseHeader.magicOffset !== 4 || baseHeader.version < 140 || baseHeader.fileType !== 2) {
    return fallbackResult("unsupportedVersion");
  }

  if (baseHeader.sectionCount < 2 || baseHeader.sectionCount > 64) {
    return fallbackResult("invalidSections");
  }

  const pointerTableEnd = 26 + baseHeader.sectionCount * 4;
  if (headBytes.length < pointerTableEnd) {
    return fallbackResult("truncatedHeader");
  }

  const parseState = { stage: "pointers" };
  try {
    return await parseWldSections(file, fileSize, baseHeader, headBytes, pointerTableEnd, fallbackResult, parseState);
  } catch (err) {
    throw toAppError(err, {
      context: {
        fileName,
        fileSize,
        parsedVersion: baseHeader.version,
        parsedMagic: baseHeader.rawMagic,
        stage: parseState.stage,
      },
    });
  }
}

async function parseWldSections(
  file: File | Blob,
  fileSize: number,
  baseHeader: WldHeaderInfo,
  headBytes: Uint8Array,
  pointerTableEnd: number,
  fallbackResult: (code: WldEditDisabledCode) => WldWorldData,
  parseState: { stage: string }
): Promise<WldWorldData> {
  const r = new BinaryReader(headBytes);
  r.pos = 12;
  const revision = r.readUInt32();
  const rawFlags = r.readUInt64();
  const sectionCount = r.readInt16();
  const sectionPointers: number[] = [];
  for (let i = 0; i < sectionCount; i++) {
    sectionPointers.push(r.readInt32());
  }

  const sec0 = sectionPointers[0];
  const sec1 = sectionPointers[1];
  const lastPtr = sectionPointers[sectionCount - 1];

  if (
    sec0 < pointerTableEnd ||
    sec1 <= sec0 ||
    sec1 > fileSize ||
    lastPtr < sec1 ||
    lastPtr >= fileSize
  ) {
    return fallbackResult("invalidOffsets");
  }

  // 若 HeaderFlags 区段超过 64KB，按需补全读取到 sec1
  if (sec1 > headBytes.length) {
    headBytes = new Uint8Array(await file.slice(0, sec1).arrayBuffer());
  }

  parseState.stage = "headerFlags";
  const rawTileFrameImportant = headBytes.slice(pointerTableEnd, sec0);
  const headerFlagsBytes = headBytes.slice(sec0, sec1);

  let props: WldWorldProperties;
  try {
    props = parseHeaderFlagsSection(headerFlagsBytes, baseHeader.version);
    const reserialized = serializeHeaderFlagsSection(props, baseHeader.version);
    if (!bytesEqual(reserialized, headerFlagsBytes)) {
      return fallbackResult("headerVerifyFailed");
    }
  } catch {
    return fallbackResult("incompatibleHeader");
  }

  // 按需读取 Section 2 (Chests) + Section 3 (Signs) + Section 4 (NPCs)，跳过庞大的 Section 1 物块区
  let canEditChests = false;
  let chests: WldChestsSection | null = null;
  let canEditSigns = false;
  let signs: WldSign[] = [];
  let canEditNpcs = false;
  let npcs: WldNpcsSection | null = null;

  if (
    sectionCount >= 6 &&
    sectionPointers[2] >= sec1 &&
    sectionPointers[3] >= sectionPointers[2] &&
    sectionPointers[4] >= sectionPointers[3] &&
    sectionPointers[5] >= sectionPointers[4] &&
    sectionPointers[5] <= lastPtr
  ) {
    parseState.stage = "midSections";
    const midBase = sectionPointers[2];
    const midBytes = new Uint8Array(await file.slice(midBase, sectionPointers[5]).arrayBuffer());
    const chestsSlice = midBytes.subarray(0, sectionPointers[3] - midBase);
    const signsSlice = midBytes.subarray(sectionPointers[3] - midBase, sectionPointers[4] - midBase);
    const npcsSlice = midBytes.subarray(sectionPointers[4] - midBase);

    try {
      const parsed = parseChestsSection(chestsSlice, baseHeader.version);
      if (bytesEqual(serializeChestsSection(parsed, baseHeader.version), chestsSlice)) {
        chests = parsed;
        canEditChests = true;
      }
    } catch {
      canEditChests = false;
    }

    try {
      const parsed = parseSignsSection(signsSlice);
      if (bytesEqual(serializeSignsSection(parsed), signsSlice)) {
        signs = parsed;
        canEditSigns = true;
      }
    } catch {
      canEditSigns = false;
    }

    try {
      const parsed = parseNpcsSection(npcsSlice, baseHeader.version);
      if (bytesEqual(serializeNpcsSection(parsed, baseHeader.version), npcsSlice)) {
        npcs = parsed;
        canEditNpcs = true;
      }
    } catch {
      canEditNpcs = false;
    }
  }

  const hasBestiaryRange =
    baseHeader.version >= 210 &&
    sectionCount >= 10 &&
    sectionPointers[8] >= sec1 &&
    sectionPointers[9] >= sectionPointers[8] &&
    sectionPointers[9] <= lastPtr;

  const hasCpRange =
    baseHeader.version >= 220 &&
    sectionCount >= 11 &&
    sectionPointers[9] >= sec1 &&
    sectionPointers[10] >= sectionPointers[9] &&
    sectionPointers[10] === lastPtr;

  const tailStart = hasBestiaryRange
    ? sectionPointers[8]
    : hasCpRange
      ? sectionPointers[9]
      : lastPtr;
  if (tailStart < sec1 || tailStart >= fileSize) {
    return fallbackResult("invalidFooterOffset");
  }

  parseState.stage = "tailSections";
  const tailBytes = new Uint8Array(await file.slice(tailStart, fileSize).arrayBuffer());

  let canEditBestiary = false;
  let bestiary: WldBestiary | null = null;
  if (hasBestiaryRange) {
    const bestiaryLen = sectionPointers[9] - sectionPointers[8];
    const bestiaryBytes = tailBytes.subarray(0, bestiaryLen);
    try {
      const parsed = parseBestiarySection(bestiaryBytes);
      if (bytesEqual(serializeBestiarySection(parsed), bestiaryBytes)) {
        bestiary = parsed;
        canEditBestiary = true;
      }
    } catch {
      canEditBestiary = false;
    }
  }

  let hasCreativePowers = false;
  let creativePowers: WldCreativePowerEntry[] = [];
  if (hasCpRange) {
    const cpOffset = sectionPointers[9] - tailStart;
    const cpLen = sectionPointers[10] - sectionPointers[9];
    const cpBytes = tailBytes.subarray(cpOffset, cpOffset + cpLen);
    const parsedCp = parseCreativePowersSection(cpBytes);
    if (parsedCp.ok) {
      const reCp = serializeCreativePowersSection(parsedCp.entries);
      if (bytesEqual(reCp, cpBytes)) {
        hasCreativePowers = true;
        creativePowers = parsedCp.entries;
      }
    }
  }

  const footerLocalOffset = lastPtr - tailStart;
  const footerSlice = tailBytes.subarray(footerLocalOffset);
  let footerVerified = false;
  let footerEnd = lastPtr;

  try {
    const fr = new BinaryReader(footerSlice);
    const validFlag = fr.readBoolean();
    const footerName = fr.readString();
    const footerId = fr.readInt32();
    if (validFlag && footerName === props.worldName && footerId === props.worldId) {
      footerVerified = true;
      footerEnd = lastPtr + fr.pos;
    }
  } catch {
    footerVerified = false;
  }

  if (!footerVerified) {
    return fallbackResult("footerMismatch");
  }

  return {
    ...baseHeader,
    revision,
    isFavorite: (rawFlags & 1n) !== 0n,
    rawFlags,
    sectionCount,
    worldName: props.worldName,
    seed: props.seed,
    worldId: props.worldId,
    maxTilesX: props.maxTilesX,
    maxTilesY: props.maxTilesY,
    sizeKind: getWorldSizeKind(props.maxTilesX, props.maxTilesY),
    gameMode: props.gameMode,
    sectionPointers,
    rawTileFrameImportant,
    canEditProperties: true,
    editDisabledCode: null,
    props,
    canEditChests,
    chests,
    canEditSigns,
    signs,
    canEditNpcs,
    npcs,
    canEditBestiary,
    bestiary,
    hasCreativePowers,
    creativePowers,
    footerVerified: true,
    footerStart: lastPtr,
    footerEnd,
  };
}

/**
 * 零拷贝切片重组 .wld 文件，仅替换 7 字节发行版签名
 */
export function buildPatchedWldBlob(
  file: Blob,
  magicOffset: number,
  targetEdition: EditionType
): Blob {
  if (magicOffset < 0) {
    return file;
  }
  const targetBytes = targetEdition === "xindong" ? SIG_CHINA_BYTES : SIG_GLOBAL_BYTES;
  return new Blob(
    [file.slice(0, magicOffset), targetBytes, file.slice(magicOffset + 7)],
    { type: "application/octet-stream" }
  );
}

/**
 * 零拷贝组装修改后的 .wld 文件，保留物块区不变并精确重算区块偏移与尾部校验
 */
export function buildEditedWldBlob(
  file: Blob,
  worldData: WldWorldData,
  targetEdition: EditionType,
  overrideTilesBytes?: Uint8Array | null
): Blob {
  if (!worldData.canEditProperties || !worldData.props) {
    return buildPatchedWldBlob(file, worldData.magicOffset, targetEdition);
  }

  const p = worldData.props;
  const oldPtrs = worldData.sectionPointers;
  const sectionDeltas = new Array<number>(oldPtrs.length).fill(0);

  const newHeaderBytes = serializeHeaderFlagsSection(p, worldData.version);
  sectionDeltas[0] = newHeaderBytes.length - (oldPtrs[1] - oldPtrs[0]);

  if (overrideTilesBytes && oldPtrs.length >= 3) {
    sectionDeltas[1] = overrideTilesBytes.length - (oldPtrs[2] - oldPtrs[1]);
  }

  let newChestsBytes: Uint8Array | null = null;
  if (worldData.canEditChests && worldData.chests && oldPtrs.length >= 4) {
    newChestsBytes = serializeChestsSection(worldData.chests, worldData.version);
    sectionDeltas[2] = newChestsBytes.length - (oldPtrs[3] - oldPtrs[2]);
  }

  let newSignsBytes: Uint8Array | null = null;
  if (worldData.canEditSigns && oldPtrs.length >= 5) {
    newSignsBytes = serializeSignsSection(worldData.signs);
    sectionDeltas[3] = newSignsBytes.length - (oldPtrs[4] - oldPtrs[3]);
  }

  let newNpcsBytes: Uint8Array | null = null;
  if (worldData.canEditNpcs && worldData.npcs && oldPtrs.length >= 6) {
    newNpcsBytes = serializeNpcsSection(worldData.npcs, worldData.version);
    sectionDeltas[4] = newNpcsBytes.length - (oldPtrs[5] - oldPtrs[4]);
  }

  let newBestiaryBytes: Uint8Array | null = null;
  if (worldData.canEditBestiary && worldData.bestiary && oldPtrs.length >= 10) {
    newBestiaryBytes = serializeBestiarySection(worldData.bestiary);
    sectionDeltas[8] = newBestiaryBytes.length - (oldPtrs[9] - oldPtrs[8]);
  }

  let newCpBytes: Uint8Array | null = null;
  if (worldData.hasCreativePowers && worldData.sectionCount >= 11) {
    newCpBytes = serializeCreativePowersSection(worldData.creativePowers);
    sectionDeltas[9] = newCpBytes.length - (oldPtrs[10] - oldPtrs[9]);
  }

  let cumulativeDelta = 0;
  const newPtrs = oldPtrs.map((ptr, idx) => {
    const next = ptr + cumulativeDelta;
    cumulativeDelta += sectionDeltas[idx] ?? 0;
    return next;
  });

  const newSectionHeaderBytes = serializeSectionHeaderBytes(
    worldData.version,
    targetEdition,
    worldData.fileType,
    worldData.revision,
    worldData.rawFlags,
    worldData.isFavorite,
    newPtrs,
    worldData.rawTileFrameImportant
  );

  const safeWorldName = p.worldName ?? "";
  const safeWorldId = toInt(p.worldId);
  const newFooterBytes = serializeFooterBytes(safeWorldName, safeWorldId);

  // 导出前回读一致性校验
  try {
    if (newSectionHeaderBytes.length !== newPtrs[0]) {
      throw new Error("SectionHeader length mismatch with sectionPointers[0]");
    }
    const verifiedProps = parseHeaderFlagsSection(newHeaderBytes, worldData.version);
    if (verifiedProps.worldName !== safeWorldName || verifiedProps.worldId !== safeWorldId) {
      throw new Error("HeaderFlags round-trip name or worldId mismatch");
    }
    if (newChestsBytes) parseChestsSection(newChestsBytes, worldData.version);
    if (newSignsBytes) parseSignsSection(newSignsBytes);
    if (newNpcsBytes) parseNpcsSection(newNpcsBytes, worldData.version);
    if (newBestiaryBytes) parseBestiarySection(newBestiaryBytes);
    if (newCpBytes) {
      const verifiedCp = parseCreativePowersSection(newCpBytes);
      if (!verifiedCp.ok) {
        throw new Error("CreativePowers round-trip verification failed");
      }
    }
    const fr = new BinaryReader(newFooterBytes);
    if (!fr.readBoolean() || fr.readString() !== safeWorldName || fr.readInt32() !== safeWorldId) {
      throw new Error("Footer round-trip verification failed");
    }
  } catch (err) {
    throw new AppError("EXPORT_VERIFY", "[TF_ERR:CORE_WLD_VERIFY_TITLE]", {
      suggestion: "[TF_ERR:CORE_WLD_VERIFY_SUGGESTION]",
      context: {
        fileName: worldData.fileName,
        version: worldData.version,
        targetEdition,
      },
      cause: err,
    });
  }

  const parts: BlobPart[] = [
    newSectionHeaderBytes as BlobPart,
    newHeaderBytes as BlobPart,
  ];

  // 按顺序透传或替换中间各区段（[ptr1..footerStart)）
  const replacements = new Map<number, Uint8Array>();
  if (overrideTilesBytes && oldPtrs.length >= 3) replacements.set(1, overrideTilesBytes);
  if (newChestsBytes) replacements.set(2, newChestsBytes);
  if (newSignsBytes) replacements.set(3, newSignsBytes);
  if (newNpcsBytes) replacements.set(4, newNpcsBytes);
  if (newBestiaryBytes) replacements.set(8, newBestiaryBytes);
  if (newCpBytes) replacements.set(9, newCpBytes);

  let cursor = oldPtrs[1];
  const sortedSecs = [...replacements.keys()].sort((a, b) => a - b);
  for (const secIdx of sortedSecs) {
    const secStart = oldPtrs[secIdx];
    const secEnd = oldPtrs[secIdx + 1];
    if (secStart > cursor) {
      parts.push(file.slice(cursor, secStart));
    }
    parts.push(replacements.get(secIdx)! as BlobPart);
    cursor = secEnd;
  }
  if (cursor < worldData.footerStart) {
    parts.push(file.slice(cursor, worldData.footerStart));
  }

  parts.push(newFooterBytes as BlobPart);
  if (worldData.footerEnd < worldData.fileSize) {
    parts.push(file.slice(worldData.footerEnd));
  }

  return new Blob(parts, { type: "application/octet-stream" });
}

/**
 * 构建修改或跨版本转换后的 .wld 地图文件（支持 1.4.4.9 ~ 1.4.6.2 互转与超版本数据自动清洗）
 */
export async function buildConvertedWldBlob(
  file: Blob,
  worldData: WldWorldData,
  targetEdition: EditionType,
  targetVersion?: number,
  overrideTilesBytes?: Uint8Array | null
): Promise<{ blob: Blob; report: WldConvertReport | null }> {
  const effectiveVersion = targetVersion ?? worldData.version;
  const srcEdition: EditionType = worldData.edition === "xindong" ? "xindong" : "relogic";
  const srcTfiCount =
    worldData.rawTileFrameImportant.length >= 2
      ? worldData.rawTileFrameImportant[0] | (worldData.rawTileFrameImportant[1] << 8)
      : 0;
  const needsCrossEditionSanitize =
    srcEdition !== targetEdition ||
    (targetEdition === "relogic" && srcTfiCount >= LATEST_TILE_LIMITS.xindongTileCount);

  if (effectiveVersion === worldData.version && !needsCrossEditionSanitize) {
    return {
      blob: buildEditedWldBlob(file, worldData, targetEdition, overrideTilesBytes),
      report: null,
    };
  }

  if (
    !worldData.canEditProperties ||
    !worldData.props ||
    !isWldConvertibleVersion(worldData.version) ||
    !isWldConvertibleVersion(effectiveVersion)
  ) {
    throw new AppError("FILE_FORMAT", "[TF_ERR:CORE_WLD_CONVERT_RANGE_TITLE]", {
      suggestion: `[TF_ERR:CORE_WLD_CONVERT_RANGE_SUGGESTION|${WLD_CONVERT_MIN_GAME_VERSION}|${WLD_CONVERT_MIN_VERSION}|${WLD_CONVERT_MAX_GAME_VERSION}|${WLD_CONVERT_MAX_VERSION}]`,
      context: {
        sourceVersion: worldData.version,
        targetVersion: effectiveVersion,
      },
    });
  }

  const srcLimits = getWldVersionLimits(worldData.version, srcEdition);
  const dstLimits = getWldVersionLimits(effectiveVersion, targetEdition);
  const actualSrcTfiCount = srcTfiCount > 0 ? srcTfiCount : srcLimits.tileCount;

  const oldPtrs = worldData.sectionPointers;
  const replacements = new Map<number, Uint8Array>();

  // Section 0: HeaderProps
  const nextProps = sanitizeHeaderForVersion(
    worldData.props,
    worldData.version,
    effectiveVersion,
    dstLimits
  );
  const newHeaderBytes = serializeHeaderFlagsSection(nextProps, effectiveVersion);
  replacements.set(0, newHeaderBytes);

  // Section 1: Tiles（目标版本上限更低，或国服转国际服需清专属物块/家具样式时流式清洗）
  const checkVanillaFrameBounds =
    targetEdition === "relogic" &&
    (srcEdition === "xindong" || actualSrcTfiCount >= LATEST_TILE_LIMITS.xindongTileCount);
  let tilesCleared = 0;
  let frameTilesCleared = 0;
  let wallsCleared = 0;
  let clearedContainerCoords: Set<string> | undefined;

  if (
    oldPtrs.length >= 3 &&
    (dstLimits.tileCount < actualSrcTfiCount ||
      dstLimits.wallCount < srcLimits.wallCount ||
      checkVanillaFrameBounds)
  ) {
    const srcTiles =
      overrideTilesBytes ?? new Uint8Array(await file.slice(oldPtrs[1], oldPtrs[2]).arrayBuffer());
    const res = sanitizeTilesSection(
      srcTiles,
      worldData.rawTileFrameImportant,
      dstLimits.tileCount,
      dstLimits.wallCount,
      worldData.props.maxTilesY,
      checkVanillaFrameBounds ? VANILLA_1461_TILE_FRAME_BOUNDS : undefined
    );
    tilesCleared = res.tilesCleared;
    frameTilesCleared = res.frameTilesCleared;
    wallsCleared = res.wallsCleared;
    clearedContainerCoords = res.clearedContainerCoords;
    if (res.modified) {
      replacements.set(1, res.bytes);
    } else if (overrideTilesBytes) {
      replacements.set(1, overrideTilesBytes);
    }
  } else if (overrideTilesBytes && oldPtrs.length >= 3) {
    replacements.set(1, overrideTilesBytes);
  }

  // Section 2: Chests
  let newChestsBytes: Uint8Array | null = null;
  let chestItemsCleared = 0;
  let chestPrefixesReset = 0;
  let orphanChestsRemoved = 0;
  if (worldData.canEditChests && worldData.chests && oldPtrs.length >= 4) {
    const chestRes = sanitizeChestsForVersion(
      worldData.chests,
      dstLimits,
      clearedContainerCoords,
      effectiveVersion
    );
    chestItemsCleared = chestRes.itemsCleared;
    chestPrefixesReset = chestRes.prefixesReset;
    orphanChestsRemoved = chestRes.orphanChestsRemoved;
    newChestsBytes = serializeChestsSection(chestRes.chests, effectiveVersion);
    replacements.set(2, newChestsBytes);
  }

  // Section 3: Signs
  let newSignsBytes: Uint8Array | null = null;
  if (worldData.canEditSigns && oldPtrs.length >= 5) {
    newSignsBytes = serializeSignsSection(worldData.signs);
    replacements.set(3, newSignsBytes);
  }

  // Section 4: NPCs
  let newNpcsBytes: Uint8Array | null = null;
  let npcsRemoved = 0;
  let mobsRemoved = 0;
  if (worldData.canEditNpcs && worldData.npcs && oldPtrs.length >= 6) {
    const npcRes = sanitizeNpcsForVersion(worldData.npcs, dstLimits);
    npcsRemoved = npcRes.npcsRemoved;
    mobsRemoved = npcRes.mobsRemoved;
    newNpcsBytes = serializeNpcsSection(npcRes.npcs, effectiveVersion);
    replacements.set(4, newNpcsBytes);
  }

  // Section 5: TileEntities（TEDisplayDoll 在 v307/v308 有结构变化，升降均需重编码）
  let newTileEntitiesBytes: Uint8Array | null = null;
  let tileEntitiesRemoved = 0;
  let tileEntityItemsCleared = 0;
  if (oldPtrs.length >= 7 && oldPtrs[6] > oldPtrs[5]) {
    const rawTeBuf = await file.slice(oldPtrs[5], oldPtrs[6]).arrayBuffer();
    const teRes = sanitizeTileEntitiesSection(
      new Uint8Array(rawTeBuf),
      worldData.version,
      effectiveVersion,
      dstLimits
    );
    tileEntitiesRemoved = teRes.entitiesRemoved;
    tileEntityItemsCleared = teRes.itemsCleared;
    newTileEntitiesBytes = teRes.bytes;
    replacements.set(5, newTileEntitiesBytes);
  }

  // Section 7: TownManager（降级 NPC 上限时过滤不存在的房间记录）
  let townRoomsRemoved = 0;
  if (oldPtrs.length >= 9 && oldPtrs[8] > oldPtrs[7] && dstLimits.npcCount < srcLimits.npcCount) {
    const rawTmBuf = await file.slice(oldPtrs[7], oldPtrs[8]).arrayBuffer();
    const tmRes = sanitizeTownManagerSection(new Uint8Array(rawTmBuf), dstLimits);
    townRoomsRemoved = tmRes.roomsRemoved;
    if (tmRes.roomsRemoved > 0) {
      replacements.set(7, tmRes.bytes);
    }
  }

  // Section 8: Bestiary & Section 9: CreativePowers
  let newBestiaryBytes: Uint8Array | null = null;
  if (worldData.canEditBestiary && worldData.bestiary && oldPtrs.length >= 10) {
    newBestiaryBytes = serializeBestiarySection(worldData.bestiary);
    replacements.set(8, newBestiaryBytes);
  }

  let newCpBytes: Uint8Array | null = null;
  if (worldData.hasCreativePowers && worldData.sectionCount >= 11) {
    newCpBytes = serializeCreativePowersSection(worldData.creativePowers);
    replacements.set(9, newCpBytes);
  }

  const newTfiBytes = buildTargetTileFrameImportant(
    worldData.rawTileFrameImportant,
    effectiveVersion,
    targetEdition
  );
  const newPtr0 = 26 + oldPtrs.length * 4 + newTfiBytes.length;
  const newPtrs = new Array<number>(oldPtrs.length);
  newPtrs[0] = newPtr0;
  for (let i = 0; i < oldPtrs.length - 1; i++) {
    const rep = replacements.get(i);
    const secLen = rep ? rep.length : oldPtrs[i + 1] - oldPtrs[i];
    newPtrs[i + 1] = newPtrs[i] + secLen;
  }

  const newSectionHeaderBytes = serializeSectionHeaderBytes(
    effectiveVersion,
    targetEdition,
    worldData.fileType,
    worldData.revision,
    worldData.rawFlags,
    worldData.isFavorite,
    newPtrs,
    newTfiBytes
  );

  const safeWorldName = nextProps.worldName ?? "";
  const safeWorldId = toInt(nextProps.worldId);
  const newFooterBytes = serializeFooterBytes(safeWorldName, safeWorldId);

  // 目标版本导出前回读校验
  try {
    if (newSectionHeaderBytes.length !== newPtrs[0]) {
      throw new Error("SectionHeader length mismatch with sectionPointers[0]");
    }
    const verifiedProps = parseHeaderFlagsSection(newHeaderBytes, effectiveVersion);
    if (verifiedProps.worldName !== safeWorldName || verifiedProps.worldId !== safeWorldId) {
      throw new Error("HeaderFlags round-trip name or worldId mismatch");
    }
    if (newChestsBytes) parseChestsSection(newChestsBytes, effectiveVersion);
    if (newSignsBytes) parseSignsSection(newSignsBytes);
    if (newNpcsBytes) parseNpcsSection(newNpcsBytes, effectiveVersion);
    if (newTileEntitiesBytes) verifyTileEntitiesSection(newTileEntitiesBytes, effectiveVersion);
    if (newBestiaryBytes) parseBestiarySection(newBestiaryBytes);
    if (newCpBytes) {
      const verifiedCp = parseCreativePowersSection(newCpBytes);
      if (!verifiedCp.ok) {
        throw new Error("CreativePowers round-trip verification failed");
      }
    }
    const fr = new BinaryReader(newFooterBytes);
    if (!fr.readBoolean() || fr.readString() !== safeWorldName || fr.readInt32() !== safeWorldId) {
      throw new Error("Footer round-trip verification failed");
    }
  } catch (err) {
    throw new AppError("EXPORT_VERIFY", "[TF_ERR:CORE_WLD_CONVERT_VERIFY_TITLE]", {
      suggestion: "[TF_ERR:CORE_WLD_CONVERT_VERIFY_SUGGESTION]",
      context: {
        fileName: worldData.fileName,
        sourceVersion: worldData.version,
        targetVersion: effectiveVersion,
        targetEdition,
      },
      cause: err,
    });
  }

  const parts: BlobPart[] = [
    newSectionHeaderBytes as BlobPart,
    newHeaderBytes as BlobPart,
  ];

  // 从 Section 1 起按原偏移或替换切片顺序组装 [ptr1..footerStart)
  let cursor = oldPtrs[1];
  const sortedSecs = [...replacements.keys()]
    .filter((idx) => idx >= 1)
    .sort((a, b) => a - b);
  for (const secIdx of sortedSecs) {
    const secStart = oldPtrs[secIdx];
    const secEnd = oldPtrs[secIdx + 1];
    if (secStart > cursor) {
      parts.push(file.slice(cursor, secStart));
    }
    parts.push(replacements.get(secIdx)! as BlobPart);
    cursor = secEnd;
  }
  if (cursor < worldData.footerStart) {
    parts.push(file.slice(cursor, worldData.footerStart));
  }

  parts.push(newFooterBytes as BlobPart);
  if (worldData.footerEnd < worldData.fileSize) {
    parts.push(file.slice(worldData.footerEnd));
  }

  return {
    blob: new Blob(parts, { type: "application/octet-stream" }),
    report: {
      sourceVersion: worldData.version,
      targetVersion: effectiveVersion,
      tilesCleared,
      frameTilesCleared,
      wallsCleared,
      chestItemsCleared,
      chestPrefixesReset,
      orphanChestsRemoved,
      npcsRemoved,
      mobsRemoved,
      tileEntitiesRemoved,
      tileEntityItemsCleared,
      townRoomsRemoved,
    },
  };
}
