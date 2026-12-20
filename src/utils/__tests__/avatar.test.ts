import { describe, expect, it } from 'vitest';
import { createDefaultPlayer } from '@/core/plr';
import {
  AVATAR_HEIGHT,
  AVATAR_WIDTH,
  buildDrawSet,
  collectDrawData,
  type ArmorDataFile,
  type DyesDataFile,
} from '../avatar';
import armorDataJson from '../../../public/data/armor-data.json';
import dyesDataJson from '../../../public/data/dyes.json';

const armorData = armorDataJson as unknown as ArmorDataFile;
const dyesData = dyesDataJson as unknown as DyesDataFile;

describe('avatar outfit & accessory layering', () => {
  it('applies robe/dress rules (Princess Dress 865) vs non-robe outfits (Kimono 2278)', () => {
    const princess = createDefaultPlayer('Princess', 329);
    princess.skinVariant = 4;
    princess.armor[11] = { id: 865, stack: 1, prefix: 0 };
    princess.armor[12] = { id: 76, stack: 1, prefix: 0 };
    princess.armor[13] = { id: 54, stack: 1, prefix: 0 };
    princess.dye[1] = { id: 1007, stack: 1, prefix: 0 };
    princess.dye[2] = { id: 1011, stack: 1, prefix: 0 };

    const dressSet = buildDrawSet(princess, { showGear: true, loadoutIndex: 0 }, armorData, dyesData);
    expect(dressSet.wearsRobe).toBe(true);
    expect(dressSet.dyes.cLegs).toEqual(dressSet.dyes.cBody);
    const dressLayers = collectDrawData(dressSet, armorData).map((c) => c.layerName);
    expect(dressLayers).toContain('12_Skin_Legs');
    expect(dressLayers).not.toContain('13_Pants');
    expect(dressLayers).not.toContain('13_Shoes');
    expect(dressLayers.indexOf('14_ShoeAcc')).toBeLessThan(dressLayers.indexOf('13_Leggings'));

    const kimono = createDefaultPlayer('KimonoF', 329);
    kimono.skinVariant = 4;
    kimono.armor[11] = { id: 2278, stack: 1, prefix: 0 };
    kimono.armor[13] = { id: 54, stack: 1, prefix: 0 };
    kimono.dye[1] = { id: 1007, stack: 1, prefix: 0 };

    const kimonoSet = buildDrawSet(kimono, { showGear: true, loadoutIndex: 0 }, armorData, dyesData);
    expect(kimonoSet.slots.legs).toBe(100);
    expect(kimonoSet.wearsRobe).toBe(false);
    expect(kimonoSet.dyes.cLegs).toBeNull();
    const kimonoLayers = collectDrawData(kimonoSet, armorData).map((c) => c.layerName);
    expect(kimonoLayers.indexOf('13_Leggings')).toBeLessThan(kimonoLayers.indexOf('14_ShoeAcc'));
  });

  it('handles body/leg skin hiding for Ghost Shirt (1753) and Reaper Robe (1820)', () => {
    const ghostBare = createDefaultPlayer('GhostBare', 329);
    ghostBare.armor[11] = { id: 1753, stack: 1, prefix: 0 };
    const bareLayers = collectDrawData(
      buildDrawSet(ghostBare, { showGear: true, loadoutIndex: 0 }, armorData, dyesData),
      armorData
    ).map((c) => c.layerName);
    expect(bareLayers).toContain('12_Skin_Legs');
    expect(bareLayers).not.toContain('13_Leggings');

    const ghostWithPants = createDefaultPlayer('GhostPants', 329);
    ghostWithPants.armor[11] = { id: 1753, stack: 1, prefix: 0 };
    ghostWithPants.armor[12] = { id: 76, stack: 1, prefix: 0 };
    const pantsLayers = collectDrawData(
      buildDrawSet(ghostWithPants, { showGear: true, loadoutIndex: 0 }, armorData, dyesData),
      armorData
    ).map((c) => c.layerName);
    expect(pantsLayers).toContain('13_Leggings');

    const reaper = createDefaultPlayer('Reaper', 329);
    reaper.armor[11] = { id: 1820, stack: 1, prefix: 0 };
    const reaperSet = buildDrawSet(reaper, { showGear: true, loadoutIndex: 0 }, armorData, dyesData);
    expect(reaperSet.hidesTopSkin).toBe(true);
    expect(reaperSet.hidesBottomSkin).toBe(true);
    const reaperLayers = collectDrawData(reaperSet, armorData).map((c) => c.layerName);
    expect(reaperLayers).not.toContain('12_Skin_Torso');
    expect(reaperLayers).not.toContain('12_Skin_Legs');
  });

  it('renders Angel Halo (1987) with visibility toggle and front/back/wing-slot capes', () => {
    const angel = createDefaultPlayer('Angel', 329);
    angel.armor[3] = { id: 1987, stack: 1, prefix: 0 };
    angel.dye[3] = { id: 1007, stack: 1, prefix: 0 };
    const angelSet = buildDrawSet(angel, { showGear: true, loadoutIndex: 0 }, armorData, dyesData);
    expect(angelSet.angelHalo).toBe(true);
    expect(collectDrawData(angelSet, armorData).some((c) => c.layerName === '22_AngelHalo')).toBe(true);

    // 当前生效配装的外观可见性来自 hideVisibleAccessory 位：槽位 3 -> hideVisual1 bit 3
    angel.hideVisual1 |= 1 << 3;
    const hiddenSet = buildDrawSet(angel, { showGear: true, loadoutIndex: 0 }, armorData, dyesData);
    expect(hiddenSet.angelHalo).toBe(false);

    const redCape = createDefaultPlayer('RedCape', 329);
    redCape.armor[3] = { id: 2286, stack: 1, prefix: 0 };
    const redLayers = collectDrawData(
      buildDrawSet(redCape, { showGear: true, loadoutIndex: 0 }, armorData, dyesData),
      armorData
    ).map((c) => c.layerName);
    expect(redLayers).toContain('10_BackAcc');
    expect(redLayers).toContain('32_FrontAcc');

    const nebula = createDefaultPlayer('Nebula', 329);
    nebula.armor[3] = { id: 3470, stack: 1, prefix: 0 };
    expect(
      collectDrawData(
        buildDrawSet(nebula, { showGear: true, loadoutIndex: 0 }, armorData, dyesData),
        armorData
      ).map((c) => c.layerName)
    ).toContain('09_Wings');

    const plague = createDefaultPlayer('Plague', 329);
    plague.armor[11] = { id: 5046, stack: 1, prefix: 0 };
    const plagueLayers = collectDrawData(
      buildDrawSet(plague, { showGear: true, loadoutIndex: 0 }, armorData, dyesData),
      armorData
    ).map((c) => c.layerName);
    expect(plagueLayers).toContain('10_BackAcc');
    expect(plagueLayers).toContain('32_FrontAcc');
  });

  it('emits GlowMasks, uncropped wide wings/balloons within 80x80, composite gloves, and beards', () => {
    const p = createDefaultPlayer('Stardust', 329);
    p.armor[10] = { id: 3381, stack: 1, prefix: 0 }; // Stardust Helmet
    p.armor[11] = { id: 3382, stack: 1, prefix: 0 }; // Stardust Plate
    p.armor[12] = { id: 3383, stack: 1, prefix: 0 }; // Stardust Leggings
    p.armor[13] = { id: 3471, stack: 1, prefix: 0 }; // Stardust Wings
    p.armor[14] = { id: 3251, stack: 1, prefix: 0 }; // Honey Balloon
    p.armor[15] = { id: 5126, stack: 1, prefix: 0 }; // Hand of Creation (composite gloves)
    p.armor[16] = { id: 2501, stack: 1, prefix: 0 }; // Ginger Beard

    const drawSet = buildDrawSet(p, { showGear: true, loadoutIndex: 0 }, armorData, dyesData);
    const cmds = collectDrawData(drawSet, armorData);
    const layers = cmds.map((c) => c.layerName);

    expect(layers).toContain('21_Helmet_Glow');
    expect(layers).toContain('17_TorsoArmor_Glow');
    expect(layers).toContain('13_Leggings_Glow');
    expect(layers).toContain('09_Wings');
    expect(layers).toContain('11_Balloons');
    expect(layers).toContain('29_OnhandAcc');
    expect(layers).toContain('18_OffhandAcc');
    expect(layers).toContain('21_Beard');

    for (const cmd of cmds.filter((c) => c.textureKey === 'wide')) {
      const dx = cmd.destOffset?.x ?? 0;
      const dy = cmd.destOffset?.y ?? 0;
      expect(dx).toBeGreaterThanOrEqual(0);
      expect(dy).toBeGreaterThanOrEqual(0);
      expect(dx + cmd.srcRect.w).toBeLessThanOrEqual(AVATAR_WIDTH);
      expect(dy + cmd.srcRect.h).toBeLessThanOrEqual(AVATAR_HEIGHT);
    }
  });

  it('reads current accessory visibility from hideVisual1/hideVisual2 and inactive visibility from loadout.hide', () => {
    const p = createDefaultPlayer('HiddenBits', 329);
    p.armor[3] = { id: 1987, stack: 1, prefix: 0 }; // Angel Halo (slot 3)
    p.armor[8] = { id: 3470, stack: 1, prefix: 0 }; // Nebula Wings (slot 8)
    // 当前配装 loadout.hide 可能是陈旧数据，不应覆盖 hideVisibleAccessory 位
    p.loadouts[0].hide[3] = true;
    p.hideVisual1 = 1 << 3; // 隐藏槽位 3；hideVisual1 位序 = armor 槽位下标
    p.hideVisual2 = 0;

    let ds = buildDrawSet(p, { showGear: true, loadoutIndex: 0 }, armorData, dyesData);
    expect(ds.angelHalo).toBe(false);
    expect(ds.slots.wings).toBeGreaterThan(0);

    p.hideVisual1 = 0;
    p.hideVisual2 = 1; // hideVisual2 bit 0 -> 隐藏槽位 8
    ds = buildDrawSet(p, { showGear: true, loadoutIndex: 0 }, armorData, dyesData);
    expect(ds.angelHalo).toBe(true);
    expect(ds.slots.wings).toBe(0);

    p.hideVisual2 = 0;
    ds = buildDrawSet(p, { showGear: true, loadoutIndex: 0 }, armorData, dyesData);
    expect(ds.angelHalo).toBe(true);
    expect(ds.slots.wings).toBeGreaterThan(0);

    // 未生效配装以自身 loadout.hide 为准
    p.loadouts[1].armor[3] = { id: 1987, stack: 1, prefix: 0 };
    p.loadouts[1].armor[8] = { id: 3470, stack: 1, prefix: 0 };
    p.loadouts[1].hide[8] = true;
    ds = buildDrawSet(p, { showGear: true, loadoutIndex: 1 }, armorData, dyesData);
    expect(ds.angelHalo).toBe(true);
    expect(ds.slots.wings).toBe(0);
  });

  it('resolves rich DyeShaderMeta across basic, noise, prismatic, invert, and reflective dyes', () => {
    const p = createDefaultPlayer('Dyes', 329);
    p.armor[10] = { id: 3381, stack: 1, prefix: 0 };
    p.armor[11] = { id: 3382, stack: 1, prefix: 0 };
    p.armor[12] = { id: 3383, stack: 1, prefix: 0 };
    p.armor[13] = { id: 3471, stack: 1, prefix: 0 };
    p.armor[14] = { id: 3251, stack: 1, prefix: 0 };
    p.dye[0] = { id: 1007, stack: 1, prefix: 0 }; // Red Dye
    p.dye[1] = { id: 3039, stack: 1, prefix: 0 }; // Twilight Dye
    p.dye[2] = { id: 4778, stack: 1, prefix: 0 }; // Prismatic Dye
    p.dye[3] = { id: 2872, stack: 1, prefix: 0 }; // Negative Dye
    p.dye[4] = { id: 3027, stack: 1, prefix: 0 }; // Reflective Gold Dye

    const drawSet = buildDrawSet(p, { showGear: true, loadoutIndex: 0 }, armorData, dyesData);
    expect(drawSet.dyes.cHead).toMatchObject({ pass: 'ArmorColored' });
    expect(drawSet.dyes.cBody).toMatchObject({ pass: 'ArmorTwilight', img: 'noise' });
    expect(drawSet.dyes.cLegs).toMatchObject({ pass: 'ArmorHallowBoss', img: 'prismatic' });
    expect(drawSet.dyes.cWings).toMatchObject({ pass: 'ArmorInvert' });
    expect(drawSet.dyes.cBalloon).toMatchObject({ pass: 'ArmorReflectiveColor' });
  });
});
