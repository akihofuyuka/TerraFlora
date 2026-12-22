import { Capacitor, registerPlugin } from '@capacitor/core';
import { t } from '@/i18n';

export interface WebDavConfig {
  url: string;
  username: string;
  password: string;
}

export interface WebDavBackupItem {
  name: string;
  href: string;
  size: number;
  modifiedMs: number;
}

interface NativeWebDavResponse {
  status: number;
  ok: boolean;
  bodyBase64: string;
  error?: string;
}

interface AndroidWebDavPlugin {
  webdavRequest(options: {
    method: string;
    url: string;
    username: string;
    password: string;
    depth?: string;
    contentType?: string;
    bodyBase64?: string;
  }): Promise<NativeWebDavResponse>;
}

const AndroidSaveStorage = registerPlugin<AndroidWebDavPlugin>('SaveStorage');

const WEBDAV_CONFIG_KEY = 'terraflora.webdav.config.v1';
export const MAX_WEBDAV_BYTES = 1024 * 1024 * 1024; // 1 GB（与桌面端/安卓端响应上限一致）

export const DEFAULT_WEBDAV_CONFIG: WebDavConfig = {
  url: '',
  username: '',
  password: '',
};

export function loadWebDavConfig(): WebDavConfig {
  try {
    const raw = localStorage.getItem(WEBDAV_CONFIG_KEY);
    if (!raw) return { ...DEFAULT_WEBDAV_CONFIG };
    const parsed = JSON.parse(raw) as Partial<WebDavConfig>;
    return {
      url: typeof parsed.url === 'string' ? parsed.url : '',
      username: typeof parsed.username === 'string' ? parsed.username : '',
      password: typeof parsed.password === 'string' ? parsed.password : '',
    };
  } catch {
    return { ...DEFAULT_WEBDAV_CONFIG };
  }
}

export function saveWebDavConfig(config: WebDavConfig): void {
  try {
    localStorage.setItem(
      WEBDAV_CONFIG_KEY,
      JSON.stringify({
        url: config.url.trim(),
        username: config.username.trim(),
        password: config.password,
      })
    );
  } catch {
    // ignore storage errors
  }
}

export function isWebDavConfigured(config: WebDavConfig): boolean {
  return Boolean(config.url.trim() && config.username.trim() && config.password);
}

function getWebDavTransport(): 'tauri' | 'android' | 'web' {
  if (typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window) return 'tauri';
  if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android') return 'android';
  return 'web';
}

export function supportsNativeWebDav(): boolean {
  return getWebDavTransport() !== 'web';
}

function normalizeBaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(trimmed)) {
    throw new Error(t('errors.webdav.invalidUrl'));
  }
  return trimmed;
}

function buildRemoteUrl(config: WebDavConfig, fileName?: string): string {
  const base = normalizeBaseUrl(config.url);
  if (!fileName) return `${base}/`;
  return `${base}/${encodeURIComponent(fileName)}`;
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToUint8(b64: string): Uint8Array {
  if (!b64) return new Uint8Array(0);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function utf8ToBase64(text: string): string {
  return uint8ToBase64(new TextEncoder().encode(text));
}

async function rawWebDavRequest(options: {
  method: string;
  url: string;
  username: string;
  password: string;
  depth?: string;
  contentType?: string;
  bodyBytes?: Uint8Array;
}): Promise<{ status: number; ok: boolean; bodyBytes: Uint8Array; error?: string }> {
  const transport = getWebDavTransport();
  const bodyBase64 = options.bodyBytes ? uint8ToBase64(options.bodyBytes) : undefined;

  if (transport === 'tauri') {
    const { invoke } = await import('@tauri-apps/api/core');
    const res = await invoke<{
      status: number;
      ok: boolean;
      body_base64: string;
      error?: string | null;
    }>('webdav_request', {
      req: {
        method: options.method,
        url: options.url,
        username: options.username,
        password: options.password,
        depth: options.depth ?? null,
        content_type: options.contentType ?? null,
        body_base64: bodyBase64 ?? null,
      },
    });
    return {
      status: res.status,
      ok: res.ok,
      bodyBytes: base64ToUint8(res.body_base64 || ''),
      error: res.error ?? undefined,
    };
  }

  if (transport === 'android') {
    const res = await AndroidSaveStorage.webdavRequest({
      method: options.method,
      url: options.url,
      username: options.username,
      password: options.password,
      depth: options.depth,
      contentType: options.contentType,
      bodyBase64,
    });
    return {
      status: res.status,
      ok: res.ok,
      bodyBytes: base64ToUint8(res.bodyBase64 || ''),
      error: res.error,
    };
  }

  // Web 回退（仅适用于已配置 CORS 的自建 WebDAV）
  const headers: Record<string, string> = {
    Authorization: `Basic ${utf8ToBase64(`${options.username}:${options.password}`)}`,
  };
  if (options.depth !== undefined) headers.Depth = options.depth;
  if (options.contentType) headers['Content-Type'] = options.contentType;
  let body: ArrayBuffer | undefined;
  if (options.bodyBytes) {
    const copy = new Uint8Array(options.bodyBytes.byteLength);
    copy.set(options.bodyBytes);
    body = copy.buffer;
  }
  const resp = await fetch(options.url, {
    method: options.method,
    headers,
    body,
  });
  let buf: Uint8Array;
  if (resp.body && typeof resp.body.getReader === 'function') {
    const reader = resp.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (!value || value.length === 0) continue;
      total += value.length;
      if (total > MAX_WEBDAV_BYTES) {
        await reader.cancel().catch(() => {});
        throw new Error(t('errors.webdav.responseTooLarge'));
      }
      chunks.push(value);
    }
    buf = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      buf.set(chunk, offset);
      offset += chunk.length;
    }
  } else {
    buf = new Uint8Array(await resp.arrayBuffer());
    if (buf.length > MAX_WEBDAV_BYTES) {
      throw new Error(t('errors.webdav.responseTooLarge'));
    }
  }
  return { status: resp.status, ok: resp.ok, bodyBytes: buf };
}

function formatHttpError(method: string, status: number, bodyBytes: Uint8Array, fallback?: string): string {
  let detail = '';
  try {
    detail = new TextDecoder('utf-8')
      .decode(bodyBytes.subarray(0, 240))
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 140);
  } catch {
    detail = '';
  }
  const base = fallback || t('errors.webdav.requestFailed', { method, status });
  return detail ? `${base} - ${detail}` : base;
}

/** 确保远端目录存在（先 PROPFIND 探测，不存在时再 MKCOL） */
export async function ensureWebDavRemoteDir(config: WebDavConfig): Promise<void> {
  const targetUrl = buildRemoteUrl(config);
  const probe = await rawWebDavRequest({
    method: 'PROPFIND',
    url: targetUrl,
    username: config.username.trim(),
    password: config.password,
    depth: '0',
    contentType: 'application/xml; charset=utf-8',
    bodyBytes: new TextEncoder().encode(
      '<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:"><d:prop><d:resourcetype/></d:prop></d:propfind>'
    ),
  });
  if (probe.status >= 200 && probe.status < 300) {
    return;
  }
  if (probe.status === 401 || probe.status === 403) {
    throw new Error(formatHttpError('PROPFIND', probe.status, probe.bodyBytes, t('errors.webdav.authFailed', { status: probe.status })));
  }
  if (probe.status !== 404) {
    throw new Error(formatHttpError('PROPFIND', probe.status, probe.bodyBytes, probe.error));
  }

  const res = await rawWebDavRequest({
    method: 'MKCOL',
    url: targetUrl,
    username: config.username.trim(),
    password: config.password,
  });
  if (
    res.status === 201 ||
    res.status === 200 ||
    res.status === 204 ||
    res.status === 301 ||
    res.status === 302 ||
    res.status === 405 ||
    res.status === 409
  ) {
    return;
  }
  if (res.status === 401 || res.status === 403) {
    throw new Error(formatHttpError('MKCOL', res.status, res.bodyBytes, t('errors.webdav.authFailed', { status: res.status })));
  }
  throw new Error(formatHttpError('MKCOL', res.status, res.bodyBytes, res.error));
}

const XML_ENTITY_MAP: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};

function decodeXmlEntities(text: string): string {
  return text.replace(/&(amp|lt|gt|quot|apos);/g, (_, k: string) => XML_ENTITY_MAP[k] ?? `&${k};`);
}

function extractTagValues(block: string, localTag: string): string[] {
  const re = new RegExp(
    `<(?:[a-zA-Z0-9_-]+:)?${localTag}(?:\\s[^>]*)?(?<!/)>([^<]*)<\\/(?:[a-zA-Z0-9_-]+:)?${localTag}\\s*>`,
    'gi'
  );
  const out: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = re.exec(block)) !== null) {
    const val = decodeXmlEntities(match[1].trim());
    if (val) out.push(val);
  }
  return out;
}

/** 解析 WebDAV PROPFIND XML 响应（纯文本解析，兼容浏览器、WebView 与 Node 测试环境） */
export function parsePropfindXml(xmlText: string): WebDavBackupItem[] {
  const respRe = /<(?:[a-zA-Z0-9_-]+:)?response\b[^>]*>([\s\S]*?)<\/(?:[a-zA-Z0-9_-]+:)?response>/gi;
  const items: WebDavBackupItem[] = [];
  let match: RegExpExecArray | null;

  while ((match = respRe.exec(xmlText)) !== null) {
    const block = match[1];
    const hrefs = extractTagValues(block, 'href');
    const href = hrefs[0] || '';
    if (!href || href.endsWith('/')) continue;

    const cleanHref = href.split('?')[0].replace(/\/+$/, '');
    const rawName = cleanHref.slice(cleanHref.lastIndexOf('/') + 1);
    let name = rawName;
    try {
      name = decodeURIComponent(rawName);
    } catch {
      // keep raw
    }
    if (!name.toLowerCase().endsWith('.zip')) continue;

    const lengths = extractTagValues(block, 'getcontentlength')
      .map((s) => Number(s))
      .filter((n) => Number.isFinite(n) && n >= 0);
    const size = lengths.find((n) => n > 0) ?? lengths[0] ?? 0;

    const modText = extractTagValues(block, 'getlastmodified')[0] || '';
    const parsedTime = modText ? Date.parse(modText) : 0;
    const modifiedMs = Number.isFinite(parsedTime) ? parsedTime : 0;

    items.push({ name, href, size, modifiedMs });
  }

  return items.sort((a, b) => (b.modifiedMs - a.modifiedMs) || b.name.localeCompare(a.name));
}

/** 列出远端目录下的所有 .zip 备份包 */
export async function listWebDavBackups(config: WebDavConfig): Promise<WebDavBackupItem[]> {
  await ensureWebDavRemoteDir(config);
  const url = buildRemoteUrl(config);
  const res = await rawWebDavRequest({
    method: 'PROPFIND',
    url,
    username: config.username.trim(),
    password: config.password,
    depth: '1',
    contentType: 'application/xml; charset=utf-8',
    bodyBytes: new TextEncoder().encode(
      '<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:"><d:allprop/></d:propfind>'
    ),
  });
  if (res.status < 200 || res.status >= 300) {
    if (res.status === 401 || res.status === 403) {
      throw new Error(t('errors.webdav.authFailed', { status: res.status }));
    }
    throw new Error(res.error || t('errors.webdav.requestFailed', { method: 'PROPFIND', status: res.status }));
  }
  const xmlText = new TextDecoder('utf-8').decode(res.bodyBytes);
  return parsePropfindXml(xmlText);
}

/** 上传 .zip 备份包到 WebDAV */
export async function uploadWebDavBackup(
  config: WebDavConfig,
  fileName: string,
  bytes: Uint8Array
): Promise<void> {
  if (bytes.length > MAX_WEBDAV_BYTES) {
    throw new Error(t('errors.webdav.uploadTooLarge'));
  }
  await ensureWebDavRemoteDir(config);
  const url = buildRemoteUrl(config, fileName);
  const res = await rawWebDavRequest({
    method: 'PUT',
    url,
    username: config.username.trim(),
    password: config.password,
    contentType: 'application/zip',
    bodyBytes: bytes,
  });
  if (res.status < 200 || res.status >= 300) {
    throw new Error(res.error || t('errors.webdav.requestFailed', { method: 'PUT', status: res.status }));
  }
}

/** 从 WebDAV 下载 .zip 备份包 */
export async function downloadWebDavBackup(
  config: WebDavConfig,
  fileName: string
): Promise<Uint8Array> {
  const url = buildRemoteUrl(config, fileName);
  const res = await rawWebDavRequest({
    method: 'GET',
    url,
    username: config.username.trim(),
    password: config.password,
  });
  if (res.status < 200 || res.status >= 300) {
    throw new Error(res.error || t('errors.webdav.requestFailed', { method: 'GET', status: res.status }));
  }
  return res.bodyBytes;
}

/** 删除远端 WebDAV 备份包 */
export async function deleteWebDavBackup(
  config: WebDavConfig,
  fileName: string
): Promise<void> {
  const url = buildRemoteUrl(config, fileName);
  const res = await rawWebDavRequest({
    method: 'DELETE',
    url,
    username: config.username.trim(),
    password: config.password,
  });
  if (res.status < 200 || res.status >= 300) {
    if (res.status === 404) return;
    throw new Error(res.error || t('errors.webdav.requestFailed', { method: 'DELETE', status: res.status }));
  }
}
