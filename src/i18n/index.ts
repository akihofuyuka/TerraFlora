import { ref } from 'vue';
import { createI18n } from 'vue-i18n';
import {
  DEFAULT_LOCALE,
  buildFallbackLocaleMap,
  detectInitialLocale,
  getLocaleDefinition,
  matchSupportedLocale,
  persistLocale,
  type LocaleCode,
} from './locales';
import { MESSAGE_NAMESPACES, zhCNMessages, type MessageSchema } from './schema';

export {
  DEFAULT_LOCALE,
  LOCALE_STORAGE_KEY,
  SUPPORTED_LOCALES,
  detectInitialLocale,
  getLocaleDefinition,
  isSupportedLocale,
  matchSupportedLocale,
  type LocaleCode,
  type LocaleDefinition,
  type TerrariaGameCulture,
} from './locales';
export type { MessageNamespace, MessageSchema } from './schema';

type JsonModule = { default: Record<string, unknown> };

// 按语种和模块按需拆包：zh-CN 已静态内联作为源语言兜底，其余语种由 Vite 自动代码分割
const lazyMessageModules = import.meta.glob<JsonModule>([
  './messages/*/*.json',
  '!./messages/zh-CN/*.json',
]);

const loadedLocales = new Set<string>([DEFAULT_LOCALE]);
const pendingLoads = new Map<string, Promise<void>>();
const localeListeners = new Set<(locale: LocaleCode) => void | Promise<void>>();

export const isLocaleLoading = ref(false);

export const i18n = createI18n<[MessageSchema], string, false>({
  legacy: false,
  locale: DEFAULT_LOCALE,
  fallbackLocale: buildFallbackLocaleMap(),
  messages: {
    [DEFAULT_LOCALE]: zhCNMessages,
  },
  missingWarn: import.meta.env.DEV,
  fallbackWarn: false,
  warnHtmlMessage: false,
});

function syncDocumentLang(locale: string): void {
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.lang = locale;
  }
}

async function loadLocaleMessages(locale: string): Promise<void> {
  if (loadedLocales.has(locale)) return;
  const inflight = pendingLoads.get(locale);
  if (inflight) {
    await inflight;
    return;
  }

  const task = (async () => {
    const assembled: Record<string, unknown> = {};
    const entries = MESSAGE_NAMESPACES.map((ns) => {
      const modPath = `./messages/${locale}/${ns}.json`;
      const loader = lazyMessageModules[modPath];
      return { ns, loader };
    });

    await Promise.all(
      entries.map(async ({ ns, loader }) => {
        if (!loader) {
          assembled[ns] = {};
          return;
        }
        const mod = await loader();
        assembled[ns] = mod?.default ?? mod ?? {};
      })
    );

    i18n.global.setLocaleMessage(locale, assembled as unknown as MessageSchema);
    loadedLocales.add(locale);
  })();

  pendingLoads.set(locale, task);
  try {
    await task;
  } finally {
    pendingLoads.delete(locale);
  }
}

export function getActiveLocale(): LocaleCode {
  return (matchSupportedLocale(String(i18n.global.locale.value)) ?? DEFAULT_LOCALE) as LocaleCode;
}

/**
 * 订阅语言切换事件（供 Phase 2 官方游戏数据覆盖层按需同步使用）
 */
export function onLocaleChange(listener: (locale: LocaleCode) => void | Promise<void>): () => void {
  localeListeners.add(listener);
  return () => {
    localeListeners.delete(listener);
  };
}

/**
 * 切换应用语言：按需加载目标语种（及其 en-US 回退链）JSON、同步 <html lang> 并持久化。
 */
export async function setLocale(
  target: string,
  options: { persist?: boolean } = {}
): Promise<LocaleCode> {
  const locale = (matchSupportedLocale(target) ?? DEFAULT_LOCALE) as LocaleCode;
  const def = getLocaleDefinition(locale);
  const needLoading =
    !loadedLocales.has(locale) || def.fallback.some((fb) => !loadedLocales.has(fb));

  if (needLoading) {
    isLocaleLoading.value = true;
  }
  try {
    const loads: Promise<void>[] = [loadLocaleMessages(locale)];
    for (const fb of def.fallback) {
      if (!loadedLocales.has(fb)) {
        loads.push(loadLocaleMessages(fb));
      }
    }
    await Promise.all(loads);

    i18n.global.locale.value = locale;
    syncDocumentLang(locale);
    if (options.persist !== false) {
      persistLocale(locale);
    }

    await Promise.all(
      Array.from(localeListeners).map(async (cb) => {
        try {
          await cb(locale);
        } catch (err) {
          console.warn('[i18n] locale listener error:', err);
        }
      })
    );
    return locale;
  } finally {
    if (needLoading) {
      isLocaleLoading.value = false;
    }
  }
}

let initialized = false;

/**
 * 应用启动初始化语言（幂等）
 */
export async function initLocale(): Promise<LocaleCode> {
  if (initialized) return getActiveLocale();
  initialized = true;
  const initial = detectInitialLocale();
  syncDocumentLang(initial);
  return setLocale(initial, { persist: false });
}

/**
 * 组件外通用翻译函数（在 Vue computed / 模板中使用时同样保持响应式）
 */
export function t(key: string, params?: Record<string, unknown>): string {
  if (params) {
    return String(i18n.global.t(key, params));
  }
  return String(i18n.global.t(key));
}
