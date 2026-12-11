/**
 * TerraFlora GitHub Release / API 反向代理 (Cloudflare Worker, dl.terraflora.top)
 * 仅放行 akihofuyuka/TerraFlora 仓库，支持固定入口（/api/latest, /download/*, /raw/*）与前缀拼接式。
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

const USER_AGENT = 'TerraFlora-Worker-Proxy/1.0';
const MAX_REDIRECTS = 5;

function withCorsHeaders(headers = new Headers()) {
  headers.set('Access-Control-Allow-Origin', '*');
  headers.set('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  headers.set('Access-Control-Allow-Headers', 'Range, Content-Type, If-None-Match');
  headers.set('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Content-Disposition, ETag');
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

/**
 * 校验并规范化前缀拼接式的上游 URL
 */
function parsePrefixedTarget(pathname, search) {
  let raw = pathname.slice(1); // 去掉前导 '/'
  // 兼容某些客户端把 https:// 折叠成 https:/ 的情况
  if (/^https:\/[^/]/i.test(raw)) {
    raw = raw.replace(/^https:\//i, 'https://');
  }
  if (!/^https:\/\//i.test(raw)) {
    return null;
  }

  let target;
  try {
    target = new URL(raw + (search || ''));
  } catch {
    return null;
  }

  if (target.protocol !== 'https:') return null;
  if (hasPathTraversal(target.pathname)) return null;

  const host = target.hostname.toLowerCase();
  const pathLower = target.pathname.toLowerCase();

  if (host === 'github.com') {
    if (
      pathLower.startsWith(`${ALLOWED_REPO_PREFIX}releases/download/`) ||
      pathLower.startsWith(`${ALLOWED_REPO_PREFIX}releases/latest/download/`)
    ) {
      return { url: target.toString(), kind: 'release' };
    }
    return null;
  }

  if (host === 'api.github.com') {
    const apiPrefix = `/repos${ALLOWED_REPO_PREFIX}releases`;
    if (pathLower === apiPrefix || pathLower.startsWith(`${apiPrefix}/`)) {
      return { url: target.toString(), kind: 'api' };
    }
    return null;
  }

  if (host === 'raw.githubusercontent.com') {
    if (pathLower.startsWith(ALLOWED_REPO_PREFIX)) {
      return { url: target.toString(), kind: 'raw' };
    }
    return null;
  }

  return null;
}

/**
 * 将请求路径映射为受白名单保护的上游目标 URL
 */
function resolveUpstream(url) {
  const { pathname, search } = url;

  if (pathname === '/' || pathname === '/health') {
    return { kind: 'health' };
  }

  // 1) 固定入口：最新版本 API
  if (pathname === '/api/latest') {
    return {
      url: `https://api.github.com/repos/${ALLOWED_OWNER}/${ALLOWED_REPO}/releases/latest`,
      kind: 'api',
    };
  }

  // 2) 固定入口：最新 Release 文件下载 /download/latest/<fileName>
  const latestMatch = /^\/download\/latest\/([^/]+)$/.exec(pathname);
  if (latestMatch) {
    const fileName = safeDecode(latestMatch[1]);
    if (!fileName || !isSafeSegment(fileName)) return null;
    return {
      url: `https://github.com/${ALLOWED_OWNER}/${ALLOWED_REPO}/releases/latest/download/${encodeURIComponent(fileName)}`,
      kind: 'release',
    };
  }

  // 3) 固定入口：指定版本 Release 文件下载 /download/<tag>/<fileName>
  const tagMatch = /^\/download\/([^/]+)\/([^/]+)$/.exec(pathname);
  if (tagMatch) {
    const tag = safeDecode(tagMatch[1]);
    const fileName = safeDecode(tagMatch[2]);
    if (!tag || !fileName || !isSafeSegment(tag) || !isSafeSegment(fileName)) return null;
    return {
      url: `https://github.com/${ALLOWED_OWNER}/${ALLOWED_REPO}/releases/download/${encodeURIComponent(tag)}/${encodeURIComponent(fileName)}`,
      kind: 'release',
    };
  }

  // 4) 固定入口：仓库 raw 文件 /raw/<ref>/<path...>
  const rawMatch = /^\/raw\/([^/]+)\/(.+)$/.exec(pathname);
  if (rawMatch) {
    const ref = safeDecode(rawMatch[1]);
    const rest = rawMatch[2];
    if (!ref || !isSafeSegment(ref) || hasPathTraversal(rest)) return null;
    return {
      url: `https://raw.githubusercontent.com/${ALLOWED_OWNER}/${ALLOWED_REPO}/${encodeURIComponent(ref)}/${rest}`,
      kind: 'raw',
    };
  }

  // 5) 前缀拼接式兼容
  return parsePrefixedTarget(pathname, search);
}

/**
 * 手动跟随 3xx 跳转（校验每一跳主机名白名单，解决 GitHub Release -> objects.githubusercontent.com 的 302）
 */
async function fetchWithValidatedRedirects(initialUrl, method, incomingHeaders, kind) {
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const reqHeaders = new Headers();
    reqHeaders.set('User-Agent', USER_AGENT);

    if (kind === 'api') {
      reqHeaders.set('Accept', 'application/vnd.github+json');
      reqHeaders.set('X-GitHub-Api-Version', '2022-11-28');
    } else {
      const range = incomingHeaders.get('Range');
      if (range) reqHeaders.set('Range', range);
      const ifNoneMatch = incomingHeaders.get('If-None-Match');
      if (ifNoneMatch) reqHeaders.set('If-None-Match', ifNoneMatch);
    }

    const fetchInit = {
      method,
      headers: reqHeaders,
      redirect: 'manual',
    };

    // 对 GitHub API 开启 5 分钟边缘缓存，防止共享出口 IP 触发 60 次/小时匿名限流
    if (kind === 'api' && method === 'GET') {
      fetchInit.cf = { cacheTtl: 300, cacheEverything: true };
    }

    const res = await fetch(currentUrl, fetchInit);

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('Location');
      if (!location) {
        return res;
      }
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
  async fetch(request) {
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

    const upstream = await fetchWithValidatedRedirects(
      resolved.url,
      request.method,
      request.headers,
      resolved.kind
    );

    const outHeaders = withCorsHeaders();
    for (const name of PASS_THROUGH_RESPONSE_HEADERS) {
      const val = upstream.headers.get(name);
      if (val !== null) {
        outHeaders.set(name, val);
      }
    }

    if (resolved.kind === 'api') {
      outHeaders.set('Cache-Control', 'public, max-age=300');
    } else if (resolved.kind === 'release' && !url.pathname.startsWith('/download/latest/')) {
      // 带明确版本号的 Release 资产（如 v1.1.12）可安全缓存较短时间，latest 不长缓存
      outHeaders.set('Cache-Control', 'public, max-age=600');
    } else {
      outHeaders.set('Cache-Control', 'public, max-age=60');
    }

    outHeaders.set('X-Content-Type-Options', 'nosniff');

    return new Response(request.method === 'HEAD' ? null : upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: outHeaders,
    });
  },
};
