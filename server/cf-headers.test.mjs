// Phase 6A regression tests for Cloudflare Pages `_headers` and function response headers.
// Models Cloudflare Pages' exact `_headers` rule matching, header appending, and `! Header` detachment.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const HASHED_ASSET_RE = /^[^/]+-[A-Za-z0-9_-]{8,}\.(?:js|css|jpg|jpeg|png|webp|woff2?)$/i;

export function parseCloudflareHeaders(content) {
  const rules = [];
  let current = null;
  for (const rawLine of content.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    if (!/^\s/.test(rawLine)) {
      current = { pattern: trimmed, operations: [] };
      rules.push(current);
      continue;
    }
    if (!current) throw new Error(`Header rule without path: ${rawLine}`);
    if (trimmed.startsWith('!')) {
      current.operations.push({ type: 'detach', name: trimmed.slice(1).trim().toLowerCase() });
    } else {
      const idx = trimmed.indexOf(':');
      assert.ok(idx > 0, `Invalid header line: ${rawLine}`);
      current.operations.push({
        type: 'append',
        name: trimmed.slice(0, idx).trim().toLowerCase(),
        value: trimmed.slice(idx + 1).trim(),
      });
    }
  }
  return rules;
}

function patternToRegex(pattern) {
  const escaped = pattern
    .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*');
  return new RegExp('^' + escaped + '$');
}

export function resolveHeadersForPath(rules, pathname) {
  const map = new Map();
  for (const rule of rules) {
    if (!patternToRegex(rule.pattern).test(pathname)) continue;
    for (const op of rule.operations) {
      if (op.type === 'detach') {
        map.delete(op.name);
      } else {
        const prev = map.get(op.name);
        map.set(op.name, prev ? `${prev}, ${op.value}` : op.value);
      }
    }
  }
  return Object.fromEntries(map);
}

function assertSingleCleanCacheControl(headers, pathname) {
  const cc = headers['cache-control'] ?? '';
  assert.ok(cc.length > 0, `Missing Cache-Control on ${pathname}`);
  const maxAges = cc.match(/\bmax-age=\d+/gi) ?? [];
  assert.ok(maxAges.length <= 1, `Duplicate/conflicting max-age on ${pathname}: "${cc}"`);
  if (/\bno-store\b/i.test(cc)) {
    assert.doesNotMatch(cc, /\b(?:public|max-age|immutable)\b/i, `Mixed no-store with cacheable directives on ${pathname}: "${cc}"`);
  }
  return cc;
}

function assertSecurityHeaders(headers, pathname) {
  assert.equal(headers['x-content-type-options'], 'nosniff', `Missing nosniff on ${pathname}`);
  assert.equal(headers['x-frame-options'], 'DENY', `Missing X-Frame-Options on ${pathname}`);
  assert.equal(headers['referrer-policy'], 'no-referrer', `Missing Referrer-Policy on ${pathname}`);
  const csp = headers['content-security-policy'] ?? '';
  assert.match(csp, /default-src 'self'/, `Missing default-src 'self' on ${pathname}`);
  assert.match(csp, /script-src 'self'/, `Missing script-src 'self' on ${pathname}`);
  assert.doesNotMatch(csp, /script-src[^;]*'unsafe-inline'/, `script-src must not allow 'unsafe-inline' on ${pathname}`);
  assert.doesNotMatch(csp, /script-src[^;]*'unsafe-eval'/, `script-src must not allow 'unsafe-eval' on ${pathname}`);
  assert.match(csp, /frame-src[^;]*https:\/\/www\.youtube-nocookie\.com/, `Missing YouTube frame-src allowlist on ${pathname}`);
  assert.match(csp, /frame-ancestors 'none'/, `Missing frame-ancestors on ${pathname}`);
  assert.match(csp, /object-src 'none'/, `Missing object-src on ${pathname}`);
  assert.match(csp, /base-uri 'none'/, `Missing base-uri on ${pathname}`);
  assert.match(csp, /form-action 'self'/, `Missing form-action on ${pathname}`);
  assert.match(headers['strict-transport-security'] ?? '', /max-age=31536000/, `Missing HSTS on ${pathname}`);
}

test('Cloudflare Pages built _headers applies single clean cache policies without no-store leakage on hashed assets', () => {
  const builtHeadersPath = resolve('tmp/cf-pages-dist/_headers');
  assert.ok(existsSync(builtHeadersPath), 'Run `npm run cf:prepare` before testing built _headers');
  const rules = parseCloudflareHeaders(readFileSync(builtHeadersPath, 'utf8'));
  assert.ok(rules.length <= 100, `Cloudflare Pages supports max 100 _headers rules, got ${rules.length}`);

  // 1. HTML entries, API, OAuth, and Admin paths MUST stay strictly no-store
  for (const sensitivePath of [
    '/',
    '/index.html',
    '/admin',
    '/admin.html',
    '/404.html',
    '/game',
    '/game.html',
    '/api/cardiosim/v1/session',
    '/api/cardiosim/v1/progress',
    '/api/cardiosim/v1/auth/google',
    '/api/cardiosim/v1/admin/players',
  ]) {
    const h = resolveHeadersForPath(rules, sensitivePath);
    assertSecurityHeaders(h, sensitivePath);
    const cc = assertSingleCleanCacheControl(h, sensitivePath);
    assert.equal(cc, 'no-store', `Sensitive path ${sensitivePath} must be exact no-store, got "${cc}"`);
  }

  // Verify built static outputs for clean admin route, genuine 404 page, strict auth meta, and inline-handler-free HTML
  assert.ok(existsSync(resolve('tmp/cf-pages-dist/admin.html')), 'Expected tmp/cf-pages-dist/admin.html');
  assert.ok(existsSync(resolve('tmp/cf-pages-dist/404.html')), 'Expected tmp/cf-pages-dist/404.html');
  const builtIndex = readFileSync(resolve('tmp/cf-pages-dist/index.html'), 'utf8');
  assert.ok(builtIndex.includes('name="cardiosim-require-auth"'), 'Missing strict-auth meta tag in index.html');
  assert.doesNotMatch(builtIndex, /\sonload\s*=/i, 'index.html must not contain inline onload event handlers');
  const builtCsp = resolveHeadersForPath(rules, '/')['content-security-policy'] ?? '';
  const shaTokens = builtCsp.match(/'sha256-[A-Za-z0-9+/=]+'/g) ?? [];
  assert.ok(shaTokens.length >= 2, `Expected CSP SHA-256 hashes for inline boot scripts, got ${shaTokens.length}`);

  // 2. Every Vite content-hashed asset in dist/assets/ MUST be immutable without no-store
  const assetsDir = resolve('tmp/cf-pages-dist/assets');
  const hashedFiles = readdirSync(assetsDir, { withFileTypes: true })
    .filter(e => e.isFile() && HASHED_ASSET_RE.test(e.name))
    .map(e => `/assets/${e.name}`);
  assert.ok(hashedFiles.some(f => /\/assets\/phaser-.*\.js$/.test(f)), 'Expected hashed Phaser chunk');
  assert.ok(hashedFiles.some(f => /\/assets\/app-.*\.js$/.test(f)), 'Expected hashed app chunk');
  assert.ok(hashedFiles.some(f => /\/assets\/app-.*\.css$/.test(f)), 'Expected hashed app CSS');

  for (const hashedPath of hashedFiles) {
    const h = resolveHeadersForPath(rules, hashedPath);
    assertSecurityHeaders(h, hashedPath);
    const cc = assertSingleCleanCacheControl(h, hashedPath);
    assert.doesNotMatch(cc, /\bno-store\b/i, `Hashed asset ${hashedPath} must NOT contain no-store`);
    assert.equal(cc, 'public, max-age=31536000, immutable', `Unexpected Cache-Control on ${hashedPath}: "${cc}"`);
  }

  // 3. Unhashed static images/media/icons MUST use short/revalidating cache and NEVER immutable or no-store
  for (const unhashedPath of [
    '/assets/ui/cardiosim-logo-hd.webp',
    '/assets/patients/patient-case-02.webp',
    '/assets/bedside-media/nsr.mp4',
    '/game/medical-illustration/patient-room.webp',
    '/icons/icon-192.png',
  ]) {
    const h = resolveHeadersForPath(rules, unhashedPath);
    assertSecurityHeaders(h, unhashedPath);
    const cc = assertSingleCleanCacheControl(h, unhashedPath);
    assert.doesNotMatch(cc, /\bno-store\b/i, `Static asset ${unhashedPath} must not be no-store`);
    assert.doesNotMatch(cc, /\bimmutable\b/i, `Unhashed asset ${unhashedPath} must not be immutable`);
    assert.match(cc, /\bmax-age=\d+/, `Static asset ${unhashedPath} should have a bounded max-age`);
  }
});

test('Pages Functions index.js, admin.js, and game.js enforce clean URLs, reject tampered params, and return no-store security headers', async () => {
  const { onRequest: indexHandler } = await import('../functions/index.js');
  const { onRequest: adminHandler } = await import('../functions/admin.js');
  const { onRequest: gameHandler } = await import('../functions/game.js');

  const rootRes = await indexHandler({
    request: new Request('https://example.pages.dev/'),
    next: () => new Response('html', { status: 200 }),
  });
  assert.equal(rootRes.status, 200);

  for (const tampered of ['/?backend=1', '/?backend=2', '/?backend=0', '/?backend-admin=2', '/?debug=true']) {
    const res = await indexHandler({
      request: new Request('https://example.pages.dev' + tampered),
      next: () => new Response('html', { status: 200 }),
    });
    assert.equal(res.status, 303, `Expected 303 canonical redirect for ${tampered}`);
    assert.equal(res.headers.get('location'), '/');
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  }

  const legacyAdminRes = await indexHandler({
    request: new Request('https://example.pages.dev/?backend-admin=1'),
    next: () => new Response('html', { status: 200 }),
  });
  assert.equal(legacyAdminRes.status, 303);
  assert.equal(legacyAdminRes.headers.get('location'), '/admin');

  const researchRes = await indexHandler({
    request: new Request('https://example.pages.dev/?research=1'),
    next: () => new Response('html'),
  });
  assert.equal(researchRes.status, 404);
  assert.equal(researchRes.headers.get('cache-control'), 'no-store');

  const adminOk = await adminHandler({
    request: new Request('https://example.pages.dev/admin'),
    next: () => new Response('admin-html', { status: 200 }),
  });
  assert.equal(adminOk.status, 200);

  const adminQueryRes = await adminHandler({
    request: new Request('https://example.pages.dev/admin?backend=2'),
    next: () => new Response('admin-html', { status: 200 }),
  });
  assert.equal(adminQueryRes.status, 303);
  assert.equal(adminQueryRes.headers.get('location'), '/admin');

  const adminPostRes = await adminHandler({
    request: new Request('https://example.pages.dev/admin', { method: 'POST' }),
    next: () => new Response('admin-html', { status: 200 }),
  });
  assert.equal(adminPostRes.status, 405);

  const directGameRes = await gameHandler({
    request: new Request('https://example.pages.dev/game?case=case-01'),
    env: {},
    next: () => new Response('html'),
  });
  assert.equal(directGameRes.status, 303);
  assert.equal(directGameRes.headers.get('location'), '/');
  assert.equal(directGameRes.headers.get('cache-control'), 'no-store');
  assert.equal(directGameRes.headers.get('x-content-type-options'), 'nosniff');

  const unauthFromWebGameRes = await gameHandler({
    request: new Request('https://example.pages.dev/game?case=case-01&from=web&backend=2&debug=true'),
    env: {},
    next: () => new Response('html'),
  });
  assert.equal(unauthFromWebGameRes.status, 303);
  assert.equal(unauthFromWebGameRes.headers.get('location'), '/');
  assert.equal(unauthFromWebGameRes.headers.get('cache-control'), 'no-store');
});

test('Admin XLSX workbook neutralizes spreadsheet formula injection on string cells while keeping numbers numeric', async () => {
  const { unzipSync } = await import('fflate');
  const { buildAdminWorkbook } = await import('./admin-workbook.mjs');
  const bytes = buildAdminWorkbook({
    players: [{
      email: '=HYPERLINK("https://evil.invalid","click")',
      accountType: 'gmail',
      roundCount: 1,
      eventCount: 2,
      mistakeCount: 0,
      updatedAt: '2026-12-27T00:00:00.000Z',
      status: 'active',
      step: '+cmd|calc',
      pre: 8,
      post: 9,
      case1: 95,
      case2: 100,
    }],
  }, false, { level: 0 });
  const files = unzipSync(bytes);
  const sheetXml = new TextDecoder().decode(files['xl/worksheets/sheet1.xml']);
  assert.ok(sheetXml.includes("&apos;=HYPERLINK("), 'Formula-like string cell must be prefixed with apostrophe');
  assert.ok(sheetXml.includes("&apos;+cmd|calc"), 'Plus-prefixed string cell must be prefixed with apostrophe');
  assert.ok(sheetXml.includes('<v>95</v>'), 'Numeric score cells must remain numeric');
});
