import type { BuffItem, MinItem, PrefixItem } from '@/store/state';
import type { GameLocaleOverlay } from '@/i18n/gameData';
import { formatPrefixStats, matchesPrefixCategory, type PrefixCategoryFilter } from '@/data/prefixes';

export type TShockCommandCategory =
  | 'admin'
  | 'account'
  | 'world'
  | 'npc'
  | 'item'
  | 'tp'
  | 'chat'
  | 'info'
  | 'server';

export interface TShockSubCommand {
  name: string;
  aliases?: string[];
  syntax: string;
  desc: string;
  descEn?: string;
  perms?: string[];
  note?: string;
}

export interface TShockCommandRecord {
  id: string;
  aliases?: string[];
  perms: string[];
  syntax: string;
  desc: string;
  descEn: string;
  cat: TShockCommandCategory;
  allowServer?: false;
  doLog?: false;
  tags?: string[];
  py: string;
  pys: string;
  subs?: TShockSubCommand[];
}

export type TShockPermissionKind = 'primary' | 'subcmd' | 'passive';

export interface TShockPermissionRecord {
  node: string;
  field?: string;
  kind: TShockPermissionKind;
  cmds?: string[];
  desc: string;
  descEn: string;
  obsolete?: true;
  py?: string;
  pys?: string;
}

export interface TShockRefBundle {
  meta: {
    tshockVersion: string;
    terrariaVersion?: string;
    source?: string;
    copyright?: string;
    license?: string;
  };
  commands: TShockCommandRecord[];
  permissions: TShockPermissionRecord[];
}

export interface TileRefRecord {
  id: number;
  key: string;
  zh: string;
  en: string;
  py: string;
  pys: string;
  itemId?: number;
  color?: number;
}

export type NpcCategory = 'boss' | 'enemy' | 'town' | 'critter';

export interface NpcRefRecord {
  id: number;
  key: string;
  zh: string;
  en: string;
  py: string;
  pys: string;
  cat: NpcCategory;
  spr?: number;
}

export interface IdsRefBundle {
  meta: {
    gameVersion: string;
  };
  tiles: TileRefRecord[];
  npcs: NpcRefRecord[];
}

export type SearchScope =
  | 'all'
  | 'tshock'
  | 'cmd'
  | 'perm'
  | 'id'
  | 'tile'
  | 'npc'
  | 'item'
  | 'buff'
  | 'prefix';

export type PermFilterMode = 'all' | 'passive';

export interface ParsedSearchQuery {
  effectiveScope: SearchScope;
  prefixUsed: string | null;
  rawTerm: string;
  tokens: string[];
  isNumeric: boolean;
  numericValue: number | null;
  hasPermissionIntent: boolean;
}

export type SearchResultItem =
  | {
      type: 'cmd';
      key: string;
      score: number;
      record: TShockCommandRecord;
      matchedSubNames: string[];
    }
  | {
      type: 'perm';
      key: string;
      score: number;
      record: TShockPermissionRecord;
    }
  | {
      type: 'tile';
      key: string;
      score: number;
      record: TileRefRecord;
      displayName: string;
    }
  | {
      type: 'npc';
      key: string;
      score: number;
      record: NpcRefRecord;
      displayName: string;
    }
  | {
      type: 'item';
      key: string;
      score: number;
      record: MinItem;
    }
  | {
      type: 'buff';
      key: string;
      score: number;
      record: BuffItem;
    }
  | {
      type: 'prefix';
      key: string;
      score: number;
      record: PrefixItem;
    };

export interface GlobalSearchOptions {
  scope: SearchScope;
  permMode?: PermFilterMode;
  npcCat?: 'all' | NpcCategory;
  prefixCat?: PrefixCategoryFilter;
  cmdCat?: 'all' | TShockCommandCategory;
  includeObsolete?: boolean;
  limit?: number;
  /** 分组视图时按每个分类独立截断条数，防止大分类挤掉小分类 */
  perTypeLimit?: number;
}

export interface GlobalSearchOutput {
  parsed: ParsedSearchQuery;
  items: SearchResultItem[];
  totalMatched: number;
  hiddenPermCount: number;
  countsByType: Record<SearchResultItem['type'], number>;
}

interface IndexedCmd {
  record: TShockCommandRecord;
  idLower: string;
  aliasesLower: string[];
  permsLower: string[];
  descLower: string;
  descEnLower: string;
  tagsLower: string[];
  py: string;
  pys: string;
  subs: Array<{
    sub: TShockSubCommand;
    nameLower: string;
    aliasesLower: string[];
    descLower: string;
    syntaxLower: string;
    permsLower: string[];
  }>;
}

interface IndexedPerm {
  record: TShockPermissionRecord;
  nodeLower: string;
  suffixLower: string;
  fieldLower: string;
  cmdsLower: string[];
  descLower: string;
  descEnLower: string;
  py: string;
  pys: string;
}

interface IndexedNumericBase {
  id: number;
  idStr: string;
  displayLower: string;
  zhLower: string;
  enLower: string;
  enCompact: string;
  keyLower?: string;
  py?: string;
  pys?: string;
  tipLower?: string;
}

interface IndexedTile extends IndexedNumericBase {
  record: TileRefRecord;
  displayName: string;
}

interface IndexedNpc extends IndexedNumericBase {
  record: NpcRefRecord;
  displayName: string;
}

interface IndexedItem extends IndexedNumericBase {
  record: MinItem;
}

interface IndexedBuff extends IndexedNumericBase {
  record: BuffItem;
}

interface IndexedPrefix extends IndexedNumericBase {
  record: PrefixItem;
}

export interface GlobalSearchIndex {
  cmds: IndexedCmd[];
  perms: IndexedPerm[];
  tiles: IndexedTile[];
  npcs: IndexedNpc[];
  items: IndexedItem[];
  buffs: IndexedBuff[];
  prefixes: IndexedPrefix[];
}

const COMPACT_RE = /[\s_\-.]+/g;
const NUM_RE = /^-?\d+$/;
const PERM_INTENT_RE = /^(?:tshock\.|[a-z]+\.[a-z0-9_.]+)/i;

function compact(s: string): string {
  return s.toLowerCase().replace(COMPACT_RE, '');
}

/** 轻量有序子序列模糊匹配（要求 query 长度 >= 3） */
export function isSubsequence(needle: string, haystack: string): boolean {
  if (needle.length < 3 || needle.length > haystack.length) return false;
  let j = 0;
  for (let i = 0; i < haystack.length && j < needle.length; i++) {
    if (haystack.charCodeAt(i) === needle.charCodeAt(j)) {
      j++;
    }
  }
  return j === needle.length;
}

const PREFIX_TABLE: Array<{ prefix: string; scope: SearchScope }> = [
  { prefix: 'tshock:', scope: 'tshock' },
  { prefix: 'cmd:', scope: 'cmd' },
  { prefix: 'perm:', scope: 'perm' },
  { prefix: 'tile:', scope: 'tile' },
  { prefix: 'npc:', scope: 'npc' },
  { prefix: 'mob:', scope: 'npc' },
  { prefix: 'item:', scope: 'item' },
  { prefix: 'buff:', scope: 'buff' },
  { prefix: 'prefix:', scope: 'prefix' },
  { prefix: 'pfx:', scope: 'prefix' },
  { prefix: 'id:', scope: 'id' },
];

export function parseSearchQuery(rawInput: string, baseScope: SearchScope): ParsedSearchQuery {
  const trimmed = rawInput.trim();
  let effectiveScope: SearchScope = baseScope;
  let prefixUsed: string | null = null;
  let rest = trimmed;

  const lower = trimmed.toLowerCase();
  if (trimmed.startsWith('/')) {
    effectiveScope = 'cmd';
    prefixUsed = '/';
    rest = trimmed.slice(1).trim();
  } else if (trimmed.startsWith('@')) {
    effectiveScope = 'perm';
    prefixUsed = '@';
    rest = trimmed.slice(1).trim();
  } else if (trimmed.startsWith('#')) {
    effectiveScope = baseScope === 'tile' || baseScope === 'npc' || baseScope === 'item' || baseScope === 'buff' || baseScope === 'prefix'
      ? baseScope
      : 'id';
    prefixUsed = '#';
    rest = trimmed.slice(1).trim();
  } else {
    for (const p of PREFIX_TABLE) {
      if (lower.startsWith(p.prefix)) {
        effectiveScope = p.scope;
        prefixUsed = p.prefix;
        rest = trimmed.slice(p.prefix.length).trim();
        break;
      }
    }
  }

  const tokens = rest
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean);

  const isNumeric = tokens.length === 1 && NUM_RE.test(tokens[0]);
  const numericValue = isNumeric ? parseInt(tokens[0], 10) : null;
  const hasPermissionIntent =
    effectiveScope === 'perm' ||
    tokens.some((tok) => PERM_INTENT_RE.test(tok));

  return {
    effectiveScope,
    prefixUsed,
    rawTerm: rest,
    tokens,
    isNumeric,
    numericValue,
    hasPermissionIntent,
  };
}

export function createGlobalSearchIndex(params: {
  tshock: TShockRefBundle | null;
  ids: IdsRefBundle | null;
  items: MinItem[];
  buffs: BuffItem[];
  prefixes: PrefixItem[];
  overlay: GameLocaleOverlay | null;
  preferZh: boolean;
}): GlobalSearchIndex {
  const { tshock, ids, items, buffs, prefixes, overlay, preferZh } = params;

  const cmds: IndexedCmd[] = (tshock?.commands ?? []).map((record) => ({
    record,
    idLower: record.id.toLowerCase(),
    aliasesLower: (record.aliases ?? []).map((a) => a.toLowerCase()),
    permsLower: record.perms.map((p) => p.toLowerCase()),
    descLower: (record.desc || '').toLowerCase(),
    descEnLower: (record.descEn || '').toLowerCase(),
    tagsLower: (record.tags ?? []).map((t) => t.toLowerCase()),
    py: record.py || '',
    pys: record.pys || '',
    subs: (record.subs ?? []).map((sub) => ({
      sub,
      nameLower: sub.name.toLowerCase(),
      aliasesLower: (sub.aliases ?? []).map((a) => a.toLowerCase()),
      descLower: (sub.desc || '').toLowerCase(),
      syntaxLower: (sub.syntax || '').toLowerCase(),
      permsLower: (sub.perms ?? []).map((p) => p.toLowerCase()),
    })),
  }));

  const perms: IndexedPerm[] = (tshock?.permissions ?? []).map((record) => {
    const nodeLower = record.node.toLowerCase();
    const lastDot = nodeLower.lastIndexOf('.');
    return {
      record,
      nodeLower,
      suffixLower: lastDot >= 0 ? nodeLower.slice(lastDot + 1) : nodeLower,
      fieldLower: (record.field || '').toLowerCase(),
      cmdsLower: (record.cmds ?? []).map((c) => c.toLowerCase()),
      descLower: (record.desc || '').toLowerCase(),
      descEnLower: (record.descEn || '').toLowerCase(),
      py: record.py || '',
      pys: record.pys || '',
    };
  });

  const tileOverlay = overlay?.mapTiles;
  const tiles: IndexedTile[] = (ids?.tiles ?? []).map((record) => {
    const displayName = preferZh
      ? record.zh || record.en || record.key
      : tileOverlay?.[String(record.id)] || record.en || record.zh || record.key;
    return {
      record,
      id: record.id,
      idStr: String(record.id),
      displayName,
      displayLower: displayName.toLowerCase(),
      zhLower: (record.zh || '').toLowerCase(),
      enLower: (record.en || '').toLowerCase(),
      enCompact: compact(record.en || ''),
      keyLower: (record.key || '').toLowerCase(),
      py: record.py || '',
      pys: record.pys || '',
    };
  });

  const npcOverlay = overlay?.npcs;
  const npcs: IndexedNpc[] = (ids?.npcs ?? []).map((record) => {
    const displayName = preferZh
      ? record.zh || record.en || record.key
      : npcOverlay?.[String(record.id)] || record.en || record.zh || record.key;
    return {
      record,
      id: record.id,
      idStr: String(record.id),
      displayName,
      displayLower: displayName.toLowerCase(),
      zhLower: (record.zh || '').toLowerCase(),
      enLower: (record.en || '').toLowerCase(),
      enCompact: compact(record.en || ''),
      keyLower: (record.key || '').toLowerCase(),
      py: record.py || '',
      pys: record.pys || '',
    };
  });

  const indexedItems: IndexedItem[] = items.map((record) => ({
    record,
    id: record.id,
    idStr: String(record.id),
    displayLower: (record.name || '').toLowerCase(),
    zhLower: (record.zh || record.name || '').toLowerCase(),
    enLower: (record.en || '').toLowerCase(),
    enCompact: compact(record.en || ''),
    py: record.py || '',
    pys: record.pys || '',
  }));

  const indexedBuffs: IndexedBuff[] = buffs.map((record) => ({
    record,
    id: record.id,
    idStr: String(record.id),
    displayLower: (record.name || '').toLowerCase(),
    zhLower: (record.zh || record.name || '').toLowerCase(),
    enLower: (record.en || '').toLowerCase(),
    enCompact: compact(record.en || ''),
    keyLower: (record.key || '').toLowerCase(),
    tipLower: (record.tip || '').toLowerCase(),
    py: record.py || '',
    pys: record.pys || '',
  }));

  const indexedPrefixes: IndexedPrefix[] = prefixes.map((record) => ({
    record,
    id: record.id,
    idStr: String(record.id),
    displayLower: (record.name || '').toLowerCase(),
    zhLower: (record.zh || record.name || '').toLowerCase(),
    enLower: (record.en || '').toLowerCase(),
    enCompact: compact(record.en || ''),
    tipLower: formatPrefixStats(record.id).toLowerCase(),
  }));

  return {
    cmds,
    perms,
    tiles,
    npcs,
    items: indexedItems,
    buffs: indexedBuffs,
    prefixes: indexedPrefixes,
  };
}

function scoreCommand(entry: IndexedCmd, tokens: string[]): { score: number; matchedSubNames: string[] } | null {
  if (tokens.length === 0) {
    return { score: 100, matchedSubNames: [] };
  }

  let totalScore = 0;
  const matchedSubSet = new Set<string>();

  for (const rawTok of tokens) {
    const tok = rawTok.startsWith('/') ? rawTok.slice(1) : rawTok;
    if (!tok) continue;
    const tokCompact = compact(tok);
    let best = 0;

    if (entry.idLower === tok || entry.aliasesLower.includes(tok)) {
      best = Math.max(best, 1000);
    } else if (entry.idLower.startsWith(tok) || entry.aliasesLower.some((a) => a.startsWith(tok))) {
      best = Math.max(best, 760);
    } else if (entry.idLower.includes(tok) || entry.aliasesLower.some((a) => a.includes(tok))) {
      best = Math.max(best, 560);
    }

    if (entry.tagsLower.some((t) => t === tok)) {
      best = Math.max(best, 700);
    } else if (entry.tagsLower.some((t) => t.includes(tok))) {
      best = Math.max(best, 520);
    }

    if (entry.permsLower.some((p) => p === tok)) {
      best = Math.max(best, 850);
    } else if (entry.permsLower.some((p) => p.includes(tok))) {
      best = Math.max(best, 460);
    }

    if (entry.descLower.includes(tok) || entry.descEnLower.includes(tok)) {
      best = Math.max(best, 380);
    }

    if (tokCompact && (entry.py.includes(tokCompact) || entry.pys.includes(tokCompact))) {
      best = Math.max(best, 440);
    }

    // 检查子指令匹配（命中时记录子指令名以便前端自动展开高亮）
    for (const s of entry.subs) {
      let subScore = 0;
      if (s.nameLower === tok || s.aliasesLower.includes(tok)) {
        subScore = 820;
      } else if (s.nameLower.startsWith(tok) || s.aliasesLower.some((a) => a.startsWith(tok))) {
        subScore = 640;
      } else if (s.permsLower.some((p) => p.includes(tok))) {
        subScore = 540;
      } else if (s.descLower.includes(tok) || s.syntaxLower.includes(tok)) {
        subScore = 390;
      }
      if (subScore > 0) {
        matchedSubSet.add(s.sub.name);
        best = Math.max(best, subScore);
      }
    }

    if (best === 0 && tokCompact.length >= 3) {
      if (isSubsequence(tokCompact, entry.idLower) || isSubsequence(tokCompact, entry.py)) {
        best = 150;
      }
    }

    if (best === 0) return null;
    totalScore += best;
  }

  // 多词组合且刚好命中 "主命令 + 子指令"（如 "region tp" / "worldevent bloodmoon"）额外加权
  if (tokens.length >= 2 && matchedSubSet.size > 0) {
    totalScore += 180;
  }

  return { score: totalScore, matchedSubNames: Array.from(matchedSubSet) };
}

function scorePermission(entry: IndexedPerm, tokens: string[]): number | null {
  if (tokens.length === 0) {
    return entry.record.obsolete ? 10 : entry.record.kind === 'passive' ? 90 : 100;
  }

  let totalScore = 0;
  for (const tok of tokens) {
    const tokCompact = compact(tok);
    let best = 0;

    if (entry.nodeLower === tok) best = Math.max(best, 1000);
    else if (entry.nodeLower.startsWith(tok) || entry.suffixLower === tok) best = Math.max(best, 780);
    else if (entry.nodeLower.includes(tok)) best = Math.max(best, 600);

    if (entry.fieldLower && entry.fieldLower === tok) best = Math.max(best, 750);
    else if (entry.fieldLower && entry.fieldLower.includes(tok)) best = Math.max(best, 500);

    if (entry.cmdsLower.some((c) => c === tok || c.includes(tok))) {
      best = Math.max(best, 520);
    }

    if (entry.descLower.includes(tok) || entry.descEnLower.includes(tok)) {
      best = Math.max(best, 380);
    }

    if (tokCompact && (entry.py.includes(tokCompact) || entry.pys.includes(tokCompact))) {
      best = Math.max(best, 420);
    }

    if (best === 0 && tokCompact.length >= 3 && isSubsequence(tokCompact, entry.nodeLower.replace(/\./g, ''))) {
      best = 130;
    }

    if (best === 0) return null;
    totalScore += best;
  }

  if (entry.record.obsolete) {
    totalScore -= 300;
  }
  return totalScore;
}

function scoreNumericIdEntity(
  entry: IndexedNumericBase,
  parsed: ParsedSearchQuery,
  extraTieBoost = 0
): number | null {
  if (parsed.tokens.length === 0) {
    return 100 + extraTieBoost;
  }

  let totalScore = 0;
  for (const tok of parsed.tokens) {
    const tokCompact = compact(tok);
    let best = 0;

    if (NUM_RE.test(tok)) {
      const n = parseInt(tok, 10);
      if (entry.id === n) best = Math.max(best, 1050);
      else if (entry.idStr.startsWith(tok)) best = Math.max(best, 620);
      else if (entry.idStr.includes(tok)) best = Math.max(best, 320);
    }

    if (entry.displayLower === tok || entry.zhLower === tok || entry.enLower === tok) {
      best = Math.max(best, 960);
    } else if (entry.keyLower && entry.keyLower === tok) {
      best = Math.max(best, 920);
    } else if (
      entry.displayLower.startsWith(tok) ||
      entry.zhLower.startsWith(tok) ||
      entry.enLower.startsWith(tok) ||
      (entry.keyLower && entry.keyLower.startsWith(tok))
    ) {
      best = Math.max(best, 720);
    } else if (
      entry.displayLower.includes(tok) ||
      entry.zhLower.includes(tok) ||
      entry.enLower.includes(tok) ||
      (tokCompact && entry.enCompact.includes(tokCompact)) ||
      (entry.keyLower && entry.keyLower.includes(tok))
    ) {
      best = Math.max(best, 520);
    }

    if (tokCompact && ((entry.py && entry.py.includes(tokCompact)) || (entry.pys && entry.pys.includes(tokCompact)))) {
      best = Math.max(best, 440);
    }

    if (entry.tipLower && entry.tipLower.includes(tok)) {
      best = Math.max(best, 260);
    }

    if (best === 0 && tokCompact.length >= 3) {
      if (
        (entry.enCompact && isSubsequence(tokCompact, entry.enCompact)) ||
        (entry.keyLower && isSubsequence(tokCompact, entry.keyLower)) ||
        (entry.py && isSubsequence(tokCompact, entry.py))
      ) {
        best = 140;
      }
    }

    if (best === 0) return null;
    totalScore += best;
  }

  if (parsed.isNumeric && parsed.numericValue !== null && entry.id === parsed.numericValue) {
    totalScore += 100;
  }
  return totalScore + extraTieBoost;
}

export function runGlobalSearch(
  index: GlobalSearchIndex,
  rawQuery: string,
  options: GlobalSearchOptions
): GlobalSearchOutput {
  const parsed = parseSearchQuery(rawQuery, options.scope);
  const scope = parsed.effectiveScope;
  const permMode = options.permMode ?? 'all';
  const npcCat = options.npcCat ?? 'all';
  const prefixCat = options.prefixCat ?? 'all';
  const cmdCat = options.cmdCat ?? 'all';
  const includeObsolete = options.includeObsolete ?? false;
  const limit = options.limit ?? 200;
  const perTypeLimit = options.perTypeLimit ?? 0;

  const wantCmd = scope === 'all' || scope === 'tshock' || scope === 'cmd';
  const wantPermExplicit =
    scope === 'tshock' || scope === 'perm' || (scope === 'all' && parsed.hasPermissionIntent);
  const wantTile = scope === 'all' || scope === 'id' || scope === 'tile';
  const wantNpc = scope === 'all' || scope === 'id' || scope === 'npc';
  const wantItem = scope === 'all' || scope === 'id' || scope === 'item';
  const wantBuff = scope === 'all' || scope === 'id' || scope === 'buff';
  const wantPrefix = scope === 'all' || scope === 'id' || scope === 'prefix';

  const allMatches: SearchResultItem[] = [];
  const countsByType: Record<SearchResultItem['type'], number> = {
    cmd: 0,
    perm: 0,
    tile: 0,
    npc: 0,
    item: 0,
    buff: 0,
    prefix: 0,
  };

  // 1. TShock 指令
  if (wantCmd) {
    for (const c of index.cmds) {
      if (cmdCat !== 'all' && c.record.cat !== cmdCat) continue;
      const res = scoreCommand(c, parsed.tokens);
      if (!res) continue;
      countsByType.cmd++;
      allMatches.push({
        type: 'cmd',
        key: `cmd:${c.record.id}`,
        score: res.score + (scope === 'all' || scope === 'tshock' ? 30 : 0),
        record: c.record,
        matchedSubNames: res.matchedSubNames,
      });
    }
  }

  // 2. TShock 权限（在 'all' 默认模式下若无权限输入特征，只统计 hiddenPermCount，不混入主列表）
  let hiddenPermCount = 0;
  if (wantPermExplicit || (scope === 'all' && parsed.tokens.length > 0)) {
    for (const p of index.perms) {
      if (!includeObsolete && p.record.obsolete && !parsed.tokens.includes(p.nodeLower)) continue;
      if (wantPermExplicit && permMode === 'passive' && p.record.kind !== 'passive') continue;
      const sc = scorePermission(p, parsed.tokens);
      if (sc === null) continue;
      if (wantPermExplicit) {
        countsByType.perm++;
        allMatches.push({
          type: 'perm',
          key: `perm:${p.record.node}`,
          score: sc,
          record: p.record,
        });
      } else {
        hiddenPermCount++;
      }
    }
  }

  // 3. 物块 Tile ID
  if (wantTile) {
    for (const t of index.tiles) {
      const sc = scoreNumericIdEntity(t, parsed, scope === 'all' ? 12 : 0);
      if (sc === null) continue;
      countsByType.tile++;
      allMatches.push({ type: 'tile', key: `tile:${t.id}`, score: sc, record: t.record, displayName: t.displayName });
    }
  }

  // 4. NPC / 怪物 ID
  if (wantNpc) {
    for (const n of index.npcs) {
      if (npcCat !== 'all' && n.record.cat !== npcCat) continue;
      const sc = scoreNumericIdEntity(n, parsed, scope === 'all' ? (n.record.cat === 'boss' ? 18 : 14) : 0);
      if (sc === null) continue;
      countsByType.npc++;
      allMatches.push({ type: 'npc', key: `npc:${n.id}`, score: sc, record: n.record, displayName: n.displayName });
    }
  }

  // 5. 物品 ID（复用 store.itemsList）
  if (wantItem && (scope === 'item' || scope === 'id' || parsed.tokens.length > 0)) {
    for (const it of index.items) {
      const sc = scoreNumericIdEntity(it, parsed, 0);
      if (sc === null) continue;
      countsByType.item++;
      allMatches.push({ type: 'item', key: `item:${it.id}`, score: sc, record: it.record });
    }
  }

  // 6. Buff ID（复用 store.buffsList）
  if (wantBuff && (scope === 'buff' || scope === 'id' || parsed.tokens.length > 0)) {
    for (const b of index.buffs) {
      const sc = scoreNumericIdEntity(b, parsed, 5);
      if (sc === null) continue;
      countsByType.buff++;
      allMatches.push({ type: 'buff', key: `buff:${b.id}`, score: sc, record: b.record });
    }
  }

  // 7. 词缀 ID（复用 store.prefixesList）
  if (wantPrefix && (scope === 'prefix' || scope === 'id' || parsed.tokens.length > 0)) {
    for (const p of index.prefixes) {
      if (prefixCat !== 'all' && !matchesPrefixCategory(p.record, prefixCat)) continue;
      const sc = scoreNumericIdEntity(p, parsed, 5);
      if (sc === null) continue;
      countsByType.prefix++;
      allMatches.push({ type: 'prefix', key: `prefix:${p.id}`, score: sc, record: p.record });
    }
  }

  // 排序：分数降序 -> 数值 ID 升序 / 字符串键升序
  allMatches.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const aNum = a.type !== 'cmd' && a.type !== 'perm' ? a.record.id : null;
    const bNum = b.type !== 'cmd' && b.type !== 'perm' ? b.record.id : null;
    if (aNum !== null && bNum !== null && aNum !== bNum) return aNum - bNum;
    return a.key.localeCompare(b.key);
  });

  const totalMatched = allMatches.length;
  let limited: SearchResultItem[];
  if (perTypeLimit > 0) {
    const taken: Record<SearchResultItem['type'], number> = {
      cmd: 0, perm: 0, tile: 0, npc: 0, item: 0, buff: 0, prefix: 0,
    };
    limited = [];
    for (const m of allMatches) {
      if (taken[m.type] < perTypeLimit) {
        taken[m.type]++;
        limited.push(m);
      }
    }
  } else {
    limited = limit > 0 && allMatches.length > limit ? allMatches.slice(0, limit) : allMatches;
  }

  return {
    parsed,
    items: limited,
    totalMatched,
    hiddenPermCount,
    countsByType,
  };
}

/**
 * 统计当前查询在全部分类中的命中条数（用于左侧分类导航实时角标）
 */
export function computeScopeCounts(
  index: GlobalSearchIndex,
  rawQuery: string,
  options?: { includeObsolete?: boolean }
): Record<SearchResultItem['type'], number> {
  const parsed = parseSearchQuery(rawQuery, 'all');
  const includeObsolete = options?.includeObsolete ?? false;

  if (parsed.tokens.length === 0) {
    return {
      cmd: index.cmds.length,
      perm: includeObsolete
        ? index.perms.length
        : index.perms.filter((p) => !p.record.obsolete).length,
      tile: index.tiles.length,
      npc: index.npcs.length,
      item: index.items.length,
      buff: index.buffs.length,
      prefix: index.prefixes.length,
    };
  }

  const countNumeric = (list: IndexedNumericBase[]) => {
    let n = 0;
    for (const entry of list) {
      if (scoreNumericIdEntity(entry, parsed) !== null) n++;
    }
    return n;
  };

  let cmd = 0;
  for (const c of index.cmds) {
    if (scoreCommand(c, parsed.tokens)) cmd++;
  }
  let perm = 0;
  for (const p of index.perms) {
    if (!includeObsolete && p.record.obsolete && !parsed.tokens.includes(p.nodeLower)) continue;
    if (scorePermission(p, parsed.tokens) !== null) perm++;
  }

  return {
    cmd,
    perm,
    tile: countNumeric(index.tiles),
    npc: countNumeric(index.npcs),
    item: countNumeric(index.items),
    buff: countNumeric(index.buffs),
    prefix: countNumeric(index.prefixes),
  };
}
