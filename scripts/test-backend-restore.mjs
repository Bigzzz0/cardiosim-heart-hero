// Local rehearsal only. Never accept a database path or read server configuration.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { backup, DatabaseSync } from 'node:sqlite';
import { createBackendStore, WriteConflict } from '../server/backend-store.mjs';

if (process.argv.length !== 2) {
  console.error('Synthetic rehearsal only. Usage: node scripts/test-backend-restore.mjs (no arguments)');
  process.exit(2);
}

// Deliberately reuse round and event IDs across owners.
const users = ['kku', 'gmail'].map(accountType => ({
  id: 'demo:' + accountType, accountType, email: accountType + '@example.invalid',
}));
const roundId = 'round-one';
const rounds = [80, 90].map(score => ({
  roundId, revision: 0,
  data: { cases: [{ caseId: 'case-01', attempts: 3, mistakes: 2, hints: 0, durationMs: 13000, score }] },
}));
const events = ['head', 'head', 'chest'].map((targetId, index) => ({
  eventId: 'move-' + index, roundId, attemptId: 'try-a', caseId: 'case-01', stageId: 'ASSESSMENT',
  itemId: 'stethoscope', targetId, atMs: 1800000000000 + index,
  ...(targetId === 'head' ? { kind: 'wrong_target', reason: 'wrong_target' } : { kind: 'step_success' }),
}));

async function checkDatabase(file, copyTo) {
  const reader = new DatabaseSync(file, { readOnly: true });
  try {
    assert.equal(reader.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
    assert.deepEqual(reader.prepare('PRAGMA foreign_key_check').all(), []);
    if (copyTo) await backup(reader, copyTo);
  } finally {
    reader.close();
  }
}

process.umask(0o077);
const dir = mkdtempSync(join(tmpdir(), 'cardiosim-restore-'));
try {
  const source = join(dir, 'source.sqlite');
  const image = join(dir, 'backup.sqlite');
  const restored = join(dir, 'restored.sqlite');
  const store = createBackendStore(source);
  const saved = [], reports = [];
  try {
    // Empty the WAL before seeding so the latest committed data is in the WAL at backup time.
    const checkpoint = new DatabaseSync(source);
    try {
      assert.equal(checkpoint.prepare('PRAGMA journal_mode').get().journal_mode, 'wal');
      assert.equal(checkpoint.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get().busy, 0);
    } finally {
      checkpoint.close();
    }
    for (const [i, user] of users.entries()) {
      saved.push(store.putRound(user, rounds[i]));
      store.addEvents(user, events);
      reports.push(store.player({ playerId: user.id }));
    }
    assert.ok(statSync(source + '-wal').size > 0);
    await checkDatabase(source, image);
    // A later commit must not appear in the restored point-in-time image.
    assert.equal(store.putRound(users[0], { ...rounds[1], revision: 1 }).revision, 2);
  } finally {
    store.close();
  }

  await checkDatabase(image, restored);
  await checkDatabase(restored);

  // An older release must reject a newer backup without silently reinstalling old
  // schema objects or persisting a journal-mode change. Only alter a disposable copy.
  for (const journal of ['delete', 'wal']) {
    const futureFile = join(dir, 'future-' + journal + '.sqlite');
    await checkDatabase(image, futureFile);
    const future = new DatabaseSync(futureFile);
    try {
      assert.equal(future.prepare('PRAGMA journal_mode=' + journal).get().journal_mode, journal);
      future.exec('DROP INDEX events_timeline_idx; PRAGMA user_version=2;');
    } finally {
      future.close();
    }
    const digest = () => createHash('sha256').update(readFileSync(futureFile)).digest('hex');
    const before = digest();
    assert.throws(() => createBackendStore(futureFile), /Unsupported CardioSim database version/);
    assert.equal(digest(), before, 'Rollback attempt modified the offline newer-schema fixture: ' + journal);
  }
  for (const pass of ['restore', 'reopen']) {
    const copy = createBackendStore(restored);
    try {
      for (const [i, user] of users.entries()) {
        // Check before resending: a retry must not hide a lost row.
        assert.deepEqual(copy.rounds(user.id), [saved[i]], pass);
        assert.deepEqual(saved[i].data, rounds[i].data);
        assert.deepEqual(reports[i].totals, { roundCount: 1, eventCount: 3, mistakeCount: 2 });
        assert.equal(reports[i].issues[0].count, 2);
        assert.equal(reports[i].issues[0].targetId, 'head');
        assert.deepEqual(copy.player({ playerId: user.id }), reports[i], pass);
        assert.deepEqual(copy.putRound(user, rounds[i]), saved[i]);
        assert.deepEqual(copy.addEvents(user, events), events.map(e => e.eventId));
        assert.throws(() => copy.putRound(user, rounds[1 - i]), WriteConflict);
        assert.throws(() => copy.addEvents(user, [{ ...events[0], targetId: 'other' }]), WriteConflict);
        assert.deepEqual(copy.player({ playerId: user.id }), reports[i], pass);
      }
      assert.deepEqual(copy.players().totals, { roundCount: 2, eventCount: 6, mistakeCount: 4 });
    } finally {
      copy.close();
    }
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log('PASS: synthetic WAL backup, restore, reopen and retry (2 rounds, 6 events, 4 mistakes).');
console.log('PASS: incompatible backup refused without modifying the offline database.');
