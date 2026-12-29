import test from 'node:test';
import assert from 'node:assert/strict';
import { createD1Store } from '../cloudflare/d1-store.mjs';
import { createLocalD1Database } from '../cloudflare/local-d1-adapter.mjs';
import { createBackendStore } from './backend-store.mjs';
import { certificateEligible, certificateStore, validCertificateRequest } from '../cloudflare/certificates.mjs';
import { readFileSync } from 'node:fs';
import { KNOWLEDGE_ANSWER_KEYS } from '../cloudflare/validation.mjs';

const user = { id: 'google:synthetic-a', email: 'synthetic-a@example.test', accountType: 'gmail', role: 'player' };
const other = { ...user, id: 'google:synthetic-b', email: 'synthetic-b@example.test' };
const issuedAt = '2026-12-29T05:00:00.000Z';
function data() {
  return { step: 'results', cursor: 0, reviewed: [1,2,3,4,5,6], selectedLesson: 6, version: 'final-1',
    sent: ['pre','post','before','after','survey'],
    preAnswers: { ...KNOWLEDGE_ANSWER_KEYS['final-1'].pre }, postAnswers: { ...KNOWLEDGE_ANSWER_KEYS['final-1'].post },
    confidenceBefore: Object.fromEntries(Array.from({ length: 17 }, (_, i) => [i + 1, 0])),
    confidenceAfter: Object.fromEntries(Array.from({ length: 17 }, (_, i) => [i + 1, 8])),
    surveyScores: Object.fromEntries(Array.from({ length: 10 }, (_, i) => ['q' + (i + 1), 5])),
    cases: ['case-01','case-02'].map(caseId => ({ caseId, attempts: 1, mistakes: 0, hints: 0, durationMs: 6000, score: 100, completedAt: issuedAt })) };
}
const events = roundId => ['case-01','case-02'].map((caseId, i) => ({ eventId: roundId + '-e' + i, roundId, caseId,
  stageId: 'ASSESSMENT', kind: 'step_success', atMs: 1000 + i }));

for (const kind of ['D1', 'Node']) test(`${kind}: account certificates isolate owner/round, first writer wins, dates lock and old records survive`, async t => {
  let clock = issuedAt;
  const db = kind === 'D1' ? createLocalD1Database() : null;
  const store = db ? createD1Store(db, { now: () => new Date(clock) }) : createBackendStore(':memory:', { now: () => new Date(clock) });
  t.after(() => db ? db.close() : store.close());
  const first = data();
  await store.putRound(user, { roundId: 'r1', revision: 0, data: first });
  assert.equal(await store.issueCertificate(user, { roundId: 'r1', name: 'First' }), null, 'no server case evidence');
  await store.addEvents(user, events('r1'));
  assert.equal(await store.issueCertificate(other, { roundId: 'r1', name: 'Other' }), null);
  assert.equal(await store.issueCertificate(user, { roundId: 'missing', name: 'Other round' }), null);
  const receipts = await Promise.all(['First', 'Concurrent'].map(name => store.issueCertificate(user, { roundId: 'r1', name })));
  assert.ok(receipts[0]); assert.deepEqual(receipts[0], receipts[1]);
  assert.equal(receipts[0].email, user.email); assert.equal(receipts[0].issuedAt, issuedAt);
  clock = '2027-01-01T00:00:00.000Z';
  assert.deepEqual(await store.issueCertificate({ ...user, email: 'changed@example.test' }, { roundId: 'r1', name: 'Changed profile' }), receipts[0]);
  assert.deepEqual(await store.certificatePage(other.id, ['r1']), []);
  assert.deepEqual(await store.certificatePage(user.id, ['r1']), [receipts[0]]);
  const saved = await store.roundPage(user.id);
  assert.deepEqual(saved.rounds[0].data, first, 'historical progress not rewritten');
  await store.putRound(user, { roundId: 'old', revision: 0, data: { ...first, cases: [] } });
  assert.deepEqual(await store.certificatePage(user.id, ['old']), [], 'no fabricated legacy receipt');
});

test('eligibility rejects partial assessments, low scores, missing/contradictory events and unknown editions', () => {
  const d = data(), e = events('r');
  assert.equal(certificateEligible('r', 1, d, e), true);
  for (const bad of [ { ...d, sent: [] }, { ...d, confidenceBefore: {} }, { ...d, surveyScores: {} },
    { ...d, preAnswers: {} }, { ...d, step: 'post' }, { ...d, version: 'unknown' },
    { ...d, cases: d.cases.slice(0,1) }, { ...d, cases: d.cases.map(c => ({ ...c, score: 69 })) },
    { ...d, cases: d.cases.map(c => ({ ...c, completedAt: undefined })) } ]) {
    assert.equal(certificateEligible('r', 1, bad, e), false);
  }
  assert.equal(certificateEligible('r', 1, d, []), false);
  assert.equal(certificateEligible('r', 1, d, [...e, { caseId: 'case-01', kind: 'wrong_confirmation' }]), false);
  assert.equal(validCertificateRequest({ roundId: 'r', name: 'Name', email: 'forged@example.test' }), false);
  assert.equal(validCertificateRequest({ roundId: 'r', name: 'Name', owner: 'forged' }), false);
});

test('atomic receipt guards reject evidence changed during issuance and migration is additive/idempotent', async t => {
  const db = createLocalD1Database(); t.after(() => db.close());
  const store = createD1Store(db);
  await store.putRound(user, { roundId: 'race', revision: 0, data: data() });
  await store.addEvents(user, events('race'));
  let changeEvidence = true;
  const racing = certificateStore(async (sql, ...args) => (await db.prepare(sql).bind(...args).all()).results,
    async (sql, ...args) => {
      if (changeEvidence) {
        changeEvidence = false;
        await store.addEvents(user, [{ ...events('race')[0], eventId: 'new-mistake', kind: 'wrong_confirmation', atMs: 2000 }]);
      }
      return db.prepare(sql).bind(...args).run();
    });
  assert.equal(await racing.issueCertificate(user, { roundId: 'race', name: 'Student' }), null);
  assert.deepEqual(await store.certificatePage(user.id, ['race']), []);
  const before = await store.roundPage(user.id);
  const migration = readFileSync(new URL('../cloudflare/migrations/0005_account_certificates.sql', import.meta.url), 'utf8');
  db.rawSqlite.exec(migration); db.rawSqlite.exec(migration);
  assert.deepEqual(await store.roundPage(user.id), before);
});
