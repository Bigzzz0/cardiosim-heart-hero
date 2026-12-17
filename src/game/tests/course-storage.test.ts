import assert from 'node:assert/strict';
import test from 'node:test';
import { loadRound } from '../../course/session';

function databaseFixture() {
  let closes = 0;
  const db = {
    onversionchange: undefined as (() => void) | undefined,
    onclose: undefined as (() => void) | undefined,
    close() { closes++; },
    transaction() {
      assert.equal(closes, 0, 'never transact against a retired database');
      const tx = {
        oncomplete: undefined as (() => void) | undefined,
        objectStore: () => ({ get: () => ({ result: undefined }) }),
      };
      queueMicrotask(() => tx.oncomplete?.());
      return tx;
    },
  };
  return { db, closes: () => closes };
}

test('course storage closes abandoned opens and reconnects after database lifecycle events', async (t) => {
  function requestFixture() {
    return {
      result: databaseFixture().db,
      onblocked: undefined as (() => void) | undefined,
      onsuccess: undefined as (() => void) | undefined,
    };
  }
  const requests: ReturnType<typeof requestFixture>[] = [];
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
  Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: {
    open() {
      const request = requestFixture();
      requests.push(request);
      return request;
    },
  } });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'indexedDB', previous);
    else Reflect.deleteProperty(globalThis, 'indexedDB');
  });

  const blocked = loadRound('test');
  requests[0].onblocked?.();
  await assert.rejects(blocked, /close other tabs/);
  const retry = loadRound('test');
  const sameConnection = loadRound('test');
  assert.equal(requests.length, 2);

  const abandoned = databaseFixture();
  requests[0].result = abandoned.db;
  requests[0].onsuccess?.();
  assert.equal(abandoned.closes(), 1, 'late success is retired instead of blocking other tabs');

  const first = databaseFixture();
  requests[1].result = first.db;
  requests[1].onsuccess?.();
  assert.deepEqual(await Promise.all([retry, sameConnection]), [undefined, undefined]);
  first.db.onversionchange?.();
  assert.equal(first.closes(), 1, 'a waiting version change can proceed');

  const afterUpgrade = loadRound('test');
  assert.equal(requests.length, 3);
  first.db.onclose?.();
  const joined = loadRound('test');
  assert.equal(requests.length, 3, 'an old event must not retire the new connection');
  const second = databaseFixture();
  requests[2].result = second.db;
  requests[2].onsuccess?.();
  assert.deepEqual(await Promise.all([afterUpgrade, joined]), [undefined, undefined]);

  second.db.onclose?.();
  const afterClose = loadRound('test');
  assert.equal(requests.length, 4);
  requests[3].onsuccess?.();
  assert.equal(await afterClose, undefined);
  requests[3].result.onclose?.();
});
