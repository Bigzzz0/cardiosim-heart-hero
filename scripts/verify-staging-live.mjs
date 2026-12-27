// Zero-PII live staging HTTPS & security verification script (Phase 5D).
// Checks a deployed staging origin without signing in, contacting Google's token
// endpoint, or creating any database rows.
// Usage: node scripts/verify-staging-live.mjs --origin https://your-staging.duckdns.org
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export async function verifyLiveStaging({ origin, fetcher = fetch, allowLocalHttp = false, expectCommit = '' }) {
  if (typeof origin !== 'string' || !origin.trim()) {
    throw new Error('--origin https://<host> is required');
  }
  const url = new URL(origin);
  if (url.origin !== origin) {
    throw new Error('Use a canonical origin without path or trailing slash');
  }
  const isLocal = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(allowLocalHttp && url.protocol === 'http:' && isLocal)) {
    throw new Error('Staging origin must use https://');
  }

  const results = [];
  async function check(name, fn) {
    try {
      const detail = await fn();
      results.push({ name, ok: true, ...(detail ? { detail } : {}) });
    } catch (error) {
      results.push({ name, ok: false, error: error.message });
    }
  }

  const get = (path, init = {}) => fetcher(origin + path, {
    redirect: 'manual',
    signal: AbortSignal.timeout(10_000),
    ...init,
  });

  let cleanRoot = false;
  let entryPath = '/?backend=1';
  await check('root_entry_routing', async () => {
    const res = await get('/');
    if (res.status === 200) {
      cleanRoot = true;
      entryPath = '/';
      return { mode: 'clean_root', status: 200 };
    }
    assert.equal(res.status, 303, `Expected 200 or 303, got ${res.status}`);
    assert.equal(res.headers.get('location'), '/?backend=1');
    return { mode: 'legacy_redirect', location: res.headers.get('location') };
  });

  let entryHtml = '';
  await check('entry_page_and_security_headers', async () => {
    const res = await get(entryPath);
    assert.equal(res.status, 200, `Expected 200, got ${res.status}`);
    assert.match(res.headers.get('content-type') ?? '', /^text\/html\b/i);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('x-frame-options'), 'DENY');
    assert.equal(res.headers.get('referrer-policy'), 'no-referrer');
    const csp = res.headers.get('content-security-policy') ?? '';
    assert.match(csp, /frame-ancestors 'none'/);
    if (cleanRoot) {
      assert.match(csp, /default-src 'self'/);
      assert.match(csp, /script-src 'self'/);
      assert.doesNotMatch(csp, /script-src[^;]*'unsafe-inline'/);
    }
    assert.match(res.headers.get('strict-transport-security') ?? '', /max-age=31536000/);
    assert.match(res.headers.get('cache-control') ?? '', /no-store/);
    entryHtml = await res.text();
    assert.ok(entryHtml.includes('id="root"'), 'Missing SPA root element');
    return { path: entryPath, bytes: entryHtml.length };
  });

  if (cleanRoot) {
    await check('tampered_url_flags_canonicalized', async () => {
      for (const path of ['/?backend=1', '/?backend=2', '/?backend=0', '/?backend-admin=2', '/?debug=true']) {
        const res = await get(path);
        assert.equal(res.status, 303, `Expected 303 for ${path}, got ${res.status}`);
        assert.equal(res.headers.get('location'), '/');
      }
      const legacyAdmin = await get('/?backend-admin=1');
      assert.equal(legacyAdmin.status, 303);
      assert.equal(legacyAdmin.headers.get('location'), '/admin');
      const adminPage = await get('/admin');
      assert.equal(adminPage.status, 200);
      assert.match(adminPage.headers.get('cache-control') ?? '', /no-store/);
      const unauthGame = await get('/game?case=case-01&from=web&backend=2&debug=true');
      assert.equal(unauthGame.status, 303);
      assert.equal(unauthGame.headers.get('location'), '/');
      return { cleanAdmin: 200, unauthGameRedirect: '/' };
    });
  }

  if (expectCommit) {
    await check('deployed_commit_matches_expected', async () => {
      const match = entryHtml.match(/<meta\s+name="cardiosim-build"\s+content="([0-9a-f]{7,40})"/i);
      assert.ok(match, 'Missing cardiosim-build commit meta tag in deployed HTML');
      const liveSha = match[1].toLowerCase();
      const wanted = expectCommit.trim().toLowerCase();
      assert.ok(liveSha.startsWith(wanted) || wanted.startsWith(liveSha),
        `Deployed commit "${liveSha}" does not match expected "${wanted}"`);
      return { liveSha, expected: wanted };
    });
  }

  await check('legacy_research_query_disabled', async () => {
    const res = await get('/?research=1');
    assert.equal(res.status, 404, `Expected 404 for /?research=1, got ${res.status}`);
  });

  await check('immutable_asset_cache_header', async () => {
    const match = entryHtml.match(/(?:src|href)="(\/assets\/[^"]+-[A-Za-z0-9_-]{8,}\.(?:js|css))"/);
    assert.ok(match, 'Could not locate a hashed JS/CSS bundle in entry HTML');
    const assetPath = match[1];
    const res = await get(assetPath, { method: 'HEAD' });
    assert.equal(res.status, 200, `Expected 200 for ${assetPath}, got ${res.status}`);
    const contentType = res.headers.get('content-type') ?? '';
    assert.doesNotMatch(contentType, /^text\/html\b/i, `Hashed asset ${assetPath} returned HTML fallback`);
    const cache = res.headers.get('cache-control') ?? '';
    assert.doesNotMatch(cache, /\bno-store\b/i, `Hashed asset ${assetPath} must NOT contain no-store: "${cache}"`);
    const maxAges = cache.match(/\bmax-age=\d+/gi) ?? [];
    assert.equal(maxAges.length, 1, `Expected single max-age on ${assetPath}, got "${cache}"`);
    assert.match(cache, /\bmax-age=31536000\b/i, `Expected 1-year max-age on ${assetPath}, got "${cache}"`);
    assert.match(cache, /\bimmutable\b/i, `Expected immutable cache header on ${assetPath}, got "${cache}"`);
    return { assetPath, cacheControl: cache, contentType };
  });

  await check('missing_asset_never_returns_html_200', async () => {
    const res = await get('/assets/__missing_probe_12345678.js', { method: 'HEAD' });
    const contentType = res.headers.get('content-type') ?? '';
    assert.ok(!(res.status === 200 && /^text\/html\b/i.test(contentType)),
      `Missing asset path returned 200 text/html fallback`);
    return { status: res.status };
  });

  await check('session_endpoint_live_google_only', async () => {
    const res = await get('/api/cardiosim/v1/session');
    assert.equal(res.status, 200, `Expected 200, got ${res.status}`);
    assert.match(res.headers.get('cache-control') ?? '', /no-store/);
    const body = await res.json();
    assert.deepEqual(body, { user: null, expiresAt: null, demo: false, google: true });
    return body;
  });

  await check('demo_login_disabled', async () => {
    const res = await get('/api/cardiosim/v1/auth/demo', {
      method: 'POST',
      headers: { Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ account: 'kku' }),
    });
    assert.equal(res.status, 404, `Expected 404 (disabled), got ${res.status}`);
    const body = await res.json();
    assert.equal(body.error, 'disabled');
    assert.equal(res.headers.get('set-cookie'), null);
  });

  await check('unauthenticated_player_and_admin_apis_rejected', async () => {
    const prog = await get('/api/cardiosim/v1/progress');
    assert.equal(prog.status, 401, `Expected 401 for /progress, got ${prog.status}`);
    const admin = await get('/api/cardiosim/v1/admin/players', {
      method: 'POST',
      headers: { Origin: origin, 'Content-Type': 'application/json' },
      body: '{}',
    });
    assert.equal(admin.status, 401, `Expected 401 for /admin/players, got ${admin.status}`);
    const revoke = await get('/api/cardiosim/v1/admin/revoke', {
      method: 'POST',
      headers: { Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ subject: '12345' }),
    });
    assert.equal(revoke.status, 401, `Expected 401 for /admin/revoke, got ${revoke.status}`);
  });

  await check('google_oauth_start_uses_pkce_and_exact_callback', async () => {
    const res = await get('/api/cardiosim/v1/auth/google');
    assert.equal(res.status, 303, `Expected 303 redirect to Google, got ${res.status}`);
    const location = res.headers.get('location') ?? '';
    const googleUrl = new URL(location);
    assert.equal(googleUrl.origin, 'https://accounts.google.com');
    assert.equal(googleUrl.pathname, '/o/oauth2/v2/auth');
    assert.equal(googleUrl.searchParams.get('redirect_uri'), origin + '/api/cardiosim/v1/auth/google/callback');
    assert.equal(googleUrl.searchParams.get('code_challenge_method'), 'S256');
    assert.ok(googleUrl.searchParams.get('code_challenge'), 'Missing PKCE code_challenge');
    assert.ok(googleUrl.searchParams.get('state'), 'Missing OAuth state');
    assert.ok(googleUrl.searchParams.get('nonce'), 'Missing OIDC nonce');
    assert.equal(googleUrl.searchParams.get('scope'), 'openid email');
    const cookie = res.headers.get('set-cookie') ?? '';
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /SameSite=Lax/i);
    if (url.protocol === 'https:') {
      assert.match(cookie, /^__Host-cardiosim-flow=/);
      assert.match(cookie, /;\s*Secure\b/i);
    }
    return { redirectUri: googleUrl.searchParams.get('redirect_uri') };
  });

  const failed = results.filter(r => !r.ok);
  return {
    origin,
    ok: failed.length === 0,
    passed: results.length - failed.length,
    total: results.length,
    checks: results,
  };
}

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  const idx = process.argv.indexOf('--origin');
  const origin = idx >= 0 ? process.argv[idx + 1] : '';
  const commitIdx = process.argv.indexOf('--expect-commit');
  const expectCommit = commitIdx >= 0 ? (process.argv[commitIdx + 1] ?? '') : '';
  if (!origin) {
    console.error('Usage: node scripts/verify-staging-live.mjs --origin https://<your-staging-host> [--expect-commit <sha>]');
    process.exit(2);
  }
  try {
    const report = await verifyLiveStaging({ origin, expectCommit });
    console.log(JSON.stringify(report, null, 2));
    if (!report.ok) process.exit(1);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
