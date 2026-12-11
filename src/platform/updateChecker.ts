import { reactive } from 'vue';
import { Capacitor } from '@capacitor/core';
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
  try {
    const data = await fetchJsonWithTimeout(`${UPDATE_CHECK_URL}?t=${Date.now()}`);
    if (typeof data?.version === 'string' && parseSemver(data.version)) {
      return data.version.trim().replace(/^v/i, '');
    }
  } catch {
  }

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
  throw new Error('未能获取最新版本信息');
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
      updateState.error = err?.name === 'AbortError' ? '检查超时，请稍后再试' : err?.message || '检查更新失败';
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
        { label: '加速节点', url: mirrorUrl },
        { label: '官方', url: officialUrl },
      ]
    : [
        { label: '官方', url: officialUrl },
        ...(mirrorUrl ? [{ label: '加速节点', url: mirrorUrl }] : []),
      ];

  const failures: string[] = [];
  for (const { label, url } of candidates) {
    try {
      const text = await fetchTextWithTimeout(url, 8000);
      const sha = parseSha256Sums(text, fileName);
      if (sha) return sha;
      failures.push(`${label}: 校验文件中缺少 ${fileName}`);
    } catch (err: any) {
      const reason = err?.name === 'AbortError'
        ? '请求超时'
        : err?.message || String(err) || '未知错误';
      failures.push(`${label}: ${reason}`);
    }
  }
  const detail = failures.join('；');
  console.warn('[TerraFlora update] 获取 SHA256SUMS.txt 失败:', detail);
  throw new Error(
    detail
      ? `未能获取新版安装包 SHA-256 校验摘要（${detail}），请改用网页下载`
      : '未能获取新版安装包 SHA-256 校验摘要，请改用网页下载'
  );
}

function normalizeProgressPhase(raw: string): UpdateDownloadPhase {
  if (raw === 'verifying') return 'verifying';
  if (raw === 'installing') return 'installing';
  return 'downloading';
}

export async function startInAppUpdate(useMirror: boolean): Promise<void> {
  if (updateState.downloading || !updateState.latestVersion) return;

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
    updateState.installError = err?.message || String(err) || '应用内更新失败';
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
      updateState.installError = '尚未允许安装未知来源应用，请在系统设置授权后重试';
    } else {
      updateState.phase = 'idle';
    }
  } catch (err: any) {
    updateState.installError = err?.message || String(err) || '拉起安装器失败';
  }
}
