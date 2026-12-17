import assert from 'node:assert/strict';
import test from 'node:test';
import { createBackendStore } from './backend-store.mjs';

const primary = { id: 'fixture:kku', email: 'kku@example.invalid', accountType: 'kku' };
const another = { id: 'fixture:gmail', email: 'gmail@example.invalid', accountType: 'gmail' };
const id = n => 'round-' + String(n).padStart(3, '0');
const draft = (roundId, cursor = 0, revision = 0) => ({ roundId, revision, data: { step: 'pre', cursor } });

function fixture(t) {
  const store = createBackendStore(':memory:');
  t.after(() => store.close());
  return store;
}

test('default keyset pages deliver 128 saved rows once and only for the account', t => {
  const store = fixture(t);
  const expected = [];
  for (let n = 128; n > 0; n--) {
    const sameId = id(n);
    expected.unshift(store.putRound(primary, draft(sameId, n)));
    store.putRound(another, draft(sameId, 10_000 + n));
  }
  // Telemetry can arrive before a course snapshot. The progress listing
  // should not promote admin-only event-backed round placeholders.
  store.addEvents(primary, [{ eventId: 'fixture:one', roundId: 'no-progress-record', caseId: 'case-01',
    stageId: 'ASSESSMENT', kind: 'wrong_target', atMs: 1800000000000 }]);
  assert.equal(store.rounds(primary.id).length, 128); // existing direct fixture API unchanged
  const received = [], sizes = [], cursors = [];
  let after = null;
  do {
    const page = store.roundPage(primary.id, after);
    received.push(...page.rounds);
    sizes.push(page.rounds.length);
    cursors.push(page.nextCursor);
    after = page.nextCursor;
  } while (after !== null && cursors.length < 10);
  assert.deepEqual(sizes, [50, 50, 28]);
  assert.deepEqual(cursors, [id(50), id(100), null]);
  assert.deepEqual(received, expected);
  assert.deepEqual(store.roundPage('fixture:no-records'), { rounds: [], nextCursor: null });
});

test('editing or adding between pages never repeats IDs already emitted', t => {
  const store = fixture(t);
  for (const roundId of ['a', 'b', 'c', 'd']) store.putRound(primary, draft(roundId));
  const first = store.roundPage(primary.id, undefined, 2);
  assert.deepEqual(first.rounds.map(row => row.roundId), ['a', 'b']);
  assert.equal(first.nextCursor, 'b');
  store.putRound(primary, draft('a', 1, 1));
  store.putRound(primary, draft('aa'));
  store.putRound(primary, draft('bb'));
  store.putRound(another, draft('bc'));
  const second = store.roundPage(primary.id, first.nextCursor, 2);
  const last = store.roundPage(primary.id, second.nextCursor, 2);
  assert.deepEqual(second.rounds.map(row => row.roundId), ['bb', 'c']);
  assert.deepEqual(last.rounds.map(row => row.roundId), ['d']);
  assert.equal(last.nextCursor, null);
  assert.equal(new Set([...first.rounds, ...second.rounds, ...last.rounds].map(r => r.roundId)).size, 5);
});

test('valid exact-page endings terminate; cursors are keys, not row offsets', t => {
  const store = fixture(t);
  for (const roundId of ['R-1', 'r-2', 'r-3']) store.putRound(primary, draft(roundId));
  const page = store.roundPage(primary.id, 'P', 3);
  assert.equal(page.nextCursor, null);
  assert.deepEqual(page.rounds.map(r => r.roundId), ['R-1', 'r-2', 'r-3']);
  assert.equal(store.roundPage(primary.id, 'r-3').rounds.length, 0);
  assert.throws(() => store.roundPage(primary.id, null, 101), /Invalid progress pagination/);
  assert.throws(() => store.roundPage(primary.id, null, 0), /Invalid progress pagination/);
  assert.throws(() => store.roundPage(primary.id, ''), /Invalid progress pagination/);
});
