import { Capacitor } from '@capacitor/core';
import {
  authorizeAndroidShizuku,
  discoverAndroidSources,
  getAndroidShizukuStatus,
  openAndroidFolderExternal,
  type AndroidSaveSource,
} from './androidAdapter';
import { openAndroidShizukuBrowser } from './androidBrowser';

export type GuidePathCategory = 'saves' | 'mods' | 'resourcepacks' | 'game' | 'patch';
export type GuidePathSourceKind = 'local' | 'steam' | 'android-global' | 'android-xd';

export interface DetectedGuidePath {
  id: string;
  category: GuidePathCategory;
  source: GuidePathSourceKind;
  path: string;
  exists: boolean;
  accountId?: string;
}

export interface AndroidGuideDiscovery {
  installed: boolean;
  running: boolean;
  granted: boolean;
  paths: DetectedGuidePath[];
}

export function isDesktopApp(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export function isAndroidNativeApp(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

/**
 * 桌面端自动识别本机 Terraria 存档、MOD（tModLoader 本地 + Steam 创意工坊）与材质包（本地 + Steam 创意工坊）目录。
 */
export async function detectDesktopGuidePaths(): Promise<DetectedGuidePath[]> {
  if (!isDesktopApp()) return [];
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    const raw = await invoke<
      Array<{
        id: string;
        category: string;
        source: string;
        path: string;
        exists: boolean;
        account_id?: string | null;
      }>
    >('detect_terraria_paths');
    return raw.map((item) => ({
      id: item.id,
      category: (item.category as GuidePathCategory) || 'saves',
      source: (item.source as GuidePathSourceKind) || 'local',
      path: item.path,
      exists: Boolean(item.exists),
      accountId: item.account_id || undefined,
    }));
  } catch {
    return [];
  }
}

/**
 * 桌面端在系统文件管理器（Explorer / Finder / xdg-open）中直接打开指定目录。
 */
export async function openDesktopFolder(path: string): Promise<void> {
  if (!isDesktopApp()) return;
  const { invoke } = await import('@tauri-apps/api/core');
  await invoke('open_folder_path', { path });
}

/**
 * 安卓端在 Shizuku 已授权时自动探测国际服与国服心动版的存档与补丁目录。
 */
export async function detectAndroidGuidePaths(): Promise<AndroidGuideDiscovery> {
  if (!isAndroidNativeApp()) {
    return { installed: false, running: false, granted: false, paths: [] };
  }
  try {
    const status = await getAndroidShizukuStatus();
    if (!status.granted) {
      return { ...status, paths: [] };
    }
    const [playerDiscovery] = await Promise.all([discoverAndroidSources('player')]);
    const paths: DetectedGuidePath[] = [];
    const seen = new Set<string>();

    const pushSource = (src: AndroidSaveSource) => {
      if (!src.path.startsWith('/')) return;
      const rootDir = src.path.replace(/\/Players$/i, '');
      if (seen.has(rootDir)) return;
      seen.add(rootDir);

      const isXd = src.edition === 'xindong';
      const sourceKind: GuidePathSourceKind = isXd ? 'android-xd' : 'android-global';
      paths.push({
        id: isXd ? `android-xd-${src.accountId || src.id}` : 'android-global-root',
        category: 'saves',
        source: sourceKind,
        path: rootDir,
        exists: true,
        accountId: src.accountId,
      });

      const pkgBase = isXd
        ? '/storage/emulated/0/Android/data/com.xd.terraria'
        : '/storage/emulated/0/Android/data/com.and.games505.TerrariaPaid';
      const patchPath = `${pkgBase}/files/il2cpp/Metadata`;
      if (!seen.has(patchPath)) {
        seen.add(patchPath);
        paths.push({
          id: isXd ? 'android-xd-patch' : 'android-global-patch',
          category: 'patch',
          source: sourceKind,
          path: patchPath,
          exists: true,
        });
      }
    };

    for (const s of playerDiscovery.sources) {
      pushSource(s);
    }

    return {
      installed: playerDiscovery.installed,
      running: playerDiscovery.running,
      granted: playerDiscovery.granted,
      paths,
    };
  } catch {
    return { installed: false, running: false, granted: false, paths: [] };
  }
}

export async function requestAndroidGuideShizuku(): Promise<boolean> {
  if (!isAndroidNativeApp()) return false;
  return authorizeAndroidShizuku();
}

/**
 * 安卓端用 TerraFlora 内置 Shizuku 文件浏览器打开指定目录。
 */
export async function browseAndroidGuideFolder(path: string): Promise<void> {
  if (!isAndroidNativeApp()) return;
  await openAndroidShizukuBrowser({
    kind: 'player',
    mode: 'folder',
    initialPath: path,
  });
}

/**
 * 安卓端调起系统“打开方式”交由第三方或系统文件管理器打开指定目录。
 */
export async function openAndroidGuideFolderExternal(
  path: string,
  chooserTitle?: string
): Promise<{ opened: boolean; method: 'chooser' | 'tree' | 'none' }> {
  if (!isAndroidNativeApp()) {
    return { opened: false, method: 'none' };
  }
  return openAndroidFolderExternal(path, chooserTitle);
}
