import { Capacitor } from '@capacitor/core';
import { t } from '@/i18n';
import { saveExportFileNative } from './androidAdapter';

export type ExportCategory = 'image' | 'json' | 'file';

export interface ExportFileOptions {
  fileName: string;
  mimeType: string;
  category: ExportCategory;
  data: Blob | Uint8Array | string;
}

export interface ExportFileResult {
  saved: boolean;
  cancelled?: boolean;
  location?: string;
  fullPath?: string;
  method: 'android' | 'tauri' | 'web';
  isAppRoot?: boolean;
}

function isDesktop(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

function isAndroidApp(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

function sanitizeFileName(raw: string): string {
  const trimmed = (raw || '').trim().replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/^\.+/, '');
  return trimmed || 'export.bin';
}

async function toBytesAndBlob(
  data: Blob | Uint8Array | string,
  mimeType: string
): Promise<{ bytes: Uint8Array; blob: Blob }> {
  if (typeof data === 'string') {
    const bytes = new TextEncoder().encode(data);
    return { bytes, blob: new Blob([bytes.buffer as ArrayBuffer], { type: mimeType }) };
  }
  if (data instanceof Uint8Array) {
    const copy = new Uint8Array(data);
    return { bytes: copy, blob: new Blob([copy.buffer as ArrayBuffer], { type: mimeType }) };
  }
  const bytes = new Uint8Array(await data.arrayBuffer());
  return { bytes, blob: data };
}

async function pickAvailableName(dir: string, fileName: string): Promise<{ name: string; fullPath: string }> {
  const { join } = await import('@tauri-apps/api/path');
  const { exists } = await import('@tauri-apps/plugin-fs');

  const firstPath = await join(dir, fileName);
  if (!(await exists(firstPath))) {
    return { name: fileName, fullPath: firstPath };
  }

  const dot = fileName.lastIndexOf('.');
  const stem = dot > 0 ? fileName.slice(0, dot) : fileName;
  const ext = dot > 0 ? fileName.slice(dot) : '';
  for (let i = 1; i < 1000; i++) {
    const altName = `${stem} (${i})${ext}`;
    const altPath = await join(dir, altName);
    if (!(await exists(altPath))) {
      return { name: altName, fullPath: altPath };
    }
  }
  const fallbackName = `${stem}_${Date.now()}${ext}`;
  return { name: fallbackName, fullPath: await join(dir, fallbackName) };
}

/** 统一跨端文件导出：Android 写入相册/下载专属目录，Windows 桌面写入软件根目录 exports/，浏览器走常规下载 */
export async function exportFile(options: ExportFileOptions): Promise<ExportFileResult> {
  const safeName = sanitizeFileName(options.fileName);

  if (isAndroidApp()) {
    const payload =
      options.data instanceof Blob
        ? options.data
        : (await toBytesAndBlob(options.data, options.mimeType)).bytes;
    const res = await saveExportFileNative(safeName, options.mimeType, options.category, payload);
    if (res?.saved) {
      return { saved: true, location: res.location, method: 'android' };
    }
    return { saved: false, method: 'android' };
  }

  const { bytes, blob } = await toBytesAndBlob(options.data, options.mimeType);

  if (isDesktop()) {
    const { invoke } = await import('@tauri-apps/api/core');
    const { writeFile } = await import('@tauri-apps/plugin-fs');

    try {
      const exportDir = await invoke<string>('resolve_app_export_dir');
      const target = await pickAvailableName(exportDir, safeName);
      await writeFile(target.fullPath, bytes);
      return {
        saved: true,
        location: `exports/${target.name}`,
        fullPath: target.fullPath,
        method: 'tauri',
        isAppRoot: true,
      };
    } catch {
      const { save } = await import('@tauri-apps/plugin-dialog');
      const ext = safeName.includes('.') ? safeName.slice(safeName.lastIndexOf('.') + 1) : '';
      const selected = await save({
        defaultPath: safeName,
        filters: ext
          ? [
              {
                name:
                  options.category === 'image'
                    ? t('common.export.filterPng')
                    : options.category === 'json'
                      ? t('common.export.filterJson')
                      : t('common.export.filterFile'),
                extensions: [ext],
              },
            ]
          : undefined,
      });
      if (typeof selected !== 'string') {
        return { saved: false, cancelled: true, method: 'tauri' };
      }
      await invoke('allow_fs_path', { path: selected, recursive: false });
      await writeFile(selected, bytes);
      return {
        saved: true,
        location: selected,
        fullPath: selected,
        method: 'tauri',
        isAppRoot: false,
      };
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return { saved: true, location: safeName, method: 'web' };
}

export function formatExportToast(label: string, result: ExportFileResult): string {
  if (!result.saved) {
    return result.cancelled
      ? t('common.export.cancelled')
      : t('common.export.failed', { label });
  }
  if (result.method === 'android') {
    return t('common.export.savedTo', { label, location: result.location ?? '' });
  }
  if (result.method === 'tauri') {
    return result.isAppRoot
      ? t('common.export.savedToAppDir', { label, location: result.location ?? '' })
      : t('common.export.savedTo', { label, location: result.location ?? '' });
  }
  return t('common.export.downloadedWeb', { location: result.location ?? '' });
}
