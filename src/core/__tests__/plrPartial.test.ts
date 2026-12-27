import { describe, expect, it } from 'vitest';
import {
  createDefaultPlayer,
  packHiddenAccessories,
  serializePlr,
  unpackHiddenAccessories,
} from '../plr';
import {
  PARTIAL_PRESET_FORMAT,
  PARTIAL_PRESET_SCHEMA_VERSION,
  PERMANENT_UNLOCK_TOTAL,
  applyPartialImport,
  buildPartialPresetJson,
  countPermanentUnlocks,
  extractPartialSourceFromPlayer,
  isModuleSupportedInVersion,
  parsePlayerPartialPreset,
  previewPartialImport,
  readLogicalLoadout,
  writeLogicalLoadout,
} from '../plrPartial';

describe('plrPartial preset JSON round-trip & validation', () => {
  it('round-trips selected modules including BigInt playTime and partial subsets', () => {
    const src = createDefaultPlayer('PresetSource', 329, 'relogic');
    src.hair = 12;
    src.hairColor = { r: 10, g: 20, b: 30 };
    src.voicePitch = 0.25;
    src.playTime = 9876543210123456n;
    src.anglerQuestsFinished = 42;
    src.inventory[0] = { id: 4956, stack: 1, prefix: 81, favorited: true };
    src.creativeUnlocks = [{ k: 'Zenith', v: 1 }];

    const json = buildPartialPresetJson(
      src,
      ['appearance', 'inventory', 'research', 'stats'],
      'relogic',
      329
    );
    const parsed = parsePlayerPartialPreset(json);

    expect(parsed.kind).toBe('preset');
    expect(parsed.sourceName).toBe('PresetSource');
    expect(parsed.sourceVersion).toBe(329);
    expect(parsed.sourceEdition).toBe('relogic');
    expect(parsed.availableModules).toEqual(['appearance', 'inventory', 'research', 'stats']);
    expect(parsed.payloads.appearance?.hair).toBe(12);
    expect(parsed.payloads.appearance?.hairColor).toEqual({ r: 10, g: 20, b: 30 });
    expect(parsed.payloads.appearance?.voicePitch).toBe(0.25);
    expect(parsed.payloads.inventory?.items[0]).toEqual({
      id: 4956,
      stack: 1,
      prefix: 81,
      favorited: true,
    });
    expect(parsed.payloads.research?.unlocks).toEqual([{ k: 'Zenith', v: 1 }]);
    expect(parsed.payloads.stats?.playTime).toBe(9876543210123456n);
    expect(parsed.payloads.stats?.anglerQuestsFinished).toBe(42);
    expect(parsed.payloads.vitals).toBeUndefined();
  });

  it('rejects malformed JSON, bad format/schema, and empty module sets with FILE_FORMAT', () => {
    expect(() => parsePlayerPartialPreset('{not-json')).toThrowError(/Invalid partial preset JSON/);
    expect(() =>
      parsePlayerPartialPreset(JSON.stringify({ format: 'other', schemaVersion: 1, modules: {} }))
    ).toThrowError(/Unsupported preset format/);
    expect(() =>
      parsePlayerPartialPreset(
        JSON.stringify({ format: PARTIAL_PRESET_FORMAT, schemaVersion: 99, modules: {} })
      )
    ).toThrowError(/Unsupported preset schemaVersion/);
    expect(() =>
      parsePlayerPartialPreset(
        JSON.stringify({
          format: PARTIAL_PRESET_FORMAT,
          schemaVersion: PARTIAL_PRESET_SCHEMA_VERSION,
          modules: {},
        })
      )
    ).toThrowError(/no valid modules/);
    try {
      parsePlayerPartialPreset('{}');
    } catch (err: any) {
      expect(err.code).toBe('FILE_FORMAT');
    }
  });
});

describe('plrPartial logical loadouts', () => {
  it('aligns loadout 1/2/3 across differing currentLoadoutIndex without switching active index', () => {
    const src = createDefaultPlayer('Src', 329, 'relogic');
    src.currentLoadoutIndex = 2; // Loadout 3 is active on source
    // Put gear+vanity in source Loadout 3 (top-level armor/dye/hideVisual1&2)
    src.armor[0] = { id: 2761, stack: 1, prefix: 0 };
    src.armor[10] = { id: 1013, stack: 1, prefix: 0 };
    src.dye[0] = { id: 1007, stack: 1, prefix: 0 };
    const packedSrc = packHiddenAccessories([true, false, false, true, false, false, false, false, true, false]);
    src.hideVisual1 = packedSrc.hideVisual1;
    src.hideVisual2 = packedSrc.hideVisual2;
    // Put gear+vanity in source Loadout 1 (loadouts[0])
    src.loadouts[0].armor[0] = { id: 2764, stack: 1, prefix: 0 };
    src.loadouts[0].armor[10] = { id: 559, stack: 1, prefix: 0 };
    src.loadouts[0].dye[0] = { id: 1008, stack: 1, prefix: 0 };
    src.loadouts[0].hide[2] = true;

    const dst = createDefaultPlayer('Dst', 329, 'relogic');
    dst.currentLoadoutIndex = 0; // Loadout 1 is active on target

    const source = extractPartialSourceFromPlayer(src, 'relogic');
    const { player: next } = applyPartialImport(
      dst,
      source,
      {
        loadout1Gear: 'overwrite',
        loadout1Vanity: 'overwrite',
        loadout3Gear: 'overwrite',
        loadout3Vanity: 'overwrite',
      },
      329,
      'relogic'
    );

    // Target active index must remain 0
    expect(next.currentLoadoutIndex).toBe(0);
    // Loadout 1 landed in target's active top-level fields
    expect(next.armor[0].id).toBe(2764);
    expect(next.armor[10].id).toBe(559);
    expect(next.dye[0].id).toBe(1008);
    expect(unpackHiddenAccessories(next.hideVisual1, next.hideVisual2)[2]).toBe(true);
    // Loadout 3 landed in target's loadouts[2]
    expect(next.loadouts[2].armor[0].id).toBe(2761);
    expect(next.loadouts[2].armor[10].id).toBe(1013);
    expect(next.loadouts[2].dye[0].id).toBe(1007);
    expect(next.loadouts[2].hide[0]).toBe(true);
    expect(next.loadouts[2].hide[3]).toBe(true);
    expect(next.loadouts[2].hide[8]).toBe(true);

    // Verify helper symmetry
    const ld3 = readLogicalLoadout(next, 2);
    expect(ld3.armor[0].id).toBe(2761);
    writeLogicalLoadout(next, 0, {
      armor: next.armor,
      dye: next.dye,
      hide: Array(10).fill(false),
    });
    expect(next.hideVisual1).toBe(0);
    expect(next.hideVisual2).toBe(0);
  });
});

describe('plrPartial merge modes', () => {
  it('handles inventory overwrite, merge-keep (segmented sequential fill + overflow), and merge-prefer', () => {
    const src = createDefaultPlayer('Src', 329, 'relogic');
    src.inventory = Array.from({ length: 58 }, () => ({ id: 0, stack: 0, prefix: 0 }));
    src.inventory[0] = { id: 100, stack: 1, prefix: 0 };
    src.inventory[1] = { id: 101, stack: 1, prefix: 0 };
    src.inventory[50] = { id: 73, stack: 10, prefix: 0 }; // coin
    src.inventory[51] = { id: 74, stack: 5, prefix: 0 };  // coin
    src.inventory[54] = { id: 40, stack: 99, prefix: 0 }; // ammo

    const dst = createDefaultPlayer('Dst', 329, 'relogic');
    dst.inventory = Array.from({ length: 58 }, () => ({ id: 0, stack: 0, prefix: 0 }));
    // Fill main slots 0..48 (leaving only slot 49 empty -> 1 overflow from 2 incoming main items)
    for (let i = 0; i < 49; i++) dst.inventory[i] = { id: 10 + i, stack: 1, prefix: 0 };
    // Fill coin slots 50..52 (leaving 53 empty -> 1 coin inserted, 1 coin skipped)
    dst.inventory[50] = { id: 71, stack: 1, prefix: 0 };
    dst.inventory[51] = { id: 72, stack: 1, prefix: 0 };
    dst.inventory[52] = { id: 73, stack: 1, prefix: 0 };
    // Ammo slot 54 occupied, 55 empty
    dst.inventory[54] = { id: 41, stack: 50, prefix: 0 };

    const source = extractPartialSourceFromPlayer(src, 'relogic');

    // merge-keep: segmented sequential fill
    const keepRes = applyPartialImport(dst, source, { inventory: 'merge-keep' }, 329, 'relogic');
    expect(keepRes.player.inventory[0].id).toBe(10); // kept
    expect(keepRes.player.inventory[49].id).toBe(100); // filled last main slot
    expect(keepRes.player.inventory[50].id).toBe(71); // kept coin
    expect(keepRes.player.inventory[53].id).toBe(73); // filled last coin slot
    expect(keepRes.player.inventory[54].id).toBe(41); // kept ammo
    expect(keepRes.player.inventory[55].id).toBe(40); // filled next ammo slot
    expect(keepRes.summary.itemsInserted).toBe(3); // 100, 73, 40
    expect(keepRes.summary.itemsSkippedOverflow).toBe(2); // 101, 74

    // merge-prefer: non-empty source slots overwrite matching indices; empty source leaves target
    const preferRes = applyPartialImport(dst, source, { inventory: 'merge-prefer' }, 329, 'relogic');
    expect(preferRes.player.inventory[0].id).toBe(100); // overwritten
    expect(preferRes.player.inventory[1].id).toBe(101); // overwritten
    expect(preferRes.player.inventory[2].id).toBe(12);  // untouched
    expect(preferRes.player.inventory[50].id).toBe(73); // overwritten
    expect(preferRes.player.inventory[52].id).toBe(73); // untouched
    expect(preferRes.player.inventory[54].id).toBe(40); // overwritten
    expect(preferRes.summary.itemsOverwritten).toBe(5);
    expect(preferRes.summary.itemsInserted).toBe(0);

    // overwrite: replaces all 58 slots including clears
    const overRes = applyPartialImport(dst, source, { inventory: 'overwrite' }, 329, 'relogic');
    expect(overRes.player.inventory[2].id).toBe(0);
    expect(overRes.player.inventory[52].id).toBe(0);
    expect(overRes.player.inventory[0].id).toBe(100);
  });

  it('merges bank, loadout gear/vanity, miscEquips, research, spawns, and permanent/preferences superCart bits', () => {
    const src = createDefaultPlayer('Src', 329, 'relogic');
    src.bank[0] = { id: 29, stack: 1, prefix: 0 };
    src.bank[1] = { id: 109, stack: 1, prefix: 0 };
    src.loadouts[0].armor = Array.from({ length: 20 }, () => ({ id: 0, stack: 0, prefix: 0 }));
    src.armor[0] = { id: 100, stack: 1, prefix: 0 }; // active loadout 0
    src.armor[10] = { id: 200, stack: 1, prefix: 0 };
    src.dye[0] = { id: 300, stack: 1, prefix: 0 };
    src.hideVisual1 = 0b0000_0001;
    src.miscEquips[0] = { id: 400, stack: 1, prefix: 0 };
    src.miscDyes[0] = { id: 401, stack: 1, prefix: 0 };
    src.hideMisc = 0b0000_0001;
    src.creativeUnlocks = [
      { k: 'Shared', v: 1 },
      { k: 'OnlySrc', v: 5 },
    ];
    src.spawns = [
      { wid: 1, sx: 10, sy: 20, sname: 'SrcWorld1' },
      { wid: 2, sx: 30, sy: 40, sname: 'SrcWorld2' },
    ];
    src.extraAccessory = true;
    src.aegisCrystal = false;
    src.superCart = 0b01; // unlocked=true, enabled=false

    const dst = createDefaultPlayer('Dst', 329, 'relogic');
    dst.bank[0] = { id: 50, stack: 1, prefix: 0 };
    dst.armor[0] = { id: 101, stack: 1, prefix: 0 };
    dst.armor[1] = { id: 102, stack: 1, prefix: 0 };
    dst.armor[10] = { id: 201, stack: 1, prefix: 0 };
    dst.hideVisual1 = 0b0000_0010;
    dst.miscEquips[0] = { id: 500, stack: 1, prefix: 0 };
    dst.hideMisc = 0b0000_0010;
    dst.creativeUnlocks = [
      { k: 'Shared', v: 10 },
      { k: 'OnlyDst', v: 7 },
    ];
    dst.spawns = [
      { wid: 1, sx: 1, sy: 2, sname: 'DstWorld1' },
      { wid: 3, sx: 5, sy: 6, sname: 'DstWorld3' },
    ];
    dst.extraAccessory = false;
    dst.aegisCrystal = true;
    dst.superCart = 0b10; // unlocked=false, enabled=true

    const source = extractPartialSourceFromPlayer(src, 'relogic');

    // merge-keep preserves target conflicts & keeps hideVisual / hideMisc
    const keep = applyPartialImport(
      dst,
      source,
      {
        bank: 'merge-keep',
        loadout1Gear: 'merge-keep',
        loadout1Vanity: 'merge-keep',
        miscEquips: 'merge-keep',
        research: 'merge-keep',
        spawns: 'merge-keep',
        permanent: 'merge-keep',
        preferences: 'overwrite',
      },
      329,
      'relogic'
    );
    expect(keep.player.bank[0].id).toBe(50);
    expect(keep.player.bank[1].id).toBe(29);
    expect(keep.player.bank[2].id).toBe(109);
    expect(keep.player.armor[0].id).toBe(101);
    expect(keep.player.hideVisual1).toBe(0b0000_0010);
    expect(keep.player.miscEquips[0].id).toBe(500);
    expect(keep.player.hideMisc).toBe(0b0000_0010);
    // Research keeps lower target value (no "take higher")
    expect(keep.player.creativeUnlocks).toEqual([
      { k: 'Shared', v: 10 },
      { k: 'OnlyDst', v: 7 },
      { k: 'OnlySrc', v: 5 },
    ]);
    expect(keep.summary.researchAdded).toBe(1);
    expect(keep.summary.researchUpdated).toBe(0);
    expect(keep.player.spawns).toHaveLength(3);
    expect(keep.player.spawns.find((s) => s.wid === 1)?.sname).toBe('DstWorld1');
    // permanent merge-keep unlocked bit 0 = 1, preferences overwrite enabled bit 1 = 0
    expect(keep.player.extraAccessory).toBe(true);
    expect(keep.player.aegisCrystal).toBe(true);
    expect(keep.player.superCart).toBe(0b01);

    // merge-prefer lets source win on conflicts (even if source research value is smaller)
    const prefer = applyPartialImport(
      dst,
      source,
      {
        loadout1Gear: 'merge-prefer',
        loadout1Vanity: 'merge-prefer',
        miscEquips: 'merge-prefer',
        research: 'merge-prefer',
        spawns: 'merge-prefer',
        permanent: 'overwrite',
      },
      329,
      'relogic'
    );
    expect(prefer.player.armor[0].id).toBe(100);
    expect(prefer.player.armor[1].id).toBe(102); // non-conflicting preserved
    expect(prefer.player.hideVisual1).toBe(0b0000_0011);
    expect(prefer.player.miscEquips[0].id).toBe(400);
    expect(prefer.player.hideMisc).toBe(0b0000_0011);
    expect(prefer.player.creativeUnlocks.find((u) => u.k === 'Shared')?.v).toBe(1);
    expect(prefer.summary.researchUpdated).toBe(1);
    expect(prefer.summary.researchAdded).toBe(1);
    expect(prefer.player.spawns.find((s) => s.wid === 1)?.sname).toBe('SrcWorld1');
    expect(prefer.summary.spawnsUpdated).toBe(1);
    expect(prefer.summary.spawnsAdded).toBe(1);
    // permanent overwrite preserves bit 1 (enabled=true) from dst while overwriting bit 0 (unlocked=true)
    expect(prefer.player.aegisCrystal).toBe(false);
    expect(prefer.player.superCart).toBe(0b11);
  });

  it('handles buffs capacity limits (v248 cap=22 vs v329 cap=44) and cross-version sanitization', () => {
    const src = createDefaultPlayer('Src', 329, 'relogic');
    src.buffs = Array.from({ length: 44 }, (_, i) => ({ type: i + 1, time: 1000 + i }));
    src.buffs[24] = { type: 400, time: 5000 }; // invalid for v279 (maxBuffId=354)
    src.inventory[0] = { id: 6192, stack: 1, prefix: 0 }; // invalid for v279 (maxItemId=5455)

    const dst = createDefaultPlayer('Dst', 248, 'relogic');
    dst.buffs[0] = { type: 1, time: 9999 };
    dst.bank[0] = { id: 6192, stack: 1, prefix: 0 }; // unselected slot must NOT be touched

    const source = extractPartialSourceFromPlayer(src, 'relogic');

    // v248 has buff cap 22, maxBuffId 337
    const res248 = applyPartialImport(dst, source, { buffs: 'merge-prefer' }, 248, 'relogic');
    expect(res248.player.buffs).toHaveLength(44);
    expect(res248.player.buffs[0]).toEqual({ type: 1, time: 1000 }); // overwritten by source even though shorter
    expect(res248.player.buffs[22].type).toBe(0); // capped at 22
    expect(res248.summary.buffsUpdated).toBe(1);
    expect(res248.summary.buffsAdded).toBe(21);
    expect(res248.summary.incompatibleCleaned).toBe(1); // buff #400
    expect(res248.summary.buffsSkippedOverflow).toBe(21);

    // v279 item sanitization only counts selected module, leaving unselected target bank intact
    const preview = previewPartialImport(
      dst,
      source,
      { inventory: 'overwrite', buffs: 'overwrite' },
      279,
      'relogic'
    );
    expect(preview.incompatibleCleaned).toBe(2); // item 6192 + buff 400
    // Target must remain unmutated after previewPartialImport
    expect(dst.buffs[0]).toEqual({ type: 1, time: 9999 });
    expect(dst.bank[0].id).toBe(6192);
    expect(dst.inventory[0].id).toBe(3507);
  });

  it('preserves legacy negative item IDs, per-slot visibility, crFlag, spawn cap, permanent count, and accurate update counts', () => {
    // 1. Legacy negative IDs survive clone & remap
    const src = createDefaultPlayer('LegacySrc', 329, 'relogic');
    src.inventory[0] = { id: 3507, stack: 1, prefix: 0 }; // remaps to -15 for v102
    src.inventory[1] = { id: 0, stack: 0, prefix: 0 };    // empty so target slot 1 stays untouched
    src.crFlag = true;
    src.creativeUnlocks = [{ k: 'Same', v: 3 }, { k: 'Changed', v: 9 }];
    src.buffs[0] = { type: 1, time: 500 };
    src.buffs[1] = { type: 2, time: 700 };
    src.spawns = [
      { wid: 1, sx: 10, sy: 20, sname: 'SameWorld' },
      { wid: 2, sx: -1, sy: 0, sname: 'InvalidTerminator' },
      ...Array.from({ length: 205 }, (_, i) => ({ wid: 100 + i, sx: i, sy: i, sname: `W${i}` })),
    ];
    // Vanity + miscEquips: slot 0 occupied, slot 1 empty on source
    src.armor[10] = { id: 559, stack: 1, prefix: 0 };
    src.armor[11] = { id: 0, stack: 0, prefix: 0 };
    src.dye[1] = { id: 0, stack: 0, prefix: 0 };
    src.hideVisual1 = 0b0000_0001; // slot 0 hidden=true, slot 1 hidden=false
    src.miscEquips[0] = { id: 84, stack: 1, prefix: 0 };
    src.miscEquips[1] = { id: 0, stack: 0, prefix: 0 };
    src.miscDyes[1] = { id: 0, stack: 0, prefix: 0 };
    src.hideMisc = 0b0000_0001; // bit 0 true, bit 1 false
    src.v324Flag = true;
    src.extraAccessory = true;

    const dst = createDefaultPlayer('LegacyDst', 102, 'relogic');
    dst.inventory[1] = { id: -19, stack: 1, prefix: 0 }; // unselected legacy item must survive
    dst.crFlag = false;
    dst.creativeUnlocks = [{ k: 'Same', v: 3 }, { k: 'Changed', v: 1 }];
    dst.buffs[0] = { type: 1, time: 500 }; // identical
    dst.buffs[1] = { type: 2, time: 100 }; // differs
    dst.spawns = [{ wid: 1, sx: 10, sy: 20, sname: 'SameWorld' }]; // identical
    dst.hideVisual1 = 0b0000_0010; // slot 0 false, slot 1 true
    dst.hideMisc = 0b0000_0010; // bit 0 false, bit 1 true
    dst.v324Flag = false;

    const source = extractPartialSourceFromPlayer(src, 'relogic');
    expect(PERMANENT_UNLOCK_TOTAL).toBe(11);
    expect(countPermanentUnlocks(source.payloads.permanent)).toBe(1);

    const res = applyPartialImport(
      dst,
      source,
      {
        appearance: 'overwrite',
        inventory: 'merge-prefer',
        loadout1Vanity: 'merge-prefer',
        miscEquips: 'merge-prefer',
        research: 'merge-prefer',
        buffs: 'merge-prefer',
        spawns: 'merge-prefer',
        permanent: 'overwrite',
      },
      102,
      'relogic'
    );

    // Negative IDs preserved (remapped incoming & untouched target)
    expect(res.player.inventory[0].id).toBe(-15);
    expect(res.player.inventory[1].id).toBe(-19);

    // Per-slot visibility in merge-prefer: slot 0 overwritten, slot 1 preserved
    expect(res.player.hideVisual1 & 0b11).toBe(0b11);
    expect(res.player.hideMisc & 0b11).toBe(0b11);

    // crFlag synced via research module
    expect(res.player.crFlag).toBe(true);

    // Identical entries NOT counted as updated
    expect(res.summary.researchUpdated).toBe(1);
    expect(res.summary.buffsUpdated).toBe(1);
    expect(res.summary.spawnsUpdated).toBe(0);

    // Spawns capped at 200 and terminator ignored
    expect(res.player.spawns).toHaveLength(200);
    expect(res.player.spawns.some((s) => s.sx === -1)).toBe(false);

    // v324Flag still copied even though excluded from UI total
    expect(res.player.v324Flag).toBe(true);

    // overwriteModules counts appearance + permanent
    expect(res.summary.overwriteModules).toBe(2);
  });

  it('clamps malformed preset values so serializePlr never throws RangeError or wraps Int32', () => {
    const raw = JSON.stringify({
      format: PARTIAL_PRESET_FORMAT,
      schemaVersion: PARTIAL_PRESET_SCHEMA_VERSION,
      source: { name: 'BadPreset', version: 329, edition: 'relogic' },
      modules: {
        stats: {
          playTime: '999999999999999999999999999999',
          anglerQuestsFinished: 1,
          taxMoney: 0,
          golferScore: 0,
          bartender: 0,
          pveDeaths: 0,
          pvpDeaths: 0,
          dead: false,
          respawnTimer: 0,
        },
        creativePowers: {
          powers: [
            { type: 'bool', val: true },                // missing id -> must be skipped
            { id: null, type: 'bool', val: true },      // non-number -> skipped
            { id: -5, type: 'bool', val: true },        // negative -> skipped
            { id: 70000, type: 'bool', val: true },     // > 65535 -> skipped
            { id: 11, type: 'bool', val: true },        // valid
            { id: 14, type: 'float', val: 2.5 },        // valid
          ],
        },
        inventory: {
          items: [{ id: 1, stack: 1e12, prefix: 0 }],
        },
        vitals: {
          statLife: 999,
          statLifeMax: 400,
          statMana: 500,
          statManaMax: 200,
        },
        research: {
          unlocks: [
            { k: 'DirtBlock', v: 1 },
            { k: 'DirtBlock', v: 50 },
            { k: 'StoneBlock', v: 10 },
          ],
        },
      },
    });

    const parsed = parsePlayerPartialPreset(raw);
    expect(parsed.payloads.stats?.playTime).toBe((1n << 63n) - 1n);
    expect(parsed.payloads.creativePowers?.powers).toEqual([
      { id: 11, type: 'bool', val: true },
      { id: 14, type: 'float', val: 2.5 },
    ]);
    expect(parsed.payloads.inventory?.items[0].stack).toBe(2_147_483_647);
    expect(parsed.payloads.vitals).toEqual({
      statLife: 400,
      statLifeMax: 400,
      statMana: 200,
      statManaMax: 200,
    });
    expect(parsed.payloads.research?.unlocks).toEqual([
      { k: 'DirtBlock', v: 50 },
      { k: 'StoneBlock', v: 10 },
    ]);

    const dst = createDefaultPlayer('SafeDst', 329, 'relogic');
    const { player: merged } = applyPartialImport(
      dst,
      parsed,
      {
        stats: 'overwrite',
        creativePowers: 'overwrite',
        inventory: 'overwrite',
        vitals: 'overwrite',
        research: 'overwrite',
      },
      329,
      'relogic'
    );
    // Must serialize cleanly without RangeError
    expect(() => serializePlr(merged, 329, 'relogic')).not.toThrow();
  });

  it('prunes unsupported modules when extracting from older .plr versions', () => {
    const p194 = createDefaultPlayer('Old1353', 194, 'relogic');
    const src194 = extractPartialSourceFromPlayer(p194, 'relogic');
    expect(src194.availableModules).toContain('miscEquips');
    expect(src194.availableModules).toContain('bank3');
    expect(src194.availableModules).toContain('loadout1Gear');
    expect(src194.availableModules).not.toContain('bank4');
    expect(src194.availableModules).not.toContain('research');
    expect(src194.availableModules).not.toContain('creativePowers');
    expect(src194.availableModules).not.toContain('loadout2Gear');
    expect(src194.availableModules).not.toContain('loadout3Vanity');

    const p102 = createDefaultPlayer('Old1241', 102, 'relogic');
    const src102 = extractPartialSourceFromPlayer(p102, 'relogic');
    expect(isModuleSupportedInVersion('stats', 102)).toBe(true);
    expect(src102.availableModules).toContain('appearance');
    expect(src102.availableModules).toContain('vitals');
    expect(src102.availableModules).toContain('loadout1Gear');
    expect(src102.availableModules).toContain('inventory');
    expect(src102.availableModules).toContain('bank');
    expect(src102.availableModules).toContain('bank2');
    expect(src102.availableModules).toContain('buffs');
    expect(src102.availableModules).toContain('spawns');
    expect(src102.availableModules).toContain('stats');
    expect(src102.availableModules).not.toContain('preferences');
    expect(src102.availableModules).not.toContain('permanent');
    expect(src102.availableModules).not.toContain('miscEquips');
    expect(src102.availableModules).not.toContain('bank3');
    expect(src102.availableModules).not.toContain('bank4');
    expect(src102.availableModules).not.toContain('research');
    expect(src102.availableModules).not.toContain('creativePowers');
    expect(src102.availableModules).not.toContain('loadout2Gear');
    expect(src102.availableModules).not.toContain('loadout3Vanity');
  });

  it('preserves newer target sub-fields when overwriting from older .plr sources or presets', () => {
    const src194 = createDefaultPlayer('Old1353', 194, 'relogic');
    src194.hair = 5;
    src194.extraAccessory = true;
    src194.finishedDD2 = true;
    // Defaults on v194 are false/0 for newer fields (should NOT overwrite target)
    src194.unlockedBiomeTorches = false;
    src194.aegisCrystal = false;
    src194.ambrosia = false;
    src194.superCart = 0;
    src194.hideInfo = Array(13).fill(true);
    src194.builderAcc = [0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 0];
    src194.voidVaultByte = 0;
    src194.hbLocked = false;
    src194.anglerQuestsFinished = 15;
    src194.playTime = 36000_000_000n;
    src194.pveDeaths = 0;
    src194.pvpDeaths = 0;
    src194.golferScore = 0;
    src194.voiceVariant = 0;
    src194.voicePitch = 0;

    const src248 = createDefaultPlayer('Old1436', 248, 'relogic');
    src248.crFlag = false;
    src248.creativeUnlocks = [{ k: 'Torch', v: 100 }];

    const dst = createDefaultPlayer('Modern329', 329, 'relogic');
    dst.hair = 1;
    dst.voiceVariant = 2;
    dst.voicePitch = 0.4;
    dst.extraAccessory = false;
    dst.finishedDD2 = false;
    dst.unlockedBiomeTorches = true;
    dst.aegisCrystal = true;
    dst.ambrosia = true;
    dst.superCart = 0b11;
    dst.hideInfo = Array(13).fill(false);
    dst.builderAcc = [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 3, 2];
    dst.voidVaultByte = 1;
    dst.hbLocked = true;
    dst.anglerQuestsFinished = 99;
    dst.playTime = 100n;
    dst.pveDeaths = 7;
    dst.pvpDeaths = 3;
    dst.golferScore = 2000;
    dst.crFlag = true;

    const parsed194 = extractPartialSourceFromPlayer(src194, 'relogic');
    const parsed248 = extractPartialSourceFromPlayer(src248, 'relogic');

    // Verify JSON preset round-trip preserves partial sub-fields
    const json194 = buildPartialPresetJson(
      src194,
      ['appearance', 'permanent', 'preferences', 'stats'],
      'relogic',
      194
    );
    const reparsed194 = parsePlayerPartialPreset(json194);
    expect(reparsed194.payloads.permanent?.aegisCrystal).toBeUndefined();
    expect(reparsed194.payloads.preferences?.builderAcc).toHaveLength(10);
    expect(reparsed194.payloads.preferences?.voidVaultByte).toBeUndefined();
    expect(reparsed194.payloads.stats?.pveDeaths).toBeUndefined();
    expect(reparsed194.payloads.appearance?.voiceVariant).toBeUndefined();

    // Direct .plr overwrite import
    const { player: merged1 } = applyPartialImport(
      dst,
      parsed194,
      {
        appearance: 'overwrite',
        permanent: 'overwrite',
        preferences: 'overwrite',
        stats: 'overwrite',
      },
      329,
      'relogic'
    );
    const { player: merged2 } = applyPartialImport(
      merged1,
      parsed248,
      { research: 'overwrite' },
      329,
      'relogic'
    );

    // Older supported fields DID overwrite
    expect(merged2.hair).toBe(5);
    expect(merged2.extraAccessory).toBe(true);
    expect(merged2.finishedDD2).toBe(true);
    expect(merged2.hideInfo[0]).toBe(true);
    expect(merged2.builderAcc.slice(0, 10)).toEqual([0, 1, 0, 1, 0, 1, 0, 1, 0, 1]);
    expect(merged2.anglerQuestsFinished).toBe(15);
    expect(merged2.playTime).toBe(36000_000_000n);
    expect(merged2.creativeUnlocks).toEqual([{ k: 'Torch', v: 100 }]);

    // Newer absent fields on target were PRESERVED
    expect(merged2.voiceVariant).toBe(2);
    expect(merged2.voicePitch).toBe(0.4);
    expect(merged2.unlockedBiomeTorches).toBe(true);
    expect(merged2.aegisCrystal).toBe(true);
    expect(merged2.ambrosia).toBe(true);
    expect(merged2.superCart).toBe(0b11);
    expect(merged2.builderAcc[10]).toBe(3);
    expect(merged2.builderAcc[11]).toBe(2);
    expect(merged2.voidVaultByte).toBe(1);
    expect(merged2.hbLocked).toBe(true);
    expect(merged2.pveDeaths).toBe(7);
    expect(merged2.pvpDeaths).toBe(3);
    expect(merged2.golferScore).toBe(2000);
    expect(merged2.crFlag).toBe(true);

    // v102 stats preset omits playTime cleanly
    const p102 = createDefaultPlayer('Old1241', 102, 'relogic');
    const json102 = buildPartialPresetJson(p102, ['stats'], 'relogic', 102);
    const parsed102 = parsePlayerPartialPreset(json102);
    expect(parsed102.payloads.stats?.playTime).toBeUndefined();
    const res102 = applyPartialImport(dst, parsed102, { stats: 'overwrite' }, 329, 'relogic');
    expect(res102.player.playTime).toBe(100n);
  });
});
