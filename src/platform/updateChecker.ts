import { reactive } from 'vue';
import { Capacitor } from '@capacitor/core';
import { t } from '@/i18n';
import { formatNativeError } from '@/i18n/nativeErrors';
import {
  buildReleaseDownloadUrl,
  GITHUB_LATEST_API_URL,
  HAS_DOWNLOAD_MIRROR,
  PROXY_LATEST_API_URL,
  UPDATE_CHECK_URL,
} from '@/config/downloads';
import {
  downloadAndInstallAndroidUpdate,
  fetchHttpsTextNative,
  installDownloadedAndroidUpdate,
  onAndroidUpdateProgress,
} from './androidAdapter';

const AUTO_CHECK_KEY = 'terraflora.lastUpdateCheck';
const AUTO_CHECK_INTERVAL_MS = 12 * 60 * 60 * 1000;

export type UpdateDownloadPhase =
  | 'idle'
  | 'checksum'
  | 'downloading'
  | 'verifying'
  | 'installing'
  | 'need_permission';

export const updateState = reactive({
  checking: false,
  latestVersion: null as string | null,
  hasUpdate: false,
  checkedAt: 0,
  error: null as string | null,
  downloading: false,
  phase: 'idle' as UpdateDownloadPhase,
  progressPercent: 0,
  downloadedBytes: 0,
  totalBytes: 0,
  installError: null as string | null,
});

function parseSemver(raw: string): { nums: [number, number, number]; pre: string } | null {
  const cleaned = raw.trim().replace(/^v/i, '');
  const m = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/.exec(cleaned);
  if (!m) return null;
  return {
    nums: [Number(m[1]), Number(m[2]), Number(m[3])],
    pre: m[4] || '',
  };
}

export function compareSemver(a: string, b: string): number {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) return 0;
  for (let i = 0; i < 3; i++) {
    if (pa.nums[i] !== pb.nums[i]) return pa.nums[i] > pb.nums[i] ? 1 : -1;
  }
  if (!pa.pre && pb.pre) return 1;
  if (pa.pre && !pb.pre) return -1;
  if (pa.pre === pb.pre) return 0;
  return pa.pre > pb.pre ? 1 : -1;
}

async function fetchJsonWithTimeout(url: string, timeoutMs = 8000): Promise<any> {
  const text = await fetchTextWithTimeout(url, timeoutMs);
  return JSON.parse(text);
}

async function fetchLatestVersion(): Promise<string> {
  const releaseApiUrls = [
    ...(PROXY_LATEST_API_URL ? [PROXY_LATEST_API_URL] : []),
    GITHUB_LATEST_API_URL,
  ];
  for (const apiUrl of releaseApiUrls) {
    try {
      const gh = await fetchJsonWithTimeout(apiUrl);
      if (typeof gh?.tag_name === 'string' && parseSemver(gh.tag_name)) {
        return gh.tag_name.trim().replace(/^v/i, '');
      }
    } catch {
    }
  }

  try {
    const data = await fetchJsonWithTimeout(`${UPDATE_CHECK_URL}?t=${Date.now()}`);
    if (typeof data?.version === 'string' && parseSemver(data.version)) {
      return data.version.trim().replace(/^v/i, '');
    }
  } catch {
  }
  throw new Error(t('errors.update.fetchLatestFailed'));
}

export async function checkAppUpdate(options: { silent?: boolean } = {}): Promise<{
  latestVersion: string | null;
  hasUpdate: boolean;
  error: string | null;
}> {
  if (updateState.checking) {
    return {
      latestVersion: updateState.latestVersion,
      hasUpdate: updateState.hasUpdate,
      error: updateState.error,
    };
  }

  updateState.checking = true;
  updateState.error = null;
  const currentVersion = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '0.0.0';

  try {
    const latest = await fetchLatestVersion();
    updateState.latestVersion = latest;
    updateState.hasUpdate = compareSemver(latest, currentVersion) > 0;
    updateState.checkedAt = Date.now();
  } catch (err: any) {
    if (!options.silent) {
      updateState.error =
        err?.name === 'AbortError'
          ? t('errors.update.checkTimeout')
          : formatNativeError(err, 'errors.update.checkFailed');
    }
  } finally {
    updateState.checking = false;
  }

  return {
    latestVersion: updateState.latestVersion,
    hasUpdate: updateState.hasUpdate,
    error: updateState.error,
  };
}

export async function autoCheckAppUpdate(): Promise<void> {
  const isNative =
    Capacitor.isNativePlatform() ||
    (typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window);
  if (!isNative) return;

  try {
    const prev = Number(localStorage.getItem(AUTO_CHECK_KEY) || '0');
    if (prev > 0 && Date.now() - prev < AUTO_CHECK_INTERVAL_MS) return;
    localStorage.setItem(AUTO_CHECK_KEY, String(Date.now()));
  } catch {
  }

  await checkAppUpdate({ silent: true });
}

export function parseSha256Sums(text: string, fileName: string): string | null {
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const match = /^([0-9a-fA-F]{64})\s+[* ]?(.+)$/.exec(line);
    if (!match) continue;
    const entryName = match[2].trim().split(/[\\/]/).pop();
    if (entryName === fileName) {
      return match[1].toLowerCase();
    }
  }
  return null;
}

async function fetchTextWithTimeout(url: string, timeoutMs = 8000): Promise<string> {
  if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android') {
    return await fetchHttpsTextNative(url);
  }
  if (typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window) {
    const { invoke } = await import('@tauri-apps/api/core');
    return await invoke<string>('fetch_https_text', { url });
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal, cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchReleaseSha256(
  version: string,
  fileName: string,
  preferMirror: boolean
): Promise<string> {
  const officialUrl = buildReleaseDownloadUrl(version, 'SHA256SUMS.txt', false);
  const mirrorUrl = HAS_DOWNLOAD_MIRROR
    ? buildReleaseDownloadUrl(version, 'SHA256SUMS.txt', true)
    : null;
  const candidates: Array<{ label: string; url: string }> = preferMirror && mirrorUrl
    ? [
        { label: t('errors.update.sourceMirror'), url: mirrorUrl },
        { label: t('errors.update.sourceOfficial'), url: officialUrl },
      ]
    : [
        { label: t('errors.update.sourceOfficial'), url: officialUrl },
        ...(mirrorUrl ? [{ label: t('errors.update.sourceMirror'), url: mirrorUrl }] : []),
      ];

  const failures: string[] = [];
  for (const { label, url } of candidates) {
    try {
      const text = await fetchTextWithTimeout(url, 8000);
      const sha = parseSha256Sums(text, fileName);
      if (sha) return sha;
      failures.push(`${label}: ${t('errors.update.checksumMissingFile', { fileName })}`);
    } catch (err: any) {
      const reason = err?.name === 'AbortError'
        ? t('errors.update.requestTimeout')
        : formatNativeError(err, 'errors.runtime.unknownError');
      failures.push(`${label}: ${reason}`);
    }
  }
  const detail = failures.join('; ');
  console.warn('[TerraFlora update] 获取 SHA256SUMS.txt 失败:', detail);
  throw new Error(
    detail
      ? t('errors.update.checksumFetchFailedDetail', { detail })
      : t('errors.update.checksumFetchFailed')
  );
}

function normalizeProgressPhase(raw: string): UpdateDownloadPhase {
  if (raw === 'verifying') return 'verifying';
  if (raw === 'installing') return 'installing';
  return 'downloading';
}

export function supportsInAppUpdate(): boolean {
  if (typeof window === 'undefined') return false;
  if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android') return true;
  if (!('__TAURI_INTERNALS__' in window)) return false;
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  return /Windows/i.test(ua);
}

export async function startInAppUpdate(useMirror: boolean): Promise<void> {
  if (updateState.downloading || !updateState.latestVersion) return;
  if (!supportsInAppUpdate()) return;

  const currentVersion = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '0.0.0';
  if (compareSemver(updateState.latestVersion, currentVersion) <= 0) {
    updateState.hasUpdate = false;
    return;
  }

  const isAndroid = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
  if (!isAndroid && !isTauri) return;

  const version = updateState.latestVersion;
  const fileName = isAndroid
    ? 'TerraFlora-android-release.apk'
    : 'TerraFlora-windows-x64-portable.exe';
  const downloadUrl = buildReleaseDownloadUrl(version, fileName, useMirror);

  updateState.downloading = true;
  updateState.phase = 'checksum';
  updateState.progressPercent = 0;
  updateState.downloadedBytes = 0;
  updateState.totalBytes = 0;
  updateState.installError = null;

  let cleanupListener: (() => void | Promise<void>) | null = null;
  let keptNeedPermission = false;

  try {
    const expectedSha256 = await fetchReleaseSha256(version, fileName, useMirror);
    updateState.phase = 'downloading';

    if (isAndroid) {
      const handle = await onAndroidUpdateProgress((ev) => {
        updateState.phase = normalizeProgressPhase(ev.phase);
        updateState.downloadedBytes = ev.downloaded ?? 0;
        updateState.totalBytes = ev.total ?? 0;
        updateState.progressPercent = ev.percent ?? 0;
      });
      cleanupListener = () => handle.remove();

      const res = await downloadAndInstallAndroidUpdate({
        url: downloadUrl,
        fileName: `TerraFlora-v${version}.apk`,
        expectedSha256,
      });
      if (res.status === 'need_install_permission') {
        keptNeedPermission = true;
        updateState.phase = 'need_permission';
      } else {
        updateState.phase = 'idle';
      }
      return;
    }

    const [{ invoke }, { listen }] = await Promise.all([
      import('@tauri-apps/api/core'),
      import('@tauri-apps/api/event'),
    ]);
    const unlisten = await listen<{
      phase: string;
      downloaded: number;
      total: number;
      percent: number;
    }>('update-download-progress', (event) => {
      const p = event.payload;
      updateState.phase = normalizeProgressPhase(p.phase);
      updateState.downloadedBytes = p.downloaded ?? 0;
      updateState.totalBytes = p.total ?? 0;
      updateState.progressPercent = p.percent ?? 0;
    });
    cleanupListener = unlisten;

    await invoke<string>('download_and_apply_update', {
      url: downloadUrl,
      expectedSha256,
    });
    updateState.phase = 'installing';
  } catch (err: any) {
    updateState.installError = formatNativeError(err, 'errors.update.inAppFailed');
    updateState.phase = 'idle';
  } finally {
    if (cleanupListener) {
      try {
        await cleanupListener();
      } catch {
      }
    }
    updateState.downloading = false;
    if (!keptNeedPermission && updateState.phase !== 'installing') {
      updateState.phase = 'idle';
    }
  }
}

export async function resumeAndroidInstall(): Promise<void> {
  updateState.installError = null;
  try {
    const res = await installDownloadedAndroidUpdate();
    if (res.status === 'need_install_permission') {
      updateState.phase = 'need_permission';
      updateState.installError = t('errors.update.androidPermissionRequired');
    } else {
      updateState.phase = 'idle';
    }
  } catch (err: any) {
    updateState.installError = formatNativeError(err, 'errors.update.androidInstallerFailed');
  }
}
