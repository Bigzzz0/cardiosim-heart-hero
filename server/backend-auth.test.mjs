import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer, request } from 'node:http';
import { once } from 'node:events';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { createBackendAuth } from './backend-auth.mjs';

const api = '/api/cardiosim/v1';
const site = 'https://test.cardiosim.invalid';
const clientId = 'test-client';
const fakeAdmin = '123456789012345678901';
const clientSecret = 'not-a-real-secret';
const google = { clientId, clientSecret, adminSubjects: [fakeAdmin] };
const timestamp = Date.UTC(2026, 11, 17);

// Local HTTP simulates the trusted TLS terminator in Google-mode tests. No
// browser credentials or network requests outside 127.0.0.1 are used here.
async function fixture(t, options) {
  let auth;
  const server = createServer(async (req, res) => {
    try {
      if (!await auth.handleAuthRequest(req, res)) res.end('unhandled');
    } catch (err) {
      res.destroy(err);
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const { port } = server.address();
  const origin = options.origin || 'http://127.0.0.1:' + port;
  auth = createBackendAuth({ origin, elapsedNow: options.now, ...options });
  return (path, { cookie = '', data, method = data ? 'POST' : 'GET', headers } = {}) =>
    new Promise((resolve, reject) => {
      const req = request({
        host: '127.0.0.1', port, path: api + path, method, agent: false,
        headers: { host: new URL(origin).host, origin, cookie, 'content-type': 'application/json', ...headers },
      }, res => {
        let text = '';
        res.on('data', chunk => { text += chunk; });
        res.on('end', () => {
          const cookies = res.headers['set-cookie'] ?? [];
          resolve({ status: res.statusCode, json: text.startsWith('{') ? JSON.parse(text) : null,
            cookies, cookie: cookies.at(-1)?.split(';')[0], location: res.headers.location,
            cache: res.headers['cache-control'], resourcePolicy: res.headers['cross-origin-resource-policy'], text });
        });
      });
      req.on('error', reject);
      req.end(data && JSON.stringify(data));
    });
}

test('default off; reject mixed configurations, production demo, nonlocal demo and insecure OAuth', async t => {
  const call = await fixture(t, {});
  assert.deepEqual((await call('/session')).json, { user: null, expiresAt: null, demo: false, google: false });
  assert.equal((await call('/auth/demo', { data: { account: 'admin' } })).status, 404);
  assert.equal((await call('/auth/google')).location, '/?backend=1&authError=unavailable');
  assert.equal((await call('/other')).text, 'unhandled');
  const origin = 'http://127.0.0.1:8181';
  assert.throws(() => createBackendAuth({ origin: site, demo: true }));
  assert.throws(() => createBackendAuth({ origin, google }));
  assert.throws(() => createBackendAuth({ origin: 'https://localhost', demo: true, google }));
  assert.throws(() => createBackendAuth({ origin: site, google: { ...google, adminSubjects: fakeAdmin } }));
  const env = process.env.NODE_ENV;
  try {
    process.env.NODE_ENV = 'production';
    assert.throws(() => createBackendAuth({ origin, demo: true }));
  } finally {
    if (env === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = env;
  }
});

test('local fixtures require same origin, exact host and explicit, unaltered account keys', async t => {
  const call = await fixture(t, { demo: true });
  const data = { account: 'admin' };
  for (const headers of [{ origin: 'https://other.invalid' }, { host: 'other.invalid' },
    { 'x-forwarded-for': '192.0.2.15' }, { origin: 'null' }]) {
    assert.equal((await call('/auth/demo', { data, headers })).status, 403);
  }
  assert.equal((await call('/auth/demo')).status, 405);
  assert.equal((await call('/auth/demo', { data, headers: { 'content-type': 'text/plain' } })).status, 400);
  for (const body of [{ account: '__proto__' }, { account: 'kku', role: 'admin' }, { account: 'x'.repeat(800) }]) {
    assert.equal((await call('/auth/demo', { data: body })).status, 400);
  }
  for (const account of ['kku', 'gmail', 'admin']) {
    const session = await call('/auth/demo', { data: { account } });
    assert.equal(session.json.user.id, 'demo:' + account);
    assert.equal(session.json.user.role, account === 'admin' ? 'admin' : 'player');
    assert.equal(session.cache, 'no-store');
  }
});

test('opaque signed sessions reject tampering and duplicates, rotate on account switch, expire and revoke', async t => {
  let time = timestamp;
  const call = await fixture(t, { demo: true, now: () => time });
  const signIn = async (account, cookie) => (await call('/auth/demo', { data: { account }, cookie })).cookie;
  const user = async cookie => (await call('/session', { cookie, headers: { 'x-role': 'admin' } })).json.user;
  const first = await signIn('gmail');
  assert.equal((await user(first)).role, 'player');
  assert.equal(await user(first + '; ' + first), null);
  assert.equal(await user(first.slice(0, -1) + (first.endsWith('a') ? 'b' : 'a')), null);
  const admin = await signIn('admin', first);
  assert.equal(await user(first), null);
  assert.equal((await user(admin)).role, 'admin');
  assert.equal((await call('/session', { cookie: admin })).json.expiresAt, time + 3600 * 1000);
  time += 3600 * 1000;
  const expired = (await call('/session', { cookie: admin })).json;
  assert.equal(expired.user, null);
  assert.equal(expired.expiresAt, null);
  const next = await signIn('kku');
  assert.equal((await call('/auth/logout', { method: 'POST', cookie: next, headers: { origin: 'null' } })).status, 403);
  assert.equal((await user(next)).accountType, 'kku');
  assert.equal((await call('/auth/logout', { method: 'POST', cookie: next })).json.user, null);
  assert.equal(await user(next), null);
});

test('a browser can rotate its existing session while the session table is full', async t => {
  const call = await fixture(t, { demo: true, sessionLimit: 1 });
  const first = await call('/auth/demo', { data: { account: 'gmail' } });
  assert.equal(first.status, 200);
  const switched = await call('/auth/demo', { data: { account: 'kku' }, cookie: first.cookie });
  assert.equal(switched.status, 200);
  assert.notEqual(switched.cookie, first.cookie);
  assert.equal((await call('/session', { cookie: first.cookie })).json.user, null);
  assert.equal((await call('/session', { cookie: switched.cookie })).json.user.id, 'demo:kku');
});

test('wall clock corrections do not shorten or extend a live admin session', async t => {
  let wall = timestamp, elapsed = 0;
  const call = await fixture(t, { demo: true, now: () => wall, elapsedNow: () => elapsed });
  const { cookie } = await call('/auth/demo', { data: { account: 'admin' } });
  elapsed = 1000;
  wall += 2 * 3600 * 1000;
  const afterForwardCorrection = (await call('/session', { cookie })).json;
  assert.equal(afterForwardCorrection.user.role, 'admin');
  assert.equal(afterForwardCorrection.expiresAt, wall + 3599 * 1000);
  elapsed = 3600 * 1000;
  wall -= 3 * 3600 * 1000;
  const expired = (await call('/session', { cookie })).json;
  assert.equal(expired.user, null);
  assert.equal(expired.expiresAt, null);
});

test('private session information is served only for the same-origin app or direct navigation', async t => {
  const call = await fixture(t, { demo: true });
  const signedIn = await call('/auth/demo', { data: { account: 'gmail' } });
  const cookie = signedIn.cookie;
  for (const source of ['same-origin', 'none']) {
    const result = await call('/session', { cookie, headers: { 'sec-fetch-site': source } });
    assert.equal(result.status, 200);
    assert.equal(result.json.user.id, 'demo:gmail');
    assert.equal(result.resourcePolicy, 'same-origin');
    assert.equal(result.cache, 'no-store');
  }
  for (const headers of [{ origin: 'https://another-app.invalid' }, { 'sec-fetch-site': 'same-site' }]) {
    const result = await call('/session', { cookie, headers });
    assert.equal(result.status, 403);
    assert.deepEqual(result.json, { error: 'origin' });
    assert.equal(result.resourcePolicy, 'same-origin');
  }
});

test('scoped logout leaves a different current account signed in and is idempotent for the original account', async t => {
  const call = await fixture(t, { demo: true });
  const current = await call('/auth/demo', { data: { account: 'gmail' } });
  const signOut = expected => call('/auth/logout', {
    method: 'POST', cookie: current.cookie, headers: { 'x-cardiosim-owner': expected },
  });
  const different = await signOut('demo:kku');
  assert.equal(different.status, 403);
  assert.deepEqual(different.json, { error: 'owner_mismatch' });
  assert.deepEqual(different.cookies, []);
  assert.equal((await call('/session', { cookie: current.cookie })).json.user.id, 'demo:gmail');
  for (let i = 0; i < 2; i++) {
    const result = await signOut('demo:gmail');
    assert.equal(result.status, 200);
    assert.deepEqual(result.json, { user: null });
    assert.deepEqual(result.cookies, []);
  }
  assert.equal((await call('/session', { cookie: current.cookie })).json.user, null);
});

const signer = await generateKeyPair('RS256');
const jwk = { ...await exportJWK(signer.publicKey), kid: 'mock-key', alg: 'RS256', use: 'sig' };
async function provider(t, {
  tokenResponse = id_token => Response.json({ id_token }),
  keyResponse = () => Response.json({ keys: [jwk] }),
} = {}) {
  let start, time = timestamp, exchanges = 0, claims = {}, signingKey = signer.privateKey;
  let challengeMatches = false;
  const call = await fixture(t, { origin: site, google, now: () => time,
    request: async (url, options) => {
      if (String(url) === 'https://www.googleapis.com/oauth2/v3/certs') return keyResponse();
      if (String(url) !== 'https://oauth2.googleapis.com/token') throw Error('Unexpected Google endpoint');
      exchanges++;
      const body = Object.fromEntries(options.body);
      challengeMatches = body.client_secret === clientSecret && body.client_id === clientId &&
        body.redirect_uri === site + api + '/auth/google/callback' && body.code === 'fake-code' &&
        createHash('sha256').update(body.code_verifier).digest('base64url') === start.get('code_challenge');
      const now = time / 1000;
      const id_token = await new SignJWT({
        email: 'test-user@GMAIL.COM', email_verified: true, sub: 'test-user', iss: 'https://accounts.google.com',
        aud: clientId, exp: now + 300, iat: now, nonce: start.get('nonce'), ...claims,
      }).setProtectedHeader({ alg: 'RS256', kid: jwk.kid }).sign(signingKey);
      return tokenResponse(id_token);
    },
  });
  const begin = async (patch = {}, key = signer.privateKey, account) => {
    claims = patch;
    signingKey = key;
    const challenge = await call('/auth/google' + (account ? '?account=' + account : ''));
    const url = new URL(challenge.location);
    start = url.searchParams;
    assert.equal(start.get('hd'), account === 'kku' ? 'kkumail.com' : null);
    assert.equal(url.origin, 'https://accounts.google.com');
    assert.equal(start.get('scope'), 'openid email');
    assert.equal(start.get('code_challenge_method'), 'S256');
    assert.equal(start.has('client_secret'), false);
    assert.match(challenge.cookies[0], /^__Host-.*HttpOnly; SameSite=Lax; Max-Age=600; Secure$/);
    return { cookie: challenge.cookie, path: '/auth/google/callback?code=fake-code&state=' + start.get('state') };
  };
  return { call, begin, advance: ms => { time += ms; }, exchanges: () => exchanges, pkce: () => challengeMatches };
}

test('Google choice must match the verified account before login', async t => {
  const { call, begin } = await provider(t);
  const kku = { email: 'test@kkumail.com', hd: 'kkumail.com' };
  for (const [choice, claims, outcome] of [
    ['kku', kku, 'signedIn=1'], ['gmail', {}, 'signedIn=1'],
    ['kku', {}, 'authError=kku_required'], ['gmail', kku, 'authError=gmail_required'],
  ]) {
    const flow = await begin(claims, undefined, choice);
    const result = await call(flow.path, flow);
    assert.equal(result.location, '/?backend=1&' + outcome);
    if (outcome.startsWith('authError')) assert.ok(!result.cookies.some(c => c.startsWith('__Host-cardiosim=')));
  }
});

test('mocked Google code + PKCE through real JWT verification: both domains, admin only by subject', async t => {
  const { call, begin, pkce } = await provider(t);
  for (const [claims, type, role] of [
    [{ role: 'admin' }, 'gmail', 'player'],
    [{ email: 'synthetic@KKUMAIL.COM', hd: 'kkumail.com' }, 'kku', 'player'],
    [{ sub: fakeAdmin }, 'gmail', 'admin'],
  ]) {
    const flow = await begin(claims);
    const result = await call(flow.path, flow);
    assert.equal(result.location, '/?backend=1&signedIn=1');
    assert.equal(pkce(), true);
    assert.match(result.cookies.at(-1), /^__Host-cardiosim=.*HttpOnly; SameSite=Lax; Max-Age=\d+; Secure$/);
    const { user } = (await call('/session', result)).json;
    assert.equal(user.id, 'google:' + (claims.sub ?? 'test-user'));
    assert.equal(user.accountType, type);
    assert.equal(user.role, role);
    assert.equal(user.email, (claims.email ?? 'test-user@gmail.com').toLowerCase());
    assert.equal((await call(flow.path, flow)).location, '/?backend=1&authError=google');
  }
});

function streamedJson(data, cancel, declareLength = false) {
  const body = Buffer.from(JSON.stringify(data));
  const chunks = [body.subarray(0, 16 * 1024), body.subarray(16 * 1024)];
  const stream = new ReadableStream({
    pull(controller) {
      const chunk = chunks.shift();
      if (chunk) controller.enqueue(chunk);
      else controller.close();
    },
    cancel,
  }, { highWaterMark: 0 });
  const headers = { 'Content-Type': 'application/json' };
  if (declareLength) headers['Content-Length'] = String(body.length);
  return new Response(stream, { headers });
}

test('an unexpectedly oversized upstream token response fails safely without starting a session', async t => {
  let cancelled = false;
  const { call, begin, exchanges } = await provider(t, {
    tokenResponse: id_token => streamedJson({ id_token, extra: 'x'.repeat(32 * 1024) }, () => { cancelled = true; }),
  });
  const flow = await begin();
  const result = await call(flow.path, flow);
  assert.equal(exchanges(), 1);
  assert.equal(cancelled, true);
  assert.equal(result.location, '/?backend=1&authError=google');
  assert.equal(result.text, '');
  assert.equal(result.cookies.length, 1);
  assert.match(result.cookies[0], /-flow=;.*Max-Age=0/);
  assert.equal((await call('/session', result)).json.user, null);
});

test('Google signing keys must fit the decoded budget; a fresh login can retry and cache a valid set', async t => {
  let requests = 0, cancelled = 0;
  const { call, begin } = await provider(t, {
    keyResponse() {
      if (++requests >= 3) return Response.json({ keys: [jwk] });
      const data = { keys: [jwk], extra: 'x'.repeat(64 * 1024) };
      return streamedJson(data, () => { cancelled++; }, requests === 1);
    },
  });
  for (const attempt of [1, 2]) {
    const flow = await begin();
    const result = await call(flow.path, flow);
    assert.equal(result.location, '/?backend=1&authError=google');
    assert.equal(cancelled, attempt);
    assert.equal(result.cookies.length, 1);
    assert.match(result.cookies[0], /-flow=;.*Max-Age=0/);
    assert.equal((await call('/session', result)).json.user, null);
  }
  for (let i = 0; i < 2; i++) {
    const flow = await begin();
    const result = await call(flow.path, flow);
    assert.equal(result.location, '/?backend=1&signedIn=1');
    assert.equal((await call('/session', result)).json.user.id, 'google:test-user');
  }
  assert.equal(requests, 3, 'cached signing keys should not be fetched again');
});

test('wrong browser, expired login and cancelled callback never contact the token endpoint', async t => {
  const { call, begin, advance, exchanges } = await provider(t);
  const a = await begin();
  const b = await begin();
  assert.match((await call(a.path, b)).location, /authError=google/);
  assert.match((await call(a.path)).location, /authError=google/);
  assert.match((await call(a.path + '&error=access_denied', a)).location, /authError=cancelled/);
  advance(600_000);
  assert.match((await call(b.path, b)).location, /authError=google/);
  assert.equal(exchanges(), 0);
});

test('a cancelled sign-in returns the ordinary outcome until the local flow deadline, independent of clock corrections', async t => {
  let wall = timestamp, elapsed = 0, providerCalls = 0;
  const call = await fixture(t, {
    origin: site, google, now: () => wall, elapsedNow: () => elapsed,
    request() { providerCalls++; throw new Error('Unexpected provider call'); },
  });
  async function begin() {
    const result = await call('/auth/google');
    const state = new URL(result.location).searchParams.get('state');
    return { cookie: result.cookie, path: '/auth/google/callback?error=access_denied&state=' + state };
  }
  const current = await begin();
  wall += 3600 * 1000;
  elapsed += 599_000;
  assert.equal((await call(current.path, current)).location, '/?backend=1&authError=cancelled');
  const next = await begin();
  wall -= 7200 * 1000;
  elapsed += 600_000;
  assert.equal((await call(next.path, next)).location, '/?backend=1&authError=google');
  assert.equal(providerCalls, 0);
});

test('invalid signature or OIDC claims and unsupported or unverified addresses never create a session', async t => {
  const { call, begin } = await provider(t);
  const kku = 'synthetic@kkumail.com';
  const badKey = (await generateKeyPair('RS256')).privateKey;
  for (const [patch, reason, key] of [
    [{}, 'google', badKey], [{ nonce: 'wrong' }, 'google'], [{ aud: 'other' }, 'google'],
    [{ azp: 'other' }, 'google'], [{ iss: 'https://other.invalid' }, 'google'], [{ exp: 1 }, 'google'],
    [{ email_verified: 'true' }, 'blocked'], [{ email_verified: false }, 'blocked'],
    [{ email: kku }, 'blocked'], [{ email: kku, hd: 'other.invalid' }, 'blocked'],
    [{ email: 'user@kkumail.com.other.invalid', hd: 'kkumail.com' }, 'blocked'],
    [{ email: 'test@kku.ac.th', hd: 'kku.ac.th' }, 'blocked'], [{ email: 'user@other.invalid' }, 'blocked'],
  ]) {
    const flow = await begin(patch, key);
    const result = await call(flow.path, flow);
    assert.equal(result.location, '/?backend=1&authError=' + reason);
    assert.equal(result.cookies.length, 1);
    assert.match(result.cookies[0], /-flow=;.*Max-Age=0/);
  }
});
