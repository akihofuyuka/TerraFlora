import type { ColorData, PlayerData } from '@/core/plr';
import {
  drawDyedSprite,
  dyeSuppressesAdditiveGlow,
  type DyeAuxTextures,
  type DyeDrawFrame,
} from '../dyeShader';
import {
  AVATAR_HEIGHT,
  AVATAR_WIDTH,
  DEFAULT_LIGHT,
  PLAYER_OX,
  PLAYER_OY,
  type AvatarAssets,
  type DrawCommand,
  type DrawPoint,
  type PreparedAvatar,
  type RenderOptions,
} from './types';
import { drawTintedPart, hasAnimatedDyes, initAvatarAssets, scaleTint } from './dye';
import { buildDrawSet, collectDrawData } from './layers';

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
