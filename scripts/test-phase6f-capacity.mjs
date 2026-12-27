// Phase 6F Local Capacity & Cloudflare Free Plan Budget Audit (10 / 50 / 100 synthetic learners).
// Uses ONLY local Miniflare/SQLite D1 emulator + synthetic OAuth — NEVER touches live staging or Google.
// Separates directly measured SQLite metrics from index-adjusted Cloudflare D1 billing estimates.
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

const ORIGIN = 'https://cardiosim-local-audit.pages.dev';
const API = '/api/cardiosim/v1';
const CLIENT_ID = 'local-6f-client';
const CLIENT_SECRET = 'local-6f-secret';
const AUDIT_KEY = 'a9'.repeat(32);
const COOKIE_SECRET = 'b8'.repeat(32);
const ADMIN_SUB = '990000000000000000001';
const CAMPUS_IP = '203.0.113.55';

// Official Cloudflare Free Plan daily quotas & internal 70% target ceiling (30% headroom)
const CF_FREE = {
  workerRequestsPerDay: 100_000,
  d1RowsReadPerDay: 5_000_000,
  d1RowsWrittenPerDay: 100_000,
  d1StoragePerDbMB: 500,
  d1StorageAccountMB: 5_120,
  internalTargetPct: 70,
};

// Empirical Cloudflare D1 write multipliers (table + secondary index entries per write)
// observed directly from `wrangler d1 insights --sort-by writes` on our schema.sql:
const D1_INDEX_WRITE_MULTIPLIER = {
  rate_limits: 2,        // PK + rate_limits_window_idx
  play_events: 4,        // rowid/PK + events_round_idx + events_timeline_idx
  sessions: 4,           // PK + sessions_user_idx + sessions_expiry_idx
  oauth_flows: 3,        // PK + oauth_flows_expiry_idx
  admin_audit_logs: 3,   // PK + admin_audit_at_idx
  rounds: 1,             // UPDATE keeps PK, no secondary index
  round_revisions: 1,    // PK only (append-only revision digest)
  case_verifications: 1, // PK only (reconciliation status)
  players: 1,
  round_order: 1,
};

const signer = await generateKeyPair('RS256');
const jwk = { ...await exportJWK(signer.publicKey), kid: 'cf-6f-k1', alg: 'RS256', use: 'sig' };

function pct(values, p) {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  return Number(s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)].toFixed(2));
}

function makeAnswers(keyMap, correct) {
  const out = {};
  for (let i = 1; i <= 10; i++) out[i] = i <= correct ? keyMap[i] : (keyMap[i] === 'ก' ? 'ข' : 'ก');
  return out;
}

// Mirrors the exact 8 realistic `PUT /progress` stages observed live after Phase 6B (`revision = 8`):
// 0->1 pre, 1->2 before, 2->3 lessons, 3->4 case-01 done, 4->5 case-02 done, 5->6 post, 6->7 after, 7->8 survey->results
function buildStageSnapshot(n, rev) {
  const preCorrect = 4 + (n % 5);
  const postCorrect = Math.min(10, preCorrect + 2);
  const roundId = `round-6f-${String(n).padStart(3, '0')}`;
  const base = {
    version: 'final-1',
    instrumentVersions: { knowledge: 'final-1', confidence: 'rev-2', satisfaction: '1' },
    createdAt: '2026-12-24T08:00:00.000Z',
    cursor: 0,
    reviewed: rev >= 2 ? [1, 2, 3, 4, 5, 6] : [],
    selectedLesson: rev >= 2 ? 6 : 1,
    preAnswers: makeAnswers(KNOWLEDGE_ANSWER_KEYS['final-1'].pre, preCorrect),
    preScore: preCorrect,
    postAnswers: rev >= 5 ? makeAnswers(KNOWLEDGE_ANSWER_KEYS['final-1'].post, postCorrect) : {},
    ...(rev >= 5 ? { postScore: postCorrect } : {}),
    confidenceBefore: rev >= 1 ? Object.fromEntries(Array.from({ length: 17 }, (_, i) => [i + 1, 5])) : {},
    ...(rev >= 6 ? { confidenceAfter: Object.fromEntries(Array.from({ length: 17 }, (_, i) => [i + 1, 8])) } : {}),
    ...(rev >= 7 ? {
      surveyScores: Object.fromEntries(Array.from({ length: 10 }, (_, i) => ['q' + (i + 1), 5])),
      completedAt: '2026-12-24T08:25:00.000Z',
    } : {}),
    totalTimeSeconds: (rev + 1) * 90,
    cases: rev >= 4
      ? [
          { caseId: 'case-01', attempts: 15, mistakes: 3, hints: 0, durationMs: 42000, score: 91, completedAt: '2026-12-24T08:12:00.000Z' },
          { caseId: 'case-02', attempts: 15, mistakes: 3, hints: 0, durationMs: 55000, score: 91, completedAt: '2026-12-24T08:18:00.000Z' },
        ]
      : rev >= 3
        ? [{ caseId: 'case-01', attempts: 15, mistakes: 3, hints: 0, durationMs: 42000, score: 91, completedAt: '2026-12-24T08:12:00.000Z' }]
        : [],
  };
  const stepByRev = ['before', 'lessons', 'cases', 'cases', 'post', 'after', 'survey', 'results'];
  const sentByRev = [
    ['pre'],
    ['pre', 'before'],
    ['pre', 'before', 'lessons'],
    ['pre', 'before', 'lessons'],
    ['pre', 'before', 'lessons', 'report'],
    ['pre', 'before', 'lessons', 'report', 'post'],
    ['pre', 'before', 'lessons', 'report', 'post', 'after'],
    ['pre', 'before', 'lessons', 'report', 'post', 'after', 'survey'],
  ];
  return { roundId, revision: rev, data: { ...base, step: stepByRev[rev], sent: sentByRev[rev] } };
}

// 30 realistic gameplay events across Case 1 (15) and Case 2 (15) sent in 4 batches (eventDelayMs = 10s).
// In `worst_case_replay` mode, adds a second full replay attempt (`try-2`) for both cases (60 events total).
function buildEventBatches(n, includeReplay = false) {
  const roundId = `round-6f-${String(n).padStart(3, '0')}`;
  const t0 = 1800000000000 + n * 200_000;
  const makeAttempt = (attemptId, offsetMs, mistakeStep) => {
    const out = [];
    for (let i = 0; i < 30; i++) {
      const isCase2 = i >= 15;
      const isMistake = i % mistakeStep === 0;
      out.push({
        eventId: `p${n}-${attemptId}-e${String(i).padStart(2, '0')}`,
        roundId,
        attemptId,
        caseId: isCase2 ? 'case-02' : 'case-01',
        stageId: isCase2 ? 'EMERGENCY_TREATMENT' : 'ASSESSMENT',
        kind: isMistake ? 'wrong_target' : 'step_success',
        ...(isMistake ? { reason: 'wrong_target' } : {}),
        itemId: isCase2 ? 'oxygen_mask' : 'stethoscope',
        targetId: isMistake ? 'head' : 'chest',
        atMs: t0 + offsetMs + i * 2500,
      });
    }
    return [out.slice(0, 8), out.slice(8, 15), out.slice(15, 23), out.slice(23, 30)];
  };
  const first = makeAttempt('try-1', 0, 5); // 3 mistakes per case -> 6 mistakes total
  if (!includeReplay) return first;
  const replay = makeAttempt('try-2', 90_000, 15); // 1 mistake per case -> 2 mistakes in try-2 (8 total)
  return [...first, ...replay];
}

async function runScenario(concurrency, mode) {
  const dir = mkdtempSync(join(tmpdir(), `cardiosim-6f-${mode}-${concurrency}-`));
  const dbPath = join(dir, 'd1.sqlite');
  const d1 = createLocalD1Database(dbPath);
  const store = createD1Store(d1);

  // Wrap d1.prepare to track index-adjusted D1 billing writes per table alongside raw SQLite writes
  let indexAdjustedWrites = 0;
  const origPrepare = d1.prepare.bind(d1);
  const estimateSqlIndexWrites = (sql, changes) => {
    if (!changes) return 0;
    const upper = sql.trimStart().toUpperCase();
    for (const [table, mult] of Object.entries(D1_INDEX_WRITE_MULTIPLIER)) {
      if (upper.includes(table.toUpperCase())) return changes * mult;
    }
    return changes;
  };
  const wrapStmt = (sql, stmtObj) => ({
    bind(...params) {
      const bound = stmtObj.bind(...params);
      const wrapRun = (fn) => async () => {
        const res = await fn();
        const ch = res?.meta?.changes ?? (res?.meta?.rows_written ?? 0);
        indexAdjustedWrites += estimateSqlIndexWrites(sql, ch);
        return res;
      };
      return {
        ...bound,
        __sql: sql,
        run: wrapRun(bound.run.bind(bound)),
        first: async () => {
          const row = await bound.first();
          const upper = sql.trimStart().toUpperCase();
          if (row && (upper.startsWith('INSERT') || upper.startsWith('UPDATE') || upper.startsWith('DELETE'))) {
            indexAdjustedWrites += estimateSqlIndexWrites(sql, 1);
          }
          return row;
        },
        all: bound.all.bind(bound),
      };
    },
  });
  d1.prepare = (sql) => wrapStmt(sql, origPrepare(sql));
  const origBatch = d1.batch.bind(d1);
  d1.batch = async (stmts) => {
    const results = await origBatch(stmts);
    for (let i = 0; i < results.length; i++) {
      const ch = results[i]?.meta?.changes ?? 0;
      if (ch && stmts[i]?.__sql) indexAdjustedWrites += estimateSqlIndexWrites(stmts[i].__sql, ch);
    }
    return results;
  };

  const pendingCodes = new Map();
  let codeSeq = 0;
  const fetcher = async (url, init = {}) => {
    const target = String(url);
    if (target.includes('googleapis.com/oauth2/v3/certs')) {
      return new Response(JSON.stringify({ keys: [jwk] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (target.includes('oauth2.googleapis.com/token')) {
      const body = new URLSearchParams(String(init.body ?? ''));
      const entry = pendingCodes.get(body.get('code'));
      pendingCodes.delete(body.get('code'));
      const idToken = await new SignJWT({
        email: entry.email,
        email_verified: true,
        nonce: entry.nonce,
        ...(entry.hd ? { hd: entry.hd } : {}),
      }).setProtectedHeader({ alg: 'RS256', kid: jwk.kid })
        .setIssuer('https://accounts.google.com')
        .setAudience(CLIENT_ID)
        .setSubject(entry.sub)
        .setIssuedAt()
        .setExpirationTime('10m')
        .sign(signer.privateKey);
      return new Response(JSON.stringify({ id_token: idToken }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    throw new Error('Unexpected fetch in local benchmark: ' + target);
  };

  const app = createCloudflareApp({
    store,
    env: {
      CARDIOSIM_ENABLE_REAL_ACCOUNTS: '1',
      CARDIOSIM_ORIGIN: ORIGIN,
      CARDIOSIM_GOOGLE_CLIENT_ID: CLIENT_ID,
      CARDIOSIM_GOOGLE_CLIENT_SECRET: CLIENT_SECRET,
      CARDIOSIM_AUDIT_KEY: AUDIT_KEY,
      CARDIOSIM_COOKIE_SECRET: COOKIE_SECRET,
      CARDIOSIM_KKU_DOMAINS: 'kkumail.com',
      CARDIOSIM_ADMIN_SUBJECTS: ADMIN_SUB,
      CARDIOSIM_MAX_EXPORT_ROUNDS: '250',
    },
    fetcher,
  });

  const latencies = new Map();
  let totalFunctionReqs = 0;
  let rateLimited429 = 0;
  let serverErrors5xx = 0;
  let unexpectedConflicts = 0;

  async function call(name, path, { method = 'GET', cookie = '', headers = {}, body } = {}) {
    totalFunctionReqs++;
    const reqHeaders = new Headers({ host: new URL(ORIGIN).host, 'cf-connecting-ip': CAMPUS_IP, ...headers });
    if (cookie) reqHeaders.set('cookie', cookie);
    if (body !== undefined) {
      reqHeaders.set('content-type', 'application/json');
      reqHeaders.set('origin', ORIGIN);
    }
    const t0 = performance.now();
    const res = await app.handle(new Request(ORIGIN + API + path, {
      method,
      headers: reqHeaders,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }));
    const ms = performance.now() - t0;
    if (!latencies.has(name)) latencies.set(name, []);
    latencies.get(name).push(ms);
    if (res.status === 429) rateLimited429++;
    if (res.status >= 500) serverErrors5xx++;
    if (res.status === 409) unexpectedConflicts++;
    const raw = Buffer.from(await res.arrayBuffer());
    let json = null;
    if ((res.headers.get('content-type') ?? '').includes('json')) json = JSON.parse(raw.toString('utf8'));
    return { status: res.status, headers: res.headers, json, raw };
  }

  async function loginSynthetic(sub, email, hd) {
    const start = await call('auth_start', '/auth/google');
    assert.equal(start.status, 303);
    const loc = new URL(start.headers.get('location'));
    const flowCookie = (start.headers.get('set-cookie') ?? '').split(';')[0];
    const code = `c-${++codeSeq}`;
    pendingCodes.set(code, { sub, email, hd, nonce: loc.searchParams.get('nonce') });
    const cb = await call('auth_callback', `/auth/google/callback?code=${code}&state=${encodeURIComponent(loc.searchParams.get('state'))}`, {
      cookie: flowCookie,
    });
    assert.equal(cb.status, 303);
    const sessCookie = cb.headers.getSetCookie().find(c => c.startsWith('__Host-cardiosim='))?.split(';')[0] ?? '';
    return { id: `google:${sub}`, cookie: sessCookie };
  }

  const wallStart = performance.now();
  try {
    const admin = await loginSynthetic(ADMIN_SUB, 'admin@kkumail.com', 'kkumail.com');
    const adminHeaders = { 'x-cardiosim-owner': admin.id, 'sec-fetch-site': 'same-origin' };

    const runLearner = async (n) => {
      const isKku = n % 2 === 0;
      const sub = `660000000000000${String(n).padStart(6, '0')}`;
      const email = isKku ? `learner${n}@kkumail.com` : `learner${n}@gmail.com`;
      const user = await loginSynthetic(sub, email, isKku ? 'kkumail.com' : undefined);
      const h = { 'x-cardiosim-owner': user.id, 'sec-fetch-site': 'same-origin' };

      // 1. Session check + initial restore
      assert.equal((await call('session', '/session', { cookie: user.cookie, headers: h })).status, 200);
      assert.equal((await call('get_progress', '/progress', { cookie: user.cookie, headers: h })).status, 200);

      // 2. Stages 0..2 (pre, before, lessons)
      for (const rev of [0, 1, 2]) {
        assert.equal((await call('put_progress', '/progress', { method: 'PUT', cookie: user.cookie, headers: h, body: buildStageSnapshot(n, rev) })).status, 200);
      }

      // 3. Gameplay events (30 events in standard, 60 events with Case-01 & Case-02 replays in worst_case_replay)
      const isWorst = mode === 'worst_case_replay';
      const batches = buildEventBatches(n, isWorst);
      for (let b = 0; b < batches.length; b++) {
        assert.equal((await call('post_events', '/events', { method: 'POST', cookie: user.cookie, headers: h, body: { events: batches[b] } })).status, 200);
        if (b === 1) {
          // Simulate lost-ACK retry of batch 1 + progress rev 2 idempotent replay
          assert.equal((await call('retry_events', '/events', { method: 'POST', cookie: user.cookie, headers: h, body: { events: batches[b] } })).status, 200);
          assert.equal((await call('retry_progress', '/progress', { method: 'PUT', cookie: user.cookie, headers: h, body: buildStageSnapshot(n, 2) })).status, 200);
        }
      }

      // 4. Case 1 & 2 finish + 2-tab concurrent restore/reconnect + post/after/survey->results
      const snapForRev = (rev) => {
        const snap = buildStageSnapshot(n, rev);
        if (isWorst && rev >= 3) {
          // Latest replay attempt (`try-2`) improved to 1 mistake (score 97) per case
          snap.data.cases = snap.data.cases.map(c => ({ ...c, attempts: 15, mistakes: 1, hints: 0, score: 97 }));
        }
        return snap;
      };
      assert.equal((await call('put_progress', '/progress', { method: 'PUT', cookie: user.cookie, headers: h, body: snapForRev(3) })).status, 200);
      // Two tabs concurrently reading progress + replaying an already-accepted event batch during reconnect
      const [tab2Restore, tab2EventReplay] = await Promise.all([
        call('two_tab_restore', '/progress', { cookie: user.cookie, headers: h }),
        call('two_tab_reconnect_replay', '/events', { method: 'POST', cookie: user.cookie, headers: h, body: { events: batches[3] } }),
      ]);
      assert.equal(tab2Restore.status, 200);
      assert.equal(tab2EventReplay.status, 200);
      for (const rev of [4, 5, 6, 7]) {
        assert.equal((await call('put_progress', '/progress', { method: 'PUT', cookie: user.cookie, headers: h, body: snapForRev(rev) })).status, 200);
      }
    };

    if (mode === 'concurrent' || mode === 'worst_case_replay') {
      await Promise.all(Array.from({ length: concurrency }, (_, i) => runLearner(i + 1)));
    } else {
      // Spread across waves of 10 learners (simulating distributed usage across a school day)
      for (let start = 1; start <= concurrency; start += 10) {
        const wave = [];
        for (let i = start; i < start + 10 && i <= concurrency; i++) wave.push(runLearner(i));
        await Promise.all(wave);
      }
    }

    // Simulate realistic Admin monitoring (5 dashboard loads + 1 SPSS research XLSX export)
    for (let i = 0; i < 5; i++) {
      assert.equal((await call('admin_players', '/admin/players', { method: 'POST', cookie: admin.cookie, headers: adminHeaders, body: { limit: 25, offset: 0 } })).status, 200);
    }
    const xlsxRes = await call('admin_spss_xlsx', '/admin/players', {
      method: 'POST', cookie: admin.cookie, headers: adminHeaders, body: { format: 'research_xlsx' },
    });
    assert.equal(xlsxRes.status, 200);

    // Snapshot workload D1 metrics BEFORE running the post-test integrity audit queries
    const workloadEndMs = performance.now();
    const rawMetrics = d1.getMetrics();
    const workloadIndexAdjustedWrites = indexAdjustedWrites;
    const fileSize = p => (existsSync(p) ? statSync(p).size : 0);
    const storageKB = Number(((fileSize(dbPath) + fileSize(dbPath + '-wal')) / 1024).toFixed(1));

    // Per-player and per-round completeness audit (every single learner 1..concurrency)
    const isWorst = mode === 'worst_case_replay';
    const expectedEventsPerLearner = isWorst ? 60 : 30;
    const expectedMistakesPerLearner = isWorst ? 8 : 6;
    const overview = await store.players({ limit: concurrency });
    assert.equal(overview.total, concurrency, 'Missing players');
    assert.equal(overview.totals.roundCount, concurrency, 'Missing or duplicate rounds');
    assert.equal(overview.totals.eventCount, concurrency * expectedEventsPerLearner, 'Missing or duplicate gameplay events');
    assert.equal(overview.totals.mistakeCount, concurrency * expectedMistakesPerLearner, 'Mistake count mismatch');
    let perPlayerVerified = 0;
    let verifiedCases = 0;
    for (let n = 1; n <= concurrency; n++) {
      const sub = `660000000000000${String(n).padStart(6, '0')}`;
      const pid = `google:${sub}`;
      const expectedRoundId = `round-6f-${String(n).padStart(3, '0')}`;
      const page = await store.roundPage(pid, null, 10);
      assert.equal(page.rounds.length, 1, `Player ${pid} must have exactly 1 round`);
      assert.equal(page.rounds[0].roundId, expectedRoundId);
      assert.equal(page.rounds[0].revision, 8, `Player ${pid} round must reach revision 8`);
      assert.equal(page.rounds[0].data.step, 'results');
      assert.equal(page.rounds[0].data.cases.length, 2, `Player ${pid} must have both cases saved`);
      const detail = await store.player({ playerId: pid, eventLimit: 100 });
      assert.ok(detail?.player, `Missing player detail for ${pid}`);
      assert.equal(detail.player.events.length, expectedEventsPerLearner, `Player ${pid} event count mismatch`);
      assert.equal(detail.player.events.filter(e => e.kind === 'wrong_target').length, expectedMistakesPerLearner);
      assert.equal(detail.player.caseVerifications.length, 2);
      for (const v of detail.player.caseVerifications) {
        assert.equal(v.status, 'VERIFIED', `Expected VERIFIED for ${pid} ${v.caseId}, got ${v.status}: ${JSON.stringify(v.reasons)}`);
        verifiedCases++;
      }
      perPlayerVerified++;
    }
    assert.equal(perPlayerVerified, concurrency);
    assert.equal(verifiedCases, concurrency * 2);
    assert.equal(rateLimited429, 0);
    assert.equal(serverErrors5xx, 0);
    assert.equal(unexpectedConflicts, 0);

    // Add estimated HTML entry function calls (/ + /game.html × 2 cases = 3 per learner)
    const htmlFunctionReqs = concurrency * 3;
    const totalWorkerReqsInclHtml = totalFunctionReqs + htmlFunctionReqs;

    return {
      concurrency,
      mode,
      wallMs: Number((workloadEndMs - wallStart).toFixed(1)),
      verifiedTotals: {
        players: overview.total,
        perPlayerAndPerRoundAudited: perPlayerVerified,
        rounds: overview.totals.roundCount,
        events: overview.totals.eventCount,
        mistakes: overview.totals.mistakeCount,
        rateLimited429,
        serverErrors5xx,
        unexpectedConflicts,
      },
      functionsRequests: {
        apiRequestsMeasured: totalFunctionReqs,
        estimatedHtmlFunctionReqs: htmlFunctionReqs,
        totalWorkerRequests: totalWorkerReqsInclHtml,
        perLearnerAvg: Number((totalWorkerReqsInclHtml / concurrency).toFixed(1)),
        freeDailyPct: Number(((totalWorkerReqsInclHtml / CF_FREE.workerRequestsPerDay) * 100).toFixed(2)),
        within70PctTarget: (totalWorkerReqsInclHtml / CF_FREE.workerRequestsPerDay) * 100 <= CF_FREE.internalTargetPct,
      },
      d1MeasuredRawSqlite: {
        queries: rawMetrics.queries,
        rowsRead: rawMetrics.rowsRead,
        rowsWrittenRaw: rawMetrics.rowsWritten,
        storageKB,
      },
      d1IndexAdjustedEstimate: {
        rowsWrittenEst: workloadIndexAdjustedWrites,
        perLearnerWritesEst: Number((workloadIndexAdjustedWrites / concurrency).toFixed(1)),
        rowsReadDailyPct: Number(((rawMetrics.rowsRead / CF_FREE.d1RowsReadPerDay) * 100).toFixed(2)),
        rowsWrittenDailyPct: Number(((workloadIndexAdjustedWrites / CF_FREE.d1RowsWrittenPerDay) * 100).toFixed(2)),
        storage500MbPct: Number((((storageKB / 1024) / CF_FREE.d1StoragePerDbMB) * 100).toFixed(3)),
        within70PctTarget:
          (rawMetrics.rowsRead / CF_FREE.d1RowsReadPerDay) * 100 <= CF_FREE.internalTargetPct &&
          (workloadIndexAdjustedWrites / CF_FREE.d1RowsWrittenPerDay) * 100 <= CF_FREE.internalTargetPct,
      },
      latenciesMs: Object.fromEntries(
        [...latencies.entries()].map(([k, arr]) => [k, { count: arr.length, p50: pct(arr, 50), p95: pct(arr, 95), p99: pct(arr, 99) }]),
      ),
    };
  } finally {
    d1.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

const results = [
  await runScenario(10, 'concurrent'),
  await runScenario(50, 'concurrent'),
  await runScenario(100, 'spread'),
  await runScenario(100, 'concurrent'),
  await runScenario(100, 'worst_case_replay'),
];

console.log(JSON.stringify({
  ok: true,
  note: 'Local synthetic Miniflare/SQLite D1 emulator only. Live Cloudflare edge latency and multi-isolate concurrency must be evaluated separately.',
  quotas: CF_FREE,
  indexMultipliersUsed: D1_INDEX_WRITE_MULTIPLIER,
  results,
}, null, 2));
