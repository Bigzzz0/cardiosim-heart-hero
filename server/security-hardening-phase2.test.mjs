// Cybersecurity Hardening Phase 2 — Automated Regression Suite (Items 1..20).
// Runs entirely on synthetic data in isolated in-memory/temp D1 stores (zero real data touched).
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { createD1Store } from '../cloudflare/d1-store.mjs';
import { createLocalD1Database } from '../cloudflare/local-d1-adapter.mjs';
import { caseScoreBounds, KNOWLEDGE_ANSWER_KEYS, validCaseScore } from '../cloudflare/validation.mjs';
import { createCloudflareApp } from '../cloudflare/worker-app.mjs';
import { onRequest as indexHandler } from '../functions/index.js';
import { onRequest as adminHandler } from '../functions/admin.js';
import { onRequest as gameHandler } from '../functions/game.js';
import { onRequest as apiRouteHandler } from '../functions/api/cardiosim/v1/[[route]].js';
import { inspectResearchWorkbookBytes } from '../scripts/audit-research-data.mjs';
import { backupD1Database, verifyD1BackupSidecar } from '../scripts/backup-d1.mjs';
import { checkDependencySecurity } from '../scripts/check-dependency-security.mjs';
import { verifyLiveStaging } from '../scripts/verify-staging-live.mjs';

const origin = 'https://cardiosim-phase2.pages.dev';
const api = '/api/cardiosim/v1';
const clientId = 'phase2-google-client';
const clientSecret = 'phase2-google-secret';
const auditKeyHex = '11'.repeat(32);
const cookieSecretHex = '22'.repeat(32);
const adminSub = '800000000000000000001';

const signer = await generateKeyPair('RS256');
const jwk = { ...await exportJWK(signer.publicKey), kid: 'phase2-k1', alg: 'RS256', use: 'sig' };

function makeRoundData(overrides = {}) {
  return {
    step: 'lessons',
    selectedLesson: 2,
    cursor: 0,
    reviewed: [1, 2],
    version: 'final-1',
    instrumentVersions: { knowledge: 'final-1', confidence: 'rev-2', satisfaction: '1' },
    sent: ['pre', 'before'],
    sentAt: { pre: '2026-12-27T08:01:00.000Z', before: '2026-12-27T08:03:00.000Z' },
    createdAt: '2026-12-27T08:00:00.000Z',
    preAnswers: { ...KNOWLEDGE_ANSWER_KEYS['final-1'].pre },
    preScore: 10,
    postAnswers: {},
    confidenceBefore: Object.fromEntries(Array.from({ length: 17 }, (_, i) => [i + 1, 5])),
    cases: [],
    ...overrides,
  };
}

function createHarness(t, { wallNow = () => Date.UTC(2026, 11, 27, 9, 0, 0), limits = {}, failAudit = () => false } = {}) {
  const d1 = createLocalD1Database(':memory:');
  t.after(() => d1.close());
  const rawStore = createD1Store(d1, { now: () => new Date(wallNow()) });
  const store = {
    ...rawStore,
    async writeAdminAudit(record) {
      if (failAudit()) throw new Error('simulated audit outage');
      return rawStore.writeAdminAudit(record);
    },
  };
  const pendingClaims = new Map();
  const securityEvents = [];
  const app = createCloudflareApp({
    store,
    now: () => wallNow(),
    limits,
    onSecurityEvent: evt => securityEvents.push(evt),
    env: {
      CARDIOSIM_ENABLE_REAL_ACCOUNTS: '1',
      CARDIOSIM_ORIGIN: origin,
      CARDIOSIM_GOOGLE_CLIENT_ID: clientId,
      CARDIOSIM_GOOGLE_CLIENT_SECRET: clientSecret,
      CARDIOSIM_KKU_DOMAINS: 'kkumail.com',
      CARDIOSIM_ADMIN_SUBJECTS: adminSub,
      CARDIOSIM_AUDIT_KEY: auditKeyHex,
      CARDIOSIM_COOKIE_SECRET: cookieSecretHex,
    },
    fetcher: async (url, init = {}) => {
      const target = String(url);
      if (target === 'https://www.googleapis.com/oauth2/v3/certs') {
        return new Response(JSON.stringify({ keys: [jwk] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300' },
        });
      }
      if (target === 'https://oauth2.googleapis.com/token') {
        const params = new URLSearchParams(String(init.body ?? ''));
        const entry = pendingClaims.get(params.get('code'));
        if (!entry) return new Response('invalid_grant', { status: 400 });
        pendingClaims.delete(params.get('code'));
        if (entry.redirect) return new Response(null, { status: 302, headers: { Location: 'https://evil.invalid' } });
        const expectedChallenge = createHash('sha256').update(params.get('code_verifier') ?? '').digest('base64url');
        if (expectedChallenge !== entry.challenge) return new Response('pkce_mismatch', { status: 400 });
        const nowSec = Math.floor(wallNow() / 1000);
        const idToken = await new SignJWT({
          sub: entry.sub,
          email: entry.email,
          email_verified: entry.email_verified ?? true,
          ...(entry.hd ? { hd: entry.hd } : {}),
          nonce: entry.nonceOverride ?? entry.nonce,
        })
          .setProtectedHeader({ alg: 'RS256', kid: jwk.kid })
          .setIssuer('https://accounts.google.com')
          .setAudience(clientId)
          .setIssuedAt(nowSec)
          .setExpirationTime(nowSec + 300)
          .sign(signer.privateKey);
        return new Response(JSON.stringify({ id_token: idToken }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      throw new Error('Unexpected fetch: ' + target);
    },
  });

  async function call(path, { method = 'GET', body, cookie, headers = {}, rawBody } = {}) {
    const h = new Headers({
      host: new URL(origin).host,
      ...headers,
    });
    if (method !== 'GET' && method !== 'OPTIONS' && !h.has('origin') && !('origin' in headers)) {
      h.set('origin', origin);
    }
    if (cookie) h.set('cookie', cookie);
    let payload;
    if (rawBody !== undefined) {
      payload = rawBody;
    } else if (body !== undefined) {
      if (!h.has('content-type')) h.set('content-type', 'application/json');
      payload = JSON.stringify(body);
    }
    const req = new Request(origin + api + path, { method, headers: h, body: payload });
    const res = await app.handle(req);
    const buf = new Uint8Array(await res.arrayBuffer());
    const text = new TextDecoder().decode(buf);
    return {
      status: res.status,
      headers: res.headers,
      cookies: res.headers.getSetCookie?.() ?? [],
      raw: buf,
      text,
      json: res.headers.get('content-type')?.startsWith('application/json') ? JSON.parse(text) : null,
    };
  }

  async function login({ sub, email, hd, ip = '203.0.113.100', email_verified = true, nonceOverride, redirect = false }) {
    const start = await call('/auth/google', { headers: { 'cf-connecting-ip': ip } });
    assert.equal(start.status, 303);
    const authUrl = new URL(start.headers.get('location'));
    const code = `p2-code-${sub}-${Math.random().toString(36).slice(2)}`;
    pendingClaims.set(code, {
      sub, email, hd, email_verified, nonceOverride, redirect,
      nonce: authUrl.searchParams.get('nonce'),
      challenge: authUrl.searchParams.get('code_challenge'),
    });
    const flowCookie = start.cookies.find(c => c.startsWith('__Host-cardiosim-flow='))?.split(';')[0] ?? '';
    const cb = await call(`/auth/google/callback?state=${encodeURIComponent(authUrl.searchParams.get('state'))}&code=${encodeURIComponent(code)}`, {
      cookie: flowCookie,
    });
    const sessCookie = cb.cookies.find(c => c.startsWith('__Host-cardiosim='))?.split(';')[0] ?? '';
    return {
      status: cb.status,
      location: cb.headers.get('location'),
      cookie: sessCookie,
      rawSetCookies: cb.cookies,
      flowCookie,
      state: authUrl.searchParams.get('state'),
      code,
      id: `google:${sub}`,
    };
  }

  return { d1, store, app, call, login, securityEvents };
}

test('Phase 2 [1,2,4,5,6,9]: IDOR, Admin Auth, Session/Logout, OAuth, CSRF, and Strict CORS', async t => {
  let nowMs = Date.UTC(2026, 11, 27, 9, 0, 0);
  const h = createHarness(t, { wallNow: () => nowMs });

  const alice = await h.login({ sub: '101', email: 'alice@kkumail.com', hd: 'kkumail.com' });
  const bob = await h.login({ sub: '102', email: 'bob@gmail.com' });
  const admin = await h.login({ sub: adminSub, email: 'admin@kkumail.com', hd: 'kkumail.com' });
  assert.equal(alice.location, '/?signedIn=1');
  assert.equal(bob.location, '/?signedIn=1');
  assert.equal(admin.location, '/?signedIn=1');

  // [4] Session cookie attributes: __Host-, HttpOnly, Secure, SameSite=Lax, Path=/
  const setCookie = alice.rawSetCookies.find(c => c.startsWith('__Host-cardiosim=')) ?? '';
  assert.match(setCookie, /;\s*HttpOnly\b/i);
  assert.match(setCookie, /;\s*Secure\b/i);
  assert.match(setCookie, /;\s*SameSite=Lax\b/i);
  assert.match(setCookie, /;\s*Path=\//i);

  // [1] Object-level access control (IDOR): Bob cannot read/write Alice's progress or spoof X-Cardiosim-Owner
  const aliceSave = await h.call('/progress', {
    method: 'PUT', cookie: alice.cookie, headers: { 'x-cardiosim-owner': alice.id },
    body: { roundId: 'shared-id-1', revision: 0, data: makeRoundData() },
  });
  assert.equal(aliceSave.status, 200);

  const bobSpoof = await h.call('/progress', {
    method: 'GET', cookie: bob.cookie, headers: { 'x-cardiosim-owner': alice.id },
  });
  assert.equal(bobSpoof.status, 403);
  assert.equal(bobSpoof.json.error, 'owner_mismatch');

  const bobReadOwn = await h.call('/progress', {
    method: 'GET', cookie: bob.cookie, headers: { 'x-cardiosim-owner': bob.id },
  });
  assert.equal(bobReadOwn.status, 200);
  assert.equal(bobReadOwn.json.rounds.length, 0, 'Bob must never see Alice rounds');

  // [2] Admin authorization & export permissions: non-admin denied on all admin endpoints
  for (const [path, body] of [
    ['/admin/players', {}],
    ['/admin/players', { format: 'xlsx' }],
    ['/admin/players', { format: 'research_xlsx' }],
    ['/admin/player', { playerId: alice.id }],
    ['/admin/revoke', { subject: adminSub }],
  ]) {
    const res = await h.call(path, {
      method: 'POST', cookie: alice.cookie, headers: { 'x-cardiosim-owner': alice.id }, body,
    });
    assert.equal(res.status, 403, `Non-admin must get 403 on ${path}`);
    assert.equal(res.json.error, 'admin_required');
  }

  // [5] OAuth security: replay single-use state fails; unverified email & nonce mismatch & redirects blocked
  const replayCb = await h.call(`/auth/google/callback?state=${encodeURIComponent(alice.state)}&code=${encodeURIComponent(alice.code)}`, {
    cookie: alice.flowCookie,
  });
  assert.equal(replayCb.status, 303);
  assert.equal(replayCb.location ?? replayCb.headers.get('location'), '/?authError=google');

  const unverified = await h.login({ sub: '103', email: 'unv@gmail.com', email_verified: false });
  assert.equal(unverified.location, '/?authError=blocked');
  assert.equal(unverified.cookie, '');

  const badNonce = await h.login({ sub: '104', email: 'nonce@gmail.com', nonceOverride: 'wrong-nonce' });
  assert.equal(badNonce.location, '/?authError=google');
  assert.equal(badNonce.cookie, '');

  const redirectedIdp = await h.login({ sub: '105', email: 'redir@gmail.com', redirect: true });
  assert.equal(redirectedIdp.location, '/?authError=google');

  // [6] CSRF protection: cross-site Origin, Sec-Fetch-Site: cross-site on /auth/logout, /auth/demo, /progress, /admin
  const csrfLogoutOrigin = await h.call('/auth/logout', {
    method: 'POST', cookie: alice.cookie, headers: { origin: 'https://evil.invalid' },
  });
  assert.equal(csrfLogoutOrigin.status, 403);

  const csrfLogoutFetchSite = await h.call('/auth/logout', {
    method: 'POST', cookie: alice.cookie, headers: { origin, 'sec-fetch-site': 'cross-site' },
  });
  assert.equal(csrfLogoutFetchSite.status, 403);

  const csrfFormPut = await h.call('/progress', {
    method: 'PUT', cookie: alice.cookie,
    headers: { origin, 'x-cardiosim-owner': alice.id, 'content-type': 'application/x-www-form-urlencoded' },
    rawBody: 'roundId=x',
  });
  assert.equal(csrfFormPut.status, 415);

  // [9] Strict CORS: OPTIONS preflight rejected with 403, ZERO Access-Control-Allow-* headers, Vary: Origin
  for (const path of ['/session', '/progress', '/events', '/admin/players', '/auth/logout']) {
    const preflight = await h.call(path, {
      method: 'OPTIONS',
      headers: { origin: 'https://evil.invalid', 'access-control-request-method': 'POST' },
    });
    assert.equal(preflight.status, 403, `OPTIONS ${path} must be denied`);
    assert.equal(preflight.json.error, 'cors_disabled');
    assert.equal(preflight.headers.get('access-control-allow-origin'), null);
    assert.equal(preflight.headers.get('access-control-allow-credentials'), null);
    assert.equal(preflight.headers.get('vary'), 'Origin');
  }

  // [4] Logout invalidates session in D1 so cookie cannot be reused; tampered cookie rejected
  const tamperedCookie = alice.cookie.slice(0, -1) + (alice.cookie.endsWith('A') ? 'B' : 'A');
  const tamperedRes = await h.call('/progress', {
    method: 'GET', cookie: tamperedCookie, headers: { 'x-cardiosim-owner': alice.id },
  });
  assert.equal(tamperedRes.status, 401);

  const logout = await h.call('/auth/logout', { method: 'POST', cookie: alice.cookie });
  assert.equal(logout.status, 200);
  const reuseAfterLogout = await h.call('/progress', {
    method: 'GET', cookie: alice.cookie, headers: { 'x-cardiosim-owner': alice.id },
  });
  assert.equal(reuseAfterLogout.status, 401, 'Logged-out session cookie must be rejected');

  // [4] Admin session TTL is strictly 1 hour (3600s)
  nowMs += 3601 * 1000;
  const expiredAdmin = await h.call('/admin/players', {
    method: 'POST', cookie: admin.cookie, headers: { 'x-cardiosim-owner': admin.id }, body: {},
  });
  assert.equal(expiredAdmin.status, 401, 'Admin session must expire after 1 hour');
});

test('Phase 2 [3,14,17,18]: Case-01 & Case-02 score validation, research immutability, revision history, and zero-PII monitoring', async t => {
  const h = createHarness(t);
  const student = await h.login({ sub: '201', email: 'nurse.p2@kkumail.com', hd: 'kkumail.com' });

  // Unit check exact Case-01 & Case-02 bounds
  assert.deepEqual(caseScoreBounds(0, 0), { min: 100, max: 100 });
  assert.deepEqual(caseScoreBounds(0, 2), { min: 96, max: 96 });
  assert.deepEqual(caseScoreBounds(1, 0), { min: 97, max: 99 });
  assert.deepEqual(caseScoreBounds(2, 1), { min: 92, max: 97 });
  assert.equal(validCaseScore({ caseId: 'case-01', attempts: 5, mistakes: 2, hints: 0, durationMs: 30000, score: 100 }), false);
  assert.equal(validCaseScore({ caseId: 'case-02', attempts: 1, mistakes: 2, hints: 0, durationMs: 30000, score: 94 }), false);
  assert.equal(validCaseScore({ caseId: 'case-01', attempts: 0, mistakes: 0, hints: 0, durationMs: 30000, score: 100, completedAt: '2026-12-27T09:00:00.000Z' }), false);
  assert.equal(validCaseScore({ caseId: 'case-02', attempts: 4, mistakes: 1, hints: 1, durationMs: 30000, score: 96.5 }), false);

  // [3] Reject forged Case-01 and Case-02 scores over HTTP and emit `invalid_case_score` monitoring event
  for (const forgedCase of [
    { caseId: 'case-01', attempts: 5, mistakes: 2, hints: 0, durationMs: 40000, score: 100 },
    { caseId: 'case-02', attempts: 4, mistakes: 0, hints: 3, durationMs: 40000, score: 100 },
    { caseId: 'case-01', attempts: 3, mistakes: 1, hints: 0, durationMs: 40000, score: 50 },
    { caseId: 'case-02', attempts: 1, mistakes: 3, hints: 0, durationMs: 40000, score: 91 },
    { caseId: 'case-01', attempts: 0, mistakes: 0, hints: 0, durationMs: 40000, score: 100, completedAt: '2026-12-27T09:00:00.000Z' },
  ]) {
    const res = await h.call('/progress', {
      method: 'PUT', cookie: student.cookie, headers: { 'x-cardiosim-owner': student.id },
      body: { roundId: 'forged-case', revision: 0, data: makeRoundData({ cases: [forgedCase] }) },
    });
    assert.equal(res.status, 400, `Forged case payload must be rejected: ${JSON.stringify(forgedCase)}`);
  }
  assert.ok(h.securityEvents.some(e => e.event === 'invalid_case_score'), 'Monitoring must log invalid_case_score');

  // [17] Valid revision 0 -> 1 -> 2 (including legitimate Case-01 replay!) records append-only round_revisions
  const rev1Data = makeRoundData({
    preAnswers: Object.fromEntries(Object.entries(KNOWLEDGE_ANSWER_KEYS['final-1'].pre).map(([k, v]) => [k, k === '1' ? 'ก' : v])),
    preScore: 9,
  });
  const r1 = await h.call('/progress', {
    method: 'PUT', cookie: student.cookie, headers: { 'x-cardiosim-owner': student.id },
    body: { roundId: 'research-1', revision: 0, data: rev1Data },
  });
  assert.equal(r1.status, 200);
  assert.equal(r1.json.revision, 1);

  // [14] Idempotent duplicate retry at revision 0 succeeds cleanly without duplicating history
  const r1Dup = await h.call('/progress', {
    method: 'PUT', cookie: student.cookie, headers: { 'x-cardiosim-owner': student.id },
    body: { roundId: 'research-1', revision: 0, data: rev1Data },
  });
  assert.equal(r1Dup.status, 200);
  assert.equal(r1Dup.json.revision, 1);

  // [17] Attempt to tamper already-submitted preAnswers/preScore or un-submit 'pre' -> 409 research_integrity_violation!
  const tamperPre = await h.call('/progress', {
    method: 'PUT', cookie: student.cookie, headers: { 'x-cardiosim-owner': student.id },
    body: { roundId: 'research-1', revision: 1, data: { ...rev1Data, preAnswers: { ...KNOWLEDGE_ANSWER_KEYS['final-1'].pre }, preScore: 10 } },
  });
  assert.equal(tamperPre.status, 409);
  assert.equal(tamperPre.json.error, 'research_integrity_violation');

  const unsubmitPre = await h.call('/progress', {
    method: 'PUT', cookie: student.cookie, headers: { 'x-cardiosim-owner': student.id },
    body: {
      roundId: 'research-1',
      revision: 1,
      data: { ...rev1Data, sent: ['before'], sentAt: { before: rev1Data.sentAt.before } },
    },
  });
  assert.equal(unsubmitPre.status, 409);
  assert.equal(unsubmitPre.json.error, 'research_integrity_violation');

  const alterCreatedAt = await h.call('/progress', {
    method: 'PUT', cookie: student.cookie, headers: { 'x-cardiosim-owner': student.id },
    body: { roundId: 'research-1', revision: 1, data: { ...rev1Data, createdAt: '2026-12-20T00:00:00.000Z' } },
  });
  assert.equal(alterCreatedAt.status, 409);
  assert.equal(alterCreatedAt.json.error, 'research_integrity_violation');
  assert.ok(h.securityEvents.some(e => e.event === 'research_integrity_violation'));

  // Legitimate progression: Case-01 finished (94) -> replayed (100) + Case-02 (95) + post/after/survey
  const rev2Data = {
    ...rev1Data,
    step: 'cases',
    cases: [{ caseId: 'case-01', attempts: 5, mistakes: 2, hints: 0, durationMs: 42000, score: 94, completedAt: '2026-12-27T08:15:00.000Z' }],
  };
  const r2 = await h.call('/progress', {
    method: 'PUT', cookie: student.cookie, headers: { 'x-cardiosim-owner': student.id },
    body: { roundId: 'research-1', revision: 1, data: rev2Data },
  });
  assert.equal(r2.status, 200);

  const rev3Data = {
    ...rev2Data,
    step: 'results',
    sent: ['pre', 'before', 'lessons', 'post', 'after', 'survey'],
    postAnswers: { ...KNOWLEDGE_ANSWER_KEYS['final-1'].post },
    postScore: 10,
    confidenceAfter: Object.fromEntries(Array.from({ length: 17 }, (_, i) => [i + 1, 9])),
    surveyScores: Object.fromEntries(Array.from({ length: 10 }, (_, i) => ['q' + (i + 1), 5])),
    cases: [
      { caseId: 'case-01', attempts: 4, mistakes: 0, hints: 0, durationMs: 38000, score: 100, completedAt: '2026-12-27T08:20:00.000Z' },
      { caseId: 'case-02', attempts: 5, mistakes: 1, hints: 1, durationMs: 50000, score: 95, completedAt: '2026-12-27T08:25:00.000Z' },
    ],
  };
  const r3 = await h.call('/progress', {
    method: 'PUT', cookie: student.cookie, headers: { 'x-cardiosim-owner': student.id },
    body: { roundId: 'research-1', revision: 2, data: rev3Data },
  });
  assert.equal(r3.status, 200);

  // Append-only modification history captured all 3 revisions with unique SHA-256 digests and score progression
  const history = await h.store.listRoundRevisions(student.id, 'research-1');
  assert.equal(history.length, 3);
  assert.deepEqual(history.map(x => [x.revision, x.preScore, x.postScore, x.case1Score, x.case2Score]), [
    [1, 9, null, null, null],
    [2, 9, null, 94, null],
    [3, 9, 10, 100, 95],
  ]);
  assert.ok(history.every(x => /^[0-9a-f]{64}$/.test(x.payloadSha256)));

  // [18] Security monitoring events must NEVER contain emails, tokens, or raw learner answers
  const serializedEvents = JSON.stringify(h.securityEvents);
  assert.ok(!serializedEvents.includes('nurse.p2@kkumail.com'), 'Security logs must never leak emails');
  assert.ok(!serializedEvents.includes('__Host-cardiosim'), 'Security logs must never leak cookies');
});

test('Phase 2 [8,10,11,16,19]: Shared-IP 100-learner rate limits, SQLi defense, payload caps, audit logs, and secure SPSS export', async t => {
  const h = createHarness(t);
  const sharedIp = '203.0.113.250';
  const admin = await h.login({ sub: adminSub, email: 'dean@kkumail.com', hd: 'kkumail.com', ip: sharedIp });

  // [8] 100 students from ONE shared campus Wi-Fi IP all pass auth start (limit 300/min) with 0 rate limits
  for (let i = 0; i < 100; i++) {
    const start = await h.call('/auth/google', { headers: { 'cf-connecting-ip': sharedIp } });
    assert.equal(start.status, 303, `Shared-IP student #${i + 1} must not be rate limited`);
  }

  // Single abusive browser (same session cookie) exceeding authBrowserPerMin (20/min) gets 429 + Retry-After
  let got429 = false;
  for (let i = 0; i < 25; i++) {
    const res = await h.call('/auth/google', {
      cookie: admin.cookie,
      headers: { 'cf-connecting-ip': '198.51.100.77' },
    });
    if (res.status === 429) {
      got429 = true;
      assert.ok(Number(res.headers.get('retry-after')) >= 1);
      break;
    }
  }
  assert.equal(got429, true, 'Abusive single browser must trigger 429');
  assert.ok(h.securityEvents.some(e => e.event === 'auth_rate_limited'));

  const learner = await h.login({ sub: '301', email: 'student.export@kkumail.com', hd: 'kkumail.com', ip: sharedIp });
  const complete = makeRoundData({
    step: 'results',
    sent: ['pre', 'before', 'lessons', 'post', 'after', 'survey'],
    postAnswers: { ...KNOWLEDGE_ANSWER_KEYS['final-1'].post },
    postScore: 10,
    confidenceAfter: Object.fromEntries(Array.from({ length: 17 }, (_, i) => [i + 1, 8])),
    surveyScores: Object.fromEntries(Array.from({ length: 10 }, (_, i) => ['q' + (i + 1), 4])),
    cases: [
      { caseId: 'case-01', attempts: 5, mistakes: 1, hints: 0, durationMs: 30000, score: 97, completedAt: '2026-12-27T09:05:00.000Z' },
      { caseId: 'case-02', attempts: 4, mistakes: 0, hints: 1, durationMs: 35000, score: 98, completedAt: '2026-12-27T09:10:00.000Z' },
    ],
  });
  assert.equal((await h.call('/progress', {
    method: 'PUT', cookie: learner.cookie, headers: { 'x-cardiosim-owner': learner.id },
    body: { roundId: 'spss-round-1', revision: 0, data: complete },
  })).status, 200);

  // [10] Parameterized D1 queries safely handle SQLi payloads in search/sort/stageId
  const sqliSearch = await h.call('/admin/players', {
    method: 'POST', cookie: admin.cookie, headers: { 'x-cardiosim-owner': admin.id },
    body: { q: "' OR 1=1 --" },
  });
  assert.equal(sqliSearch.status, 200);
  assert.equal(sqliSearch.json.players.length, 0);

  const sqliSort = await h.call('/admin/players', {
    method: 'POST', cookie: admin.cookie, headers: { 'x-cardiosim-owner': admin.id },
    body: { sort: 'id; DROP TABLE players;--' },
  });
  assert.equal(sqliSort.status, 400);

  // [11] Payload size limits (>256KB progress, >4KB admin), Content-Encoding rejection, prototype keys rejected
  const hugeProgress = await h.call('/progress', {
    method: 'PUT', cookie: learner.cookie, headers: { 'x-cardiosim-owner': learner.id, 'content-type': 'application/json' },
    rawBody: '{"roundId":"' + 'a'.repeat(260 * 1024) + '"}',
  });
  assert.equal(hugeProgress.status, 413);

  const hugeAdmin = await h.call('/admin/players', {
    method: 'POST', cookie: admin.cookie, headers: { 'x-cardiosim-owner': admin.id, 'content-type': 'application/json' },
    rawBody: '{"q":"' + 'a'.repeat(5000) + '"}',
  });
  assert.equal(hugeAdmin.status, 413);

  const encodedBody = await h.call('/progress', {
    method: 'PUT', cookie: learner.cookie,
    headers: { 'x-cardiosim-owner': learner.id, 'content-type': 'application/json', 'content-encoding': 'gzip' },
    rawBody: '{}',
  });
  assert.equal(encodedBody.status, 415);

  const protoPayload = await h.call('/progress', {
    method: 'PUT', cookie: learner.cookie,
    headers: { 'x-cardiosim-owner': learner.id, 'content-type': 'application/json' },
    rawBody: '{"__proto__":{"role":"admin"},"roundId":"r1","revision":0,"data":{}}',
  });
  assert.equal(protoPayload.status, 400);

  // [16 & 19] Secure SPSS export: pseudonymous (zero emails), 77 variables, audited in D1
  const spss = await h.call('/admin/players', {
    method: 'POST', cookie: admin.cookie, headers: { 'x-cardiosim-owner': admin.id },
    body: { format: 'research_xlsx' },
  });
  assert.equal(spss.status, 200);
  assert.match(spss.headers.get('content-disposition') ?? '', /attachment; filename="cardiosim-research\.xlsx"/);
  assert.match(spss.headers.get('cache-control') ?? '', /no-store/);
  const inspected = inspectResearchWorkbookBytes(spss.raw, ['student.export@kkumail.com', 'dean@kkumail.com', 'google:301']);
  assert.equal(inspected.spssCompliant, true);
  assert.equal(inspected.dataRowCount, 1);

  const auditLogs = await h.store.listAdminAuditLogs(20);
  assert.ok(auditLogs.some(row => row.report === 'research_xlsx' && row.status === 200 && /^[0-9a-f]{64}$/.test(row.actor)));
  assert.ok(!JSON.stringify(auditLogs).includes('dean@kkumail.com'), 'Audit log must store HMAC actor only');
});

test('Phase 2 [7,12,13,15,20]: Backup/recovery, Functions headers, secrets fail-closed, commit verification, and dependency audit', async t => {
  // [12] Every Cloudflare Pages Function direct response carries full security headers
  const requiredHeaders = [
    ['x-content-type-options', 'nosniff'],
    ['referrer-policy', 'no-referrer'],
    ['x-frame-options', 'DENY'],
    ['strict-transport-security', 'max-age=31536000'],
    ['cross-origin-resource-policy', 'same-origin'],
  ];
  const responses = [
    await indexHandler({ request: new Request(origin + '/?backend=2'), next: () => new Response('ok') }),
    await indexHandler({ request: new Request(origin + '/?research=1'), next: () => new Response('ok') }),
    await adminHandler({ request: new Request(origin + '/admin?tamper=1'), next: () => new Response('ok') }),
    await gameHandler({ request: new Request(origin + '/game?case=case-01&from=web'), env: {}, next: () => new Response('ok') }),
    await apiRouteHandler({ request: new Request(origin + '/api/cardiosim/v1/session'), env: {} }),
  ];
  for (const res of responses) {
    for (const [name, expected] of requiredHeaders) {
      assert.equal(res.headers.get(name), expected, `Missing ${name} on status ${res.status}`);
    }
    assert.match(res.headers.get('content-security-policy') ?? '', /frame-ancestors 'none'/);
    assert.match(res.headers.get('cache-control') ?? '', /no-store/);
  }

  // [13] Secret management: fail-closed on missing/weak secrets + .gitignore blocks secrets/DBs
  const d1 = createLocalD1Database(':memory:');
  t.after(() => d1.close());
  const store = createD1Store(d1);
  assert.throws(() => createCloudflareApp({ store, env: { CARDIOSIM_ENABLE_REAL_ACCOUNTS: '1', CARDIOSIM_ORIGIN: 'http://insecure.invalid' } }));
  assert.throws(() => createCloudflareApp({
    store,
    env: {
      CARDIOSIM_ENABLE_REAL_ACCOUNTS: '1', CARDIOSIM_ORIGIN: origin,
      CARDIOSIM_GOOGLE_CLIENT_ID: 'c', CARDIOSIM_GOOGLE_CLIENT_SECRET: 's',
      CARDIOSIM_AUDIT_KEY: 'too-short', CARDIOSIM_COOKIE_SECRET: cookieSecretHex,
    },
  }));
  const gitignore = readFileSync(resolve('.gitignore'), 'utf8');
  for (const rule of ['.env', 'wrangler.toml', '.dev.vars', '*.sqlite']) {
    assert.ok(gitignore.includes(rule), `.gitignore must protect ${rule}`);
  }

  // [7] Backup & recovery verification (including round_revisions + SHA-256 sidecar tamper detection)
  const backupDir = mkdtempSync(join(tmpdir(), 'cardiosim-p2-backup-'));
  t.after(() => rmSync(backupDir, { recursive: true, force: true }));
  const schemaSql = readFileSync(resolve('cloudflare/schema.sql'), 'utf8');
  const dumpSql = schemaSql + `
    INSERT INTO players(id, email, account_type) VALUES('google:p1', 'p1@kkumail.com', 'kku');
    INSERT INTO rounds(player_id, round_id, revision, payload, updated_at) VALUES('google:p1', 'r1', 1, '{}', '2026-12-27T00:00:00.000Z');
    INSERT INTO round_order(player_id, round_id, first_seen_at) VALUES('google:p1', 'r1', '2026-12-27T00:00:00.000Z');
    INSERT INTO round_revisions(player_id, round_id, revision, payload_sha256, step, pre_score, recorded_at)
      VALUES('google:p1', 'r1', 1, '${'a'.repeat(64)}', 'pre', 8, '2026-12-27T00:00:00.000Z');
  `;
  const backup = backupD1Database({
    databaseName: 'cardiosim-staging-db',
    destDir: backupDir,
    exporter: file => writeFileSync(file, dumpSql, 'utf8'),
  });
  assert.equal(backup.ok, true);
  assert.equal(backup.counts.players, 1);
  assert.equal(backup.counts.rounds, 1);
  assert.equal(backup.counts.round_revisions, 1);
  const sidecarOk = verifyD1BackupSidecar(backup.backupFile, backup.sidecarFile);
  assert.equal(sidecarOk.ok, true);
  assert.equal(sidecarOk.counts.round_revisions, 1);

  // Tampering with the backup file must fail SHA-256 sidecar verification
  writeFileSync(backup.backupFile, dumpSql + '\n-- tampered\n', 'utf8');
  assert.throws(() => verifyD1BackupSidecar(backup.backupFile, backup.sidecarFile), /SHA-256 mismatch/);

  // [15] Deployment commit verification passes on matching commit meta and fails on mismatch
  const mockHeaders = new Headers({
    'content-type': 'text/html; charset=utf-8',
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'referrer-policy': 'no-referrer',
    'content-security-policy': "default-src 'self'; script-src 'self' 'sha256-abc='; frame-ancestors 'none'",
    'strict-transport-security': 'max-age=31536000',
    'cache-control': 'no-store',
  });
  const htmlWithCommit = '<!doctype html><head><meta name="cardiosim-build" content="47d7469abc12" /></head><body><div id="root"></div><script type="module" src="/assets/app-12345678.js"></script></body>';
  const mockFetcher = async target => {
    const u = new URL(target);
    if (u.pathname === '/' && !u.search) return { status: 200, headers: mockHeaders, text: async () => htmlWithCommit };
    if (u.pathname === '/' && u.searchParams.has('research')) return { status: 404, headers: mockHeaders, text: async () => '' };
    if (u.pathname === '/' && u.searchParams.get('backend-admin') === '1') return { status: 303, headers: new Headers({ location: '/admin' }), text: async () => '' };
    if (u.pathname === '/' && (u.searchParams.has('backend') || u.searchParams.has('backend-admin') || u.searchParams.has('debug'))) {
      return { status: 303, headers: new Headers({ location: '/' }), text: async () => '' };
    }
    if (u.pathname === '/admin') return { status: 200, headers: mockHeaders, text: async () => htmlWithCommit };
    if (u.pathname === '/game') return { status: 303, headers: new Headers({ location: '/' }), text: async () => '' };
    if (u.pathname === '/assets/app-12345678.js') {
      return { status: 200, headers: new Headers({ 'content-type': 'application/javascript', 'cache-control': 'public, max-age=31536000, immutable' }) };
    }
    if (u.pathname.startsWith('/assets/')) return { status: 404, headers: new Headers({ 'content-type': 'text/html' }) };
    if (u.pathname === '/api/cardiosim/v1/session') {
      return { status: 200, headers: new Headers({ 'cache-control': 'no-store' }), json: async () => ({ user: null, expiresAt: null, demo: false, google: true }) };
    }
    if (u.pathname === '/api/cardiosim/v1/auth/demo') {
      return { status: 404, headers: new Headers(), json: async () => ({ error: 'disabled' }) };
    }
    if (u.pathname === '/api/cardiosim/v1/auth/google') {
      return {
        status: 303,
        headers: new Headers({
          location: 'https://accounts.google.com/o/oauth2/v2/auth?redirect_uri=' + encodeURIComponent(origin + '/api/cardiosim/v1/auth/google/callback') + '&code_challenge_method=S256&code_challenge=abc&state=s1&nonce=n1&scope=openid+email',
          'set-cookie': '__Host-cardiosim-flow=x.y; Path=/; HttpOnly; SameSite=Lax; Secure',
        }),
      };
    }
    return { status: 401, headers: new Headers(), json: async () => ({ error: 'authentication_required' }) };
  };
  const liveOk = await verifyLiveStaging({ origin, fetcher: mockFetcher, expectCommit: '47d7469' });
  assert.equal(liveOk.ok, true, JSON.stringify(liveOk.checks.filter(c => !c.ok)));
  const liveMismatch = await verifyLiveStaging({ origin, fetcher: mockFetcher, expectCommit: 'deadbee' });
  assert.equal(liveMismatch.ok, false);
  assert.equal(liveMismatch.checks.find(c => c.name === 'deployed_commit_matches_expected')?.ok, false);

  // [20] Dependency security monitoring gate passes cleanly on 0 prod vulnerabilities and fails on moderate+
  const depPass = checkDependencySecurity({
    runner: () => ({ metadata: { vulnerabilities: { info: 0, low: 0, moderate: 0, high: 0, critical: 0, total: 0 } } }),
  });
  assert.equal(depPass.ok, true);
  const depFail = checkDependencySecurity({
    runner: () => ({ metadata: { vulnerabilities: { info: 0, low: 0, moderate: 1, high: 0, critical: 0, total: 1 } } }),
  });
  assert.equal(depFail.ok, false);
});

test('Phase 2 Final: Case-01/02 reconciliation (VERIFIED/INCOMPLETE/REVIEW_REQUIRED), AES-256-GCM encrypted backup/restore, and zero-PII security alerting', async t => {
  const alerts = [];
  const webhookCalls = [];
  const d1 = createLocalD1Database(':memory:');
  t.after(() => d1.close());
  const store = createD1Store(d1);
  const pendingClaims = new Map();
  const app = createCloudflareApp({
    store,
    onAlert: a => alerts.push(a),
    alertThresholds: { adminDenialsCount: 3, scoreAnomalyCount: 2, exportBurstCount: 2, cooldownMs: 0 },
    env: {
      CARDIOSIM_ENABLE_REAL_ACCOUNTS: '1',
      CARDIOSIM_ORIGIN: origin,
      CARDIOSIM_GOOGLE_CLIENT_ID: clientId,
      CARDIOSIM_GOOGLE_CLIENT_SECRET: clientSecret,
      CARDIOSIM_KKU_DOMAINS: 'kkumail.com',
      CARDIOSIM_ADMIN_SUBJECTS: adminSub,
      CARDIOSIM_AUDIT_KEY: auditKeyHex,
      CARDIOSIM_COOKIE_SECRET: cookieSecretHex,
      CARDIOSIM_ALERT_WEBHOOK_URL: 'https://alerts.cardiosim.invalid/hook',
    },
    fetcher: async (url, init = {}) => {
      const target = String(url);
      if (target === 'https://alerts.cardiosim.invalid/hook') {
        webhookCalls.push(JSON.parse(String(init.body ?? '{}')));
        return new Response('ok', { status: 200 });
      }
      if (target === 'https://www.googleapis.com/oauth2/v3/certs') {
        return new Response(JSON.stringify({ keys: [jwk] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (target === 'https://oauth2.googleapis.com/token') {
        const params = new URLSearchParams(String(init.body ?? ''));
        const entry = pendingClaims.get(params.get('code'));
        pendingClaims.delete(params.get('code'));
        const nowSec = Math.floor(Date.now() / 1000);
        const idToken = await new SignJWT({
          sub: entry.sub, email: entry.email, email_verified: true,
          ...(entry.hd ? { hd: entry.hd } : {}), nonce: entry.nonce,
        }).setProtectedHeader({ alg: 'RS256', kid: jwk.kid })
          .setIssuer('https://accounts.google.com').setAudience(clientId)
          .setIssuedAt(nowSec).setExpirationTime(nowSec + 300).sign(signer.privateKey);
        return new Response(JSON.stringify({ id_token: idToken }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      throw new Error('Unexpected fetch: ' + target);
    },
  });

  async function call(path, { method = 'GET', body, cookie, headers = {} } = {}) {
    const h = new Headers({ host: new URL(origin).host, ...headers });
    if (method !== 'GET') h.set('origin', origin);
    if (cookie) h.set('cookie', cookie);
    if (body !== undefined) h.set('content-type', 'application/json');
    const res = await app.handle(new Request(origin + api + path, {
      method, headers: h, body: body !== undefined ? JSON.stringify(body) : undefined,
    }));
    const text = await res.text();
    return { status: res.status, headers: res.headers, cookies: res.headers.getSetCookie?.() ?? [], json: res.headers.get('content-type')?.includes('json') ? JSON.parse(text) : null };
  }
  async function login(sub, email, hd) {
    const s = await call('/auth/google');
    const u = new URL(s.headers.get('location'));
    const code = 'f-' + sub + '-' + Math.random().toString(36).slice(2);
    pendingClaims.set(code, { sub, email, hd, nonce: u.searchParams.get('nonce') });
    const flowCookie = s.cookies.find(c => c.startsWith('__Host-cardiosim-flow='))?.split(';')[0] ?? '';
    const cb = await call(`/auth/google/callback?state=${encodeURIComponent(u.searchParams.get('state'))}&code=${encodeURIComponent(code)}`, { cookie: flowCookie });
    return { id: `google:${sub}`, cookie: cb.cookies.find(c => c.startsWith('__Host-cardiosim='))?.split(';')[0] ?? '' };
  }

  const learner = await login('701', 'reconcile@kkumail.com', 'kkumail.com');
  const h = { 'x-cardiosim-owner': learner.id };

  // 1a. Case saved BEFORE events arrive -> INCOMPLETE (original score preserved)
  assert.equal((await call('/progress', {
    method: 'PUT', cookie: learner.cookie, headers: h,
    body: {
      roundId: 'rec-1', revision: 0,
      data: makeRoundData({
        step: 'cases',
        cases: [{ caseId: 'case-01', attempts: 3, mistakes: 1, hints: 0, durationMs: 30000, score: 97, completedAt: '2026-12-27T09:05:00.000Z' }],
      }),
    },
  })).status, 200);
  let ver = await store.listCaseVerifications(learner.id, 'rec-1');
  assert.equal(ver.length, 1);
  assert.equal(ver[0].status, 'INCOMPLETE');
  assert.equal(ver[0].reportedScore, 97);

  // 1b. Matching server events arrive late -> automatically upgrades INCOMPLETE -> VERIFIED!
  assert.equal((await call('/events', {
    method: 'POST', cookie: learner.cookie, headers: h,
    body: {
      events: [
        { eventId: 'rec-e1', roundId: 'rec-1', attemptId: 'try-1', caseId: 'case-01', stageId: 'ASSESSMENT', kind: 'wrong_target', reason: 'wrong_target', itemId: 'stethoscope', targetId: 'head', atMs: 1800000000001 },
        { eventId: 'rec-e2', roundId: 'rec-1', attemptId: 'try-1', caseId: 'case-01', stageId: 'ASSESSMENT', kind: 'step_success', itemId: 'stethoscope', targetId: 'chest', atMs: 1800000000002 },
        { eventId: 'rec-e3', roundId: 'rec-1', attemptId: 'try-1', caseId: 'case-01', stageId: 'ECG', kind: 'step_success', itemId: 'ecg', targetId: 'v1', atMs: 1800000000003 },
      ],
    },
  })).status, 200);
  ver = await store.listCaseVerifications(learner.id, 'rec-1');
  assert.equal(ver[0].status, 'VERIFIED');
  assert.equal(ver[0].serverMistakes, 1);
  assert.equal(ver[0].serverSuccesses, 2);

  // 1c. Client under-reports mistakes (claims mistakes:0, score:100 while server recorded 2 mistakes in Case-02)
  // -> Saved without deletion/overwrite, flagged REVIEW_REQUIRED!
  assert.equal((await call('/events', {
    method: 'POST', cookie: learner.cookie, headers: h,
    body: {
      events: [
        { eventId: 'rec-c2-1', roundId: 'rec-1', attemptId: 'try-1', caseId: 'case-02', stageId: 'EMERGENCY', kind: 'wrong_target', reason: 'wrong_tool', itemId: 'nasal', targetId: 'face', atMs: 1800000010001 },
        { eventId: 'rec-c2-2', roundId: 'rec-1', attemptId: 'try-1', caseId: 'case-02', stageId: 'EMERGENCY', kind: 'wrong_confirmation', itemId: 'med', targetId: 'iv', atMs: 1800000010002 },
        { eventId: 'rec-c2-3', roundId: 'rec-1', attemptId: 'try-1', caseId: 'case-02', stageId: 'EMERGENCY', kind: 'step_success', itemId: 'o2', targetId: 'face', atMs: 1800000010003 },
      ],
    },
  })).status, 200);
  assert.equal((await call('/progress', {
    method: 'PUT', cookie: learner.cookie, headers: h,
    body: {
      roundId: 'rec-1', revision: 1,
      data: makeRoundData({
        step: 'report',
        cases: [
          { caseId: 'case-01', attempts: 3, mistakes: 1, hints: 0, durationMs: 30000, score: 97, completedAt: '2026-12-27T09:05:00.000Z' },
          { caseId: 'case-02', attempts: 3, mistakes: 0, hints: 0, durationMs: 25000, score: 100, completedAt: '2026-12-27T09:10:00.000Z' },
        ],
      }),
    },
  })).status, 200);
  ver = await store.listCaseVerifications(learner.id, 'rec-1');
  const c2Ver = ver.find(v => v.caseId === 'case-02');
  assert.equal(c2Ver.status, 'REVIEW_REQUIRED');
  assert.equal(c2Ver.reportedScore, 100, 'Original score must never be overwritten or deleted');
  assert.ok(c2Ver.reasons.includes('mistakes_below_server_events'));
  assert.ok(c2Ver.reasons.includes('score_exceeds_server_event_ceiling'));

  // 1d. Play Again (`try-2`) with clean 0 mistakes & score 100 reconciles against latest attempt -> VERIFIED!
  assert.equal((await call('/events', {
    method: 'POST', cookie: learner.cookie, headers: h,
    body: {
      events: [
        { eventId: 'rec-c2-t2-1', roundId: 'rec-1', attemptId: 'try-2', caseId: 'case-02', stageId: 'EMERGENCY', kind: 'step_success', itemId: 'o2', targetId: 'face', atMs: 1800000090001 },
        { eventId: 'rec-c2-t2-2', roundId: 'rec-1', attemptId: 'try-2', caseId: 'case-02', stageId: 'MEDICATION', kind: 'step_success', itemId: 'med', targetId: 'iv', atMs: 1800000090002 },
      ],
    },
  })).status, 200);
  ver = await store.listCaseVerifications(learner.id, 'rec-1');
  assert.equal(ver.find(v => v.caseId === 'case-02').status, 'VERIFIED');

  // 2. AES-256-GCM Encrypted Backup & Isolated Restore Verification (with score checksums!)
  const encDir = mkdtempSync(join(tmpdir(), 'cardiosim-enc-backup-'));
  t.after(() => rmSync(encDir, { recursive: true, force: true }));
  const backupKey = '5f'.repeat(32);
  const schemaSql = readFileSync(resolve('cloudflare/schema.sql'), 'utf8');
  const samplePayload = JSON.stringify({
    preScore: 8, postScore: 10,
    cases: [{ caseId: 'case-01', score: 97 }, { caseId: 'case-02', score: 95 }],
  });
  const dumpSql = schemaSql + `
    INSERT INTO players(id, email, account_type) VALUES('google:b1', 'secret.student@kkumail.com', 'kku');
    INSERT INTO rounds(player_id, round_id, revision, payload, updated_at) VALUES('google:b1', 'r1', 2, '${samplePayload}', '2026-12-27T09:00:00.000Z');
    INSERT INTO round_order(player_id, round_id, first_seen_at) VALUES('google:b1', 'r1', '2026-12-27T09:00:00.000Z');
    INSERT INTO round_revisions(player_id, round_id, revision, payload_sha256, step, pre_score, post_score, case1_score, case2_score, recorded_at)
      VALUES('google:b1', 'r1', 2, '${'b'.repeat(64)}', 'results', 8, 10, 97, 95, '2026-12-27T09:00:00.000Z');
    INSERT INTO case_verifications(player_id, round_id, case_id, revision, status, reported_score, reported_mistakes, reported_hints, server_mistakes, server_successes, event_count, reasons, verified_at)
      VALUES('google:b1', 'r1', 'case-01', 2, 'VERIFIED', 97, 1, 0, 1, 5, 6, '[]', '2026-12-27T09:00:00.000Z');
  `;
  const encBackup = backupD1Database({
    databaseName: 'cardiosim-staging-db',
    destDir: encDir,
    keyHex: backupKey,
    exporter: file => writeFileSync(file, dumpSql, 'utf8'),
  });
  assert.equal(encBackup.ok, true);
  assert.equal(encBackup.encrypted, true);
  assert.ok(encBackup.backupFile.endsWith('.sql.enc'));
  const rawCiphertext = readFileSync(encBackup.backupFile).toString('utf8');
  assert.ok(!rawCiphertext.includes('secret.student@kkumail.com'), 'Encrypted backup must not contain plaintext email');
  assert.deepEqual(encBackup.scoreChecksums, {
    roundsWithPayload: 1, preScoreSum: 8, postScoreSum: 10, case1ScoreSum: 97, case2ScoreSum: 95,
  });
  assert.equal(encBackup.counts.case_verifications, 1);
  // Wrong key must fail decryption
  assert.throws(() => verifyD1BackupSidecar(encBackup.backupFile, encBackup.sidecarFile, { keyHex: '6a'.repeat(32) }));

  // 3. Zero-PII Security Alerting: repeated admin denials + score anomaly spike + webhook sanitized
  for (let i = 0; i < 3; i++) {
    assert.equal((await call('/admin/players', { method: 'POST', cookie: learner.cookie, headers: h, body: {} })).status, 403);
  }
  assert.ok(alerts.some(a => a.alert === 'repeated_admin_denials'), 'Expected repeated_admin_denials alert');
  assert.equal((await call('/progress', {
    method: 'PUT', cookie: learner.cookie, headers: h,
    body: { roundId: 'bad-score-alert', revision: 0, data: makeRoundData({ cases: [{ caseId: 'case-01', attempts: 4, mistakes: 2, hints: 0, durationMs: 30000, score: 100 }] }) },
  })).status, 400);
  assert.ok(alerts.some(a => a.alert === 'case_score_anomaly_spike'), 'Expected case_score_anomaly_spike alert');
  assert.ok(webhookCalls.length >= 2, 'Expected HTTPS webhook notifications');
  const allAlertText = JSON.stringify({ alerts, webhookCalls });
  assert.ok(!allAlertText.includes('reconcile@kkumail.com'), 'Alerts must never leak learner email');
  assert.ok(!allAlertText.includes('__Host-cardiosim'), 'Alerts must never leak session cookie');
});
