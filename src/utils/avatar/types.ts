import type { ColorData } from '@/core/plr';
import type { DyeShaderMeta } from '../dyeShader';

/** 逻辑画布尺寸：容纳完整翅膀、气球、披风与宽头盔，不再裁剪 */
export const AVATAR_WIDTH = 80;
export const AVATAR_HEIGHT = 80;
/** 40x56 人物原点在 80x80 画布内的偏移 */
export const PLAYER_OX = 22;
export const PLAYER_OY = 14;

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

export interface PreparedAvatar {
  commands: DrawCommand[];
  assets: AvatarAssets;
  animated: boolean;
  drawFrame: (targetCanvas: HTMLCanvasElement, time?: number, light?: number) => void;
}
