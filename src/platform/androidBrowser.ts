import { reactive } from 'vue';
import type { SaveKind } from './types';

export interface ShizukuDirFileEntry {
  name: string;
  path: string;
  size: number;
  modifiedMs: number;
}

export type AndroidBrowserMode = 'folder' | 'file' | 'files';
export type AndroidBrowserKind = SaveKind | 'map';

export type AndroidBrowserResult =
  | { type: 'folder'; path: string }
  | { type: 'files'; files: ShizukuDirFileEntry[] }
  | { type: 'fallbackSaf' }
  | { type: 'cancelled' };

export const androidBrowserState = reactive<{
  open: boolean;
  kind: AndroidBrowserKind;
  mode: AndroidBrowserMode;
  initialPath: string;
  extensions?: string[];
  title?: string;
}>({
  open: false,
  kind: 'player',
  mode: 'folder',
  initialPath: '/storage/emulated/0/Android/data',
  extensions: undefined,
  title: undefined,
});

let pendingResolver: ((result: AndroidBrowserResult) => void) | null = null;

/** 打开全局 Shizuku 内置目录/文件浏览器，并等待用户选择结果 */
export function openAndroidShizukuBrowser(options: {
  kind: AndroidBrowserKind;
  mode: AndroidBrowserMode;
  initialPath?: string;
  extensions?: string[];
  title?: string;
}): Promise<AndroidBrowserResult> {
  if (pendingResolver) {
    pendingResolver({ type: 'cancelled' });
    pendingResolver = null;
  }

  androidBrowserState.kind = options.kind;
  androidBrowserState.mode = options.mode;
  androidBrowserState.initialPath = options.initialPath || '/storage/emulated/0/Android/data';
  androidBrowserState.extensions = options.extensions;
  androidBrowserState.title = options.title;
  androidBrowserState.open = true;

  return new Promise<AndroidBrowserResult>((resolve) => {
    pendingResolver = resolve;
  });
}

/** 关闭全局 Shizuku 浏览器并返回结果 */
export function resolveAndroidShizukuBrowser(result: AndroidBrowserResult): void {
  androidBrowserState.open = false;
  const resolve = pendingResolver;
  pendingResolver = null;
  resolve?.(result);
}
