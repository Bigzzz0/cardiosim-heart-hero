import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('./setup-research.mjs', import.meta.url));
const field = 'VITE_CARDIOSIM_ADMIN_HASH';
const hash = key => createHash('sha256').update(key).digest('hex');
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'cardiosim-research-setup-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const home = join(dir, 'home'), cwd = join(dir, 'project');
  mkdirSync(home); mkdirSync(cwd);
  return {
    key: join(home, '.cardiosim', 'research.key'), env: join(cwd, '.env.local'),
    run: () => spawnSync(process.execPath, [cli], {
      cwd, env: { ...process.env, HOME: home, USERPROFILE: home }, encoding: 'utf8',
    }),
  };
}

test('first setup, repeat and restoring the original key keep one matching verifier', t => {
  const f = fixture(t);
  assert.equal(f.run().status, 0);
  const key = readFileSync(f.key), env = readFileSync(f.env, 'utf8');
  assert.equal(key.length, 32); assert.ok(env.includes(field + '=' + hash(key)));
  assert.equal(f.run().status, 0);
  rmSync(f.key); writeFileSync(f.key, key, { mode: 0o600 });
  assert.equal(f.run().status, 0);
  assert.deepEqual(readFileSync(f.key), key); assert.equal(readFileSync(f.env, 'utf8'), env);
});

test('missing original never creates a replacement key or changes the verifier', t => {
  const f = fixture(t);
  for (const value of [hash('test-only'), '']) {
    const env = 'OTHER_SETTING=keep\n' + field + ' = "' + value + '"\n';
    writeFileSync(f.env, env);
    const result = f.run();
    assert.notEqual(result.status, 0); assert.match(result.stderr, /restore the original/i);
    assert.equal(existsSync(f.key), false); assert.equal(readFileSync(f.env, 'utf8'), env);
  }
});

test('incomplete local key is preserved and cannot seed a new verifier', t => {
  const f = fixture(t);
  assert.equal(f.run().status, 0); rmSync(f.env);
  for (const n of [0, 5, 33]) {
    const partial = Buffer.alloc(n, 0x31);
    writeFileSync(f.key, partial);
    const result = f.run();
    assert.notEqual(result.status, 0); assert.match(result.stderr, /incomplete research key/i);
    assert.equal(existsSync(f.env), false); assert.deepEqual(readFileSync(f.key), partial);
  }
});

test('a complete but unrelated key cannot overwrite an existing verifier', t => {
  const f = fixture(t);
  assert.equal(f.run().status, 0);
  const env = readFileSync(f.env, 'utf8'), original = readFileSync(f.key);
  const other = Buffer.from(original); other[0] ^= 1;
  writeFileSync(f.key, other);
  const result = f.run();
  assert.notEqual(result.status, 0); assert.match(result.stderr, /does not match/i);
  assert.deepEqual(readFileSync(f.key), other); assert.equal(readFileSync(f.env, 'utf8'), env);
});
