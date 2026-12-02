export const REPO_URL = 'https://github.com/akihofuyuka/TerraFlora';
export const RELEASES_LATEST_URL = `${REPO_URL}/releases/latest`;
export const UPDATE_CHECK_URL = 'https://terraflora-8cm.pages.dev/version.json';
export const GITHUB_LATEST_API_URL = 'https://api.github.com/repos/akihofuyuka/TerraFlora/releases/latest';

/** 第三方公共镜像前缀，留空时不显示备用镜像入口 */
export const MIRROR_PREFIX = 'https://ghfast.top';

/** Android Release 证书 SHA-256 指纹，留空时不单独展示 */
export const ANDROID_SIGNING_SHA256 = 'ae6687c7337f6ce40eeceeceee001ca2f16fe32d2ba2c39be99ec7d589b47a05';

export interface ClientDownloadItem {
  id: 'android' | 'windows';
  label: string;
  fileName: string;
  officialUrl: string;
  mirrorUrl: string | null;
}

function buildMirrorUrl(officialUrl: string): string | null {
  const prefix = MIRROR_PREFIX.trim().replace(/\/+$/, '');
  return prefix ? `${prefix}/${officialUrl}` : null;
}

const CLIENT_SPECS: ReadonlyArray<{
  id: 'android' | 'windows';
  label: string;
  fileName: string;
}> = [
  { id: 'android', label: 'Android APK', fileName: 'TerraFlora-android-release.apk' },
  { id: 'windows', label: 'Windows x64', fileName: 'TerraFlora-windows-x64-portable.exe' },
];

export const CLIENT_DOWNLOADS: ClientDownloadItem[] = CLIENT_SPECS.map((spec) => {
  const officialUrl = `${RELEASES_LATEST_URL}/download/${spec.fileName}`;
  return {
    ...spec,
    officialUrl,
    mirrorUrl: buildMirrorUrl(officialUrl),
  };
});
