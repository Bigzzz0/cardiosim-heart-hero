// Real Cloudflare Wrangler + Miniflare (workerd) D1 integration tests (Phase 5E.1).
// Uses getPlatformProxy() to obtain a genuine local Miniflare D1 binding (with real
// D1 SQLite engine and 100-SQL-parameter limit) alongside our SQLite adapter tests.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { getPlatformProxy } from 'wrangler';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { createD1Store } from '../cloudflare/d1-store.mjs';
import { KNOWLEDGE_ANSWER_KEYS } from '../cloudflare/validation.mjs';
import { createCloudflareApp } from '../cloudflare/worker-app.mjs';
import { splitSqlStatements } from './sql-statements.mjs';
import { inspectResearchWorkbookBytes } from '../scripts/audit-research-data.mjs';

const origin = 'https://cardiosim-mf.pages.dev';
const api = '/api/cardiosim/v1';
const clientId = 'mf-client';
const clientSecret = 'mf-secret-canary';
const auditKeyHex = 'f1'.repeat(32);
const cookieSecretHex = 'e2'.repeat(32);
const admin1Sub = '700000000000000000001';
const admin2Sub = '700000000000000000002';
const campusIp = '203.0.113.77';

const schemaSql = readFileSync(new URL('../cloudflare/schema.sql', import.meta.url), 'utf8');
const signer = await generateKeyPair('RS256');
const jwk = { ...await exportJWK(signer.publicKey), kid: 'mf-key-1', alg: 'RS256', use: 'sig' };

// Exercise native workerd fetch and Web Crypto, not just Node with a D1 proxy.
// Intercept outbound HTTP only after the Worker has constructed its requests.
test('workerd exchanges Google codes, checks signed identities and rejects redirects', async t => {
  const tokenUrl = 'https://oauth2.googleapis.com/token';
  const certsUrl = 'https://www.googleapis.com/oauth2/v3/certs';
  let redirectAt;
  const requests = [];
  const mf = new Miniflare(convertV4MiniflareOptions({
    host: '127.0.0.1', compatibilityDate: '2026-01-01',
    modules: [
      { type: 'ESModule', path: 'test-entry.mjs', contents: `
        import { createWebGoogleVerifier } from './cloudflare/web-crypto.mjs';
        export default { async fetch(request, env) {
          const verify = createWebGoogleVerifier({ clientId: env.CLIENT_ID, clientSecret: env.CLIENT_SECRET });
          try {
            const user = await verify({ code: new URL(request.url).pathname.slice(1),
              redirectUri: 'https://example.org/callback', verifier: 'mock-verifier', nonce: 'mock-nonce' });
            return new Response(user.accountType);
          } catch { return new Response(null, { status: 401 }); }
        } };
      ` },
      { type: 'ESModule', path: 'cloudflare/web-crypto.mjs' },
      { type: 'ESModule', path: 'server/backend-auth-config.mjs' },
    ],
    bindings: { CLIENT_ID: clientId, CLIENT_SECRET: clientSecret },
    outboundService: async request => {
      requests.push(request.url);
      if (request.url === redirectAt) return Response.redirect('https://unexpected.invalid/', 307);
      if (request.url === certsUrl) return Response.json({ keys: [jwk] });
      if (request.url !== tokenUrl) return new Response(null, { status: 404 });
      const params = new URLSearchParams(await request.text());
      const kku = params.get('code') === 'kku';
      const id_token = await new SignJWT({
        sub: '100001', email_verified: true, nonce: 'mock-nonce',
        ...(kku ? { email: 'student@kkumail.com', hd: 'kkumail.com' } : { email: 'student@gmail.com' }),
      }).setProtectedHeader({ alg: 'RS256', kid: jwk.kid }).setIssuer('https://accounts.google.com')
        .setAudience(clientId).setIssuedAt().setExpirationTime('5m').sign(signer.privateKey);
      return Response.json({ id_token });
    },
  }));
  t.after(() => mf.dispose());
  for (const account of ['gmail', 'kku']) {
    const res = await mf.dispatchFetch(origin + '/' + account);
    assert.equal(res.status, 200);
    assert.equal(await res.text(), account);
    assert.deepEqual(requests.splice(0), [tokenUrl, certsUrl]);
  }
  for (redirectAt of [tokenUrl, certsUrl]) {
    const res = await mf.dispatchFetch(origin + '/gmail');
    assert.equal(res.status, 401);
    assert.deepEqual(requests.splice(0), redirectAt === tokenUrl ? [tokenUrl] : [tokenUrl, certsUrl]);
  }
});

async function createMiniflareHarness(t, { wallNow = () => Date.UTC(2026, 11, 24, 11, 0, 0) } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'cardiosim-mf-d1-'));
  const configPath = join(dir, 'wrangler.toml');
  writeFileSync(configPath, [
    'name = "cardiosim-miniflare-test"',
    'compatibility_date = "2026-01-01"',
    '[[d1_databases]]',
    'binding = "DB"',
    'database_name = "cardiosim-miniflare-db"',
    'database_id = "00000000-0000-0000-0000-000000000000"',
  ].join('\n') + '\n');

  const proxy = await getPlatformProxy({ configPath, persist: false });
  t.after(async () => {
    await proxy.dispose();
    rmSync(dir, { recursive: true, force: true });
  });

  const db = proxy.env.DB;
  for (const statement of splitSqlStatements(schemaSql)) {
    await db.prepare(statement).run();
  }

  const store = createD1Store(db, { now: () => new Date(wallNow()) });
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
      CARDIOSIM_AUDIT_KEY: auditKeyHex,
      CARDIOSIM_COOKIE_SECRET: cookieSecretHex,
    },
    fetcher: async (url, options) => {
      if (String(url) === 'https://www.googleapis.com/oauth2/v3/certs') {
        return Response.json({ keys: [jwk] }, { headers: { 'Cache-Control': 'public, max-age=300' } });
      }
      const body = Object.fromEntries(new URLSearchParams(options.body));
      const claim = pendingClaims.get(body.code);
      if (!claim) return new Response('invalid_grant', { status: 400 });
      pendingClaims.delete(body.code);
      const challenge = createHash('sha256').update(body.code_verifier).digest('base64url');
      assert.equal(challenge, claim.challenge);
      const nowSec = Math.floor(wallNow() / 1000);
      const id_token = await new SignJWT({
        sub: claim.sub, email: claim.email, email_verified: true, nonce: claim.nonce,
        ...(claim.hd ? { hd: claim.hd } : {}),
      })
        .setProtectedHeader({ alg: 'RS256', kid: jwk.kid })
        .setIssuer('https://accounts.google.com')
        .setAudience(clientId)
        .setIssuedAt(nowSec)
        .setExpirationTime(nowSec + 300)
        .sign(signer.privateKey);
      return Response.json({ id_token });
    },
  });

  async function call(path, { method = 'GET', cookie = '', headers = {}, body } = {}) {
    const req = new Request(origin + api + path, {
      method,
      headers: {
        host: new URL(origin).host,
        origin,
        'cf-connecting-ip': campusIp,
        ...(cookie ? { cookie } : {}),
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...headers,
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    const res = await app.handle(req, proxy.ctx);
    const cookies = res.headers.getSetCookie?.() ?? [];
    const raw = new Uint8Array(await res.arrayBuffer());
    const text = new TextDecoder().decode(raw);
    return {
      status: res.status,
      headers: res.headers,
      cookies,
      raw,
      json: res.headers.get('content-type')?.startsWith('application/json') ? JSON.parse(text) : null,
    };
  }

  async function login({ sub, email, hd, account, expectedError }) {
    const start = await call('/auth/google' + (account ? '?account=' + account : ''));
    assert.equal(start.status, 303);
    const authUrl = new URL(start.headers.get('location'));
    assert.equal(authUrl.searchParams.get('hd'), account === 'kku' ? 'kkumail.com' : null);
    const code = `mf-code-${sub}-${Math.random().toString(36).slice(2)}`;
    pendingClaims.set(code, {
      sub, email, hd,
      nonce: authUrl.searchParams.get('nonce'),
      challenge: authUrl.searchParams.get('code_challenge'),
    });
    const flowCookie = start.cookies.find(c => c.startsWith('__Host-cardiosim-flow='))?.split(';')[0] ?? '';
    const cb = await call(
      `/auth/google/callback?state=${encodeURIComponent(authUrl.searchParams.get('state'))}&code=${encodeURIComponent(code)}`,
      { cookie: flowCookie },
    );
    assert.equal(cb.status, 303);
    if (expectedError) {
      assert.equal(cb.headers.get('location'), '/?authError=' + expectedError);
      assert.ok(!cb.cookies.some(c => c.startsWith('__Host-cardiosim=')));
      return;
    }
    assert.equal(cb.headers.get('location'), '/?signedIn=1');
    return {
      cookie: cb.cookies.find(c => c.startsWith('__Host-cardiosim='))?.split(';')[0] ?? '',
      id: `google:${sub}`,
    };
  }

  return { db, store, call, login };
}

test('Miniflare schema loader applies complete research-protection trigger', async t => {
  const h = await createMiniflareHarness(t);
  await h.db.prepare('INSERT INTO players(id,email,account_type) VALUES(?,?,?)').bind('trigger-test','synthetic@example.test','gmail').run();
  await assert.rejects(h.db.prepare('DELETE FROM players WHERE id=?').bind('trigger-test').run(), /research_player_delete_blocked/);
  assert.equal((await h.db.prepare('SELECT COUNT(*) AS n FROM players WHERE id=?').bind('trigger-test').first()).n, 1);
});

test('Miniflare account API preserves earned full-case proofs through lower replay before first issuance', async t => {
  const h = await createMiniflareHarness(t);
  const student = await h.login({ sub: 'earned-mf', email: 'earned@gmail.com', account: 'gmail' });
  const headers = { 'x-cardiosim-owner': student.id };
  const date = '2026-12-29T05:00:00.000Z';
  const cases = ['case-01','case-02'].map(caseId => ({ caseId, attempts: 10, mistakes: 0, hints: 0, durationMs: 6000, score: 100, completedAt: date }));
  const high = { step: 'results', cursor: 0, reviewed: [1,2,3,4,5,6], selectedLesson: 6, version: 'final-1',
    sent: ['pre','post','before','after','survey'], preAnswers: { ...KNOWLEDGE_ANSWER_KEYS['final-1'].pre }, postAnswers: { ...KNOWLEDGE_ANSWER_KEYS['final-1'].post },
    confidenceBefore: Object.fromEntries(Array.from({length:17},(_,i) => [i+1,0])),
    confidenceAfter: Object.fromEntries(Array.from({length:17},(_,i) => [i+1,8])),
    surveyScores: Object.fromEntries(Array.from({length:10},(_,i) => ['q'+(i+1),5])), cases,
    qualifyingAttempts: cases.map(result => ({ attemptId: 'full-' + result.caseId, result })) };
  const put = (roundId, revision, data) => h.call('/progress', { method: 'PUT', cookie: student.cookie, headers, body: { roundId, revision, data } });
  assert.equal((await put('earned-mf-round',0,high)).status,200);
  const stages = ['PATIENT_INFORMATION','ASSESSMENT','DIAGNOSIS','NURSING_INTERVENTION','MEDICATION','IO_BALANCE','ABC_ASSESSMENT','ECG_PLACEMENT','ECG_FINDING','EMERGENCY_TREATMENT'];
  const full = cases.flatMap(c => stages.filter(s => s !== 'EMERGENCY_TREATMENT' || c.caseId === 'case-01').map((stageId,i) => ({
    eventId: 'earned-' + c.caseId + '-' + i, roundId: 'earned-mf-round', caseId: c.caseId, attemptId: 'full-' + c.caseId, stageId, kind: 'step_success', atMs: 1000+i })));
  assert.equal((await h.call('/events',{ method: 'POST', cookie: student.cookie, headers, body: { events: full } })).status,200);
  const low = { ...high, qualifyingAttempts: undefined, cases: cases.map(c => c.caseId === 'case-01' ? { ...c, score: 60, mistakes: 14, attempts: 24 } : c) };
  assert.equal((await put('earned-mf-round',1,low)).status,200,'PUT captures prior validated pass before replacing latest summary');
  assert.equal((await h.call('/events',{ method: 'POST', cookie: student.cookie, headers, body: { events: [{ ...full[0], eventId: 'stage-later', attemptId: 'retry-stage', stageId: 'IO_BALANCE', atMs: 90000 }] } })).status,200);
  const page = await h.call('/progress',{ cookie: student.cookie, headers });
  const saved = page.json.rounds[0];
  assert.equal(saved.certificate,undefined);
  assert.equal(saved.data.cases[0].score,60);
  assert.equal(saved.earnedPasses.length,2);
  assert.equal(saved.earnedPasses[0].result.score,100);
  const first = await h.call('/certificate',{ method: 'POST', cookie: student.cookie, headers, body: { roundId: 'earned-mf-round',name: 'Earned Student' } });
  assert.equal(first.status,200); assert.equal(first.json.certificate.email,'earned@gmail.com');
  assert.equal((await put('unproven-round',0,high)).status,200);
  assert.equal((await h.call('/certificate',{ method: 'POST', cookie: student.cookie, headers, body: { roundId: 'unproven-round',name: 'No Copy' } })).status,409);
});

test('KKU Mail and personal Gmail choices bind to verified identities in D1', async t => {
  const h = await createMiniflareHarness(t);
  const kku = { sub: '600001', email: 'test@kkumail.com', hd: 'kkumail.com' };
  const gmail = { sub: '600002', email: 'test@gmail.com' };
  await h.login({ ...gmail, account: 'kku', expectedError: 'kku_required' });
  await h.login({ ...kku, account: 'gmail', expectedError: 'gmail_required' });
  for (const [account, identity] of [['kku', kku], ['gmail', gmail]]) {
    const session = await h.login({ ...identity, account });
    const { user } = (await h.call('/session', session)).json;
    assert.equal(user.accountType, account);
    assert.equal(user.role, 'player');
  }
  for (const query of ['account=other', 'account=kku&account=gmail']) {
    assert.equal((await h.call('/auth/google?' + query)).status, 400);
  }
});

test('Phase 5E.1 (Miniflare real D1): 99/100/101/200 events, retry, duplicate, conflict rollback, grading, revocation+restore, SPSS export, and pruning', async t => {
  let time = Date.UTC(2026, 11, 24, 11, 0, 0);
  const h = await createMiniflareHarness(t, { wallNow: () => time });

  const student = await h.login({ sub: '500001', email: 'mf.student@kkumail.com', hd: 'kkumail.com' });
  const admin1 = await h.login({ sub: admin1Sub, email: 'mf.admin1@kkumail.com', hd: 'kkumail.com' });
  const admin2 = await h.login({ sub: admin2Sub, email: 'mf.admin2@kkumail.com', hd: 'kkumail.com' });
  const studentHeaders = { 'x-cardiosim-owner': student.id };

  // 1. Real Miniflare D1 boundary test: 99, 100, 101, and 200 events in single POSTs (verifies json_each fix!)
  const makeBatch = (prefix, count, baseTs) =>
    Array.from({ length: count }, (_, i) => ({
      eventId: `${prefix}-ev-${String(i + 1).padStart(3, '0')}`,
      roundId: 'mf-round-1',
      attemptId: 'try-1',
      caseId: 'case-01',
      stageId: 'ASSESSMENT',
      kind: i % 4 === 0 ? 'wrong_target' : 'step_success',
      ...(i % 4 === 0 ? { reason: 'wrong_target' } : {}),
      itemId: 'stethoscope',
      targetId: i % 4 === 0 ? 'head' : 'chest',
      atMs: baseTs + i,
    }));

  for (const [idx, count] of [99, 100, 101, 200].entries()) {
    const res = await h.call('/events', {
      method: 'POST', cookie: student.cookie, headers: studentHeaders,
      body: { events: makeBatch(`mf${count}`, count, 1800000000000 + idx * 1000) },
    });
    assert.equal(res.status, 200, `Miniflare D1 must accept ${count} events without hitting 100-param error`);
    assert.equal(res.json.accepted.length, count);
  }

  // Exact retry of 200-event batch (idempotent) + intra-batch duplicate
  const retryBatch = makeBatch('mf200', 200, 1800000003000);
  assert.equal((await h.call('/events', { method: 'POST', cookie: student.cookie, headers: studentHeaders, body: { events: retryBatch } })).status, 200);
  const dupBatch = makeBatch('mfdup', 100, 1800000010000);
  dupBatch.push({ ...dupBatch[0] });
  const dupRes = await h.call('/events', { method: 'POST', cookie: student.cookie, headers: studentHeaders, body: { events: dupBatch } });
  assert.equal(dupRes.status, 200);
  assert.equal(dupRes.json.accepted.length, 100);

  // Conflict inside a 200-event batch must return 409 and write 0 new rows
  const conflictBatch = [...makeBatch('mfabort', 199, 1800000020000), { ...retryBatch[199], targetId: 'arm' }];
  assert.equal((await h.call('/events', { method: 'POST', cookie: student.cookie, headers: studentHeaders, body: { events: conflictBatch } })).status, 409);

  const dbEventCount = (await h.db.prepare('SELECT COUNT(*) AS n FROM play_events WHERE player_id=?').bind(student.id).first()).n;
  assert.equal(dbEventCount, 99 + 100 + 101 + 200 + 100);

  // 2. Write-time server grading on real Miniflare D1 (forged preScore=10 on all-wrong answers -> 0)
  const wrongPre = Object.fromEntries(Object.entries(KNOWLEDGE_ANSWER_KEYS['final-1'].pre).map(([k, v]) => [k, v === 'ก' ? 'ข' : 'ก']));
  const putRes = await h.call('/progress', {
    method: 'PUT',
    cookie: student.cookie,
    headers: studentHeaders,
    body: {
      roundId: 'mf-round-1',
      revision: 0,
      data: {
        step: 'results', selectedLesson: 6, cursor: 0, reviewed: [1, 2, 3, 4, 5, 6],
        version: 'final-1', instrumentVersions: { knowledge: 'final-1', confidence: 'rev-2', satisfaction: '1' },
        sent: ['pre', 'before', 'lessons', 'post', 'after', 'survey'],
        preAnswers: wrongPre, postAnswers: { ...KNOWLEDGE_ANSWER_KEYS['final-1'].post },
        preScore: 10, postScore: 10,
        confidenceBefore: Object.fromEntries(Array.from({ length: 17 }, (_, i) => [i + 1, 0])),
        confidenceAfter: Object.fromEntries(Array.from({ length: 17 }, (_, i) => [i + 1, 8])),
        surveyScores: Object.fromEntries(Array.from({ length: 10 }, (_, i) => ['q' + (i + 1), 5])),
        cases: [{ caseId: 'case-01', attempts: 2, mistakes: 0, hints: 0, durationMs: 15000, score: 100 }],
      },
    },
  });
  assert.equal(putRes.status, 200);
  assert.equal(putRes.json.data.preScore, 0);
  assert.equal(putRes.json.data.postScore, 10);

  // 3. SPSS 77-var XLSX export on real Miniflare D1 + admin audit log persisted
  const spss = await h.call('/admin/players', {
    method: 'POST', cookie: admin1.cookie, headers: { 'x-cardiosim-owner': admin1.id }, body: { format: 'research_xlsx' },
  });
  assert.equal(spss.status, 200);
  assert.equal(inspectResearchWorkbookBytes(spss.raw, ['mf.student@kkumail.com', student.id]).spssCompliant, true);

  // 4. Admin revocation + live restore without restart on real Miniflare D1
  assert.equal((await h.call('/admin/revoke', {
    method: 'POST', cookie: admin1.cookie, headers: { 'x-cardiosim-owner': admin1.id }, body: { subject: admin2Sub },
  })).status, 200);
  assert.equal((await h.call('/admin/players', {
    method: 'POST', cookie: admin2.cookie, headers: { 'x-cardiosim-owner': admin2.id }, body: {},
  })).status, 403);
  await h.store.restoreAdminSubject(admin2Sub);
  assert.equal((await h.call('/session', { cookie: admin2.cookie })).json.user.role, 'player');
  const admin2Fresh = await h.login({ sub: admin2Sub, email: 'mf.admin2@kkumail.com', hd: 'kkumail.com' });
  assert.equal((await h.call('/session', { cookie: admin2Fresh.cookie })).json.user.role, 'admin');

  // 5. Expired sessions, abandoned OAuth flows, and stale rate limits pruned cleanly on real D1
  assert.equal((await h.call('/auth/google')).status, 303); // abandoned flow
  time += 70 * 60 * 1000; // +70 min -> 1h admin sessions & 10m flow & 1m rate limits expired; 8h student active
  const pruned = await h.store.pruneExpiredAuthState(time);
  assert.ok(pruned.sessionsDeleted >= 2);
  assert.equal(pruned.flowsDeleted, 1);
  assert.ok(pruned.rateLimitsDeleted >= 2);
  assert.equal((await h.call('/session', { cookie: student.cookie })).json.user.id, student.id);
});

test('Phase 5E.2 (Miniflare real D1): concurrent same-player event sync handles identical (1..200), partial overlap, and conflicting payloads atomically', async t => {
  const h = await createMiniflareHarness(t);
  const student = await h.login({ sub: '500002', email: 'two.tabs@kkumail.com', hd: 'kkumail.com' });
  const headers = { 'x-cardiosim-owner': student.id };
  const sendEvents = events => h.call('/events', { method: 'POST', cookie: student.cookie, headers, body: { events } });
  const makeEvent = (id, overrides = {}) => ({
    eventId: id,
    roundId: 'race-round',
    attemptId: 'try-1',
    caseId: 'case-01',
    stageId: 'ASSESSMENT',
    kind: 'step_success',
    itemId: 'stethoscope',
    targetId: 'chest',
    atMs: 1800000000000,
    ...overrides,
  });

  async function countStored(ids) {
    const row = await h.db
      .prepare('SELECT COUNT(*) AS n FROM play_events WHERE player_id=? AND event_id IN (SELECT value FROM json_each(?))')
      .bind(student.id, JSON.stringify([...ids]))
      .first();
    return row.n;
  }

  // 1. Concurrent identical batches across all boundary sizes: 1, 5, 99, 100, 101, 200 -> 200/200, exact row count
  for (const size of [1, 5, 99, 100, 101, 200]) {
    const batch = Array.from({ length: size }, (_, i) => makeEvent(`same-${size}-${i}`, { atMs: 1800000000000 + i }));
    const [r1, r2] = await Promise.all([sendEvents(batch), sendEvents(batch)]);
    assert.deepEqual([r1.status, r2.status], [200, 200], `Identical concurrent batch (${size}) must return 200/200`);
    assert.equal(await countStored(batch.map(e => e.eventId)), size);
  }

  // 2. Concurrent partial overlap ([a, b] and [b, c]) -> 200/200, all 3 rows saved with 0 duplicates
  const a = makeEvent('overlap-a', { atMs: 1800000010001 });
  const b = makeEvent('overlap-b', { atMs: 1800000010002 });
  const c = makeEvent('overlap-c', { atMs: 1800000010003 });
  const [p1, p2] = await Promise.all([sendEvents([a, b]), sendEvents([b, c])]);
  assert.deepEqual([p1.status, p2.status], [200, 200]);
  assert.equal(await countStored(['overlap-a', 'overlap-b', 'overlap-c']), 3);

  // 3. Concurrent 3-tab overlapping storm ([t1, t2], [t2, t3], [t3, t1]) -> all 200, exact 3 rows
  const t1 = makeEvent('tri-1', { atMs: 1800000020001 });
  const t2 = makeEvent('tri-2', { atMs: 1800000020002 });
  const t3 = makeEvent('tri-3', { atMs: 1800000020003 });
  const tri = await Promise.all([sendEvents([t1, t2]), sendEvents([t2, t3]), sendEvents([t3, t1])]);
  assert.deepEqual(tri.map(r => r.status), [200, 200, 200]);
  assert.equal(await countStored(['tri-1', 'tri-2', 'tri-3']), 3);

  // 4. Concurrent single-event conflict -> 200/409, exact 1 row
  const [c1, c2] = await Promise.all([
    sendEvents([makeEvent('conflict-single', { atMs: 1800000030001 })]),
    sendEvents([makeEvent('conflict-single', { atMs: 1800000030002 })]),
  ]);
  assert.deepEqual([c1.status, c2.status].sort(), [200, 409]);
  assert.equal(await countStored(['conflict-single']), 1);

  // 5. Atomic rollback check on concurrent multi-item conflict:
  //    Tab A sends [winA, shared(v1)], Tab B sends [shared(v2), winB].
  //    Exactly ONE succeeds (200) and the other returns 409 with ZERO partial rows committed!
  const [m1, m2] = await Promise.all([
    sendEvents([makeEvent('atomic-a', { atMs: 1800000040001 }), makeEvent('atomic-shared', { atMs: 1800000040002 })]),
    sendEvents([makeEvent('atomic-shared', { atMs: 1800000040099 }), makeEvent('atomic-b', { atMs: 1800000040003 })]),
  ]);
  assert.deepEqual([m1.status, m2.status].sort(), [200, 409]);
  assert.equal(await countStored(['atomic-a', 'atomic-shared', 'atomic-b']), 2, 'Loser batch must roll back completely with 0 partial writes');
  if (m1.status === 200) {
    assert.equal(await countStored(['atomic-a']), 1);
    assert.equal(await countStored(['atomic-b']), 0);
  } else {
    assert.equal(await countStored(['atomic-b']), 1);
    assert.equal(await countStored(['atomic-a']), 0);
  }
});
