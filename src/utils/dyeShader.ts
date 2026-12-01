/**
 * 角色染色 WebGL2 渲染器 — 移植自 Terraria 1.4.6.1 `Content/PixelShader.xnb` (Armor.fx)。
 * 支持越界透明采样、外发光扩边 (`uPad`)、统一 `40×56` 角色坐标系与预乘 Alpha 输出。
 */

interface DyeColor {
  r: number;
  g: number;
  b: number;
  a?: number;
}

export interface DyeShaderMeta {
  pass: string;
  c1: [number, number, number];
  c2?: [number, number, number];
  sat?: number;
  op?: number;
  img?: 'noise' | 'prismatic';
}

export interface DyeAuxTextures {
  noise?: HTMLImageElement | null;
  prismatic?: HTMLImageElement | null;
}

export interface DyeDrawFrame {
  /** 当前图块左上角相对于标准角色 `40×56` 画框左上角的偏移（px） */
  frameOffsetX: number;
  frameOffsetY: number;
  frameW?: number;
  frameH?: number;
}

/**
 * 静态预览所用的固定时间相位（秒），选择能让暮光/七彩/日耀/冥王/凝胶/星尘等
 * 动态着色器停留在最舒展形态的瞬间。
 */
const STATIC_DYE_TIME = 0.65;

/** Terraria `ArmorShaderData` / `ReflectiveArmorShaderData` 默认斜上方向光源 */
const DEFAULT_LIGHT_SOURCE: [number, number, number] = [-0.35, -0.5, 0.78];

/** 需要外扩 7px 透明边距以容纳轮廓外发光/水波/色散/残影的 pass */
const PADDED_PASSES = new Set([
  'ArmorHades',
  'ArmorLoki',
  'ArmorGel',
  'ArmorVoid',
  'ArmorMirage',
  'ArmorPhase',
]);

/** 使用时间相位 uTime 驱动动态光效/流光的着色器 pass */
const ANIMATED_DYE_PASSES = new Set([
  'ArmorLivingRainbow',
  'ArmorLivingOcean',
  'ArmorLivingFlame',
  'ArmorHades',
  'ArmorTwilight',
  'ArmorAcid',
  'ArmorPhase',
  'ArmorSolar',
  'ArmorNebula',
  'ArmorVortex',
  'ArmorStardust',
  'ArmorVoid',
  'ArmorShiftingSands',
  'ArmorShiftingPearlsands',
  'ArmorFog',
  'ArmorHallowBoss',
  'ArmorMirage',
  'ArmorMidnightRainbow',
  'ArmorGel',
  'ArmorFlow',
  'ArmorLoki',
]);

/** 判断指定着色器 pass 是否受时间参数 uTime 驱动动画 */
export function isAnimatedDyePass(pass: string | null | undefined): boolean {
  return Boolean(pass && ANIMATED_DYE_PASSES.has(pass));
}

/**
 * 在 XNA 中 `mul r0, r0, v0.w` 对纯加法 GlowMask (`v0.a = 0`) 会将其归零，
 * 在 2D Canvas 的 `'lighter'` 路径下需主动抑制以避免过曝盖住染料纹理。
 */
const SUPPRESS_ADDITIVE_GLOW_PASSES = new Set([
  'ArmorTwilight',
  'ArmorPhase',
  'ArmorLivingFlame',
  'ArmorLivingOcean',
]);

/** 判断指定染色元信息是否应抑制纯加法 GlowMask (`ga === 0`) */
export function dyeSuppressesAdditiveGlow(dye: DyeShaderMeta | null | undefined): boolean {
  return Boolean(dye && SUPPRESS_ADDITIVE_GLOW_PASSES.has(dye.pass));
}

/** 40 种护甲着色器 pass 的紧凑索引映射（对应 `PixelShader.xnb` 反汇编） */
const PASS_ID_MAP: Record<string, number> = {
  ColorOnly: 1,
  ArmorMartian: 2,
  ArmorColored: 3,
  ArmorColoredAndBlack: 4,
  ArmorColoredAndSilverTrim: 5,
  ArmorBrightnessColored: 6,
  ArmorColoredGradient: 7,
  ArmorColoredAndBlackGradient: 8,
  ArmorBrightnessGradient: 9,
  ArmorColoredRainbow: 10,
  ArmorBrightnessRainbow: 11,
  ArmorLivingRainbow: 12,
  ArmorInvert: 13,
  ArmorLivingOcean: 14,
  ArmorLivingFlame: 15,
  ArmorWisp: 16,
  ArmorHighContrastGlow: 17,
  ArmorReflectiveColor: 18,
  ArmorHades: 19,
  ArmorTwilight: 20,
  ArmorAcid: 21,
  ArmorMushroom: 22,
  ArmorPhase: 23,
  ArmorReflective: 24,
  ArmorSolar: 25,
  ArmorNebula: 26,
  ArmorVortex: 27,
  ArmorStardust: 28,
  ArmorVoid: 29,
  ArmorShiftingSands: 30,
  ArmorShiftingPearlsands: 31,
  ArmorFog: 32,
  ArmorHallowBoss: 33,
  ArmorMirage: 34,
  ArmorMidnightRainbow: 35,
  ArmorColoredAndSilverTrimGradient: 36,
  ArmorPolarized: 37,
  ArmorGel: 38,
  ArmorFlow: 39,
  ArmorLoki: 40,
};

const VERTEX_SHADER_SRC = `#version 300 es
precision highp float;
in vec2 aPos;
out vec2 vUV;
void main() {
  // aPos 范围为 [0, 1]，对应 Canvas2D 左上角为 (0,0) -> WebGL 上下翻转 Y
  vUV = aPos;
  gl_Position = vec4(aPos.x * 2.0 - 1.0, 1.0 - aPos.y * 2.0, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER_SRC = `#version 300 es
precision highp float;

in vec2 vUV;
out vec4 fragColor;

uniform sampler2D uSprite;
uniform sampler2D uAux;

uniform vec2 uTexSize;
uniform vec2 uAuxSize;
uniform vec4 uSrcRect;      // (sx, sy, sw, sh)
uniform vec2 uFrameOffset;  // 图块相对于 40x56 角色框左上角偏移
uniform vec2 uFrameSize;    // 默认 (40, 56)
uniform float uPad;         // 外扩透明边距 (0 或 7)

uniform int uPass;
uniform vec3 uColor;
uniform vec3 uSecondaryColor;
uniform float uSaturation;
uniform float uTime;
uniform vec4 uTint;         // (v0.rgb, v0.a)
uniform vec3 uLightSource;

const float PI = 3.14159265359;
const float TAU = 6.28318530718;

// 按源帧像素坐标采样 uSprite；超出 [0, uSrcRect.zw) 时返回透明零值
vec4 sampleLocal(vec2 localPix) {
  if (
    localPix.x < 0.0 ||
    localPix.y < 0.0 ||
    localPix.x >= uSrcRect.z ||
    localPix.y >= uSrcRect.w
  ) {
    return vec4(0.0);
  }
  vec2 texPix = uSrcRect.xy + localPix;
  // +0.5 采样像素中心；Clamp-to-edge 下确保不漂移出图块
  vec2 uv = texPix / uTexSize;
  return texture(uSprite, uv);
}

// 仅在垂直方向裁剪到源帧（对应 Hades / Loki 的 clamp Y 查询）
vec4 sampleLocalClampY(vec2 localPix) {
  if (
    localPix.x < 0.0 ||
    localPix.x >= uSrcRect.z ||
    localPix.y < 0.0 ||
    localPix.y >= uSrcRect.w
  ) {
    return vec4(0.0);
  }
  return texture(uSprite, (uSrcRect.xy + localPix) / uTexSize);
}

// ArmorGel 用的四向边界钳位采样（留出 1px 边距，对应 PS[43] c6/c7）
vec4 sampleLocalClampedInner(vec2 localPix) {
  vec2 clamped = clamp(
    localPix,
    vec2(1.0),
    max(vec2(1.0), uSrcRect.zw - vec2(1.0))
  );
  return texture(uSprite, (uSrcRect.xy + clamped) / uTexSize);
}

// HLSL ps_2_0 的 frac_signed: (x >= 0 ? fract(x) : -fract(-x)) = x - trunc(x)
vec3 smod3(vec3 x) {
  return x - trunc(x);
}
float smod1(float x) {
  return x - trunc(x);
}

// Terraria 彩虹三角波（对应 ArmorColoredRainbow / ArmorLivingRainbow / Stardust / MidnightRainbow）
vec3 rainbowWave(vec3 phase) {
  return 1.0 - abs(smod3(phase) * 3.0 - 1.0);
}

// Terraria ArmorColored 标准 HSL 染色内核（PS[3]）
vec3 applyArmorColored(vec3 rgb, vec3 dyeColor, float saturation) {
  float cMax = max(rgb.r, max(rgb.g, rgb.b));
  float cMin = min(rgb.r, min(rgb.g, rgb.b));
  float l2 = cMax + cMin;       // 2 * lightness
  float delta = cMax - cMin;

  float invSat = saturation < 1.0 ? 1.0 : (1.0 / max(saturation, 0.0001));
  float c2 = 1.0 - invSat;
  float f = delta * saturation * invSat + c2;

  vec3 low = l2 * dyeColor;
  vec3 high = 1.0 - (1.5 - 0.5 * l2) * (1.0 - dyeColor);
  vec3 target = (l2 <= 1.0) ? low : high;
  return mix(vec3(0.5 * l2), target, f);
}

// Terraria Gradient 水平渐变曲线：smoothstep 后外推 *1.8 - 0.4（PS[8..12]）
float gradientFactor(float x, float w) {
  float s = clamp(x / max(w, 1.0), 0.0, 1.0);
  float sm = s * s * (3.0 - 2.0 * s);
  return sm * 1.8 - 0.4;
}

// 多层自发光光照混合：lerp(v0.rgb, max(v0.rgb, v0.a), k)
vec4 applyLitGlow(vec4 col, vec4 v0, float k) {
  vec3 lit = mix(v0.rgb, max(v0.rgb, vec3(v0.a)), k);
  return vec4(col.rgb * lit, col.a * v0.a);
}

// 法线高度梯度计算（供 Reflective / Solar 使用，步长 2px 匹配 Terraria 2x 网格）
vec3 computeSpriteNormal(vec2 localPix) {
  vec3 l = sampleLocal(localPix + vec2(-2.0, 0.0)).rgb;
  vec3 r = sampleLocal(localPix + vec2( 2.0, 0.0)).rgb;
  vec3 b = sampleLocal(localPix + vec2( 0.0,  2.0)).rgb;
  vec3 t = sampleLocal(localPix + vec2( 0.0, -2.0)).rgb;
  vec3 dX = l - r;
  vec3 dY = t - b;
  float nx = (dX.r + dX.g + dX.b) * (1.0 / 3.0);
  float ny = (dY.r + dY.g + dY.b) * (1.0 / 3.0);
  float nzSq = max(0.0, 1.0 - nx * nx - ny * ny);
  return vec3(nx, ny, sqrt(nzSq));
}

void main() {
  vec2 paddedSize = uSrcRect.zw + vec2(uPad * 2.0);
  // localPix 指向图块内部坐标；外扩区域为负或 >= uSrcRect.zw
  vec2 localPix = vUV * paddedSize - vec2(uPad);
  // 统一角色坐标系（以 40x56 角色框左上角为原点），避免身体部位错位
  vec2 charPix = uFrameOffset + localPix;
  // Terraria 2x 像素网格对齐（对应 preshader 2/W 量化）
  vec2 charPix2 = floor(charPix * 0.5) * 2.0;

  vec4 base = sampleLocal(localPix);
  // 非外扩 pass 在完全透明处直接丢弃
  if (uPad <= 0.0 && base.a <= 0.002) {
    fragColor = vec4(0.0);
    return;
  }

  float lumSum = base.r + base.g + base.b;
  float lum = lumSum * (1.0 / 3.0);
  vec4 v0 = uTint;
  vec2 texAuxSize = max(uAuxSize, vec2(1.0));

  // === PASS 1: ColorOnly ===
  if (uPass == 1) {
    fragColor = vec4(base.a * v0.rgb, base.a * v0.a);
    return;
  }

  // === PASS 2: ArmorMartian ===
  if (uPass == 2) {
    float cMax = max(base.r, max(base.g, base.b));
    float bar = (lumSum - cMax) * v0.a;
    float x = cMax - 0.5 * bar;
    vec3 col = vec3(
      0.5 * bar,
      0.5 * bar + x * 2.0 * base.a,
      0.5 * bar + x * 3.0 * base.a
    );
    vec3 lightMod = 1.0 - (1.0 - v0.rgb) * (1.0 - x);
    fragColor = vec4(col * lightMod, base.a * v0.a);
    return;
  }

  // === PASS 3: ArmorColored ===
  if (uPass == 3) {
    vec3 col = applyArmorColored(base.rgb, uColor, uSaturation);
    fragColor = vec4(col * base.a, base.a) * v0;
    return;
  }

  // === PASS 4: ArmorColoredAndBlack ===
  if (uPass == 4) {
    float cMax = max(base.r, max(base.g, base.b));
    float cMin = min(base.r, min(base.g, base.b));
    float delta = cMax - cMin;
    vec3 col = applyArmorColored(base.rgb, uColor, uSaturation);
    float dark = delta * 0.66 + 0.33;
    fragColor = vec4(col * base.a * dark, base.a) * v0;
    return;
  }

  // === PASS 5: ArmorColoredAndSilverTrim ===
  if (uPass == 5) {
    float cMax = max(base.r, max(base.g, base.b));
    float cMin = min(base.r, min(base.g, base.b));
    float l2 = cMax + cMin;
    float delta = cMax - cMin;
    float invSat = uSaturation < 1.0 ? 1.0 : (1.0 / max(uSaturation, 0.0001));
    float f = delta * uSaturation * invSat + (1.0 - invSat);
    vec3 baseTinted = base.rgb * uColor;
    float silver = 0.5 * l2 * f * base.a * 1.5;
    vec3 col = mix(baseTinted, vec3(silver), f);
    fragColor = min(vec4(col, base.a), vec4(1.0)) * v0;
    return;
  }

  // === PASS 6: ArmorBrightnessColored ===
  if (uPass == 6) {
    fragColor = vec4(lum * uColor * base.a, base.a) * v0;
    return;
  }

  // === PASS 7: ArmorColoredGradient ===
  if (uPass == 7) {
    float t = gradientFactor(localPix.x, uSrcRect.z);
    vec3 gradCol = uColor + t * (uSecondaryColor - uColor);
    vec3 col = applyArmorColored(base.rgb, gradCol, uSaturation);
    fragColor = vec4(col * base.a, base.a) * v0;
    return;
  }

  // === PASS 8: ArmorColoredAndBlackGradient ===
  if (uPass == 8) {
    float cMax = max(base.r, max(base.g, base.b));
    float cMin = min(base.r, min(base.g, base.b));
    float delta = cMax - cMin;
    float t = gradientFactor(localPix.x, uSrcRect.z);
    vec3 gradCol = uColor + t * (uSecondaryColor - uColor);
    vec3 col = applyArmorColored(base.rgb, gradCol, uSaturation);
    float dark = delta * 0.66 + 0.33;
    fragColor = vec4(col * base.a * dark, base.a) * v0;
    return;
  }

  // === PASS 9: ArmorBrightnessGradient ===
  if (uPass == 9) {
    float t = gradientFactor(localPix.x, uSrcRect.z);
    vec3 gradCol = uColor + t * (uSecondaryColor - uColor);
    float halfSum = lumSum * 0.5;
    fragColor = vec4(gradCol * halfSum * base.a, base.a) * v0;
    return;
  }

  // === PASS 10: ArmorColoredRainbow ===
  if (uPass == 10) {
    float t = gradientFactor(localPix.x, uSrcRect.z);
    // sm = s*s*(3-2*s) 对应 PS[11] line 294: sm * 1.8 + (-0.4, 0.266, -0.067)
    float s = clamp(localPix.x / max(uSrcRect.z, 1.0), 0.0, 1.0);
    float sm = s * s * (3.0 - 2.0 * s);
    vec3 phase = sm * 1.8 + vec3(-0.4, 0.266, -0.067);
    vec3 rCol = rainbowWave(phase);
    vec3 col = applyArmorColored(base.rgb, rCol, uSaturation);
    fragColor = vec4(col * base.a, base.a) * v0;
    return;
  }

  // === PASS 11: ArmorBrightnessRainbow ===
  if (uPass == 11) {
    float s = clamp(localPix.x / max(uSrcRect.z, 1.0), 0.0, 1.0);
    float sm = s * s * (3.0 - 2.0 * s);
    vec3 phase = sm * 1.8 + vec3(-0.4, 0.266, -0.067);
    vec3 rCol = rainbowWave(phase);
    fragColor = vec4(rCol * (lumSum * 0.5) * base.a, base.a) * v0;
    return;
  }

  // === PASS 12: ArmorLivingRainbow ===
  if (uPass == 12) {
    float s = clamp(localPix.x / max(uSrcRect.z, 1.0), 0.0, 1.0);
    float sm = s * s * (3.0 - 2.0 * s);
    float shift = sm * 0.4 + uTime * 0.8 + lumSum * 0.15;
    vec3 rCol = rainbowWave(vec3(shift) + vec3(0.0, 0.666, 0.333));
    vec4 outC = min(vec4(rCol * (lumSum * 0.5) * base.a, base.a), vec4(1.0));
    fragColor = applyLitGlow(outC, v0, 0.4);
    return;
  }

  // === PASS 13: ArmorInvert ===
  if (uPass == 13) {
    fragColor = vec4((1.0 - base.rgb) * base.a, base.a) * v0;
    return;
  }

  // === PASS 14: ArmorLivingOcean ===
  if (uPass == 14) {
    float s = clamp(localPix.x / max(uSrcRect.z, 1.0), 0.0, 1.0);
    float sm = s * s * (3.0 - 2.0 * s) - 0.5;
    float p = (sm * lum * 0.5 + uTime * 0.1) * 5.0;
    float ang = (fract(smod1(p) * 0.99949306 + 0.5) * 2.0 - 1.0) * PI;
    float w = -0.2 * sin(ang) + 0.6;
    vec3 ocean = vec3(0.0, 1.0 - 0.9 * w, 1.0);
    fragColor = vec4(ocean * lum * base.a, base.a) * v0.a;
    return;
  }

  // === PASS 15: ArmorLivingFlame ===
  if (uPass == 15) {
    float s = clamp(localPix.x / max(uSrcRect.z, 1.0), 0.0, 1.0);
    float sm = s * s * (3.0 - 2.0 * s);
    float p = sm + lumSum * (2.0 / 3.0) + uTime;
    float ang = (fract(smod1(p) * 0.7957747 + 0.5) * 2.0 - 1.0) * PI;
    float w = 0.5 - 0.5 * sin(ang);
    vec3 vMod = v0.rgb * 0.4 + 0.6;
    vec3 flame = mix(uColor, uSecondaryColor * vMod, w);
    fragColor = vec4(flame * lum, base.a) * v0.a;
    return;
  }

  // === PASS 16: ArmorWisp ===
  if (uPass == 16) {
    float l0 = lum - 0.2;
    float l1 = lum - 0.4;
    vec3 cDiff = uColor - uSecondaryColor;
    vec3 cComp = 1.0 - cDiff;
    vec3 col;
    if (l0 < 0.0) {
      col = uSecondaryColor;
    } else if (l1 < 0.0) {
      col = uSecondaryColor + (l0 * 5.0) * cDiff;
    } else {
      col = uColor + min(l1 * 5.0, 1.0) * cComp;
    }
    vec4 outC = min(vec4(col * base.a, base.a), vec4(1.0));
    fragColor = applyLitGlow(outC, v0, 0.2);
    return;
  }

  // === PASS 17: ArmorHighContrastGlow ===
  if (uPass == 17) {
    float cMax = max(base.r, max(base.g, base.b));
    float cMin = min(base.r, min(base.g, base.b));
    float delta = cMax - cMin;
    vec3 col = applyArmorColored(base.rgb, uColor, uSaturation);
    float dSat = max(0.0, (delta * uSaturation - 0.15) * 2.0);
    float glow = dSat * (1.5 - 0.05 * v0.r) + 0.05 * v0.r;
    vec4 outC = min(vec4(col * glow * base.a, base.a), vec4(1.0));
    fragColor = applyLitGlow(outC, v0, 0.2);
    return;
  }

  // === PASS 18: ArmorReflectiveColor ===
  if (uPass == 18) {
    vec3 n = computeSpriteNormal(localPix);
    float ndl = dot(n, uLightSource);
    float s = clamp((ndl - 0.3) * 1.53846157, 0.0, 1.0);
    float sm = s * s * (3.0 - 2.0 * s);
    float spec = (2.0 * sm) * (2.0 * sm) * base.a;
    vec3 tinted = lum * uColor;
    vec3 col = tinted * 0.5 + tinted * spec;
    fragColor = vec4(col, base.a) * v0;
    return;
  }

  // === PASS 19: ArmorHades ===
  if (uPass == 19) {
    // 使用统一角色坐标系算二维火焰波纹，向上偏移 +2px / +6px 从实体边缘燃出火焰
    vec2 center = uFrameSize * 0.5;
    vec2 rel = charPix - center;
    float sRot = 0.0; // rotation = 0 时 cos=1, sin=0
    vec2 p = rel + center;
    float wx = sin((fract(p.x * 0.15915494 + 0.5) * 2.0 - 1.0) * PI);
    float wy = sin((fract((p.y + uTime * 10.0) * 0.15915494 + 0.5) * 2.0 - 1.0) * PI);

    // angle = pi/2 - 0 => offset1 = (0, +2), offset3 = (0, +6)
    float a1 = sampleLocalClampY(localPix + vec2(0.0, 2.0)).a;
    float a3 = sampleLocalClampY(localPix + vec2(0.0, 6.0)).a;
    float wave = clamp(wx * wy + a1, 0.0, 1.0);
    vec3 flameCol = wave * uColor;
    float diff = max(a1, a3) - lumSum * 1.66666663;

    vec4 flameRGBA = vec4(0.0);
    if (diff >= 0.0) {
      flameRGBA = vec4(flameCol, wave) * diff * (1.0 - 0.1 * base.a) * 1.5;
    }
    vec4 baseRGBA = vec4(lum * uSecondaryColor, 1.0) * base.a;
    vec4 combined = min((baseRGBA + flameRGBA) * 1.4, vec4(1.0));
    fragColor = applyLitGlow(combined, v0, 0.5);
    return;
  }

  // === PASS 20: ArmorTwilight ===
  if (uPass == 20) {
    // 统一角色坐标系对齐全套星空，随时间缓慢漂移星野
    vec2 sc0 = vec2(0.01 + uTime * 0.014, 0.005 + uTime * 0.006);
    vec2 sc1 = vec2(0.002 + uTime * 0.003, 0.001 + uTime * 0.0015);
    vec4 n0 = texture(uAux, charPix / texAuxSize + sc0);
    vec4 n1 = texture(uAux, (charPix / texAuxSize) * 0.125 + sc1);

    float rGate = clamp((n0.r - 0.6) * 5.0, 0.0, 1.0);
    float starR = (rGate * rGate * (3.0 - 2.0 * rGate)) * 20.0 + n1.r * 0.35 + 0.05;

    float gGate = clamp((n0.g - 0.4) * 2.5, 0.0, 1.0);
    float nebG = (gGate * gGate * (3.0 - 2.0 * gGate)) * 0.25;

    float bGate = clamp((n0.b - 0.7) * 5.0, 0.0, 1.0);
    float starB = (bGate * bGate * (3.0 - 2.0 * bGate)) * 2.0;

    vec3 col = starR * uColor + vec3(nebG) + vec3(starB) + lumSum * 0.033333335;
    fragColor = vec4(col * base.a, base.a) * v0.a;
    return;
  }

  // === PASS 21: ArmorAcid ===
  if (uPass == 21) {
    vec2 uv = charPix / max(uFrameSize, vec2(1.0));
    float sqLum = sqrt(max(lum, 0.0));
    vec2 p = vec2(uv.x - 0.5, uv.y + sqLum * 0.1 - 0.5);
    float dist = length(p);
    float ang = dist * 20.0 - sqLum * 5.0 - uTime * 4.0;
    float sAng = smod1(ang * 0.31830996) * PI;
    float ripple = sin(sAng) + 1.5;
    float lumCub = 1.0 - lum * sqLum;
    float modVal = 1.0 - ripple * lumCub;
    vec3 col = sqLum * uColor * modVal;
    vec4 outC = vec4(col * base.a, base.a);
    float alphaCap = v0.a * 2.0 + 0.1;
    outC = min(min(outC, vec4(alphaCap)), vec4(1.0));
    fragColor = applyLitGlow(outC, v0, 0.5);
    return;
  }

  // === PASS 22: ArmorMushroom ===
  if (uPass == 22) {
    float t = lum - 0.3;
    vec3 col = vec3(0.0);
    if (t >= 0.0) {
      float s = clamp(t * 1.66666663, 0.0, 1.0);
      float sm = 1.0 - s * s * (3.0 - 2.0 * s);
      vec3 baseDim = base.rgb * 0.25;
      col = mix(baseDim, uColor * sm, sm);
    }
    vec4 outC = min(vec4(col * base.a, base.a), vec4(1.0));
    fragColor = applyLitGlow(outC, v0, 0.5);
    return;
  }

  // === PASS 23: ArmorPhase ===
  if (uPass == 23) {
    // 主体色：反相饱和着色叠加边暗，保留轮廓内黑色反相通透感
    float cMax = max(base.r, max(base.g, base.b));
    float cMin = min(base.r, min(base.g, base.b));
    float delta = cMax - cMin;
    vec3 col = applyArmorColored(base.rgb, uColor, uSaturation);
    vec3 invCol = (1.0 - col * base.a) * base.a * (delta * 0.66 + 0.33);
    vec4 mainLayer = vec4(invCol, base.a);

    // 相位残影（按 2x 网格对齐，1.2x/1.1x 缩放精灵 + 外扩透明边距采样）
    vec2 center = uSrcRect.zw * 0.5;
    vec2 local2 = floor(localPix * 0.5) * 2.0;
    vec2 noiseUV = vec2(local2.x * 2.0 / texAuxSize.x, (local2.y * 0.1) / texAuxSize.y + uTime * 0.1);
    float n = texture(uAux, noiseUV).r;

    vec2 stretchedLocal = (local2 - center) * vec2(0.83333331, 0.90909094) + center + vec2(0.0, 2.0);
    float phaseA = sampleLocal(stretchedLocal).a;
    float nGate = clamp((n - 0.2) * 1.25, 0.0, 1.0);
    float nMask = nGate * nGate * (3.0 - 2.0 * nGate);
    vec4 echoCol = vec4(uColor * nMask, nMask) * 5.0;
    float edgeDiff = phaseA - lumSum * (1.0 / 3.0);
    vec4 echoLayer = (edgeDiff >= 0.0) ? echoCol * edgeDiff : vec4(0.0);

    fragColor = (mainLayer + echoLayer) * v0.a;
    return;
  }

  // === PASS 24: ArmorReflective ===
  if (uPass == 24) {
    vec3 n = computeSpriteNormal(localPix);
    float ndl = dot(n, uLightSource);
    float s = clamp((ndl - 0.3) * 1.53846157, 0.0, 1.0);
    float sm = s * s * (3.0 - 2.0 * s);
    float spec = (2.0 * sm) * (2.0 * sm) * base.a;
    vec3 col = base.rgb * (0.5 + spec);
    fragColor = vec4(col, base.a) * v0;
    return;
  }

  // === PASS 25: ArmorSolar ===
  if (uPass == 25) {
    vec3 n = computeSpriteNormal(localPix);
    float ndl = dot(n, vec3(-0.05, -0.56, 0.5));
    float s = clamp((ndl - 0.3) * 1.53846157, 0.0, 1.0);
    float sm = s * s * (3.0 - 2.0 * s);
    float specRaw = (2.0 * sm) * (2.0 * sm);
    float tScale = 1.0 + 0.2 * sin(uTime * 3.0);
    float ySpec = specRaw * tScale;
    float wGate = clamp((ySpec - 1.3) * 2.0, 0.0, 1.0);
    float wMask = wGate * wGate * (3.0 - 2.0 * wGate);
    float cGate = clamp(ySpec * 0.76923078, 0.0, 1.0);
    float cMask = cGate * cGate * (3.0 - 2.0 * cGate);

    vec3 glowRGB = mix(mix(uColor, uSecondaryColor, cMask), vec3(1.0), wMask);
    vec4 glowLayer = min(vec4(glowRGB * base.a * ySpec, base.a), vec4(1.0));
    vec4 litGlow = vec4(mix(v0.rgb, max(v0.rgb, vec3(v0.a)), ySpec * 0.3), v0.a);

    vec3 darkBase = base.rgb * 0.5 + lum * uColor * 0.5;
    fragColor = vec4(darkBase, base.a) * v0 + glowLayer * litGlow;
    return;
  }

  // === PASS 26: ArmorNebula ===
  if (uPass == 26) {
    vec2 uv2 = (charPix2 - uFrameOffset) / max(uSrcRect.zw, vec2(1.0));
    vec2 nUV = vec2(uv2.x * 2.0 + lum * (2.0 / texAuxSize.x), (uv2.y + uTime) * 0.1);
    float n = texture(uAux, nUV).r - 0.4;
    vec3 baseCol = mix(base.rgb, uColor * lum, uSaturation);
    vec3 nebula = (n >= 0.0) ? (lum * n * 5.0 * uSecondaryColor) : vec3(0.0);
    fragColor = vec4((baseCol + nebula) * base.a, base.a) * v0;
    return;
  }

  // === PASS 27: ArmorVortex ===
  if (uPass == 27) {
    vec2 center = uFrameSize * 0.5;
    vec2 uv = (charPix2 - center) / max(uSrcRect.zw, vec2(1.0));
    float ang = atan(uv.y, uv.x);
    float dist = length(uv);
    float n = texture(uAux, vec2(ang * 0.1, (dist + uTime) * 0.1)).r;
    float vortex = n * min(dist + 0.1, 1.0) - 0.1;
    vec3 glow = (vortex >= 0.0) ? (vortex * lum * 5.0 * uSecondaryColor) : vec3(0.0);
    vec3 col = uColor * lum + glow;
    fragColor = vec4(col * base.a, base.a) * v0;
    return;
  }

  // === PASS 28: ArmorStardust ===
  if (uPass == 28) {
    vec2 nUV = charPix2 * 0.0078125; // 1/128 -> 2x 平铺噪声
    vec3 n = texture(uAux, nUV).rgb;
    float p = (charPix2.x + charPix2.y) * 0.0078125 + uTime * 0.2;
    vec3 w = rainbowWave(vec3(p) + vec3(0.0, 0.666, 0.333));
    vec3 v = n * w;
    float spark = clamp(dot(v, v) * 0.5 - 0.1, 0.0, 1.0);
    vec3 sparkCol = spark * uSecondaryColor * base.a * 8.0;
    vec3 baseCol = (lumSum * (2.0 / 3.0)) * uColor * base.a;
    fragColor = vec4(baseCol + sparkCol, base.a) * v0;
    return;
  }

  // === PASS 29: ArmorVoid ===
  if (uPass == 29) {
    float dx = sin(uTime * 10.0) * 3.0;
    vec4 s =
      0.25 * sampleLocal(localPix + vec2(dx, 0.0)) +
      0.5  * base +
      0.25 * sampleLocal(localPix - vec2(dx, 0.0));
    vec3 col = (s.rgb + 0.3) * (s.b * 3.0) * 0.35;
    fragColor = vec4(col * v0.rgb, s.a * v0.a);
    return;
  }

  // === PASS 30: ArmorShiftingSands ===
  if (uPass == 30) {
    float yNorm = localPix.y / max(uSrcRect.w, 1.0);
    float waveY = 0.5 + 0.5 * sin(fract((yNorm * 10.0 + uTime * 2.5) * 0.15915494 + 0.5) * TAU - PI);
    float distortX = waveY * 0.04 + lumSum * 0.013333334;
    vec2 nUV = vec2(charPix.x * 2.0 / texAuxSize.x + distortX, charPix.y * 2.0 / texAuxSize.y - uTime * 0.2);
    float n = texture(uAux, nUV).r;

    vec3 sandB = (lumSum * 0.06666667 + 0.8) * uSecondaryColor * v0.rgb;
    float t1 = clamp((lumSum * 0.18333334 + n * 0.3 - 0.3) * 2.5, 0.0, 1.0);
    float sm1 = t1 * t1 * (3.0 - 2.0 * t1);
    vec3 c1Lit = v0.rgb * 0.85 + v0.a * 0.15;
    vec3 col = mix(sandB, uColor * c1Lit, sm1);

    float t2 = clamp((lumSum * 0.13333334 + n - 0.8) * 10.0, 0.0, 1.0);
    float sm2 = t2 * t2 * (3.0 - 2.0 * t2);
    vec3 glare = v0.rgb * 0.7 + v0.a * 0.3;
    fragColor = vec4(mix(col, glare, sm2) * base.a, base.a * v0.a);
    return;
  }

  // === PASS 31: ArmorShiftingPearlsands ===
  if (uPass == 31) {
    float yNorm = localPix.y / max(uSrcRect.w, 1.0);
    float waveY = 0.5 + 0.5 * sin(fract((yNorm * 10.0 + uTime * 2.5) * 0.15915494 + 0.5) * TAU - PI);
    float distortX = waveY * 0.02 + lumSum * 0.013333334;
    vec2 nUV = vec2(charPix.x * 2.0 / texAuxSize.x + distortX, charPix.y * 2.0 / texAuxSize.y - uTime * 0.1);
    float n0 = texture(uAux, nUV).r;
    vec3 n1 = texture(uAux, nUV * 0.8).rgb;

    vec3 sandB = (lumSum * 0.06666667 + 0.8) * uSecondaryColor * v0.rgb;
    float t1 = clamp((lumSum * 0.18333334 + n0 * 0.3 - 0.3) * 2.5, 0.0, 1.0);
    float sm1 = t1 * t1 * (3.0 - 2.0 * t1);
    vec3 c1Lit = v0.rgb * 0.85 + v0.a * 0.15;
    vec3 col = mix(sandB, uColor * c1Lit, sm1);

    float pG = clamp((n1.g - 0.2) * 33.333332, 0.0, 1.0);
    float smPG = pG * pG * (3.0 - 2.0 * pG);
    vec3 pearlCol = mix(vec3(1.0, 0.4, 0.85), vec3(0.4, 1.0, 0.85), smPG) * (0.75 - n1.b * 0.7);
    vec3 pLit = v0.rgb * 0.7 + v0.a * 0.3;

    float t2 = clamp((lumSum * 0.13333334 + n1.r - 0.7) * 10.0, 0.0, 1.0);
    float sm2 = t2 * t2 * (3.0 - 2.0 * t2);
    fragColor = vec4(mix(col, pearlCol * pLit, sm2) * base.a, base.a * v0.a);
    return;
  }

  // === PASS 32: ArmorFog ===
  if (uPass == 32) {
    float yNorm = localPix.y / max(uSrcRect.w, 1.0);
    float waveY = 0.5 + 0.5 * sin(fract((yNorm * 10.0 + uTime * 2.5) * 0.15915494 + 0.5) * TAU - PI);
    float distortY = waveY * 0.004 + lumSum * 0.013333334;
    vec2 nUV = vec2(charPix.x * 1.8 / texAuxSize.x + uTime * 0.04, charPix.y * 1.8 / texAuxSize.y + distortY);
    float n = texture(uAux, nUV).r;

    vec3 mistB = (lumSum * 0.06666667 + 0.8) * uSecondaryColor * v0.rgb;
    float mixN = lumSum * 0.18333334 + n * 0.3;
    float t1 = clamp((mixN - 0.1) * 1.25, 0.0, 1.0);
    float sm1 = t1 * t1 * (3.0 - 2.0 * t1);
    vec3 c1Lit = v0.rgb * 0.85 + v0.a * 0.15;
    vec3 mistCol = mix(mistB, uColor * c1Lit, sm1);

    vec3 baseTint = base.rgb * (v0.rgb * 0.5 + v0.a * 0.5);
    vec3 midCol = mistCol * 0.9 + baseTint * 0.1;

    float t2 = clamp((mixN - 0.2) * 1.6666666, 0.0, 1.0);
    float sm2 = t2 * t2 * (3.0 - 2.0 * t2);
    fragColor = vec4(mix(midCol, baseTint, sm2), base.a * v0.a);
    return;
  }

  // === PASS 33: ArmorHallowBoss (七彩染料 LUT) ===
  if (uPass == 33) {
    float cMax = max(base.r, max(base.g, base.b));
    float cMin = min(base.r, min(base.g, base.b));
    float l = (cMax + cMin) * 0.5 + uTime * 0.5;
    vec3 lut = texture(uAux, vec2(fract(smod1(l)), 0.5)).rgb;
    vec3 col = lut * 0.8 + base.rgb * 0.2;
    fragColor = vec4(col * base.a, base.a) * v0;
    return;
  }

  // === PASS 34: ArmorMirage ===
  if (uPass == 34) {
    float yNorm = localPix.y / max(uSrcRect.w, 1.0);
    float ang = (fract(((yNorm - 0.5) * 30.0 + uTime * 5.0) * 0.15915494 + 0.5) * 2.0 - 1.0) * PI;
    float dx = sin(ang) * 2.0;
    float rCh = sampleLocal(localPix - vec2(dx, 0.0)).r;
    float gCh = base.g;
    float bCh = sampleLocal(localPix + vec2(dx, 0.0)).b;
    vec3 col = vec3(rCh, gCh, bCh);
    fragColor = vec4(col * base.a, base.a) * v0;
    return;
  }

  // === PASS 35: ArmorMidnightRainbow ===
  if (uPass == 35) {
    vec3 l = sampleLocal(localPix + vec2(-2.0, 0.0)).rgb - base.rgb;
    vec3 t = sampleLocal(localPix + vec2(0.0, -2.0)).rgb - base.rgb;
    vec3 b = sampleLocal(localPix + vec2(0.0,  2.0)).rgb - base.rgb;
    vec3 r = sampleLocal(localPix + vec2(2.0,  0.0)).rgb - base.rgb;
    float diff = ((l.r + l.g + l.b) + (t.r + t.g + t.b) + (b.r + b.g + b.b) + (r.r + r.g + r.b)) * (1.0 / 3.0);
    float edge = diff * lum * 4.0;

    float s = clamp(localPix.x / max(uSrcRect.z, 1.0), 0.0, 1.0);
    float sm = s * s * (3.0 - 2.0 * s);
    float shift = sm * 0.4 + uTime * 0.4 + lumSum * 0.06666667;
    vec3 rCol = rainbowWave(vec3(shift) + vec3(0.0, 0.333, 0.666));
    fragColor = vec4(edge * rCol * base.a, base.a) * v0;
    return;
  }

  // === PASS 36: ArmorColoredAndSilverTrimGradient ===
  if (uPass == 36) {
    float cMax = max(base.r, max(base.g, base.b));
    float cMin = min(base.r, min(base.g, base.b));
    float l2 = cMax + cMin;
    float delta = cMax - cMin;
    float invSat = uSaturation < 1.0 ? 1.0 : (1.0 / max(uSaturation, 0.0001));
    float f = delta * uSaturation * invSat + (1.0 - invSat);
    float t = gradientFactor(localPix.x, uSrcRect.z);
    vec3 gradCol = uColor + t * (uSecondaryColor - uColor);
    vec3 baseTinted = base.rgb * gradCol;
    float silver = 0.5 * l2 * f * base.a * 1.5;
    vec3 col = mix(baseTinted, vec3(silver), f);
    fragColor = min(vec4(col, base.a), vec4(1.0)) * v0;
    return;
  }

  // === PASS 37: ArmorPolarized ===
  if (uPass == 37) {
    float pol = (0.6 - lum >= 0.0) ? (lumSum * (1.0 / 6.0)) : (lumSum * (1.0 / 6.0) + 0.5);
    fragColor = vec4(vec3(pol) * base.a, base.a) * v0;
    return;
  }

  // === PASS 38: ArmorGel ===
  if (uPass == 38) {
    float a5 = sampleLocalClampedInner(localPix + vec2(0.0, -7.0)).a;
    float a4 = sampleLocalClampedInner(localPix + vec2(0.0, -6.0)).a;
    float a3 = sampleLocalClampedInner(localPix + vec2(0.0, -4.0)).a;
    float a1 = sampleLocalClampedInner(localPix + vec2(0.0, -2.0)).a;
    float a0 = base.a;

    float max50 = max(a5, a0);
    float max4_50 = max(a4, max50);
    float max3_450 = max(a3, max4_50);
    float maxAll = max(a1, max3_450);
    float wSum = max50 * 2.0 + max4_50 * 1.5 + max3_450 * 0.5 + maxAll * 0.25;

    vec2 nUV = vec2(charPix.x * 0.0025 + lum * 8.0 / texAuxSize.x, charPix.y * 0.0025 - uTime * 0.025);
    float n = texture(uAux, nUV).r;

    float wn = n * wSum;
    float tSpec = clamp((a0 * 0.5 + wn * 0.5 - 0.2) * 10.0, 0.0, 1.0);
    float smSpec = tSpec * tSpec * (3.0 - 2.0 * tSpec);
    float colorSwitch = (wn * 0.5 + a0 - 0.45 >= 0.0) ? 1.0 : 0.7;
    vec3 specRGB = (uColor + (n * colorSwitch) * (uSecondaryColor - uColor)) * smSpec * maxAll;
    float specA = smSpec * maxAll;

    vec3 baseGel = lum * uColor;
    float blend = specA * 0.75 - lumSum * 0.1875;
    vec3 outRGB = mix(baseGel, specRGB * 0.75, blend);
    float outA = (blend * specA >= 0.0) ? mix(a0, specA * 0.75, blend) : a0;
    fragColor = vec4(outRGB, outA) * v0;
    return;
  }

  // === PASS 39: ArmorFlow ===
  if (uPass == 39) {
    float wave = 0.5 + 0.5 * sin(fract((lumSum * 4.0 + uTime) * 0.15915494 + 0.5) * TAU - PI);
    vec3 col = mix(uColor, uSecondaryColor, wave) * lum;
    fragColor = vec4(col, base.a) * v0;
    return;
  }

  // === PASS 40: ArmorLoki ===
  if (uPass == 40) {
    vec2 center = uFrameSize * 0.5;
    vec2 p = (charPix - center) + center;
    float wx = sin((fract(p.x * 0.15915494 + 0.5) * 2.0 - 1.0) * PI);
    float wy = sin((fract((p.y + uTime * 10.0) * 0.15915494 + 0.5) * 2.0 - 1.0) * PI);
    float a1 = sampleLocalClampY(localPix + vec2(0.0, 2.0)).a;
    float a3 = sampleLocalClampY(localPix + vec2(0.0, 6.0)).a;
    float wave = min(wx * wy + a1, 1.0);
    vec4 flameCol = vec4(wave * uColor, wave);
    float diff = max(a1, a3) - lumSum * 1.66666663;
    vec4 edgeAura = (diff >= 0.0) ? flameCol * diff : vec4(0.0);
    edgeAura = edgeAura * (1.0 - base.a * 0.1) * 2.1;
    edgeAura = vec4(
      edgeAura.r >= 0.0 ? edgeAura.r : 0.0,
      edgeAura.g >= 0.0 ? edgeAura.g : 0.0,
      edgeAura.b >= 0.0 ? edgeAura.b : 0.0,
      edgeAura.a >= 0.0 ? edgeAura.a : 0.0
    );
    vec4 outC = min(base + edgeAura, vec4(1.0));
    fragColor = applyLitGlow(outC, v0, 0.5);
    return;
  }

  fragColor = base * v0;
}
`;

interface WebGLDyeBackend {
  canvas: HTMLCanvasElement;
  gl: WebGL2RenderingContext;
  program: WebGLProgram;
  vao: WebGLVertexArrayObject;
  texCache: WeakMap<HTMLImageElement, WebGLTexture>;
  loc: Record<string, WebGLUniformLocation | null>;
}

let cachedBackend: WebGLDyeBackend | null | undefined;
let fallbackWhiteTex: WebGLTexture | null = null;

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const sh = gl.createShader(type)!;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh) || 'unknown compile error';
    gl.deleteShader(sh);
    throw new Error(`Dye shader compile failed: ${log}`);
  }
  return sh;
}

function initWebGLBackend(): WebGLDyeBackend | null {
  if (cachedBackend !== undefined) return cachedBackend;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const gl = canvas.getContext('webgl2', {
      alpha: true,
      premultipliedAlpha: true,
      preserveDrawingBuffer: true,
      antialias: false,
    });
    if (!gl) {
      cachedBackend = null;
      return null;
    }

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC);
    const program = gl.createProgram()!;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(program) || 'unknown link error';
      gl.deleteProgram(program);
      throw new Error(`Dye program link failed: ${log}`);
    }

    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    const buf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1]),
      gl.STATIC_DRAW
    );
    const aPosLoc = gl.getAttribLocation(program, 'aPos');
    gl.enableVertexAttribArray(aPosLoc);
    gl.vertexAttribPointer(aPosLoc, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    const uniformNames = [
      'uSprite',
      'uAux',
      'uTexSize',
      'uAuxSize',
      'uSrcRect',
      'uFrameOffset',
      'uFrameSize',
      'uPad',
      'uPass',
      'uColor',
      'uSecondaryColor',
      'uSaturation',
      'uTime',
      'uTint',
      'uLightSource',
    ];
    const loc: Record<string, WebGLUniformLocation | null> = {};
    for (const name of uniformNames) {
      loc[name] = gl.getUniformLocation(program, name);
    }

    fallbackWhiteTex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, fallbackWhiteTex);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      1,
      1,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      new Uint8Array([128, 128, 128, 255])
    );

    cachedBackend = { canvas, gl, program, vao, texCache: new WeakMap(), loc };
    return cachedBackend;
  } catch (err) {
    console.warn('[dyeShader] WebGL2 init fallback to 2D:', err);
    cachedBackend = null;
    return null;
  }
}

function getOrUploadTexture(
  backend: WebGLDyeBackend,
  img: HTMLImageElement,
  repeat: boolean
): WebGLTexture {
  const { gl, texCache } = backend;
  let tex = texCache.get(img);
  if (!tex) {
    tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    const wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    texCache.set(img, tex);
  }
  return tex;
}

/** 获取 2D 降级缓冲画布 */
let fallbackCanvas: HTMLCanvasElement | null = null;
let fallbackCtx: CanvasRenderingContext2D | null = null;

function drawDyedSprite2DFallback(
  targetCtx: CanvasRenderingContext2D,
  srcImg: HTMLImageElement,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  dx: number,
  dy: number,
  dye: DyeShaderMeta,
  tintColor?: DyeColor
): void {
  if (!fallbackCanvas || !fallbackCtx) {
    fallbackCanvas = document.createElement('canvas');
    fallbackCtx = fallbackCanvas.getContext('2d', { willReadFrequently: true });
  }
  if (!fallbackCanvas || !fallbackCtx) {
    targetCtx.drawImage(srcImg, sx, sy, sw, sh, dx, dy, sw, sh);
    return;
  }
  if (fallbackCanvas.width < sw || fallbackCanvas.height < sh) {
    fallbackCanvas.width = Math.max(64, sw);
    fallbackCanvas.height = Math.max(64, sh);
  }
  fallbackCtx.clearRect(0, 0, sw, sh);
  fallbackCtx.drawImage(srcImg, sx, sy, sw, sh, 0, 0, sw, sh);

  const imgData = fallbackCtx.getImageData(0, 0, sw, sh);
  const d = imgData.data;
  const tr = tintColor ? tintColor.r / 255 : 1;
  const tg = tintColor ? tintColor.g / 255 : 1;
  const tb = tintColor ? tintColor.b / 255 : 1;
  const c1 = dye.c1;

  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue;
    const lum = (d[i] + d[i + 1] + d[i + 2]) / (3 * 255);
    d[i] = Math.min(255, Math.round(lum * c1[0] * tr * 255));
    d[i + 1] = Math.min(255, Math.round(lum * c1[1] * tg * 255));
    d[i + 2] = Math.min(255, Math.round(lum * c1[2] * tb * 255));
  }
  fallbackCtx.putImageData(imgData, 0, 0);
  targetCtx.drawImage(fallbackCanvas, 0, 0, sw, sh, dx, dy, sw, sh);
}

/**
 * 使用 1:1 移植的 WebGL2 着色器渲染单个染色图块并合成到目标 Canvas2D。
 * 若浏览器无 WebGL2 上下文则自动降级至 CPU 亮度染色。
 */
export function drawDyedSprite(
  targetCtx: CanvasRenderingContext2D,
  srcImg: HTMLImageElement,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  dx: number,
  dy: number,
  dye: DyeShaderMeta,
  aux: DyeAuxTextures,
  tintColor?: DyeColor,
  frame?: DyeDrawFrame,
  time = STATIC_DYE_TIME
): void {
  if (sw <= 0 || sh <= 0) return;

  const backend = initWebGLBackend();
  if (!backend) {
    drawDyedSprite2DFallback(targetCtx, srcImg, sx, sy, sw, sh, dx, dy, dye, tintColor);
    return;
  }

  const { gl, canvas, program, vao, loc } = backend;
  const passId = PASS_ID_MAP[dye.pass] ?? 3;
  const pad = PADDED_PASSES.has(dye.pass) ? 7 : 0;
  const outW = sw + pad * 2;
  const outH = sh + pad * 2;

  if (canvas.width < outW || canvas.height < outH) {
    canvas.width = Math.max(canvas.width, outW, 128);
    canvas.height = Math.max(canvas.height, outH, 128);
  }

  const spriteTex = getOrUploadTexture(backend, srcImg, false);
  const auxImg = dye.img === 'prismatic' ? aux.prismatic : aux.noise;
  const auxTex = auxImg
    ? getOrUploadTexture(backend, auxImg, true)
    : fallbackWhiteTex!;
  const auxW = auxImg ? (auxImg.naturalWidth || auxImg.width || 256) : 1;
  const auxH = auxImg ? (auxImg.naturalHeight || auxImg.height || 256) : 1;

  gl.viewport(0, 0, outW, outH);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.disable(gl.BLEND);
  gl.useProgram(program);
  gl.bindVertexArray(vao);

  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, spriteTex);
  gl.uniform1i(loc.uSprite, 0);

  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, auxTex);
  gl.uniform1i(loc.uAux, 1);

  gl.uniform2f(loc.uTexSize, srcImg.naturalWidth || srcImg.width, srcImg.naturalHeight || srcImg.height);
  gl.uniform2f(loc.uAuxSize, auxW, auxH);
  gl.uniform4f(loc.uSrcRect, sx, sy, sw, sh);
  gl.uniform2f(loc.uFrameOffset, frame?.frameOffsetX ?? 0, frame?.frameOffsetY ?? 0);
  gl.uniform2f(loc.uFrameSize, frame?.frameW ?? 40, frame?.frameH ?? 56);
  gl.uniform1f(loc.uPad, pad);

  gl.uniform1i(loc.uPass, passId);
  gl.uniform3f(loc.uColor, dye.c1[0] ?? 1, dye.c1[1] ?? 1, dye.c1[2] ?? 1);
  const c2 = dye.c2 ?? [1, 1, 1];
  gl.uniform3f(loc.uSecondaryColor, c2[0] ?? 1, c2[1] ?? 1, c2[2] ?? 1);
  gl.uniform1f(loc.uSaturation, dye.sat ?? 1);
  gl.uniform1f(loc.uTime, time);

  const tr = tintColor ? tintColor.r / 255 : 1;
  const tg = tintColor ? tintColor.g / 255 : 1;
  const tb = tintColor ? tintColor.b / 255 : 1;
  const ta = tintColor?.a !== undefined ? tintColor.a / 255 : 1;
  gl.uniform4f(loc.uTint, tr, tg, tb, ta);
  gl.uniform3f(
    loc.uLightSource,
    DEFAULT_LIGHT_SOURCE[0],
    DEFAULT_LIGHT_SOURCE[1],
    DEFAULT_LIGHT_SOURCE[2]
  );

  gl.drawArrays(gl.TRIANGLES, 0, 6);
  gl.bindVertexArray(null);

  // 注意 Y 坐标：gl.viewport(0, 0, outW, outH) 绘制在 WebGL 画布左下角，
  // Canvas2D drawImage 从 glCanvas 左下区域 (0, canvas.height - outH, outW, outH) 读取。
  targetCtx.drawImage(
    canvas,
    0,
    canvas.height - outH,
    outW,
    outH,
    dx - pad,
    dy - pad,
    outW,
    outH
  );
}
