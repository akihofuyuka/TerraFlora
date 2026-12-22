import type { ColorData } from '@/core/plr';
import { ATLAS_VERSION } from '../sprite';
import { isAnimatedDyePass } from '../dyeShader';
import type { ArmorDataFile, AvatarAssets, DrawCommand, DyesDataFile } from './types';

/** 头像图集缓存号 */
const AVATAR_ASSET_REV = '2';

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

export function drawTintedPart(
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

export function scaleTint(color: ColorData | undefined, light: number): ColorData | undefined {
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

export function hasAnimatedDyes(commands: DrawCommand[]): boolean {
  return commands.some((cmd) => isAnimatedDyePass(cmd.dye?.pass));
}
