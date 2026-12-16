import { Capacitor } from '@capacitor/core';
import { t } from '@/i18n';
import { copyTextNative, shareTextNative } from './androidAdapter';

function isAndroidNative(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

function fallbackExecCopy(text: string): boolean {
  if (typeof document === 'undefined') return false;
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.readOnly = true;
  textarea.style.position = 'fixed';
  textarea.style.left = '-9999px';
  textarea.style.top = '0';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();
  try {
    textarea.setSelectionRange(0, text.length);
  } catch {
  }
  let copied = false;
  try {
    copied = document.execCommand('copy');
  } catch {
    copied = false;
  }
  document.body.removeChild(textarea);
  return copied;
}

/** 复制纯文本：Android 端优先调用原生 ClipboardManager，Web/桌面依次走 Clipboard API 与 textarea 回退 */
export async function copyText(text: string, label = 'TerraFlora'): Promise<boolean> {
  if (isAndroidNative()) {
    if (await copyTextNative(text, label)) return true;
  }
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
  }
  return fallbackExecCopy(text);
}

export function canShareText(): boolean {
  if (isAndroidNative()) return true;
  return typeof navigator !== 'undefined' && typeof navigator.share === 'function';
}

export async function shareText(
  text: string,
  title = t('common.errorModal.reportLabel')
): Promise<'shared' | 'cancelled' | 'unsupported'> {
  if (isAndroidNative()) {
    return (await shareTextNative(text, title)) ? 'shared' : 'unsupported';
  }
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, text });
      return 'shared';
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return 'cancelled';
      }
      return 'unsupported';
    }
  }
  return 'unsupported';
}
