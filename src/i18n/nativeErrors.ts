import { i18n, t } from './index';

const NATIVE_ERR_RE = /\[TF_ERR:([A-Z0-9_]+)(?:\|([^\]]*))?\](?:\s*(.*))?$/;

/**
 * 解析并翻译 Android (SaveStoragePlugin.java) / Tauri (lib.rs) 返回的结构化错误码。
 *
 * 原生侧约定格式：
 * - `[TF_ERR:SHIZUKU_NOT_RUNNING]`
 * - `[TF_ERR:MAP_DIR_EXISTS|Hero]`
 * - `[TF_ERR:MAP_DIR_RENAME_TMP_LEFT|.Hero.tf_case_123|Hero]`
 * - `[TF_ERR:UPDATE_WRITE_FAILED] Permission denied`
 *
 * 若原消息本身不包含 `[TF_ERR:...]`（例如 OS 底层原始错误或旧版本消息），则原样返回。
 */
export function translateNativeErrorMessage(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return raw;

  const match = NATIVE_ERR_RE.exec(trimmed);
  if (!match) return raw;

  const code = match[1];
  const rawArgs = match[2] ? match[2].split('|') : [];
  const rawDetail = (match[3] || '').trim();
  // 若 detail 自身又嵌套了一层 [TF_ERR:...]（例如外层 catch 包装内层 throw），优先递归翻译 detail
  const detail = rawDetail ? translateNativeErrorMessage(rawDetail) : '';

  const key = i18n.global.te(`errors.native.${code}`)
    ? `errors.native.${code}`
    : i18n.global.te(`errors.core.${code}`)
      ? `errors.core.${code}`
      : null;
  if (!key) {
    return detail || trimmed;
  }

  const params: Record<string, string> = {
    detail: detail || t('errors.runtime.unknownError'),
  };
  rawArgs.forEach((arg, idx) => {
    params[`p${idx}`] = arg;
  });

  return t(key, params);
}

/**
 * 从任意异常对象中提取并本地化错误文案（自动解码原生 `[TF_ERR:...]` 协议）。
 */
export function formatNativeError(err: unknown, fallbackKey = 'errors.runtime.unknownError'): string {
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : err && typeof err === 'object' && 'message' in err && typeof (err as { message: unknown }).message === 'string'
          ? (err as { message: string }).message
          : '';
  if (!raw.trim()) {
    return t(fallbackKey);
  }
  return translateNativeErrorMessage(raw);
}
