export type ErrorCode =
  | 'FILE_EMPTY'
  | 'FILE_FORMAT'
  | 'CRYPTO_FAILED'
  | 'TRUNCATED'
  | 'ASSET_LOAD'
  | 'EXPORT_VERIFY'
  | 'UNEXPECTED';

export interface AppErrorOptions {
  suggestion?: string;
  context?: Record<string, unknown>;
  cause?: unknown;
}

export class AppError extends Error {
  public readonly code: ErrorCode;
  public readonly title: string;
  public readonly suggestion?: string;
  public readonly context?: Record<string, unknown>;

  constructor(code: ErrorCode, title: string, options: AppErrorOptions = {}, message?: string) {
    super(message || title, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = 'AppError';
    this.code = code;
    this.title = title;
    this.suggestion = options.suggestion;
    this.context = options.context;
  }
}

export interface ErrorDefaults {
  unknownError: string;
  operationFailed: string;
  defaultSuggestion: string;
  reportHeader?: string;
  reportVersion?: string;
  reportTime?: string;
  reportCode?: string;
  reportTitle?: string;
  reportDetail?: string;
  reportContext?: string;
  reportEnv?: string;
  reportStack?: string;
}

let errorMessageTranslator: ((raw: string) => string) | null = null;
let errorDefaultsProvider: (() => ErrorDefaults) | null = null;

/** 注册外部错误消息翻译器（由 i18n 层注入，保持 core/ 零 Vue 依赖） */
export function registerErrorMessageTranslator(fn: (raw: string) => string): void {
  errorMessageTranslator = fn;
}

/** 注册默认错误标题与建议文案提供器（由 i18n 层注入） */
export function registerErrorDefaultsProvider(fn: () => ErrorDefaults): void {
  errorDefaultsProvider = fn;
}

function translateToken(raw: string): string {
  return errorMessageTranslator ? errorMessageTranslator(raw) : raw;
}

export function toAppError(
  err: unknown,
  fallback: { code?: ErrorCode; title?: string; suggestion?: string; context?: Record<string, unknown> } = {}
): AppError {
  if (err instanceof AppError) {
    const title = translateToken(err.title);
    const rawSuggestion = err.suggestion ?? fallback.suggestion;
    const suggestion = rawSuggestion !== undefined ? translateToken(rawSuggestion) : undefined;
    const message = translateToken(err.message);
    const hasExtraContext = Boolean(fallback.context && Object.keys(fallback.context).length > 0);
    if (
      !hasExtraContext &&
      title === err.title &&
      suggestion === err.suggestion &&
      message === err.message
    ) {
      return err;
    }
    return new AppError(
      err.code,
      title,
      {
        suggestion,
        context: hasExtraContext ? { ...fallback.context, ...err.context } : err.context,
        cause: err.cause ?? err,
      },
      message
    );
  }

  const defaults = errorDefaultsProvider?.();
  const rawText = err instanceof Error ? err.message : String(err ?? defaults?.unknownError ?? 'Unknown error');
  const rawMessage = translateToken(rawText);
  return new AppError(
    fallback.code ?? 'UNEXPECTED',
    translateToken(fallback.title ?? defaults?.operationFailed ?? 'Operation failed'),
    {
      suggestion: translateToken(
        fallback.suggestion ??
          defaults?.defaultSuggestion ??
          'Copy the diagnostic details below for feedback, or refresh and try again.'
      ),
      context: fallback.context,
      cause: err,
    },
    rawMessage
  );
}

export function formatDiagnosticReport(err: AppError, extra: Record<string, unknown> = {}): string {
  const defaults = errorDefaultsProvider?.();
  const ctx = { ...err.context, ...extra };
  const appVersion = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'dev';
  const lines = [
    defaults?.reportHeader ?? '[TerraFlora Diagnostic Report]',
    `${defaults?.reportVersion ?? 'Version'}: ${appVersion}`,
    `${defaults?.reportTime ?? 'Time'}: ${new Date().toISOString()}`,
    `${defaults?.reportCode ?? 'Code'}: ${err.code}`,
    `${defaults?.reportTitle ?? 'Title'}: ${err.title}`,
    `${defaults?.reportDetail ?? 'Detail'}: ${err.message}`,
  ];
  if (Object.keys(ctx).length > 0) {
    lines.push(`${defaults?.reportContext ?? 'Context'}: ${JSON.stringify(ctx)}`);
  }
  if (typeof navigator !== 'undefined') {
    lines.push(`${defaults?.reportEnv ?? 'Environment'}: ${navigator.userAgent}`);
  }
  const stack = err.stack || (err.cause instanceof Error ? err.cause.stack : undefined);
  if (stack) {
    lines.push(`${defaults?.reportStack ?? 'Stack'}:\n${stack}`);
  }
  return lines.join('\n');
}
