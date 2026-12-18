// Local production-launcher rehearsal; never load a deployment's environment.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

if (process.argv.length !== 2) {
  console.error('Synthetic rehearsal only. Usage: node scripts/test-backend-startup.mjs (no arguments)');
  process.exit(2);
}

const launcher = fileURLToPath(new URL('../server/backend-serve.mjs', import.meta.url));
assert.ok(existsSync(new URL('../dist/index.html', import.meta.url)), 'Run npm run build first');
const origin = 'https://cardiosim.example.invalid';
const hostHeader = new URL(origin).host;
const prefix = '/api/cardiosim/v1';

// Observe the OS-assigned port without reserving it in a second process. If a
// future launcher changes its binding, fail before any non-loopback listener opens.
const observer = 'data:text/javascript,' + encodeURIComponent(`
  import assert from 'node:assert/strict';
  import { Server } from 'node:net';
  const listen = Server.prototype.listen;
  Server.prototype.listen = function (...args) {
    const options = typeof args[0] === 'object' ? args[0] : { port: args[0], host: args[1] };
    assert.equal(options.host, '127.0.0.1');
    assert.equal(options.port, 0);
    this.once('listening', () => process.send?.(this.address()));
    return Reflect.apply(listen, this, args);
  };
`);

function probe(port, path, { method = 'GET', data, range, ifRange } = {}) {
  const body = data === undefined ? undefined : JSON.stringify(data);
  const headers = { Host: hostHeader, ...(range ? { Range: range } : {}), ...(ifRange ? { 'If-Range': ifRange } : {}), ...(body ? {
    Origin: origin, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body),
  } : {}) };
  // HTTP to the Node port as the reverse proxy would use. No DNS or redirects.
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, path, method, headers, agent: false }, res => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.once('error', reject);
      res.once('end', () => {
        const bytes = Buffer.concat(chunks);
        resolve({ status: res.statusCode, headers: res.headers, bytes, body: bytes.toString('utf8') });
      });
    });
    req.once('error', reject);
    req.setTimeout(3000, () => req.destroy(new Error('Loopback probe timed out: ' + path)));
    req.end(body);
  });
}

const dir = mkdtempSync(join(realpathSync(tmpdir()), 'cardiosim-startup-'));
const database = join(dir, 'synthetic.sqlite');
let child;
let closed;
try {
  const env = {
    NODE_ENV: 'production',
    CARDIOSIM_ORIGIN: origin,
    CARDIOSIM_DATABASE: database,
    CARDIOSIM_GOOGLE_CLIENT_ID: 'dummy-client.apps.googleusercontent.com',
    CARDIOSIM_GOOGLE_CLIENT_SECRET: 'not-a-real-secret',
    CARDIOSIM_AUDIT_KEY: '00'.repeat(32),
    CARDIOSIM_PORT: '0',
  };
  const args = ['--import', observer, launcher];
  const disabled = spawnSync(process.execPath, args, { env, encoding: 'utf8', timeout: 5000, killSignal: 'SIGKILL' });
  assert.ifError(disabled.error);
  assert.equal(disabled.status, 1, 'Expected launcher to fail without explicit opt-in');
  assert.match(disabled.stderr, /Backend is disabled/);
  assert.equal(existsSync(database), false, 'Disabled launcher must not create a database');

  // Refuse a mistyped proxy port before creating SQLite, rather than letting
  // Number('') choose an ephemeral port on an apparently healthy service.
  for (const value of ['4180.5', '', ' ', '0x1054', '4e3', '-1', '65536']) {
    const invalid = spawnSync(process.execPath, args, {
      env: { ...env, CARDIOSIM_ENABLE_REAL_ACCOUNTS: '1', CARDIOSIM_PORT: value },
      encoding: 'utf8', timeout: 5000, killSignal: 'SIGKILL',
    });
    assert.ifError(invalid.error);
    assert.equal(invalid.status, 1);
    assert.match(invalid.stderr, /Invalid CARDIOSIM_PORT/);
    assert.equal(existsSync(database), false, 'Invalid port must not initialize SQLite');
  }

  console.log('PASS: invalid proxy ports are rejected before database initialization.');

  child = spawn(process.execPath, args, {
    env: { ...env, CARDIOSIM_ENABLE_REAL_ACCOUNTS: '1' },
    stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
  });
  let stderr = '';
  child.stderr.setEncoding('utf8').on('data', chunk => { stderr = (stderr + chunk).slice(-4096); });
  closed = new Promise(resolve => child.once('close', (code, signal) => resolve({ code, signal })));
  const info = await Promise.race([
    once(child, 'message', { signal: AbortSignal.timeout(5000) }).then(([address]) => address),
    closed.then(({ code, signal }) => { throw new Error(`Launcher exited before readiness (${code ?? signal}): ${stderr}`); }),
  ]);
  assert.equal(info.address, '127.0.0.1');
  assert.ok(Number.isInteger(info.port) && info.port > 0);
  assert.equal(statSync(database).mode & 0o777, 0o600);

  const home = await probe(info.port, '/');
  assert.equal(home.status, 303);
  assert.equal(home.headers.location, '/?backend=1');
  const page = await probe(info.port, home.headers.location, { method: 'HEAD' });
  assert.equal(page.status, 200);
  assert.match(page.headers['content-type'], /^text\/html\b/);
  assert.ok(Number(page.headers['content-length']) > 0);
  assert.equal(page.headers['x-content-type-options'], 'nosniff');
  assert.match(page.headers['content-security-policy'], /frame-ancestors 'none'/);
  assert.equal(page.headers['referrer-policy'], 'no-referrer');
  assert.match(page.headers['strict-transport-security'], /max-age=31536000/);

  // A media player may fetch the tail of a video for its index, then resume a
  // byte range. Only the shipped simulated ECG clip and loopback are used.
  const clipPath = '/assets/bedside-media/nsr.mp4';
  const clip = readFileSync(new URL('../dist' + clipPath, import.meta.url));
  assert.ok(clip.length > 128);
  for (const [range, start, end] of [
    ['bytes=-128', clip.length - 128, clip.length - 1],
    ['bytes=0-1', 0, 1], ['bytes=' + (clip.length - 3) + '-', clip.length - 3, clip.length - 1],
    ['bytes=-' + (clip.length + 10), 0, clip.length - 1],
  ]) {
    const part = await probe(info.port, clipPath, { range });
    assert.equal(part.status, 206, 'Single media range: ' + range);
    assert.equal(part.headers['content-range'], 'bytes ' + start + '-' + end + '/' + clip.length);
    assert.equal(Number(part.headers['content-length']), end - start + 1);
    assert.equal(part.headers['content-type'], 'video/mp4');
    assert.deepEqual(part.bytes, clip.subarray(start, end + 1));
  }
  const meta = await probe(info.port, clipPath, { method: 'HEAD', range: 'bytes=-8' });
  assert.equal(meta.status, 200);
  assert.equal(Number(meta.headers['content-length']), clip.length);
  assert.equal(meta.headers['content-range'], undefined);
  assert.equal(meta.bytes.length, 0);
  const restart = await probe(info.port, clipPath, { range: 'bytes=-8', ifRange: '"previous-clip"' });
  assert.equal(restart.status, 200);
  assert.equal(restart.headers['content-range'], undefined);
  assert.deepEqual(restart.bytes, clip);
  console.log('PASS: ECG byte-range playback and full restart for a previous media version.');

  const session = await probe(info.port, prefix + '/session');
  assert.equal(session.status, 200);
  assert.equal(session.headers['cache-control'], 'no-store');
  assert.deepEqual(JSON.parse(session.body), { user: null, expiresAt: null, demo: false, google: true });
  const demo = await probe(info.port, prefix + '/auth/demo', { method: 'POST', data: { account: 'kku' } });
  assert.equal(demo.status, 404);
  assert.deepEqual(JSON.parse(demo.body), { error: 'disabled' });
  assert.equal(demo.headers['set-cookie'], undefined);
  assert.equal((await probe(info.port, prefix + '/progress')).status, 401);

  child.kill('SIGTERM');
  const stopped = await Promise.race([
    closed,
    once(AbortSignal.timeout(5000), 'abort').then(() => { throw new Error('Launcher did not shut down on SIGTERM'); }),
  ]);
  assert.deepEqual(stopped, { code: 0, signal: null }, stderr);
  const reader = new DatabaseSync(database, { readOnly: true });
  try {
    assert.equal(reader.prepare('SELECT count(*) AS n FROM players').get().n, 0);
  } finally {
    reader.close();
  }
} finally {
  if (child) {
    // A stuck launcher must never leave the test's port open after a failure.
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    await closed;
  }
  rmSync(dir, { recursive: true, force: true });
}
console.log('PASS: opt-in enforced; loopback launcher ready; demo login disabled; no players created.');
