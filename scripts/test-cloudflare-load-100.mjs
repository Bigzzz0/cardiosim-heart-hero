// Phase 5E Cloudflare Free Plan 10 -> 50 -> 100 Concurrent Player Load & Quota Audit.
// Exercises the exact Cloudflare Worker + D1 adapter on an instrumented local D1 emulator
// to measure: Worker Requests, JS CPU time/request (vs 10ms Free limit!), D1 Rows Read
// (vs 5M/day), D1 Rows Written (vs 100k/day), Storage (vs 5GB), and SPSS Excel export CPU!
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { createD1Store } from '../cloudflare/d1-store.mjs';
import { createLocalD1Database } from '../cloudflare/local-d1-adapter.mjs';
import { KNOWLEDGE_ANSWER_KEYS } from '../cloudflare/validation.mjs';
import { createCloudflareApp } from '../cloudflare/worker-app.mjs';
import { buildResearchWorkbook } from '../server/admin-workbook.mjs';
import { inspectResearchWorkbookBytes } from './audit-research-data.mjs';

const origin = 'https://cardiosim-cf.pages.dev';
const api = '/api/cardiosim/v1';
const clientId = 'cf-load-client';
const clientSecret = 'cf-load-secret';
const auditKeyHex = 'a9'.repeat(32);
const cookieSecretHex = 'b8'.repeat(32);
const adminSub = '900000000000000000001';
const campusIp = '203.0.113.100';

// Official Cloudflare Free Plan daily/per-request/storage quotas
const CF_FREE_QUOTAS = {
  workerRequestsPerDay: 100_000,
  workerCpuMsPerRequest: 10,
  d1RowsReadPerDay: 5_000_000,
  d1RowsWrittenPerDay: 100_000,
  d1StoragePerDbMB: 500,
  d1StorageAccountTotalMB: 5_120,
};

const signer = await generateKeyPair('RS256');
const jwk = { ...await exportJWK(signer.publicKey), kid: 'cf-load-k1', alg: 'RS256', use: 'sig' };

function percentile(values, p) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return Number(sorted[idx].toFixed(2));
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
  const preCorrect = 4 + (playerIndex % 4);
  const postCorrect = Math.min(10, preCorrect + 2 + (playerIndex % 2));
  return {
    roundId: `round-${String(playerIndex).padStart(3, '0')}`,
    revision: stage,
    data: {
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
            { caseId: 'case-01', attempts: 5, mistakes: 2, hints: 0, durationMs: 45000 + playerIndex, score: 94 + (playerIndex % 5), completedAt: '2026-12-24T07:45:00.000Z' },
            { caseId: 'case-02', attempts: 4, mistakes: 1, hints: 1, durationMs: 52000 + playerIndex, score: 95 + (playerIndex % 3), completedAt: '2026-12-24T07:55:00.000Z' },
          ]
        : [],
    },
  };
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

async function runStage(concurrency) {
  const dir = mkdtempSync(join(tmpdir(), `cardiosim-cf-load-${concurrency}-`));
  const dbPath = join(dir, 'd1.sqlite');
  const d1 = createLocalD1Database(dbPath);
  const store = createD1Store(d1, { now: () => new Date('2026-12-24T08:00:00.000Z') });
  const pendingClaims = new Map();

  const app = createCloudflareApp({
    store,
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
    fetcher: async (url, options) => {
      if (String(url) === 'https://www.googleapis.com/oauth2/v3/certs') {
        return Response.json({ keys: [jwk] }, { headers: { 'Cache-Control': 'public, max-age=300' } });
      }
      const body = Object.fromEntries(new URLSearchParams(options.body));
      const claim = pendingClaims.get(body.code);
      if (!claim) return new Response('bad_code', { status: 400 });
      pendingClaims.delete(body.code);
      const challenge = createHash('sha256').update(body.code_verifier).digest('base64url');
      assert.equal(challenge, claim.challenge);
      const nowSec = Math.floor(Date.now() / 1000);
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

  const latencies = new Map();
  let totalRequests = 0, errors = 0, rateLimited429 = 0, serverErrors5xx = 0;

  async function call(label, path, { method = 'GET', cookie = '', headers = {}, body } = {}) {
    totalRequests++;
    const started = performance.now();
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
    const res = await app.handle(req);
    const ms = performance.now() - started;
    if (!latencies.has(label)) latencies.set(label, []);
    latencies.get(label).push(ms);
    if (res.status === 429) rateLimited429++;
    if (res.status >= 500) serverErrors5xx++;
    if (res.status >= 400) errors++;
    const setCookies = res.headers.getSetCookie?.() ?? [];
    const raw = new Uint8Array(await res.arrayBuffer());
    const isJson = res.headers.get('content-type')?.startsWith('application/json');
    return {
      status: res.status,
      headers: res.headers,
      cookies: setCookies,
      raw,
      json: isJson ? JSON.parse(new TextDecoder().decode(raw)) : null,
    };
  }

  async function login(sub, email, hd) {
    const start = await call('auth_start', '/auth/google');
    assert.equal(start.status, 303);
    const authUrl = new URL(start.headers.get('location'));
    const code = `cf-code-${sub}-${Math.random().toString(36).slice(2)}`;
    pendingClaims.set(code, {
      sub, email, hd,
      nonce: authUrl.searchParams.get('nonce'),
      challenge: authUrl.searchParams.get('code_challenge'),
    });
    const flowCookie = start.cookies.find(c => c.startsWith('__Host-cardiosim-flow='))?.split(';')[0] ?? '';
    const cb = await call(
      'auth_callback',
      `/auth/google/callback?state=${encodeURIComponent(authUrl.searchParams.get('state'))}&code=${encodeURIComponent(code)}`,
      { cookie: flowCookie },
    );
    assert.equal(cb.status, 303);
    assert.equal(cb.headers.get('location'), '/?signedIn=1');
    const sessCookie = cb.cookies.find(c => c.startsWith('__Host-cardiosim='))?.split(';')[0] ?? '';
    return { id: `google:${sub}`, cookie: sessCookie };
  }

  try {
    const cpuStart = process.cpuUsage();
    const stageStart = performance.now();

    const admin = await login(adminSub, 'cf.admin@kkumail.com', 'kkumail.com');
    const adminHeaders = { 'x-cardiosim-owner': admin.id };

    let liveSpssExports = 0;
    let stopAdmin = false;
    const adminPoller = (async () => {
      for (let t = 0; t < 6 && !stopAdmin; t++) {
        await new Promise(r => setTimeout(r, 10));
        const roster = await call('admin_players', '/admin/players', {
          method: 'POST', cookie: admin.cookie, headers: adminHeaders, body: { limit: 25, offset: 0 },
        });
        assert.equal(roster.status, 200);
        if (roster.json.players.length > 0) {
          const liveXlsx = await call('admin_research_xlsx_live', '/admin/players', {
            method: 'POST', cookie: admin.cookie, headers: adminHeaders, body: { format: 'research_xlsx' },
          });
          if (liveXlsx.status === 200) {
            assert.equal(inspectResearchWorkbookBytes(liveXlsx.raw, ['@kkumail.com', '@gmail.com']).spssCompliant, true);
            liveSpssExports++;
          }
        }
      }
    })();

    // Synchronize all N students at a simultaneous classroom Wi-Fi dropout + reconnect storm!
    let waitingAtDropout = 0;
    const dropoutBarrier = Promise.withResolvers();
    let reconnectStormStart = Infinity;
    let reconnectStormEnd = 0;

    await Promise.all(Array.from({ length: concurrency }, async (_, idx) => {
      const n = idx + 1;
      const isKku = n % 5 !== 0;
      const sub = `400000000000000000${String(n).padStart(3, '0')}`;
      const email = isKku ? `cfstudent${String(n).padStart(3, '0')}@kkumail.com` : `cfstudent${String(n).padStart(3, '0')}@gmail.com`;
      const user = await login(sub, email, isKku ? 'kkumail.com' : undefined);
      const headers = { 'x-cardiosim-owner': user.id };

      assert.equal((await call('get_progress', '/progress', { cookie: user.cookie, headers })).status, 200);
      assert.equal((await call('put_progress', '/progress', { method: 'PUT', cookie: user.cookie, headers, body: buildRoundSnapshot(n, 0) })).status, 200);
      const snap1 = buildRoundSnapshot(n, 1);
      assert.equal((await call('put_progress', '/progress', { method: 'PUT', cookie: user.cookie, headers, body: snap1 })).status, 200);
      const batch1 = buildCaseEvents(n, 1);
      assert.equal((await call('post_events', '/events', { method: 'POST', cookie: user.cookie, headers, body: { events: batch1 } })).status, 200);

      // Simultaneous Wi-Fi dropout + 2-tab concurrent sync storm:
      // ALL N students have TWO tabs open firing overlapping PUT /progress and POST /events AT THE SAME INSTANT!
      waitingAtDropout++;
      if (waitingAtDropout === concurrency) dropoutBarrier.resolve();
      await dropoutBarrier.promise;

      reconnectStormStart = Math.min(reconnectStormStart, performance.now());
      const batch2 = buildCaseEvents(n, 2);
      // Tab 1 replays batch1 + first half of batch2; Tab 2 concurrently replays snap1 + overlapping batch2!
      const [tab1Put, tab2Put, tab1Ev, tab2Ev] = await Promise.all([
        call('retry_put_progress', '/progress', { method: 'PUT', cookie: user.cookie, headers, body: snap1 }),
        call('retry_put_progress', '/progress', { method: 'PUT', cookie: user.cookie, headers, body: snap1 }),
        call('retry_post_events', '/events', { method: 'POST', cookie: user.cookie, headers, body: { events: [...batch1, batch2[0], batch2[1]] } }),
        call('post_events', '/events', { method: 'POST', cookie: user.cookie, headers, body: { events: [batch2[1], batch2[2], batch2[3]] } }),
      ]);
      assert.equal(tab1Put.status, 200);
      assert.equal(tab2Put.status, 200);
      assert.equal(tab1Ev.status, 200);
      assert.equal(tab2Ev.status, 200);
      reconnectStormEnd = Math.max(reconnectStormEnd, performance.now());

      assert.equal((await call('put_progress', '/progress', { method: 'PUT', cookie: user.cookie, headers, body: buildRoundSnapshot(n, 2) })).status, 200);
      const finalLoad = await call('get_progress', '/progress', { cookie: user.cookie, headers });
      assert.equal(finalLoad.status, 200);
      assert.equal(finalLoad.json.rounds.length, 1);
      assert.equal(finalLoad.json.rounds[0].revision, 3);
    }));

    stopAdmin = true;
    await adminPoller;

    // Measure isolated JS CPU time for the final SPSS Excel export!
    const xlsxCpuStart = process.cpuUsage();
    const xlsxRes = await call('admin_research_xlsx_final', '/admin/players', {
      method: 'POST', cookie: admin.cookie, headers: adminHeaders, body: { format: 'research_xlsx' },
    });
    const xlsxCpuDelta = process.cpuUsage(xlsxCpuStart);
    const xlsxCpuMs = Number(((xlsxCpuDelta.user + xlsxCpuDelta.system) / 1000).toFixed(2));
    assert.equal(xlsxRes.status, 200);
    const spssCheck = inspectResearchWorkbookBytes(xlsxRes.raw, ['@kkumail.com', '@gmail.com']);
    assert.equal(spssCheck.spssCompliant, true);
    assert.equal(spssCheck.dataRowCount, concurrency);

    const wallMs = performance.now() - stageStart;
    const cpuDelta = process.cpuUsage(cpuStart);
    const totalCpuMs = (cpuDelta.user + cpuDelta.system) / 1000;
    const d1Metrics = d1.getMetrics();

    const overview = await store.players({ limit: concurrency });
    assert.equal(overview.total, concurrency);
    assert.equal(overview.totals.roundCount, concurrency);
    assert.equal(overview.totals.eventCount, concurrency * 9);
    assert.equal(overview.totals.mistakeCount, concurrency * 3);
    assert.equal(errors, 0);
    assert.equal(rateLimited429, 0);
    assert.equal(serverErrors5xx, 0);

    const fileSize = p => (existsSync(p) ? statSync(p).size : 0);
    const storageKB = Number(((fileSize(dbPath) + fileSize(dbPath + '-wal')) / 1024).toFixed(1));
    const prunedAfterExpiry = await store.pruneExpiredAuthState(Date.now() + 2 * 3600 * 1000);

    return {
      concurrency,
      wallMs: Number(wallMs.toFixed(1)),
      simultaneousReconnectStormMs: Number((reconnectStormEnd - reconnectStormStart).toFixed(1)),
      totalWorkerRequests: totalRequests,
      errorRatePct: 0,
      rateLimited429,
      serverErrors5xx,
      avgCpuMsPerRequest: Number((totalCpuMs / totalRequests).toFixed(2)),
      spssFinalExportCpuMs: xlsxCpuMs,
      spssFinalExportBytes: xlsxRes.raw.byteLength,
      liveSpssExportsDuringLoad: liveSpssExports,
      prunedAfter2h: prunedAfterExpiry,
      d1: {
        ...d1Metrics,
        storageKB,
      },
      freeQuotaUsagePct: {
        workerRequestsDailyPct: Number(((totalRequests / CF_FREE_QUOTAS.workerRequestsPerDay) * 100).toFixed(2)),
        d1RowsReadDailyPct: Number(((d1Metrics.rowsRead / CF_FREE_QUOTAS.d1RowsReadPerDay) * 100).toFixed(2)),
        d1RowsWrittenDailyPct: Number(((d1Metrics.rowsWritten / CF_FREE_QUOTAS.d1RowsWrittenPerDay) * 100).toFixed(2)),
        d1PerDb500MBPct: Number((((storageKB / 1024) / CF_FREE_QUOTAS.d1StoragePerDbMB) * 100).toFixed(3)),
        d1Account5GBPct: Number((((storageKB / 1024) / CF_FREE_QUOTAS.d1StorageAccountTotalMB) * 100).toFixed(4)),
        maxClassroomsPerDayByD1Writes: Math.floor(CF_FREE_QUOTAS.d1RowsWrittenPerDay / Math.max(1, d1Metrics.rowsWritten)),
        maxClassroomsPerDayByWorkerReqs: Math.floor(CF_FREE_QUOTAS.workerRequestsPerDay / Math.max(1, totalRequests)),
      },
      latenciesMs: Object.fromEntries(
        [...latencies.entries()].map(([k, arr]) => [k, {
          count: arr.length,
          p50: percentile(arr, 50),
          p95: percentile(arr, 95),
          p99: percentile(arr, 99),
          max: percentile(arr, 100),
        }]),
      ),
    };
  } finally {
    d1.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

// Also benchmark pure JS CPU time of SPSS workbook generation at 100, 250, and 500 rows
// against Cloudflare Workers Free Plan's strict 10 ms CPU/request limit!
function benchmarkExcelCpu(rowCounts) {
  const samplePayload = JSON.stringify(buildRoundSnapshot(1, 2).data);
  const results = [];
  for (const count of rowCounts) {
    const rows = Array.from({ length: count }, (_, i) => ({
      participant: i + 1,
      sequence: 1,
      day: '2026-12-24',
      payload: samplePayload,
      beforeMean: 5,
      afterMean: 8.5,
      satisfaction: 4.6,
    }));
    const t0Deflate = performance.now();
    const deflateBytes = buildResearchWorkbook(rows, { level: 3 });
    const deflateMs = performance.now() - t0Deflate;

    const t0Store = performance.now();
    const storeBytes = buildResearchWorkbook(rows, { level: 0 });
    const storeMs = performance.now() - t0Store;

    results.push({
      rows: count,
      deflateLevel3: { bytes: deflateBytes.byteLength, ms: Number(deflateMs.toFixed(2)), within10msFreeCpu: deflateMs <= CF_FREE_QUOTAS.workerCpuMsPerRequest },
      storeLevel0: { bytes: storeBytes.byteLength, ms: Number(storeMs.toFixed(2)), within10msFreeCpu: storeMs <= CF_FREE_QUOTAS.workerCpuMsPerRequest },
    });
  }
  return results;
}

const stages = [];
for (const n of [10, 50, 100]) stages.push(await runStage(n));

console.log(JSON.stringify({
  nodeVersion: process.version,
  cloudflareFreeQuotas: CF_FREE_QUOTAS,
  stages,
  spssExcelCpuBenchmark: benchmarkExcelCpu([50, 100, 250, 500]),
}, null, 2));
