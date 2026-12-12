/**
 * TerraFlora GitHub Release / API 反向代理 (Cloudflare Worker, dl.terraflora.top)
 * 仅放行 akihofuyuka/TerraFlora 仓库，支持固定入口与前缀拼接式、流式透传、边缘缓存复用与断点续传。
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

const USER_AGENT = 'TerraFlora-Worker-Proxy/1.2';
const MAX_REDIRECTS = 5;
const MAX_CACHEABLE_BYTES = 50 * 1024 * 1024;
const LATEST_TAG_TTL = 300;
const RELEASE_ASSET_TTL = 86400;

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
    const tagAssetMatch = /^\/[^/]+\/[^/]+\/releases\/download\/([^/]+)\/([^/]+)$/i.exec(target.pathname);
    if (pathLower.startsWith(`${ALLOWED_REPO_PREFIX}releases/download/`) && tagAssetMatch) {
      const tag = safeDecode(tagAssetMatch[1]);
      const fileName = safeDecode(tagAssetMatch[2]);
      if (!tag || !fileName || !isSafeSegment(tag) || !isSafeSegment(fileName)) return null;
      return {
        url: target.toString(),
        kind: 'release',
        tag,
        fileName,
        isLatestAlias: false,
        cacheTtl: RELEASE_ASSET_TTL,
        immutable: true,
      };
    }
    const latestAssetMatch = /^\/[^/]+\/[^/]+\/releases\/latest\/download\/([^/]+)$/i.exec(target.pathname);
    if (pathLower.startsWith(`${ALLOWED_REPO_PREFIX}releases/latest/download/`) && latestAssetMatch) {
      const fileName = safeDecode(latestAssetMatch[1]);
      if (!fileName || !isSafeSegment(fileName)) return null;
      return {
        url: target.toString(),
        kind: 'release',
        fileName,
        isLatestAlias: true,
        cacheTtl: LATEST_TAG_TTL,
        immutable: false,
      };
    }
    return null;
  }

  if (host === 'api.github.com') {
    const apiPrefix = `/repos${ALLOWED_REPO_PREFIX}releases`;
    if (pathLower === apiPrefix || pathLower.startsWith(`${apiPrefix}/`)) {
      return { url: target.toString(), kind: 'api', cacheTtl: LATEST_TAG_TTL, immutable: false };
    }
    return null;
  }

  if (host === 'raw.githubusercontent.com' && pathLower.startsWith(ALLOWED_REPO_PREFIX)) {
    return { url: target.toString(), kind: 'raw', cacheTtl: LATEST_TAG_TTL, immutable: false };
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
      cacheTtl: LATEST_TAG_TTL,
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
      fileName,
      isLatestAlias: true,
      cacheTtl: LATEST_TAG_TTL,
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
      tag,
      fileName,
      isLatestAlias: false,
      cacheTtl: RELEASE_ASSET_TTL,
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
      cacheTtl: LATEST_TAG_TTL,
      immutable: false,
    };
  }

  return parsePrefixedTarget(pathname, search);
}

/**
 * 解析当前最新 Release tag（边缘短缓存 5 分钟），让 /download/latest/* 复用对应固定版本的 24h 大文件缓存。
 * 使用 github.com/releases/latest 的 302 Location，不消耗 GitHub API 匿名限额。
 */
async function resolveLatestTag(origin, cache, ctx) {
  const tagKey = new Request(`${origin}/__internal/latest-tag`, { method: 'GET' });
  const cachedTag = await cache.match(tagKey);
  if (cachedTag) {
    const tag = (await cachedTag.text()).trim();
    if (isSafeSegment(tag)) return tag;
  }

  const res = await fetch(`https://github.com/${ALLOWED_OWNER}/${ALLOWED_REPO}/releases/latest`, {
    method: 'HEAD',
    headers: { 'User-Agent': USER_AGENT },
    redirect: 'manual',
  });
  await res.body?.cancel();

  const location = res.headers.get('Location');
  if (!location) return null;
  const match = /\/releases\/tag\/([^/?#]+)/i.exec(location);
  const tag = match ? safeDecode(match[1]) : null;
  if (!tag || !isSafeSegment(tag)) return null;

  ctx.waitUntil(
    cache.put(
      tagKey,
      new Response(tag, {
        status: 200,
        headers: { 'Cache-Control': `public, max-age=${LATEST_TAG_TTL}` },
      })
    )
  );
  return tag;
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

    const cache = caches.default;

    // /download/latest/<file> 先解析当前最新 tag，共享对应固定版本的 24h 边缘大文件缓存
    let upstreamUrl = resolved.url;
    let edgeCacheUrl = `${url.origin}${url.pathname}`;
    let edgeCacheTtl = resolved.cacheTtl;
    let edgeImmutable = resolved.immutable;

    if (resolved.kind === 'release' && resolved.fileName) {
      let effectiveTag = resolved.tag || null;
      if (resolved.isLatestAlias) {
        effectiveTag = await resolveLatestTag(url.origin, cache, ctx);
        if (effectiveTag) {
          upstreamUrl = `https://github.com/${ALLOWED_OWNER}/${ALLOWED_REPO}/releases/download/${encodeURIComponent(effectiveTag)}/${encodeURIComponent(resolved.fileName)}`;
        }
      }
      if (effectiveTag) {
        edgeCacheUrl = `${url.origin}/download/${encodeURIComponent(effectiveTag)}/${encodeURIComponent(resolved.fileName)}`;
        edgeCacheTtl = RELEASE_ASSET_TTL;
        edgeImmutable = true;
      }
    }

    // 返回给客户端的 Cache-Control：latest 别名始终短缓存，固定版本可长缓存
    const clientCacheControl = resolved.immutable
      ? `public, max-age=${resolved.cacheTtl}, immutable`
      : `public, max-age=${resolved.cacheTtl}`;

    const cacheMatchReq = new Request(edgeCacheUrl, {
      method: request.method,
      headers: request.headers,
    });

    const cached = await cache.match(cacheMatchReq);
    if (cached) {
      const hitHeaders = withCorsHeaders(new Headers(cached.headers));
      hitHeaders.set('Cache-Control', clientCacheControl);
      hitHeaders.set('X-Cache', 'HIT');
      return new Response(request.method === 'HEAD' ? null : cached.body, {
        status: cached.status,
        statusText: cached.statusText,
        headers: hitHeaders,
      });
    }

    const upstream = await fetchWithValidatedRedirects(
      upstreamUrl,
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

    outHeaders.set('X-Content-Type-Options', 'nosniff');
    outHeaders.set('X-Cache', 'MISS');

    const contentLength = Number(outHeaders.get('content-length') || '0');
    const withinLimit = !Number.isFinite(contentLength) || contentLength <= MAX_CACHEABLE_BYTES;
    const shouldStoreEdgeCache = request.method === 'GET' && upstream.status === 200 && withinLimit;

    if (shouldStoreEdgeCache) {
      // 存入边缘缓存时使用边缘 TTL（例如固定版本 24h），返回给客户端使用 clientCacheControl
      const edgeCacheControl = edgeImmutable
        ? `public, max-age=${edgeCacheTtl}, immutable`
        : `public, max-age=${edgeCacheTtl}`;

      const clientHeaders = new Headers(outHeaders);
      clientHeaders.set('Cache-Control', clientCacheControl);

      const responseForClient = new Response(upstream.body, {
        status: upstream.status,
        statusText: upstream.statusText,
        headers: clientHeaders,
      });

      const cacheCopy = responseForClient.clone();
      const cacheHeaders = new Headers(cacheCopy.headers);
      cacheHeaders.set('Cache-Control', edgeCacheControl);
      const responseForCache = new Response(cacheCopy.body, {
        status: cacheCopy.status,
        statusText: cacheCopy.statusText,
        headers: cacheHeaders,
      });

      const cacheKey = new Request(edgeCacheUrl, { method: 'GET' });
      ctx.waitUntil(cache.put(cacheKey, responseForCache));
      return responseForClient;
    }

    outHeaders.set('Cache-Control', clientCacheControl);
    return new Response(request.method === 'HEAD' ? null : upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: outHeaders,
    });
  },
};
