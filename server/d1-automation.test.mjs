import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync, readdirSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { backupD1Database, verifyD1BackupSidecar, verifyD1SqlText } from '../scripts/backup-d1.mjs';

const schema = readFileSync('cloudflare/schema.sql', 'utf8');
const guard = readFileSync('cloudflare/migrations/0004_protect_research.sql', 'utf8');
const data = `
  INSERT INTO players VALUES ('training', 'test@example.invalid', 'gmail');
  INSERT INTO rounds VALUES ('training','r',1,'{"preScore":8,"answers":[1,2]}','t');
  INSERT INTO play_events VALUES ('training','evt','{"kind":"step_success"}','t');
  INSERT INTO round_order VALUES ('training','r','t');
  INSERT INTO round_revisions VALUES ('training','r',1,'digest','cases',8,NULL,94,NULL,'t');
  INSERT INTO case_verifications VALUES ('training','r','case-01',1,'VERIFIED',94,2,0,2,4,6,'[]','t');
`;
function folder(t) {
  const dir = mkdtempSync(join(tmpdir(), 'cardiosim-automation-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}
const createBackup = (destDir, keyHex) => backupD1Database({
  databaseName: 'local-test', destDir, keyHex,
  exporter: file => writeFileSync(file, schema + data),
});

test('absent/invalid key stops encrypted CLI before export or plaintext creation', t => {
  const dest = folder(t);
  for (const key of ['', 'invalid']) {
    const run = spawnSync(process.execPath, ['scripts/backup-d1.mjs', '--db', 'local-test', '--dest-dir', join(dest,'out'), '--encrypt'],
      { env: { CARDIOSIM_BACKUP_KEY: key, GITHUB_ACTIONS: 'true' }, encoding: 'utf8' });
    assert.equal(run.status, 2);
    assert.match(run.stderr, /CARDIOSIM_BACKUP_KEY/);
    assert.deepEqual(readdirSync(dest), []);
  }
});

test('encrypted restore includes populated research tables and detects changed answers with the same score', t => {
  const dir = folder(t);
  const keyHex = randomBytes(32).toString('hex');
  const backup = createBackup(dir, keyHex);
  const verified = verifyD1BackupSidecar(backup.backupFile, backup.sidecarFile, { keyHex });
  assert.equal(verified.counts.case_verifications, 1);
  assert.equal(verified.counts.round_revisions, 1);
  const changed = verifyD1SqlText(schema + data.replace('[1,2]', '[2,1]'));
  assert.deepEqual(verified.scoreChecksums, changed.scoreChecksums);
  assert.notEqual(verified.rowDigests.rounds, changed.rowDigests.rounds);
  assert.throws(() => verifyD1SqlText(schema + data.replace("('training','evt'", "('missing','evt'")), /foreign_key_check/);
  assert.deepEqual(readdirSync(dir).sort(), readdirSync(dir).filter(x => /\.sql\.enc(\.sha256)?$/.test(x)).sort());
  for (let n=0; n<30; n++) createBackup(dir, keyHex);
  assert.equal(readdirSync(dir).length, 62);
});

test('reapplying the player guard preserves research and allows regular updates and session cleanup', () => {
  const db = new DatabaseSync(':memory:');
  try {
    assert.ok(schema.includes(guard));
    db.exec(schema.replace(guard,'') + data);
    db.exec(guard);
    db.exec(guard);
    db.exec("UPDATE players SET email='updated@example.invalid' WHERE id='training'; DELETE FROM sessions;");
    assert.throws(() => db.exec("DELETE FROM players WHERE id='training'"), /research_player_delete_blocked/);
    for (const table of ['players','rounds','play_events','round_order','round_revisions','case_verifications']) {
      assert.equal(db.prepare('SELECT COUNT(*) AS n FROM ' + table).get().n, 1);
    }
  } finally { db.close(); }
});

test('R2 transfer checks both files and fails on corrupt download or existing object', { skip: process.platform === 'win32' }, t => {
  const dir = folder(t);
  const backupDir = join(dir,'backup');
  const remote = join(dir,'fake-bucket');
  mkdirSync(remote);
  const b = createBackup(backupDir, randomBytes(32).toString('hex'));
  writeFileSync(join(dir,'aws'), `#!/usr/bin/env bash
set -eu
[[ "$1" == --endpoint-url && "$3" == s3api ]]
case "$4" in
  head-bucket) exit 0 ;;
  put-object)
    [[ "$9" == --if-none-match && "\${10}" == '*' && ! -e "$FAKE/\${6##*/}" ]]
    cp "$8" "$FAKE/\${6##*/}" ;;
  get-object)
    cp "$FAKE/\${6##*/}" "$7"
    if [[ "$BAD" == yes ]]; then echo damaged >> "$7"; fi ;;
  *) exit 1 ;;
esac
`, { mode: 0o700 });
  const run = (bad, ...args) => spawnSync('bash', ['scripts/archive-d1.sh', ...args], {
    encoding: 'utf8', env: { PATH: dir + ':' + process.env.PATH, FAKE: remote, BAD: bad,
      AWS_ACCESS_KEY_ID:'test', AWS_SECRET_ACCESS_KEY:'test', DB_NAME:'local-test',
      CLOUDFLARE_ACCOUNT_ID:'a'.repeat(32), R2_BUCKET:'test-archive', BACKUP_DIR:backupDir },
  });
  assert.equal(run('no','--check').status, 0);
  assert.equal(run('no').status, 0);
  assert.deepEqual(readdirSync(remote).sort(), readdirSync(backupDir).sort());
  assert.notEqual(run('no').status, 0);
  rmSync(remote, { recursive:true });
  mkdirSync(remote);
  const bad = run('yes');
  assert.notEqual(bad.status, 0);
  assert.match(bad.stderr, /read-back/);
  assert.ok(readFileSync(b.backupFile).length);
});
