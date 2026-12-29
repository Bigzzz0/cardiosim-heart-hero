import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { Readable } from 'node:stream';
import test from 'node:test';
import { createAdminReportLimiter, handleBackendRequest } from './backend-api.mjs';

const origin = 'https://cardiosim.example.invalid';
const player = { id: 'demo:player', email: 'player@example.invalid', accountType: 'gmail', role: 'player' };
const admin = { ...player, id: 'demo:admin', email: 'admin@example.invalid', role: 'admin' };
const other = { ...player, id: 'demo:other', email: 'other@example.invalid' };
const round = {
  roundId: 'first-round', revision: 0,
  data: {
    step: 'pre', selectedLesson: 1, cursor: 0, reviewed: [], version: 'fixture',
    sent: [], preAnswers: {}, postAnswers: {}, cases: [],
  },
};
const events = { events: [{
  eventId: 'first-event', roundId: 'first-round', caseId: 'case-01', stageId: 'ASSESSMENT',
  kind: 'step_success', atMs: 1800000000000,
}] };
const actorId = id => createHmac('sha256', 'test-only-audit-key').update(id).digest('hex');

async function request(path, {
  user = admin, method = 'POST', body = {}, headers, store = {}, onBody, readSession, ...audit
} = {}) {
  let current = user;
  let authChecks = 0;
  const serialized = Buffer.from(JSON.stringify(body));
  const req = Readable.from((async function* () {
    const midpoint = Math.floor(serialized.length / 2);
    yield serialized.subarray(0, midpoint);
    if (onBody) current = onBody();
    yield serialized.subarray(midpoint);
  })());
  req.url = '/api/cardiosim/v1' + path;
  req.method = method;
  req.headers = {
    host: new URL(origin).host, origin, 'content-type': 'application/json',
    'x-cardiosim-owner': user?.id, ...headers,
  };
  const responseHeaders = {};
  let status, data;
  const res = {
    setHeader(key, value) { responseHeaders[key] = value; },
    writeHead(code, values) { status = code; Object.assign(responseHeaders, values); },
    end(payload) { data = JSON.parse(payload); },
  };
  const handled = await handleBackendRequest(req, res, {
    origin, store: { earnedPassPage: async () => [], ...store },
    authenticate() { authChecks++; return readSession ? readSession() : current; },
    ...audit,
  });
  assert.equal(handled, true);
  assert.equal(responseHeaders['Cache-Control'], 'private, no-store');
  return { status, data, responseHeaders, authChecks };
}

test('normal same-origin admin reports accept numeric JSON filters and audit only an opaque actor and outcome', async () => {
  const audit = [];
  const options = {
    auditActorId: actorId, auditAdminAccess: record => audit.push(record),
    store: {
      players(query) {
        assert.deepEqual(query, { q: player.email, accountType: 'gmail', limit: 12, offset: 24,
          issueLimit: 25, issueOffset: 0 });
        return { players: [player] };
      },
      player(query) {
        assert.deepEqual(query, { playerId: player.id, roundId: round.roundId, caseId: 'case-01',
          issueLimit: 25, issueOffset: 0, roundLimit: 25, roundOffset: 0, eventLimit: 25, eventOffset: 0 });
        return { player };
      },
    },
  };
  const roster = await request('/admin/players', {
    ...options, body: { q: player.email, accountType: 'gmail', limit: 12, offset: 24 },
  });
  assert.equal(roster.status, 200);
  assert.equal(roster.authChecks, 3);
  assert.deepEqual(roster.data, { players: [player] });
  const detail = await request('/admin/player', {
    ...options, body: { playerId: player.id, roundId: round.roundId, caseId: 'case-01' },
  });
  assert.deepEqual(detail.data, { player });
  assert.equal(audit.length, 2);
  for (const [i, report] of ['players', 'player'].entries()) {
    const { at, ...event } = audit[i];
    assert.equal(new Date(at).toISOString(), at);
    assert.deepEqual(event, { actor: actorId(admin.id), report, status: 200 });
  }
});

test('admin reports use JSON POST only, with same-origin and typed bounded filters', async () => {
  let reportCalls = 0;
  const store = { players() { reportCalls++; } };
  const legacy = await request('/admin/players', { method: 'GET', store });
  assert.equal(legacy.status, 405);
  assert.equal(legacy.responseHeaders.Allow, 'POST');
  assert.equal((await request('/admin/players?offset=0', { store })).status, 400);
  assert.equal((await request('/admin/players', { headers: { origin: undefined }, store })).status, 403);
  assert.equal((await request('/admin/players', { body: { limit: '12' }, store })).status, 400);
  assert.equal((await request('/admin/players', { body: { q: 'x'.repeat(4096) }, store })).status, 413);
  assert.equal(reportCalls, 0);
});

test('an oversized unfinished report upload receives its size error without keeping the connection open', async () => {
  let started = false;
  const result = await request('/admin/players', {
    headers: { 'content-length': '4097' },
    onBody: () => { started = true; return admin; },
  });
  assert.equal(result.status, 413);
  assert.equal(result.responseHeaders.Connection, 'close');
  assert.deepEqual(result.data, { error: 'invalid_request_body' });
  assert.equal(started, false);
});

test('progress reads a bounded authenticated page using an opaque cursor outside the URL', async () => {
  const firstPage = Array.from({ length: 50 }, (_, i) => ({ roundId: 'round-' + String(i).padStart(3, '0') }));
  const last = firstPage.at(-1).roundId;
  const finalRound = { roundId: 'round-050' };
  const reads = [];
  const store = {
    certificatePage: async () => [],
    roundPage(owner, after, limit) {
      reads.push([owner, after, limit]);
      return after === null ? { rounds: firstPage, nextCursor: last } : { rounds: [finalRound], nextCursor: null };
    },
  };
  const options = { method: 'GET', user: player, store };
  const first = await request('/progress', options);
  assert.equal(first.status, 200);
  assert.deepEqual(first.data.rounds, firstPage);
  assert.equal(first.data.nextCursor, Buffer.from(last).toString('base64url'));
  const next = await request('/progress', { ...options, headers: { 'x-cardiosim-after': first.data.nextCursor } });
  assert.equal(next.status, 200);
  assert.deepEqual(next.data, { rounds: [finalRound], nextCursor: null });
  const invalid = await request('/progress', { ...options, headers: { 'x-cardiosim-after': first.data.nextCursor + '=' } });
  assert.equal(invalid.status, 400);
  assert.deepEqual(invalid.data, { error: 'invalid_progress_cursor' });
  const wrongOwner = await request('/progress', { ...options, headers: {
    'x-cardiosim-owner': other.id, 'x-cardiosim-after': first.data.nextCursor,
  } });
  assert.equal(wrongOwner.status, 403);
  assert.deepEqual(reads, [[player.id, null, 50], [player.id, last, 50]]);
});

test('expired or switched sessions never commit a progress or telemetry write', async () => {
  let commits = 0;
  const store = {
    putRound(user, data) {
      assert.deepEqual(user, player);
      assert.deepEqual(data, round);
      commits++;
      return { saved: true };
    },
    addEvents(user, items) {
      assert.deepEqual(user, player);
      assert.deepEqual(items, events.events);
      commits++;
      return ['first-event'];
    },
  };
  for (const [path, method, body] of [['/progress', 'PUT', round], ['/events', 'POST', events]]) {
    const options = { method, user: player, body, store };
    const expired = await request(path, { ...options, onBody: () => null });
    assert.equal(expired.authChecks, 2);
    assert.equal(expired.status, 401);
    const switched = await request(path, { ...options, onBody: () => other });
    assert.equal(switched.status, 403);
    assert.equal(commits, 0);
  }
  assert.equal((await request('/progress', { method: 'PUT', user: player, body: round, store })).status, 200);
  assert.equal((await request('/events', { user: player, body: events, store })).status, 200);
  assert.equal(commits, 2);
});

test('certificate API rechecks account after body read and accepts no client owner/email/date', async () => {
  let issued = 0;
  const body = { roundId: 'synthetic-round', name: 'Synthetic Student' };
  const certificate = { ...body, email: player.email, issuedAt: '2026-12-29T05:00:00.000Z' };
  const store = { issueCertificate: async (user, input) => {
    assert.deepEqual(user, player); assert.deepEqual(input, body); issued++; return certificate;
  } };
  const options = { method: 'POST', user: player, body, store };
  assert.equal((await request('/certificate', { ...options, onBody: () => other })).status, 403);
  for (const extra of [{ email: 'forged@example.test' }, { owner: other.id }, { issuedAt: certificate.issuedAt }])
    assert.equal((await request('/certificate', { ...options, body: { ...body, ...extra } })).status, 400);
  assert.equal(issued, 0);
  const result = await request('/certificate', options);
  assert.equal(result.status, 200); assert.deepEqual(result.data, { certificate }); assert.equal(issued, 1);
});

test('progress account is rechecked after asynchronous earned-proof preservation before mutation', async () => {
  for (const changed of [null,other]) {
    let subject = player, writes = 0;
    const store = { earnedPassPage: async () => { subject = changed; return []; }, putRound: () => { writes++; } };
    const result = await request('/progress',{method:'PUT',user:player,body:round,store,readSession:()=>subject});
    assert.equal(result.status,changed ? 403 : 401);
    assert.equal(writes,0);
  }
});

test('a report denied after session expiry is not queried and can be audited without raw identity', async () => {
  let reportCalls = 0;
  const records = [];
  const options = {
    store: { players() { reportCalls++; } },
    auditActorId: actorId, auditAdminAccess: record => records.push(record),
  };
  assert.equal((await request('/admin/players', { ...options, onBody: () => null })).status, 401);
  assert.equal((await request('/admin/players', { ...options, user: null })).status, 401);
  assert.equal(reportCalls, 0);
  assert.deepEqual(records.map(({ at, ...record }) => record), [
    { actor: actorId(admin.id), report: 'players', status: 401 },
    { actor: null, report: 'players', status: 401 },
  ]);
});

test('a configured audit sink failure cannot return protected report data', async () => {
  const result = await request('/admin/players', {
    store: { players: () => ({ players: [player] }) },
    auditActorId: actorId, auditAdminAccess() { throw new Error('Audit destination unavailable'); },
  });
  assert.equal(result.status, 503);
  assert.deepEqual(result.data, { error: 'audit_unavailable' });
});

test('a slow audit sink withholds a report on deadline without delaying learner saves', async () => {
  const started = Promise.withResolvers();
  const slow = Promise.withResolvers();
  const auditOptions = {
    auditTimeoutMs: 150, auditActorId: actorId,
    auditAdminAccess(record) {
      if (record.status === 200) started.resolve();
      return slow.promise;
    },
  };
  const report = request('/admin/players', {
    ...auditOptions, store: { players: () => ({ players: [player] }) },
  });
  await started.promise;
  const learner = await request('/progress', {
    ...auditOptions, user: player, method: 'PUT', body: round,
    store: { putRound: () => ({ saved: true }) },
  });
  assert.deepEqual(learner.data, { saved: true });
  const denied = await request('/admin/players', { ...auditOptions, user: null });
  assert.equal(denied.status, 401);
  const outcome = await report;
  assert.equal(outcome.status, 503);
  assert.deepEqual(outcome.data, { error: 'audit_unavailable' });
  slow.resolve();
});

test('logging out while a report awaits audit acknowledgement keeps all rows out of the response', async () => {
  const started = Promise.withResolvers();
  const waiting = Promise.withResolvers();
  let session = admin;
  const statuses = [];
  const report = request('/admin/players', {
    readSession: () => session,
    store: { players: () => ({ players: [player] }) },
    auditActorId: actorId,
    auditAdminAccess(record) {
      statuses.push(record.status);
      if (record.status === 200) {
        started.resolve();
        return waiting.promise;
      }
    },
  });
  await started.promise;
  session = null;
  waiting.resolve();
  const outcome = await report;
  assert.equal(outcome.authChecks, 3);
  assert.equal(outcome.status, 401);
  assert.deepEqual(outcome.data, { error: 'authentication_required' });
  assert.deepEqual(statuses, [200, 401]);
});

test('admin report budget spans list and detail, reports retry time, and recovers independently per admin', async () => {
  let time = 1000;
  let storeReads = 0;
  const store = {
    players() { storeReads++; return { players: [player] }; },
    player() { storeReads++; return { player }; },
  };
  const limitAdminReport = createAdminReportLimiter({ limit: 2, windowMs: 2000, maxActors: 2, now: () => time });
  const options = { store, limitAdminReport };
  const second = { ...admin, id: 'demo:second-admin' };
  const third = { ...admin, id: 'demo:third-admin' };
  assert.equal((await request('/admin/players', options)).status, 200);
  assert.equal((await request('/admin/player', { ...options, body: { playerId: player.id } })).status, 200);
  const limited = await request('/admin/players', options);
  assert.equal(limited.status, 429);
  assert.equal(limited.responseHeaders['Retry-After'], '2');
  assert.equal(storeReads, 2);
  assert.equal((await request('/admin/players', { ...options, user: second })).status, 200);
  assert.equal((await request('/admin/players', { ...options, user: third })).status, 429);
  assert.equal(storeReads, 3);
  time += 2000;
  assert.equal((await request('/admin/players', options)).status, 200);
  assert.equal((await request('/admin/players', { ...options, user: third })).status, 200);
  assert.equal(storeReads, 5);
});

test('list and detail share the process report budget without spending a denied actor’s own quota', async () => {
  let elapsed = 0;
  let reads = 0;
  const store = {
    players() { reads++; return { players: [player] }; },
    player() { reads++; return { player }; },
  };
  const limitAdminReport = createAdminReportLimiter({ limit: 2, globalLimit: 3, windowMs: 4000, now: () => elapsed });
  const options = { store, limitAdminReport };
  const second = { ...admin, id: 'demo:second-admin' };
  const list = (user = admin) => request('/admin/players', { ...options, user });
  const detail = (user = admin) => request('/admin/player', { ...options, user, body: { playerId: player.id } });
  assert.equal((await list()).status, 200);
  assert.equal((await detail()).status, 200);
  assert.equal((await list()).status, 429);
  elapsed = 2000;
  assert.equal((await detail(second)).status, 200);
  const denied = await list(second);
  assert.equal(denied.status, 429);
  assert.deepEqual(denied.data, { error: 'report_rate_limited' });
  assert.equal(denied.responseHeaders['Retry-After'], '2');
  assert.equal(reads, 3);
  elapsed = 4000;
  assert.equal((await list(second)).status, 200);
  const actorLimited = await detail(second);
  assert.equal(actorLimited.status, 429);
  assert.equal(actorLimited.responseHeaders['Retry-After'], '2');
  assert.equal((await detail()).status, 200);
  assert.equal(reads, 5);
});

test('report windows use elapsed time even if the system clock changes', t => {
  let wallTime = Date.UTC(2026, 11, 17);
  t.mock.method(Date, 'now', () => wallTime);
  const limit = createAdminReportLimiter({ limit: 1, globalLimit: 1 });
  assert.equal(limit(admin.id), 0);
  wallTime += 86_400_000;
  assert.ok(limit(admin.id) > 0);
  assert.ok(limit('demo:second-admin') > 0);
  wallTime -= 2 * 86_400_000;
  const remaining = limit(admin.id);
  assert.ok(remaining > 0 && remaining <= 60);
});
