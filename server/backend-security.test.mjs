import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { manageAdmins } from '../scripts/manage-admins.mjs';
import { createAdminReportLimiter, createLearnerApiLimiter, handleBackendRequest } from './backend-api.mjs';
import { createAdminAuditWriter } from './backend-audit-writer.mjs';
import { createAuthStartLimiter, createBackendAuth, createClientIpResolver } from './backend-auth.mjs';
import { createBackendStore } from './backend-store.mjs';

const api = '/api/cardiosim/v1';
const site = 'https://security.cardiosim.invalid';
const clientId = 'phase5a-client-id';
const clientSecret = 'CANARY-CLIENT-SECRET-DO-NOT-LOG';
const auditSecretKey = 'a1'.repeat(32);
const adminSub = '999999999999999999901';
const studentSub = n => `100000000000000000${String(n).padStart(3, '0')}`;
const sharedCampusIp = '203.0.113.42'; // RFC 5737 TEST-NET-3 synthetic classroom NAT IP

const signer = await generateKeyPair('RS256');
const jwk = { ...await exportJWK(signer.publicKey), kid: 'sec-key-1', alg: 'RS256', use: 'sig' };

const sampleRound = {
  roundId: 'sec-round-1',
  revision: 0,
  data: {
    step: 'results',
    selectedLesson: 6,
    cursor: 0,
    reviewed: [1, 2, 3, 4, 5, 6],
    version: 'final-1',
    instrumentVersions: { knowledge: 'final-1', confidence: 'rev-2', satisfaction: '1' },
    sent: ['pre', 'before', 'lessons', 'post', 'after', 'survey'],
    preAnswers: { 1: 'ง', 2: 'ค', 3: 'ค', 4: 'ข', 5: 'ค', 6: 'ข', 7: 'ก', 8: 'ก', 9: 'ข', 10: 'ก' },
    postAnswers: { 1: 'ก', 2: 'ข', 3: 'ข', 4: 'ง', 5: 'ค', 6: 'ง', 7: 'ข', 8: 'ค', 9: 'ก', 10: 'ง' },
    preScore: 10,
    postScore: 10,
    confidenceBefore: Object.fromEntries(Array.from({ length: 17 }, (_, i) => [i + 1, 5])),
    confidenceAfter: Object.fromEntries(Array.from({ length: 17 }, (_, i) => [i + 1, 9])),
    surveyScores: Object.fromEntries(Array.from({ length: 10 }, (_, i) => ['q' + (i + 1), 5])),
    cases: [{ caseId: 'case-01', attempts: 2, mistakes: 0, hints: 0, durationMs: 12000, score: 100 }],
  },
};

const sampleEvent = (n = 1) => ({
  eventId: `sec-evt-${n}`,
  roundId: 'sec-round-1',
  attemptId: 'try-1',
  caseId: 'case-01',
  stageId: 'ASSESSMENT',
  kind: 'step_success',
  itemId: 'stethoscope',
  targetId: 'chest',
  atMs: 1800000000000 + n,
});

async function createSecurityHarness(t, {
  elapsedNow = () => 1_000,
  wallNow = () => Date.UTC(2026, 11, 24),
  limitAuthStart = createAuthStartLimiter({ now: () => elapsedNow() }),
  limitLearnerApi = createLearnerApiLimiter({ now: () => elapsedNow() }),
  limitAdminReport = createAdminReportLimiter({ now: () => elapsedNow() }),
  auditSink,
  auditTimeoutMs = 150,
  dbFile = ':memory:',
  adminSubjects = [adminSub],
} = {}) {
  const auditLines = [];
  const defaultSink = (line, done) => {
    auditLines.push(line.toString('utf8'));
    done(null, line.length);
  };
  const auditAdminAccess = createAdminAuditWriter(auditSink ?? defaultSink);
  const auditActorId = id => createHmac('sha256', Buffer.from(auditSecretKey, 'hex')).update('cardiosim:admin:' + id).digest('hex');
  const store = createBackendStore(dbFile, { scope: 'demo', now: () => new Date(wallNow()) });
  const pendingClaims = new Map();

  const auth = createBackendAuth({
    origin: site,
    now: () => wallNow(),
    elapsedNow: () => elapsedNow(),
    limitAuthStart,
    getClientIp: createClientIpResolver('x-forwarded-for'),
    isAdminRevoked: subject => store.isAdminRevoked(subject),
    google: {
      clientId,
      clientSecret,
      adminSubjects,
    },
    request: async (url, options) => {
      if (String(url) === 'https://www.googleapis.com/oauth2/v3/certs') {
        return Response.json({ keys: [jwk] });
      }
      if (String(url) === 'https://oauth2.googleapis.com/token') {
        const body = Object.fromEntries(options.body);
        const claim = pendingClaims.get(body.code);
        if (!claim) return new Response('invalid_grant', { status: 400 });
        pendingClaims.delete(body.code);
        const challenge = createHash('sha256').update(body.code_verifier).digest('base64url');
        assert.equal(challenge, claim.challenge);
        const id_token = await new SignJWT({
          sub: claim.sub,
          email: claim.email,
          email_verified: true,
          nonce: claim.nonce,
          ...(claim.hd ? { hd: claim.hd } : {}),
        })
          .setProtectedHeader({ alg: 'RS256', kid: jwk.kid })
          .setIssuer('https://accounts.google.com')
          .setAudience(clientId)
          .setIssuedAt(Math.floor(wallNow() / 1000))
          .setExpirationTime(Math.floor(wallNow() / 1000) + 300)
          .sign(signer.privateKey);
        return Response.json({ id_token });
      }
      throw new Error('Unexpected upstream URL: ' + url);
    },
  });

  const server = createServer(async (req, res) => {
    try {
      if (await auth.handleAuthRequest(req, res)) return;
      if (await handleBackendRequest(req, res, {
        store,
        origin: site,
        authenticate: auth.authenticate,
        auditActorId,
        auditAdminAccess,
        auditTimeoutMs,
        limitAdminReport,
        limitLearnerApi,
        onRevokeAdmin: auth.demoteAdminSessions,
      })) return;
      res.writeHead(404).end();
    } catch {
      if (!res.headersSent) res.writeHead(500).end();
      else res.destroy();
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  let closed = false;
  const close = async () => {
    if (closed) return;
    closed = true;
    server.closeAllConnections?.();
    await new Promise(resolve => server.close(resolve));
    store.close();
  };
  t.after(close);
  const { port } = server.address();

  function httpCall(path, { method = 'GET', cookie = '', headers = {}, body } = {}) {
    const payload = body === undefined ? undefined : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
    return new Promise((resolve, reject) => {
      const req = request({
        host: '127.0.0.1',
        port,
        path: api + path,
        method,
        agent: false,
        headers: {
          host: new URL(site).host,
          origin: site,
          ...(cookie ? { cookie } : {}),
          ...(payload ? { 'content-type': 'application/json', 'content-length': payload.byteLength } : {}),
          ...headers,
        },
      }, res => {
        const chunks = [];
        res.on('data', chunk => chunks.push(chunk));
        res.on('end', () => {
          const raw = Buffer.concat(chunks);
          const text = raw.toString('utf8');
          const cookies = res.headers['set-cookie'] ?? [];
          resolve({
            status: res.statusCode,
            headers: res.headers,
            cookies,
            cookie: cookies.at(-1)?.split(';')[0] ?? '',
            raw,
            text,
            json: res.headers['content-type']?.startsWith('application/json') ? JSON.parse(text) : null,
          });
        });
      });
      req.on('error', reject);
      req.end(payload);
    });
  }

  async function loginAs({ sub, email, hd, clientIp = sharedCampusIp }) {
    const start = await httpCall('/auth/google', {
      headers: { 'x-forwarded-for': clientIp },
    });
    assert.equal(start.status, 303, `Expected 303 redirect on login start, got ${start.status}`);
    const authUrl = new URL(start.headers.location);
    const code = `CANARY-CODE-${sub}-${Math.random().toString(36).slice(2)}`;
    pendingClaims.set(code, {
      sub,
      email,
      hd,
      nonce: authUrl.searchParams.get('nonce'),
      challenge: authUrl.searchParams.get('code_challenge'),
    });
    const cb = await httpCall(
      `/auth/google/callback?state=${encodeURIComponent(authUrl.searchParams.get('state'))}&code=${encodeURIComponent(code)}`,
      { cookie: start.cookie, headers: { 'x-forwarded-for': clientIp } },
    );
    assert.equal(cb.status, 303);
    assert.equal(cb.headers.location, '/?backend=1&signedIn=1');
    return { cookie: cb.cookie, id: `google:${sub}`, code };
  }

  return { auth, store, httpCall, loginAs, auditLines, auditActorId, close };
}

test('Phase 5A: unauthenticated, player-to-admin, expired session, and live admin/user revocation are strictly enforced', async t => {
  let elapsed = 1_000;
  const h = await createSecurityHarness(t, { elapsedNow: () => elapsed });

  // 1. Unauthenticated requests rejected on ALL player and admin endpoints (including exports)
  for (const [path, method, body] of [
    ['/progress', 'GET', undefined],
    ['/progress', 'PUT', sampleRound],
    ['/events', 'POST', { events: [sampleEvent(1)] }],
    ['/admin/players', 'POST', {}],
    ['/admin/players', 'POST', { format: 'xlsx' }],
    ['/admin/players', 'POST', { format: 'research_xlsx' }],
    ['/admin/player', 'POST', { playerId: 'google:' + studentSub(1) }],
    ['/admin/player', 'POST', { playerId: 'google:' + studentSub(1), format: 'xlsx' }],
  ]) {
    const res = await h.httpCall(path, { method, body });
    assert.equal(res.status, 401, `Expected 401 for unauthenticated ${method} ${path}`);
  }

  // 2. Sign in 1 player and 1 admin, save player data
  const student = await h.loginAs({ sub: studentSub(1), email: 'student01@kkumail.com', hd: 'kkumail.com' });
  const admin = await h.loginAs({ sub: adminSub, email: 'admin.nurse@kkumail.com', hd: 'kkumail.com' });
  assert.equal(h.auth.activeSessionCount(), 2);

  const save = await h.httpCall('/progress', {
    method: 'PUT',
    cookie: student.cookie,
    headers: { 'x-cardiosim-owner': student.id },
    body: sampleRound,
  });
  assert.equal(save.status, 200);

  // 3. Regular player cannot access ANY admin endpoint (JSON, xlsx, research_xlsx)
  for (const [path, body] of [
    ['/admin/players', {}],
    ['/admin/players', { format: 'xlsx' }],
    ['/admin/players', { format: 'research_xlsx' }],
    ['/admin/player', { playerId: student.id }],
    ['/admin/player', { playerId: student.id, format: 'xlsx' }],
  ]) {
    const denied = await h.httpCall(path, {
      method: 'POST',
      cookie: student.cookie,
      headers: { 'x-cardiosim-owner': student.id },
      body,
    });
    assert.equal(denied.status, 403, `Expected 403 for player accessing ${path}`);
    assert.equal(denied.json.error, 'admin_required');
  }

  // 4. Admin can access before revocation
  const allowed = await h.httpCall('/admin/players', {
    method: 'POST',
    cookie: admin.cookie,
    headers: { 'x-cardiosim-owner': admin.id },
    body: {},
  });
  assert.equal(allowed.status, 200);
  assert.equal(allowed.json.players.length, 1);

  // 5. Revoke admin privileges mid-session -> active session immediately demoted to player
  assert.equal(h.auth.revokeAdmin(admin.id), 1);
  const demotedSession = await h.httpCall('/session', { cookie: admin.cookie });
  assert.equal(demotedSession.json.user.role, 'player');
  const afterRevokeAdmin = await h.httpCall('/admin/players', {
    method: 'POST',
    cookie: admin.cookie,
    headers: { 'x-cardiosim-owner': admin.id },
    body: {},
  });
  assert.equal(afterRevokeAdmin.status, 403);
  assert.equal(afterRevokeAdmin.json.error, 'admin_required');

  // Re-login as the revoked admin subject must NOT re-grant admin role!
  const relogin = await h.loginAs({ sub: adminSub, email: 'admin.nurse@kkumail.com', hd: 'kkumail.com' });
  const reloginSession = await h.httpCall('/session', { cookie: relogin.cookie });
  assert.equal(reloginSession.json.user.role, 'player');

  // 6. Revoke student's active session immediately -> 401 on subsequent save
  assert.equal(h.auth.revokeUser(student.id), 1);
  const afterRevokeUser = await h.httpCall('/progress', {
    method: 'GET',
    cookie: student.cookie,
    headers: { 'x-cardiosim-owner': student.id },
  });
  assert.equal(afterRevokeUser.status, 401);

  // 7. Monotonic session expiry (8h for player)
  const freshStudent = await h.loginAs({ sub: studentSub(2), email: 'student02@gmail.com' });
  elapsed += 28_800 * 1000;
  const expired = await h.httpCall('/progress', {
    method: 'GET',
    cookie: freshStudent.cookie,
    headers: { 'x-cardiosim-owner': freshStudent.id },
  });
  assert.equal(expired.status, 401);

  // 8. Emergency revokeAll clears every live session
  await h.loginAs({ sub: studentSub(3), email: 'student03@gmail.com' });
  assert.ok(h.auth.activeSessionCount() >= 1);
  h.auth.revokeAll();
  assert.equal(h.auth.activeSessionCount(), 0);
});

test('Phase 5A: 100 concurrent students behind ONE shared campus Wi-Fi IP succeed while a single abusive account is throttled', async t => {
  let elapsed = 10_000;
  const h = await createSecurityHarness(t, { elapsedNow: () => elapsed });

  // All 100 distinct browsers share the exact same classroom Wi-Fi NAT IP
  const students = await Promise.all(
    Array.from({ length: 100 }, (_, i) => h.loginAs({
      sub: studentSub(i + 1),
      email: `nurse${String(i + 1).padStart(3, '0')}@kkumail.com`,
      hd: 'kkumail.com',
      clientIp: sharedCampusIp,
    })),
  );
  assert.equal(students.length, 100);
  assert.equal(h.auth.activeSessionCount(), 100);

  // All 100 students concurrently load progress, save progress, and send events from the same IP
  const results = await Promise.all(students.map(async (s, i) => {
    const headers = { 'x-cardiosim-owner': s.id, 'x-forwarded-for': sharedCampusIp };
    const load = await h.httpCall('/progress', { method: 'GET', cookie: s.cookie, headers });
    const put = await h.httpCall('/progress', { method: 'PUT', cookie: s.cookie, headers, body: sampleRound });
    const ev = await h.httpCall('/events', { method: 'POST', cookie: s.cookie, headers, body: { events: [sampleEvent(i + 1)] } });
    return [load.status, put.status, ev.status];
  }));
  for (const statuses of results) {
    assert.deepEqual(statuses, [200, 200, 200], 'No student in a 100-user shared-IP classroom may hit 429');
  }

  // One runaway/abusive browser spamming /auth/google with its own cookie hits 429 after browserLimit (20)
  const spammer = students[0];
  let browserLimited = null;
  for (let i = 0; i < 25; i++) {
    const r = await h.httpCall('/auth/google', {
      cookie: spammer.cookie,
      headers: { 'x-forwarded-for': sharedCampusIp },
    });
    if (r.status === 429) {
      browserLimited = r;
      break;
    }
  }
  assert.ok(browserLimited, 'Runaway browser loop must be rate-limited');
  assert.ok(Number(browserLimited.headers['retry-after']) > 0);

  // Navigation request from a rate-limited browser redirects cleanly with authError=busy
  const navLimited = await h.httpCall('/auth/google', {
    cookie: spammer.cookie,
    headers: { 'sec-fetch-mode': 'navigate', 'x-forwarded-for': sharedCampusIp },
  });
  assert.equal(navLimited.status, 303);
  assert.equal(navLimited.headers.location, '/?backend=1&authError=busy');

  // Meanwhile, a 101st fresh student on the EXACT SAME classroom Wi-Fi IP still signs in cleanly!
  const student101 = await h.loginAs({
    sub: studentSub(101),
    email: 'nurse101@kkumail.com',
    hd: 'kkumail.com',
    clientIp: sharedCampusIp,
  });
  assert.equal(student101.id, 'google:' + studentSub(101));

  // One abusive player spamming /progress hits 429 after 120 req/min WITHOUT affecting student #2!
  const spamHeaders = { 'x-cardiosim-owner': spammer.id, 'x-forwarded-for': sharedCampusIp };
  let learnerLimited = null;
  for (let i = 0; i < 125; i++) {
    const r = await h.httpCall('/progress', { method: 'GET', cookie: spammer.cookie, headers: spamHeaders });
    if (r.status === 429) {
      learnerLimited = r;
      break;
    }
  }
  assert.ok(learnerLimited, 'Single abusive learner account must hit 429');
  assert.equal(learnerLimited.json.error, 'rate_limited');
  assert.ok(Number(learnerLimited.headers['retry-after']) > 0);

  // Student #2 on the exact same IP is completely unaffected
  const unaffected = await h.httpCall('/progress', {
    method: 'GET',
    cookie: students[1].cookie,
    headers: { 'x-cardiosim-owner': students[1].id, 'x-forwarded-for': sharedCampusIp },
  });
  assert.equal(unaffected.status, 200);
});

test('Phase 5A: audit sink failure blocks XLSX/SPSS exports and audit logs never leak secrets, tokens, emails or answers', async t => {
  let failAudit = false;
  const auditLines = [];
  const h = await createSecurityHarness(t, {
    auditSink: (line, done) => {
      if (failAudit) {
        done(new Error('disk full'));
        return;
      }
      auditLines.push(line.toString('utf8'));
      done(null, line.length);
    },
  });

  const canaryEmail = 'canary.student@kkumail.com';
  const student = await h.loginAs({ sub: studentSub(55), email: canaryEmail, hd: 'kkumail.com' });
  const admin = await h.loginAs({ sub: adminSub, email: 'canary.admin@kkumail.com', hd: 'kkumail.com' });

  assert.equal((await h.httpCall('/progress', {
    method: 'PUT',
    cookie: student.cookie,
    headers: { 'x-cardiosim-owner': student.id },
    body: sampleRound,
  })).status, 200);

  // Audit sink works -> exports succeed
  const okResearch = await h.httpCall('/admin/players', {
    method: 'POST',
    cookie: admin.cookie,
    headers: { 'x-cardiosim-owner': admin.id },
    body: { format: 'research_xlsx' },
  });
  assert.equal(okResearch.status, 200);
  assert.ok(okResearch.raw.byteLength > 200);

  // Audit sink fails -> ALL admin exports (players_xlsx, player_xlsx, research_xlsx) fail closed with 503 and ZERO workbook bytes
  failAudit = true;
  for (const [path, body] of [
    ['/admin/players', { format: 'xlsx' }],
    ['/admin/players', { format: 'research_xlsx' }],
    ['/admin/player', { playerId: student.id, format: 'xlsx' }],
  ]) {
    const blocked = await h.httpCall(path, {
      method: 'POST',
      cookie: admin.cookie,
      headers: { 'x-cardiosim-owner': admin.id },
      body,
    });
    assert.equal(blocked.status, 503, `Audit outage must withhold ${path} ${body.format}`);
    assert.deepEqual(blocked.json, { error: 'audit_unavailable' });
  }

  // Scan ALL recorded audit lines for zero leakage of secrets, OAuth codes, cookies, emails, or quiz answers
  const allAudit = auditLines.join('\n');
  assert.ok(auditLines.length >= 1);
  for (const forbidden of [
    canaryEmail,
    'canary.admin@kkumail.com',
    adminSub,
    studentSub(55),
    clientSecret,
    auditSecretKey,
    student.code,
    admin.code,
    student.cookie,
    admin.cookie,
    'preAnswers',
    'postAnswers',
    'sec-round-1',
  ]) {
    assert.equal(allAudit.includes(forbidden), false, `Audit log leaked forbidden token: ${forbidden}`);
  }
});

test('Phase 5A: trusted IP resolver extracts rightmost proxy hop, normalizes IPv4-mapped IPv6, and rejects invalid config', () => {
  const xff = createClientIpResolver('x-forwarded-for');
  assert.equal(xff({ headers: { 'x-forwarded-for': '198.51.100.1, ::ffff:203.0.113.42' } }), '203.0.113.42');
  assert.equal(xff({ headers: { 'x-forwarded-for': 'not-an-ip, 203.0.113.99' } }), '203.0.113.99');
  assert.equal(xff({ headers: {} }), null);

  const realIp = createClientIpResolver('x-real-ip');
  assert.equal(realIp({ headers: { 'x-real-ip': ' 2001:db8::1 ' } }), '2001:db8::1');
  assert.equal(realIp({ headers: { 'x-real-ip': 'evil;injection' } }), null);

  const cf = createClientIpResolver('cf-connecting-ip');
  assert.equal(cf({ headers: { 'cf-connecting-ip': '203.0.113.7' } }), '203.0.113.7');

  assert.equal(createClientIpResolver('none')({ headers: { 'x-forwarded-for': '203.0.113.7' } }), null);
  assert.throws(() => createClientIpResolver('x-custom-spoofable'), /Invalid CARDIOSIM_TRUSTED_IP_HEADER/);
});

test('Phase 5A: admin revocation via HTTP API and CLI persists across restarts and demotes live sessions immediately', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'cardiosim-p5a-revoke-'));
  const dbFile = join(dir, 'revoke.sqlite');
  const admin2Sub = '999999999999999999902';
  let first, restarted;
  try {
    // First server instance with two configured admins
    first = await createSecurityHarness(t, { dbFile, adminSubjects: [adminSub, admin2Sub] });
    const a1 = await first.loginAs({ sub: adminSub, email: 'lead.admin@kkumail.com', hd: 'kkumail.com' });
    const a2 = await first.loginAs({ sub: admin2Sub, email: 'deputy.admin@kkumail.com', hd: 'kkumail.com' });
    const student = await first.loginAs({ sub: studentSub(77), email: 'student77@kkumail.com', hd: 'kkumail.com' });

    // Non-admin cannot call /admin/revoke
    const playerTry = await first.httpCall('/admin/revoke', {
      method: 'POST',
      cookie: student.cookie,
      headers: { 'x-cardiosim-owner': student.id },
      body: { subject: admin2Sub },
    });
    assert.equal(playerTry.status, 403);

    // Admin #1 revokes Admin #2 via HTTP API -> audited with report='admin_revoke' and persisted
    const revoked = await first.httpCall('/admin/revoke', {
      method: 'POST',
      cookie: a1.cookie,
      headers: { 'x-cardiosim-owner': a1.id },
      body: { subject: admin2Sub },
    });
    assert.equal(revoked.status, 200);
    assert.equal(revoked.json.revoked, true);
    assert.equal(revoked.json.subject, admin2Sub);
    assert.ok(first.auditLines.some(line => JSON.parse(line).report === 'admin_revoke' && JSON.parse(line).status === 200));

    // Admin #2's active session is immediately demoted
    const a2Denied = await first.httpCall('/admin/players', {
      method: 'POST',
      cookie: a2.cookie,
      headers: { 'x-cardiosim-owner': a2.id },
      body: {},
    });
    assert.equal(a2Denied.status, 403);

    // Restore Admin #2 via CLI WITHOUT restarting the running server:
    // - old demoted cookie stays player (no silent re-elevation)
    // - fresh login immediately regains admin WITHOUT server restart!
    assert.equal(manageAdmins({ action: 'restore', dbPath: dbFile, scope: 'demo', subject: admin2Sub }).restored, true);
    assert.equal((await first.httpCall('/session', { cookie: a2.cookie })).json.user.role, 'player');
    const a2FreshLoginNoRestart = await first.loginAs({ sub: admin2Sub, email: 'deputy.admin@kkumail.com', hd: 'kkumail.com' });
    assert.equal((await first.httpCall('/session', { cookie: a2FreshLoginNoRestart.cookie })).json.user.role, 'admin');
    assert.equal((await first.httpCall('/admin/players', {
      method: 'POST',
      cookie: a2FreshLoginNoRestart.cookie,
      headers: { 'x-cardiosim-owner': a2FreshLoginNoRestart.id },
      body: {},
    })).status, 200);

    // Re-revoke Admin #2 via HTTP API before restart persistence check
    assert.equal((await first.httpCall('/admin/revoke', {
      method: 'POST',
      cookie: a1.cookie,
      headers: { 'x-cardiosim-owner': a1.id },
      body: { subject: admin2Sub },
    })).status, 200);
    assert.equal((await first.httpCall('/admin/players', {
      method: 'POST',
      cookie: a2FreshLoginNoRestart.cookie,
      headers: { 'x-cardiosim-owner': a2FreshLoginNoRestart.id },
      body: {},
    })).status, 403);

    // CLI revokes Admin #1 on the ALREADY-RUNNING server via WAL -> next request immediately denied WITHOUT restart!
    const cliRevoke = manageAdmins({ action: 'revoke', dbPath: dbFile, scope: 'demo', subject: adminSub });
    assert.equal(cliRevoke.subject, adminSub);
    assert.equal(cliRevoke.alreadyRevoked, false);
    const a1DeniedLive = await first.httpCall('/admin/players', {
      method: 'POST',
      cookie: a1.cookie,
      headers: { 'x-cardiosim-owner': a1.id },
      body: {},
    });
    assert.equal(a1DeniedLive.status, 403);
    assert.equal(a1DeniedLive.json.error, 'admin_required');

    // Close first instance before restarting on the same SQLite file
    await first.close();
    first = undefined;

    // Simulate full process restart with the SAME adminSubjects env list -> both revocations PERSIST!
    restarted = await createSecurityHarness(t, { dbFile, adminSubjects: [adminSub, admin2Sub] });
    const a2AfterRestart = await restarted.loginAs({ sub: admin2Sub, email: 'deputy.admin@kkumail.com', hd: 'kkumail.com' });
    const a2Session = await restarted.httpCall('/session', { cookie: a2AfterRestart.cookie });
    assert.equal(a2Session.json.user.role, 'player');
    assert.equal((await restarted.httpCall('/admin/players', {
      method: 'POST', cookie: a2AfterRestart.cookie, headers: { 'x-cardiosim-owner': a2AfterRestart.id }, body: {},
    })).status, 403);

    // CLI list & restore works cleanly
    const listed = manageAdmins({ action: 'list', dbPath: dbFile, scope: 'demo' });
    assert.equal(listed.revokedAdmins.length, 2);
    const restored = manageAdmins({ action: 'restore', dbPath: dbFile, scope: 'demo', subject: adminSub });
    assert.equal(restored.restored, true);
    const a1AfterRestore = await restarted.loginAs({ sub: adminSub, email: 'lead.admin@kkumail.com', hd: 'kkumail.com' });
    assert.equal((await restarted.httpCall('/session', { cookie: a1AfterRestore.cookie })).json.user.role, 'admin');
  } finally {
    await first?.close().catch(() => {});
    await restarted?.close().catch(() => {});
    rmSync(dir, { recursive: true, force: true });
  }
});
