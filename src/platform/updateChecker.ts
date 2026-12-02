import { reactive } from 'vue';
import { Capacitor } from '@capacitor/core';
import { GITHUB_LATEST_API_URL, UPDATE_CHECK_URL } from '@/config/downloads';

const AUTO_CHECK_KEY = 'terraflora.lastUpdateCheck';
const AUTO_CHECK_INTERVAL_MS = 12 * 60 * 60 * 1000;

export const updateState = reactive({
  checking: false,
  latestVersion: null as string | null,
  hasUpdate: false,
  checkedAt: 0,
  error: null as string | null,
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

async function fetchJsonWithTimeout(url: string, timeoutMs = 6000): Promise<any> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal, cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchLatestVersion(): Promise<string> {
  try {
    const data = await fetchJsonWithTimeout(`${UPDATE_CHECK_URL}?t=${Date.now()}`);
    if (typeof data?.version === 'string' && parseSemver(data.version)) {
      return data.version.trim().replace(/^v/i, '');
    }
  } catch {
  }

  const gh = await fetchJsonWithTimeout(GITHUB_LATEST_API_URL);
  if (typeof gh?.tag_name === 'string' && parseSemver(gh.tag_name)) {
    return gh.tag_name.trim().replace(/^v/i, '');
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
