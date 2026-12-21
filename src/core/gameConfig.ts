/**
 * Terraria `config.json` lossless parser & serializer.
 * Supports both PC (Re-Logic) and Mobile (DR Studios / Android Global & CN) schemas
 * while preserving every unknown field (e.g. ClientUUID, ResourcePacks, keybinds) untouched.
 */

export type GameConfigPlatform = 'pc' | 'mobile';

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export interface RgbaColor extends RgbColor {
  a: number;
}

export interface ParsedGameConfig {
  platform: GameConfigPlatform;
  /** Original parsed JSON object, mutated in-place by helpers to preserve key order & unknown fields */
  raw: Record<string, unknown>;
  /** PC stores SecretSeeds as string[]; Mobile stores it as a JSON-encoded string like "[]" */
  secretSeedsStorage: 'array' | 'jsonString';
}

function clampInt(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, Math.round(val)));
}

function clampFloat(val: number, min: number, max: number, digits = 2): number {
  if (!Number.isFinite(val)) return min;
  const clamped = Math.max(min, Math.min(max, val));
  const factor = 10 ** digits;
  return Math.round(clamped * factor) / factor;
}

export function detectGameConfigPlatform(raw: Record<string, unknown>): GameConfigPlatform {
  if (
    'MKColorR' in raw ||
    'TouchControlsProfile' in raw ||
    'AutoSwing' in raw ||
    'DefaultWorldZoomScale' in raw ||
    typeof raw.SecretSeeds === 'string'
  ) {
    return 'mobile';
  }
  return 'pc';
}

export function parseGameConfig(text: string): ParsedGameConfig {
  const cleaned = text.replace(/^\uFEFF/, '').trim();
  const parsed: unknown = JSON.parse(cleaned);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Invalid config.json: root must be a JSON object');
  }
  const raw = parsed as Record<string, unknown>;
  const platform = detectGameConfigPlatform(raw);
  const secretSeedsStorage: 'array' | 'jsonString' =
    typeof raw.SecretSeeds === 'string'
      ? 'jsonString'
      : Array.isArray(raw.SecretSeeds)
        ? 'array'
        : platform === 'mobile'
          ? 'jsonString'
          : 'array';

  return { platform, raw, secretSeedsStorage };
}

export function serializeGameConfig(cfg: ParsedGameConfig): string {
  return JSON.stringify(cfg.raw, null, 2);
}

// ---------------------------------------------------------------------------
// Secret Seeds (1.4.5+)
// ---------------------------------------------------------------------------

export function getSecretSeeds(cfg: ParsedGameConfig): string[] {
  const v = cfg.raw.SecretSeeds;
  if (Array.isArray(v)) {
    return v.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
  }
  if (typeof v === 'string') {
    const trimmed = v.trim();
    if (!trimmed) return [];
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
      }
    } catch {
      return [];
    }
  }
  return [];
}

export function setSecretSeeds(cfg: ParsedGameConfig, seeds: string[]): void {
  const seen = new Set<string>();
  const deduped: string[] = [];
  for (const s of seeds) {
    const trimmed = s.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(trimmed);
  }
  cfg.raw.SecretSeeds =
    cfg.secretSeedsStorage === 'jsonString' ? JSON.stringify(deduped) : deduped;
}

export function hasSecretSeed(cfg: ParsedGameConfig, code: string): boolean {
  const target = code.trim().toLowerCase();
  return getSecretSeeds(cfg).some((s) => s.toLowerCase() === target);
}

export function toggleSecretSeed(cfg: ParsedGameConfig, code: string, enabled?: boolean): boolean {
  const list = getSecretSeeds(cfg);
  const target = code.trim().toLowerCase();
  const exists = list.some((s) => s.toLowerCase() === target);
  const next = enabled !== undefined ? enabled : !exists;
  if (next && !exists) {
    setSecretSeeds(cfg, [...list, code.trim()]);
  } else if (!next && exists) {
    setSecretSeeds(
      cfg,
      list.filter((s) => s.toLowerCase() !== target)
    );
  }
  return next;
}

// ---------------------------------------------------------------------------
// Mouse / Cursor Colors (PC object vs Mobile flat RGBA keys)
// ---------------------------------------------------------------------------

export function getMouseColor(cfg: ParsedGameConfig): RgbColor {
  if (cfg.platform === 'mobile') {
    return {
      r: clampInt(Number(cfg.raw.MKColorR ?? 255), 0, 255),
      g: clampInt(Number(cfg.raw.MKColorG ?? 50), 0, 255),
      b: clampInt(Number(cfg.raw.MKColorB ?? 95), 0, 255),
    };
  }
  const obj = (cfg.raw.MouseColor as Record<string, unknown> | undefined) ?? {};
  return {
    r: clampInt(Number(obj.R ?? 255), 0, 255),
    g: clampInt(Number(obj.G ?? 50), 0, 255),
    b: clampInt(Number(obj.B ?? 95), 0, 255),
  };
}

export function setMouseColor(cfg: ParsedGameConfig, color: RgbColor): void {
  const r = clampInt(color.r, 0, 255);
  const g = clampInt(color.g, 0, 255);
  const b = clampInt(color.b, 0, 255);
  if (cfg.platform === 'mobile') {
    cfg.raw.MKColorR = r;
    cfg.raw.MKColorG = g;
    cfg.raw.MKColorB = b;
  } else {
    cfg.raw.MouseColor = { R: r, G: g, B: b };
  }
}

export function getMouseBorderColor(cfg: ParsedGameConfig): RgbaColor {
  if (cfg.platform === 'mobile') {
    return {
      r: clampInt(Number(cfg.raw.MKBorderColorR ?? 255), 0, 255),
      g: clampInt(Number(cfg.raw.MKBorderColorG ?? 255), 0, 255),
      b: clampInt(Number(cfg.raw.MKBorderColorB ?? 255), 0, 255),
      a: clampInt(Number(cfg.raw.MKBorderColorA ?? 64), 0, 255),
    };
  }
  const obj = (cfg.raw.MouseBorderColor as Record<string, unknown> | undefined) ?? {};
  return {
    r: clampInt(Number(obj.R ?? 64), 0, 255),
    g: clampInt(Number(obj.G ?? 64), 0, 255),
    b: clampInt(Number(obj.B ?? 64), 0, 255),
    a: clampInt(Number(obj.A ?? 64), 0, 255),
  };
}

export function setMouseBorderColor(cfg: ParsedGameConfig, color: RgbaColor): void {
  const r = clampInt(color.r, 0, 255);
  const g = clampInt(color.g, 0, 255);
  const b = clampInt(color.b, 0, 255);
  const a = clampInt(color.a, 0, 255);
  if (cfg.platform === 'mobile') {
    cfg.raw.MKBorderColorR = r;
    cfg.raw.MKBorderColorG = g;
    cfg.raw.MKBorderColorB = b;
    cfg.raw.MKBorderColorA = a;
  } else {
    cfg.raw.MouseBorderColor = { R: r, G: g, B: b, A: a };
  }
}

export function rgbToHex(c: RgbColor): string {
  const hex = (n: number) => clampInt(n, 0, 255).toString(16).padStart(2, '0');
  return `#${hex(c.r)}${hex(c.g)}${hex(c.b)}`;
}

export function hexToRgb(hex: string): RgbColor | null {
  const m = /^#?([0-9a-fA-F]{6})$/.exec(hex.trim());
  if (!m) return null;
  const v = parseInt(m[1], 16);
  return { r: (v >> 16) & 0xff, g: (v >> 8) & 0xff, b: v & 0xff };
}

// ---------------------------------------------------------------------------
// Cross-platform Mapped Settings Helpers
// ---------------------------------------------------------------------------

export type MappedBoolSetting =
  | 'screenShake'
  | 'stormEffects'
  | 'tilesSwayInWind'
  | 'minersWobble'
  | 'disableLeftShiftTrash';

const MAPPED_BOOL_SPECS: Record<
  MappedBoolSetting,
  { pc: string; mobile: string; invertMobile?: boolean }
> = {
  screenShake: { pc: 'UseScreenShake', mobile: 'DisableCameraShake', invertMobile: true },
  stormEffects: { pc: 'UseStormEffect', mobile: 'UseStormEffects' },
  tilesSwayInWind: { pc: 'SettingsEnabled_TilesSwayInWind', mobile: 'TilesSwayInWind' },
  minersWobble: { pc: 'SettingsEnabled_MinersWobble', mobile: 'MinersWobble' },
  disableLeftShiftTrash: { pc: 'DisableLeftShiftTrashCan', mobile: 'DisabledLeftShiftTrashCan' },
};

export function getMappedBool(cfg: ParsedGameConfig, key: MappedBoolSetting): boolean {
  const spec = MAPPED_BOOL_SPECS[key];
  if (cfg.platform === 'mobile') {
    const val = Boolean(cfg.raw[spec.mobile]);
    return spec.invertMobile ? !val : val;
  }
  return Boolean(cfg.raw[spec.pc]);
}

export function setMappedBool(cfg: ParsedGameConfig, key: MappedBoolSetting, value: boolean): void {
  const spec = MAPPED_BOOL_SPECS[key];
  if (cfg.platform === 'mobile') {
    cfg.raw[spec.mobile] = spec.invertMobile ? !value : value;
  } else {
    cfg.raw[spec.pc] = value;
  }
}

export function getRawBool(cfg: ParsedGameConfig, key: string, fallback = false): boolean {
  const v = cfg.raw[key];
  return typeof v === 'boolean' ? v : fallback;
}

export function setRawBool(cfg: ParsedGameConfig, key: string, value: boolean): void {
  cfg.raw[key] = value;
}

export function getRawNumber(cfg: ParsedGameConfig, key: string, fallback = 0): number {
  const v = cfg.raw[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

export function setRawInt(
  cfg: ParsedGameConfig,
  key: string,
  value: number,
  min: number,
  max: number
): void {
  cfg.raw[key] = clampInt(value, min, max);
}

export function setRawFloat(
  cfg: ParsedGameConfig,
  key: string,
  value: number,
  min: number,
  max: number,
  digits = 2
): void {
  cfg.raw[key] = clampFloat(value, min, max, digits);
}

export function getRawString(cfg: ParsedGameConfig, key: string, fallback = ''): string {
  const v = cfg.raw[key];
  return typeof v === 'string' ? v : fallback;
}

export function setRawString(cfg: ParsedGameConfig, key: string, value: string): void {
  cfg.raw[key] = value;
}

export interface EditableRawField {
  key: string;
  type: 'boolean' | 'number' | 'string';
  value: boolean | number | string;
}

export function listEditableRawFields(cfg: ParsedGameConfig): EditableRawField[] {
  const out: EditableRawField[] = [];
  for (const [key, val] of Object.entries(cfg.raw)) {
    if (key === 'SecretSeeds' || key === 'ResourcePacks') continue;
    if (typeof val === 'boolean' || typeof val === 'number' || typeof val === 'string') {
      out.push({ key, type: typeof val as 'boolean' | 'number' | 'string', value: val });
    }
  }
  return out.sort((a, b) => a.key.localeCompare(b.key));
}

// ---------------------------------------------------------------------------
// Game Language (PC string culture vs Mobile numeric CultureName 1..12)
// ---------------------------------------------------------------------------

export interface TerrariaLanguageOption {
  code: string;
  legacyId: number;
  label: string;
}

export const TERRARIA_LANGUAGE_OPTIONS: readonly TerrariaLanguageOption[] = [
  { code: 'zh-Hans', legacyId: 7, label: '简体中文' },
  { code: 'zh-Hant', legacyId: 12, label: '繁體中文' },
  { code: 'en-US', legacyId: 1, label: 'English' },
  { code: 'ja-JP', legacyId: 10, label: '日本語' },
  { code: 'ko-KR', legacyId: 11, label: '한국어' },
  { code: 'de-DE', legacyId: 2, label: 'Deutsch' },
  { code: 'it-IT', legacyId: 3, label: 'Italiano' },
  { code: 'fr-FR', legacyId: 4, label: 'Français' },
  { code: 'es-ES', legacyId: 5, label: 'Español' },
  { code: 'ru-RU', legacyId: 6, label: 'Русский' },
  { code: 'pt-BR', legacyId: 8, label: 'Português (Brasil)' },
  { code: 'pl-PL', legacyId: 9, label: 'Polski' },
] as const;

export function getGameLanguage(cfg: ParsedGameConfig): string {
  const raw = cfg.raw.Language;
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const matched = TERRARIA_LANGUAGE_OPTIONS.find((o) => o.legacyId === Math.round(raw));
    return matched ? matched.code : 'en-US';
  }
  if (typeof raw === 'string' && raw.trim()) {
    const trimmed = raw.trim();
    const numeric = Number(trimmed);
    if (Number.isInteger(numeric)) {
      const matched = TERRARIA_LANGUAGE_OPTIONS.find((o) => o.legacyId === numeric);
      if (matched) return matched.code;
    }
    const matched = TERRARIA_LANGUAGE_OPTIONS.find(
      (o) => o.code.toLowerCase() === trimmed.toLowerCase()
    );
    return matched ? matched.code : trimmed;
  }
  return 'en-US';
}

export function setGameLanguage(cfg: ParsedGameConfig, code: string): void {
  const trimmed = code.trim() || 'en-US';
  const matched = TERRARIA_LANGUAGE_OPTIONS.find(
    (o) => o.code.toLowerCase() === trimmed.toLowerCase()
  );
  const storeAsNumber =
    typeof cfg.raw.Language === 'number' ||
    (cfg.platform === 'mobile' && typeof cfg.raw.Language !== 'string');
  if (storeAsNumber) {
    cfg.raw.Language = matched ? matched.legacyId : 1;
  } else {
    cfg.raw.Language = matched ? matched.code : trimmed;
  }
}

// ---------------------------------------------------------------------------
// ClientUUID (PC & Mobile multiplayer identifier)
// ---------------------------------------------------------------------------

export function getClientUuid(cfg: ParsedGameConfig): string {
  return typeof cfg.raw.ClientUUID === 'string' ? cfg.raw.ClientUUID : '';
}

export function setClientUuid(cfg: ParsedGameConfig, value: string): void {
  cfg.raw.ClientUUID = value.trim();
}

// ---------------------------------------------------------------------------
// Resource Packs (`ResourcePacks` array in PC config.json)
// ---------------------------------------------------------------------------

export interface ResourcePackConfigEntry {
  FileName: string;
  Enabled: boolean;
  SortingOrder: number;
}

export function normalizeResourcePackEntries(
  entries: readonly ResourcePackConfigEntry[]
): ResourcePackConfigEntry[] {
  const seen = new Set<string>();
  const deduped: ResourcePackConfigEntry[] = [];
  for (const item of entries) {
    const fileName = String(item?.FileName ?? '').trim();
    if (!fileName) continue;
    const key = fileName.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push({
      FileName: fileName,
      Enabled: Boolean(item.Enabled),
      SortingOrder: typeof item.SortingOrder === 'number' && Number.isFinite(item.SortingOrder) ? item.SortingOrder : 0,
    });
  }

  const enabled = deduped
    .filter((e) => e.Enabled)
    .sort((a, b) => a.SortingOrder - b.SortingOrder)
    .map((e, idx) => ({ FileName: e.FileName, Enabled: true, SortingOrder: idx }));
  const disabled = deduped
    .filter((e) => !e.Enabled)
    .map((e) => ({ FileName: e.FileName, Enabled: false, SortingOrder: 0 }));

  return [...enabled, ...disabled];
}

export function getResourcePacksConfig(cfg: ParsedGameConfig): ResourcePackConfigEntry[] {
  const raw = cfg.raw.ResourcePacks;
  if (!Array.isArray(raw)) return [];
  const parsed: ResourcePackConfigEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    if (typeof obj.FileName !== 'string' || !obj.FileName.trim()) continue;
    parsed.push({
      FileName: obj.FileName.trim(),
      Enabled: Boolean(obj.Enabled),
      SortingOrder: typeof obj.SortingOrder === 'number' ? obj.SortingOrder : 0,
    });
  }
  return normalizeResourcePackEntries(parsed);
}

export function setResourcePacksConfig(
  cfg: ParsedGameConfig,
  entries: readonly ResourcePackConfigEntry[]
): void {
  cfg.raw.ResourcePacks = normalizeResourcePackEntries(entries);
}
