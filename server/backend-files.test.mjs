import assert from 'node:assert/strict';
import { chmodSync, chownSync, existsSync, linkSync, lstatSync, mkdirSync, mkdtempSync,
  readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createBackendStore } from './backend-store.mjs';

const posix = { skip: typeof process.geteuid !== 'function' };
const live = file => createBackendStore(file, { scope: 'live' });
const privateError = /private, service-owned regular files/;
const profile = { id: 'fixture:kku', email: 'fixture@example.invalid', accountType: 'kku' };
const snapshot = { roundId: 'synthetic-round', revision: 0, data: { step: 'pre' } };

function fixture(t) {
  const dir = mkdtempSync(join(realpathSync(tmpdir()), 'cardio-test-files-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return { dir, db: join(dir, 'cardiosim.sqlite') };
}

test('live store starts on a private path, with private sidecars, and reopens saved rows', posix, t => {
  const { db } = fixture(t);
  const store = live(db);
  try {
    const result = store.putRound(profile, snapshot);
    // Read the main file and the active WAL sidecars while the first
    // connection is still open; do not depend on persistence after checkpoint.
    for (const suffix of ['', '-wal', '-shm']) {
      const info = lstatSync(db + suffix);
      assert(info.isFile());
      assert.equal(info.uid, process.geteuid());
      assert.equal(info.mode & 0o077, 0);
      assert.equal(info.nlink, 1);
    }
    const another = live(db);
    try { assert.deepEqual(another.rounds(profile.id), [result]); }
    finally { another.close(); }
  } finally { store.close(); }
  const reopened = live(db);
  try { assert.deepEqual(reopened.rounds(profile.id)[0].data, snapshot.data); }
  finally { reopened.close(); }
  assert.throws(() => createBackendStore(db), /wrong CardioSim store scope/);
});

test('live store refuses missing, overly open, or noncanonical storage paths without creating files', posix, t => {
  const { dir, db } = fixture(t);
  assert.throws(() => live('relative.sqlite'), /absolute path/);
  assert.throws(() => live(dir + '/./cardiosim.sqlite'), /absolute path/);
  assert.throws(() => live(join(dir, 'missing', 'db.sqlite')), /ENOENT/);
  for (const mode of [0o750, 0o770, 0o755]) {
    chmodSync(dir, mode);
    assert.throws(() => live(db), /directory.*0700/);
    assert.equal(lstatSync(dir).mode & 0o777, mode);
    assert.equal(existsSync(db), false);
  }
  chmodSync(dir, 0o700);
  const shared = join(dir, 'shared');
  const nested = join(shared, 'private');
  mkdirSync(shared, { mode: 0o700 });
  mkdirSync(nested, { mode: 0o700 });
  chmodSync(shared, 0o770);
  assert.throws(() => live(join(nested, 'db.sqlite')), /trusted ancestor directories/);
  assert.equal(existsSync(join(nested, 'db.sqlite')), false);
});

test('live store does not change permissions on an existing nonprivate database', posix, t => {
  const { db } = fixture(t);
  const contents = Buffer.from('synthetic file');
  writeFileSync(db, contents, { mode: 0o600 });
  chmodSync(db, 0o644);
  assert.throws(() => live(db), privateError);
  assert.equal(lstatSync(db).mode & 0o777, 0o644);
  assert.deepEqual(readFileSync(db), contents);
});

test('live store accepts only direct regular files for database, directory and sidecars', posix, t => {
  const { dir, db } = fixture(t);
  const actual = join(dir, 'private');
  mkdirSync(actual, { mode: 0o700 });
  symlinkSync(actual, join(dir, 'shortcut'), 'dir');
  assert.throws(() => live(join(dir, 'shortcut', 'db.sqlite')), /directory must not use symlinks/);
  assert.equal(existsSync(join(actual, 'db.sqlite')), false);
  const source = join(dir, 'fixture.bin');
  writeFileSync(source, 'synthetic only', { mode: 0o600 });
  symlinkSync(source, db);
  assert.throws(() => live(db), privateError);
  rmSync(db);
  linkSync(source, db);
  assert.throws(() => live(db), privateError);
  rmSync(db);
  mkdirSync(db, { mode: 0o700 });
  assert.throws(() => live(db), privateError);
  rmSync(db, { recursive: true });
  for (const suffix of ['-wal', '-shm', '-journal']) {
    const sidecar = db + suffix;
    symlinkSync(source, sidecar);
    assert.throws(() => live(db), privateError);
    rmSync(sidecar);
    writeFileSync(sidecar, 'synthetic only', { mode: 0o600 });
    chmodSync(sidecar, 0o660);
    assert.throws(() => live(db), privateError);
    assert.equal(lstatSync(sidecar).mode & 0o777, 0o660);
    rmSync(sidecar);
    assert.equal(existsSync(db), false);
  }
  assert.equal(readFileSync(source, 'utf8'), 'synthetic only');
});

test('live store requires service ownership of the immediate directory and existing database files', {
  skip: typeof process.geteuid !== 'function' || process.geteuid() !== 0,
}, t => {
  const { dir, db } = fixture(t);
  // A foreign UID is a deliberately invalid fixture. Only privileged test
  // runners can create it; the suite does not seek elevated permissions.
  const other = 65534;
  chownSync(dir, other, other);
  assert.throws(() => live(db), /directory.*owned/);
  chownSync(dir, 0, 0);
  for (const suffix of ['', '-wal', '-shm', '-journal']) {
    writeFileSync(db + suffix, '', { mode: 0o600 });
    chownSync(db + suffix, other, other);
    assert.throws(() => live(db), privateError);
    rmSync(db + suffix);
  }
});

test('default demo scope and memory-only stores remain available for synthetic testing', t => {
  const { dir, db } = fixture(t);
  chmodSync(dir, 0o755);
  const demo = createBackendStore(db);
  try { assert.deepEqual(demo.rounds(profile.id), []); }
  finally { demo.close(); }
  for (const scope of ['demo', 'live']) {
    const memory = createBackendStore(':memory:', { scope });
    try { assert.deepEqual(memory.rounds(profile.id), []); }
    finally { memory.close(); }
  }
});
