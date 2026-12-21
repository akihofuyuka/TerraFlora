import { describe, it, expect } from 'vitest';
import {
  deriveSteamAchievementsKey,
  listAchievements,
  parseAchievementsBytes,
  parseBsonDocument,
  serializeAchievementsBytes,
  serializeBsonDocument,
  setAchievementCompleted,
  setAchievementNumericValue,
  setAllAchievementsCompleted,
  type BsonDoc,
} from '../achievements';

function buildSampleDoc(): BsonDoc {
  return {
    entries: [
      {
        key: 'TIMBER',
        type: 0x03,
        value: {
          entries: [
            {
              key: 'Conditions',
              type: 0x03,
              value: {
                entries: [
                  {
                    key: 'ITEM_PICKUP_9',
                    type: 0x03,
                    value: {
                      entries: [{ key: 'Completed', type: 0x08, value: true }],
                    },
                  },
                ],
              },
            },
          ],
        },
      },
      {
        key: 'SUPREME_HELPER_MINION',
        type: 0x03,
        value: {
          entries: [
            {
              key: 'Conditions',
              type: 0x03,
              value: {
                entries: [
                  {
                    key: 'Finish',
                    type: 0x03,
                    value: {
                      entries: [
                        { key: 'Value', type: 0x10, value: 10 },
                        { key: 'Completed', type: 0x08, value: false },
                      ],
                    },
                  },
                ],
              },
            },
          ],
        },
      },
      {
        key: 'MARATHON_MEDALIST',
        type: 0x03,
        value: {
          entries: [
            {
              key: 'Conditions',
              type: 0x03,
              value: {
                entries: [
                  {
                    key: 'Move',
                    type: 0x03,
                    value: {
                      entries: [
                        { key: 'Value', type: 0x01, value: 50000.5 },
                        { key: 'Completed', type: 0x08, value: false },
                      ],
                    },
                  },
                ],
              },
            },
          ],
        },
      },
    ],
  };
}

describe('achievements.dat BSON & AES-128-CBC codec', () => {
  it('round-trips BSON bytes identically while preserving int32 vs double types', () => {
    const doc = buildSampleDoc();
    const bytes1 = serializeBsonDocument(doc);
    const { doc: parsed } = parseBsonDocument(bytes1);
    const bytes2 = serializeBsonDocument(parsed);
    expect(bytes2).toEqual(bytes1);
  });

  it('encrypts, decrypts, toggles, and edits numeric achievement counters', async () => {
    const encrypted = await serializeAchievementsBytes({ root: buildSampleDoc() });
    expect(encrypted.length % 16).toBe(0);

    const file = await parseAchievementsBytes(encrypted);
    const initial = listAchievements(file);
    expect(initial).toHaveLength(3);
    expect(initial[0]).toMatchObject({ id: 'TIMBER', completed: true });
    expect(initial[1]).toMatchObject({
      id: 'SUPREME_HELPER_MINION',
      completed: false,
      numericCondition: { key: 'Finish', value: 10, max: 200, isDouble: false },
    });
    expect(initial[2]).toMatchObject({
      id: 'MARATHON_MEDALIST',
      completed: false,
      numericCondition: { key: 'Move', value: 50000.5, max: 1106688, isDouble: true },
    });

    // Update numeric counter to max -> auto completes
    setAchievementNumericValue(file, 'SUPREME_HELPER_MINION', 200);
    expect(listAchievements(file)[1]).toMatchObject({
      completed: true,
      numericCondition: { value: 200 },
    });

    // Unlock all -> fills MARATHON_MEDALIST to 1106688
    setAllAchievementsCompleted(file, true);
    expect(listAchievements(file).every((a) => a.completed)).toBe(true);
    expect(listAchievements(file)[2].numericCondition?.value).toBe(1106688);

    // Reset single -> clears value to 0
    setAchievementCompleted(file, 'SUPREME_HELPER_MINION', false);
    expect(listAchievements(file)[1]).toMatchObject({
      completed: false,
      numericCondition: { value: 0 },
    });

    // Re-encrypt & re-parse
    const reEncrypted = await serializeAchievementsBytes(file);
    const reparsed = await parseAchievementsBytes(reEncrypted);
    expect(listAchievements(reparsed)[1]).toMatchObject({
      completed: false,
      numericCondition: { value: 0 },
    });
  });

  it('derives Steam Cloud achievements-steam.dat key from Steam32 account ID and round-trips', async () => {
    const encrypted = await serializeAchievementsBytes(
      { root: buildSampleDoc() },
      { steamAccountId: '123456789' }
    );
    await expect(parseAchievementsBytes(encrypted)).rejects.toThrow();

    const parsed = await parseAchievementsBytes(encrypted, { steamAccountId: '123456789' });
    expect(parsed.steamAccountId).toBe('123456789');
    expect(listAchievements(parsed)[0]).toMatchObject({ id: 'TIMBER', completed: true });

    const reEncrypted = await serializeAchievementsBytes(parsed);
    expect(reEncrypted).toEqual(encrypted);
  });

  it('verifies independent raw BSON 1.0 wire bytes and SteamID64 16-byte key derivation', () => {
    // SteamID64 = 76561197960265728 + 123456789 = 76561198083722517 = 0x01100001075bcd15 (LE repeated x2)
    const expectedKey = new Uint8Array([
      0x15, 0xcd, 0x5b, 0x07, 0x01, 0x00, 0x10, 0x01,
      0x15, 0xcd, 0x5b, 0x07, 0x01, 0x00, 0x10, 0x01,
    ]);
    expect(deriveSteamAchievementsKey('123456789')).toEqual(expectedKey);
    expect(deriveSteamAchievementsKey('76561198083722517')).toEqual(expectedKey);

    // Hand-constructed raw BSON 1.0 wire bytes for { TIMBER: { Conditions: { PICK: { Completed: true } } } }
    const enc = new TextEncoder();
    const wrapDoc = (body: number[]) => {
      const len = 4 + body.length + 1;
      return [len & 0xff, (len >> 8) & 0xff, (len >> 16) & 0xff, (len >> 24) & 0xff, ...body, 0x00];
    };
    const cstr = (s: string) => [...enc.encode(s), 0x00];
    const leaf = wrapDoc([0x08, ...cstr('Completed'), 0x01]);
    const conds = wrapDoc([0x03, ...cstr('PICK'), ...leaf]);
    const ach = wrapDoc([0x03, ...cstr('Conditions'), ...conds]);
    const rawBson = new Uint8Array(wrapDoc([0x03, ...cstr('TIMBER'), ...ach]));

    const { doc, bytesRead } = parseBsonDocument(rawBson);
    expect(bytesRead).toBe(rawBson.length);
    expect(listAchievements({ root: doc })).toEqual([
      {
        id: 'TIMBER',
        displayName: 'Timber',
        completed: true,
        completedConditions: 1,
        totalConditions: 1,
        numericCondition: null,
      },
    ]);
    expect(serializeBsonDocument(doc)).toEqual(rawBson);
  });
});
