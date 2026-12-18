import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createBackendAuth } from './backend-auth.mjs';
import { googleCallbackForOrigin, kkuDomainsFromList } from './backend-auth-config.mjs';

const check = fileURLToPath(new URL('../scripts/check-google-registration.mjs', import.meta.url));
const origin = 'https://staging.example.invalid';
const host = 'staging.example.invalid';
const registered = origin + '/api/cardiosim/v1/auth/google/callback';
const base = { '--origin': origin, '--registered-callback': registered, '--kku-domains': 'kkumail.com', '--audience': 'external' };
const google = { clientId: 'local-test-client', clientSecret: 'local-test-only' };
const run = (changes = {}) => spawnSync(process.execPath,
  [check, ...Object.entries({ ...base, ...changes }).flat()], { env: {}, encoding: 'utf8', timeout: 5000 });

test('the public preflight and live auth start use the identical callback without a provider call', async () => {
  const checked = run();
  assert.equal(checked.status, 0, checked.stderr);
  assert.ok(checked.stdout.includes('Callback: ' + registered));
  assert.ok(checked.stdout.includes('NOT a live Google'));
  let providerCalls = 0;
  const auth = createBackendAuth({ origin, google, request() { providerCalls++; throw new Error('no network'); } });
  const response = { setHeader() {}, appendHeader() {}, writeHead(status, headers) { this.status = status; this.headers = headers; }, end() {} };
  await auth.handleAuthRequest({ url: '/api/cardiosim/v1/auth/google', method: 'GET', headers: { host } }, response);
  assert.equal(response.status, 303);
  const url = new URL(response.headers.Location);
  assert.equal(url.searchParams.get('redirect_uri'), registered);
  assert.equal(url.searchParams.get('scope'), 'openid email');
  assert.equal(providerCalls, 0);
});

test('domain list from the launcher and preflight is explicit, normalised and never silently Gmail-only', () => {
  assert.deepEqual(kkuDomainsFromList(), ['kkumail.com']);
  assert.deepEqual(kkuDomainsFromList('KKUMAIL.COM, campus.example.edu, kkumail.com'), ['kkumail.com', 'campus.example.edu']);
  for (const list of ['', '  ', 'kkumail.com,', 'gmail.com', 'university', '-invalid.example']) {
    assert.throws(() => kkuDomainsFromList(list), /KKU Workspace domain/);
  }
  assert.throws(() => createBackendAuth({ origin, google: { ...google, kkuDomains: [] } }), /KKU Workspace domain/);
});

test('origin, registered Google callback and declared audience must match this two-account setup', () => {
  for (const input of ['http://staging.example.invalid', origin + '/', origin + '/course']) {
    assert.throws(() => googleCallbackForOrigin(input), /canonical HTTPS origin/);
  }
  for (const [override, diagnostic] of [
    [{ '--registered-callback': registered + '/' }, /Redirect URI mismatch/],
    [{ '--origin': origin + '/' }, /canonical HTTPS origin/],
    [{ '--kku-domains': 'gmail.com' }, /KKU Workspace domain/],
    [{ '--audience': 'internal' }, /External audience/],
    [{ '--extra': 'ignored' }, /Usage:/],
  ]) {
    const result = run(override);
    assert.equal(result.status, 1);
    assert.match(result.stderr, diagnostic);
    assert.equal(result.stdout, '');
  }
});
