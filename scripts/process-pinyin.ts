import fs from 'fs';
import path from 'path';
import { pinyin } from 'pinyin-pro';

export type WeaponDamageClass = 'melee' | 'ranged' | 'magic' | 'summon';

interface RawItem {
  id: number;
  name: string;
  en: string;
  cat: string;
  stack: number;
  rarity: number;
  dmg?: WeaponDamageClass;
  sacrifice?: number;
}

interface RawPrefix {
  id: number;
  name: string;
  en: string;
  type: string;
  isGod: boolean;
  godCat: string | null;
}

export interface MinItem {
  id: number;
  name: string;
  en: string;
  py: string;
  pys: string;
  cat: string;
  stack: number;
  rarity: number;
  dmg?: WeaponDamageClass;
  sacrifice?: number;
}

export interface MinBuff {
  id: number;
  key: string;
  name: string;
  en: string;
  tip: string;
  py: string;
  pys: string;
}

function toPinyin(text: string): { py: string; pys: string } {
  const cleaned = (text || '').trim();
  if (!cleaned) return { py: '', pys: '' };
  const py = pinyin(cleaned, { toneType: 'none', nonZh: 'consecutive' })
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  const pys = pinyin(cleaned, { pattern: 'first', toneType: 'none', nonZh: 'consecutive' })
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  return { py, pys };
}

function resolveFirstExisting(candidates: string[]): string | null {
  for (const p of candidates) {
    if (p && fs.existsSync(p)) return p;
  }
  return null;
}

export function buildRefSearchData(rootDir: string, extraDumpDir?: string) {
  const dumpDirs = [
    extraDumpDir || '',
    path.resolve(rootDir, '..', 'TerraFlora-tools', 'dump'),
    path.join(rootDir, 'dump'),
  ].filter(Boolean);

  // 1. TShock commands & permissions
  const tshockRawPath = resolveFirstExisting(dumpDirs.map((d) => path.join(d, 'tshock-raw.json')));
  if (tshockRawPath) {
    const raw = JSON.parse(fs.readFileSync(tshockRawPath, 'utf-8'));
    const commands = (raw.commands || []).map((c: any) => {
      const zhSeed = [c.desc || '', ...(c.tags || [])].join(' ');
      const { py, pys } = toPinyin(zhSeed);
      return { ...c, py, pys };
    });
    const permissions = (raw.permissions || []).map((p: any) => {
      const { py, pys } = toPinyin(p.desc || '');
      return { ...p, ...(py ? { py } : {}), ...(pys ? { pys } : {}) };
    });
    const outPath = path.join(rootDir, 'public', 'data', 'tshock-ref.min.json');
    fs.writeFileSync(outPath, JSON.stringify({ meta: raw.meta, commands, permissions }), 'utf-8');
    const size = fs.statSync(outPath).size;
    console.log(`Generated ${outPath} (${(size / 1024).toFixed(1)} KB, cmds=${commands.length}, perms=${permissions.length})`);
  }

  // 2. Terraria Tile & NPC IDs
  const idsRawPath = resolveFirstExisting(dumpDirs.map((d) => path.join(d, 'ref-ids-raw.json')));
  if (idsRawPath) {
    const raw = JSON.parse(fs.readFileSync(idsRawPath, 'utf-8'));
    const npcSprPath = resolveFirstExisting(dumpDirs.map((d) => path.join(d, 'npc-spr-map.json')));
    if (!npcSprPath) {
      throw new Error(
        `Missing npc-spr-map.json (searched: ${dumpDirs.join(', ')}); run TerraFlora-tools/extract/build-from-dump.mjs --only npcs first to avoid stripping NPC spr fields from ids-ref.min.json.`
      );
    }
    const npcSprMap: Record<string, number> = JSON.parse(fs.readFileSync(npcSprPath, 'utf-8'));
    const tiles = (raw.tiles || []).map((t: any) => {
      const { py, pys } = toPinyin(t.zh || '');
      return { ...t, py, pys };
    });
    const npcs = (raw.npcs || []).map((n: any) => {
      const { py, pys } = toPinyin(n.zh || '');
      const spr = npcSprMap[String(n.id)];
      return {
        ...n,
        ...(spr !== undefined && spr !== n.id - 1 ? { spr } : {}),
        py,
        pys,
      };
    });
    const outPath = path.join(rootDir, 'public', 'data', 'ids-ref.min.json');
    fs.writeFileSync(outPath, JSON.stringify({ meta: raw.meta, tiles, npcs }), 'utf-8');
    const size = fs.statSync(outPath).size;
    console.log(`Generated ${outPath} (${(size / 1024).toFixed(1)} KB, tiles=${tiles.length}, npcs=${npcs.length})`);
  }
}

export function buildPinyinData() {
  const argv = process.argv.slice(2);
  const refOnly = argv.includes('--ref-only');
  const dumpIdx = argv.indexOf('--tools-dump');
  const extraDumpDir = dumpIdx >= 0 && argv[dumpIdx + 1] ? path.resolve(argv[dumpIdx + 1]) : undefined;

  const scriptsDir = path.resolve(import.meta.dirname || process.cwd());
  const rootDir = path.resolve(scriptsDir, '..');

  if (refOnly) {
    buildRefSearchData(rootDir, extraDumpDir);
    return;
  }

  const itemsRawPath = path.join(scriptsDir, 'items-raw.json');
  const prefixesRawPath = path.join(scriptsDir, 'prefixes-raw.json');

  if (fs.existsSync(itemsRawPath) && fs.existsSync(prefixesRawPath)) {
    const itemsRaw: RawItem[] = JSON.parse(fs.readFileSync(itemsRawPath, 'utf-8'));
    const prefixesRaw: RawPrefix[] = JSON.parse(fs.readFileSync(prefixesRawPath, 'utf-8'));

    console.log(`Processing ${itemsRaw.length} items with pinyin...`);

    const minItems: MinItem[] = itemsRaw.map((it) => {
      const { py, pys } = toPinyin(it.name);
      return {
        id: it.id,
        name: it.name,
        en: it.en,
        py,
        pys,
        cat: it.cat,
        stack: it.stack,
        rarity: it.rarity,
        ...(it.dmg != null ? { dmg: it.dmg } : {}),
        ...(it.sacrifice != null ? { sacrifice: it.sacrifice } : {}),
      };
    });

    const outItemsPath = path.join(rootDir, 'public', 'data', 'items.min.json');
    const outPrefixesPath = path.join(rootDir, 'public', 'data', 'prefixes.min.json');

    fs.writeFileSync(outItemsPath, JSON.stringify(minItems), 'utf-8');
    fs.writeFileSync(outPrefixesPath, JSON.stringify(prefixesRaw), 'utf-8');

    const itemSize = fs.statSync(outItemsPath).size;
    const pfxSize = fs.statSync(outPrefixesPath).size;
    console.log(`Generated ${outItemsPath} (${(itemSize / 1024).toFixed(1)} KB)`);
    console.log(`Generated ${outPrefixesPath} (${(pfxSize / 1024).toFixed(1)} KB)`);
  }

  // Process buffs if dump/buffs.json exists
  const buffsRawPath = path.join(rootDir, 'dump', 'buffs.json');
  if (fs.existsSync(buffsRawPath)) {
    const rawBuffs = JSON.parse(fs.readFileSync(buffsRawPath, 'utf-8'));
    console.log(`Processing ${rawBuffs.length} buffs with pinyin...`);
    const minBuffs: MinBuff[] = rawBuffs.map((b: any) => {
      const { py, pys } = toPinyin(b.name);
      return {
        id: b.id,
        key: b.key,
        name: b.name,
        en: b.en,
        tip: b.tip || '',
        py,
        pys,
      };
    });
    const outBuffsPath = path.join(rootDir, 'public', 'data', 'buffs.min.json');
    fs.writeFileSync(outBuffsPath, JSON.stringify(minBuffs), 'utf-8');
    const buffSize = fs.statSync(outBuffsPath).size;
    console.log(`Generated ${outBuffsPath} (${(buffSize / 1024).toFixed(1)} KB)`);
  }

  buildRefSearchData(rootDir, extraDumpDir);
}

buildPinyinData();
