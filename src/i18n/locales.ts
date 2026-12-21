export type TerrariaGameCulture =
  | 'zh-Hans'
  | 'en-US'
  | 'de-DE'
  | 'it-IT'
  | 'fr-FR'
  | 'es-ES'
  | 'ru-RU'
  | 'pt-BR'
  | 'pl-PL'
  | 'ja-JP'
  | 'ko-KR';

export interface LocaleDefinition {
  /** 标准 BCP-47 区域码，对应 src/i18n/messages/<code/> */
  code: string;
  /** 语言自身显示名（不随当前界面语言翻译） */
  nativeName: string;
  /** 移动端顶栏紧凑短标签 */
  shortLabel: string;
  /** 对应的 Terraria 官方游戏本地化文化码（Phase 2 数据覆盖层） */
  gameCulture: TerrariaGameCulture;
  /** 当该语言为活跃语种时的兜底链（不含自身） */
  fallback: string[];
}

export const DEFAULT_LOCALE = 'zh-CN' as const;
export const LOCALE_STORAGE_KEY = 'terraflora.locale';

/**
 * 已启用的 UI 语言清单。
 * 后续通过 Crowdin 新增语种（如 zh-TW、ja-JP、ko-KR）时，只需在 src/i18n/messages/<code/> 下放入 JSON 并在此注册一项。
 * 新增语种时请同步更新 crowdin.yml 的 languages_mapping / export_languages。
 */
export const SUPPORTED_LOCALES: readonly LocaleDefinition[] = [
  {
    code: 'zh-CN',
    nativeName: '简体中文',
    shortLabel: '中文',
    gameCulture: 'zh-Hans',
    fallback: [],
  },
  {
    code: 'en-US',
    nativeName: 'English',
    shortLabel: 'EN',
    gameCulture: 'en-US',
    fallback: ['zh-CN'],
  },
  {
    code: 'de-DE',
    nativeName: 'Deutsch',
    shortLabel: 'DE',
    gameCulture: 'de-DE',
    fallback: ['en-US', 'zh-CN'],
  },
  {
    code: 'es-ES',
    nativeName: 'Español',
    shortLabel: 'ES',
    gameCulture: 'es-ES',
    fallback: ['en-US', 'zh-CN'],
  },
  {
    code: 'fr-FR',
    nativeName: 'Français',
    shortLabel: 'FR',
    gameCulture: 'fr-FR',
    fallback: ['en-US', 'zh-CN'],
  },
  {
    code: 'it-IT',
    nativeName: 'Italiano',
    shortLabel: 'IT',
    gameCulture: 'it-IT',
    fallback: ['en-US', 'zh-CN'],
  },
  {
    code: 'pl-PL',
    nativeName: 'Polski',
    shortLabel: 'PL',
    gameCulture: 'pl-PL',
    fallback: ['en-US', 'zh-CN'],
  },
  {
    code: 'pt-BR',
    nativeName: 'Português (Brasil)',
    shortLabel: 'PT',
    gameCulture: 'pt-BR',
    fallback: ['en-US', 'zh-CN'],
  },
  {
    code: 'ru-RU',
    nativeName: 'Русский',
    shortLabel: 'RU',
    gameCulture: 'ru-RU',
    fallback: ['en-US', 'zh-CN'],
  },
  {
    code: 'ja-JP',
    nativeName: '日本語',
    shortLabel: 'JA',
    gameCulture: 'ja-JP',
    fallback: ['en-US', 'zh-CN'],
  },
  {
    code: 'ko-KR',
    nativeName: '한국어',
    shortLabel: 'KO',
    gameCulture: 'ko-KR',
    fallback: ['en-US', 'zh-CN'],
  },
] as const;

export type LocaleCode = (typeof SUPPORTED_LOCALES)[number]['code'];

const SUPPORTED_MAP = new Map<string, LocaleDefinition>(
  SUPPORTED_LOCALES.map((loc) => [loc.code.toLowerCase(), loc])
);

export function getLocaleDefinition(code: string): LocaleDefinition {
  return SUPPORTED_MAP.get(code.toLowerCase()) ?? SUPPORTED_LOCALES[0];
}

export function isSupportedLocale(code: string): code is LocaleCode {
  return SUPPORTED_MAP.has(code.toLowerCase());
}

/**
 * 将任意浏览器/外部区域码规范化为受支持的 LocaleCode；无法匹配时返回 null。
 */
export function matchSupportedLocale(raw: string | null | undefined): LocaleCode | null {
  if (!raw) return null;
  const normalized = raw.trim().replace(/_/g, '-');
  if (!normalized) return null;

  const exact = SUPPORTED_MAP.get(normalized.toLowerCase());
  if (exact) return exact.code;

  const langPrefix = normalized.split('-')[0].toLowerCase();
  if (langPrefix === 'zh') {
    const lower = normalized.toLowerCase();
    if (lower.includes('hant') || lower.endsWith('-tw') || lower.endsWith('-hk') || lower.endsWith('-mo')) {
      const tw = SUPPORTED_MAP.get('zh-tw');
      if (tw) return tw.code;
    }
    return 'zh-CN';
  }

  for (const loc of SUPPORTED_LOCALES) {
    if (loc.code.split('-')[0].toLowerCase() === langPrefix) {
      return loc.code;
    }
  }
  return null;
}

/**
 * 构建 vue-i18n 分层 fallbackLocale 映射：
 * - 繁中系优先回退到 zh-CN
 * - 其余语种优先回退到 en-US，再兜底到源语言 zh-CN
 */
export function buildFallbackLocaleMap(): Record<string, string[]> {
  const map: Record<string, string[]> = {
    'zh-TW': ['zh-CN'],
    'zh-HK': ['zh-CN'],
    'zh-MO': ['zh-CN'],
    default: ['en-US', 'zh-CN'],
  };
  for (const loc of SUPPORTED_LOCALES) {
    if (loc.fallback.length > 0) {
      map[loc.code] = [...loc.fallback];
    }
  }
  return map;
}

export function readStoredLocale(): LocaleCode | null {
  try {
    const saved = localStorage.getItem(LOCALE_STORAGE_KEY);
    return matchSupportedLocale(saved);
  } catch {
    return null;
  }
}

export function persistLocale(code: LocaleCode): void {
  try {
    localStorage.setItem(LOCALE_STORAGE_KEY, code);
  } catch {
    // localStorage 不可用时忽略
  }
}

/**
 * 启动期语言检测：本地持久化 > 浏览器语言列表 > 默认 zh-CN
 */
export function detectInitialLocale(): LocaleCode {
  const stored = readStoredLocale();
  if (stored) return stored;

  if (typeof navigator !== 'undefined') {
    const candidates = [
      ...(Array.isArray(navigator.languages) ? navigator.languages : []),
      navigator.language,
    ];
    for (const candidate of candidates) {
      const matched = matchSupportedLocale(candidate);
      if (matched) return matched;
    }
  }
  return DEFAULT_LOCALE;
}
