import test from 'node:test';
import assert from 'node:assert/strict';
import { createBackendStore } from './backend-store.mjs';
import { createD1Store } from '../cloudflare/d1-store.mjs';
import { createLocalD1Database } from '../cloudflare/local-d1-adapter.mjs';
import { KNOWLEDGE_ANSWER_KEYS, qualifyingAttempt, validProgress } from '../cloudflare/validation.mjs';
import { certificateStore } from '../cloudflare/certificates.mjs';
import { readFileSync } from 'node:fs';

export const proofStages = ['PATIENT_INFORMATION','ASSESSMENT','DIAGNOSIS','NURSING_INTERVENTION',
  'MEDICATION','IO_BALANCE','ABC_ASSESSMENT','ECG_PLACEMENT','ECG_FINDING','EMERGENCY_TREATMENT'];
const user = { id: 'google:earned-student', email: 'earned@example.test', accountType: 'gmail', role: 'player' };
const other = { ...user, id: 'google:other-student' };
const date = '2026-12-29T05:00:00.000Z';
export function passData() {
  const cases = ['case-01','case-02'].map(caseId => ({ caseId, durationMs: 6000, attempts: 10, mistakes: 0, hints: 0, score: 100, completedAt: date }));
  return { step: 'results', cursor: 0, reviewed: [1,2,3,4,5,6], selectedLesson: 6, version: 'final-1',
    sent: ['pre','post','before','after','survey'],
    sentAt: Object.fromEntries(['pre','post','before','after','survey'].map(s => [s,date])),
    preAnswers: { ...KNOWLEDGE_ANSWER_KEYS['final-1'].pre }, postAnswers: { ...KNOWLEDGE_ANSWER_KEYS['final-1'].post },
    confidenceBefore: Object.fromEntries(Array.from({ length: 17 }, (_, i) => [i + 1, 0])),
    confidenceAfter: Object.fromEntries(Array.from({ length: 17 }, (_, i) => [i + 1, 8])),
    surveyScores: Object.fromEntries(Array.from({ length: 10 }, (_, i) => ['q' + (i + 1), 5])), cases,
    qualifyingAttempts: cases.map(result => ({ attemptId: 'full-' + result.caseId, result })) };
}
export function passEvents(roundId) {
  return ['case-01','case-02'].flatMap(caseId => proofStages.filter(s => s !== 'EMERGENCY_TREATMENT' || caseId === 'case-01')
    .map((stageId,i) => ({ eventId: roundId + '-' + caseId + '-' + i, roundId, attemptId: 'full-' + caseId,
      caseId, stageId, kind: 'step_success', atMs: 1000 + i })));
}

for (const kind of ['D1','Node']) test(`${kind}: earned full-case pass survives lower full replay/stage retry before FIRST receipt and restores without client claims`, async t => {
  const db = kind === 'D1' ? createLocalD1Database() : null;
  const store = db ? createD1Store(db) : createBackendStore(':memory:');
  t.after(() => db ? db.close() : store.close());
  const high = passData();
  await store.putRound(user, { roundId: 'earned-round', revision: 0, data: high });
  assert.deepEqual(await store.earnedPassPage(user.id, ['earned-round']), [], 'claim alone is not a pass');
  await store.addEvents(user, passEvents('earned-round'));
  const earned = await store.earnedPassPage(user.id, ['earned-round']);
  assert.equal(earned.length, 2);
  const low = { ...high, qualifyingAttempts: undefined, cases: high.cases.map(c => c.caseId === 'case-01' ? { ...c, score: 60, mistakes: 14, attempts: 24 } : c) };
  await store.addEvents(user, [{ eventId: 'lower-full', roundId: 'earned-round', caseId: 'case-01', attemptId: 'lower-attempt', stageId: 'ASSESSMENT', kind: 'wrong_confirmation', atMs: 20000 }]);
  await store.putRound(user, { roundId: 'earned-round', revision: 1, data: low });
  await store.addEvents(user, [{ eventId: 'stage-retry', roundId: 'earned-round', caseId: 'case-01', attemptId: 'stage-only', stageId: 'IO_BALANCE', kind: 'step_success', atMs: 30000 }]);
  const fresh = await store.earnedPassPage(user.id, ['earned-round']);
  assert.equal(fresh.length, 2); assert.equal(fresh[0].result.score, 100);
  assert.equal((await store.roundPage(user.id)).rounds[0].data.cases[0].score, 60, 'latest research score stays lower');
  assert.deepEqual(await store.earnedPassPage(other.id, ['earned-round']), []);
  await store.putRound(user, { roundId: 'other-round', revision: 0, data: high });
  assert.deepEqual(await store.earnedPassPage(user.id, ['other-round']), [], 'same-owner other-round events cannot qualify');
  assert.equal(await store.issueCertificate(other, { roundId: 'earned-round', name: 'Wrong Owner' }), null);
  assert.equal(await store.issueCertificate(user, { roundId: 'other-round', name: 'Wrong Round' }), null);
  const first = await store.issueCertificate(user, { roundId: 'earned-round', name: 'Earned Student' });
  assert.ok(first); assert.equal(first.email, user.email);
  assert.deepEqual(await store.issueCertificate(user, { roundId: 'earned-round', name: 'Later Spelling' }), first);
  if (db) {
    const migration = readFileSync(new URL('../cloudflare/migrations/0006_earned_case_passes.sql',import.meta.url),'utf8');
    db.rawSqlite.exec(migration); db.rawSqlite.exec(migration);
    assert.equal((await store.earnedPassPage(user.id,['earned-round'])).length,2);
  }
});

for (const kind of ['D1','Node']) test(`${kind}: explicit stage replacement composes its original/retry ledgers without double-counting or borrowing other stages`, async t => {
  const db = kind === 'D1' ? createLocalD1Database() : null;
  const store = db ? createD1Store(db) : createBackendStore(':memory:');
  t.after(() => db ? db.close() : store.close());
  const d = passData();
  const original = passEvents('composite');
  const mistakes = Array.from({length:14},(_,i) => ({ ...original[0], eventId:'original-wrong-'+i, stageId:'IO_BALANCE', kind:'wrong_confirmation',atMs:2000+i }));
  await store.putRound(user,{ roundId:'composite',revision:0,data:{ ...d,cases:d.cases.map(c=>c.caseId==='case-01'?{...c,score:60,mistakes:14,attempts:24}:c),qualifyingAttempts:[d.qualifyingAttempts[1]] } });
  await store.addEvents(user,[...original,...mistakes,{...original[0],eventId:'retry-io',attemptId:'retry-io',stageId:'IO_BALANCE',atMs:3000}]);
  const composed = { attemptId:'retry-io',result:d.cases[0],stages:Array.from({length:7},(_,i)=>({stage:i+1,attemptId:i===4?'retry-io':'full-case-01'})) };
  await store.putRound(user,{roundId:'composite',revision:1,data:{...d,qualifyingAttempts:[composed,d.qualifyingAttempts[1]]}});
  const earned = await store.earnedPassPage(user.id,['composite']);
  assert.equal(earned.length,2,'replaced IO mistakes are not added to new IO ledger');
  assert.ok(await store.issueCertificate(user,{roundId:'composite',name:'Composite Student'}));
  const missingLane = {...composed,stages:composed.stages.map(s=>s.stage===6?{...s,attemptId:'retry-io'}:s)};
  assert.equal(qualifyingAttempt(missingLane,[...original,...mistakes]),false,'IO retry cannot attest to emergency stage');
});

test('mixed attempts, stage-only summaries, client best flags and late contradictory events never create earned proof', async t => {
  const db = createLocalD1Database(); t.after(() => db.close());
  const store = createD1Store(db);
  const high = passData();
  assert.equal(validProgress({ roundId: 'r', revision: 0, data: { ...high, qualifyingAttempts: [{ ...high.qualifyingAttempts[0], bestScore: 100 }] } }), false);
  assert.equal(validProgress({ roundId: 'r', revision: 0, data: { ...high, qualifyingAttempts: [high.qualifyingAttempts[0],high.qualifyingAttempts[0]] } }), false);
  const all = passEvents('r');
  assert.equal(qualifyingAttempt(high.qualifyingAttempts[0], all), true);
  assert.equal(qualifyingAttempt(high.qualifyingAttempts[0], all.map((e,i) => i % 2 ? { ...e, attemptId: 'mixed' } : e)), false);
  assert.equal(qualifyingAttempt(high.qualifyingAttempts[0], all.filter(e => e.stageId === 'IO_BALANCE')), false);
  await store.putRound(user, { roundId: 'r', revision: 0, data: high });
  await store.addEvents(user, all);
  let raced = false;
  const racing = certificateStore(async (sql, ...args) => (await db.prepare(sql).bind(...args).all()).results,
    async (sql, ...args) => {
      if (!raced && sql.includes('INTO earned_case_passes')) {
        raced = true;
        await store.addEvents(user, [{ ...all[0], eventId: 'late-wrong', kind: 'wrong_confirmation', atMs: 5000 }]);
      }
      return db.prepare(sql).bind(...args).run();
    });
  assert.deepEqual(await racing.earnedPassPage(user.id, ['r']), [], 'event-count guards prevent raced proof insertion');
  const checked = await store.earnedPassPage(user.id, ['r']);
  assert.equal(checked.some(p => p.result.caseId === 'case-01'), false, 'late same-attempt mistake contradicts score100');
  assert.equal(await store.issueCertificate(user, { roundId: 'r', name: 'No Grant' }), null);
});
