import { BinaryReader, BinaryWriter } from "./binary";
import { getMaxItemIdForVersion, type EditionType } from "./plr";
import {
  LATEST_RELOGIC_VERSION,
  LATEST_TILE_LIMITS,
  WLD_CONVERT_MAX_VERSION,
  WLD_CONVERT_MIN_GAME_VERSION,
  WLD_CONVERT_MIN_VERSION,
  XINDONG_CURRENT_VERSION,
} from "./versionConfig";
import type { WldWorldProperties } from "./wld";
import type { WldChestsSection, WldMob, WldNpcsSection, WldTownNpc } from "./wldSections";

export { WLD_CONVERT_MIN_VERSION, WLD_CONVERT_MAX_VERSION };

export interface WldVersionItem {
  version: number;
  gameVersion: string;
  desc?: string;
  highlight?: boolean;
}

/**
 * 1.4.4.9 (v279) ~ 1.4.6.2 (v329) 支持互转的地图目标版本
 */
export const WLD_TARGET_VERSIONS: WldVersionItem[] = [
  {
    version: 329,
    gameVersion: "1.4.6.2",
    desc: LATEST_RELOGIC_VERSION === 329 ? "最新国际服正式版" : undefined,
    highlight: true,
  },
  {
    version: 326,
    gameVersion: "1.4.5.8",
    desc: XINDONG_CURRENT_VERSION === 326 ? "法爷归来 / 国服最新版" : "法爷归来",
    highlight: true,
  },
  { version: 325, gameVersion: "1.4.5.7" },
  { version: 319, gameVersion: "1.4.5.6" },
  { version: 318, gameVersion: "1.4.5.5" },
  { version: 317, gameVersion: "1.4.5.4" },
  { version: 316, gameVersion: "1.4.5.3" },
  { version: 315, gameVersion: "1.4.5.0 ~ 1.4.5.2", highlight: true },
  { version: WLD_CONVERT_MIN_VERSION, gameVersion: WLD_CONVERT_MIN_GAME_VERSION, desc: "1.4.4 主流稳定版", highlight: true },
];

export interface WldVersionLimits {
  tileCount: number;
  wallCount: number;
  maxItemId: number;
  npcCount: number;
  prefixCount: number;
  maxTileEntityType: number;
  maxBannerTypes: number;
}

export interface WldConvertReport {
  sourceVersion: number;
  targetVersion: number;
  tilesCleared: number;
  frameTilesCleared: number;
  wallsCleared: number;
  chestItemsCleared: number;
  chestPrefixesReset: number;
  orphanChestsRemoved: number;
  npcsRemoved: number;
  mobsRemoved: number;
  tileEntitiesRemoved: number;
  tileEntityItemsCleared: number;
  townRoomsRemoved: number;
}

export function isWldConvertibleVersion(version: number | null | undefined): boolean {
  return typeof version === "number" && version >= WLD_CONVERT_MIN_VERSION && version <= WLD_CONVERT_MAX_VERSION;
}

export function getWldVersionLimits(version: number, edition: EditionType): WldVersionLimits {
  const maxItemId = getMaxItemIdForVersion(version, edition);
  if (version >= 325) {
    return {
      tileCount: edition === "xindong" ? LATEST_TILE_LIMITS.xindongTileCount : LATEST_TILE_LIMITS.relogicTileCount,
      wallCount: LATEST_TILE_LIMITS.wallCount,
      maxItemId,
      npcCount: LATEST_TILE_LIMITS.npcCount,
      prefixCount: LATEST_TILE_LIMITS.prefixCount,
      maxTileEntityType: LATEST_TILE_LIMITS.maxTileEntityType,
      maxBannerTypes: LATEST_TILE_LIMITS.maxBannerTypes,
    };
  }
  if (version >= 315) {
    return {
      tileCount: 754,
      wallCount: 367,
      maxItemId,
      npcCount: 697,
      prefixCount: 98,
      maxTileEntityType: 10,
      maxBannerTypes: 293,
    };
  }
  // 1.4.4.x (v279 ~ v288)
  return {
    tileCount: 693,
    wallCount: 347,
    maxItemId,
    npcCount: 688,
    prefixCount: 85,
    maxTileEntityType: 7,
    maxBannerTypes: 290,
  };
}

// 1.4.5+ 新增且 tileFrameImportant 为 true 的图格索引（与 1.4.6.1 官方存档实测一致）
const V145_IMPORTANT_TILES = [
  693, 694, 695, 696, 698, 699, 700, 701, 702, 703, 704, 705, 706, 707, 709,
  710, 711, 712, 713, 714, 715, 716, 720, 721, 723, 724, 725, 726, 733, 751, 752, 753,
];

/**
 * 构建对齐目标版本与发行版的 tileFrameImportant 位图段（uint16 长度 + packed bits）
 */
export function buildTargetTileFrameImportant(
  srcRaw: Uint8Array,
  targetVersion: number,
  targetEdition: EditionType
): Uint8Array {
  const srcCount = srcRaw.length >= 2 ? srcRaw[0] | (srcRaw[1] << 8) : 0;
  const targetCount = getWldVersionLimits(targetVersion, targetEdition).tileCount;
  const byteLen = Math.ceil(targetCount / 8);
  const out = new Uint8Array(2 + byteLen);
  out[0] = targetCount & 0xff;
  out[1] = (targetCount >> 8) & 0xff;

  const copyBits = Math.min(srcCount, targetCount);
  for (let i = 0; i < copyBits; i++) {
    const srcByte = srcRaw[2 + (i >> 3)];
    if (srcByte !== undefined && (srcByte & (1 << (i & 7))) !== 0) {
      out[2 + (i >> 3)] |= 1 << (i & 7);
    }
  }

  // 从 1.4.4.9 (693) 升级到 1.4.5+ (754/755) 时补齐新增家具/图格的 FrameImportant 位
  if (targetCount > 693 && srcCount <= 693) {
    for (const bit of V145_IMPORTANT_TILES) {
      if (bit < targetCount) {
        out[2 + (bit >> 3)] |= 1 << (bit & 7);
      }
    }
    if (targetCount >= 755) {
      out[2 + (754 >> 3)] |= 1 << (754 & 7);
    }
  } else if (targetCount >= 755 && srcCount === 754) {
    // 1.4.6.1 (754) -> 心动 1.4.5.8 (755)
    out[2 + (754 >> 3)] |= 1 << (754 & 7);
  }

  const extraBits = targetCount & 7;
  if (extraBits !== 0 && byteLen > 0) {
    out[2 + byteLen - 1] &= (1 << extraBits) - 1;
  }

  return out;
}

// NPCID (< 688) -> BannerID (< 293) 官方映射表，用于跨 v289 边界互转时保留击杀统计
const NPC_TO_BANNER_PAIRS: ReadonlyArray<readonly [number, number]> = [
  [1, 69], [2, 25], [3, 87], [6, 27], [7, 104], [8, 104], [9, 104], [10, 84], [11, 84], [12, 84],
  [16, 146], [21, 67], [23, 55], [24, 50], [25, 50], [26, 40], [27, 38], [28, 42], [29, 39], [30, 39],
  [31, 247], [32, 68], [33, 68], [34, 102], [39, 13], [40, 13], [41, 13], [42, 47], [43, 54], [44, 178],
  [45, 177], [46, 14], [47, 18], [48, 44], [49, 7], [51, 130], [52, 106], [53, 176], [55, 43], [56, 168],
  [57, 19], [58, 61], [59, 135], [60, 45], [61, 79], [62, 24], [63, 51], [64, 243], [65, 66], [66, 24],
  [67, 20], [69, 4], [71, 107], [73, 41], [74, 8], [75, 63], [77, 6], [78, 57], [79, 245], [80, 246],
  [81, 99], [82, 85], [83, 23], [84, 28], [85, 16], [86, 77], [87, 86], [88, 86], [89, 86], [90, 86],
  [91, 86], [92, 86], [93, 114], [94, 100], [95, 84], [96, 84], [97, 84], [98, 83], [99, 83], [100, 83],
  [101, 96], [102, 1], [103, 244], [104, 81], [109, 17], [110, 164], [111, 118], [112, 100], [120, 15], [121, 167],
  [122, 37], [132, 87], [133, 288], [137, 128], [138, 129], [140, 153], [141, 75], [143, 170], [144, 145], [145, 169],
  [147, 126], [148, 150], [149, 150], [150, 124], [151, 134], [152, 116], [153, 74], [154, 248], [155, 82], [156, 242],
  [157, 5], [158, 78], [159, 78], [161, 29], [162, 34], [163, 9], [164, 71], [165, 71], [166, 73], [167, 179],
  [168, 98], [169, 48], [170, 60], [171, 60], [172, 160], [173, 21], [174, 46], [175, 88], [176, 287], [177, 26],
  [179, 22], [180, 60], [181, 30], [182, 31], [183, 101], [184, 171], [185, 70], [186, 87], [187, 87], [188, 87],
  [189, 87], [190, 25], [191, 25], [192, 25], [193, 25], [194, 25], [195, 80], [196, 80], [197, 89], [198, 53],
  [199, 53], [200, 87], [201, 67], [202, 67], [203, 67], [204, 172], [205, 56], [206, 49], [212, 62], [213, 239],
  [214, 238], [215, 240], [216, 237], [217, 97], [218, 103], [219, 133], [220, 250], [221, 174], [223, 64], [224, 32],
  [225, 76], [226, 33], [230, 43], [231, 47], [232, 47], [233, 47], [234, 47], [235, 47], [236, 52], [237, 52],
  [238, 9], [239, 12], [240, 12], [241, 10], [242, 11], [243, 125], [244, 157], [250, 2], [251, 111], [252, 59],
  [253, 65], [254, 72], [255, 72], [256, 36], [257, 3], [258, 58], [259, 35], [260, 35], [261, 35], [268, 127],
  [269, 161], [270, 161], [271, 161], [272, 161], [273, 91], [274, 91], [275, 91], [276, 91], [277, 121], [278, 121],
  [279, 121], [280, 121], [281, 156], [282, 156], [283, 147], [284, 147], [285, 105], [286, 105], [287, 95], [288, 108],
  [289, 115], [290, 149], [291, 166], [292, 175], [293, 165], [294, 247], [295, 247], [296, 247], [297, 8], [298, 8],
  [301, 158], [302, 69], [303, 14], [304, 123], [305, 162], [306, 162], [307, 162], [308, 162], [309, 162], [310, 162],
  [311, 162], [312, 162], [313, 162], [314, 162], [315, 120], [316, 113], [317, 25], [318, 25], [319, 87], [320, 87],
  [321, 87], [322, 67], [323, 67], [324, 67], [326, 173], [329, 122], [330, 152], [331, 87], [332, 87], [333, 69],
  [334, 69], [335, 69], [336, 69], [337, 14], [338, 185], [339, 185], [340, 185], [341, 154], [342, 117], [343, 184],
  [347, 110], [348, 148], [349, 148], [350, 109], [351, 132], [352, 112], [378, 17], [379, 92], [380, 180], [381, 136],
  [382, 142], [383, 141], [384, 141], [385, 140], [386, 138], [387, 144], [388, 137], [389, 139], [390, 143], [391, 163],
  [402, 217], [403, 217], [404, 217], [405, 221], [406, 220], [407, 218], [408, 218], [409, 219], [410, 219], [411, 216],
  [412, 224], [413, 224], [414, 224], [415, 226], [416, 225], [417, 223], [418, 222], [419, 227], [420, 230], [421, 229],
  [423, 231], [424, 228], [425, 236], [426, 233], [427, 234], [428, 232], [429, 235], [430, 87], [431, 29], [432, 87],
  [433, 87], [434, 87], [435, 87], [436, 87], [438, 93], [449, 67], [450, 67], [451, 67], [452, 67], [460, 196],
  [461, 191], [462, 190], [463, 199], [464, 281], [465, 282], [466, 197], [467, 198], [468, 192], [469, 195], [470, 283],
  [471, 186], [472, 186], [473, 284], [474, 285], [475, 286], [477, 193], [478, 193], [479, 193], [480, 201], [481, 202],
  [482, 204], [483, 203], [489, 205], [490, 206], [494, 189], [495, 189], [496, 188], [497, 188], [498, 187], [499, 187],
  [500, 187], [501, 187], [502, 187], [503, 187], [504, 187], [505, 187], [506, 187], [508, 210], [509, 209], [510, 208],
  [511, 208], [512, 208], [513, 207], [514, 207], [515, 207], [516, 226], [518, 225], [520, 241], [524, 211], [525, 211],
  [526, 211], [527, 211], [528, 212], [529, 212], [530, 215], [531, 215], [532, 214], [533, 213], [536, 267], [537, 249],
  [540, 14], [541, 251], [542, 252], [543, 253], [544, 254], [545, 255], [546, 256], [552, 258], [553, 258], [554, 258],
  [555, 257], [556, 257], [557, 257], [558, 264], [559, 264], [560, 264], [561, 265], [562, 265], [563, 265], [566, 259],
  [567, 259], [568, 263], [569, 263], [570, 260], [571, 260], [572, 262], [573, 262], [574, 261], [575, 261], [578, 266],
  [580, 210], [581, 209], [582, 280], [586, 268], [587, 269], [590, 87], [591, 87], [618, 273], [619, 270], [620, 272],
  [621, 271], [622, 271], [623, 271], [624, 275], [628, 274], [629, 16], [630, 277], [631, 276], [632, 87], [634, 279],
  [635, 278], [665, 177], [676, 289],
];

/**
 * 流式扫描并清洗 Section 1（物块与墙壁区），零拷贝之外的最快内存清洗器
 */
export function sanitizeTilesSection(
  srcBytes: Uint8Array,
  srcTfiRaw: Uint8Array,
  targetTileCount: number,
  targetWallCount: number,
  maxTilesY = 0,
  frameBounds?: Readonly<Record<number, readonly [number, number]>>
): {
  bytes: Uint8Array;
  tilesCleared: number;
  frameTilesCleared: number;
  wallsCleared: number;
  clearedContainerCoords: Set<string>;
  modified: boolean;
} {
  const tfiCount = srcTfiRaw.length >= 2 ? srcTfiRaw[0] | (srcTfiRaw[1] << 8) : 0;
  const out = new Uint8Array(srcBytes.length);
  let p = 0;
  let q = 0;
  const len = srcBytes.length;
  let tilesCleared = 0;
  let frameTilesCleared = 0;
  let wallsCleared = 0;
  let tileIdx = 0;
  const clearedContainerCoords = new Set<string>();

  while (p < len) {
    let f1 = srcBytes[p++];
    let f2 = 0;
    let f3 = 0;
    let f4 = 0;
    if (f1 & 1) {
      f2 = srcBytes[p++];
      if (f2 & 1) {
        f3 = srcBytes[p++];
        if (f3 & 1) {
          f4 = srcBytes[p++];
        }
      }
    }

    const origHasTile = (f1 & 2) !== 0;
    let tileId = 0;
    let tileIsHi = false;
    let frameBytesStart = 0;
    let frameBytesLen = 0;
    let frameX = 0;
    let frameY = 0;
    let hasTileColor = false;
    let tileColor = 0;

    if (origHasTile) {
      tileIsHi = (f1 & 32) !== 0;
      if (tileIsHi) {
        tileId = srcBytes[p] | (srcBytes[p + 1] << 8);
        p += 2;
      } else {
        tileId = srcBytes[p++];
      }
      if (tileId < tfiCount && (srcTfiRaw[2 + (tileId >> 3)] & (1 << (tileId & 7))) !== 0) {
        frameBytesStart = p;
        frameBytesLen = 4;
        const rawFx = srcBytes[p] | (srcBytes[p + 1] << 8);
        const rawFy = srcBytes[p + 2] | (srcBytes[p + 3] << 8);
        frameX = (rawFx << 16) >> 16;
        frameY = (rawFy << 16) >> 16;
        p += 4;
      }
      if (f3 & 8) {
        hasTileColor = true;
        tileColor = srcBytes[p++];
      }
    }

    const origHasWall = (f1 & 4) !== 0;
    let wallLo = 0;
    let hasWallColor = false;
    let wallColor = 0;
    if (origHasWall) {
      wallLo = srcBytes[p++];
      if (f3 & 16) {
        hasWallColor = true;
        wallColor = srcBytes[p++];
      }
    }

    const liqType = (f1 & 24) >> 3;
    let liqAmount = 0;
    if (liqType !== 0) {
      liqAmount = srcBytes[p++];
    }

    let wallHi = 0;
    if (f3 & 64) {
      wallHi = srcBytes[p++];
    }
    const wallId = origHasWall ? ((wallHi << 8) | wallLo) : 0;

    const rleType = (f1 & 192) >> 6;
    let rle = 0;
    if (rleType === 1) {
      rle = srcBytes[p++];
    } else if (rleType === 2) {
      rle = srcBytes[p] | (srcBytes[p + 1] << 8);
      p += 2;
    }

    const runCount = 1 + rle;
    let keepTile = origHasTile;
    let clearByFrame = false;
    if (origHasTile) {
      if (tileId >= targetTileCount) {
        keepTile = false;
      } else if (frameBounds && frameBytesLen > 0) {
        const bound = frameBounds[tileId];
        if (bound && (frameX < 0 || frameY < 0 || frameX >= bound[0] || frameY >= bound[1])) {
          keepTile = false;
          clearByFrame = true;
        }
      }
    }

    if (origHasTile && !keepTile) {
      tilesCleared += runCount;
      if (clearByFrame) frameTilesCleared += runCount;
      if (maxTilesY > 0 && (tileId === 21 || tileId === 88 || tileId === 467)) {
        for (let k = 0; k < runCount; k++) {
          const cur = tileIdx + k;
          const cx = Math.floor(cur / maxTilesY);
          const cy = cur % maxTilesY;
          clearedContainerCoords.add(`${cx},${cy}`);
        }
      }
      f1 &= ~(2 | 32);
      f2 &= ~(16 | 32 | 64);
      f3 &= ~(4 | 8);
      f4 &= ~(2 | 8);
    }

    let keepWall = origHasWall;
    if (origHasWall && wallId >= targetWallCount) {
      keepWall = false;
      wallsCleared += runCount;
      f1 &= ~4;
      f3 &= ~(16 | 64);
      f4 &= ~(4 | 16);
    }

    tileIdx += runCount;

    // 规范化 flags 级联标志位，避免写入空 f2/f3/f4
    f4 &= ~1;
    if (f4 === 0) f3 &= ~1;
    else f3 |= 1;

    if (f3 === 0) f2 &= ~1;
    else f2 |= 1;

    if (f2 === 0) f1 &= ~1;
    else f1 |= 1;

    out[q++] = f1;
    if (f1 & 1) {
      out[q++] = f2;
      if (f2 & 1) {
        out[q++] = f3;
        if (f3 & 1) {
          out[q++] = f4;
        }
      }
    }

    if (keepTile) {
      if (tileIsHi) {
        out[q++] = tileId & 0xff;
        out[q++] = (tileId >> 8) & 0xff;
      } else {
        out[q++] = tileId & 0xff;
      }
      if (frameBytesLen > 0) {
        out[q++] = srcBytes[frameBytesStart];
        out[q++] = srcBytes[frameBytesStart + 1];
        out[q++] = srcBytes[frameBytesStart + 2];
        out[q++] = srcBytes[frameBytesStart + 3];
      }
      if (hasTileColor) {
        out[q++] = tileColor;
      }
    }

    if (keepWall) {
      out[q++] = wallLo;
      if (hasWallColor) {
        out[q++] = wallColor;
      }
    }

    if (liqType !== 0) {
      out[q++] = liqAmount;
    }

    if (keepWall && (f3 & 64)) {
      out[q++] = wallHi;
    }

    if (rleType === 1) {
      out[q++] = rle & 0xff;
    } else if (rleType === 2) {
      out[q++] = rle & 0xff;
      out[q++] = (rle >> 8) & 0xff;
    }
  }

  if (p !== len) {
    throw new Error(`物块区流式解码越界 (${p} !== ${len})`);
  }

  if (tilesCleared === 0 && wallsCleared === 0) {
    return {
      bytes: srcBytes,
      tilesCleared: 0,
      frameTilesCleared: 0,
      wallsCleared: 0,
      clearedContainerCoords,
      modified: false,
    };
  }

  return {
    bytes: out.subarray(0, q),
    tilesCleared,
    frameTilesCleared,
    wallsCleared,
    clearedContainerCoords,
    modified: true,
  };
}

interface RawSlotItem {
  id: number;
  prefix: number;
  stack: number;
}

function readShortItem(r: BinaryReader): RawSlotItem {
  return {
    id: r.readInt16(),
    prefix: r.readUInt8(),
    stack: r.readInt16(),
  };
}

function writeShortItem(w: BinaryWriter, item: RawSlotItem) {
  w.writeInt16(item.id);
  w.writeUInt8(item.prefix);
  w.writeInt16(item.stack);
}

function isAirItem(item: RawSlotItem): boolean {
  return item.id <= 0 || item.stack <= 0;
}

function sanitizeSlotItem(
  item: RawSlotItem,
  limits: WldVersionLimits
): { item: RawSlotItem; cleared: boolean } {
  if (isAirItem(item)) {
    return { item: { id: 0, prefix: 0, stack: 0 }, cleared: false };
  }
  if (item.id > limits.maxItemId) {
    return { item: { id: 0, prefix: 0, stack: 0 }, cleared: true };
  }
  const prefix = item.prefix >= limits.prefixCount ? 0 : item.prefix;
  return { item: { id: item.id, prefix, stack: item.stack }, cleared: false };
}

type ParsedTileEntity =
  | { type: 0; id: number; x: number; y: number; npc: number }
  | { type: 1 | 4 | 6 | 8; id: number; x: number; y: number; item: RawSlotItem }
  | { type: 2; id: number; x: number; y: number; logicCheck: number; on: boolean }
  | {
      type: 3;
      id: number;
      x: number;
      y: number;
      equip: RawSlotItem[]; // len 9
      dyes: RawSlotItem[]; // len 9
      misc: RawSlotItem[]; // len 1
      pose: number;
    }
  | { type: 5; id: number; x: number; y: number; items: RawSlotItem[]; dyes: RawSlotItem[] }
  | { type: 7; id: number; x: number; y: number }
  | { type: 9 | 10; id: number; x: number; y: number; itemType: number };

function emptySlot(): RawSlotItem {
  return { id: 0, prefix: 0, stack: 0 };
}

function parseTileEntities(bytes: Uint8Array, version: number): ParsedTileEntity[] {
  const r = new BinaryReader(bytes);
  const count = r.readInt32();
  const entities: ParsedTileEntity[] = [];

  for (let i = 0; i < count; i++) {
    const type = r.readUInt8();
    const id = r.readInt32();
    const x = r.readInt16();
    const y = r.readInt16();

    if (type === 0) {
      entities.push({ type: 0, id, x, y, npc: r.readInt16() });
    } else if (type === 1 || type === 4 || type === 6 || type === 8) {
      entities.push({ type, id, x, y, item: readShortItem(r) });
    } else if (type === 2) {
      entities.push({ type: 2, id, x, y, logicCheck: r.readUInt8(), on: r.readBoolean() });
    } else if (type === 3) {
      const b0 = r.readUInt8();
      const b1 = r.readUInt8();
      const pose = version >= 307 ? r.readUInt8() : 0;
      const b3 = version >= 308 ? r.readUInt8() : 0;

      const equip: RawSlotItem[] = Array.from({ length: 9 }, emptySlot);
      const dyes: RawSlotItem[] = Array.from({ length: 9 }, emptySlot);
      const misc: RawSlotItem[] = [emptySlot()];

      for (let k = 0; k < 8; k++) {
        if ((b0 & (1 << k)) !== 0) equip[k] = readShortItem(r);
      }
      if (version >= 308 && (b3 & 0x02) !== 0) {
        equip[8] = readShortItem(r);
      }
      for (let k = 0; k < 8; k++) {
        if ((b1 & (1 << k)) !== 0) dyes[k] = readShortItem(r);
      }
      if (version >= 308 && (b3 & 0x04) !== 0) {
        dyes[8] = readShortItem(r);
      }
      if (version >= 308 && (b3 & 0x01) !== 0) {
        misc[0] = readShortItem(r);
      }

      entities.push({ type: 3, id, x, y, equip, dyes, misc, pose });
    } else if (type === 5) {
      const bits = r.readUInt8();
      const items: RawSlotItem[] = [emptySlot(), emptySlot()];
      const dyes: RawSlotItem[] = [emptySlot(), emptySlot()];
      for (let k = 0; k < 2; k++) {
        if ((bits & (1 << k)) !== 0) items[k] = readShortItem(r);
      }
      for (let k = 0; k < 2; k++) {
        if ((bits & (1 << (k + 2))) !== 0) dyes[k] = readShortItem(r);
      }
      entities.push({ type: 5, id, x, y, items, dyes });
    } else if (type === 7) {
      entities.push({ type: 7, id, x, y });
    } else if (type === 9 || type === 10) {
      entities.push({ type, id, x, y, itemType: r.readInt16() });
    } else {
      throw new Error(`不支持的图格实体类型 #${type}`);
    }
  }

  if (r.remaining !== 0) {
    throw new Error(`图格实体区末尾剩余未读字节: ${r.remaining}`);
  }
  return entities;
}

function serializeTileEntities(entities: ParsedTileEntity[], version: number): Uint8Array {
  const w = new BinaryWriter();
  w.writeInt32(entities.length);

  for (const ent of entities) {
    w.writeUInt8(ent.type);
    w.writeInt32(ent.id);
    w.writeInt16(ent.x);
    w.writeInt16(ent.y);

    if (ent.type === 0) {
      w.writeInt16(ent.npc);
    } else if (ent.type === 1 || ent.type === 4 || ent.type === 6 || ent.type === 8) {
      writeShortItem(w, ent.item);
    } else if (ent.type === 2) {
      w.writeUInt8(ent.logicCheck);
      w.writeBoolean(ent.on);
    } else if (ent.type === 3) {
      let b0 = 0;
      let b1 = 0;
      for (let k = 0; k < 8; k++) {
        if (!isAirItem(ent.equip[k])) b0 |= 1 << k;
        if (!isAirItem(ent.dyes[k])) b1 |= 1 << k;
      }
      let b3 = 0;
      if (version >= 308) {
        if (!isAirItem(ent.misc[0])) b3 |= 0x01;
        if (!isAirItem(ent.equip[8])) b3 |= 0x02;
        if (!isAirItem(ent.dyes[8])) b3 |= 0x04;
      }

      w.writeUInt8(b0);
      w.writeUInt8(b1);
      if (version >= 307) w.writeUInt8(ent.pose);
      if (version >= 308) w.writeUInt8(b3);

      for (let k = 0; k < 8; k++) {
        if ((b0 & (1 << k)) !== 0) writeShortItem(w, ent.equip[k]);
      }
      if (version >= 308 && (b3 & 0x02) !== 0) {
        writeShortItem(w, ent.equip[8]);
      }
      for (let k = 0; k < 8; k++) {
        if ((b1 & (1 << k)) !== 0) writeShortItem(w, ent.dyes[k]);
      }
      if (version >= 308 && (b3 & 0x04) !== 0) {
        writeShortItem(w, ent.dyes[8]);
      }
      if (version >= 308 && (b3 & 0x01) !== 0) {
        writeShortItem(w, ent.misc[0]);
      }
    } else if (ent.type === 5) {
      let bits = 0;
      for (let k = 0; k < 2; k++) {
        if (!isAirItem(ent.items[k])) bits |= 1 << k;
        if (!isAirItem(ent.dyes[k])) bits |= 1 << (k + 2);
      }
      w.writeUInt8(bits);
      for (let k = 0; k < 2; k++) {
        if ((bits & (1 << k)) !== 0) writeShortItem(w, ent.items[k]);
      }
      for (let k = 0; k < 2; k++) {
        if ((bits & (1 << (k + 2))) !== 0) writeShortItem(w, ent.dyes[k]);
      }
    } else if (ent.type === 9 || ent.type === 10) {
      w.writeInt16(ent.itemType);
    }
  }

  return w.toUint8Array();
}

export function verifyTileEntitiesSection(bytes: Uint8Array, version: number): number {
  return parseTileEntities(bytes, version).length;
}

/**
 * 清洗并重编码 Section 5（图格实体：展示台、武器架、人体模型、帽架、传送塔、风筝/小动物锚点等）
 */
export function sanitizeTileEntitiesSection(
  srcBytes: Uint8Array,
  srcVersion: number,
  targetVersion: number,
  limits: WldVersionLimits
): {
  bytes: Uint8Array;
  entitiesRemoved: number;
  itemsCleared: number;
} {
  const parsed = parseTileEntities(srcBytes, srcVersion);
  const kept: ParsedTileEntity[] = [];
  let entitiesRemoved = 0;
  let itemsCleared = 0;

  for (const ent of parsed) {
    if (ent.type > limits.maxTileEntityType) {
      entitiesRemoved++;
      continue;
    }

    if (ent.type === 0) {
      const npc = ent.npc >= limits.npcCount ? -1 : ent.npc;
      kept.push({ ...ent, npc });
    } else if (ent.type === 1 || ent.type === 4 || ent.type === 6 || ent.type === 8) {
      const res = sanitizeSlotItem(ent.item, limits);
      if (res.cleared) itemsCleared++;
      kept.push({ ...ent, item: res.item });
    } else if (ent.type === 3) {
      const equip = ent.equip.map((it) => {
        const r = sanitizeSlotItem(it, limits);
        if (r.cleared) itemsCleared++;
        return r.item;
      });
      const dyes = ent.dyes.map((it) => {
        const r = sanitizeSlotItem(it, limits);
        if (r.cleared) itemsCleared++;
        return r.item;
      });
      const misc = ent.misc.map((it) => {
        const r = sanitizeSlotItem(it, limits);
        if (r.cleared) itemsCleared++;
        return r.item;
      });
      if (targetVersion < 308) {
        if (!isAirItem(equip[8])) {
          equip[8] = emptySlot();
          itemsCleared++;
        }
        if (!isAirItem(dyes[8])) {
          dyes[8] = emptySlot();
          itemsCleared++;
        }
        if (!isAirItem(misc[0])) {
          misc[0] = emptySlot();
          itemsCleared++;
        }
      }
      kept.push({
        ...ent,
        equip,
        dyes,
        misc,
        pose: targetVersion >= 307 ? ent.pose : 0,
      });
    } else if (ent.type === 5) {
      const items = ent.items.map((it) => {
        const r = sanitizeSlotItem(it, limits);
        if (r.cleared) itemsCleared++;
        return r.item;
      });
      const dyes = ent.dyes.map((it) => {
        const r = sanitizeSlotItem(it, limits);
        if (r.cleared) itemsCleared++;
        return r.item;
      });
      kept.push({ ...ent, items, dyes });
    } else if (ent.type === 9 || ent.type === 10) {
      let itemType = ent.itemType;
      if (itemType > limits.maxItemId) {
        itemType = 0;
        itemsCleared++;
      }
      kept.push({ ...ent, itemType });
    } else {
      kept.push(ent);
    }
  }

  // 若列表为空且无越界删除，可直接复写 4 字节 00 00 00 00
  return {
    bytes: serializeTileEntities(kept, targetVersion),
    entitiesRemoved,
    itemsCleared,
  };
}

/**
 * 清洗 Section 7（TownManager 城镇房屋房间坐标列表），过滤不存在于目标版本的 NPC ID
 */
export function sanitizeTownManagerSection(
  srcBytes: Uint8Array,
  limits: WldVersionLimits
): {
  bytes: Uint8Array;
  roomsRemoved: number;
} {
  const r = new BinaryReader(srcBytes);
  const count = r.readInt32();
  const kept: Array<{ npcId: number; x: number; y: number }> = [];
  let roomsRemoved = 0;

  for (let i = 0; i < count; i++) {
    const npcId = r.readInt32();
    const x = r.readInt32();
    const y = r.readInt32();
    if (npcId >= limits.npcCount) {
      roomsRemoved++;
    } else {
      kept.push({ npcId, x, y });
    }
  }

  if (roomsRemoved === 0) {
    return { bytes: srcBytes, roomsRemoved: 0 };
  }

  const w = new BinaryWriter();
  w.writeInt32(kept.length);
  for (const room of kept) {
    w.writeInt32(room.npcId);
    w.writeInt32(room.x);
    w.writeInt32(room.y);
  }
  return { bytes: w.toUint8Array(), roomsRemoved };
}

/**
 * 跨版本转换 HeaderProps（不直接修改内存中的编辑器对象）
 */
export function sanitizeHeaderForVersion(
  props: WldWorldProperties,
  srcVersion: number,
  targetVersion: number,
  limits: WldVersionLimits
): WldWorldProperties {
  if (srcVersion === targetVersion) {
    return props;
  }

  const next: WldWorldProperties = {
    ...props,
    uuid: new Uint8Array(props.uuid),
    teamSpawns: props.teamSpawns.map((s) => ({ ...s })),
    partyingNpcs: props.partyingNpcs.filter((id) => id < limits.npcCount),
    anglerWhoFinishedToday: [...props.anglerWhoFinishedToday],
    killCount: [...props.killCount],
    claimableBanners: [...props.claimableBanners],
    deprecatedManifestUint: targetVersion >= 289 ? props.deprecatedManifestUint : null,
    worldManifestData: targetVersion >= 289 ? props.worldManifestData : "",
    unknownHeaderTail: new Uint8Array(0),
  };

  // v289 边界切换 killCount 索引格式（NPCID <-> BannerID）
  if (srcVersion < 289 && targetVersion >= 289) {
    const bannerKills = new Array<number>(limits.maxBannerTypes).fill(0);
    for (const [npcId, bannerId] of NPC_TO_BANNER_PAIRS) {
      if (bannerId < bannerKills.length) {
        bannerKills[bannerId] += props.killCount[npcId] ?? 0;
      }
    }
    next.killCount = bannerKills;
    next.claimableBanners = new Array<number>(limits.maxBannerTypes).fill(0);
  } else if (srcVersion >= 289 && targetVersion < 289) {
    const npcKills = new Array<number>(limits.npcCount).fill(0);
    for (const [npcId, bannerId] of NPC_TO_BANNER_PAIRS) {
      if (npcId < npcKills.length && npcKills[npcId] === 0) {
        npcKills[npcId] = props.killCount[bannerId] ?? 0;
      }
    }
    next.killCount = npcKills;
    next.claimableBanners = [];
  } else if (targetVersion >= 289) {
    if (next.killCount.length > limits.maxBannerTypes) {
      next.killCount = next.killCount.slice(0, limits.maxBannerTypes);
    } else {
      while (next.killCount.length < limits.maxBannerTypes) next.killCount.push(0);
    }
    if (next.claimableBanners.length > limits.maxBannerTypes) {
      next.claimableBanners = next.claimableBanners.slice(0, limits.maxBannerTypes);
    } else {
      while (next.claimableBanners.length < limits.maxBannerTypes) next.claimableBanners.push(0);
    }
  } else if (next.killCount.length > limits.npcCount) {
    next.killCount = next.killCount.slice(0, limits.npcCount);
  }

  // 1.4.4.9 (v279) 不存在的 1.4.5+ 秘密种子标志归零，避免残留影响
  if (targetVersion < 289) {
    next.skyblockWorld = false;
    next.vampireSeed = false;
    next.infectedSeed = false;
    next.teamBasedSpawnsSeed = false;
    next.teamSpawns = [];
    next.dualDungeonsSeed = false;
    next.moreLightningSeed = false;
    next.noLightningSeed = false;
    next.noSpidersSeed = false;
    next.fastForwardTimeToDusk = false;
    next.moondialCooldown = 0;
  }

  return next;
}

/**
 * 清洗箱子内的超版本物品 ID 与前缀，并移除被清除国服/超版本容器的孤儿箱子记录
 */
export function sanitizeChestsForVersion(
  chests: WldChestsSection,
  limits: WldVersionLimits,
  clearedContainerCoords?: ReadonlySet<string>,
  targetVersion?: number
): {
  chests: WldChestsSection;
  itemsCleared: number;
  prefixesReset: number;
  orphanChestsRemoved: number;
} {
  let itemsCleared = 0;
  let prefixesReset = 0;
  let orphanChestsRemoved = 0;
  const legacySlotLimit =
    typeof targetVersion === "number" && targetVersion < 294
      ? Math.max(0, chests.legacyMaxItems || 40)
      : null;

  const cleanedChests = [];
  for (const chest of chests.chests) {
    if (clearedContainerCoords && clearedContainerCoords.has(`${chest.x},${chest.y}`)) {
      orphanChestsRemoved++;
      continue;
    }
    const items = chest.items.map((item) => {
      if (item.stack <= 0 || item.id <= 0) {
        return { stack: 0, id: 0, prefix: 0 };
      }
      if (item.id > limits.maxItemId) {
        itemsCleared++;
        return { stack: 0, id: 0, prefix: 0 };
      }
      if (item.prefix >= limits.prefixCount) {
        prefixesReset++;
        return { stack: item.stack, id: item.id, prefix: 0 };
      }
      return { ...item };
    });
    let overflowItems = chest.overflowItems;
    if (overflowItems && overflowItems.length > 0) {
      overflowItems = overflowItems
        .map((ov) => {
          if (ov.stack <= 0 || ov.id <= 0) return null;
          if (ov.id > limits.maxItemId) {
            itemsCleared++;
            return null;
          }
          if (ov.prefix >= limits.prefixCount) {
            prefixesReset++;
            return { ...ov, prefix: 0 };
          }
          return { ...ov };
        })
        .filter((ov): ov is NonNullable<typeof ov> => ov !== null);
    }

    if (legacySlotLimit !== null) {
      const spill: Array<{ stack: number; id: number; prefix: number }> = [];
      for (let i = legacySlotLimit; i < items.length; i++) {
        if (items[i].stack > 0 && items[i].id > 0) spill.push(items[i]);
      }
      if (overflowItems && overflowItems.length > 0) {
        for (const ov of overflowItems) {
          spill.push({ stack: ov.stack, id: ov.id, prefix: ov.prefix });
        }
      }
      const legacyItems = items.slice(0, legacySlotLimit);
      while (legacyItems.length < legacySlotLimit) {
        legacyItems.push({ stack: 0, id: 0, prefix: 0 });
      }
      for (const sp of spill) {
        const emptyIdx = legacyItems.findIndex((it) => it.stack <= 0 || it.id <= 0);
        if (emptyIdx >= 0) {
          legacyItems[emptyIdx] = sp;
        } else {
          itemsCleared++;
        }
      }
      cleanedChests.push({
        x: chest.x,
        y: chest.y,
        name: chest.name,
        maxItems: legacySlotLimit,
        items: legacyItems,
      });
      continue;
    }

    cleanedChests.push(
      overflowItems && overflowItems.length > 0
        ? { ...chest, items, overflowItems }
        : { x: chest.x, y: chest.y, name: chest.name, maxItems: chest.maxItems, items }
    );
  }

  return {
    chests: { legacyMaxItems: chests.legacyMaxItems, chests: cleanedChests },
    itemsCleared,
    prefixesReset,
    orphanChestsRemoved,
  };
}

/**
 * 清洗 NPC 列表中的超版本 NPC ID
 */
export function sanitizeNpcsForVersion(
  npcs: WldNpcsSection,
  limits: WldVersionLimits
): {
  npcs: WldNpcsSection;
  npcsRemoved: number;
  mobsRemoved: number;
} {
  const townNpcs: WldTownNpc[] = [];
  let npcsRemoved = 0;
  for (const npc of npcs.townNpcs) {
    if (npc.spriteId >= limits.npcCount) {
      npcsRemoved++;
    } else {
      townNpcs.push({ ...npc });
    }
  }

  const mobs: WldMob[] = [];
  let mobsRemoved = 0;
  for (const mob of npcs.mobs) {
    if (mob.spriteId >= limits.npcCount) {
      mobsRemoved++;
    } else {
      mobs.push({ ...mob });
    }
  }

  const shimmeredTownNpcs = npcs.shimmeredTownNpcs.filter((id) => id < limits.npcCount);

  return {
    npcs: { shimmeredTownNpcs, townNpcs, mobs },
    npcsRemoved,
    mobsRemoved,
  };
}

/**
 * 生成面向用户的版本兼容性提示文案
 */
export function getWldVersionCompatHints(
  srcVersion: number,
  targetVersion: number,
  srcEdition?: EditionType | "unknown",
  targetEdition?: EditionType
): string[] {
  const hints: string[] = [];

  if (srcEdition === "xindong" && targetEdition === "relogic") {
    hints.push("转国际服将自动清理国服专属方块、家具样式与物品。");
  }

  if (targetVersion > srcVersion) {
    hints.push("升版导出，保留原地形与物品。");
  } else if (targetVersion < srcVersion) {
    if (targetVersion < 289 && srcVersion >= 289) {
      hints.push("降至 1.4.4.9 将自动清理 1.4.5+ 新增方块、物品、NPC、实体与秘密种子。");
    } else if (targetVersion < 325 && srcVersion >= 325) {
      hints.push("降版将自动清理超版本新增物品与词缀。");
    } else {
      hints.push("降版将自动清理目标版本不支持的数据。");
    }
  }

  return hints;
}
