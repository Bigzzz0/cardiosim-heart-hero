// Phase 5C synthetic load test harness: 10 -> 50 -> 100 concurrent players
// sharing one simulated university classroom Wi-Fi NAT IP, with offline retry
// replays and concurrent Admin reports/SPSS exports.
// 100% local loopback + temporary SQLite DB + synthetic mock users. No external calls.
import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
import { once } from 'node:events';
import { existsSync, mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';
import { performance } from 'node:perf_hooks';
import { DatabaseSync } from 'node:sqlite';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { createAdminReportLimiter, createLearnerApiLimiter, handleBackendRequest } from '../server/backend-api.mjs';
import { createAdminAuditWriter } from '../server/backend-audit-writer.mjs';
import { createAuthStartLimiter, createBackendAuth, createClientIpResolver } from '../server/backend-auth.mjs';
import { createBackendStore, KNOWLEDGE_ANSWER_KEYS } from '../server/backend-store.mjs';
import { auditStoreResearchReadiness, inspectResearchWorkbookBytes } from './audit-research-data.mjs';

const api = '/api/cardiosim/v1';
const origin = 'https://loadtest.cardiosim.invalid';
const hostHeader = new URL(origin).host;
const clientId = 'loadtest-client-id';
const clientSecret = 'loadtest-synthetic-secret';
const auditKey = 'c5'.repeat(32);
const adminSub = '900000000000000000001';
const classroomIp = '203.0.113.100';

const signer = await generateKeyPair('RS256');
const jwk = { ...await exportJWK(signer.publicKey), kid: 'load-key-1', alg: 'RS256', use: 'sig' };

function percentile(values, p) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return Number(sorted[idx].toFixed(2));
}

function summarizeLatencies(map) {
  const out = {};
  for (const [label, samples] of map.entries()) {
    out[label] = {
      count: samples.length,
      p50Ms: percentile(samples, 50),
      p95Ms: percentile(samples, 95),
      p99Ms: percentile(samples, 99),
      maxMs: Number(Math.max(0, ...samples).toFixed(2)),
    };
  }
  return out;
}

function makeAnswers(keyMap, correctCount) {
  const result = {};
  for (let i = 1; i <= 10; i++) {
    const right = keyMap[i];
    result[i] = i <= correctCount ? right : (right === 'ก' ? 'ข' : 'ก');
  }
  return result;
}

function buildRoundSnapshot(playerIndex, stage) {
  const preCorrect = 4 + (playerIndex % 4); // 4..7
  const postCorrect = Math.min(10, preCorrect + 2 + (playerIndex % 2)); // 6..10
  const base = {
    step: stage === 0 ? 'lessons' : stage === 1 ? 'cases' : 'results',
    selectedLesson: stage === 0 ? 1 : 6,
    cursor: 0,
    reviewed: stage === 0 ? [1] : [1, 2, 3, 4, 5, 6],
    version: 'final-1',
    instrumentVersions: { knowledge: 'final-1', confidence: 'rev-2', satisfaction: '1' },
    sent: stage === 0
      ? ['pre', 'before']
      : stage === 1
        ? ['pre', 'before', 'lessons']
        : ['pre', 'before', 'lessons', 'post', 'after', 'survey'],
    preAnswers: makeAnswers(KNOWLEDGE_ANSWER_KEYS['final-1'].pre, preCorrect),
    preScore: preCorrect,
    postAnswers: stage === 2 ? makeAnswers(KNOWLEDGE_ANSWER_KEYS['final-1'].post, postCorrect) : {},
    ...(stage === 2 ? { postScore: postCorrect } : {}),
    confidenceBefore: Object.fromEntries(Array.from({ length: 17 }, (_, i) => [i + 1, 4 + (playerIndex % 3)])),
    ...(stage === 2
      ? {
          confidenceAfter: Object.fromEntries(Array.from({ length: 17 }, (_, i) => [i + 1, 7 + (playerIndex % 4)])),
          surveyScores: Object.fromEntries(Array.from({ length: 10 }, (_, i) => ['q' + (i + 1), 4 + (playerIndex % 2)])),
          completedAt: '2026-12-24T08:00:00.000Z',
          totalTimeSeconds: 600 + playerIndex,
        }
      : {}),
    createdAt: '2026-12-24T07:30:00.000Z',
    cases: stage === 2
      ? [
          { caseId: 'case-01', attempts: 5, mistakes: 2, hints: 0, durationMs: 45000 + playerIndex, score: 80 + (playerIndex % 21), completedAt: '2026-12-24T07:45:00.000Z' },
          { caseId: 'case-02', attempts: 4, mistakes: 1, hints: 1, durationMs: 52000 + playerIndex, score: 75 + (playerIndex % 26), completedAt: '2026-12-24T07:55:00.000Z' },
        ]
      : [],
  };
  return { roundId: `round-${String(playerIndex).padStart(3, '0')}`, revision: stage, data: base };
}

function buildCaseEvents(playerIndex, batch) {
  const roundId = `round-${String(playerIndex).padStart(3, '0')}`;
  const baseTs = 1800000000000 + playerIndex * 10_000 + batch * 1000;
  if (batch === 1) {
    return [
      { eventId: `p${playerIndex}-c1-e1`, roundId, attemptId: 'try-1', caseId: 'case-01', stageId: 'ASSESSMENT', kind: 'wrong_target', reason: 'wrong_target', itemId: 'stethoscope', targetId: 'head', atMs: baseTs + 1 },
      { eventId: `p${playerIndex}-c1-e2`, roundId, attemptId: 'try-1', caseId: 'case-01', stageId: 'ASSESSMENT', kind: 'wrong_target', reason: 'wrong_target', itemId: 'stethoscope', targetId: 'arm', atMs: baseTs + 2 },
      { eventId: `p${playerIndex}-c1-e3`, roundId, attemptId: 'try-1', caseId: 'case-01', stageId: 'ASSESSMENT', kind: 'step_success', itemId: 'stethoscope', targetId: 'chest', atMs: baseTs + 3 },
      { eventId: `p${playerIndex}-c1-e4`, roundId, attemptId: 'try-1', caseId: 'case-01', stageId: 'ECG', kind: 'step_success', itemId: 'ecg', targetId: 'v1', atMs: baseTs + 4 },
      { eventId: `p${playerIndex}-c1-e5`, roundId, attemptId: 'try-1', caseId: 'case-01', stageId: 'NURSING_INTERVENTION', kind: 'step_success', itemId: 'fowlers', targetId: 'bed', atMs: baseTs + 5 },
    ];
  }
  return [
    { eventId: `p${playerIndex}-c2-e1`, roundId, attemptId: 'try-1', caseId: 'case-02', stageId: 'EMERGENCY_TREATMENT', kind: 'wrong_target', reason: 'wrong_tool', itemId: 'nasal_cannula', targetId: 'face', atMs: baseTs + 1 },
    { eventId: `p${playerIndex}-c2-e2`, roundId, attemptId: 'try-1', caseId: 'case-02', stageId: 'EMERGENCY_TREATMENT', kind: 'step_success', itemId: 'oxygen_mask', targetId: 'face', atMs: baseTs + 2 },
    { eventId: `p${playerIndex}-c2-e3`, roundId, attemptId: 'try-1', caseId: 'case-02', stageId: 'MEDICATION', kind: 'step_success', itemId: 'furosemide', targetId: 'iv', atMs: baseTs + 3 },
    { eventId: `p${playerIndex}-c2-e4`, roundId, attemptId: 'try-1', caseId: 'case-02', stageId: 'SUMMARY', kind: 'step_success', itemId: 'report', targetId: 'chart', atMs: baseTs + 4 },
  ];
}

function measureDistFootprint() {
  const distDir = join(process.cwd(), 'dist');
  if (!existsSync(distDir)) return null;
  const files = [];
  for (const entry of readdirSync(distDir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const full = join(entry.parentPath, entry.name);
    const rel = relative(distDir, full).split(sep).join('/');
    files.push({ file: rel, bytes: statSync(full).size });
  }
  files.sort((a, b) => b.bytes - a.bytes);
  const totalBytes = files.reduce((s, f) => s + f.bytes, 0);
  const byExt = {};
  for (const f of files) {
    const ext = f.file.includes('.') ? '.' + f.file.split('.').pop().toLowerCase() : '(none)';
    byExt[ext] = (byExt[ext] ?? 0) + f.bytes;
  }
  return {
    fileCount: files.length,
    totalMB: Number((totalBytes / (1024 * 1024)).toFixed(2)),
    largest10: files.slice(0, 10).map(f => ({ file: f.file, kb: Number((f.bytes / 1024).toFixed(1)) })),
    byExtMB: Object.fromEntries(
      Object.entries(byExt)
        .sort((a, b) => b[1] - a[1])
        .map(([k, v]) => [k, Number((v / (1024 * 1024)).toFixed(2))]),
    ),
  };
}

async function runStage(concurrency) {
  const dir = mkdtempSync(join(tmpdir(), `cardiosim-load-${concurrency}-`));
  const dbPath = join(dir, 'load.sqlite');
  const store = createBackendStore(dbPath, { scope: 'demo', now: () => new Date('2026-12-24T08:00:00.000Z') });
  const pendingClaims = new Map();
  let auditWrites = 0;

  const auditAdminAccess = createAdminAuditWriter((line, done) => {
    auditWrites++;
    done(null, line.length);
  });
  const auditActorId = id => createHmac('sha256', Buffer.from(auditKey, 'hex')).update('cardiosim:admin:' + id).digest('hex');
  const limitAuthStart = createAuthStartLimiter();
  const limitLearnerApi = createLearnerApiLimiter();
  const limitAdminReport = createAdminReportLimiter();

  const auth = createBackendAuth({
    origin,
    limitAuthStart,
    getClientIp: createClientIpResolver('x-forwarded-for'),
    isAdminRevoked: subject => store.isAdminRevoked(subject),
    google: { clientId, clientSecret, adminSubjects: [adminSub] },
    request: async (url, options) => {
      if (String(url) === 'https://www.googleapis.com/oauth2/v3/certs') {
        return Response.json({ keys: [jwk] });
      }
      const body = Object.fromEntries(options.body);
      const claim = pendingClaims.get(body.code);
      if (!claim) return new Response('bad_code', { status: 400 });
      pendingClaims.delete(body.code);
      const challenge = createHash('sha256').update(body.code_verifier).digest('base64url');
      assert.equal(challenge, claim.challenge);
      const nowSec = Math.floor(Date.now() / 1000);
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
    },
  });

  const server = createServer(async (req, res) => {
    try {
      if (await auth.handleAuthRequest(req, res)) return;
      if (await handleBackendRequest(req, res, {
        store,
        origin,
        authenticate: auth.authenticate,
        auditActorId,
        auditAdminAccess,
        limitAdminReport,
        limitLearnerApi,
      })) return;
      res.writeHead(404).end();
    } catch {
      if (!res.headersSent) res.writeHead(500).end();
      else res.destroy();
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address();

  const latencies = new Map();
  const record = (label, ms) => {
    if (!latencies.has(label)) latencies.set(label, []);
    latencies.get(label).push(ms);
  };
  let totalRequests = 0;
  let errorResponses = 0;
  let rateLimited429 = 0;
  let serverErrors5xx = 0;

  function httpCall(label, path, { method = 'GET', cookie = '', headers = {}, body } = {}) {
    const payload = body === undefined ? undefined : Buffer.from(JSON.stringify(body));
    const started = performance.now();
    totalRequests++;
    return new Promise((resolve, reject) => {
      const req = request({
        host: '127.0.0.1',
        port,
        path: api + path,
        method,
        agent: false,
        headers: {
          host: hostHeader,
          origin,
          'x-forwarded-for': classroomIp,
          ...(cookie ? { cookie } : {}),
          ...(payload ? { 'content-type': 'application/json', 'content-length': payload.byteLength } : {}),
          ...headers,
        },
      }, res => {
        const chunks = [];
        res.on('data', c => chunks.push(c));
        res.on('end', () => {
          record(label, performance.now() - started);
          if (res.statusCode === 429) rateLimited429++;
          if (res.statusCode >= 500) serverErrors5xx++;
          if (res.statusCode >= 400) errorResponses++;
          const raw = Buffer.concat(chunks);
          const cookies = res.headers['set-cookie'] ?? [];
          resolve({
            status: res.statusCode,
            headers: res.headers,
            cookie: cookies.at(-1)?.split(';')[0] ?? '',
            raw,
            json: res.headers['content-type']?.startsWith('application/json') ? JSON.parse(raw.toString('utf8')) : null,
          });
        });
      });
      req.on('error', reject);
      req.end(payload);
    });
  }

  async function login(sub, email, hd) {
    const start = await httpCall('auth_start', '/auth/google');
    assert.equal(start.status, 303);
    const authUrl = new URL(start.headers.location);
    const code = `code-${sub}-${Math.random().toString(36).slice(2)}`;
    pendingClaims.set(code, {
      sub,
      email,
      hd,
      nonce: authUrl.searchParams.get('nonce'),
      challenge: authUrl.searchParams.get('code_challenge'),
    });
    const cb = await httpCall(
      'auth_callback',
      `/auth/google/callback?state=${encodeURIComponent(authUrl.searchParams.get('state'))}&code=${encodeURIComponent(code)}`,
      { cookie: start.cookie },
    );
    assert.equal(cb.status, 303);
    assert.equal(cb.headers.location, '/?backend=1&signedIn=1');
    return { id: `google:${sub}`, cookie: cb.cookie };
  }

  try {
    const cpuStart = process.cpuUsage();
    const stageStart = performance.now();

    // Sign in Admin upfront so Admin can read live reports WHILE players are writing
    const admin = await login(adminSub, 'research.admin@kkumail.com', 'kkumail.com');
    const adminHeaders = { 'x-cardiosim-owner': admin.id };

    let stopAdmin = false;
    let liveSpssExports = 0;
    let liveSpssMaxRows = 0;
    const adminPoller = (async () => {
      let ticks = 0;
      while (!stopAdmin && ticks < 20) {
        ticks++;
        const roster = await httpCall('admin_players', '/admin/players', {
          method: 'POST', cookie: admin.cookie, headers: adminHeaders, body: { limit: 25, offset: 0 },
        });
        assert.equal(roster.status, 200);
        if (roster.json.players.length > 0) {
          const first = roster.json.players[0];
          const detail = await httpCall('admin_player', '/admin/player', {
            method: 'POST', cookie: admin.cookie, headers: adminHeaders, body: { playerId: first.id },
          });
          assert.equal(detail.status, 200);
          // Export SPSS workbook CONCURRENTLY while players are actively writing!
          const liveXlsx = await httpCall('admin_research_xlsx_live', '/admin/players', {
            method: 'POST', cookie: admin.cookie, headers: adminHeaders, body: { format: 'research_xlsx' },
          });
          if (liveXlsx.status === 200) {
            const check = inspectResearchWorkbookBytes(liveXlsx.raw, ['@kkumail.com', '@gmail.com']);
            assert.equal(check.spssCompliant, true, 'Live concurrent SPSS export must remain 100% valid');
            liveSpssExports++;
            liveSpssMaxRows = Math.max(liveSpssMaxRows, check.dataRowCount);
          } else {
            // Only 404 (before the first saved round commits) is acceptable; 5xx/429 must never happen.
            assert.equal(liveXlsx.status, 404);
          }
        }
        await new Promise(r => setTimeout(r, 15));
      }
    })();

    let retryPhaseStart = Infinity;
    let retryPhaseEnd = 0;

    // Launch all N concurrent classroom students
    await Promise.all(Array.from({ length: concurrency }, async (_, idx) => {
      const n = idx + 1;
      const isKku = n % 5 !== 0;
      const sub = `200000000000000000${String(n).padStart(3, '0')}`;
      const email = isKku ? `student${String(n).padStart(3, '0')}@kkumail.com` : `student${String(n).padStart(3, '0')}@gmail.com`;
      const user = await login(sub, email, isKku ? 'kkumail.com' : undefined);
      const headers = { 'x-cardiosim-owner': user.id };

      // 1. Initial restore on login
      const restore = await httpCall('get_progress', '/progress', { method: 'GET', cookie: user.cookie, headers });
      assert.equal(restore.status, 200);
      assert.deepEqual(restore.json.rounds, []);

      // 2. Pre-test + Confidence Before save (rev 0 -> 1)
      const snap0 = buildRoundSnapshot(n, 0);
      const put0 = await httpCall('put_progress', '/progress', { method: 'PUT', cookie: user.cookie, headers, body: snap0 });
      assert.equal(put0.status, 200);
      assert.equal(put0.json.revision, 1);

      // 3. Lessons save (rev 1 -> 2)
      const snap1 = buildRoundSnapshot(n, 1);
      const put1 = await httpCall('put_progress', '/progress', { method: 'PUT', cookie: user.cookie, headers, body: snap1 });
      assert.equal(put1.status, 200);
      assert.equal(put1.json.revision, 2);

      // 4. Case 1 events (5 events, 2 mistakes)
      const batch1 = buildCaseEvents(n, 1);
      const ev1 = await httpCall('post_events', '/events', { method: 'POST', cookie: user.cookie, headers, body: { events: batch1 } });
      assert.equal(ev1.status, 200);
      assert.equal(ev1.json.accepted.length, 5);

      // 5. Simulate Wi-Fi dropout + idempotent duplicate replay (must NOT duplicate or conflict!)
      retryPhaseStart = Math.min(retryPhaseStart, performance.now());
      const retryPut1 = await httpCall('retry_put_progress', '/progress', { method: 'PUT', cookie: user.cookie, headers, body: snap1 });
      assert.equal(retryPut1.status, 200);
      assert.equal(retryPut1.json.revision, 2);
      const retryEv1 = await httpCall('retry_post_events', '/events', { method: 'POST', cookie: user.cookie, headers, body: { events: batch1 } });
      assert.equal(retryEv1.status, 200);
      assert.equal(retryEv1.json.accepted.length, 5);
      retryPhaseEnd = Math.max(retryPhaseEnd, performance.now());

      // 6. Case 2 events (4 events, 1 mistake)
      const batch2 = buildCaseEvents(n, 2);
      const ev2 = await httpCall('post_events', '/events', { method: 'POST', cookie: user.cookie, headers, body: { events: batch2 } });
      assert.equal(ev2.status, 200);
      assert.equal(ev2.json.accepted.length, 4);

      // 7. Final save: Post-test + Confidence After + Survey + Cases (rev 2 -> 3)
      const snap2 = buildRoundSnapshot(n, 2);
      const put2 = await httpCall('put_progress', '/progress', { method: 'PUT', cookie: user.cookie, headers, body: snap2 });
      assert.equal(put2.status, 200);
      assert.equal(put2.json.revision, 3);

      // 8. Final reload verifies round belongs ONLY to this student (no cross-account leak!)
      const finalLoad = await httpCall('get_progress', '/progress', { method: 'GET', cookie: user.cookie, headers });
      assert.equal(finalLoad.status, 200);
      assert.equal(finalLoad.json.rounds.length, 1);
      assert.equal(finalLoad.json.rounds[0].roundId, snap2.roundId);
      assert.equal(finalLoad.json.rounds[0].revision, 3);
      assert.equal(finalLoad.json.rounds[0].data.preScore, snap2.data.preScore);
    }));

    stopAdmin = true;
    await adminPoller;

    // Final full-dataset SPSS Research XLSX export after all players settle
    const researchXlsx = await httpCall('admin_research_xlsx_final', '/admin/players', {
      method: 'POST', cookie: admin.cookie, headers: adminHeaders, body: { format: 'research_xlsx' },
    });
    assert.equal(researchXlsx.status, 200);
    assert.ok(researchXlsx.raw.byteLength > 1000);
    assert.ok(liveSpssExports >= 1, `Expected >= 1 concurrent live SPSS export during ${concurrency}-player load`);

    const wallMs = performance.now() - stageStart;
    const cpuDelta = process.cpuUsage(cpuStart);
    const mem = process.memoryUsage();

    // Measure SQLite disk footprint (main + WAL + SHM) BEFORE close
    const fileSize = p => (existsSync(p) ? statSync(p).size : 0);
    const diskKB = {
      db: Number((fileSize(dbPath) / 1024).toFixed(1)),
      wal: Number((fileSize(dbPath + '-wal') / 1024).toFixed(1)),
      shm: Number((fileSize(dbPath + '-shm') / 1024).toFixed(1)),
    };

    // Strict post-run integrity assertions
    const overview = store.players({ limit: concurrency });
    assert.equal(overview.total, concurrency, 'Missing players');
    assert.equal(overview.totals.roundCount, concurrency, 'Missing or duplicate rounds');
    assert.equal(overview.totals.eventCount, concurrency * 9, 'Missing or duplicate events');
    assert.equal(overview.totals.mistakeCount, concurrency * 3, 'Incorrect mistake count');
    assert.equal(overview.learning.finished, concurrency, 'Missing finished rounds');
    assert.equal(overview.learning.paired, concurrency, 'Missing paired pre/post');

    const audit = auditStoreResearchReadiness(store, { limit: 500 });
    assert.equal(audit.quality.scoreVerification.preVerified, concurrency);
    assert.equal(audit.quality.scoreVerification.postVerified, concurrency);
    assert.equal(audit.quality.scoreVerification.preMismatches, 0);
    assert.equal(audit.quality.scoreVerification.postMismatches, 0);
    assert.equal(audit.workbookReport.spssCompliant, true);
    assert.equal(audit.workbookReport.dataRowCount, concurrency);

    // SQLite physical integrity & FK check
    const checker = new DatabaseSync(dbPath, { readOnly: true });
    try {
      assert.equal(checker.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
      assert.deepEqual(checker.prepare('PRAGMA foreign_key_check').all(), []);
    } finally {
      checker.close();
    }

    assert.equal(errorResponses, 0, `Expected 0 HTTP errors, got ${errorResponses}`);
    assert.equal(rateLimited429, 0, `Expected 0 HTTP 429 errors for ${concurrency} students on shared IP`);
    assert.equal(serverErrors5xx, 0, `Expected 0 HTTP 5xx / SQLite busy errors`);

    return {
      concurrency,
      wallMs: Number(wallMs.toFixed(1)),
      totalRequests,
      throughputReqPerSec: Number((totalRequests / (wallMs / 1000)).toFixed(1)),
      errorRatePct: Number(((errorResponses / totalRequests) * 100).toFixed(2)),
      rateLimited429,
      serverErrors5xx,
      syncQueueDrainMs: Number((retryPhaseEnd - retryPhaseStart).toFixed(1)),
      auditRecordsWritten: auditWrites,
      memoryMB: {
        rss: Number((mem.rss / (1024 * 1024)).toFixed(1)),
        heapUsed: Number((mem.heapUsed / (1024 * 1024)).toFixed(1)),
      },
      cpuMs: {
        user: Number((cpuDelta.user / 1000).toFixed(1)),
        system: Number((cpuDelta.system / 1000).toFixed(1)),
      },
      sqliteDiskKB: diskKB,
      integrity: {
        players: overview.total,
        rounds: overview.totals.roundCount,
        events: overview.totals.eventCount,
        mistakes: overview.totals.mistakeCount,
        scoreMismatches: audit.quality.scoreVerification.preMismatches + audit.quality.scoreVerification.postMismatches,
        spssCompliant: audit.workbookReport.spssCompliant,
        spssBytes: researchXlsx.raw.byteLength,
        liveSpssExportsDuringLoad: liveSpssExports,
        liveSpssMaxRows,
      },
      latencies: summarizeLatencies(latencies),
    };
  } finally {
    await new Promise(resolve => server.close(resolve));
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

const stages = [];
for (const n of [10, 50, 100]) {
  stages.push(await runStage(n));
}

const report = {
  nodeVersion: process.version,
  platform: `${process.platform}-${process.arch}`,
  distFootprint: measureDistFootprint(),
  stages,
};

console.log(JSON.stringify(report, null, 2));
