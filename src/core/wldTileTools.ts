import type { WldSign } from "./wldSections";

export const TOMBSTONE_TILE_ID = 85;
export const WOODEN_SIGN_TILE_ID = 55;
export const ANNOUNCEMENT_BOX_TILE_ID = 425;
export const TATTERED_SIGN_TILE_ID = 573;
export const SIGN_TILE_IDS = new Set([
  WOODEN_SIGN_TILE_ID,
  ANNOUNCEMENT_BOX_TILE_ID,
  TATTERED_SIGN_TILE_ID,
]);

export type SignTileKind = "sign" | "tatteredSign" | "announcementBox" | "tombstone" | "unknown";
export type SignFilterGroup = "sign" | "announcementBox" | "tombstone" | "unknown";

export interface ClassifiedSignMeta {
  kind: SignTileKind;
  filterGroup: SignFilterGroup;
  style: number | null;
  itemId: number;
  tileId: number | null;
}

export interface ScannedTombstone {
  key: string;
  x: number;
  y: number;
  style: number;
  tileCount: number;
  signIndex: number;
  text: string;
  isDeathMessage: boolean;
}

export interface TombstoneScanResult {
  tombstones: ScannedTombstone[];
  nonTombstoneSignsCount: number;
  orphanSignsCount: number;
}

export type TombstoneClearReason = "clear" | "regex_excluded" | "blank_kept" | "custom_kept";

export interface TombstoneClearEvaluation {
  item: ScannedTombstone;
  isEligible: boolean;
  excludedByRegex: boolean;
  willClear: boolean;
  reason: TombstoneClearReason;
}

const TRAILING_DATE_LINE_PATTERNS: RegExp[] = [
  /^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}$/,
  /^\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}$/,
  /^\d{4}\s*年\s*\d{1,2}\s*月\s*\d{1,2}\s*日$/,
  /^\d{4}\s*년\s*\d{1,2}\s*월\s*\d{1,2}\s*일$/,
  /^(?:[A-Za-z]+\s+\d{1,2},\s*\d{4}|\d{1,2}\s+[A-Za-z]+\s+\d{4})$/,
];

// 从 Terraria.exe 提取的官方 en-US / zh-Hans DeathText + DeathTextGeneric 模板，以及 1.1~1.3 历史版本与民间汉化常见死因兼容正则
const OFFICIAL_DEATH_PHRASE_PATTERNS: RegExp[] = [
  /^\S.*?(?: couldn't breathe| was buried alive| couldn't find the antidote| succumbed to the spores| couldn't put the fire out| was reduced to charcoal| was burnt to (?:a )?crisp| is a well-done steak| couldn't contain the watts| was turned into a battery|'s positive lifeforce became negative| became a lightning rod| tried to escape| was licked| got to 1st base with the Wall of Flesh| didn't materialize|'s legs appeared where their head should be| was slain| was stabbed| fell to (?:their|his|her) death| didn't bounce| invented gravity| discovered the meaning of defenestration| was freeeee, free-fallin'| tried to ice skate uphill| thought they could fly| left a crater| forgot their happy thought| forgot to breathe| is sleeping with the fish| drowned| is shark food| tried to drink a lake| discovered Atlantis| forgot to bring a towel| got melted| was incinerated| tried to swim in lava| likes to play in magma| is bad at the Floor Is Lava| shattered into pieces| can't be put back together again| needs to be swept up| just became another dirt pile| was consumed by the inferno| was killed by something in the dark| starved to death| couldn't find food| forgot to eat| became an astronaut| is now space debris| left orbit| has ascended| departed \S.+| died for the team| was never seen again| dug too deep| never stopped falling| entered the abyss| reached the core| shriveled in the sun| got sundried| was not a daywalker| forgot about daylight savings time| went toasty| let themselves cook| was eviscerated| was murdered|'s face was torn off|'s entrails were ripped out| was destroyed|'s skull was crushed| got massacred| got impaled| was torn in half| was decapitated| let their arms get torn off| watched their innards become outards| was brutally dissected|'s extremities were detached|'s body was mangled|'s vital organs were ruptured| was turned into a pile of flesh| was removed from .+| got snapped in half| was cut down the middle| was chopped up|'s plea for death was answered|'s meat was ripped off the bone|'s flailing about was finally stopped| had (?:their|his|her) head removed|'s bowels were unplugged|'s journey was ended| was sent to Ocram's House| was macerated| was exsanguinated| was sent to the bone zone| was spontaneously lobotomized| was pressed into a succulent pulp| was ground into sad meat|'s bones were shattered| was turned into monster food| had their home remodeled| was voluntold to donate blood| had their cap peeled back|'s top knot was carved off|'s parts were misplaced| was blended into a zesty sauce|'s spine was ripped out|'s living streak was ended| received a forced amputation|'s neck was snapped| was shredded to bits| succumbed to a fatal injury| was informed of their expiration date|'s incompetence was put on display|'s soul was extractinated| underwent a merciful euthanasia| was eaten from the bottom up| was deboned| had both kidneys stolen|'s depravity was ended|'s disc was herniated|'s body was donated to science| had their brain turned to jam| was turned into long pig| was sent to the farm|'s clogs were popped|'s ticker was stopped| was whacked in the head| got rubbed out| was degloved| was flayed| was ganked| got spanked| got got| got murked| was put in a glass coffin| was put on the wrong side of the grass| will quickly be forgotten| was smote| was sent to dirt jail)/i,
  /^\S.*?(?:无法呼吸|被活埋了|无法找到解药|感染孢子而死|无法把火扑灭|被烧成了焦炭|被烧得只剩渣了|成了全熟牛排|无法控制瓦数|变成了电池|的生命力从正变负|成了避雷针|试图逃跑|被舔了|被血肉墙亲了|未能成形|的腿长到脑袋那儿了|被杀死了|被捅了|摔死了|没有反弹|发明了重力|领悟了“抛出窗外”的意思|自由……自由落体了|尝试了滑冰上坡|认为自己会飞|留下了一个大坑|忘记了自己绝妙的想法|忘了呼吸|与鱼同眠|溺死了|成了鲨鱼的食物|试图饮尽湖水|发现了亚特兰蒂斯|忘了带毛巾|被熔化了|被烧成了灰|试图在熔岩中游泳|喜欢在岩浆中玩耍|不擅长玩“地板是熔岩”|碎成渣了|拼不起来了|需要扫掉了|变成了另一个土堆|被狱火吞噬了|被黑暗中的什么东西杀死了|饿死了|找不到食物|忘记吃东西了|成了宇航员|现在是太空垃圾|脱离了轨道|已飞升|已离开\S.+|为团队牺牲了|再也没有出现过|挖得太深了|从未停止下落|进入了深渊|到达了核心|在阳光下枯萎了|晒干了|曾经不是日行者|忘记了夏令时|烤焦了|把自己烤熟了|被掏空了|被谋杀了|的脸被撕烂了|的内脏被扯掉了|被毁灭了|的头骨被压碎了|被屠杀了|被刺穿了|被撕成两半了|被斩首了|的手臂没了|看着自己的内脏变成了“外脏”|被野蛮地解剖了|的四肢被扯掉了|的身体血肉模糊了|的重要器官毁了|变成了一滩肉|被踢出了.+|被折成两半了|被腰斩了|被千刀万剐了|求死的愿望实现了|被削肉去骨了|的挣扎终于停止了|的脑袋搬家了|的肠子被扯出来了|的旅程结束了|被送去见奥库瑞姆了|被浸渍了|被放干了血|被送到了骷髅区|被自发切除了脑叶|被压成了肉酱|被碾成了肉泥|的骨头被敲得粉碎|成了怪物的食物|的家被重塑了|被迫自愿献血了|的天灵盖被掀了|的头顶被削掉了|的零件放错了位置|被打成了爽口酱汁|的脊椎被扯掉了|的存活纪录被终结了|接受了强制截肢|的脖子被折断了|被撕成了碎片|重伤不治|被告知阳寿已尽|的无能被展示了|的灵魂被抽离了|经历了仁慈的安乐死|被自下而上地吃掉了|被去骨了|的两个肾都被偷了|的堕落结束了|的椎间盘脱出了|的遗体被捐赠给了科学|的大脑变成了果酱|变成了下酒菜|被送到了农场|咽下了最后一口气|的心跳停止了|的头部挨了一记猛的|被抹杀了|受了脱套伤|被剥了皮|被围杀了|被打屁股了|被抓到了|被杀掉了|被放进水晶棺里了|已经被埋了|很快就会被遗忘|被劈了|被送进了土牢)/,
  /(?:被.+?(?:杀死了|撕碎了|摧毁了|压碎了|斩首了|切成两半|蒸发了|烧死了|冰冻了|电死了|融化了|砸死了|刺死了|碾碎了|吞噬了|拍扁了|打死了|击杀了|夺去了生命|终结了|炸死了)|摔死了|从高处坠落|淹死了|窒息而死|没能及时逃脱|试图在岩浆中游泳|变成了一堆肉泥|被自己的爆炸物炸得粉碎|被彻底抹除了|化为灰烬|失血过多|被诅咒夺去了生命|被地狱之火吞噬)/,
  /\b(?:was slain|was murdered|was torn in half|was chopped in half|was decapitated|was eviscerated|was crushed|was flattened|was pulverized|was vaporized|was incinerated|was melted|was electrocuted|was obliterated|was eradicated|was destroyed|fell to (?:their|his|her) death|didn't bounce|tried to swim in lava|drowned|suffocated|was burnt to (?:a )?crisp|forgot how to breathe|lost (?:their|his|her) head|exploded)\b/i,
];

/** 判断墓碑文本是否为泰拉瑞亚原生死亡记录（含 1.4+ 尾行日期或官方/历史中英文死亡文案） */
export function isOfficialDeathMessage(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;

  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length >= 2) {
    const lastLine = lines[lines.length - 1];
    if (TRAILING_DATE_LINE_PATTERNS.some((re) => re.test(lastLine))) {
      return true;
    }
  }

  const firstLine = lines[0] ?? trimmed;
  return OFFICIAL_DEATH_PHRASE_PATTERNS.some((re) => re.test(firstLine) || re.test(trimmed));
}

export function compileExcludeRegex(
  pattern: string,
  ignoreCase = true
): { regex: RegExp | null; error: string | null } {
  const trimmed = pattern.trim();
  if (!trimmed) return { regex: null, error: null };
  try {
    return {
      regex: new RegExp(trimmed, ignoreCase ? "i" : ""),
      error: null,
    };
  } catch (err: any) {
    return {
      regex: null,
      error: err?.message || "[TF_ERR:CORE_INVALID_REGEX]",
    };
  }
}

export function evaluateTombstoneClearPlan(
  tombstones: ScannedTombstone[],
  opts: { includeDeath?: boolean; includeNonDeath: boolean; excludeRegex: RegExp | null }
): TombstoneClearEvaluation[] {
  const includeDeath = opts.includeDeath ?? true;
  return tombstones.map((item) => {
    const isEligible = item.isDeathMessage ? includeDeath : opts.includeNonDeath;
    const excludedByRegex = Boolean(isEligible && opts.excludeRegex && opts.excludeRegex.test(item.text));
    const willClear = isEligible && !excludedByRegex;

    let reason: TombstoneClearReason;
    if (willClear) {
      reason = "clear";
    } else if (excludedByRegex) {
      reason = "regex_excluded";
    } else if (!item.text.trim()) {
      reason = "blank_kept";
    } else {
      reason = "custom_kept";
    }

    return {
      item,
      isEligible,
      excludedByRegex,
      willClear,
      reason,
    };
  });
}

function getFurniture2x2Anchor(cx: number, cy: number, frameX: number, frameY: number) {
  const modX = ((frameX % 36) + 36) % 36;
  const modY = ((frameY % 36) + 36) % 36;
  const dx = Math.floor(modX / 18);
  const dy = Math.floor(modY / 18);
  return {
    ox: cx - dx,
    oy: cy - dy,
    style: frameX >= 0 ? Math.floor(frameX / 36) : 0,
  };
}

/** 扫描 Section 1 中的墓碑图格（TileID 85），并与标牌/墓碑/广播盒文字关联 */
export function scanWorldTombstones(
  srcBytes: Uint8Array,
  srcTfiRaw: Uint8Array,
  maxTilesY: number,
  signs: WldSign[]
): TombstoneScanResult {
  if (maxTilesY <= 0) {
    return { tombstones: [], nonTombstoneSignsCount: 0, orphanSignsCount: signs.length };
  }

  const tfiCount = srcTfiRaw.length >= 2 ? srcTfiRaw[0] | (srcTfiRaw[1] << 8) : 0;
  const tombMap = new Map<string, { x: number; y: number; style: number; tileCount: number }>();
  const signTileOrigins = new Set<string>();

  let p = 0;
  const len = srcBytes.length;
  let tileIdx = 0;

  while (p < len) {
    const f1 = srcBytes[p++];
    let f2 = 0;
    let f3 = 0;
    if (f1 & 1) {
      f2 = srcBytes[p++];
      if (f2 & 1) {
        f3 = srcBytes[p++];
        if (f3 & 1) {
          p++; // f4
        }
      }
    }

    const hasTile = (f1 & 2) !== 0;
    let tileId = 0;
    let frameX = 0;
    let frameY = 0;
    if (hasTile) {
      if (f1 & 32) {
        tileId = srcBytes[p] | (srcBytes[p + 1] << 8);
        p += 2;
      } else {
        tileId = srcBytes[p++];
      }
      if (tileId < tfiCount && (srcTfiRaw[2 + (tileId >> 3)] & (1 << (tileId & 7))) !== 0) {
        const rawFx = srcBytes[p] | (srcBytes[p + 1] << 8);
        const rawFy = srcBytes[p + 2] | (srcBytes[p + 3] << 8);
        frameX = (rawFx << 16) >> 16;
        frameY = (rawFy << 16) >> 16;
        p += 4;
      }
      if (f3 & 8) p++; // tileColor
    }

    const hasWall = (f1 & 4) !== 0;
    if (hasWall) {
      p++; // wallLo
      if (f3 & 16) p++; // wallColor
    }
    if (((f1 & 24) >> 3) !== 0) p++; // liquid
    if (f3 & 64) p++; // wallHi

    const rleType = (f1 & 192) >> 6;
    let rle = 0;
    if (rleType === 1) {
      rle = srcBytes[p++];
    } else if (rleType === 2) {
      rle = srcBytes[p] | (srcBytes[p + 1] << 8);
      p += 2;
    }

    const runCount = 1 + rle;
    if (hasTile && (tileId === TOMBSTONE_TILE_ID || SIGN_TILE_IDS.has(tileId))) {
      for (let k = 0; k < runCount; k++) {
        const cur = tileIdx + k;
        const cx = Math.floor(cur / maxTilesY);
        const cy = cur % maxTilesY;
        const { ox, oy, style } = getFurniture2x2Anchor(cx, cy, frameX, frameY);
        const key = `${ox},${oy}`;
        if (tileId === TOMBSTONE_TILE_ID) {
          const prev = tombMap.get(key);
          if (prev) {
            prev.tileCount++;
          } else {
            tombMap.set(key, { x: ox, y: oy, style, tileCount: 1 });
          }
        } else {
          signTileOrigins.add(key);
        }
      }
    }

    tileIdx += runCount;
  }

  const signByCoord = new Map<string, { index: number; text: string }>();
  for (let i = 0; i < signs.length; i++) {
    const s = signs[i];
    const key = `${s.x},${s.y}`;
    if (!signByCoord.has(key)) {
      signByCoord.set(key, { index: i, text: s.text ?? "" });
    }
  }

  const tombstones: ScannedTombstone[] = [];
  for (const [key, t] of tombMap.entries()) {
    const linked = signByCoord.get(key);
    const text = linked ? linked.text : "";
    tombstones.push({
      key,
      x: t.x,
      y: t.y,
      style: t.style,
      tileCount: t.tileCount,
      signIndex: linked ? linked.index : -1,
      text,
      isDeathMessage: isOfficialDeathMessage(text),
    });
  }

  tombstones.sort((a, b) => (a.x !== b.x ? a.x - b.x : a.y - b.y));

  let nonTombstoneSignsCount = 0;
  let orphanSignsCount = 0;
  for (const s of signs) {
    const key = `${s.x},${s.y}`;
    if (tombMap.has(key)) continue;
    if (signTileOrigins.has(key)) {
      nonTombstoneSignsCount++;
    } else {
      orphanSignsCount++;
    }
  }

  return {
    tombstones,
    nonTombstoneSignsCount,
    orphanSignsCount,
  };
}

function makeUnknownSignMeta(tileId: number | null = null): ClassifiedSignMeta {
  return {
    kind: "unknown",
    filterGroup: "unknown",
    style: null,
    itemId: 171,
    tileId,
  };
}

function classifySignTile(tileId: number, frameX: number): ClassifiedSignMeta {
  switch (tileId) {
    case WOODEN_SIGN_TILE_ID:
      return {
        kind: "sign",
        filterGroup: "sign",
        style: null,
        itemId: 171,
        tileId,
      };
    case TATTERED_SIGN_TILE_ID:
      return {
        kind: "tatteredSign",
        filterGroup: "sign",
        style: null,
        itemId: 4710,
        tileId,
      };
    case ANNOUNCEMENT_BOX_TILE_ID:
      return {
        kind: "announcementBox",
        filterGroup: "announcementBox",
        style: null,
        itemId: 3617,
        tileId,
      };
    case TOMBSTONE_TILE_ID: {
      const style = frameX >= 0 ? Math.floor(frameX / 36) : 0;
      return {
        kind: "tombstone",
        filterGroup: "tombstone",
        style,
        itemId: 321,
        tileId,
      };
    }
    default:
      return makeUnknownSignMeta(tileId);
  }
}

/**
 * 按标牌坐标流式扫描 Section 1，识别每条标牌记录对应的物块类型（标牌 / 破旧木标牌 / 广播盒 / 墓碑）
 * 通过线性索引排序与提前终止，大地图通常仅需数十毫秒
 */
export function classifyWorldSigns(
  srcBytes: Uint8Array,
  srcTfiRaw: Uint8Array,
  maxTilesY: number,
  signs: WldSign[]
): ClassifiedSignMeta[] {
  const results: ClassifiedSignMeta[] = signs.map(() => makeUnknownSignMeta(null));
  if (signs.length === 0 || maxTilesY <= 0) {
    return results;
  }

  const targets: Array<{ linearIdx: number; signIdx: number }> = [];
  for (let i = 0; i < signs.length; i++) {
    const s = signs[i];
    if (s.x < 0 || s.y < 0 || s.y >= maxTilesY) continue;
    targets.push({ linearIdx: s.x * maxTilesY + s.y, signIdx: i });
  }
  if (targets.length === 0) {
    return results;
  }
  targets.sort((a, b) => a.linearIdx - b.linearIdx);

  const tfiCount = srcTfiRaw.length >= 2 ? srcTfiRaw[0] | (srcTfiRaw[1] << 8) : 0;
  const maxTargetIdx = targets[targets.length - 1].linearIdx;
  const len = srcBytes.length;
  let p = 0;
  let tileIdx = 0;
  let targetPtr = 0;

  while (p < len && targetPtr < targets.length && tileIdx <= maxTargetIdx) {
    const f1 = srcBytes[p++];
    let f2 = 0;
    let f3 = 0;
    if (f1 & 1) {
      f2 = srcBytes[p++];
      if (f2 & 1) {
        f3 = srcBytes[p++];
        if (f3 & 1) {
          p++; // f4
        }
      }
    }

    const hasTile = (f1 & 2) !== 0;
    let tileId = 0;
    let frameX = 0;
    if (hasTile) {
      if (f1 & 32) {
        tileId = srcBytes[p] | (srcBytes[p + 1] << 8);
        p += 2;
      } else {
        tileId = srcBytes[p++];
      }
      if (tileId < tfiCount && (srcTfiRaw[2 + (tileId >> 3)] & (1 << (tileId & 7))) !== 0) {
        if (tileId === TOMBSTONE_TILE_ID) {
          const rawFx = srcBytes[p] | (srcBytes[p + 1] << 8);
          frameX = (rawFx << 16) >> 16;
        }
        p += 4;
      }
      if (f3 & 8) p++; // tileColor
    }

    if (f1 & 4) {
      p++; // wallLo
      if (f3 & 16) p++; // wallColor
    }
    if (((f1 & 24) >> 3) !== 0) p++; // liquid
    if (f3 & 64) p++; // wallHi

    const rleType = (f1 & 192) >> 6;
    let rle = 0;
    if (rleType === 1) {
      rle = srcBytes[p++];
    } else if (rleType === 2) {
      rle = srcBytes[p] | (srcBytes[p + 1] << 8);
      p += 2;
    }

    const nextTileIdx = tileIdx + 1 + rle;
    if (targets[targetPtr].linearIdx < nextTileIdx) {
      const meta = hasTile ? classifySignTile(tileId, frameX) : makeUnknownSignMeta(null);
      while (targetPtr < targets.length && targets[targetPtr].linearIdx < nextTileIdx) {
        results[targets[targetPtr].signIdx] = meta;
        targetPtr++;
      }
    }

    tileIdx = nextTileIdx;
  }

  return results;
}

/** 从 Section 1 字节流中精准清除指定锚点集合的墓碑物块，完整保留背景墙、液体与电线 */
export function removeTombstonesFromTilesSection(
  srcBytes: Uint8Array,
  srcTfiRaw: Uint8Array,
  maxTilesY: number,
  targetOriginKeys: Set<string>
): {
  bytes: Uint8Array;
  tilesCleared: number;
  modified: boolean;
} {
  if (targetOriginKeys.size === 0 || maxTilesY <= 0) {
    return { bytes: srcBytes, tilesCleared: 0, modified: false };
  }

  const tfiCount = srcTfiRaw.length >= 2 ? srcTfiRaw[0] | (srcTfiRaw[1] << 8) : 0;
  let out = new Uint8Array(Math.max(256, srcBytes.length));
  let p = 0;
  let q = 0;
  const len = srcBytes.length;
  let tileIdx = 0;
  let tilesCleared = 0;

  const ensureCapacity = (need: number) => {
    if (q + need <= out.length) return;
    let nextLen = out.length * 2;
    while (nextLen < q + need) nextLen *= 2;
    const grown = new Uint8Array(nextLen);
    grown.set(out.subarray(0, q));
    out = grown;
  };

  const writeEncodedTile = (
    f1: number,
    f2: number,
    f3: number,
    f4: number,
    keepTile: boolean,
    tileIsHi: boolean,
    tileId: number,
    frameBytesStart: number,
    frameBytesLen: number,
    hasTileColor: boolean,
    tileColor: number,
    hasWall: boolean,
    wallLo: number,
    hasWallColor: boolean,
    wallColor: number,
    liqType: number,
    liqAmount: number,
    wallHi: number,
    rleType: number,
    rle: number
  ) => {
    ensureCapacity(24);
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

    if (hasWall) {
      out[q++] = wallLo;
      if (hasWallColor) {
        out[q++] = wallColor;
      }
    }

    if (liqType !== 0) {
      out[q++] = liqAmount;
    }

    if (hasWall && (f3 & 64)) {
      out[q++] = wallHi;
    }

    if (rleType === 1) {
      out[q++] = rle & 0xff;
    } else if (rleType === 2) {
      out[q++] = rle & 0xff;
      out[q++] = (rle >> 8) & 0xff;
    }
  };

  while (p < len) {
    const entryStart = p;
    const f1 = srcBytes[p++];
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

    const hasWall = (f1 & 4) !== 0;
    let wallLo = 0;
    let hasWallColor = false;
    let wallColor = 0;
    if (hasWall) {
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

    const rleType = (f1 & 192) >> 6;
    let rle = 0;
    if (rleType === 1) {
      rle = srcBytes[p++];
    } else if (rleType === 2) {
      rle = srcBytes[p] | (srcBytes[p + 1] << 8);
      p += 2;
    }

    const runCount = 1 + rle;
    if (!origHasTile || tileId !== TOMBSTONE_TILE_ID) {
      const sliceLen = p - entryStart;
      ensureCapacity(sliceLen);
      out.set(srcBytes.subarray(entryStart, p), q);
      q += sliceLen;
      tileIdx += runCount;
      continue;
    }

    for (let k = 0; k < runCount; k++) {
      const cur = tileIdx + k;
      const cx = Math.floor(cur / maxTilesY);
      const cy = cur % maxTilesY;
      const { ox, oy } = getFurniture2x2Anchor(cx, cy, frameX, frameY);
      const originKey = `${ox},${oy}`;
      if (targetOriginKeys.has(originKey)) {
        tilesCleared++;
        writeEncodedTile(
          f1 & ~(2 | 32 | 192),
          f2 & ~(16 | 32 | 64),
          f3 & ~(4 | 8),
          f4 & ~(2 | 8),
          false,
          false,
          0,
          0,
          0,
          false,
          0,
          hasWall,
          wallLo,
          hasWallColor,
          wallColor,
          liqType,
          liqAmount,
          wallHi,
          0,
          0
        );
      } else {
        writeEncodedTile(
          f1 & ~192,
          f2,
          f3,
          f4,
          true,
          tileIsHi,
          tileId,
          frameBytesStart,
          frameBytesLen,
          hasTileColor,
          tileColor,
          hasWall,
          wallLo,
          hasWallColor,
          wallColor,
          liqType,
          liqAmount,
          wallHi,
          0,
          0
        );
      }
    }

    tileIdx += runCount;
  }

  if (p !== len) {
    throw new Error(`[TF_ERR:CORE_WLD_TILE_OOB|${p}|${len}]`);
  }

  if (tilesCleared === 0) {
    return { bytes: srcBytes, tilesCleared: 0, modified: false };
  }

  return {
    bytes: out.subarray(0, q),
    tilesCleared,
    modified: true,
  };
}

/** 同步移除已清理墓碑对应的 signs 记录，不动普通告示牌/广播盒/其他坐标记录 */
export function filterSignsAfterTombstoneClear(
  signs: WldSign[],
  targetOriginKeys: Set<string>
): { signs: WldSign[]; signsRemoved: number } {
  if (targetOriginKeys.size === 0 || signs.length === 0) {
    return { signs, signsRemoved: 0 };
  }
  const kept: WldSign[] = [];
  let signsRemoved = 0;
  for (const s of signs) {
    if (targetOriginKeys.has(`${s.x},${s.y}`)) {
      signsRemoved++;
    } else {
      kept.push(s);
    }
  }
  return { signs: kept, signsRemoved };
}

export type InfectionBiome = "corruption" | "crimson" | "hallow";

export interface BiomeInfectionCounts {
  tiles: number;
  walls: number;
}

export interface WorldInfectionScanResult {
  totalTiles: number;
  corruption: BiomeInfectionCounts;
  crimson: BiomeInfectionCounts;
  hallow: BiomeInfectionCounts;
}

export interface PurifyWorldOptions {
  corruption: boolean;
  crimson: boolean;
  hallow: boolean;
}

export interface PurifyWorldResult {
  bytes: Uint8Array;
  tilesConverted: number;
  tilesCleared: number;
  wallsConverted: number;
  modified: boolean;
}

interface TilePurifyRule {
  biome: InfectionBiome;
  /** null 表示直接清除该附着/阻碍物块（如荆棘、藤蔓、邪恶植物） */
  targetTileId: number | null;
}

interface WallPurifyRule {
  biome: InfectionBiome;
  targetWallId: number;
}

// 严格对齐原版 TileID.Sets.Corrupt / Crimson / Hallow 与 TileLoader 转换映射
export const INFECTED_TILE_RULES: ReadonlyMap<number, TilePurifyRule> = new Map<number, TilePurifyRule>([
  // 腐化 (Corruption)
  [23, { biome: "corruption", targetTileId: 2 }], // 腐化草 -> 草
  [661, { biome: "corruption", targetTileId: 60 }], // 腐化丛林草 -> 丛林草
  [25, { biome: "corruption", targetTileId: 1 }], // 黑檀石 -> 石块
  [112, { biome: "corruption", targetTileId: 53 }], // 黑檀沙 -> 沙块
  [163, { biome: "corruption", targetTileId: 161 }], // 紫冰雪 -> 冰雪块
  [398, { biome: "corruption", targetTileId: 397 }], // 硬化黑檀沙 -> 硬化沙
  [400, { biome: "corruption", targetTileId: 396 }], // 黑檀沙岩 -> 沙岩
  [32, { biome: "corruption", targetTileId: null }], // 腐化荆棘
  [636, { biome: "corruption", targetTileId: null }], // 腐化藤蔓
  [24, { biome: "corruption", targetTileId: null }], // 腐化植物

  // 猩红 (Crimson)
  [199, { biome: "crimson", targetTileId: 2 }], // 猩红草 -> 草
  [662, { biome: "crimson", targetTileId: 60 }], // 猩红丛林草 -> 丛林草
  [203, { biome: "crimson", targetTileId: 1 }], // 猩红石 -> 石块
  [234, { biome: "crimson", targetTileId: 53 }], // 猩红沙 -> 沙块
  [200, { biome: "crimson", targetTileId: 161 }], // 红冰雪 -> 冰雪块
  [399, { biome: "crimson", targetTileId: 397 }], // 硬化猩红沙 -> 硬化沙
  [401, { biome: "crimson", targetTileId: 396 }], // 猩红沙岩 -> 沙岩
  [352, { biome: "crimson", targetTileId: null }], // 猩红荆棘
  [205, { biome: "crimson", targetTileId: null }], // 猩红藤蔓
  [201, { biome: "crimson", targetTileId: null }], // 猩红植物

  // 神圣 (Hallow)
  [109, { biome: "hallow", targetTileId: 2 }], // 神圣草 -> 草
  [492, { biome: "hallow", targetTileId: 477 }], // 神圣高尔夫草 -> 高尔夫草
  [117, { biome: "hallow", targetTileId: 1 }], // 珍珠石 -> 石块
  [116, { biome: "hallow", targetTileId: 53 }], // 珍珠沙 -> 沙块
  [164, { biome: "hallow", targetTileId: 161 }], // 粉冰雪 -> 冰雪块
  [402, { biome: "hallow", targetTileId: 397 }], // 硬化珍珠沙 -> 硬化沙
  [403, { biome: "hallow", targetTileId: 396 }], // 珍珠沙岩 -> 沙岩
  [115, { biome: "hallow", targetTileId: null }], // 神圣藤蔓
  [110, { biome: "hallow", targetTileId: null }], // 神圣短草
  [113, { biome: "hallow", targetTileId: null }], // 神圣高草
]);

// 严格对齐原版 WallLoader.InitializeConversionFallbacks 与 WallID.Sets
export const INFECTED_WALL_RULES: ReadonlyMap<number, WallPurifyRule> = new Map<number, WallPurifyRule>([
  // 腐化墙 (Unsafe -> Unsafe, Echo -> 安全对应纯净墙)
  [69, { biome: "corruption", targetWallId: 63 }], // CorruptGrassUnsafe -> GrassUnsafe
  [264, { biome: "corruption", targetWallId: 66 }], // CorruptGrassEcho -> Grass
  [3, { biome: "corruption", targetWallId: 1 }], // EbonstoneUnsafe -> Stone
  [246, { biome: "corruption", targetWallId: 1 }], // EbonstoneEcho -> Stone
  [217, { biome: "corruption", targetWallId: 187 }], // CorruptSandstone -> Sandstone
  [305, { biome: "corruption", targetWallId: 275 }], // CorruptSandstoneEcho -> SandstoneEcho
  [220, { biome: "corruption", targetWallId: 216 }], // CorruptHardenedSand -> HardenedSand
  [308, { biome: "corruption", targetWallId: 304 }], // CorruptHardenedSandEcho -> HardenedSandEcho
  [188, { biome: "corruption", targetWallId: 212 }], // CorruptionUnsafe1 -> RocksUnsafe1
  [189, { biome: "corruption", targetWallId: 213 }], // CorruptionUnsafe2 -> RocksUnsafe2
  [190, { biome: "corruption", targetWallId: 214 }], // CorruptionUnsafe3 -> RocksUnsafe3
  [191, { biome: "corruption", targetWallId: 215 }], // CorruptionUnsafe4 -> RocksUnsafe4
  [276, { biome: "corruption", targetWallId: 300 }], // Corruption1Echo -> Rocks1Echo
  [277, { biome: "corruption", targetWallId: 301 }], // Corruption2Echo -> Rocks2Echo
  [278, { biome: "corruption", targetWallId: 302 }], // Corruption3Echo -> Rocks3Echo
  [279, { biome: "corruption", targetWallId: 303 }], // Corruption4Echo -> Rocks4Echo

  // 猩红墙
  [81, { biome: "crimson", targetWallId: 63 }], // CrimsonGrassUnsafe -> GrassUnsafe
  [268, { biome: "crimson", targetWallId: 66 }], // CrimsonGrassEcho -> Grass
  [83, { biome: "crimson", targetWallId: 1 }], // CrimstoneUnsafe -> Stone
  [269, { biome: "crimson", targetWallId: 1 }], // CrimstoneEcho -> Stone
  [218, { biome: "crimson", targetWallId: 187 }], // CrimsonSandstone -> Sandstone
  [306, { biome: "crimson", targetWallId: 275 }], // CrimsonSandstoneEcho -> SandstoneEcho
  [221, { biome: "crimson", targetWallId: 216 }], // CrimsonHardenedSand -> HardenedSand
  [309, { biome: "crimson", targetWallId: 304 }], // CrimsonHardenedSandEcho -> HardenedSandEcho
  [192, { biome: "crimson", targetWallId: 212 }], // CrimsonUnsafe1 -> RocksUnsafe1
  [193, { biome: "crimson", targetWallId: 213 }], // CrimsonUnsafe2 -> RocksUnsafe2
  [194, { biome: "crimson", targetWallId: 214 }], // CrimsonUnsafe3 -> RocksUnsafe3
  [195, { biome: "crimson", targetWallId: 215 }], // CrimsonUnsafe4 -> RocksUnsafe4
  [280, { biome: "crimson", targetWallId: 300 }], // Crimson1Echo -> Rocks1Echo
  [281, { biome: "crimson", targetWallId: 301 }], // Crimson2Echo -> Rocks2Echo
  [282, { biome: "crimson", targetWallId: 302 }], // Crimson3Echo -> Rocks3Echo
  [283, { biome: "crimson", targetWallId: 303 }], // Crimson4Echo -> Rocks4Echo

  // 神圣墙
  [70, { biome: "hallow", targetWallId: 63 }], // HallowedGrassUnsafe -> GrassUnsafe
  [265, { biome: "hallow", targetWallId: 66 }], // HallowedGrassEcho -> Grass
  [28, { biome: "hallow", targetWallId: 1 }], // PearlstoneBrickUnsafe -> Stone
  [248, { biome: "hallow", targetWallId: 1 }], // PearlstoneEcho -> Stone
  [219, { biome: "hallow", targetWallId: 187 }], // HallowSandstone -> Sandstone
  [307, { biome: "hallow", targetWallId: 275 }], // HallowSandstoneEcho -> SandstoneEcho
  [222, { biome: "hallow", targetWallId: 216 }], // HallowHardenedSand -> HardenedSand
  [310, { biome: "hallow", targetWallId: 304 }], // HallowHardenedSandEcho -> HardenedSandEcho
  [200, { biome: "hallow", targetWallId: 212 }], // HallowUnsafe1 -> RocksUnsafe1
  [201, { biome: "hallow", targetWallId: 213 }], // HallowUnsafe2 -> RocksUnsafe2
  [202, { biome: "hallow", targetWallId: 214 }], // HallowUnsafe3 -> RocksUnsafe3
  [203, { biome: "hallow", targetWallId: 215 }], // HallowUnsafe4 -> RocksUnsafe4
  [288, { biome: "hallow", targetWallId: 300 }], // Hallow1Echo -> Rocks1Echo
  [289, { biome: "hallow", targetWallId: 301 }], // Hallow2Echo -> Rocks2Echo
  [290, { biome: "hallow", targetWallId: 302 }], // Hallow3Echo -> Rocks3Echo
  [291, { biome: "hallow", targetWallId: 303 }], // Hallow4Echo -> Rocks4Echo
]);

/** 流式扫描 Section 1，统计腐化 / 猩红 / 神圣各自的感染方块与背景墙数量 */
export function scanWorldInfection(
  srcBytes: Uint8Array,
  srcTfiRaw: Uint8Array
): WorldInfectionScanResult {
  const result: WorldInfectionScanResult = {
    totalTiles: 0,
    corruption: { tiles: 0, walls: 0 },
    crimson: { tiles: 0, walls: 0 },
    hallow: { tiles: 0, walls: 0 },
  };

  const tfiCount = srcTfiRaw.length >= 2 ? srcTfiRaw[0] | (srcTfiRaw[1] << 8) : 0;
  const len = srcBytes.length;
  let p = 0;

  while (p < len) {
    const f1 = srcBytes[p++];
    let f2 = 0;
    let f3 = 0;
    if (f1 & 1) {
      f2 = srcBytes[p++];
      if (f2 & 1) {
        f3 = srcBytes[p++];
        if (f3 & 1) {
          p++; // f4
        }
      }
    }

    const hasTile = (f1 & 2) !== 0;
    let tileId = 0;
    if (hasTile) {
      if (f1 & 32) {
        tileId = srcBytes[p] | (srcBytes[p + 1] << 8);
        p += 2;
      } else {
        tileId = srcBytes[p++];
      }
      if (tileId < tfiCount && (srcTfiRaw[2 + (tileId >> 3)] & (1 << (tileId & 7))) !== 0) {
        p += 4;
      }
      if (f3 & 8) p++; // tileColor
    }

    const hasWall = (f1 & 4) !== 0;
    let wallLo = 0;
    if (hasWall) {
      wallLo = srcBytes[p++];
      if (f3 & 16) p++; // wallColor
    }

    if (((f1 & 24) >> 3) !== 0) p++; // liquid

    let wallHi = 0;
    if (f3 & 64) {
      wallHi = srcBytes[p++];
    }
    const wallId = hasWall ? (wallHi << 8) | wallLo : 0;

    const rleType = (f1 & 192) >> 6;
    let rle = 0;
    if (rleType === 1) {
      rle = srcBytes[p++];
    } else if (rleType === 2) {
      rle = srcBytes[p] | (srcBytes[p + 1] << 8);
      p += 2;
    }

    const runCount = 1 + rle;
    result.totalTiles += runCount;

    if (hasTile) {
      const tileRule = INFECTED_TILE_RULES.get(tileId);
      if (tileRule) {
        result[tileRule.biome].tiles += runCount;
      }
    }
    if (hasWall) {
      const wallRule = INFECTED_WALL_RULES.get(wallId);
      if (wallRule) {
        result[wallRule.biome].walls += runCount;
      }
    }
  }

  if (p !== len) {
    throw new Error(`[TF_ERR:CORE_WLD_TILE_OOB|${p}|${len}]`);
  }

  return result;
}

/**
 * 流式净化 Section 1 中的腐化 / 猩红 / 神圣图格与背景墙：
 * O(1) 原地重写 RLE 游程，完整保留坡度、油漆、电线、液体与未感染方块
 */
export function purifyWorldTilesSection(
  srcBytes: Uint8Array,
  srcTfiRaw: Uint8Array,
  options: PurifyWorldOptions
): PurifyWorldResult {
  if (!options.corruption && !options.crimson && !options.hallow) {
    return { bytes: srcBytes, tilesConverted: 0, tilesCleared: 0, wallsConverted: 0, modified: false };
  }

  const tfiCount = srcTfiRaw.length >= 2 ? srcTfiRaw[0] | (srcTfiRaw[1] << 8) : 0;
  let out = new Uint8Array(Math.max(256, srcBytes.length));
  const len = srcBytes.length;
  let p = 0;
  let q = 0;
  let tilesConverted = 0;
  let tilesCleared = 0;
  let wallsConverted = 0;

  const ensureCapacity = (need: number) => {
    if (q + need <= out.length) return;
    let nextLen = out.length * 2;
    while (nextLen < q + need) nextLen *= 2;
    const grown = new Uint8Array(nextLen);
    grown.set(out.subarray(0, q));
    out = grown;
  };

  while (p < len) {
    const entryStart = p;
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
        p += 4;
      }
      if (f3 & 8) {
        hasTileColor = true;
        tileColor = srcBytes[p++];
      }
    }

    const hasWall = (f1 & 4) !== 0;
    let wallLo = 0;
    let hasWallColor = false;
    let wallColor = 0;
    if (hasWall) {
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
    const wallId = hasWall ? (wallHi << 8) | wallLo : 0;

    const rleType = (f1 & 192) >> 6;
    let rle = 0;
    if (rleType === 1) {
      rle = srcBytes[p++];
    } else if (rleType === 2) {
      rle = srcBytes[p] | (srcBytes[p + 1] << 8);
      p += 2;
    }

    const tileRule = origHasTile ? INFECTED_TILE_RULES.get(tileId) : undefined;
    const wallRule = hasWall ? INFECTED_WALL_RULES.get(wallId) : undefined;
    const applyTile = Boolean(tileRule && options[tileRule.biome]);
    const applyWall = Boolean(wallRule && options[wallRule.biome]);

    if (!applyTile && !applyWall) {
      const sliceLen = p - entryStart;
      ensureCapacity(sliceLen);
      out.set(srcBytes.subarray(entryStart, p), q);
      q += sliceLen;
      continue;
    }

    const runCount = 1 + rle;
    let keepTile = origHasTile;

    if (applyTile && tileRule) {
      if (tileRule.targetTileId === null) {
        keepTile = false;
        tilesCleared += runCount;
        f1 &= ~(2 | 32);
        f2 &= ~(16 | 32 | 64);
        f3 &= ~(4 | 8);
        f4 &= ~(2 | 8);
        frameBytesLen = 0;
        hasTileColor = false;
      } else {
        tileId = tileRule.targetTileId;
        tileIsHi = tileId >= 256;
        if (tileIsHi) f1 |= 32;
        else f1 &= ~32;
        const targetHasFrame =
          tileId < tfiCount && (srcTfiRaw[2 + (tileId >> 3)] & (1 << (tileId & 7))) !== 0;
        if (!targetHasFrame) {
          frameBytesLen = 0;
        }
        tilesConverted += runCount;
      }
    }

    if (applyWall && wallRule) {
      const nextWallId = wallRule.targetWallId;
      wallLo = nextWallId & 0xff;
      wallHi = (nextWallId >> 8) & 0xff;
      if (wallHi > 0) f3 |= 64;
      else f3 &= ~64;
      wallsConverted += runCount;
    }

    // 规范化 flags 级联位，避免写出空的 f2/f3/f4
    f4 &= ~1;
    if (f4 === 0) f3 &= ~1;
    else f3 |= 1;

    if (f3 === 0) f2 &= ~1;
    else f2 |= 1;

    if (f2 === 0) f1 &= ~1;
    else f1 |= 1;

    ensureCapacity(24);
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

    if (hasWall) {
      out[q++] = wallLo;
      if (hasWallColor) {
        out[q++] = wallColor;
      }
    }

    if (liqType !== 0) {
      out[q++] = liqAmount;
    }

    if (hasWall && (f3 & 64)) {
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
    throw new Error(`[TF_ERR:CORE_WLD_TILE_OOB|${p}|${len}]`);
  }

  if (tilesConverted === 0 && tilesCleared === 0 && wallsConverted === 0) {
    return { bytes: srcBytes, tilesConverted: 0, tilesCleared: 0, wallsConverted: 0, modified: false };
  }

  return {
    bytes: out.subarray(0, q),
    tilesConverted,
    tilesCleared,
    wallsConverted,
    modified: true,
  };
}
