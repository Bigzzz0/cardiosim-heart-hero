import assert from 'node:assert/strict';
import test from 'node:test';
import { createEventJournal, EventJournalConflict } from '../../backend/eventJournal';
import type { GameplayEvent } from '../../backend/sync';

const event: GameplayEvent = {
  eventId: 'evt-1', roundId: 'round-1', caseId: 'case-01', stageId: 'ABC_ACTION',
  kind: 'wrong_target', itemId: 'abc', targetId: 'head', atMs: 1, reason: 'out_of_order',
};

test('event journal rejects noncanonical owner scopes and bad page boundaries before opening IndexedDB', async () => {
  const factory = { open() { assert.fail('invalid input must not open storage'); } } as unknown as IDBFactory;
  const journal = createEventJournal(factory);
  await assert.rejects(journal.put('demo:kku', event), TypeError);
  await assert.rejects(journal.list('user:demo:kku'), TypeError);
  await assert.rejects(journal.removeAccepted('user:', [event]), TypeError);
  await assert.rejects(journal.count(''), TypeError);
  await assert.rejects(journal.list('user:demo%3Akku', -1), TypeError);
  await assert.rejects(journal.list('user:demo%3Akku', 100, 'not an ID'), TypeError);
  assert.deepEqual(await journal.list('guest', 0), []);
});

test('event journal rejects malformed actions and ambiguous acknowledgment IDs before touching storage', async () => {
  const factory = { open() { assert.fail('invalid input must not open storage'); } } as unknown as IDBFactory;
  const journal = createEventJournal(factory);
  await assert.rejects(journal.put('guest', { ...event, itemId: 'free text' }), TypeError);
  await assert.rejects(journal.put('guest', { ...event, kind: 'step_success' }), TypeError);
  await assert.rejects(journal.removeAccepted('guest', [event, { ...event, targetId: 'chest' }]), EventJournalConflict);
});

test('event journal retries opening after a temporary storage failure', async () => {
  let opens = 0;
  const factory = { open() { opens++; throw new Error('blocked storage'); } } as unknown as IDBFactory;
  const journal = createEventJournal(factory);
  await assert.rejects(journal.put('guest', event), /blocked storage/);
  await assert.rejects(journal.count('guest'), /blocked storage/);
  assert.equal(opens, 2);
});
