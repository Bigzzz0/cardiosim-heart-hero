import assert from 'node:assert/strict';
import test from 'node:test';
import { chooseFixture } from '../../backend/session';

test('a stalled demo sign-in response body never binds the tab; a successful retry can', async t => {
  const properties = ['sessionStorage', 'localStorage'] as const;
  const original = properties.map(key => Object.getOwnPropertyDescriptor(globalThis, key));
  const values = new Map<string, string>();
  for (const key of properties) Object.defineProperty(globalThis, key, {
    configurable: true,
    value: { getItem: (name: string) => values.get(name) ?? null, setItem: (name: string, value: string) => values.set(name, value) },
  });
  t.after(() => {
    for (const [i, key] of properties.entries()) {
      const descriptor = original[i];
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  });
  const marker = 'cardiosim.backend.tab.v1';
  const kku = { id: 'demo:kku', email: 'kku@example.invalid', accountType: 'kku', role: 'player' };
  const gmail = { id: 'demo:gmail', email: 'gmail@example.invalid', accountType: 'gmail', role: 'player' };
  let readBody!: () => void, resolveLate!: (payload: { user: typeof kku }) => void;
  const reading = new Promise<void>(resolve => { readBody = resolve; });
  const lateBody = new Promise<{ user: typeof kku }>(resolve => { resolveLate = resolve; });
  let firstSignal: AbortSignal | null | undefined;
  let attempt = 0;
  t.mock.method(globalThis, 'fetch', async (url: string, init?: RequestInit) => {
    assert.equal(url, '/api/cardiosim/v1/auth/demo');
    assert.equal(init?.method, 'POST');
    if (++attempt === 1) {
      firstSignal = init?.signal;
      const response = Response.json({});
      response.json = () => { readBody(); return lateBody; };
      return response;
    }
    return Response.json({ user: gmail });
  });
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const first = chooseFixture('kku');
  await reading;
  t.mock.timers.tick(8000);
  await assert.rejects(first, /backend request cancelled/);
  assert.equal(firstSignal?.aborted, true);
  assert.equal(values.get(marker), undefined);
  assert.deepEqual(await chooseFixture('gmail'), gmail);
  resolveLate({ user: kku });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(values.get(marker), gmail.id);
});
