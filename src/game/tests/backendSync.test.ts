import assert from 'node:assert/strict';
import test from 'node:test';
import { createBackendSync, type BackendUser, type GameplayEvent, type ProgressRecord } from '../../backend/sync';

class MemoryStorage implements Storage {
  readonly records = new Map<string, string>();
  get length() { return this.records.size; }
  key(i: number) { return [...this.records.keys()][i] ?? null; }
  clear() { this.records.clear(); }
  setItem(k: string, s: string) { this.records.set(k, s); }
  getItem(k: string) { return this.records.get(k) ?? null; }
  removeItem(k: string) { this.records.delete(k); }
}

test('restored round remains committed when its journal write fails and next sync honors the IDB receipt', async () => {
  class InterruptedJournal extends MemoryStorage {
    fail = false;
    override setItem(key: string, value: string) {
      if (this.fail) throw new DOMException('quota/interruption after restore', 'QuotaExceededError');
      super.setItem(key, value);
    }
  }
  const storage = new InterruptedJournal();
  let restored: { serverRevision: number; localRevision: number } | undefined;
  let dirty = false;
  let localRevision = 4;
  let serverRevision = 2;
  const puts: [number, number][] = [];
  const options = {
    storage,
    fetch: async (_: RequestInfo | URL, init?: RequestInit) => {
      const sent: ProgressRecord = requestData(init);
      puts.push([sent.revision, sent.data.cursor]);
      return sent.revision === serverRevision
        ? Response.json({ roundId: sent.roundId, revision: ++serverRevision }) : new Response(null, { status: 409 });
    },
    source: {
      read: async () => restored ? [{ record: progress(restored.serverRevision, 8), localRevision, dirty, confirmed: restored }] : [],
      acknowledge: async () => { dirty = false; },
    },
  };
  const orig = createBackendSync(kku, options);
  assert.equal(await orig.adoptRevision('round-1', 1), true);
  assert.equal(await orig.queueProgress(progress(1, 3), localRevision), true);
  assert.equal((await orig.flush()).state, 'conflict');
  assert.equal(await orig.reconcileRemote('round-1', 1, serverRevision, async () => {
    // The course record and preservation copy have committed together before
    // localStorage fails, as if the browser shut down between the two stores.
    restored = { serverRevision, localRevision: ++localRevision };
    storage.fail = true;
    return localRevision;
  }, true), true);
  assert.equal(orig.inspectRound('round-1').revision, 1);
  orig.dispose();

  storage.fail = false;
  const reopened = createBackendSync(kku, options);
  assert.equal((await reopened.flush()).state, 'synced');
  assert.equal(reopened.inspectRound('round-1').revision, 2);
  assert.deepEqual(puts, [[1, 3]], 'never submit obsolete conflict after the committed restore');

  // A newer normal edit is submitted against the recovered base. A later
  // actual conflict after a second device advances the server stays visible.
  localRevision++; dirty = true;
  assert.equal((await reopened.flush()).state, 'synced');
  assert.deepEqual(puts[puts.length - 1], [2, 8]);
  assert.equal(reopened.inspectRound('round-1').revision, 3);
  localRevision++; dirty = true;
  serverRevision++;
  assert.equal((await reopened.flush()).state, 'conflict');
  assert.equal((await reopened.flush()).state, 'conflict');
  assert.deepEqual(puts[puts.length - 1], [3, 8]);
});

const kku: BackendUser = { id: 'demo:kku', email: 'demo@example.invalid', accountType: 'kku', role: 'player' };
const gmail: BackendUser = { ...kku, id: 'demo:gmail', accountType: 'gmail' };
const mistake = (eventId = 'evt-1'): GameplayEvent => ({
  roundId: 'round-1', attemptId: 'attempt-1', eventId, caseId: 'case-01', stageId: 'ASSESSMENT',
  kind: 'wrong_target', itemId: 'stethoscope', targetId: 'head', atMs: 1_778_000_000_000,
});
const progress = (revision = 0, cursor = 2): ProgressRecord => ({
  roundId: 'round-1', revision,
  data: {
    step: 'pre', cursor, reviewed: [], selectedLesson: 1, version: 'final-1', sent: [],
    preAnswers: { '1': 'ก', '2': 'ข' }, postAnswers: {}, confidenceBefore: { '1': 0 },
    surveyScores: { q1: 3 }, cases: [],
  },
});
const ok = (data: unknown) => Response.json(data);
const failure = (status: number) => Response.json({ error: 'test' }, { status });
const requestData = (init?: RequestInit) => JSON.parse(String(init?.body));

test('ordinary ACK confirmed in IndexedDB does not resubmit an old request after journal interruption', async () => {
  class InterruptedJournal extends MemoryStorage {
    fail = false;
    override setItem(key: string, value: string) {
      if (this.fail) throw new DOMException('failed after ACK receipt', 'QuotaExceededError');
      super.setItem(key, value);
    }
  }
  const storage = new InterruptedJournal();
  let confirmed: { serverRevision: number; localRevision: number } | undefined;
  let dirty = true;
  let server = 1;
  let localRevision = 14;
  const calls: number[] = [];
  const options = {
    storage,
    fetch: async (_: RequestInfo | URL, init?: RequestInit) => {
      const { roundId, revision } = requestData(init);
      calls.push(revision);
      return revision === server ? ok({ roundId, revision: ++server }) : failure(409);
    },
    source: {
      read: async () => [{ record: progress(confirmed?.serverRevision ?? 1), localRevision, dirty, confirmed }],
      acknowledge: async (_: string, write: number, revision: number) => {
        if (!confirmed) storage.fail = true;
        confirmed = { serverRevision: revision, localRevision: write };
        dirty = localRevision !== write;
      },
    },
  };
  const original = createBackendSync(kku, options);
  await original.flush();
  assert.deepEqual(confirmed, { serverRevision: 2, localRevision: 14 });
  assert.equal(original.revision('round-1'), 1, 'journal is still from before the ACK');
  original.dispose();
  storage.fail = false;
  server = 3; // A valid newer save from another browser.
  const reopened = createBackendSync(kku, options);
  assert.equal((await reopened.flush()).state, 'synced');
  assert.deepEqual(calls, [1], 'acked payload is never resent after reopening');
  assert.equal(reopened.revision('round-1'), 2);
  localRevision++; dirty = true;
  assert.equal((await reopened.flush()).state, 'conflict', 'a new local edit conflicts normally with the newer server');
  assert.deepEqual(calls, [1, 2]);
});

test('a noncooperative event response body cannot block subsequent progress indefinitely', async () => {
  const storage = new MemoryStorage();
  let onInitialPut!: () => void;
  const initialPut = new Promise<void>(resolve => { onInitialPut = resolve; });
  let eventCalls = 0;
  let timedOutSignal: AbortSignal | undefined | null;
  const putCursors: number[] = [];
  const sync = createBackendSync(kku, { storage, requestTimeoutMs: 30, fetch: async (url, init) => {
    if (String(url).endsWith('/events')) {
      if (++eventCalls > 1) return ok({ accepted: ['evt-1'] });
      const response = ok({ accepted: [] });
      timedOutSignal = init?.signal;
      response.json = () => new Promise(() => {}); // ignores even a canceled fetch signal
      return response;
    }
    const sent: ProgressRecord = requestData(init);
    putCursors.push(sent.data.cursor);
    onInitialPut();
    return ok({ roundId: sent.roundId, revision: sent.revision + 1 });
  } });
  assert.equal(sync.queueEvent(mistake()), true);
  await sync.queueProgress(progress(0, 2), 1);
  const flushing = sync.flush();
  await initialPut;
  await sync.queueProgress(progress(1, 3), 2);
  assert.equal((await flushing).state, 'offline');
  assert.equal(timedOutSignal?.aborted, true);
  assert.deepEqual(putCursors, [2, 3]);
  assert.equal((await sync.flush()).state, 'synced');
  assert.equal(eventCalls, 2);
});

test('new progress is sent before an ongoing backlog of valid events finishes', async () => {
  const storage = new MemoryStorage();
  let releaseEvents!: () => void, sawSecondBatch!: () => void, sawNewProgress!: () => void;
  const acceptSecond = new Promise<void>(resolve => { releaseEvents = resolve; });
  const secondBatch = new Promise<void>(resolve => { sawSecondBatch = resolve; });
  const newProgress = new Promise<void>(resolve => { sawNewProgress = resolve; });
  let eventBatches = 0;
  const progressCursors: number[] = [];
  const sync = createBackendSync(kku, { storage, requestTimeoutMs: 2000, fetch: async (url, init) => {
    if (String(url).endsWith('/events')) {
      if (++eventBatches === 2) { sawSecondBatch(); await acceptSecond; }
      const events: GameplayEvent[] = requestData(init).events;
      return ok({ accepted: events.map(event => event.eventId) });
    }
    const sent: ProgressRecord = requestData(init);
    progressCursors.push(sent.data.cursor);
    if (sent.data.cursor === 3) sawNewProgress();
    return ok({ roundId: sent.roundId, revision: sent.revision + 1 });
  } });
  for (let i = 0; i < 205; i++) assert.equal(sync.queueEvent(mistake('valid-' + i)), true);
  await sync.queueProgress(progress(0, 2), 1);
  const complete = sync.flush();
  await secondBatch;
  try {
    await sync.queueProgress(progress(1, 3), 2);
    const submitted = await Promise.race([
      newProgress.then(() => true),
      new Promise<false>(resolve => setTimeout(() => resolve(false), 150)),
    ]);
    assert.equal(submitted, true, 'updated course save should not wait for the held event response');
    assert.equal(eventBatches, 2);
  } finally { releaseEvents(); }
  assert.equal((await complete).state, 'synced');
  assert.deepEqual(progressCursors, [2, 3]);
  assert.equal(eventBatches, 3);
});

test('progress pull follows opaque cursors beyond 50 without putting any round IDs in URLs', async () => {
  const input = Array.from({ length: 111 }, (_, i) => ({
    ...progress(i + 1), roundId: 'round-' + String(i + 1).padStart(3, '0'),
  }));
  const cursors: (string | null)[] = [];
  const sync = createBackendSync(kku, { storage: new MemoryStorage(), fetch: async (url, init) => {
    assert.equal(url, '/api/cardiosim/v1/progress');
    assert.equal(init?.method, 'GET');
    assert.equal(init.body, undefined);
    const headers = new Headers(init.headers);
    assert.equal(headers.get('X-Cardiosim-Owner'), kku.id);
    const cursor = headers.get('X-Cardiosim-After');
    cursors.push(cursor);
    if (!cursor) return ok({ rounds: input.slice(0, 50), nextCursor: 'c2Vjb25k' });
    if (cursor === 'c2Vjb25k') return ok({ rounds: input.slice(50, 100), nextCursor: 'dGhpcmQ' });
    return ok({ rounds: input.slice(100), nextCursor: null });
  } });
  assert.deepEqual((await sync.pull()).map(round => round.roundId), input.map(round => round.roundId));
  assert.deepEqual(cursors, [null, 'c2Vjb25k', 'dGhpcmQ']);
  assert.equal(sync.status().state, 'synced');
});

test('a failed or looping paged pull never returns partial rounds and may be retried from page one', async () => {
  let behavior: 'offline' | 'loop' | 'duplicate' | 'malformed' | 'healthy' = 'offline';
  const cursors: (string | null)[] = [];
  const first = progress(1);
  const more = { ...progress(2), roundId: 'round-2' };
  const sync = createBackendSync(kku, { storage: new MemoryStorage(), fetch: async (_, init) => {
    const cursor = new Headers(init?.headers).get('X-Cardiosim-After');
    cursors.push(cursor);
    if (!cursor) return ok({ rounds: [first], nextCursor: 'bW9yZQ' });
    if (behavior === 'offline') return failure(503);
    if (behavior === 'loop') return ok({ rounds: [more], nextCursor: cursor });
    if (behavior === 'duplicate') return ok({ rounds: [first], nextCursor: null });
    if (behavior === 'malformed') return ok({ rounds: [more], nextCursor: '!wrong' });
    return ok({ rounds: [more], nextCursor: null });
  } });
  await assert.rejects(sync.pull(), /offline/);
  assert.equal(sync.status().state, 'offline');
  for (const mode of ['loop', 'duplicate', 'malformed'] as const) {
    behavior = mode;
    await assert.rejects(sync.pull(), /invalid/);
    assert.equal(sync.status().state, 'invalid');
  }
  behavior = 'healthy';
  assert.deepEqual((await sync.pull()).map(row => row.roundId), ['round-1', 'round-2']);
  assert.deepEqual(cursors, [null, 'bW9yZQ', null, 'bW9yZQ', null, 'bW9yZQ', null, 'bW9yZQ', null, 'bW9yZQ']);
  assert.equal(sync.status().state, 'synced');
});

test('the overall restore deadline cancels a pending page without applying a partial read or fetching more', async () => {
  const first = progress(1);
  const more = { ...progress(2), roundId: 'round-2' };
  const cursors: (string | null)[] = [];
  let lateSignal: AbortSignal | null | undefined;
  let returnLate!: (response: Response) => void;
  let waiting = true;
  const responseAfterDeadline = new Promise<Response>(resolve => { returnLate = resolve; });
  const sync = createBackendSync(kku, {
    storage: new MemoryStorage(), requestTimeoutMs: 2_000, restoreTimeoutMs: 45,
    fetch: async (_, init) => {
      const cursor = new Headers(init?.headers).get('X-Cardiosim-After');
      cursors.push(cursor);
      if (!cursor) return ok({ rounds: [first], nextCursor: 'bW9yZQ' });
      if (waiting) { lateSignal = init?.signal; return responseAfterDeadline; }
      return ok({ rounds: [more], nextCursor: null });
    },
  });
  await assert.rejects(sync.pull(), /offline/);
  assert.equal(sync.status().state, 'offline');
  assert.equal(lateSignal?.aborted, true);
  assert.equal(sync.revision(first.roundId), 0);
  assert.deepEqual(cursors, [null, 'bW9yZQ']);
  // The fetch adapter ignores abort. Its eventual response still cannot run
  // another cursor or install any of the earlier snapshots.
  waiting = false;
  returnLate(ok({ rounds: [more], nextCursor: 'c3RvcA' }));
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(cursors, [null, 'bW9yZQ']);
  assert.deepEqual((await sync.pull()).map(round => round.roundId), [first.roundId, more.roundId]);
  assert.deepEqual(cursors, [null, 'bW9yZQ', null, 'bW9yZQ']);
  assert.equal(sync.status().state, 'synced');
});

const webLocks = typeof navigator === 'undefined' ? undefined : navigator.locks;

test('a peer tab can delay restore only until the lock wait expires, not mutate it later', { skip: !webLocks }, async () => {
  const lockManager = webLocks!;
  const key = 'cardiosim.backend.v1:user:demo%3Akku:round:round-1';
  let grantPeer!: () => void, releasePeer!: () => void;
  const present = new Promise<void>(resolve => { grantPeer = resolve; });
  const release = new Promise<void>(resolve => { releasePeer = resolve; });
  const peer = lockManager.request(key, () => { grantPeer(); return release; });
  await present;
  try {
    const sync = createBackendSync(kku, { storage: new MemoryStorage(), lockManager, lockTimeoutMs: 25 });
    let replacements = 0;
    const replace = async () => { replacements++; return 2; };
    assert.equal(await sync.reconcileRemote('round-1', 0, 1, replace), false);
    assert.equal(sync.revision('round-1'), 0);
    assert.equal(replacements, 0);
    releasePeer();
    await peer;
    assert.equal(await sync.reconcileRemote('round-1', 0, 1, replace), true);
    assert.equal(replacements, 1);
    assert.equal(sync.revision('round-1'), 1);
  } finally {
    releasePeer();
    await peer;
  }
});

test('the lock wait deadline does not cancel a replacement once its commit has begun', async () => {
  const sync = createBackendSync(gmail, {
    storage: new MemoryStorage(), lockManager: webLocks, lockTimeoutMs: 25,
  });
  let started!: () => void, finish!: () => void;
  const saving = new Promise<void>(resolve => { started = resolve; });
  const complete = new Promise<void>(resolve => { finish = resolve; });
  const restore = sync.reconcileRemote('round-1', 0, 1, async () => { started(); await complete; return 2; });
  await saving;
  try {
    assert.equal(await Promise.race([
      restore.then(() => 'finished'),
      new Promise<string>(resolve => setTimeout(() => resolve('still saving'), 60)),
    ]), 'still saving');
  } finally { finish(); }
  assert.equal(await restore, true);
  assert.equal(sync.revision('round-1'), 1);
});

test('a canceled fallback restore cannot retire a background save waiting on the same round', async () => {
  const sync = createBackendSync(kku, { storage: new MemoryStorage(), lockTimeoutMs: 25 });
  let entered!: () => void, release!: () => void;
  const active = new Promise<void>(resolve => { entered = resolve; });
  const held = new Promise<void>(resolve => { release = resolve; });
  const first = sync.reconcileRemote('round-1', 0, 1, async () => { entered(); await held; return null; });
  await active;
  let called = false;
  const waiting = sync.reconcileRemote('round-1', 0, 1, async () => { called = true; return 2; });
  const save = sync.queueProgress(progress(), 1);
  try {
    assert.equal(await waiting, false);
    assert.equal(sync.status().state, 'pending');
  } finally { release(); }
  assert.equal(await first, false);
  assert.equal(await save, true);
  assert.equal(called, false);
  assert.equal(sync.inspectRound('round-1').pending, true);
  assert.equal(sync.revision('round-1'), 0);
});

test('fallback journal survives reload and sends only exact events for the original authenticated owner', async () => {
  class FullStorage extends MemoryStorage {
    override setItem(key: string, value: string) {
      if (key.includes(':event:')) throw new DOMException('quota', 'QuotaExceededError');
      super.setItem(key, value);
    }
  }
  const storage = new FullStorage();
  const records = new Map<string, Map<string, GameplayEvent>>();
  const state = (scope: string) => {
    if (!records.has(scope)) records.set(scope, new Map());
    return records.get(scope)!;
  };
  const eventJournal = {
    put: async (scope: string, event: GameplayEvent) => { state(scope).set(event.eventId, event); },
    list: async (scope: string) => [...state(scope).values()],
    count: async (scope: string) => state(scope).size,
    removeAccepted: async (scope: string, accepted: GameplayEvent[]) => {
      for (const event of accepted) if (JSON.stringify(state(scope).get(event.eventId)) === JSON.stringify(event))
        state(scope).delete(event.eventId);
    },
  };
  const writes: string[] = [];
  const options = { storage, eventJournal, fetch: async (_: RequestInfo | URL, init?: RequestInit) => {
    const events: GameplayEvent[] = requestData(init).events;
    writes.push(...events.map(event => event.eventId));
    return ok({ accepted: events.map(event => event.eventId) });
  } };
  const guest = createBackendSync(null, options);
  const old = createBackendSync(kku, options);
  assert.equal(guest.queueEvent(mistake('guest-event')), false);
  assert.equal(old.queueEvent(mistake('account-event')), false);
  await Promise.resolve();
  guest.dispose(); old.dispose();
  assert.equal(state('guest').size, 1);
  assert.equal(state('user:' + encodeURIComponent(kku.id)).size, 1);
  assert.equal((await createBackendSync(gmail, options).flush()).state, 'synced');
  assert.deepEqual(writes, []);
  assert.equal((await createBackendSync(kku, options).flush()).state, 'synced');
  assert.deepEqual(writes, ['account-event']);
  assert.equal(state('user:' + encodeURIComponent(kku.id)).size, 0);
  assert.equal(state('guest').size, 1);
});

test('Guest event survives reload locally, does not contact the server or follow the next account', async () => {
  const storage = new MemoryStorage();
  const target = new EventTarget();
  let calls = 0;
  const fetch = async () => { calls++; return failure(401); };
  const guest = createBackendSync(null, { storage, target, fetch });
  guest.listen();
  guest.listen();
  target.dispatchEvent(new CustomEvent('cardiosim:telemetry', { detail: mistake() }));
  target.dispatchEvent(new Event('online'));
  assert.equal((await guest.flush()).state, 'local');
  assert.deepEqual(await guest.pull(), []);
  assert.equal(storage.length, 1);
  assert.deepEqual(JSON.parse([...storage.records.values()][0]), mistake());
  guest.dispose();
  target.dispatchEvent(new CustomEvent('cardiosim:telemetry', { detail: mistake('evt-2') }));
  const signed = createBackendSync(gmail, { storage, fetch });
  assert.equal((await signed.flush()).pending, 0);
  assert.equal(storage.length, 1);
  assert.equal(calls, 0);
});

test('offline event replay binds to original session, allowlists fields and deletes only acknowledged IDs', async () => {
  const storage = new MemoryStorage();
  const offline = createBackendSync(kku, { storage, fetch: async () => { throw Error('offline'); } });
  const details = { ...mistake(), studentId: 'secret', name: 'secret', coordinates: [1, 2] };
  assert.equal(offline.queueEvent(details), true);
  assert.equal(offline.queueEvent(mistake()), true);
  assert.equal(offline.queueEvent(mistake('evt-2')), true);
  assert.deepEqual(await offline.flush(), { pending: 2, conflict: false, state: 'offline', durability: 'queued' });
  offline.dispose();
  const other = createBackendSync(gmail, { storage });
  assert.equal(other.status().pending, 0);
  assert.equal([...storage.records.values()].join().includes('secret'), false);
  const posted: GameplayEvent[][] = [];
  const sync = createBackendSync(kku, { storage, fetch: async (url, init) => {
    assert.equal(url, '/api/cardiosim/v1/events');
    assert.equal(init?.method, 'POST');
    assert.equal(new Headers(init.headers).get('X-Cardiosim-Owner'), kku.id);
    assert.equal(init.credentials, 'same-origin');
    assert.equal(init.redirect, 'error');
    posted.push(requestData(init).events);
    if (posted.length === 1) return failure(403);
    return ok({ accepted: posted.length === 2 ? ['evt-1'] : ['evt-2'] });
  } });
  assert.equal((await sync.flush()).state, 'session');
  assert.equal(sync.status().pending, 2);
  assert.equal((await sync.flush()).pending, 1);
  assert.equal((await sync.flush()).state, 'synced');
  assert.deepEqual(posted, [[mistake(), mistake('evt-2')], [mistake(), mistake('evt-2')], [mistake('evt-2')]]);
  assert.equal(storage.length, 0);
});

test('lost response retries the exact first PUT after reload; latest edit then uses the acknowledged revision', async () => {
  const storage = new MemoryStorage();
  const outbound: ProgressRecord[] = [];
  let synced: ProgressRecord | undefined;
  const fetch: typeof globalThis.fetch = async (url, init) => {
    assert.equal(url, '/api/cardiosim/v1/progress');
    assert.equal(init?.method, 'PUT');
    const sent = requestData(init);
    outbound.push(sent);
    if (!synced) {
      synced = { ...sent, revision: 1 };
      throw new Error('lost response'); // The authoritative write did commit.
    }
    if (synced.revision === sent.revision + 1) assert.deepEqual(sent.data, synced.data);
    else assert.equal(sent.revision, synced.revision);
    synced = { ...sent, revision: sent.revision + 1 };
    return ok(synced);
  };
  const old = createBackendSync(kku, { storage, fetch });
  const detail = { ...progress(), data: { ...progress().data, student: { name: 'secret' }, feedbackText: 'secret' } };
  assert.equal(await old.queueProgress(detail), true);
  assert.equal((await old.flush()).state, 'offline');
  await old.queueProgress(progress(0, 3));
  await old.queueProgress(progress(0, 4));
  assert.equal([...storage.records.values()].join().includes('secret'), false);
  old.dispose();
  const sync = createBackendSync(kku, { storage, fetch });
  assert.equal((await sync.flush()).state, 'synced');
  assert.deepEqual(outbound, [progress(), progress(), progress(1, 4)]);
  assert.equal(sync.revision('round-1'), 2);
  assert.equal(await sync.queueProgress(progress(1, 0)), false);
  assert.equal(createBackendSync(gmail, { storage }).revision('round-1'), 0);
});

test('pull is read-only and stale revision conflicts persist without replacing other local edits', async () => {
  const storage = new MemoryStorage();
  let writes = 0;
  const fetch: typeof globalThis.fetch = async (_, init) => {
    if (init?.method === 'GET') return ok({ rounds: [progress(5)] });
    writes++;
    return failure(409);
  };
  const sync = createBackendSync(kku, { storage, fetch });
  const [remote] = await sync.pull();
  assert.equal(sync.revision(remote.roundId), 0);
  assert.equal(await sync.adoptRevision(remote.roundId, remote.revision), true);
  assert.equal(await sync.queueProgress(progress(5, 3)), true);
  assert.equal(await sync.adoptRevision(remote.roundId, 6), false);
  assert.deepEqual(await sync.flush(), { pending: 1, conflict: true, state: 'conflict', durability: 'queued' });
  const reloaded = createBackendSync(kku, { storage, fetch });
  assert.equal((await reloaded.flush()).state, 'conflict');
  assert.equal(writes, 1);
  assert.equal(reloaded.revision('round-1'), 5);
  assert.equal(await reloaded.queueProgress(progress(6, 4)), false);
  assert.equal(await reloaded.adoptRevision('round-1', 6), false);
});

test('events arriving during a pending flush are not stranded, and disposal prevents new writes', async () => {
  const storage = new MemoryStorage();
  const batches: string[][] = [];
  const sync = createBackendSync(kku, { storage, fetch: async (_, init) => {
    const batch = requestData(init).events.map((event: GameplayEvent) => event.eventId);
    batches.push(batch);
    if (batches.length === 1) {
      await Promise.resolve();
      sync.queueEvent(mistake('evt-2'));
    }
    return ok({ accepted: batch });
  } });
  sync.queueEvent(mistake());
  const a = sync.flush(), b = sync.flush();
  assert.equal(a, b);
  assert.equal((await b).pending, 0);
  assert.deepEqual(batches, [['evt-1'], ['evt-2']]);
  sync.dispose();
  assert.equal(sync.queueEvent(mistake('late')), false);
});

test('invalid telemetry, unbounded answers and unavailable local storage fail without transmission', async () => {
  let calls = 0;
  const storage = new MemoryStorage();
  const sync = createBackendSync(kku, { storage, fetch: async () => { calls++; return failure(400); } });
  assert.equal(sync.queueEvent({ ...mistake(), itemId: 'Name in a free-form note' }), false);
  assert.equal(sync.queueEvent({ ...mistake(), targetId: 'a'.repeat(257) }), false);
  const modified = progress();
  modified.data.preAnswers['1'] = 'free-form';
  assert.equal(await sync.queueProgress(modified), false);
  assert.equal(sync.status().state, 'invalid');
  storage.setItem = () => { throw new Error('quota'); };
  assert.equal(await sync.queueProgress(progress()), false);
  assert.equal(sync.status().state, 'storage');
  assert.equal((await sync.flush()).state, 'storage');
  assert.equal(storage.length, 0);
  await sync.flush();
  assert.equal(calls, 0);
});

test('a committed source is never reported as synced while the outbox write is blocked; reload repairs it', async () => {
  const storage = new MemoryStorage();
  const realSet = storage.setItem.bind(storage);
  storage.setItem = () => { throw new Error('quota'); };
  let candidate: { record: ProgressRecord; localRevision: number } | undefined = { record: progress(), localRevision: 4 };
  const outgoing: ProgressRecord[] = [];
  const acknowledgments: number[][] = [];
  const source = {
    read: async () => candidate ? [candidate] : [],
    acknowledge: async (id: string, local: number, server: number, base: number) => {
      assert.equal(id, 'round-1');
      acknowledgments.push([local, server, base]);
      candidate = undefined;
    },
  };
  const opts = { storage, source, fetch: async (_: RequestInfo | URL, init?: RequestInit) => {
    const record: ProgressRecord = requestData(init);
    outgoing.push(record);
    return ok({ roundId: record.roundId, revision: record.revision + 1 });
  } };
  const blocked = createBackendSync(kku, opts);
  assert.equal(blocked.status().durability, 'blocked');
  assert.equal(await blocked.queueProgress(progress(), 4), false);
  assert.equal((await blocked.flush()).state, 'storage');
  assert.deepEqual(outgoing, []);
  blocked.dispose();
  storage.setItem = realSet;
  const repaired = createBackendSync(kku, opts);
  assert.equal(repaired.status().durability, 'blocked');
  assert.equal((await repaired.flush()).durability, 'confirmed');
  assert.deepEqual(outgoing, [progress()]);
  assert.deepEqual(acknowledgments, [[4, 1, 0]]);
  assert.equal((await repaired.flush()).durability, 'confirmed');
  assert.deepEqual(outgoing, [progress()]);
});

test('invalid event does not stall healthy event/progress, and invalid progress does not stall events', async () => {
  const storage = new MemoryStorage();
  const accepted: string[] = [];
  let writes = 0;
  const sync = createBackendSync(kku, { storage, fetch: async (url, init) => {
    const body = requestData(init);
    if (String(url).endsWith('/events')) {
      if (body.events.some((e: GameplayEvent) => e.eventId === 'poison')) return failure(400);
      const ids = body.events.map((e: GameplayEvent) => e.eventId);
      accepted.push(...ids);
      return ok({ accepted: ids });
    }
    if (body.roundId === 'bad-round') return failure(400);
    writes++;
    return ok({ roundId: body.roundId, revision: body.revision + 1 });
  } });
  sync.queueEvent(mistake('poison'));
  sync.queueEvent({ ...mistake(), reason: 'out_of_order' });
  await sync.queueProgress({ ...progress(), roundId: 'bad-round' });
  await sync.queueProgress(progress());
  assert.deepEqual(await sync.flush(), { pending: 2, conflict: false, state: 'invalid', durability: 'blocked' });
  assert.deepEqual(accepted, ['evt-1']);
  assert.equal(writes, 1);
  assert.equal(sync.inspectRound('round-1').revision, 1);
});

test('an expired session leaves independent owner data queued for a later real login', async () => {
  const storage = new MemoryStorage();
  let matching = false;
  const changes: string[] = [];
  const fetch: typeof globalThis.fetch = async (url, init) => {
    if (!matching) return failure(401);
    assert.equal(new Headers(init?.headers).get('X-Cardiosim-Owner'), kku.id);
    const data = requestData(init);
    changes.push(String(url).split('/').pop()!);
    return ok(init?.method === 'PUT' ? { roundId: data.roundId, revision: 1 } : { accepted: [mistake().eventId] });
  };
  const first = createBackendSync(kku, { storage, fetch });
  first.queueEvent(mistake());
  await first.queueProgress(progress());
  assert.deepEqual(await first.flush(), { pending: 2, conflict: false, state: 'session', durability: 'queued' });
  first.dispose();
  assert.equal((await createBackendSync(gmail, { storage, fetch }).flush()).pending, 0);
  matching = true;
  assert.equal((await createBackendSync(kku, { storage, fetch }).flush()).durability, 'confirmed');
  assert.deepEqual(changes.sort(), ['events', 'progress']);
});

test('reconciliation requires explicit copy and newer server revision to retire conflicted progress', async () => {
  const storage = new MemoryStorage();
  const sync = createBackendSync(kku, { storage, fetch: async () => failure(409) });
  await sync.queueProgress(progress(), 1);
  await sync.flush();
  assert.equal(sync.inspectRound('round-1').pending, true);
  let copied = 0;
  const copy = async () => { copied++; return 2; };
  assert.equal(await sync.reconcileRemote('round-1', 0, 2, copy), false);
  assert.equal(copied, 0);
  assert.equal(await sync.reconcileRemote('round-1', 0, 2, async () => null, true), false);
  assert.equal(sync.inspectRound('round-1').conflict, true);
  assert.equal(await sync.reconcileRemote('round-1', 0, 2, copy, true), true);
  assert.equal(copied, 1);
  assert.deepEqual(sync.inspectRound('round-1'), { revision: 2, pending: false, conflict: false, localRevision: 2 });
  assert.equal(await sync.reconcileRemote('never-seen', 0, 7, async () => 1), true);
  assert.equal(sync.revision('never-seen'), 7);
});

test('structured event reason and canonical restore dates survive projection', async () => {
  const storage = new MemoryStorage();
  const row = progress();
  row.data.createdAt = '2026-12-17T07:43:03.123Z';
  row.data.sent = ['pre'];
  row.data.sentAt = { pre: '2026-12-17T07:50:31.411Z' };
  row.data.totalTimeSeconds = 75.2;
  row.data.instrumentVersions = { knowledge: 'final-1', confidence: 'rev-2', satisfaction: '1' };
  row.data.cases = [{ caseId: 'case-01', durationMs: 500, attempts: 1, mistakes: 0,
    hints: 0, score: null, completedAt: '2026-12-17T08:02:10.100Z' }];
  const detail: GameplayEvent = { ...mistake(), reason: 'wrong_tool' };
  const sync = createBackendSync(kku, { storage, fetch: async (_, init) => {
    if (init?.method === 'GET') return ok({ rounds: [{ ...row, revision: 1 }] });
    if (init?.method === 'PUT') {
      assert.deepEqual(requestData(init), row);
      return ok({ roundId: row.roundId, revision: 1 });
    }
    assert.deepEqual(requestData(init), { events: [detail] });
    return ok({ accepted: [detail.eventId] });
  } });
  assert.equal(sync.queueEvent(detail), true);
  assert.equal(await sync.queueProgress(row), true);
  assert.equal((await sync.flush()).durability, 'confirmed');
  const [restored] = await sync.pull();
  assert.deepEqual(JSON.parse(JSON.stringify(restored)), { ...row, revision: 1 });
  assert.equal(await sync.queueProgress({ ...row, revision: 1, data: { ...row.data, createdAt: '2026-02-30T00:00:00.000Z' } }), false);
});

test('progressDelayMs coalesces rapid pre-flight progress saves into one PUT and flushes immediately on flush()', async () => {
  const storage = new MemoryStorage();
  const puts: number[] = [];
  const sync = createBackendSync(kku, {
    storage,
    progressDelayMs: 5_000,
    fetch: async (_, init) => {
      assert.equal(init?.method, 'PUT');
      const body = requestData(init) as ProgressRecord;
      puts.push(body.data.cursor);
      return ok({ roundId: body.roundId, revision: body.revision + 1 });
    },
  });
  sync.listen();
  await sync.queueProgress(progress(0, 1), 1);
  await sync.queueProgress(progress(0, 2), 2);
  await sync.queueProgress(progress(0, 5), 3);
  assert.deepEqual(puts, [], 'rapid edits stay coalesced during progressDelayMs');
  assert.equal((await sync.flush()).durability, 'confirmed');
  assert.deepEqual(puts, [5], 'only the latest coalesced snapshot is uploaded');
  assert.equal(sync.revision('round-1'), 1);
  sync.dispose();
});

test('Phase 6B: legacy queue entry without requestSent is treated as potentially sent and replayed before newer edit B', async () => {
  const storage = new MemoryStorage();
  const key = 'cardiosim.backend.v1:user:' + encodeURIComponent(kku.id) + ':round:round-1';
  const snapA = progress(0, 2);
  // Simulate legacy outbox row persisted before `requestSent` existed (server already committed A, ACK was lost)
  storage.setItem(key, JSON.stringify({ revision: 0, request: snapA.data, requestLocal: 1 }));

  let serverRevision = 1;
  let serverData = snapA.data;
  const sentPuts: Array<{ revision: number; cursor: number }> = [];
  const sync = createBackendSync(kku, {
    storage,
    fetch: async (_, init) => {
      const body = requestData(init) as ProgressRecord;
      sentPuts.push({ revision: body.revision, cursor: body.data.cursor });
      // Server idempotent retry check for already-committed revision 0 -> 1
      if (body.revision === 0 && JSON.stringify(body.data) === JSON.stringify(serverData)) {
        return ok({ roundId: body.roundId, revision: 1 });
      }
      if (body.revision !== serverRevision) return failure(409);
      serverRevision++;
      serverData = body.data;
      return ok({ roundId: body.roundId, revision: serverRevision });
    },
  });

  // Newer edit B arrives before flush; must NOT overwrite legacy A
  await sync.queueProgress(progress(0, 7), 2);
  const st = await sync.flush();
  assert.equal(st.state, 'synced');
  assert.equal(sync.revision('round-1'), 2);
  assert.deepEqual(sentPuts, [
    { revision: 0, cursor: 2 },
    { revision: 1, cursor: 7 },
  ], 'must replay legacy A at rev 0 before sending B at rev 1');
  assert.equal(serverData.cursor, 7);
});

test('Phase 6B: quota failure while marking requestSent before PUT aborts PUT without sending and recovers when space returns', async () => {
  class QuotaStorage extends MemoryStorage {
    failWrites = false;
    override setItem(k: string, v: string) {
      if (this.failWrites) throw new DOMException('QuotaExceededError', 'QuotaExceededError');
      super.setItem(k, v);
    }
  }
  const storage = new QuotaStorage();
  const sentPuts: number[] = [];
  const sync = createBackendSync(kku, {
    storage,
    progressDelayMs: 5_000,
    fetch: async (_, init) => {
      const body = requestData(init) as ProgressRecord;
      sentPuts.push(body.data.cursor);
      return ok({ roundId: body.roundId, revision: body.revision + 1 });
    },
  });
  await sync.queueProgress(progress(0, 3), 1);

  // Storage becomes full before flush can persist `requestSent: true`
  storage.failWrites = true;
  const blocked = await sync.flush();
  assert.deepEqual(sentPuts, [], 'must NEVER dispatch PUT if requestSent marker failed to persist');
  assert.equal(blocked.state, 'storage');
  assert.equal(blocked.durability, 'blocked');
  assert.equal(sync.inspectRound('round-1').pending, true);

  // Storage recovers; edit B arrives and coalesces cleanly since A was never sent
  storage.failWrites = false;
  await sync.queueProgress(progress(0, 6), 2);
  const done = await sync.flush();
  assert.equal(done.state, 'synced');
  assert.equal(done.durability, 'confirmed');
  assert.deepEqual(sentPuts, [6], 'unsent A coalesces with B once storage recovers');
  assert.equal(sync.revision('round-1'), 1);
  sync.dispose();
});

test('Phase 6B: two tabs sharing storage preserve in-flight PUT A when ACK is lost and tab 2 edits B', async () => {
  const storage = new MemoryStorage();
  let serverRevision = 0;
  let serverData: ProgressRecord['data'] | undefined;
  let dropFirstAck = true;
  let releaseFirst!: () => void;
  let startedFirst!: () => void;
  const firstInFlight = new Promise<void>(r => { startedFirst = r; });
  const holdFirst = new Promise<void>(r => { releaseFirst = r; });
  const puts: Array<{ revision: number; cursor: number }> = [];

  const serverFetch: typeof fetch = async (_, init) => {
    const body = requestData(init) as ProgressRecord;
    puts.push({ revision: body.revision, cursor: body.data.cursor });
    if (dropFirstAck) {
      dropFirstAck = false;
      startedFirst();
      await holdFirst;
      // Server commits A at rev 1, but network drops response before tab 1 gets it
      serverRevision = 1;
      serverData = body.data;
      throw new Error('network dropped after server commit');
    }
    if (body.revision + 1 === serverRevision && JSON.stringify(body.data) === JSON.stringify(serverData)) {
      return ok({ roundId: body.roundId, revision: serverRevision });
    }
    if (body.revision !== serverRevision) return failure(409);
    serverRevision++;
    serverData = body.data;
    return ok({ roundId: body.roundId, revision: serverRevision });
  };

  const tab1 = createBackendSync(kku, { storage, fetch: serverFetch });
  const tab2 = createBackendSync(kku, { storage, fetch: serverFetch });

  await tab1.queueProgress(progress(0, 2), 1);
  const tab1Flush = tab1.flush();
  await firstInFlight;

  // Tab 2 commits edit B while tab 1's PUT A is in flight
  await tab2.queueProgress(progress(0, 9), 2);
  releaseFirst();
  assert.equal((await tab1Flush).state, 'offline');

  // Reopen / retry on tab 2: MUST replay A at rev 0 (idempotent) then upload B at rev 1 -> rev 2
  const recovered = await tab2.flush();
  assert.equal(recovered.state, 'synced');
  assert.equal(tab2.revision('round-1'), 2);
  assert.equal(serverRevision, 2);
  assert.equal(serverData?.cursor, 9);
  assert.deepEqual(puts, [
    { revision: 0, cursor: 2 },
    { revision: 0, cursor: 2 },
    { revision: 1, cursor: 9 },
  ]);
  tab1.dispose();
  tab2.dispose();
});
