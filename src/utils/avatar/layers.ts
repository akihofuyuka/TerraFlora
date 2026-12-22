import type { ColorData, PlayerData } from '@/core/plr';
import { isArmorSlotHidden } from '@/core/plr';
import type { DyeShaderMeta } from '../dyeShader';
import {
  PLAYER_OX,
  PLAYER_OY,
  type ArmorDataFile,
  type DrawCommand,
  type DrawPoint,
  type DrawRect,
  type DyesDataFile,
  type PlayerDrawSet,
  type RenderOptions,
  type SettledDyes,
  type SettledSlots,
  type WideRectTuple,
} from './types';

function hasId(list: number[] | undefined, id: number): boolean {
  return Boolean(list && list.includes(id));
}

/**
 * Stage 1: buildDrawSet(playerData)
 * Pure data calculation settling equipment/vanity slots, occlusion flags, and composite frames.
 */
export function buildDrawSet(
  player: PlayerData,
  options: RenderOptions,
  armorData: ArmorDataFile,
  dyesData: DyesDataFile
): PlayerDrawSet {
  const showGear = options.showGear ?? true;
  const currentLoadoutIdx = player.currentLoadoutIndex ?? 0;
  const loadoutIdx = options.loadoutIndex ?? currentLoadoutIdx;
  const inactiveLoadout = loadoutIdx === currentLoadoutIdx ? undefined : player.loadouts?.[loadoutIdx];
  const armorSlots = inactiveLoadout?.armor ?? player.armor ?? [];
  const dyeSlots = inactiveLoadout?.dye ?? player.dye ?? [];
  const sets = armorData.sets ?? {};
  const setMatch = armorData.setMatch ?? {};

  const skinVar = Math.max(0, Math.min(11, player.skinVariant ?? 0));
  const isMale = [0, 1, 2, 3, 8, 10].includes(skinVar);
  let wearsRobe = false;
  let angelHalo = false;

  const slots: SettledSlots = {
    head: 0,
    body: 0,
    legs: 0,
    wings: 0,
    shoe: 0,
    back: 0,
    backpack: 0,
    tail: 0,
    front: 0,
    waist: 0,
    neck: 0,
    face: 0,
    faceMask: 0,
    faceFlower: 0,
    faceHead: 0,
    beard: 0,
    handon: 0,
    handoff: 0,
    shield: 0,
    balloon: 0,
    balloonFront: 0,
  };

  const dyes: SettledDyes = {
    cHead: null,
    cBody: null,
    cLegs: null,
    cWings: null,
    cShoe: null,
    cBack: null,
    cBackpack: null,
    cTail: null,
    cFront: null,
    cWaist: null,
    cNeck: null,
    cFace: null,
    cFaceMask: null,
    cFaceFlower: null,
    cFaceHead: null,
    cBeard: null,
    cAngelHalo: null,
    cHandOn: null,
    cHandOff: null,
    cShield: null,
    cBalloon: null,
    cBalloonFront: null,
  };

  const resolveDye = (id: number | undefined): DyeShaderMeta | null => {
    if (!id || id <= 0) return null;
    return dyesData[String(id)] ?? null;
  };

  const assignBackSlot = (backId: number, dyeCol: DyeShaderMeta | null) => {
    if (hasId(sets.back?.backpack, backId)) {
      slots.backpack = backId;
      dyes.cBackpack = dyeCol;
    } else if (hasId(sets.back?.tail, backId)) {
      slots.tail = backId;
      dyes.cTail = dyeCol;
    } else {
      slots.back = backId;
      dyes.cBack = dyeCol;
      slots.front = 0;
    }
  };

  const applyAccessory = (itemId: number, dyeCol: DyeShaderMeta | null) => {
    if (itemId === 1987) {
      angelHalo = true;
      dyes.cAngelHalo = dyeCol;
      return;
    }
    const meta = armorData.accItems?.[String(itemId)];
    if (!meta) return;

    if (meta.wings) {
      slots.wings = meta.wings;
      dyes.cWings = dyeCol;
    }
    const shoeId = meta.shoes ?? meta.shoe;
    if (shoeId) {
      slots.shoe = shoeId;
      dyes.cShoe = dyeCol;
    }
    if (meta.back) assignBackSlot(meta.back, dyeCol);
    if (meta.front) {
      slots.front = meta.front;
      dyes.cFront = dyeCol;
    }
    if (meta.waist) {
      slots.waist = meta.waist;
      dyes.cWaist = dyeCol;
    }
    if (meta.neck) {
      slots.neck = meta.neck;
      dyes.cNeck = dyeCol;
    }
    if (meta.face) {
      if (hasId(sets.face?.mask, meta.face)) {
        slots.faceMask = meta.face;
        dyes.cFaceMask = dyeCol;
      } else if (hasId(sets.face?.flower, meta.face)) {
        slots.faceFlower = meta.face;
        dyes.cFaceFlower = dyeCol;
      } else if (hasId(sets.face?.head, meta.face)) {
        slots.faceHead = meta.face;
        dyes.cFaceHead = dyeCol;
      } else {
        slots.face = meta.face;
        dyes.cFace = dyeCol;
      }
    }
    if (meta.beard) {
      slots.beard = meta.beard;
      dyes.cBeard = dyeCol;
    }
    if (meta.handOn) {
      slots.handon = meta.handOn;
      dyes.cHandOn = dyeCol;
    }
    if (meta.handOff) {
      slots.handoff = meta.handOff;
      dyes.cHandOff = dyeCol;
    }
    if (meta.shield) {
      slots.shield = meta.shield;
      dyes.cShield = dyeCol;
    }
    if (meta.balloon) {
      if (hasId(sets.balloon?.front, meta.balloon)) {
        slots.balloonFront = meta.balloon;
        dyes.cBalloonFront = dyeCol;
      } else {
        slots.balloon = meta.balloon;
        dyes.cBalloon = dyeCol;
      }
    }
  };

  if (showGear) {
    // 1. Armor Slots Settlement (Vanity 10..12 overrides Normal 0..2)
    const headItem = armorSlots[10]?.id > 0 ? armorSlots[10] : armorSlots[0]?.id > 0 ? armorSlots[0] : null;
    const bodyItem = armorSlots[11]?.id > 0 ? armorSlots[11] : armorSlots[1]?.id > 0 ? armorSlots[1] : null;
    const legItem = armorSlots[12]?.id > 0 ? armorSlots[12] : armorSlots[2]?.id > 0 ? armorSlots[2] : null;

    slots.head = headItem ? (armorData.items[String(headItem.id)]?.head ?? 0) : 0;
    slots.body = bodyItem ? (armorData.items[String(bodyItem.id)]?.body ?? 0) : 0;
    slots.legs = legItem ? (armorData.items[String(legItem.id)]?.leg ?? 0) : 0;

    dyes.cHead = resolveDye(dyeSlots[0]?.id);
    dyes.cBody = resolveDye(dyeSlots[1]?.id);
    dyes.cLegs = resolveDye(dyeSlots[2]?.id);

    // 2. Visible Accessories Settlement (UpdateVisibleAccessories)
    // 当前生效配装的外观可见性以 hideVisibleAccessory（hideVisual1/2，按 armor 槽位下标存放）为准；
    // 未生效配装沿用其 loadout.hide。
    for (let i = 3; i < 10; i++) {
      const isHidden =
        loadoutIdx === currentLoadoutIdx
          ? isArmorSlotHidden(player.hideVisual1 ?? 0, player.hideVisual2 ?? 0, i)
          : player.loadouts?.[loadoutIdx]?.hide?.[i] === true;

      if (isHidden) continue;
      const item = armorSlots[i];
      if (item && item.id > 0) applyAccessory(item.id, resolveDye(dyeSlots[i]?.id));
    }

    for (let j = 13; j < 20; j++) {
      const item = armorSlots[j];
      if (item && item.id > 0) applyAccessory(item.id, resolveDye(dyeSlots[j - 10]?.id));
    }

    // 3. Data-driven Player.SetMatch & PlayerFrame overrides
    const bodyMatch = slots.body > 0 ? setMatch.bodyToLeg?.[String(slots.body)] : undefined;
    if (bodyMatch && (!bodyMatch.onlyWhenBareLegs || slots.legs <= 0)) {
      const matchedLeg = isMale ? bodyMatch.male : bodyMatch.female;
      if (matchedLeg > 0) {
        slots.legs = matchedLeg;
        wearsRobe = bodyMatch.wearsRobe;
      }
    }

    if (slots.legs > 0) {
      const legMatch = setMatch.legGender?.[String(slots.legs)];
      const swappedLeg = legMatch ? (isMale ? legMatch.male : legMatch.female) : undefined;
      if (swappedLeg !== undefined && swappedLeg > 0) {
        slots.legs = swappedLeg;
      }
    }

    if (slots.head > 0) {
      const headMatch = setMatch.headGender?.[String(slots.head)];
      const swappedHead = headMatch ? (isMale ? headMatch.male : headMatch.female) : undefined;
      if (swappedHead !== undefined && swappedHead > 0) {
        slots.head = swappedHead;
      }
    }

    if (wearsRobe) {
      dyes.cLegs = dyes.cBody;
    }

    if (slots.body === 93) {
      slots.shield = 0;
      slots.handoff = 0;
    }
    if (hasId(sets.body?.disableHandAcc, slots.body)) {
      slots.handon = 0;
      slots.handoff = 0;
    }
    if (hasId(sets.body?.disableBeltAcc, slots.body)) {
      slots.waist = 0;
    }

    if (slots.body > 0) {
      const capeBack = !isMale && sets.body?.includedCapeBackFemale?.[String(slots.body)] !== undefined
        ? sets.body.includedCapeBackFemale[String(slots.body)]
        : sets.body?.includedCapeBack?.[String(slots.body)];
      if (capeBack && capeBack > 0) {
        if (hasId(sets.back?.backpack, capeBack)) {
          slots.backpack = capeBack;
          dyes.cBackpack = dyes.cBody;
        } else if (hasId(sets.back?.tail, capeBack)) {
          slots.tail = capeBack;
          dyes.cTail = dyes.cBody;
        } else if (slots.back <= 0) {
          slots.back = capeBack;
          dyes.cBack = dyes.cBody;
        }
      }

      const capeFront = sets.body?.includedCapeFront?.[String(slots.body)];
      if (capeFront && capeFront > 0 && slots.front <= 0) {
        slots.front = capeFront;
        dyes.cFront = dyes.cBody;
      }

      const both = sets.body?.includeCapeFrontAndBack?.[String(slots.body)];
      if (both && slots.back <= 0 && slots.front <= 0) {
        slots.front = both.front;
        dyes.cFront = dyes.cBody;
        if (hasId(sets.back?.backpack, both.back)) {
          slots.backpack = both.back;
          dyes.cBackpack = dyes.cBody;
        } else if (hasId(sets.back?.tail, both.back)) {
          slots.tail = both.back;
          dyes.cTail = dyes.cBody;
        } else {
          slots.back = both.back;
          dyes.cBack = dyes.cBody;
        }
      }
    }

    if (
      slots.front > 0 &&
      hasId(sets.front?.dontDrawIfScarfOrCape, slots.front) &&
      ((slots.back > 0 && hasId(sets.back?.cape, slots.back)) ||
        (slots.neck > 0 && hasId(sets.neck?.isScarf, slots.neck)))
    ) {
      slots.front = 0;
    }

    if (slots.legs === 67 || slots.legs === 140) {
      slots.shoe = 0;
    }
    if (!isMale && slots.shoe > 0) {
      const femShoe = sets.shoe?.maleToFemale?.[String(slots.shoe)];
      if (femShoe !== undefined && femShoe > 0) {
        slots.shoe = femShoe;
      }
    }

    if (hasId(sets.head?.preventBeard, slots.head)) slots.beard = 0;
    if (hasId(sets.head?.preventFaceFlower, slots.head)) slots.faceFlower = 0;
    if (hasId(sets.head?.preventFaceMask, slots.head)) slots.faceMask = 0;
  }

  const hidesTopSkin = hasId(sets.body?.hidesTopSkin, slots.body);
  const hidesBottomSkin =
    hasId(sets.body?.hidesBottomSkin, slots.body) ||
    hasId(sets.legs?.hidesBottomSkin, slots.legs);

  const preventHairByFace =
    (slots.face > 0 && hasId(sets.face?.preventHair, slots.face)) ||
    (slots.faceHead > 0 && hasId(sets.face?.preventHair, slots.faceHead));
  const fullHair = !preventHairByFace && hasId(armorData.fullHairHeads, slots.head);
  const hatHair = !preventHairByFace && hasId(armorData.hatHairHeads, slots.head);
  const showHair = !preventHairByFace && (slots.head === 0 || fullHair || hatHair);

  const compTorsoFrame: DrawRect = { x: 0, y: isMale ? 0 : 112, w: 40, h: 56 };
  const compFrontShoulderFrame: DrawRect = { x: 0, y: isMale ? 56 : 168, w: 40, h: 56 };
  const compBackShoulderFrame: DrawRect = { x: 40, y: isMale ? 56 : 168, w: 40, h: 56 };
  const compFrontArmFrame: DrawRect = { x: 80, y: 0, w: 40, h: 56 };
  const compBackArmFrame: DrawRect = { x: 80, y: 112, w: 40, h: 56 };

  return {
    skinVar,
    isMale,
    colorSkin: player.skinColor,
    colorHair: player.hairColor,
    colorEyes: player.eyeColor,
    colorShirt: player.shirtColor,
    colorUnderShirt: player.underShirtColor,
    colorPants: player.pantsColor,
    colorShoes: player.shoeColor,
    hair: player.hair ?? 0,
    fullHair,
    hatHair,
    showHair,
    hidesTopSkin,
    hidesBottomSkin,
    wearsRobe,
    angelHalo,
    missingHand: false,
    missingArm: false,
    compTorsoFrame,
    compFrontArmFrame,
    compBackArmFrame,
    compFrontShoulderFrame,
    compBackShoulderFrame,
    slots,
    dyes,
  };
}

/**
 * Stage 2: collectDrawData(drawSet) -> DrawCommand[]
 * Order from bottom to top layers (matching vanilla PlayerDrawLayers).
 */
export function collectDrawData(
  drawSet: PlayerDrawSet,
  armorData: ArmorDataFile
): DrawCommand[] {
  const commands: DrawCommand[] = [];
  const sets = armorData.sets ?? {};
  const wide = armorData.wideSprites;
  const glow = armorData.glow;

  const vLayers = armorData.variants[String(drawSet.skinVar)] || armorData.variants['0'];
  const vArms = (armorData.variantArms?.[String(drawSet.skinVar)] ||
    armorData.variantArms?.['0'] ||
    {}) as Record<string, { front: [number, number]; back: [number, number] }>;

  const stdOffset: DrawPoint = { x: PLAYER_OX, y: PLAYER_OY };
  const toRect = (coords: [number, number]): DrawRect => ({
    x: coords[0] * 40,
    y: coords[1] * 56,
    w: 40,
    h: 56,
  });

  const pushWide = (
    layerName: string,
    tuple: WideRectTuple,
    opts?: {
      dye?: DyeShaderMeta | null;
      tintColor?: ColorData;
      glowColor?: [number, number, number, number];
      fullBright?: boolean;
    }
  ) => {
    const [ax, ay, w, h, rx, ry] = tuple;
    commands.push({
      layerName,
      textureKey: 'wide',
      srcRect: { x: ax, y: ay, w, h },
      destOffset: { x: PLAYER_OX + rx, y: PLAYER_OY + ry },
      ...opts,
    });
  };

  if (drawSet.slots.backpack > 0 && armorData.accCoords?.back?.[String(drawSet.slots.backpack)]) {
    commands.push({
      layerName: '08_Backpacks',
      textureKey: 'accessories',
      srcRect: toRect(armorData.accCoords.back[String(drawSet.slots.backpack)]),
      destOffset: stdOffset,
      dye: drawSet.dyes.cBackpack,
    });
  }

  if (drawSet.slots.tail > 0 && armorData.accCoords?.back?.[String(drawSet.slots.tail)]) {
    commands.push({
      layerName: '08_1_Tails',
      textureKey: 'accessories',
      srcRect: toRect(armorData.accCoords.back[String(drawSet.slots.tail)]),
      destOffset: stdOffset,
      dye: drawSet.dyes.cTail,
    });
  }

  // 09_Wings (uncropped wide sprites + flame/glow layers)
  if (drawSet.slots.wings > 0) {
    const wingLayers = wide?.wings?.[String(drawSet.slots.wings)];
    if (wingLayers?.length) {
      wingLayers.forEach((lyr, idx) => {
        pushWide(idx === 0 ? '09_Wings' : '09_Wings_Glow', lyr.rect, {
          dye: drawSet.dyes.cWings,
          glowColor: lyr.isGlow || lyr.color[3] < 255 ? lyr.color : undefined,
          fullBright: Boolean(lyr.isGlow),
        });
      });
    } else if (armorData.accCoords?.wings?.[String(drawSet.slots.wings)]) {
      commands.push({
        layerName: '09_Wings',
        textureKey: 'accessories',
        srcRect: toRect(armorData.accCoords.wings[String(drawSet.slots.wings)]),
        destOffset: stdOffset,
        dye: drawSet.dyes.cWings,
      });
    }
  }

  if (drawSet.slots.back > 0 && armorData.accCoords?.back?.[String(drawSet.slots.back)]) {
    commands.push({
      layerName: '10_BackAcc',
      textureKey: 'accessories',
      srcRect: toRect(armorData.accCoords.back[String(drawSet.slots.back)]),
      destOffset: stdOffset,
      dye: drawSet.dyes.cBack,
    });
    const bGlow = glow?.back?.[String(drawSet.slots.back)];
    if (bGlow) {
      for (const g of bGlow) {
        pushWide('10_BackAcc_Glow', g.rect, {
          dye: drawSet.dyes.cBack,
          glowColor: g.color,
          fullBright: true,
        });
      }
    }
  }

  // 10_BackHead: Multi-layer headwear back pieces (ArmorIDs.Head.Sets.FrontToBackID)
  const backHeadId = sets.head?.frontToBack?.[String(drawSet.slots.head)];
  if (backHeadId && backHeadId > 0 && armorData.heads[String(backHeadId)]) {
    const bCoords = armorData.heads[String(backHeadId)];
    commands.push({
      layerName: '10_BackHead',
      textureKey: 'armor',
      srcRect: { x: bCoords[0] * 40, y: bCoords[1] * 56, w: 40, h: 52 },
      destOffset: stdOffset,
      dye: drawSet.dyes.cHead,
    });
  }

  // 11_Balloons (uncropped wide sprites)
  if (drawSet.slots.balloon > 0) {
    const bw = wide?.balloons?.[String(drawSet.slots.balloon)];
    if (bw) {
      pushWide('11_Balloons', bw.rect, { dye: drawSet.dyes.cBalloon });
    } else if (armorData.accCoords?.balloon?.[String(drawSet.slots.balloon)]) {
      commands.push({
        layerName: '11_Balloons',
        textureKey: 'accessories',
        srcRect: toRect(armorData.accCoords.balloon[String(drawSet.slots.balloon)]),
        destOffset: stdOffset,
        dye: drawSet.dyes.cBalloon,
      });
    }
  }

  // ---------- 12_Skin ----------
  const shoeOverridesLegs = drawSet.slots.shoe === 15;
  const pantsOverrideLegs = !shoeOverridesLegs && hasId(sets.legs?.pantsOverrideLegs, drawSet.slots.legs);
  const isBottomOverridden = shoeOverridesLegs || pantsOverrideLegs;

  if (!drawSet.hidesTopSkin && vLayers.torsoSkin) {
    commands.push({
      layerName: '12_Skin_Torso',
      textureKey: 'base',
      srcRect: toRect(vLayers.torsoSkin),
      destOffset: stdOffset,
      tintColor: drawSet.colorSkin,
    });
  }
  if (!drawSet.hidesBottomSkin && !isBottomOverridden && vLayers.legSkin) {
    commands.push({
      layerName: '12_Skin_Legs',
      textureKey: 'base',
      srcRect: toRect(vLayers.legSkin),
      destOffset: stdOffset,
      tintColor: drawSet.colorSkin,
    });
  }

  // ---------- 12_SkinComposite_BackArm ----------
  const pushArm = (partKey: string, frame: 'front' | 'back', layer: string, tint?: ColorData, dye?: DyeShaderMeta | null) => {
    const c = vArms[partKey]?.[frame];
    if (!c) return;
    commands.push({
      layerName: layer,
      textureKey: 'base',
      srcRect: toRect(c),
      destOffset: stdOffset,
      ...(dye ? { dye } : tint ? { tintColor: tint } : {}),
    });
  };

  const bodyGlow = drawSet.slots.body > 0 ? glow?.body?.[String(drawSet.slots.body)] : undefined;
  const hideShouldersForFront =
    drawSet.slots.front > 0 && hasId(sets.front?.hidesCompositeShoulders, drawSet.slots.front);

  if (drawSet.slots.body === 0) {
    pushArm('armSkin', 'back', '12_BackArm_Skin', drawSet.colorSkin);
    pushArm('hands', 'back', '12_BackArm_Hands', drawSet.colorSkin);
    pushArm('armUndershirt', 'back', '12_BackArm_UnderShirt', drawSet.colorUnderShirt);
    pushArm('armShirt', 'back', '12_BackArm_Shirt', drawSet.colorShirt);
  } else {
    const b = armorData.bodies[String(drawSet.slots.body)];
    const parts = drawSet.isMale ? b?.maleParts : b?.femaleParts;
    pushArm('armSkin', 'back', '12_BackArm_Skin', drawSet.colorSkin);
    pushArm('hands', 'back', '12_BackArm_Hands', drawSet.colorSkin);
    if (!hideShouldersForFront && parts?.backShoulder) {
      commands.push({
        layerName: '12_BackShoulder',
        textureKey: 'armor',
        srcRect: toRect(parts.backShoulder),
        destOffset: stdOffset,
        dye: drawSet.dyes.cBody,
      });
      const bsGlow = drawSet.isMale ? bodyGlow?.arm?.mbs : bodyGlow?.arm?.fbs;
      if (bsGlow) {
        pushWide('12_BackShoulder_Glow', bsGlow, {
          dye: drawSet.dyes.cBody,
          glowColor: bodyGlow!.armColor ?? bodyGlow!.color,
          fullBright: true,
        });
      }
    }
    if (b?.backArm) {
      commands.push({
        layerName: '12_BackArm_Armor',
        textureKey: 'armor',
        srcRect: toRect(b.backArm),
        destOffset: stdOffset,
        dye: drawSet.dyes.cBody,
      });
      if (bodyGlow?.arm?.back) {
        pushWide('12_BackArm_Glow', bodyGlow.arm.back, {
          dye: drawSet.dyes.cBody,
          glowColor: bodyGlow.armColor ?? bodyGlow.color,
          fullBright: true,
        });
      }
    }
  }

  // 12_1_BalloonFronts
  if (drawSet.slots.balloonFront > 0) {
    const bw = wide?.balloons?.[String(drawSet.slots.balloonFront)];
    if (bw) {
      pushWide('12_1_BalloonFronts', bw.rect, { dye: drawSet.dyes.cBalloonFront });
    }
  }

  const pushLegLayer = () => {
    if (drawSet.slots.legs === 169) return;
    if (drawSet.slots.legs > 0 && (wide?.legs?.[String(drawSet.slots.legs)] || armorData.legs[String(drawSet.slots.legs)])) {
      if (!shoeOverridesLegs || drawSet.wearsRobe) {
        const wLeg = wide?.legs?.[String(drawSet.slots.legs)];
        if (wLeg) {
          pushWide('13_Leggings', wLeg, { dye: drawSet.dyes.cLegs });
        } else {
          commands.push({
            layerName: '13_Leggings',
            textureKey: 'armor',
            srcRect: toRect(armorData.legs[String(drawSet.slots.legs)]),
            destOffset: stdOffset,
            dye: drawSet.dyes.cLegs,
          });
        }
        const lgGlow = glow?.legs?.[String(drawSet.slots.legs)];
        if (lgGlow) {
          pushWide('13_Leggings_Glow', lgGlow.rect, {
            dye: drawSet.dyes.cLegs,
            glowColor: lgGlow.color,
            fullBright: true,
          });
        }
      }
    } else if (!shoeOverridesLegs) {
      if (vLayers.pants) {
        commands.push({
          layerName: '13_Pants',
          textureKey: 'base',
          srcRect: toRect(vLayers.pants),
          destOffset: stdOffset,
          tintColor: drawSet.colorPants,
        });
      }
      if (vLayers.shoes) {
        commands.push({
          layerName: '13_Shoes',
          textureKey: 'base',
          srcRect: toRect(vLayers.shoes),
          destOffset: stdOffset,
          tintColor: drawSet.colorShoes,
        });
      }
    }
  };

  const pushShoeLayer = () => {
    if (!pantsOverrideLegs && drawSet.slots.shoe > 0 && armorData.accCoords?.shoes?.[String(drawSet.slots.shoe)]) {
      commands.push({
        layerName: '14_ShoeAcc',
        textureKey: 'accessories',
        srcRect: toRect(armorData.accCoords.shoes[String(drawSet.slots.shoe)]),
        destOffset: stdOffset,
        dye: drawSet.dyes.cShoe,
      });
    }
  };

  if (drawSet.wearsRobe && drawSet.slots.body !== 166) {
    pushShoeLayer();
    pushLegLayer();
  } else {
    pushLegLayer();
    pushShoeLayer();
  }

  // Layer 17: Torso
  if (drawSet.slots.body > 0 && armorData.bodies[String(drawSet.slots.body)]) {
    const bEntry = armorData.bodies[String(drawSet.slots.body)];
    const coords = drawSet.isMale ? bEntry.male : bEntry.female;
    commands.push({
      layerName: '17_TorsoArmor',
      textureKey: 'armor',
      srcRect: toRect(coords),
      destOffset: stdOffset,
      dye: drawSet.dyes.cBody,
    });
    const bgTuple = drawSet.isMale ? bodyGlow?.male : bodyGlow?.female;
    if (bgTuple) {
      pushWide('17_TorsoArmor_Glow', bgTuple, {
        dye: drawSet.dyes.cBody,
        glowColor: bodyGlow!.color,
        fullBright: true,
      });
    }
  } else if (!drawSet.hidesTopSkin) {
    if (vLayers.undershirt) {
      commands.push({
        layerName: '17_UnderShirt',
        textureKey: 'base',
        srcRect: toRect(vLayers.undershirt),
        destOffset: stdOffset,
        tintColor: drawSet.colorUnderShirt,
      });
    }
    if (vLayers.shirt) {
      commands.push({
        layerName: '17_Shirt',
        textureKey: 'base',
        srcRect: toRect(vLayers.shirt),
        destOffset: stdOffset,
        tintColor: drawSet.colorShirt,
      });
    }
    if (vLayers.hands) {
      commands.push({
        layerName: '17_Hands',
        textureKey: 'base',
        srcRect: toRect(vLayers.hands),
        destOffset: stdOffset,
        tintColor: drawSet.colorSkin,
      });
    }
  }

  // Layer 18: Offhand accessory
  if (drawSet.slots.handoff > 0 && armorData.accCoords?.handOff?.[String(drawSet.slots.handoff)]) {
    commands.push({
      layerName: '18_OffhandAcc',
      textureKey: 'accessories',
      srcRect: toRect(armorData.accCoords.handOff[String(drawSet.slots.handoff)]),
      destOffset: stdOffset,
      dye: drawSet.dyes.cHandOff,
    });
  }

  // Layer 19: Waist accessory
  if (drawSet.slots.waist > 0 && armorData.accCoords?.waist?.[String(drawSet.slots.waist)]) {
    commands.push({
      layerName: '19_WaistAcc',
      textureKey: 'accessories',
      srcRect: toRect(armorData.accCoords.waist[String(drawSet.slots.waist)]),
      destOffset: stdOffset,
      dye: drawSet.dyes.cWaist,
    });
  }

  // Layer 20: Neck accessory (+ FrontAcc drawn in neck layer when ArmorIDs.Front.Sets.DrawsInNeckLayerRegardlessOfPlayerFrame)
  const frontInNeck = drawSet.slots.front > 0 && hasId(sets.front?.drawsInNeck, drawSet.slots.front);
  if (drawSet.slots.neck > 0 && armorData.accCoords?.neck?.[String(drawSet.slots.neck)]) {
    commands.push({
      layerName: '20_NeckAcc',
      textureKey: 'accessories',
      srcRect: toRect(armorData.accCoords.neck[String(drawSet.slots.neck)]),
      destOffset: stdOffset,
      dye: drawSet.dyes.cNeck,
    });
  }
  if (frontInNeck && armorData.accCoords?.front?.[String(drawSet.slots.front)]) {
    commands.push({
      layerName: '20_FrontAccInNeck',
      textureKey: 'accessories',
      srcRect: toRect(armorData.accCoords.front[String(drawSet.slots.front)]),
      destOffset: stdOffset,
      dye: drawSet.dyes.cFront,
    });
  }

  // Layer 21: Head (Face skin + Eyes + FaceMaskUnder + Hair + Helmet + Beard)
  const hidesHead = drawSet.slots.head > 0 && hasId(sets.head?.hidesHead, drawSet.slots.head);
  if (!hidesHead) {
    if (vLayers.head) {
      commands.push({
        layerName: '21_FaceSkin',
        textureKey: 'base',
        srcRect: toRect(vLayers.head),
        destOffset: stdOffset,
        tintColor: drawSet.colorSkin,
      });
    }
    if (vLayers.eyeWhites) {
      commands.push({
        layerName: '21_EyeWhites',
        textureKey: 'base',
        srcRect: toRect(vLayers.eyeWhites),
        destOffset: stdOffset,
      });
    }
    if (vLayers.eyes) {
      commands.push({
        layerName: '21_EyesIris',
        textureKey: 'base',
        srcRect: toRect(vLayers.eyes),
        destOffset: stdOffset,
        tintColor: drawSet.colorEyes,
      });
    }
  }

  // FaceMask drawn under head when Head.Sets.DrawFaceMaskUnderHeadLayer
  const faceMaskUnder =
    drawSet.slots.faceMask > 0 &&
    (drawSet.slots.head <= 0 || hasId(sets.head?.drawFaceMaskUnderHead, drawSet.slots.head));
  if (faceMaskUnder && armorData.accCoords?.face?.[String(drawSet.slots.faceMask)]) {
    commands.push({
      layerName: '21_FaceMaskUnder',
      textureKey: 'accessories',
      srcRect: toRect(armorData.accCoords.face[String(drawSet.slots.faceMask)]),
      destOffset: stdOffset,
      dye: drawSet.dyes.cFaceMask,
    });
  }

  // Hair & Helmet resolution
  const safeHair = Math.max(0, Math.min((armorData.hairCount || 228) - 1, drawSet.hair));
  const hairCol = safeHair % 16;
  const hairRow = Math.floor(safeHair / 16);
  const hairRect: DrawRect = { x: hairCol * 40, y: hairRow * 56, w: 40, h: 56 };

  const headId = drawSet.slots.head;
  const wideHead = headId > 0 ? wide?.heads?.[String(headId)] : undefined;
  const headCoords = headId > 0 ? armorData.heads[String(headId)] : undefined;
  const useSkinTint = headId > 0 && hasId(sets.head?.useSkinColor, headId) ? drawSet.colorSkin : undefined;
  const isTallHat = hasId(sets.head?.tallHats, headId);
  const helmetRect: DrawRect | null = headCoords
    ? { x: headCoords[0] * 40, y: headCoords[1] * 56, w: 40, h: isTallHat ? 48 : 52 }
    : null;

  const pushHelmet = () => {
    if (wideHead) {
      pushWide('21_Helmet', wideHead, {
        tintColor: useSkinTint,
        dye: drawSet.dyes.cHead,
      });
    } else if (helmetRect) {
      commands.push({
        layerName: '21_Helmet',
        textureKey: 'armor',
        srcRect: helmetRect,
        destOffset: stdOffset,
        tintColor: useSkinTint,
        dye: drawSet.dyes.cHead,
      });
    }
    const hGlow = headId > 0 ? glow?.head?.[String(headId)] : undefined;
    if (hGlow) {
      pushWide('21_Helmet_Glow', hGlow.rect, {
        dye: drawSet.dyes.cHead,
        glowColor: hGlow.color,
        fullBright: true,
      });
    }
  };

  if (drawSet.hatHair) {
    commands.push({
      layerName: '21_HatHair',
      textureKey: 'hairsAlt',
      srcRect: hairRect,
      destOffset: stdOffset,
      tintColor: drawSet.colorHair,
    });
    if (wideHead || helmetRect) pushHelmet();
  } else if (drawSet.fullHair) {
    commands.push({
      layerName: '21_FullHair',
      textureKey: 'hairs',
      srcRect: hairRect,
      destOffset: stdOffset,
      tintColor: drawSet.colorHair,
    });
    if (wideHead || helmetRect) pushHelmet();
  } else if (wideHead || helmetRect) {
    pushHelmet();
  } else if (drawSet.showHair) {
    commands.push({
      layerName: '21_Hair',
      textureKey: 'hairs',
      srcRect: hairRect,
      destOffset: stdOffset,
      tintColor: drawSet.colorHair,
    });
  }

  // Beard layer
  if (drawSet.slots.beard > 0 && armorData.accCoords?.beard?.[String(drawSet.slots.beard)]) {
    const beardHairTint = hasId(sets.beard?.useHairColor, drawSet.slots.beard)
      ? drawSet.colorHair
      : undefined;
    commands.push({
      layerName: '21_Beard',
      textureKey: 'accessories',
      srcRect: toRect(armorData.accCoords.beard[String(drawSet.slots.beard)]),
      destOffset: stdOffset,
      tintColor: drawSet.dyes.cBeard ? undefined : beardHairTint,
      dye: drawSet.dyes.cBeard,
    });
  }

  // FaceHead (Drawn under/with face accessories)
  if (drawSet.slots.faceHead > 0) {
    const faceId =
      hasId(sets.head?.useAltFaceHead, headId) && sets.face?.altFaceHead?.[String(drawSet.slots.faceHead)]
        ? sets.face.altFaceHead[String(drawSet.slots.faceHead)]
        : drawSet.slots.faceHead;
    if (armorData.accCoords?.face?.[String(faceId)]) {
      commands.push({
        layerName: '21_FaceHeadAcc',
        textureKey: 'accessories',
        srcRect: toRect(armorData.accCoords.face[String(faceId)]),
        destOffset: stdOffset,
        dye: drawSet.dyes.cFaceHead,
      });
    }
  }

  // Layer 22: Face accessories
  if (drawSet.slots.faceMask > 0 && !faceMaskUnder && armorData.accCoords?.face?.[String(drawSet.slots.faceMask)]) {
    commands.push({
      layerName: '22_FaceMaskAcc',
      textureKey: 'accessories',
      srcRect: toRect(armorData.accCoords.face[String(drawSet.slots.faceMask)]),
      destOffset: stdOffset,
      dye: drawSet.dyes.cFaceMask,
    });
  }
  if (drawSet.slots.faceFlower > 0 && armorData.accCoords?.face?.[String(drawSet.slots.faceFlower)]) {
    commands.push({
      layerName: '22_FaceFlowerAcc',
      textureKey: 'accessories',
      srcRect: toRect(armorData.accCoords.face[String(drawSet.slots.faceFlower)]),
      destOffset: stdOffset,
      dye: drawSet.dyes.cFaceFlower,
    });
  }
  if (drawSet.slots.face > 0 && armorData.accCoords?.face?.[String(drawSet.slots.face)]) {
    commands.push({
      layerName: '22_FaceAcc',
      textureKey: 'accessories',
      srcRect: toRect(armorData.accCoords.face[String(drawSet.slots.face)]),
      destOffset: stdOffset,
      dye: drawSet.dyes.cFace,
    });
  }
  if (drawSet.angelHalo && armorData.accCoords?.face?.['7']) {
    commands.push({
      layerName: '22_AngelHalo',
      textureKey: 'accessories',
      srcRect: toRect(armorData.accCoords.face['7']),
      destOffset: stdOffset,
      tintColor: { r: 200, g: 200, b: 200 },
      dye: drawSet.dyes.cAngelHalo,
      alpha: 150 / 255,
      fullBright: true,
    });
  }

  // Layer 25: Shield (prefer uncropped wide shield if present)
  if (drawSet.slots.shield > 0) {
    const wShield = wide?.shields?.[String(drawSet.slots.shield)];
    if (wShield) {
      pushWide('25_Shield', wShield, { dye: drawSet.dyes.cShield });
    } else if (armorData.accCoords?.shield?.[String(drawSet.slots.shield)]) {
      commands.push({
        layerName: '25_Shield',
        textureKey: 'accessories',
        srcRect: toRect(armorData.accCoords.shield[String(drawSet.slots.shield)]),
        destOffset: stdOffset,
        dye: drawSet.dyes.cShield,
      });
    }
  }

  // ---------- 28_ArmOverItem: front shoulder + front arm ----------
  if (drawSet.slots.body > 0) {
    const b = armorData.bodies[String(drawSet.slots.body)];
    const parts = drawSet.isMale ? b?.maleParts : b?.femaleParts;
    pushArm('armSkin', 'front', '28_Arm_Skin', drawSet.colorSkin);
    pushArm('armHand', 'front', '28_Arm_Hand', drawSet.colorSkin);
    if (!hideShouldersForFront && parts?.frontShoulder) {
      commands.push({
        layerName: '28_FrontShoulder',
        textureKey: 'armor',
        srcRect: toRect(parts.frontShoulder),
        destOffset: stdOffset,
        dye: drawSet.dyes.cBody,
      });
      const fsGlow = drawSet.isMale ? bodyGlow?.arm?.mfs : bodyGlow?.arm?.ffs;
      if (fsGlow) {
        pushWide('28_FrontShoulder_Glow', fsGlow, {
          dye: drawSet.dyes.cBody,
          glowColor: bodyGlow!.armColor ?? bodyGlow!.color,
          fullBright: true,
        });
      }
    }
    if (b?.frontArm) {
      commands.push({
        layerName: '28_FrontArm_Armor',
        textureKey: 'armor',
        srcRect: toRect(b.frontArm),
        destOffset: stdOffset,
        dye: drawSet.dyes.cBody,
      });
      if (bodyGlow?.arm?.front) {
        pushWide('28_FrontArm_Glow', bodyGlow.arm.front, {
          dye: drawSet.dyes.cBody,
          glowColor: bodyGlow.armColor ?? bodyGlow.color,
          fullBright: true,
        });
      }
    }
  } else {
    pushArm('armSkin', 'front', '28_Arm_Skin', drawSet.colorSkin);
    pushArm('armUndershirt', 'front', '28_Arm_UnderShirt', drawSet.colorUnderShirt);
    pushArm('armShirt', 'front', '28_Arm_Shirt', drawSet.colorShirt);
  }

  // Layer 29: On-hand accessory
  if (drawSet.slots.handon > 0 && armorData.accCoords?.handOn?.[String(drawSet.slots.handon)]) {
    commands.push({
      layerName: '29_OnhandAcc',
      textureKey: 'accessories',
      srcRect: toRect(armorData.accCoords.handOn[String(drawSet.slots.handon)]),
      destOffset: stdOffset,
      dye: drawSet.dyes.cHandOn,
    });
  }

  // Layer 32: Front accessory
  if (!frontInNeck && drawSet.slots.front > 0 && armorData.accCoords?.front?.[String(drawSet.slots.front)]) {
    commands.push({
      layerName: '32_FrontAcc',
      textureKey: 'accessories',
      srcRect: toRect(armorData.accCoords.front[String(drawSet.slots.front)]),
      destOffset: stdOffset,
      dye: drawSet.dyes.cFront,
    });
  }

  return commands;
}
