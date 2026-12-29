import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { createD1Store } from '../cloudflare/d1-store.mjs';
import { createLocalD1Database } from '../cloudflare/local-d1-adapter.mjs';
import { KNOWLEDGE_ANSWER_KEYS as CF_KEYS } from '../cloudflare/validation.mjs';
import { createCloudflareApp } from '../cloudflare/worker-app.mjs';
import { inspectResearchWorkbookBytes } from '../scripts/audit-research-data.mjs';
import { backupD1Database } from '../scripts/backup-d1.mjs';
import { KNOWLEDGE_ANSWER_KEYS as SERVER_KEYS } from './backend-store.mjs';

const origin = 'https://cardiosim-cf.pages.dev';
const api = '/api/cardiosim/v1';
const clientId = 'cf-test-client';
const clientSecret = 'CANARY-CF-SECRET-DO-NOT-LOG';
const auditKeyHex = 'd4'.repeat(32);
const cookieSecretHex = 'e7'.repeat(32);
const admin1Sub = '800000000000000000001';
const admin2Sub = '800000000000000000002';
const campusIp = '203.0.113.55';

const signer = await generateKeyPair('RS256');
const jwk = { ...await exportJWK(signer.publicKey), kid: 'cf-key-1', alg: 'RS256', use: 'sig' };

function makeCompleteRound({
  preAnswers = { ...CF_KEYS['final-1'].pre },
  postAnswers = { ...CF_KEYS['final-1'].post },
  preScore = 10,
  postScore = 10,
  sent = ['pre', 'before', 'lessons', 'post', 'after', 'survey'],
} = {}) {
  return {
    step: 'results',
    selectedLesson: 6,
    cursor: 0,
    reviewed: [1, 2, 3, 4, 5, 6],
    version: 'final-1',
    instrumentVersions: { knowledge: 'final-1', confidence: 'rev-2', satisfaction: '1' },
    sent,
    preAnswers,
    postAnswers,
    preScore,
    postScore,
    confidenceBefore: Object.fromEntries(Array.from({ length: 17 }, (_, i) => [i + 1, 0])),
    confidenceAfter: Object.fromEntries(Array.from({ length: 17 }, (_, i) => [i + 1, 8])),
    surveyScores: Object.fromEntries(Array.from({ length: 10 }, (_, i) => ['q' + (i + 1), 5])),
    cases: [{ caseId: 'case-01', attempts: 3, mistakes: 1, hints: 0, durationMs: 25000, score: 97 }],
  };
}

function createHarness(t, { wallNow = () => Date.UTC(2026, 11, 24, 9, 0, 0), failAudit = () => false, adminEmails = '' } = {}) {
  const d1 = createLocalD1Database(':memory:');
  t.after(() => d1.close());
  const rawStore = createD1Store(d1, { now: () => new Date(wallNow()) });
  const store = {
    ...rawStore,
    async writeAdminAudit(record) {
      if (failAudit()) throw new Error('D1 audit write failure');
      return rawStore.writeAdminAudit(record);
    },
  };
  const pendingClaims = new Map();
  const app = createCloudflareApp({
    store,
    now: () => wallNow(),
    env: {
      CARDIOSIM_ENABLE_REAL_ACCOUNTS: '1',
      CARDIOSIM_ORIGIN: origin,
      CARDIOSIM_GOOGLE_CLIENT_ID: clientId,
      CARDIOSIM_GOOGLE_CLIENT_SECRET: clientSecret,
      CARDIOSIM_KKU_DOMAINS: 'kkumail.com',
      CARDIOSIM_ADMIN_SUBJECTS: `${admin1Sub},${admin2Sub}`,
      ...(adminEmails ? { CARDIOSIM_ADMIN_EMAILS: adminEmails } : {}),
      CARDIOSIM_AUDIT_KEY: auditKeyHex,
      CARDIOSIM_COOKIE_SECRET: cookieSecretHex,
    },
    fetcher: async (url, options) => {
      if (String(url) === 'https://www.googleapis.com/oauth2/v3/certs') {
        return Response.json({ keys: [jwk] }, { headers: { 'Cache-Control': 'public, max-age=300' } });
      }
      if (String(url) === 'https://oauth2.googleapis.com/token') {
        const body = Object.fromEntries(new URLSearchParams(options.body));
        const claim = pendingClaims.get(body.code);
        if (!claim) return new Response('invalid_grant', { status: 400 });
        pendingClaims.delete(body.code);
        const challenge = createHash('sha256').update(body.code_verifier).digest('base64url');
        assert.equal(challenge, claim.challenge);
        const nowSec = Math.floor(wallNow() / 1000);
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
          .setIssuedAt(nowSec)
          .setExpirationTime(nowSec + 300)
          .sign(signer.privateKey);
        return Response.json({ id_token });
      }
      throw new Error('Unexpected fetch: ' + url);
    },
  });

  async function call(path, { method = 'GET', cookie = '', headers = {}, body } = {}) {
    const reqHeaders = new Headers({
      host: new URL(origin).host,
      origin,
      'cf-connecting-ip': campusIp,
      ...(cookie ? { cookie } : {}),
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...headers,
    });
    const req = new Request(origin + api + path, {
      method,
      headers: reqHeaders,
      ...(body !== undefined ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}),
    });
    const res = await app.handle(req);
    const setCookies = res.headers.getSetCookie?.() ?? [];
    const raw = new Uint8Array(await res.arrayBuffer());
    const text = new TextDecoder('utf-8', { fatal: false }).decode(raw);
    const isJson = res.headers.get('content-type')?.startsWith('application/json');
    return {
      status: res.status,
      headers: res.headers,
      cookies: setCookies,
      cookie: setCookies.at(-1)?.split(';')[0] ?? '',
      raw,
      text,
      json: isJson ? JSON.parse(text) : null,
    };
  }

  async function login({ sub, email, hd, existingCookie = '' }) {
    const start = await call('/auth/google', { cookie: existingCookie });
    assert.equal(start.status, 303);
    const authUrl = new URL(start.headers.get('location'));
    const code = `CF-CANARY-CODE-${sub}-${Math.random().toString(36).slice(2)}`;
    pendingClaims.set(code, {
      sub, email, hd,
      nonce: authUrl.searchParams.get('nonce'),
      challenge: authUrl.searchParams.get('code_challenge'),
    });
    const flowCookie = start.cookies.find(c => c.startsWith('__Host-cardiosim-flow='))?.split(';')[0] ?? '';
    const cb = await call(
      `/auth/google/callback?state=${encodeURIComponent(authUrl.searchParams.get('state'))}&code=${encodeURIComponent(code)}`,
      { cookie: [existingCookie, flowCookie].filter(Boolean).join('; ') },
    );
    assert.equal(cb.status, 303);
    return {
      location: cb.headers.get('location'),
      cookie: cb.cookies.find(c => c.startsWith('__Host-cardiosim='))?.split(';')[0] ?? '',
      id: `google:${sub}`,
      code,
    };
  }

  return { d1, store, app, call, login };
}

test('Phase 5E: Cloudflare validation answer keys match Node backend-store keys 100%', () => {
  assert.deepEqual(CF_KEYS, SERVER_KEYS);
});

test('account certificate API authenticates email, rejects forged owner/input and retries lost issuance response', async t => {
  const h = createHarness(t);
  const account = await h.login({ sub: 'cert-learner', email: 'certificate@gmail.com' });
  const headers = { 'x-cardiosim-owner': account.id };
  const options = { method: 'POST', cookie: account.cookie, headers, body: { roundId: 'certificate-round', name: 'Synthetic Student' } };
  assert.equal((await h.call('/certificate', { ...options, cookie: '' })).status, 401);
  assert.equal((await h.call('/certificate', { ...options, headers: { 'x-cardiosim-owner': 'other' } })).status, 403);
  assert.equal((await h.call('/certificate', { ...options, body: { ...options.body, email: 'forged@example.test' } })).status, 400);
  assert.equal((await h.call('/certificate', options)).status, 409);
  const data = makeCompleteRound();
  data.cases = ['case-01','case-02'].map(caseId => ({ caseId, attempts: 1, mistakes: 0, hints: 0, score: 100, durationMs: 6000, completedAt: '2026-12-24T09:00:00.000Z' }));
  const user = { id: account.id, email: 'certificate@gmail.com', accountType: 'gmail' };
  await h.store.putRound(user, { roundId: options.body.roundId, revision: 0, data });
  await h.store.addEvents(user, data.cases.map((c, i) => ({ eventId: 'cert-' + i, roundId: options.body.roundId, caseId: c.caseId, stageId: 'ASSESSMENT', kind: 'step_success', atMs: 1000 + i })));
  const originalIssue = h.store.issueCertificate;
  let loseResponse = true;
  h.store.issueCertificate = async (...args) => {
    const receipt = await originalIssue(...args);
    if (loseResponse) { loseResponse = false; throw new Error('Synthetic response failure'); }
    return receipt;
  };
  assert.equal((await h.call('/certificate', options)).status, 500);
  const retry = await h.call('/certificate', options);
  assert.equal(retry.status, 200);
  assert.equal(retry.json.certificate.email, user.email);
  const again = await h.call('/certificate', { ...options, body: { ...options.body, name: 'Changed' } });
  assert.deepEqual(again.json, retry.json);
  const restored = await h.call('/progress', { cookie: account.cookie, headers });
  assert.deepEqual(restored.json.rounds[0].certificate, retry.json.certificate);
});

test('Phase 5E: Cloudflare Worker enforces WebCrypto OIDC, write-time grading, revocation+restore without restart, fail-closed D1 audit, and SPSS 77-var export', async t => {
  let time = Date.UTC(2026, 11, 24, 9, 0, 0);
  let breakAudit = false;
  const h = createHarness(t, { wallNow: () => time, failAudit: () => breakAudit });

  // 1. Demo disabled & unauthenticated blocked
  assert.equal((await h.call('/auth/demo', { method: 'POST', body: { account: 'kku' } })).status, 404);
  assert.equal((await h.call('/progress')).status, 401);
  assert.equal((await h.call('/admin/players', { method: 'POST', body: {} })).status, 401);

  // 2. Unsupported domain blocked cleanly
  const blocked = await h.login({ sub: '777', email: 'outsider@other.edu', hd: 'other.edu' });
  assert.equal(blocked.location, '/?authError=blocked');

  // 3. KKU student + Gmail student + 2 Admins log in via Web Crypto RS256 JWKS + PKCE S256
  const student = await h.login({ sub: '300001', email: 'nurse.cf@kkumail.com', hd: 'kkumail.com' });
  assert.equal(student.location, '/?signedIn=1');
  const admin1 = await h.login({ sub: admin1Sub, email: 'lead.cf@kkumail.com', hd: 'kkumail.com' });
  const admin2 = await h.login({ sub: admin2Sub, email: 'deputy.cf@kkumail.com', hd: 'kkumail.com' });

  // 4. Write-time server-authoritative quiz grading: forged preScore=10 on all-wrong answers -> saved as 0!
  const allWrongPre = Object.fromEntries(
    Object.entries(CF_KEYS['final-1'].pre).map(([k, v]) => [k, v === 'ก' ? 'ข' : 'ก']),
  );
  const forged = await h.call('/progress', {
    method: 'PUT',
    cookie: student.cookie,
    headers: { 'x-cardiosim-owner': student.id },
    body: { roundId: 'cf-round-1', revision: 0, data: makeCompleteRound({ preAnswers: allWrongPre, preScore: 10, postScore: 10 }) },
  });
  assert.equal(forged.status, 200);
  assert.equal(forged.json.data.preScore, 0, 'Worker must overwrite forged preScore with server score 0');
  assert.equal(forged.json.data.postScore, 10);

  // Incomplete submitted pre-test (<10 answers) rejected with 400
  const incomplete = await h.call('/progress', {
    method: 'PUT',
    cookie: student.cookie,
    headers: { 'x-cardiosim-owner': student.id },
    body: {
      roundId: 'cf-round-2',
      revision: 0,
      data: { ...makeCompleteRound(), preAnswers: { 1: 'ง' }, sent: ['pre'] },
    },
  });
  assert.equal(incomplete.status, 400);

  // Events dedupe & conflict guard
  const ev = {
    eventId: 'cf-e1', roundId: 'cf-round-1', attemptId: 'try-1', caseId: 'case-01',
    stageId: 'ASSESSMENT', kind: 'wrong_target', reason: 'wrong_target', itemId: 'stethoscope', targetId: 'head', atMs: 1800000000001,
  };
  assert.equal((await h.call('/events', { method: 'POST', cookie: student.cookie, headers: { 'x-cardiosim-owner': student.id }, body: { events: [ev] } })).status, 200);
  assert.equal((await h.call('/events', { method: 'POST', cookie: student.cookie, headers: { 'x-cardiosim-owner': student.id }, body: { events: [ev] } })).status, 200);
  assert.equal((await h.call('/events', { method: 'POST', cookie: student.cookie, headers: { 'x-cardiosim-owner': student.id }, body: { events: [{ ...ev, targetId: 'chest' }] } })).status, 409);

  // 5. Player cannot access admin routes
  assert.equal((await h.call('/admin/players', { method: 'POST', cookie: student.cookie, headers: { 'x-cardiosim-owner': student.id }, body: {} })).status, 403);

  // 6. Admin revokes Admin #2 -> immediately demoted; restore in D1 without restart -> old cookie stays player, fresh login regains admin!
  const revokeRes = await h.call('/admin/revoke', {
    method: 'POST', cookie: admin1.cookie, headers: { 'x-cardiosim-owner': admin1.id }, body: { subject: admin2Sub },
  });
  assert.equal(revokeRes.status, 200);
  assert.equal((await h.call('/admin/players', { method: 'POST', cookie: admin2.cookie, headers: { 'x-cardiosim-owner': admin2.id }, body: {} })).status, 403);
  await h.store.restoreAdminSubject(admin2Sub);
  assert.equal((await h.call('/session', { cookie: admin2.cookie })).json.user.role, 'player');
  const admin2Fresh = await h.login({ sub: admin2Sub, email: 'deputy.cf@kkumail.com', hd: 'kkumail.com' });
  assert.equal((await h.call('/session', { cookie: admin2Fresh.cookie })).json.user.role, 'admin');

  // 7. SPSS 77-var XLSX export passes + zero PII + fail-closed D1 audit
  const spss = await h.call('/admin/players', {
    method: 'POST', cookie: admin1.cookie, headers: { 'x-cardiosim-owner': admin1.id }, body: { format: 'research_xlsx' },
  });
  assert.equal(spss.status, 200);
  const spssCheck = inspectResearchWorkbookBytes(spss.raw, ['nurse.cf@kkumail.com', student.id, 'cf-round-1']);
  assert.equal(spssCheck.spssCompliant, true);
  assert.equal(spssCheck.variableCount, 77);
  assert.equal(spssCheck.dataRowCount, 1);

  breakAudit = true;
  const auditBlocked = await h.call('/admin/players', {
    method: 'POST', cookie: admin1.cookie, headers: { 'x-cardiosim-owner': admin1.id }, body: { format: 'research_xlsx' },
  });
  assert.equal(auditBlocked.status, 503);
  assert.equal(auditBlocked.json.error, 'audit_unavailable');
  breakAudit = false;

  // Verify zero secrets/PII in D1 admin_audit_logs
  const logs = JSON.stringify(await h.store.listAdminAuditLogs(50));
  for (const forbidden of ['nurse.cf@kkumail.com', 'lead.cf@kkumail.com', admin1Sub, clientSecret, auditKeyHex, cookieSecretHex, student.cookie]) {
    assert.equal(logs.includes(forbidden), false, 'D1 audit log leaked forbidden token: ' + forbidden);
  }

  // 8. Admin session expires after 1h
  time += 3600 * 1000;
  assert.equal((await h.call('/session', { cookie: admin1.cookie })).json.user, null);
});

test('Phase 5E: D1 backup script verifies SQL dump replay, SHA-256, counts, and retention pruning', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cardiosim-d1-backup-test-'));
  try {
    const schema = readFileSync(new URL('../cloudflare/schema.sql', import.meta.url), 'utf8');
    const sampleDump = schema + `
      INSERT INTO players(id, email, account_type) VALUES ('google:u1', 'u1@kkumail.com', 'kku');
      INSERT INTO rounds(player_id, round_id, revision, payload, updated_at) VALUES ('google:u1', 'r1', 1, '{}', '2026-12-24T00:00:00.000Z');
      INSERT INTO round_order(player_id, round_id, first_seen_at) VALUES ('google:u1', 'r1', '2026-12-24T00:00:00.000Z');
    `;
    let clock = Date.UTC(2026, 11, 24, 1, 0, 0);
    const b1 = backupD1Database({ databaseName: 'cardiosim-staging-db', destDir: dir, keep: 1, now: () => new Date(clock), exporter: f => writeFileSync(f, sampleDump) });
    clock += 60_000;
    const b2 = backupD1Database({ databaseName: 'cardiosim-staging-db', destDir: dir, keep: 1, now: () => new Date(clock), exporter: f => writeFileSync(f, sampleDump) });
    assert.equal(b2.ok, true);
    assert.equal(b2.integrity, 'ok');
    assert.equal(b2.counts.players, 1);
    assert.equal(b2.counts.rounds, 1);
    assert.equal(b2.pruned.length, 1);
    assert.equal(existsSync(b1.backupFile), false);
    assert.equal(existsSync(b2.backupFile), true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Phase 5E.1: addEvents handles 99, 100, 101, and 200 events under D1 100-param cap with idempotent retry, dedupe, and atomic conflict rollback', async t => {
  const h = createHarness(t);
  const student = await h.login({ sub: '300099', email: 'batch.student@kkumail.com', hd: 'kkumail.com' });
  const headers = { 'x-cardiosim-owner': student.id };

  const makeBatch = (prefix, count, baseTs) =>
    Array.from({ length: count }, (_, i) => ({
      eventId: `${prefix}-e-${String(i + 1).padStart(3, '0')}`,
      roundId: `${prefix}-round`,
      attemptId: 'try-1',
      caseId: 'case-01',
      stageId: 'ASSESSMENT',
      kind: i % 3 === 0 ? 'wrong_target' : 'step_success',
      ...(i % 3 === 0 ? { reason: 'wrong_target' } : {}),
      itemId: 'stethoscope',
      targetId: i % 3 === 0 ? 'head' : 'chest',
      atMs: baseTs + i,
    }));

  // 1. Boundary sizes: 99, 100, 101, and 200 distinct events in single batches
  let expectedTotal = 0;
  for (const [idx, size] of [99, 100, 101, 200].entries()) {
    const batch = makeBatch(`sz${size}`, size, 1800000000000 + idx * 1000);
    const res = await h.call('/events', { method: 'POST', cookie: student.cookie, headers, body: { events: batch } });
    assert.equal(res.status, 200, `Expected 200 for ${size}-event batch, got ${res.status}`);
    assert.equal(res.json.accepted.length, size);
    expectedTotal += size;
  }

  // 2. Exact retry of the 200-event batch must be idempotent (0 duplicates)
  const retry200 = makeBatch('sz200', 200, 1800000000000 + 3000);
  const retryRes = await h.call('/events', { method: 'POST', cookie: student.cookie, headers, body: { events: retry200 } });
  assert.equal(retryRes.status, 200);
  assert.equal(retryRes.json.accepted.length, 200);

  // 3. Intra-batch duplicate inside a 101-event payload deduplicates cleanly
  const dupBatch = makeBatch('dup', 100, 1800000010000);
  dupBatch.push({ ...dupBatch[0] }); // 101 items, 100 unique IDs
  const dupRes = await h.call('/events', { method: 'POST', cookie: student.cookie, headers, body: { events: dupBatch } });
  assert.equal(dupRes.status, 200);
  assert.equal(dupRes.json.accepted.length, 100);
  expectedTotal += 100;

  // 4. Conflict on 1 event inside a 200-event batch returns 409 and rolls back ALL 200 items (0 partial writes)
  const conflictBatch = [
    ...makeBatch('uncommitted', 199, 1800000020000),
    { ...retry200[199], targetId: 'arm' }, // conflicts with already-stored event
  ];
  const conflictRes = await h.call('/events', { method: 'POST', cookie: student.cookie, headers, body: { events: conflictBatch } });
  assert.equal(conflictRes.status, 409);
  assert.equal(conflictRes.json.error, 'event_conflict');

  // 5. Over-limit 201 events rejected with 400
  const over = await h.call('/events', {
    method: 'POST', cookie: student.cookie, headers, body: { events: makeBatch('over', 201, 1800000030000) },
  });
  assert.equal(over.status, 400);

  // 6. Verify zero data loss and exact persisted event count (99+100+101+200+100 = 600)
  const storedCount = h.d1.rawSqlite.prepare('SELECT COUNT(*) AS n FROM play_events WHERE player_id=?').get(student.id).n;
  assert.equal(storedCount, expectedTotal);
});

test('Phase 5E.1: pruneExpiredAuthState removes expired sessions, abandoned OAuth flows, and stale rate limits while keeping active rows', async t => {
  let time = Date.UTC(2026, 11, 24, 10, 0, 0);
  const h = createHarness(t, { wallNow: () => time });

  // Create an admin session (1h TTL), a player session (8h TTL), an abandoned OAuth flow (10m TTL), and rate-limit rows
  const admin = await h.login({ sub: admin1Sub, email: 'lead.prune@kkumail.com', hd: 'kkumail.com' });
  const student = await h.login({ sub: '300088', email: 'student.prune@kkumail.com', hd: 'kkumail.com' });
  const abandonedFlow = await h.call('/auth/google');
  assert.equal(abandonedFlow.status, 303);

  // Advance 70 minutes: abandoned flow (10m) expired, admin session (1h) expired, rate limits (1m) stale,
  // while player session (8h) is STILL ACTIVE!
  time += 70 * 60 * 1000;
  const pruned = await h.store.pruneExpiredAuthState(time);
  assert.equal(pruned.sessionsDeleted, 1, 'Expired 1h admin session must be pruned');
  assert.equal(pruned.flowsDeleted, 1, 'Abandoned 10m OAuth flow must be pruned');
  assert.ok(pruned.rateLimitsDeleted >= 2, 'Stale rate-limit windows must be pruned');

  // Active 8h student session must still work cleanly; expired admin session must be gone
  assert.equal((await h.call('/session', { cookie: student.cookie })).json.user.id, student.id);
  assert.equal((await h.call('/session', { cookie: admin.cookie })).json.user, null);
});

test('CARDIOSIM_ADMIN_EMAILS grants admin on first verified sign-in (case-insensitive) and honors revocation', async t => {
  const h = createHarness(t, { adminEmails: 'Staff.Admin@kkumail.com, second.admin@kkumail.com' });
  const staff = await h.login({ sub: '777001', email: 'staff.admin@kkumail.com', hd: 'kkumail.com' });
  const student = await h.login({ sub: '777002', email: 'ordinary.student@kkumail.com', hd: 'kkumail.com' });

  const staffSession = await h.call('/session', { cookie: staff.cookie });
  assert.equal(staffSession.json.user.role, 'admin');
  const studentSession = await h.call('/session', { cookie: student.cookie });
  assert.equal(studentSession.json.user.role, 'player');

  const rosterRes = await h.call('/admin/players', {
    method: 'POST', cookie: staff.cookie, headers: { 'x-cardiosim-owner': staff.id }, body: {},
  });
  assert.equal(rosterRes.status, 200);

  // Revoking the staff member's Google sub demotes them even though their email remains in CARDIOSIM_ADMIN_EMAILS.
  await h.store.revokeAdminSubject('777001');
  const demoted = await h.login({ sub: '777001', email: 'staff.admin@kkumail.com', hd: 'kkumail.com' });
  assert.equal((await h.call('/session', { cookie: demoted.cookie })).json.user.role, 'player');
});
