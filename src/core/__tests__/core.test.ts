import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { BinaryReader, BinaryWriter } from '../binary';
import { decryptPlr, encryptPlr } from '../crypto';
import {
  createDefaultPlayer,
  getMaxBuffIdForVersion,
  getMaxItemIdForVersion,
  packTempSlots,
  parsePlr,
  sanitizePlayerForVersion,
  serializePlr,
  unpackTempSlots,
} from '../plr';
import { AppError, formatDiagnosticReport } from '../errors';

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

describe('BinaryReader & BinaryWriter', () => {
  it('round-trips primitives and throws AppError(TRUNCATED) on short buffers', () => {
    const w = new BinaryWriter();
    w.writeInt32(329);
    w.writeUInt8(3);
    w.writeBoolean(true);
    w.writeInt64(1234567890123n);
    w.writeString('秋穗冬華');
    w.writeRGB({ r: 249, g: 214, b: 219 });

    const r = new BinaryReader(w.toUint8Array());
    expect(r.readInt32()).toBe(329);
    expect(r.readUInt8()).toBe(3);
    expect(r.readBoolean()).toBe(true);
    expect(r.readInt64()).toBe(1234567890123n);
    expect(r.readString()).toBe('秋穗冬華');
    expect(r.readRGB()).toEqual({ r: 249, g: 214, b: 219 });
    expect(r.isEOF()).toBe(true);

    expect(() => new BinaryReader(new Uint8Array([1, 2])).readInt32()).toThrowError(AppError);
    try {
      new BinaryReader(new Uint8Array([1, 2])).readInt32();
    } catch (e) {
      expect((e as AppError).code).toBe('TRUNCATED');
    }
  });
});

describe('AES-128-CBC Crypto', () => {
  it('encrypts, decrypts zero-padded XD and non-PKCS7 fallback payloads, and rejects empty files', async () => {
    const player = createDefaultPlayer('TestHero', 329);
    const plain = serializePlr(player, 329, 'xindong');
    const encrypted = await encryptPlr(plain);

    const padded = new Uint8Array(encrypted.length + 16);
    padded.set(encrypted, 0);

    const decrypted = await decryptPlr(padded);
    const parsed = parsePlr(decrypted);
    expect(parsed.name).toBe('TestHero');
    expect(new TextDecoder().decode(parsed.magic)).toBe('xindong');

    // 纯 TS 容错解密：无 PKCS7 填充密文向量
    const noPadCipher = hexToBytes('8528901791b542b565f3ab61ce5622d93b17a626525d0def771d81ff361715a4');
    expect(new TextDecoder().decode(await decryptPlr(noPadCipher))).toBe('TerraFloraTEST!!NOPADDING_VECTOR');

    await expect(decryptPlr(new Uint8Array(8))).rejects.toMatchObject({ code: 'FILE_EMPTY' });
  });
});

describe('PLR Parser & Serializer', () => {
  it('preserves inventory, loadouts, buffs, research, and clamps negative counters', () => {
    const player = createDefaultPlayer('TerraTester', 329);
    player.inventory[0] = { id: 6196, stack: 99, prefix: 81, favorited: true };
    player.buffs[0] = { type: 26, time: 216000 };
    player.loadouts[1].armor[0] = { id: 4982, stack: 1, prefix: 0 };
    player.creativeUnlocks.push({ k: 'Zenith', v: 1 });
    player.pveDeaths = -29586;
    player.pvpDeaths = -12;
    player.taxMoney = -500;

    const bytes = serializePlr(player, 329, 'xindong');
    const parsed = parsePlr(bytes);

    expect(parsed.version).toBe(329);
    expect(parsed.inventory[0]).toMatchObject({ id: 6196, stack: 99, prefix: 81, favorited: true });
    expect(parsed.buffs[0]).toEqual({ type: 26, time: 216000 });
    expect(parsed.loadouts[1].armor[0].id).toBe(4982);
    expect(parsed.creativeUnlocks).toContainEqual({ k: 'Zenith', v: 1 });
    expect(parsed.pveDeaths).toBe(0);
    expect(parsed.pvpDeaths).toBe(0);
    expect(parsed.taxMoney).toBe(0);
  });

  it('sanitizes out-of-range high-version items when downgrading to 1.4.4.9 (v279)', () => {
    const player = createDefaultPlayer('DowngradeHero', 326);
    player.inventory[0] = { id: 6192, stack: 99, prefix: 0 };
    player.inventory[1] = { id: 4956, stack: 1, prefix: 81 };
    player.armor[0] = { id: 6185, stack: 1, prefix: 0 };
    player.loadouts[1].armor[0] = { id: 6166, stack: 1, prefix: 0 };

    const { player: cleaned, removedItems } = sanitizePlayerForVersion(player, 279, 'relogic');
    expect(removedItems).toBe(3);
    expect(cleaned.inventory[0].id).toBe(0);
    expect(cleaned.inventory[1].id).toBe(4956);
    expect(cleaned.armor[0].id).toBe(0);
    expect(cleaned.loadouts[1].armor[0].id).toBe(0);
    expect(player.inventory[0].id).toBe(6192);

    expect(getMaxItemIdForVersion(329, 'xindong')).toBe(6314);
    expect(getMaxItemIdForVersion(279)).toBe(5455);
    expect(getMaxBuffIdForVersion(279)).toBe(354);

    // 1.3.0.1 / 1.3.2 之前负 ID 映射 (铜短剑 3507 -> -15, 蓝晶光刃 3769 -> -19)
    const legacyTest = createDefaultPlayer('LegacyHero', 329);
    legacyTest.inventory[0] = { id: 3507, stack: 1, prefix: 0 };
    legacyTest.inventory[1] = { id: 3769, stack: 1, prefix: 0 };
    const { player: legacyOut, removedItems: legacyRemoved } = sanitizePlayerForVersion(legacyTest, 102);
    expect(legacyRemoved).toBe(0);
    expect(legacyOut.inventory[0].id).toBe(-15);
    expect(legacyOut.inventory[1].id).toBe(-19);
  });

  it('serializes and parses cleanly across historical protocol eras (1.4.3.6 / 1.4.0.5 / 1.3.5.3 / 1.2.4.1)', () => {
    const hero = createDefaultPlayer('TimeTraveler', 329);
    hero.anglerQuestsFinished = 30;
    hero.golferScore = 2000;
    hero.taxMoney = 12345;
    hero.spawns = [{ sx: 100, sy: 200, wid: 42, sname: 'HomeWorld' }];

    for (const ver of [248, 230, 194, 102]) {
      const { player: cleaned } = sanitizePlayerForVersion(hero, ver, 'relogic');
      const bytes = serializePlr(cleaned, ver, 'relogic');
      const parsed = parsePlr(bytes);
      expect(parsed.version).toBe(ver);
      expect(parsed.name).toBe('TimeTraveler');
      expect(parsed.anglerQuestsFinished).toBe(30);
      expect(parsed.spawns).toEqual([{ sx: 100, sy: 200, wid: 42, sname: 'HomeWorld' }]);
      if (ver >= 206) expect(parsed.golferScore).toBe(2000);
      if (ver >= 128) expect(parsed.taxMoney).toBe(12345);
    }
  });

  it('round-trips real game .plr fixtures byte-for-byte and safely downgrades 1.4.5.8 -> 1.4.4.9', async () => {
    const fixturesDir = path.resolve(import.meta.dirname, 'fixtures');
    for (const [filename, expectedVer] of [['test1449.plr', 279], ['test1458.plr', 326]] as const) {
      const encrypted = new Uint8Array(fs.readFileSync(path.join(fixturesDir, filename)));
      const decrypted = await decryptPlr(encrypted);
      const player = parsePlr(decrypted);
      expect(player.version).toBe(expectedVer);
      expect(player.name).toBe('test');
      expect(serializePlr(player, expectedVer)).toEqual(decrypted);
    }

    const enc1458 = new Uint8Array(fs.readFileSync(path.join(fixturesDir, 'test1458.plr')));
    const p1458 = parsePlr(await decryptPlr(enc1458));
    const { player: downgraded, removedItems } = sanitizePlayerForVersion(p1458, 279, 'relogic');
    expect(removedItems).toBeGreaterThan(0);
    const reparsed = parsePlr(serializePlr(downgraded, 279, 'relogic'));
    expect(reparsed.version).toBe(279);
    expect(reparsed.inventory.every((it) => it.id <= 5455)).toBe(true);
    expect(reparsed.armor.every((it) => it.id <= 5455)).toBe(true);
    expect(reparsed.loadouts.every((l) => l.armor.every((it) => it.id <= 5455))).toBe(true);

    // 验证心动国服零填充真机样本 (xindong, 1.4.5.8 v326) 与降级清洗
    const encXd = new Uint8Array(fs.readFileSync(path.join(fixturesDir, 'test1458xd.plr')));
    const pXd = parsePlr(await decryptPlr(encXd));
    expect(pXd.version).toBe(326);
    expect(new TextDecoder().decode(pXd.magic)).toBe('xindong');

    const { player: xdDowngraded, removedItems: xdRemoved } = sanitizePlayerForVersion(pXd, 279, 'relogic');
    expect(xdRemoved).toBeGreaterThanOrEqual(6);
    const xdTo1449 = parsePlr(serializePlr(xdDowngraded, 279, 'relogic'));
    expect(xdTo1449.inventory.every((it) => it.id <= 5455)).toBe(true);
    expect(xdTo1449.armor.every((it) => it.id <= 5455)).toBe(true);
  });

  it('packs, unpacks, and round-trips sparse temp slots, spawns, refunds, and dialogues', () => {
    const hero = createDefaultPlayer('ArchiveEdit', 329);
    hero.spawns = [{ sx: 1200, sy: 450, wid: 98765, sname: 'EditedWorld' }];
    const packed = packTempSlots([
      { id: 0, stack: 0, prefix: 0 },
      { id: 75, stack: 5, prefix: 0 },
      { id: 0, stack: 0, prefix: 0 },
      { id: 4956, stack: 1, prefix: 81 },
    ]);
    hero.tempBitmask = packed.tempBitmask;
    hero.tempItems = packed.tempItems;
    hero.refunds = [{ id: 2, stack: 10, prefix: 0 }];
    hero.dialogues = ['GuideSpecialText.Example'];

    const parsed = parsePlr(serializePlr(hero, 329, 'relogic'));
    expect(parsed.spawns).toEqual([{ sx: 1200, sy: 450, wid: 98765, sname: 'EditedWorld' }]);
    expect(parsed.tempBitmask).toBe(10);
    expect(unpackTempSlots(parsed.tempBitmask, parsed.tempItems)).toEqual([
      { id: 0, stack: 0, prefix: 0 },
      { id: 75, stack: 5, prefix: 0 },
      { id: 0, stack: 0, prefix: 0 },
      { id: 4956, stack: 1, prefix: 81 },
    ]);
    expect(parsed.refunds).toEqual([{ id: 2, stack: 10, prefix: 0, favorited: false }]);
    expect(parsed.dialogues).toEqual(['GuideSpecialText.Example']);
  });

  it('detects .wld world files and invalid magic headers', () => {
    const w = new BinaryWriter();
    w.writeInt32(329);
    w.writeBytes(new TextEncoder().encode('relogic'));
    w.writeUInt8(2);

    expect(() => parsePlr(w.toUint8Array())).toThrowError(AppError);
    try {
      parsePlr(w.toUint8Array());
    } catch (e) {
      expect((e as AppError).code).toBe('FILE_FORMAT');
      expect((e as AppError).title).toContain('.wld');
    }
  });

  it('round-trips Xindong v280 .plr without voiceVariant and zero-padded to fixed length', async () => {
    const hero = createDefaultPlayer('Xindong280', 280);
    hero.magic = new TextEncoder().encode('xindong');
    const plain = serializePlr(hero, 280, 'xindong');
    const encrypted = await encryptPlr(plain);

    const padded = new Uint8Array(encrypted.length + 304);
    padded.set(encrypted, 0);

    const decrypted = await decryptPlr(padded);
    expect(decrypted).toEqual(plain);

    const parsed = parsePlr(decrypted);
    expect(parsed.version).toBe(280);
    expect(new TextDecoder().decode(parsed.magic)).toBe('xindong');
    expect(parsed.name).toBe('Xindong280');
    expect(parsed.voiceVariant).toBe(0);
    expect(serializePlr(parsed, 280, 'xindong')).toEqual(plain);
  });

  it('attaches parsedVersion and parsedMagic context on mid-parse TRUNCATED errors', () => {
    const hero = createDefaultPlayer('TruncatedHero', 280);
    const plain = serializePlr(hero, 280, 'xindong');
    const truncated = plain.subarray(0, plain.length - 10);

    try {
      parsePlr(truncated);
      expect.unreachable('should throw TRUNCATED');
    } catch (e) {
      expect(e).toBeInstanceOf(AppError);
      expect((e as AppError).code).toBe('TRUNCATED');
      expect((e as AppError).context).toMatchObject({
        parsedVersion: 280,
        parsedMagic: 'xindong',
        stage: 'loadouts',
      });
    }
  });

  it('formats diagnostic reports with app version and serialized context', () => {
    const err = new AppError('TRUNCATED', '存档数据不完整或已被截断', {
      context: { fileName: 'sample.plr', stage: 'loadouts', parsedVersion: 280 },
    });
    const report = formatDiagnosticReport(err, { hasPlayer: false });
    expect(report).toContain('[TerraFlora 诊断报告]');
    expect(report).toMatch(/^版本: .+/m);
    expect(report).toContain('"fileName":"sample.plr"');
    expect(report).toContain('"stage":"loadouts"');
    expect(report).toContain('"hasPlayer":false');
  });
});
