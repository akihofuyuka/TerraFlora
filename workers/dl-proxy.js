/**
 * TerraFlora GitHub Release / API 反向代理 (Cloudflare Worker, dl.terraflora.top)
 * 仅放行 akihofuyuka/TerraFlora 仓库，支持固定入口与前缀拼接式、流式透传、边缘缓存与断点续传。
 */

const ALLOWED_OWNER = 'akihofuyuka';
const ALLOWED_REPO = 'TerraFlora';
const ALLOWED_REPO_PREFIX = `/${ALLOWED_OWNER.toLowerCase()}/${ALLOWED_REPO.toLowerCase()}/`;

const ALLOWED_REDIRECT_HOSTS = new Set([
  'github.com',
  'api.github.com',
  'raw.githubusercontent.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'codeload.github.com',
]);

const PASS_THROUGH_RESPONSE_HEADERS = [
  'content-type',
  'content-length',
  'content-disposition',
  'content-range',
  'accept-ranges',
  'etag',
  'last-modified',
];

const USER_AGENT = 'TerraFlora-Worker-Proxy/1.1';
const MAX_REDIRECTS = 5;
const MAX_CACHEABLE_BYTES = 50 * 1024 * 1024; // 50MB 以内允许进边缘缓存（覆盖 20MB 内安装包）

function withCorsHeaders(headers = new Headers()) {
  headers.set('Access-Control-Allow-Origin', '*');
  headers.set('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  headers.set('Access-Control-Allow-Headers', 'Range, If-Range, Content-Type, If-None-Match');
  headers.set('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Content-Disposition, Accept-Ranges, ETag, X-Cache');
  return headers;
}

function jsonResponse(data, status = 200, extraHeaders = {}) {
  const headers = withCorsHeaders(new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  }));
  return new Response(JSON.stringify(data), { status, headers });
}

function isSafeSegment(seg) {
  return /^[A-Za-z0-9._-]+$/.test(seg) && seg !== '.' && seg !== '..';
}

function safeDecode(str) {
  try {
    return decodeURIComponent(str);
  } catch {
    return null;
  }
}

function hasPathTraversal(pathname) {
  const decoded = safeDecode(pathname);
  if (decoded === null) return true;
  return decoded.split('/').some((part) => part === '..');
}

function parsePrefixedTarget(pathname, search) {
  let raw = pathname.slice(1);
  if (/^https:\/[^/]/i.test(raw)) {
    raw = raw.replace(/^https:\//i, 'https://');
  }
  if (!/^https:\/\//i.test(raw)) return null;

  let target;
  try {
    target = new URL(raw + (search || ''));
  } catch {
    return null;
  }

  if (target.protocol !== 'https:' || hasPathTraversal(target.pathname)) return null;

  const host = target.hostname.toLowerCase();
  const pathLower = target.pathname.toLowerCase();

  if (host === 'github.com') {
    if (pathLower.startsWith(`${ALLOWED_REPO_PREFIX}releases/download/`)) {
      return { url: target.toString(), kind: 'release', cacheTtl: 86400, immutable: true };
    }
    if (pathLower.startsWith(`${ALLOWED_REPO_PREFIX}releases/latest/download/`)) {
      return { url: target.toString(), kind: 'release', cacheTtl: 300, immutable: false };
    }
    return null;
  }

  if (host === 'api.github.com') {
    const apiPrefix = `/repos${ALLOWED_REPO_PREFIX}releases`;
    if (pathLower === apiPrefix || pathLower.startsWith(`${apiPrefix}/`)) {
      return { url: target.toString(), kind: 'api', cacheTtl: 300, immutable: false };
    }
    return null;
  }

  if (host === 'raw.githubusercontent.com' && pathLower.startsWith(ALLOWED_REPO_PREFIX)) {
    return { url: target.toString(), kind: 'raw', cacheTtl: 300, immutable: false };
  }

  return null;
}

function resolveUpstream(url) {
  const { pathname, search } = url;

  if (pathname === '/' || pathname === '/health') {
    return { kind: 'health' };
  }

  if (pathname === '/api/latest') {
    return {
      url: `https://api.github.com/repos/${ALLOWED_OWNER}/${ALLOWED_REPO}/releases/latest`,
      kind: 'api',
      cacheTtl: 300,
      immutable: false,
    };
  }

  const latestMatch = /^\/download\/latest\/([^/]+)$/.exec(pathname);
  if (latestMatch) {
    const fileName = safeDecode(latestMatch[1]);
    if (!fileName || !isSafeSegment(fileName)) return null;
    return {
      url: `https://github.com/${ALLOWED_OWNER}/${ALLOWED_REPO}/releases/latest/download/${encodeURIComponent(fileName)}`,
      kind: 'release',
      cacheTtl: 300,
      immutable: false,
    };
  }

  const tagMatch = /^\/download\/([^/]+)\/([^/]+)$/.exec(pathname);
  if (tagMatch) {
    const tag = safeDecode(tagMatch[1]);
    const fileName = safeDecode(tagMatch[2]);
    if (!tag || !fileName || !isSafeSegment(tag) || !isSafeSegment(fileName)) return null;
    return {
      url: `https://github.com/${ALLOWED_OWNER}/${ALLOWED_REPO}/releases/download/${encodeURIComponent(tag)}/${encodeURIComponent(fileName)}`,
      kind: 'release',
      cacheTtl: 86400,
      immutable: true,
    };
  }

  const rawMatch = /^\/raw\/([^/]+)\/(.+)$/.exec(pathname);
  if (rawMatch) {
    const ref = safeDecode(rawMatch[1]);
    const rest = rawMatch[2];
    if (!ref || !isSafeSegment(ref) || hasPathTraversal(rest)) return null;
    return {
      url: `https://raw.githubusercontent.com/${ALLOWED_OWNER}/${ALLOWED_REPO}/${encodeURIComponent(ref)}/${rest}`,
      kind: 'raw',
      cacheTtl: 300,
      immutable: false,
    };
  }

  return parsePrefixedTarget(pathname, search);
}

async function fetchWithValidatedRedirects(initialUrl, method, incomingHeaders, resolved) {
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const reqHeaders = new Headers();
    reqHeaders.set('User-Agent', USER_AGENT);

    const host = new URL(currentUrl).hostname.toLowerCase();
    const isFinalAssetHost =
      host === 'objects.githubusercontent.com' ||
      host === 'release-assets.githubusercontent.com' ||
      host === 'raw.githubusercontent.com';

    if (resolved.kind === 'api') {
      reqHeaders.set('Accept', 'application/vnd.github+json');
      reqHeaders.set('X-GitHub-Api-Version', '2022-11-28');
    } else if (isFinalAssetHost || resolved.kind === 'raw') {
      const range = incomingHeaders.get('Range');
      if (range) reqHeaders.set('Range', range);
      const ifRange = incomingHeaders.get('If-Range');
      if (ifRange) reqHeaders.set('If-Range', ifRange);
      const ifNoneMatch = incomingHeaders.get('If-None-Match');
      if (ifNoneMatch) reqHeaders.set('If-None-Match', ifNoneMatch);
    }

    const fetchInit = {
      method,
      headers: reqHeaders,
      redirect: 'manual',
    };

    if (method === 'GET' && !reqHeaders.has('Range') && (resolved.kind === 'api' || resolved.kind === 'raw')) {
      fetchInit.cf = { cacheEverything: true, cacheTtl: resolved.cacheTtl };
    }

    const res = await fetch(currentUrl, fetchInit);

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('Location');
      if (!location) return res;

      let nextUrl;
      try {
        nextUrl = new URL(location, currentUrl);
      } catch {
        return jsonResponse({ error: 'Invalid redirect target' }, 502);
      }

      if (nextUrl.protocol !== 'https:' || !ALLOWED_REDIRECT_HOSTS.has(nextUrl.hostname.toLowerCase())) {
        return jsonResponse({ error: 'Blocked redirect host' }, 403);
      }

      await res.body?.cancel();
      currentUrl = nextUrl.toString();
      continue;
    }

    return res;
  }

  return jsonResponse({ error: 'Too many redirects' }, 502);
}

export default {
  async fetch(request, _env, ctx) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: withCorsHeaders() });
    }

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return jsonResponse({ error: 'Method not allowed' }, 405);
    }

    const url = new URL(request.url);
    const resolved = resolveUpstream(url);

    if (!resolved) {
      return jsonResponse({ error: 'Forbidden: path not in TerraFlora allowlist' }, 403);
    }

    if (resolved.kind === 'health') {
      return jsonResponse({
        ok: true,
        service: 'TerraFlora Release Proxy',
        repo: `${ALLOWED_OWNER}/${ALLOWED_REPO}`,
      });
    }

    // 使用规范化后的 Worker URL 作为边缘缓存键（屏蔽随机查询参数与 GitHub 临时签名变化）
    const cache = caches.default;
    const canonicalUrl = `${url.origin}${url.pathname}`;
    const cacheMatchReq = new Request(canonicalUrl, {
      method: request.method,
      headers: request.headers,
    });

    const cached = await cache.match(cacheMatchReq);
    if (cached) {
      const hitHeaders = withCorsHeaders(new Headers(cached.headers));
      hitHeaders.set('X-Cache', 'HIT');
      return new Response(request.method === 'HEAD' ? null : cached.body, {
        status: cached.status,
        statusText: cached.statusText,
        headers: hitHeaders,
      });
    }

    const upstream = await fetchWithValidatedRedirects(
      resolved.url,
      request.method,
      request.headers,
      resolved
    );

    const outHeaders = withCorsHeaders();
    for (const name of PASS_THROUGH_RESPONSE_HEADERS) {
      const val = upstream.headers.get(name);
      if (val !== null) outHeaders.set(name, val);
    }

    if (resolved.kind === 'release' && !outHeaders.has('accept-ranges') && (upstream.status === 200 || upstream.status === 206)) {
      outHeaders.set('Accept-Ranges', 'bytes');
    }

    const cacheControl = resolved.immutable
      ? `public, max-age=${resolved.cacheTtl}, immutable`
      : `public, max-age=${resolved.cacheTtl}`;
    outHeaders.set('Cache-Control', cacheControl);
    outHeaders.set('X-Content-Type-Options', 'nosniff');
    outHeaders.set('X-Cache', 'MISS');

    const response = new Response(request.method === 'HEAD' ? null : upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: outHeaders,
    });

    // 仅对完整 200 GET 且体积 <= 50MB 的响应流式 clone 写入边缘缓存（不读入内存、不缓存 206）
    const contentLength = Number(outHeaders.get('content-length') || '0');
    const withinLimit = !Number.isFinite(contentLength) || contentLength <= MAX_CACHEABLE_BYTES;
    if (request.method === 'GET' && upstream.status === 200 && withinLimit) {
      const cacheKey = new Request(canonicalUrl, { method: 'GET' });
      ctx.waitUntil(cache.put(cacheKey, response.clone()));
    }

    return response;
  },
};
