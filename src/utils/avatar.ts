import type { PlayerData, ColorData } from '@/core/plr';
import { isArmorSlotHidden } from '@/core/plr';
import { ATLAS_VERSION } from './sprite';
import {
  drawDyedSprite,
  dyeSuppressesAdditiveGlow,
  isAnimatedDyePass,
  type DyeAuxTextures,
  type DyeDrawFrame,
  type DyeShaderMeta,
} from './dyeShader';

/** 逻辑画布尺寸：容纳完整翅膀、气球、披风与宽头盔，不再裁剪 */
export const AVATAR_WIDTH = 80;
export const AVATAR_HEIGHT = 80;
/** 40x56 人物原点在 80x80 画布内的偏移 */
export const PLAYER_OX = 22;
export const PLAYER_OY = 14;

/** 头像图集缓存号 */
const AVATAR_ASSET_REV = '2';

/** [ax, ay, w, h, rx, ry] */
export type WideRectTuple = [number, number, number, number, number, number];

export interface ArmorDataSets {
  head?: {
    frontToBack?: Record<string, number>;
    useSkinColor?: number[];
    hidesHead?: number[];
    drawFaceMaskUnderHead?: number[];
    preventFaceFlower?: number[];
    preventFaceMask?: number[];
    preventBeard?: number[];
    useAltFaceHead?: number[];
    tallHats?: number[];
  };
  body?: {
    includedCapeBack?: Record<string, number>;
    includedCapeBackFemale?: Record<string, number>;
    includedCapeFront?: Record<string, number>;
    includeCapeFrontAndBack?: Record<string, { back: number; front: number }>;
    hidesShouldersAsCoat?: number[];
    disableHandAcc?: number[];
    disableBeltAcc?: number[];
    hidesTopSkin?: number[];
    hidesBottomSkin?: number[];
  };
  legs?: {
    hidesBottomSkin?: number[];
    pantsOverrideLegs?: number[];
  };
  back?: {
    backpack?: number[];
    tail?: number[];
    cape?: number[];
  };
  front?: {
    drawsInNeck?: number[];
    dontDrawIfScarfOrCape?: number[];
    cape?: number[];
    hidesCompositeShoulders?: number[];
  };
  shoe?: {
    maleToFemale?: Record<string, number>;
  };
  neck?: {
    isScarf?: number[];
  };
  face?: {
    preventHair?: number[];
    overrideHelmet?: number[];
    underHair?: number[];
    mask?: number[];
    flower?: number[];
    head?: number[];
    altFaceHead?: Record<string, number>;
  };
  balloon?: {
    front?: number[];
    usesTorsoFraming?: number[];
  };
  beard?: {
    useHairColor?: number[];
  };
  waist?: {
    isBelt?: number[];
    usesTorsoFraming?: number[];
  };
}

export interface SetMatchData {
  bodyToLeg?: Record<
    string,
    { male: number; female: number; wearsRobe: boolean; onlyWhenBareLegs?: boolean }
  >;
  legGender?: Record<string, { male?: number; female?: number }>;
  headGender?: Record<string, { male?: number; female?: number }>;
}

export interface WideSpritesData {
  wings?: Record<string, Array<{ rect: WideRectTuple; color: [number, number, number, number]; isGlow?: boolean }>>;
  balloons?: Record<string, { rect: WideRectTuple; front: boolean; torso: boolean }>;
  heads?: Record<string, WideRectTuple>;
  legs?: Record<string, WideRectTuple>;
  shields?: Record<string, WideRectTuple>;
}

export interface GlowData {
  head?: Record<string, { rect: WideRectTuple; color: [number, number, number, number] }>;
  legs?: Record<string, { rect: WideRectTuple; color: [number, number, number, number] }>;
  back?: Record<string, Array<{ rect: WideRectTuple; color: [number, number, number, number] }>>;
  body?: Record<
    string,
    {
      male?: WideRectTuple;
      female?: WideRectTuple;
      arm?: {
        front?: WideRectTuple;
        back?: WideRectTuple;
        mfs?: WideRectTuple;
        mbs?: WideRectTuple;
        ffs?: WideRectTuple;
        fbs?: WideRectTuple;
      };
      color: [number, number, number, number];
      armColor?: [number, number, number, number];
    }
  >;
}

export interface ArmorDataFile {
  items: Record<string, { head?: number; body?: number; leg?: number }>;
  heads: Record<string, [number, number]>;
  legs: Record<string, [number, number]>;
  bodies: Record<
    string,
    {
      male: [number, number];
      female: [number, number];
      maleParts?: { frontShoulder: [number, number]; backShoulder: [number, number] };
      femaleParts?: { frontShoulder: [number, number]; backShoulder: [number, number] };
      frontArm?: [number, number];
      backArm?: [number, number];
    }
  >;
  variants: Record<string, Record<string, [number, number]>>;
  /** arm-framed variants of the same skin/clothes parts (cells (2,0) and (2,2) of the 9x4 grid) */
  variantArms?: Record<
    string,
    Record<string, { front: [number, number]; back: [number, number] }>
  >;
  fullHairHeads: number[];
  hatHairHeads: number[];
  hideHairHeads?: number[];
  hairCount: number;
  slotWidth: number;
  slotHeight: number;
  accItems?: Record<string, Record<string, number>>;
  accCoords?: Record<string, Record<string, [number, number]>>;
  sets?: ArmorDataSets;
  setMatch?: SetMatchData;
  wideSprites?: WideSpritesData;
  glow?: GlowData;
}

/**
 * Global lighting multiplier (clamped to 1.0 maximum).
 * 1.0 represents standard outdoor daylight.
 */
export const DEFAULT_LIGHT = 1;

export type DyesDataFile = Record<string, DyeShaderMeta>;

export interface DrawRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface DrawPoint {
  x: number;
  y: number;
}

export interface SettledSlots {
  head: number;
  body: number;
  legs: number;
  wings: number;
  shoe: number;
  back: number;
  backpack: number;
  tail: number;
  front: number;
  waist: number;
  neck: number;
  face: number;
  faceMask: number;
  faceFlower: number;
  faceHead: number;
  beard: number;
  handon: number;
  handoff: number;
  shield: number;
  balloon: number;
  balloonFront: number;
}

export interface SettledDyes {
  cHead: DyeShaderMeta | null;
  cBody: DyeShaderMeta | null;
  cLegs: DyeShaderMeta | null;
  cWings: DyeShaderMeta | null;
  cShoe: DyeShaderMeta | null;
  cBack: DyeShaderMeta | null;
  cBackpack: DyeShaderMeta | null;
  cTail: DyeShaderMeta | null;
  cFront: DyeShaderMeta | null;
  cWaist: DyeShaderMeta | null;
  cNeck: DyeShaderMeta | null;
  cFace: DyeShaderMeta | null;
  cFaceMask: DyeShaderMeta | null;
  cFaceFlower: DyeShaderMeta | null;
  cFaceHead: DyeShaderMeta | null;
  cBeard: DyeShaderMeta | null;
  cAngelHalo: DyeShaderMeta | null;
  cHandOn: DyeShaderMeta | null;
  cHandOff: DyeShaderMeta | null;
  cShield: DyeShaderMeta | null;
  cBalloon: DyeShaderMeta | null;
  cBalloonFront: DyeShaderMeta | null;
}

export interface PlayerDrawSet {
  skinVar: number;
  isMale: boolean;

  // Colors
  colorSkin: ColorData;
  colorHair: ColorData;
  colorEyes: ColorData;
  colorShirt: ColorData;
  colorUnderShirt: ColorData;
  colorPants: ColorData;
  colorShoes: ColorData;

  // Hair & Headgear
  hair: number;
  fullHair: boolean;
  hatHair: boolean;
  showHair: boolean;

  // Occlusion & Composite flags
  hidesTopSkin: boolean;
  hidesBottomSkin: boolean;
  wearsRobe: boolean;
  angelHalo: boolean;
  missingHand: boolean;
  missingArm: boolean;

  // Composite Frames (standing frame 0)
  compTorsoFrame: DrawRect;
  compFrontArmFrame: DrawRect;
  compBackArmFrame: DrawRect;
  compFrontShoulderFrame: DrawRect;
  compBackShoulderFrame: DrawRect;

  // Settled slots and dyes
  slots: SettledSlots;
  dyes: SettledDyes;
}

export type TextureKey = 'base' | 'hairs' | 'hairsAlt' | 'armor' | 'accessories' | 'wide';

export interface DrawCommand {
  layerName: string;
  textureKey: TextureKey;
  srcRect: DrawRect;
  destOffset?: DrawPoint;
  origin?: DrawPoint;
  tintColor?: ColorData;
  dye?: DyeShaderMeta | null;
  alpha?: number;
  glowColor?: [number, number, number, number];
  fullBright?: boolean;
}

export interface RenderOptions {
  showGear?: boolean;
  loadoutIndex?: number;
  /** set false to draw the raw sprites without any dye (useful to check geometry) */
  applyDyes?: boolean;
  /**
   * Flat multiplier for non-emissive layers, standing in for world light
   * (1.0 = full outdoor daylight; GlowMask layers ignore world darkness).
   */
  light?: number;
  /** 可选动画时间相位（秒），未提供时沿用静态默认时刻 */
  time?: number;
}

export interface AvatarAssets {
  base: HTMLImageElement;
  hairs: HTMLImageElement;
  hairsAlt: HTMLImageElement;
  armor: HTMLImageElement;
  accessories: HTMLImageElement;
  wide: HTMLImageElement;
  dyeNoise: HTMLImageElement | null;
  dyePrismatic: HTMLImageElement | null;
  armorData: ArmorDataFile;
  dyesData: DyesDataFile;
}

let armorDataCache: ArmorDataFile | null = null;
let dyesDataCache: DyesDataFile | null = null;
let baseImgCache: HTMLImageElement | null = null;
let hairsImgCache: HTMLImageElement | null = null;
let hairsAltImgCache: HTMLImageElement | null = null;
let armorImgCache: HTMLImageElement | null = null;
let accImgCache: HTMLImageElement | null = null;
let wideImgCache: HTMLImageElement | null = null;
let dyeNoiseCache: HTMLImageElement | null = null;
let dyePrismaticCache: HTMLImageElement | null = null;
let loadPromise: Promise<void> | null = null;

function getBasePrefix(): string {
  const base = import.meta.env.BASE_URL || './';
  return base.endsWith('/') ? base : `${base}/`;
}

const assetUrl = (p: string) => `${getBasePrefix()}${p}?v=${ATLAS_VERSION}-${AVATAR_ASSET_REV}`;

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load image: ${url}`));
    img.src = url;
  });
}

function loadOptionalImage(url: string): Promise<HTMLImageElement | null> {
  return loadImage(url).catch(() => null);
}

export async function initAvatarAssets(): Promise<AvatarAssets> {
  if (
    baseImgCache &&
    hairsImgCache &&
    hairsAltImgCache &&
    armorImgCache &&
    accImgCache &&
    wideImgCache &&
    armorDataCache &&
    dyesDataCache
  ) {
    return {
      base: baseImgCache,
      hairs: hairsImgCache,
      hairsAlt: hairsAltImgCache,
      armor: armorImgCache,
      accessories: accImgCache,
      wide: wideImgCache,
      dyeNoise: dyeNoiseCache,
      dyePrismatic: dyePrismaticCache,
      armorData: armorDataCache,
      dyesData: dyesDataCache,
    };
  }

  if (!loadPromise) {
    loadPromise = (async () => {
      const [armorRes, dyesRes] = await Promise.all([
        fetch(assetUrl('data/armor-data.json')),
        fetch(assetUrl('data/dyes.json')),
      ]);
      if (!armorRes.ok) throw new Error(`HTTP ${armorRes.status} fetching armor-data.json`);
      armorDataCache = (await armorRes.json()) as ArmorDataFile;

      if (dyesRes.ok) {
        dyesDataCache = (await dyesRes.json()) as DyesDataFile;
      } else {
        dyesDataCache = {};
      }

      const [bImg, hImg, haImg, aImg, accImg, wImg, nImg, pImg] = await Promise.all([
        loadImage(assetUrl('atlas/player_base.png')),
        loadImage(assetUrl('atlas/player_hairs.png')),
        loadImage(assetUrl('atlas/player_hairs_alt.png')),
        loadImage(assetUrl('atlas/armor.png')),
        loadImage(assetUrl('atlas/accessories.png')),
        loadImage(assetUrl('atlas/avatar_wide.png')),
        loadOptionalImage(assetUrl('atlas/dye_noise.png')),
        loadOptionalImage(assetUrl('atlas/dye_prismatic.png')),
      ]);

      baseImgCache = bImg;
      hairsImgCache = hImg;
      hairsAltImgCache = haImg;
      armorImgCache = aImg;
      accImgCache = accImg;
      wideImgCache = wImg;
      dyeNoiseCache = nImg;
      dyePrismaticCache = pImg;
    })();
  }

  await loadPromise;
  return {
    base: baseImgCache!,
    hairs: hairsImgCache!,
    hairsAlt: hairsAltImgCache!,
    armor: armorImgCache!,
    accessories: accImgCache!,
    wide: wideImgCache!,
    dyeNoise: dyeNoiseCache,
    dyePrismatic: dyePrismaticCache,
    armorData: armorDataCache!,
    dyesData: dyesDataCache!,
  };
}

let tempCanvas: HTMLCanvasElement | null = null;
let tempCtx: CanvasRenderingContext2D | null = null;

function getTempContext(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  if (!tempCanvas) {
    tempCanvas = document.createElement('canvas');
  }
  if (tempCanvas.width !== w || tempCanvas.height !== h) {
    tempCanvas.width = w;
    tempCanvas.height = h;
  }
  if (!tempCtx) {
    tempCtx = tempCanvas.getContext('2d', { willReadFrequently: true })!;
  }
  return { canvas: tempCanvas, ctx: tempCtx };
}

function drawTintedPart(
  targetCtx: CanvasRenderingContext2D,
  srcImg: HTMLImageElement,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  color: ColorData | undefined,
  dx = 0,
  dy = 0
) {
  if (!color || (color.r === 255 && color.g === 255 && color.b === 255)) {
    targetCtx.drawImage(srcImg, sx, sy, sw, sh, dx, dy, sw, sh);
    return;
  }
  const { canvas, ctx } = getTempContext(sw, sh);
  ctx.clearRect(0, 0, sw, sh);
  ctx.drawImage(srcImg, sx, sy, sw, sh, 0, 0, sw, sh);

  const imgData = ctx.getImageData(0, 0, sw, sh);
  const d = imgData.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] > 0) {
      d[i] = (d[i] * color.r) / 255;
      d[i + 1] = (d[i + 1] * color.g) / 255;
      d[i + 2] = (d[i + 2] * color.b) / 255;
    }
  }
  ctx.putImageData(imgData, 0, 0);
  targetCtx.drawImage(canvas, dx, dy);
}

function hasId(list: number[] | undefined, id: number): boolean {
  return Boolean(list && list.includes(id));
}

function scaleTint(color: ColorData | undefined, light: number): ColorData | undefined {
  if (light >= 1) return color;
  if (!color) {
    const v = Math.max(0, Math.min(255, Math.round(255 * light)));
    return { r: v, g: v, b: v };
  }
  return {
    r: Math.max(0, Math.min(255, Math.round(color.r * light))),
    g: Math.max(0, Math.min(255, Math.round(color.g * light))),
    b: Math.max(0, Math.min(255, Math.round(color.b * light))),
  };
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

/**
 * Stage 3: executeDrawCommands(commands, targetCtx, assets)
 * Renders flat DrawCommand queue with WebGL2 Terraria dye shaders & emissive GlowMask passes.
 */
function executeDrawCommands(
  commands: DrawCommand[],
  targetCtx: CanvasRenderingContext2D,
  assets: AvatarAssets,
  shift: DrawPoint = { x: 0, y: 0 },
  light = DEFAULT_LIGHT,
  time?: number
): void {
  const aux: DyeAuxTextures = {
    noise: assets.dyeNoise,
    prismatic: assets.dyePrismatic,
  };

  for (const cmd of commands) {
    const img = assets[cmd.textureKey];
    if (!img) continue;

    const sx = cmd.srcRect.x;
    const sy = cmd.srcRect.y;
    const sw = cmd.srcRect.w;
    const sh = cmd.srcRect.h;
    const dx = (cmd.destOffset?.x ?? 0) + shift.x;
    const dy = (cmd.destOffset?.y ?? 0) + shift.y;

    const prevAlpha = targetCtx.globalAlpha;
    const prevComp = targetCtx.globalCompositeOperation;
    const worldLight = cmd.fullBright ? 1 : light;
    const frame: DyeDrawFrame = {
      frameOffsetX: (cmd.destOffset?.x ?? 0) - PLAYER_OX,
      frameOffsetY: (cmd.destOffset?.y ?? 0) - PLAYER_OY,
      frameW: 40,
      frameH: 56,
    };

    const drawSingle = (alphaMul: number, comp: GlobalCompositeOperation, colorMul?: ColorData) => {
      targetCtx.globalAlpha = prevAlpha * (cmd.alpha ?? 1) * alphaMul;
      targetCtx.globalCompositeOperation = comp;
      const effectiveTint = scaleTint(colorMul ?? cmd.tintColor, worldLight);

      if (cmd.dye) {
        drawDyedSprite(targetCtx, img, sx, sy, sw, sh, dx, dy, cmd.dye, aux, effectiveTint, frame, time);
      } else if (effectiveTint) {
        drawTintedPart(targetCtx, img, sx, sy, sw, sh, effectiveTint, dx, dy);
      } else {
        targetCtx.drawImage(img, sx, sy, sw, sh, dx, dy, sw, sh);
      }
    };

    if (cmd.glowColor) {
      const [gr, gg, gb, ga] = cmd.glowColor;
      const glowTint: ColorData = { r: gr, g: gg, b: gb };
      if (ga === 0) {
        // XNA 中 `mul r0, r0, v0.w` 对纯加法 GlowMask (v0.a = 0) 会清零输出，抑制 2D lighter 过曝
        if (!cmd.dye || !dyeSuppressesAdditiveGlow(cmd.dye)) {
          drawSingle(1, 'lighter', glowTint);
        }
      } else if (ga < 255) {
        drawSingle(ga / 255, 'source-over', glowTint);
        if (Math.max(gr, gg, gb) > ga) {
          drawSingle(((255 - ga) / 255) * 0.55, 'lighter', glowTint);
        }
      } else {
        drawSingle(1, 'source-over', glowTint);
      }
    } else {
      drawSingle(1, 'source-over');
    }

    targetCtx.globalAlpha = prevAlpha;
    targetCtx.globalCompositeOperation = prevComp;
  }
}

function hasAnimatedDyes(commands: DrawCommand[]): boolean {
  return commands.some((cmd) => isAnimatedDyePass(cmd.dye?.pass));
}

function computeCanvasShift(targetCanvas: HTMLCanvasElement): DrawPoint {
  return targetCanvas.width < AVATAR_WIDTH || targetCanvas.height < AVATAR_HEIGHT
    ? {
        x: Math.floor((targetCanvas.width - 40) / 2) - PLAYER_OX,
        y: Math.floor((targetCanvas.height - 56) / 2) - PLAYER_OY,
      }
    : {
        x: Math.floor((targetCanvas.width - AVATAR_WIDTH) / 2),
        y: Math.floor((targetCanvas.height - AVATAR_HEIGHT) / 2),
      };
}

export interface PreparedAvatar {
  commands: DrawCommand[];
  assets: AvatarAssets;
  animated: boolean;
  drawFrame: (targetCanvas: HTMLCanvasElement, time?: number, light?: number) => void;
}

/**
 * 预处理角色渲染队列（供详情页/卡片复用，避免动画循环中重复计算装备与图层队列）
 */
export async function prepareCharacterAvatar(
  player: PlayerData,
  options: RenderOptions = {}
): Promise<PreparedAvatar> {
  const assets = await initAvatarAssets();
  const drawSet = buildDrawSet(player, options, assets.armorData, assets.dyesData);
  if (options.applyDyes === false) {
    for (const k of Object.keys(drawSet.dyes) as (keyof typeof drawSet.dyes)[]) drawSet.dyes[k] = null;
  }
  const commands = collectDrawData(drawSet, assets.armorData);
  const defaultLight = options.light ?? DEFAULT_LIGHT;

  return {
    commands,
    assets,
    animated: hasAnimatedDyes(commands),
    drawFrame(targetCanvas: HTMLCanvasElement, time?: number, light = defaultLight) {
      const ctx = targetCanvas.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, targetCanvas.width, targetCanvas.height);
      executeDrawCommands(commands, ctx, assets, computeCanvasShift(targetCanvas), light, time);
    },
  };
}

/**
 * 为含动态染料的角色画布启动节流动画循环，页面隐藏或离开视口时自动暂停。
 * 返回用于停止并清理监听器的函数。
 */
export function startAvatarAnimationLoop(
  canvas: HTMLCanvasElement,
  prepared: PreparedAvatar,
  options: { fps?: number; light?: number } = {}
): () => void {
  if (!prepared.animated || typeof window === 'undefined' || typeof requestAnimationFrame === 'undefined') {
    return () => {};
  }

  const minInterval = 1000 / Math.max(1, options.fps ?? 20);
  const startPerf = performance.now();
  let lastDraw = -Infinity;
  let rafId = 0;
  let stopped = false;
  let inView = true;

  const scheduleNext = () => {
    if (stopped || !inView || (typeof document !== 'undefined' && document.hidden)) return;
    if (!rafId) {
      rafId = requestAnimationFrame(tick);
    }
  };

  const tick = (now: number) => {
    rafId = 0;
    if (stopped || !inView || (typeof document !== 'undefined' && document.hidden)) return;
    if (now - lastDraw >= minInterval) {
      lastDraw = now;
      const t = 0.65 + (now - startPerf) / 1000;
      prepared.drawFrame(canvas, t, options.light);
    }
    scheduleNext();
  };

  const onVisibility = () => {
    if (document.hidden) {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    } else {
      scheduleNext();
    }
  };

  let observer: IntersectionObserver | null = null;
  if (typeof IntersectionObserver !== 'undefined') {
    observer = new IntersectionObserver((entries) => {
      inView = entries.some((e) => e.isIntersecting);
      if (!inView && rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      } else if (inView) {
        scheduleNext();
      }
    });
    observer.observe(canvas);
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibility);
  }
  scheduleNext();

  return () => {
    stopped = true;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    observer?.disconnect();
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', onVisibility);
    }
  };
}

/**
 * Public high-level renderer entry point
 */
export async function drawCharacterAvatar(
  targetCanvas: HTMLCanvasElement,
  player: PlayerData | null | undefined,
  options: RenderOptions = {}
): Promise<void> {
  const ctx = targetCanvas.getContext('2d');
  if (!ctx) return;

  ctx.clearRect(0, 0, targetCanvas.width, targetCanvas.height);
  if (!player) return;

  const prepared = await prepareCharacterAvatar(player, options);
  prepared.drawFrame(targetCanvas, options.time, options.light);
}
