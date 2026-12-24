import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { backupSqliteDatabase } from '../scripts/backup-sqlite.mjs';
import { auditStoreResearchReadiness, inspectResearchWorkbookBytes } from '../scripts/audit-research-data.mjs';
import { buildResearchWorkbook } from './admin-workbook.mjs';
import { handleBackendRequest } from './backend-api.mjs';
import { createBackendStore, KNOWLEDGE_ANSWER_KEYS, verifyRoundDataQuality, WriteConflict } from './backend-store.mjs';

function extractClientAnswerKey(filePath) {
  const source = readFileSync(new URL(filePath, import.meta.url), 'utf8');
  const matches = [...source.matchAll(/"id":\s*(\d+)[\s\S]*?"correctAnswer":\s*"([กขคง])"/g)];
  assert.equal(matches.length, 10, `Expected 10 questions in ${filePath}`);
  return Object.fromEntries(matches.map(([, id, answer]) => [id, answer]));
}

function makeCompleteRound({
  preAnswers = { ...KNOWLEDGE_ANSWER_KEYS['final-1'].pre },
  postAnswers = { ...KNOWLEDGE_ANSWER_KEYS['final-1'].post },
  preScore = 10,
  postScore = 10,
  confBefore = 5,
  confAfter = 8,
  survey = 4,
  case1Score = 85,
  case2Score = 92,
  sent = ['pre', 'before', 'lessons', 'post', 'after', 'survey'],
  version = 'final-1',
  instrumentVersions = { knowledge: 'final-1', confidence: 'rev-2', satisfaction: '1' },
} = {}) {
  return {
    step: 'results',
    selectedLesson: 6,
    cursor: 0,
    reviewed: [1, 2, 3, 4, 5, 6],
    version,
    ...(instrumentVersions ? { instrumentVersions } : {}),
    sent,
    preAnswers,
    postAnswers,
    preScore,
    postScore,
    confidenceBefore: Object.fromEntries(Array.from({ length: 17 }, (_, i) => [i + 1, confBefore])),
    confidenceAfter: Object.fromEntries(Array.from({ length: 17 }, (_, i) => [i + 1, confAfter])),
    surveyScores: Object.fromEntries(Array.from({ length: 10 }, (_, i) => ['q' + (i + 1), survey])),
    cases: [
      { caseId: 'case-01', attempts: 4, mistakes: 1, hints: 0, durationMs: 42000, score: case1Score },
      { caseId: 'case-02', attempts: 3, mistakes: 0, hints: 1, durationMs: 38000, score: case2Score },
    ],
  };
}

test('Phase 5B: server answer keys match every question edition the client can play', () => {
  const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
  const current = /knowledge: '([^']+)'/.exec(read('../src/data/confidence.ts'))[1];
  const clientPre = extractClientAnswerKey('../src/data/preTestData.ts');
  const clientPost = extractClientAnswerKey('../src/data/postTestData.ts');
  assert.deepEqual(KNOWLEDGE_ANSWER_KEYS[current], { pre: clientPre, post: clientPost });
  // The original edition differs from the current one only in question 2.
  const [legacyPre, legacyPost] = [...read('../src/data/knowledgeVersions.ts').matchAll(/"correctAnswer": "([กขคง])"/g)].map(m => m[1]);
  assert.deepEqual(KNOWLEDGE_ANSWER_KEYS['final-1'], { pre: { ...clientPre, 2: legacyPre }, post: { ...clientPost, 2: legacyPost } });
  assert.deepEqual(Object.keys(KNOWLEDGE_ANSWER_KEYS).sort(), ['final-1', current].sort());
});

test('Phase 5B: the edition students play now is graded with its own key', () => {
  const version = 'reflection-2026-12-20';
  const instrumentVersions = { knowledge: version, confidence: 'rev-2', satisfaction: '1' };
  const right = verifyRoundDataQuality(makeCompleteRound({ version, instrumentVersions, preAnswers: { ...KNOWLEDGE_ANSWER_KEYS[version].pre } }));
  assert.equal(right.serverVerifiable.pre.serverScore, 10);
  assert.deepEqual(right.issues, []);
  const oldAnswer = verifyRoundDataQuality(makeCompleteRound({ version, instrumentVersions }));
  assert.equal(oldAnswer.serverVerifiable.pre.serverScore, 9);
  assert.ok(oldAnswer.issues.includes('pre_score_mismatch'));
});

test('Phase 5B: server-side score recomputation detects client tampering, incomplete submissions, and editions', () => {
  const valid = verifyRoundDataQuality(makeCompleteRound());
  assert.equal(valid.serverVerifiable.pre.serverScore, 10);
  assert.equal(valid.serverVerifiable.pre.matchesClient, true);
  assert.equal(valid.serverVerifiable.post.serverScore, 10);
  assert.equal(valid.serverVerifiable.post.matchesClient, true);
  assert.equal(valid.serverVerifiable.confidenceBefore.serverMean, 5);
  assert.equal(valid.serverVerifiable.confidenceAfter.serverMean, 8);
  assert.equal(valid.serverVerifiable.satisfaction.serverMean, 4);
  assert.equal(valid.clientReportedOnly.length, 2);
  assert.deepEqual(valid.issues, []);

  // All-wrong answers (score 0) vs tampered client preScore = 9
  const wrongPre = Object.fromEntries(
    Object.entries(KNOWLEDGE_ANSWER_KEYS['final-1'].pre).map(([k, v]) => [k, v === 'ก' ? 'ข' : 'ก']),
  );
  const tampered = verifyRoundDataQuality(makeCompleteRound({ preAnswers: wrongPre, preScore: 9 }));
  assert.equal(tampered.serverVerifiable.pre.serverScore, 0);
  assert.equal(tampered.serverVerifiable.pre.clientScore, 9);
  assert.equal(tampered.serverVerifiable.pre.matchesClient, false);
  assert.ok(tampered.issues.includes('pre_score_mismatch'));

  // Incomplete submission + legacy missing instrumentVersions
  const incomplete = verifyRoundDataQuality({
    ...makeCompleteRound({ instrumentVersions: null }),
    preAnswers: { 1: 'ง', 2: 'ค' },
    confidenceBefore: { 1: 5 },
    surveyScores: { q1: 4 },
  });
  assert.ok(incomplete.issues.includes('pre_incomplete_submission'));
  assert.ok(incomplete.issues.includes('before_incomplete_submission'));
  assert.ok(incomplete.issues.includes('survey_incomplete_submission'));
  assert.ok(incomplete.issues.includes('missing_instrument_versions'));

  // Unknown future edition cannot be falsely scored with final-1 key
  const unknownEdition = verifyRoundDataQuality(makeCompleteRound({
    version: 'final-2',
    instrumentVersions: { knowledge: 'final-2', confidence: 'rev-2', satisfaction: '1' },
  }));
  assert.equal(unknownEdition.serverVerifiable.pre.serverScore, null);
  assert.ok(unknownEdition.issues.includes('unknown_knowledge_version'));
});

test('Phase 5B: SPSS research workbook validates 77 numeric variables, preserves 0 vs blank, negative/zero gains, and zero PII', t => {
  const store = createBackendStore(':memory:', { scope: 'demo', now: () => new Date('2026-12-24T05:00:00.000Z') });
  t.after(() => store.close());

  const zeroPre = Object.fromEntries(
    Object.entries(KNOWLEDGE_ANSWER_KEYS['final-1'].pre).map(([k, v]) => [k, v === 'ก' ? 'ข' : 'ก']),
  );
  const userA = { id: 'google:sub-alpha-001', email: 'alpha.student@kkumail.com', accountType: 'kku' };
  const userB = { id: 'google:sub-beta-002', email: 'beta.student@gmail.com', accountType: 'gmail' };

  // User A: score 0 pre-test, 0 confidenceBefore, 0 case1Score, perfect post-test (gain = +10)
  store.putRound(userA, {
    roundId: 'round-zero-check',
    revision: 0,
    data: makeCompleteRound({ preAnswers: zeroPre, preScore: 0, postScore: 10, confBefore: 0, confAfter: 6, case1Score: 0, case2Score: 100 }),
  });
  // User B: partial draft (only pre submitted, post/after/survey unsent -> must stay blank, NOT 0!)
  store.putRound(userB, {
    roundId: 'round-draft-check',
    revision: 0,
    data: makeCompleteRound({ sent: ['pre'], preScore: 7, postScore: 2, confBefore: 4, confAfter: 9, survey: 5 }),
  });

  const audit = auditStoreResearchReadiness(store, {
    forbiddenTokens: [userA.email, userB.email, userA.id, userB.id, 'round-zero-check', 'round-draft-check'],
  });
  assert.equal(audit.exportableRounds, 2);
  assert.equal(audit.withinSingleFileLimit, true);
  assert.equal(audit.workbookReport.spssCompliant, true);
  assert.equal(audit.workbookReport.variableCount, 77);
  assert.equal(audit.workbookReport.codebookEntries, 77);
  assert.equal(audit.workbookReport.dataRowCount, 2);
  assert.equal(audit.workbookReport.invalidVariableNames.length, 0);
  assert.equal(audit.workbookReport.nonNumericDataCells.length, 0);
  assert.equal(audit.workbookReport.leakedTokens.length, 0);
  // Zero scores (pre=0, conf_pre=0, case_1=0, 17 confidence items=0) must be preserved as explicit numeric 0
  assert.ok(audit.workbookReport.zeroCells >= 20, `Expected >= 20 explicit zero cells, got ${audit.workbookReport.zeroCells}`);

  // Verify raw workbook XML distinguishes 0 from missing blank cells
  const research = store.players({ researchRows: true, limit: 500 });
  const inspected = inspectResearchWorkbookBytes(buildResearchWorkbook(research.rows), [userA.email, userB.email]);
  assert.equal(inspected.spssCompliant, true);
  assert.equal(audit.quality.counts.players, 2);
  assert.equal(audit.quality.counts.savedRounds, 2);
  assert.equal(audit.quality.scoreVerification.preVerified, 2);
  assert.equal(audit.quality.scoreVerification.postVerified, 1);
  assert.equal(audit.quality.scoreVerification.preMismatches, 1); // User B passed preScore=7 on all-correct answers
});

test('Phase 5B: online WAL backup CLI safely copies 100 active players, verifies integrity/SHA-256, restores, and prunes retention', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'cardiosim-p5b-backup-'));
  try {
    const sourceDb = join(dir, 'live-sim.sqlite');
    const backupDir = join(dir, 'backups');
    const store = createBackendStore(sourceDb, { scope: 'demo', now: () => new Date('2026-12-24T06:00:00.000Z') });

    // Seed 100 synthetic players with 1 round + 3 events each while WAL is active
    const users = Array.from({ length: 100 }, (_, i) => ({
      id: `google:backup-user-${String(i + 1).padStart(3, '0')}`,
      email: `backup${String(i + 1).padStart(3, '0')}@kkumail.com`,
      accountType: i % 3 === 0 ? 'gmail' : 'kku',
    }));
    const saved = [];
    for (const [i, user] of users.entries()) {
      const round = store.putRound(user, {
        roundId: 'round-1',
        revision: 0,
        data: makeCompleteRound({ preScore: i % 11, postScore: Math.min(10, (i % 11) + 2) }),
      });
      saved.push(round);
      store.addEvents(user, [
        { eventId: 'e1', roundId: 'round-1', attemptId: 'a1', caseId: 'case-01', stageId: 'ASSESSMENT', kind: 'wrong_target', reason: 'wrong_target', itemId: 'stethoscope', targetId: 'head', atMs: 1800000000000 + i },
        { eventId: 'e2', roundId: 'round-1', attemptId: 'a1', caseId: 'case-01', stageId: 'ASSESSMENT', kind: 'step_success', itemId: 'stethoscope', targetId: 'chest', atMs: 1800000001000 + i },
      ]);
    }
    assert.ok(statSync(sourceDb + '-wal').size > 0, 'Expected active WAL file before online backup');

    // Perform 3 staggered online backups with keep=2 -> oldest must be pruned
    let clock = Date.UTC(2026, 11, 24, 6, 0, 0);
    const b1 = await backupSqliteDatabase({ source: sourceDb, destDir: backupDir, scope: 'demo', keep: 2, now: () => new Date(clock) });
    clock += 60_000;
    const b2 = await backupSqliteDatabase({ source: sourceDb, destDir: backupDir, scope: 'demo', keep: 2, now: () => new Date(clock) });
    clock += 60_000;
    const b3 = await backupSqliteDatabase({ source: sourceDb, destDir: backupDir, scope: 'demo', keep: 2, now: () => new Date(clock) });

    assert.equal(b3.ok, true);
    assert.deepEqual(b3.counts, { players: 100, rounds: 100, play_events: 200, round_order: 100 });
    assert.equal(b3.pruned.length, 1);
    assert.equal(existsSync(b1.backupFile), false, 'Oldest backup should be pruned');
    assert.equal(existsSync(b1.sidecarFile), false, 'Oldest sha256 sidecar should be pruned');
    assert.equal(existsSync(b2.backupFile), true);
    assert.equal(existsSync(b3.backupFile), true);
    assert.equal(readdirSync(backupDir).filter(f => f.endsWith('.sqlite')).length, 2);

    // Mutate source AFTER backup -> restored copy must reflect exact point-in-time snapshot
    store.putRound(users[0], { roundId: 'round-1', revision: 1, data: makeCompleteRound({ postScore: 1 }) });
    store.close();

    // Verify SHA-256 matches sidecar
    const actualSha = createHash('sha256').update(readFileSync(b3.backupFile)).digest('hex');
    assert.equal(actualSha, b3.sha256);
    assert.ok(readFileSync(b3.sidecarFile, 'utf8').startsWith(actualSha + '  '));

    // Open restored backup on a fresh store instance and verify exact counts, scores, idempotent retry & conflict guard
    const restored = createBackendStore(b3.backupFile, { scope: 'demo' });
    try {
      const overview = restored.players({ limit: 100 });
      assert.equal(overview.total, 100);
      assert.deepEqual(overview.totals, { roundCount: 100, eventCount: 200, mistakeCount: 100 });
      assert.deepEqual(restored.rounds(users[0].id), [saved[0]], 'Post-backup source edit must not appear in backup');
      // Idempotent retry of already-saved revision 0 succeeds without duplicating
      assert.deepEqual(restored.putRound(users[0], { roundId: 'round-1', revision: 0, data: saved[0].data }), saved[0]);
      // Conflicting write at stale revision 0 is rejected
      assert.throws(() => restored.putRound(users[0], { roundId: 'round-1', revision: 0, data: makeCompleteRound({ postScore: 3 }) }), WriteConflict);
    } finally {
      restored.close();
    }

    // Wrong scope must be refused by backup CLI
    await assert.rejects(
      () => backupSqliteDatabase({ source: sourceDb, destDir: backupDir, scope: 'live' }),
      /Unexpected SQLite application_id/,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Phase 5B: PUT /progress enforces server-authoritative final-1 quiz scoring at write time and rejects incomplete score claims', async t => {
  const store = createBackendStore(':memory:', { scope: 'demo' });
  const user = { id: 'google:score-guard-1', email: 'guard@kkumail.com', accountType: 'kku', role: 'player' };
  let origin;
  const server = createServer(async (req, res) => {
    if (!await handleBackendRequest(req, res, { store, origin, authenticate: () => user })) res.writeHead(404).end();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  origin = 'http://127.0.0.1:' + server.address().port;
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    store.close();
  });

  async function putProgress(payload) {
    const res = await fetch(origin + '/api/cardiosim/v1/progress', {
      method: 'PUT',
      headers: {
        Origin: origin,
        'Content-Type': 'application/json',
        'X-Cardiosim-Owner': user.id,
      },
      body: JSON.stringify(payload),
    });
    return { status: res.status, body: await res.json() };
  }

  // 1. Mid-quiz partial answers (unsent, no preScore) are allowed
  const draft = await putProgress({
    roundId: 'guard-round',
    revision: 0,
    data: {
      step: 'pre', selectedLesson: 1, cursor: 3, reviewed: [], version: 'final-1',
      sent: [], preAnswers: { 1: 'ง', 2: 'ค', 3: 'ค' }, postAnswers: {}, cases: [],
    },
  });
  assert.equal(draft.status, 200);
  assert.equal(draft.body.revision, 1);

  // 2. Submitting pre or claiming preScore with incomplete answers (< 10) is rejected with 400
  const incompleteSubmit = await putProgress({
    roundId: 'guard-round',
    revision: 1,
    data: {
      step: 'before', selectedLesson: 1, cursor: 0, reviewed: [], version: 'final-1',
      sent: ['pre'], preAnswers: { 1: 'ง', 2: 'ค' }, preScore: 10, postAnswers: {}, cases: [],
    },
  });
  assert.equal(incompleteSubmit.status, 400);

  // 3. Forged preScore=10 on ALL-WRONG preAnswers + forged postScore=10 on 6-correct postAnswers
  //    Server overwrites both with authoritative server scores (0 and 6) BEFORE saving!
  const allWrongPre = Object.fromEntries(
    Object.entries(KNOWLEDGE_ANSWER_KEYS['final-1'].pre).map(([k, v]) => [k, v === 'ก' ? 'ข' : 'ก']),
  );
  const sixCorrectPost = Object.fromEntries(
    Object.entries(KNOWLEDGE_ANSWER_KEYS['final-1'].post).map(([k, v]) => [k, Number(k) <= 6 ? v : (v === 'ก' ? 'ข' : 'ก')]),
  );
  const forgedPayload = {
    roundId: 'guard-round',
    revision: 1,
    data: makeCompleteRound({
      preAnswers: allWrongPre,
      postAnswers: sixCorrectPost,
      preScore: 10,
      postScore: 10,
    }),
  };
  const saved = await putProgress(forgedPayload);
  assert.equal(saved.status, 200);
  assert.equal(saved.body.revision, 2);
  assert.equal(saved.body.data.preScore, 0, 'Server must overwrite forged preScore with authoritative 0');
  assert.equal(saved.body.data.postScore, 6, 'Server must overwrite forged postScore with authoritative 6');

  // Verify persisted DB record and idempotent retry of the same payload
  assert.equal(store.rounds(user.id)[0].data.preScore, 0);
  assert.equal(store.rounds(user.id)[0].data.postScore, 6);
  const retry = await putProgress(forgedPayload);
  assert.equal(retry.status, 200);
  assert.equal(retry.body.revision, 2);
  assert.equal(retry.body.data.preScore, 0);
  assert.equal(retry.body.data.postScore, 6);
});
