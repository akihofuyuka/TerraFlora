export const SITE_URL = 'https://terraflora.top/';
export const REPO_URL = 'https://github.com/akihofuyuka/TerraFlora';
export const RELEASES_LATEST_URL = `${REPO_URL}/releases/latest`;
export const UPDATE_CHECK_URL = `${SITE_URL}version.json`;
export const GITHUB_LATEST_API_URL = 'https://api.github.com/repos/akihofuyuka/TerraFlora/releases/latest';

export const DL_PROXY_ORIGIN = 'https://dl.terraflora.top';

function normalizedProxyOrigin(): string {
  return DL_PROXY_ORIGIN.trim().replace(/\/+$/, '');
}

export const HAS_DOWNLOAD_MIRROR = Boolean(normalizedProxyOrigin());
export const PROXY_LATEST_API_URL = HAS_DOWNLOAD_MIRROR
  ? `${normalizedProxyOrigin()}/api/latest`
  : null;

/** Android Release 证书 SHA-256 指纹，留空时不单独展示 */
export const ANDROID_SIGNING_SHA256 = 'ae6687c7337f6ce40eeceeceee001ca2f16fe32d2ba2c39be99ec7d589b47a05';

export interface ClientDownloadItem {
  id: 'android' | 'windows' | 'macos' | 'linux';
  label: string;
  fileName: string;
  officialUrl: string;
  mirrorUrl: string | null;
}

export function buildLatestMirrorUrl(fileName: string): string | null {
  const origin = normalizedProxyOrigin();
  return origin ? `${origin}/download/latest/${encodeURIComponent(fileName)}` : null;
}

export function buildReleaseDownloadUrl(version: string, fileName: string, useMirror: boolean): string {
  const cleanTag = version.trim().replace(/^v/i, '');
  if (useMirror) {
    const origin = normalizedProxyOrigin();
    if (origin) {
      return `${origin}/download/v${encodeURIComponent(cleanTag)}/${encodeURIComponent(fileName)}`;
    }
  }
  return `${REPO_URL}/releases/download/v${encodeURIComponent(cleanTag)}/${encodeURIComponent(fileName)}`;
}

const CLIENT_SPECS: ReadonlyArray<{
  id: 'android' | 'windows' | 'macos' | 'linux';
  label: string;
  fileName: string;
}> = [
  { id: 'android', label: 'Android APK', fileName: 'TerraFlora-android-release.apk' },
  { id: 'windows', label: 'Windows x64', fileName: 'TerraFlora-windows-x64-portable.exe' },
  { id: 'macos', label: 'macOS (Universal DMG)', fileName: 'TerraFlora-macos-universal.dmg' },
  { id: 'linux', label: 'Linux x64 (AppImage)', fileName: 'TerraFlora-linux-x64.AppImage' },
];

export const CLIENT_DOWNLOADS: ClientDownloadItem[] = CLIENT_SPECS.map((spec) => {
  const officialUrl = `${RELEASES_LATEST_URL}/download/${spec.fileName}`;
  return {
    ...spec,
    officialUrl,
    mirrorUrl: buildLatestMirrorUrl(spec.fileName),
  };
});
