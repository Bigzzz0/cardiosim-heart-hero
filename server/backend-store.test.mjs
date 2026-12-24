import assert from 'node:assert/strict';
import { chmodSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { strFromU8, unzipSync } from 'fflate';
import { workbookType } from './admin-workbook.mjs';
import { createAdminAuditWriter } from './backend-audit-writer.mjs';
import { handleBackendRequest } from './backend-api.mjs';
import { createBackendStore } from './backend-store.mjs';

// Authentication is injected only into this isolated HTTP test. No Google
// requests, external endpoints, developer account or existing store are used.
const identities = new Map(['kku', 'gmail', 'admin'].map(name => [name, {
  id: 'demo:' + name,
  email: name + '@example.invalid',
  accountType: name === 'gmail' ? 'gmail' : 'kku',
  role: name === 'admin' ? 'admin' : 'player',
}]));
const prefix = '/api/cardiosim/v1';
const progress = '/progress', admin = '/admin/players', events = '/events';
const detail = '/admin/player';
const selection = (name, query = {}) => ({ playerId: 'demo:' + name, ...query });
const withoutNumbers = ({ roundNumber, attemptNumber, ...other }) => other;
const round = {
  roundId: 'round-one', revision: 0,
  data: {
    step: 'post', selectedLesson: 1, cursor: 2, reviewed: [1, 2], version: 'fixture-v1',
    sent: ['pre', 'before', 'lessons'], preAnswers: { 1: 'ก', 3: 'ข' }, preScore: 2,
    postAnswers: { 1: 'ค', 2: 'ง' }, confidenceBefore: { 1: 0, 17: 10 },
    confidenceAfter: {}, surveyScores: { q1: 1, q10: 5 },
    cases: [{ caseId: 'case-01', mistakes: 2, attempts: 3, hints: 0, durationMs: 13001, score: 80 },
      { caseId: 'case-02', mistakes: 0, attempts: 1, hints: 1, durationMs: 987, score: null }],
  },
};
const move = {
  eventId: 'mistake-1', roundId: 'round-one', attemptId: 'try-a', caseId: 'case-01', stageId: 'ASSESSMENT',
  kind: 'wrong_target', itemId: 'stethoscope', targetId: 'head', atMs: 1800000000000,
};

test('admin learning summary pairs submissions within a round across pages and honors account filters', async t => {
  const { send } = await fixture(t);
  await send('kku', progress, { ...round, data: { ...round.data, postScore: 10 } }); // unsent post
  await send('gmail', progress, { ...round, data: {
    ...round.data, step: 'results', sent: ['pre', 'post'], preScore: 0, postScore: 8, cases: [],
  } });
  await send('gmail', events, { events: [{ ...move, roundId: 'no-save' }] });
  const read = async query => (await send('admin', admin, query)).body;
  const { learning, totals } = await read({ limit: 1, offset: 1 });
  assert.equal(totals.roundCount, 3);
  assert.deepEqual(learning, {
    savedRounds: 2, finished: 1, paired: 1, preMean: 0, postMean: 8,
    cases: [
      { caseId: 'case-01', attempts: 1, scored: 1, mean: 80 },
      { caseId: 'case-02', attempts: 1, scored: 0, mean: null },
    ],
  });
  assert.deepEqual((await read({ accountType: 'kku' })).learning,
    { ...learning, savedRounds: 1, finished: 0, paired: 0, preMean: null, postMean: null });
  assert.deepEqual((await read({ q: 'GMAIL@' })).learning, { ...learning, savedRounds: 1, cases: [] });
});

test('Thai first-receipt dates scope roster, daily unique players, stable round numbers, events and exports', async t => {
  let time = new Date('2026-01-31T16:59:59.999Z');
  const { send } = await fixture(t, ':memory:', { store: createBackendStore(':memory:', { now: () => time }) });
  await send('kku', progress, round);
  await send('gmail', progress, round);
  time = new Date('2026-01-31T17:00:00.000Z');
  await send('kku', progress, { ...round, revision: 1, data: { ...round.data, preScore: 8 } });
  await send('kku', events, { events: [move, { ...move, eventId: 'move-2', roundId: 'two' }] });
  await send('kku', progress, { ...round, roundId: 'three' });
  const range = { from: '2026-02-01', to: '2026-02-01' };
  for (const bad of [{ from: '2026-02-29' }, { to: null }, { from: '2026-02-02', to: '2026-02-01' }]) {
    assert.equal((await send('admin', admin, bad)).status, 400);
  }
  const all = (await send('admin', admin, { limit: 1 })).body;
  assert.deepEqual(all.daily, [
    { day: '2026-02-01', players: 1, rounds: 2 }, { day: '2026-01-31', players: 2, rounds: 2 },
  ]);
  const filtered = (await send('admin', admin, range)).body;
  assert.equal(filtered.total, 1);
  assert.equal(filtered.learning.savedRounds, 1);
  assert.deepEqual(filtered.totals, { roundCount: 2, eventCount: 1, mistakeCount: 1 });
  const person = (await send('admin', detail, selection('kku', range))).body;
  assert.deepEqual(person.player.rounds.map(r => r.roundNumber), [2, 3]);
  assert.deepEqual(person.player.events.map(e => e.roundNumber), [2]);
  assert.equal(person.issues[0].count, 1);
  const xlsx = await send('admin', detail, selection('kku', { ...range, format: 'xlsx' }));
  assert.match(strFromU8(unzipSync(xlsx.body)['xl/worksheets/sheet1.xml']), /<c r="B2"><v>2<\/v>/);
  const lookup = { ...range, format: 'xlsx', roundId: round.roundId };
  assert.equal((await send('admin', detail, selection('kku', lookup))).status, 404);
  const roster = await send('admin', admin, { ...range, format: 'xlsx' });
  assert.doesNotMatch(strFromU8(unzipSync(roster.body)['xl/worksheets/sheet1.xml']), /gmail/);
  assert.equal((await send('admin', admin, { from: '2026-02-02' })).body.total, 0);
});

test('paired ratings and numeric research export omit unsent values and identifiers, preserve zero and audit access', async t => {
  const history = [];
  const { send } = await fixture(t, ':memory:', {
    auditActorId: () => 'b'.repeat(64),
    auditAdminAccess: createAdminAuditWriter((line, done) => { history.push(JSON.parse(line)); done(null, line.length); }),
  });
  const confidence = value => Object.fromEntries(Array.from({ length: 17 }, (_, i) => [i + 1, value]));
  const data = { ...round.data, sent: ['pre', 'post', 'before', 'after', 'survey'], preScore: 0, postScore: 8,
    confidenceBefore: confidence(0), confidenceAfter: confidence(7),
    surveyScores: Object.fromEntries(Array.from({ length: 10 }, (_, i) => ['q' + (i + 1), 4])) };
  await send('kku', progress, { ...round, data });
  await send('kku', progress, { ...round, roundId: 'draft', data: { ...data, sent: ['before'], confidenceBefore: confidence(10) } });
  await send('gmail', progress, { ...round, data: { ...data, confidenceBefore: { 1: 5 }, surveyScores: { q1: 1 } } });
  const { evaluation } = (await send('admin', admin, { limit: 1 })).body;
  assert.deepEqual(evaluation, { pairs: 1, beforeMean: 0, afterMean: 7, surveys: 1, satisfaction: 4 });
  const person = (await send('admin', detail, selection('kku', { roundLimit: 1, roundOffset: 1 }))).body;
  assert.equal(person.scores.postMean, 8);
  assert.equal(person.scores.paired, 1);
  const query = { format: 'research_xlsx', q: 'kku@' };
  assert.equal((await send('gmail', admin, query)).status, 403);
  assert.equal((await send('admin', admin, query, { 'X-Cardiosim-Owner': undefined })).status, 403);
  assert.equal((await send('admin', admin, { ...query, limit: 2 })).status, 400);
  assert.equal((await send('admin', admin, { ...query, to: '1000-01-01' })).status, 404);
  const file = await send('admin', admin, query);
  assert.equal(file.status, 200);
  assert.equal(history.at(-1).report, 'research_xlsx');
  const book = unzipSync(file.body);
  const sheet = strFromU8(book['xl/worksheets/sheet1.xml']);
  assert.match(sheet, /<c r="E2"><v>0<\/v>/);
  assert.match(sheet, /<c r="G2"><v>8<\/v>/);
  assert.match(sheet, /<c r="J2"><v>7<\/v>/);
  assert.match(sheet, /<c r="K2"><v>4<\/v>/);
  assert.match(sheet, /<c r="A3"><v>1<\/v>/);
  assert.doesNotMatch(sheet, /r="(?:E3|K3|N3|A4)"/);
  assert.match(strFromU8(book['xl/worksheets/sheet2.xml']), /survey_10/);
  for (const xml of Object.values(book)) assert.doesNotMatch(strFromU8(xml), /example\.invalid|demo:|round-one|draft/);
});

async function fixture(t, file = ':memory:', config = {}) {
  let origin;
  const options = {
    store: config.store ?? createBackendStore(file),
    authenticate: async req => identities.get(req.headers['x-fixture']) ?? null,
    ...config,
  };
  const server = createServer(async (req, res) => {
    if (!(await handleBackendRequest(req, res, options))) res.writeHead(404).end();
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  options.origin = origin = 'http://127.0.0.1:' + server.address().port;
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    options.store.close();
  });
  const send = async (user, path, body, extra = {}) => {
    const headers = {
      'x-fixture': user,
      'X-Cardiosim-Owner': 'demo:' + user,
      'Content-Type': 'application/json',
      Origin: origin,
      ...extra,
    };
    for (const [k, v] of Object.entries(headers)) if (v === undefined) delete headers[k];
    const method = body === undefined ? 'GET' : path === progress ? 'PUT' : 'POST';
    const result = await fetch(origin + prefix + path, {
      method, headers, body: typeof body === 'string' ? body : JSON.stringify(body),
    });
    assert.match(result.headers.get('cache-control'), /no-store/);
    const headersOut = result.headers;
    const bodyOut = headersOut.get('content-type') === workbookType
      ? new Uint8Array(await result.arrayBuffer()) : await result.json();
    return { status: result.status, body: bodyOut, ...(bodyOut instanceof Uint8Array ? { headers: headersOut } : {}) };
  };
  return { send, reopen() { options.store.close(); options.store = createBackendStore(file); } };
}

test('Guest, cross-tab account change, and injected roles cannot read or write other records', async t => {
  const { send } = await fixture(t);
  for (const [path, body] of [[progress], [progress, round], [events, { events: [move] }], [admin, {}], [detail, selection('gmail')]]) {
    assert.equal((await send('guest', path, body)).status, 401);
    assert.equal((await send('kku', path, body, { 'X-Cardiosim-Owner': 'demo:gmail' })).status, 403);
  }
  assert.equal((await send('kku', progress, undefined, { 'X-Cardiosim-Owner': undefined })).status, 403);
  assert.equal((await send('gmail', admin, {}, { 'X-Role': 'admin' })).status, 403);
  assert.equal((await send('gmail', progress, { ...round, role: 'admin' })).status, 400);
  const allowed = await send('admin', admin, {}, { 'X-Cardiosim-Owner': undefined });
  assert.equal(allowed.status, 200);
  assert.deepEqual(allowed.body.players, []);
  assert.equal((await send('admin', detail, selection('missing'))).status, 404);
});

test('Mutation origin, request format, size and method are checked before any write', async t => {
  const { send } = await fixture(t);
  for (const headers of [{ Origin: undefined }, { Origin: 'null' }, { Origin: 'https://example.invalid' },
    { 'Sec-Fetch-Site': 'cross-site' }]) {
    assert.equal((await send('kku', progress, round, headers)).status, 403);
    assert.equal((await send('gmail', events, { events: [move] }, headers)).status, 403);
  }
  assert.equal((await send('gmail', progress, round, { 'Content-Type': 'text/plain' })).status, 415);
  assert.equal((await send('gmail', events, '{')).status, 400);
  assert.equal((await send('gmail', progress, ' '.repeat(256 * 1024 + 1))).status, 413);
  assert.equal((await send('gmail', events)).status, 405);
  assert.deepEqual((await send('admin', admin, {})).body.players, []);
});

test('Course data must be a bounded, allowlisted snapshot, not a browser export or a grade claim', async t => {
  const { send } = await fixture(t);
  for (const change of [
    { student: { name: 'Synthetic', studentId: 'abc' } }, { owner: 'demo:gmail' }, { feedbackText: 'extra' },
    { step: 'unknown' }, { cursor: -1 }, { selectedLesson: 900 }, { reviewed: [1, 1] }, { sent: ['pre', 'no'] },
    { preAnswers: { 1: 'bad answer' } }, { postAnswers: { 100: 'ก' } }, { postScore: 11 },
    { confidenceBefore: { 1: 11 } }, { confidenceAfter: { 18: 0 } }, { surveyScores: { q1: 0 } },
    { cases: [{ ...round.data.cases[0], certificate: 'verified' }] }, { cases: [{ ...round.data.cases[0], score: 101 }] },
    { cases: [round.data.cases[0], round.data.cases[0]] }, { version: 'a'.repeat(129) },
    { createdAt: '2026-02-30T12:00:00.000Z' }, { sentAt: { pre: '2026-12-17T13:00:00+07:00' } },
    { completedAt: '123' }, { sentAt: { post: '2026-12-17T06:00:00.000Z' } }, { totalTimeSeconds: 31_536_001 },
    { instrumentVersions: { knowledge: 'final-2', confidence: 'rev-2', satisfaction: '1' } },
    { cases: [{ ...round.data.cases[0], completedAt: 'bad' }] },
  ]) {
    const response = await send('gmail', progress, { ...round, data: { ...round.data, ...change } });
    assert.equal(response.status, 400, JSON.stringify(change));
  }
  assert.equal((await send('gmail', progress, { ...round, revision: -1 })).status, 400);
  assert.equal((await send('gmail', progress, { ...round, roundId: 'anyone@example.invalid' })).status, 400);
  assert.deepEqual((await send('admin', admin, {})).body.players, []);
});

test('Two accounts can use identical IDs independently; both appear together only for the admin', async t => {
  const { send } = await fixture(t);
  for (const [user, cursor] of [['kku', 1], ['gmail', 2]]) {
    const data = { ...round.data, cursor };
    assert.equal((await send(user, progress, { ...round, data })).status, 200);
    assert.equal((await send(user, events, { events: [{ ...move, itemId: 'item-' + cursor }] })).status, 200);
    assert.equal((await send(user, admin, {})).status, 403);
  }
  assert.deepEqual((await send('admin', progress)).body.rounds, []);
  const { players } = (await send('admin', admin, {})).body;
  assert.equal(players.length, 2);
  for (const [user, cursor] of [['kku', 1], ['gmail', 2]]) {
    const account = players.find(p => p.accountType === user);
    assert.equal(account.email, user + '@example.invalid');
    assert.equal(account.roundCount, 1);
    assert.equal(account.eventCount, 1);
    assert(!Object.hasOwn(account, 'rounds') && !Object.hasOwn(account, 'events'));
    const { player } = (await send('admin', detail, selection(user))).body;
    assert.equal(player.rounds[0].data.cursor, cursor);
    assert.equal(player.events[0].itemId, 'item-' + cursor);
    assert.deepEqual((await send(user, progress + '?user=demo:admin')).body.rounds, player.rounds.map(withoutNumbers));
  }
});

test('Independent clients cannot overwrite newer revisions; retry with lost acknowledgement is idempotent', async t => {
  const { send } = await fixture(t);
  const first = await send('gmail', progress, round);
  assert.equal(first.body.revision, 1);
  assert(Number.isFinite(Date.parse(first.body.updatedAt)));
  const reordered = Object.fromEntries(Object.entries(round.data).reverse());
  assert.deepEqual(await send('gmail', progress, { ...round, data: reordered }), first);
  const attempts = [3, 4].map(cursor => ({ ...round, revision: 1, data: { ...round.data, cursor } }));
  const results = await Promise.all(attempts.map(row => send('gmail', progress, row)));
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
  const winner = results.find(r => r.status === 200);
  assert.equal(winner.body.revision, 2);
  assert.equal((await send('gmail', progress, round)).status, 409);
  assert.deepEqual((await send('gmail', progress)).body.rounds, [winner.body]);
});

test('Stable event IDs, not equal wrong targets, deduplicate delivery; conflicts roll back the whole batch', async t => {
  const { send } = await fixture(t);
  const second = { ...move, eventId: 'mistake-2' };
  const success = { ...move, eventId: 'correct', kind: 'step_success', targetId: 'chest' };
  const sequence = [move, second, success];
  const put = rows => send('kku', events, { events: rows });
  const first = await put(sequence);
  assert.deepEqual(first, { status: 200, body: { accepted: sequence.map(e => e.eventId) } });
  assert.deepEqual(await put([...sequence, move]), first);
  const retry = { ...move, eventId: 'new', attemptId: 'try-b', kind: 'wrong_confirmation', targetId: null };
  assert.equal((await put([retry, { ...second, kind: 'step_success' }])).status, 409);
  assert.deepEqual((await send('admin', detail, selection('kku'))).body.player.events.map(withoutNumbers), sequence);
  assert.equal((await put([retry])).status, 200);
  assert.deepEqual((await send('admin', detail, selection('kku'))).body.player.events.map(withoutNumbers), [...sequence, retry]);
});

test('Event schema rejects hover/cancel, raw text, user IDs, invalid ranges and oversized batches', async t => {
  const { send } = await fixture(t);
  const put = rows => send('kku', events, { events: rows });
  for (const change of [
    { kind: 'cancel' }, { kind: 'hover' }, { itemId: 'a'.repeat(257) }, { targetId: 'bad text' }, { atMs: -1 },
    { email: 'test@example.invalid' }, { attemptId: [] }, { stageId: {} }, { caseId: 'case-03' }, { eventId: '' },
    { reason: 'arbitrary' }, { reason: 'wrong_tool', kind: 'step_success' },
  ]) assert.equal((await put([move, { ...move, ...change }])).status, 400);
  assert.equal((await put([])).status, 400);
  assert.equal((await put(Array(201).fill(move))).status, 400);
  assert.deepEqual((await send('admin', admin, {})).body.players, []);
});

test('Durable SQLite survives closing and reopening, including retry receipts', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'cardio-test-db-'));
  const file = join(dir, 'synthetic.sqlite');
  const { send, reopen } = await fixture(t, file);
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  if (process.platform !== 'win32') assert.equal(statSync(file).mode & 0o077, 0);
  const result = await send('kku', progress, round);
  assert.equal(result.status, 200);
  assert.equal((await send('kku', events, { events: [move] })).status, 200);
  reopen();
  assert.deepEqual(await send('kku', progress, round), result);
  assert.equal((await send('kku', events, { events: [move] })).status, 200);
  const { player } = (await send('admin', detail, selection('kku'))).body;
  assert.deepEqual(player.rounds.map(withoutNumbers), [result.body]);
  assert.deepEqual(player.events.map(withoutNumbers), [move]);
});

test('Wrong-scope and pre-existing unmarked databases are refused without adopting them', t => {
  const dir = mkdtempSync(join(tmpdir(), 'cardio-test-scope-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const supportsLive = typeof process.geteuid === 'function';
  const liveError = supportsLive ? /store scope/ : /absolute path on POSIX/;
  for (const scope of supportsLive ? ['demo', 'live'] : ['demo']) {
    const file = join(dir, scope + '.sqlite');
    const store = createBackendStore(file, { scope });
    store.putRound(identities.get('kku'), round);
    store.close();
    const other = scope === 'demo' ? { scope: 'live' } : undefined;
    assert.throws(() => createBackendStore(file, other), other ? liveError : /store scope/);
    const reopened = createBackendStore(file, { scope });
    assert.deepEqual(reopened.player({ playerId: 'demo:kku' }).player.rounds[0].data, round.data);
    reopened.close();
  }
  const foreign = join(dir, 'unmarked.sqlite');
  const plain = new DatabaseSync(foreign);
  plain.exec('CREATE TABLE unmarked (id INTEGER PRIMARY KEY)');
  plain.close();
  chmodSync(foreign, 0o600); // scope check rather than a live filesystem-mode error
  const before = readFileSync(foreign);
  assert.throws(() => createBackendStore(foreign), /store scope/);
  assert.throws(() => createBackendStore(foreign, { scope: 'live' }), liveError);
  assert.deepEqual(readFileSync(foreign), before);
  if (!supportsLive) {
    // Exercise the scope marker even where the live filesystem check runs first.
    const marked = new DatabaseSync(foreign);
    marked.exec('PRAGMA application_id=0x43534c31');
    marked.close();
    const liveBytes = readFileSync(foreign);
    assert.throws(() => createBackendStore(foreign), /store scope/);
    assert.deepEqual(readFileSync(foreign), liveBytes);
  }
  assert.throws(() => createBackendStore(':memory:', { scope: 'other' }), /store scope/);
});

test('Editing a round does not renumber earlier rounds in the dashboard', async t => {
  const { send } = await fixture(t);
  const ids = ['z', 'a', 'm'];
  for (const roundId of ids) {
    assert.equal((await send('gmail', progress, { ...round, roundId })).status, 200);
  }
  assert.equal((await send('gmail', progress, { ...round, roundId: 'a', revision: 1 })).status, 200);
  const { player } = (await send('admin', detail, selection('gmail'))).body;
  assert.deepEqual(player.rounds.map(r => r.roundId), ids);
  assert.deepEqual(player.rounds.map(r => r.revision), [1, 2, 1]);
});

test('Optional metadata retains exact round-trip timestamps and version ids (client-reported)', async t => {
  const { send } = await fixture(t);
  const createdAt = '2026-12-17T06:00:00.000Z', completedAt = '2026-12-17T06:55:00.123Z';
  const data = {
    ...round.data, createdAt, completedAt,
    sentAt: { before: '2026-12-17T06:13:00.000Z', pre: '2026-12-17T06:08:00.000Z' },
    totalTimeSeconds: 195.5,
    instrumentVersions: { knowledge: round.data.version, confidence: 'rev-2', satisfaction: '1' },
    cases: [{ ...round.data.cases[0], completedAt }],
  };
  const saved = await send('gmail', progress, { ...round, data });
  assert.equal(saved.status, 200);
  assert.deepEqual(saved.body.data, data);
  assert.deepEqual(await send('gmail', progress, { ...round, data }), saved);
  assert.deepEqual((await send('gmail', progress)).body.rounds[0].data, data);
  assert.deepEqual((await send('admin', detail, selection('gmail'))).body.player.rounds[0].data, data);
});

test('Event-only rounds and attempt numbers stay stable across pages and late snapshots', async t => {
  const { send } = await fixture(t);
  const snapshot = (roundId) => send('kku', progress, { ...round, roundId });
  assert.equal((await snapshot('round-one')).status, 200);
  const move2 = { ...move, eventId: 'move2', roundId: 'later', atMs: 11 };
  const move3 = { ...move2, eventId: 'move3', atMs: 12, attemptId: 'try-b', reason: 'wrong_tool' };
  assert.equal((await send('kku', events, { events: [move2, move3] })).status, 200);
  assert.equal((await snapshot('newest')).status, 200);
  const page = async () => (await send('admin', detail, selection('kku', { roundLimit: 1, roundOffset: 1, eventLimit: 1, eventOffset: 1 }))).body;
  const before = await page();
  assert.deepEqual([before.totals.roundCount, before.totals.eventCount, before.totals.mistakeCount], [3, 2, 2]);
  assert.deepEqual(before.player.rounds.map(r => [r.roundId, r.revision, r.data, r.roundNumber]), [['later', null, null, 2]]);
  assert.deepEqual(before.player.events, [{ ...move3, roundNumber: 2, attemptNumber: 2 }]);
  assert.equal((await snapshot('later')).status, 200);
  const after = await page();
  assert.deepEqual(after.player.rounds.map(r => [r.roundId, r.revision, r.roundNumber]), [['later', 1, 2]]);
  assert.deepEqual(after.player.events, before.player.events);
  const selected = (await send('admin', detail, selection('kku', { roundId: 'round-one' }))).body;
  assert.deepEqual(selected.totals, { roundCount: 3, eventCount: 0, mistakeCount: 0 });
  assert.deepEqual(selected.player.events, []);
});

test('A round-specific admin report includes only that round’s answers and keeps its original number', async t => {
  const { send } = await fixture(t);
  const first = { ...round, roundId: 'first-round', data: { ...round.data, preAnswers: { 1: 'ก' } } };
  const second = { ...round, roundId: 'second-round', data: { ...round.data, preAnswers: { 1: 'ข' } } };
  assert.equal((await send('kku', progress, first)).status, 200);
  assert.equal((await send('kku', progress, second)).status, 200);
  const selected = await send('admin', detail, selection('kku', { roundId: second.roundId, roundLimit: 1 }));
  assert.equal(selected.status, 200);
  assert.equal(selected.body.totals.roundCount, 2);
  assert.deepEqual(selected.body.player.rounds.map(r => [r.roundId, r.roundNumber, r.data.preAnswers]),
    [[second.roundId, 2, second.data.preAnswers]]);

  // An old selection that is no longer part of this player's history does
  // not substitute any other round’s private answers.
  const missing = await send('admin', detail, selection('kku', { roundId: 'not-in-this-history' }));
  assert.equal(missing.status, 200);
  assert.deepEqual(missing.body.player.rounds, []);
  const all = await send('admin', detail, selection('kku'));
  assert.deepEqual(all.body.player.rounds.map(r => r.roundId), [first.roundId, second.roundId]);
});

test('Report pagination bounds data while totals and frequent mistakes span the entire filtered roster', async t => {
  const { send } = await fixture(t);
  const kkuRows = Array.from({ length: 109 }, (_, i) => ({
    ...move, eventId: 'kku-' + i, stageId: 'ASSESSMENT-' + i, atMs: i + 100,
  }));
  const gameRows = [{ ...move, reason: 'out_of_order' },
    { ...move, eventId: 'double-pair', kind: 'wrong_confirmation', itemId: 'a:b:a', targetId: 'x:y:x' },
    { ...move, eventId: 'other-case', caseId: 'case-02', reason: 'wrong_tool' },
    { ...move, eventId: 'ok', kind: 'step_success' }];
  for (const [user, rows] of [['kku', kkuRows], ['gmail', gameRows]]) {
    assert.equal((await send(user, events, { events: rows })).status, 200);
  }
  const first = (await send('admin', admin, { limit: 1, issueLimit: 4 })).body;
  const second = (await send('admin', admin, { limit: 1, offset: 1, issueLimit: 4, issueOffset: 4 })).body;
  assert.equal(first.total, 2);
  assert.equal(first.players.length, 1);
  assert.equal(second.players.length, 1);
  assert.notEqual(second.players[0].id, first.players[0].id);
  assert.equal(first.issues.length, 4);
  assert.equal(first.issueTotal, 113); // 109 + 2 pairs + 2 wrong targets
  assert.equal(first.frequentMistakes.length, 100);
  assert.equal(first.frequentMistakeTotal, 111);
  assert.deepEqual(first.caseTotals, [{ caseId: 'case-01', count: 111 }, { caseId: 'case-02', count: 1 }]);
  assert.deepEqual(first.totals, { roundCount: 2, eventCount: 113, mistakeCount: 112 });
  assert.deepEqual(second.totals, first.totals);
  assert.deepEqual(second.frequentMistakes, first.frequentMistakes);
  const filtered = (await send('admin', admin, { q: 'GmAiL@example', accountType: 'gmail', caseId: 'case-01', issueLimit: 1 })).body;
  assert.equal(filtered.total, 1);
  assert.equal(filtered.players[0].email, 'gmail@example.invalid');
  assert.equal(filtered.issues.length, 1);
  assert.equal(filtered.issueTotal, 3); // the same bad pair within one confirmation deduplicates
  assert.deepEqual(filtered.totals, { roundCount: 1, eventCount: 4, mistakeCount: 2 });
  assert.deepEqual(filtered.caseTotals, [{ caseId: 'case-01', count: 2 }, { caseId: 'case-02', count: 1 }]);
  const tail = (await send('admin', detail, selection('kku', { eventLimit: 100, eventOffset: 100 }))).body;
  assert.equal(tail.player.events.length, 9);
  assert.equal(tail.totals.eventCount, 109);
  const globalIssueRows = (await send('admin', detail, selection('gmail', { caseId: 'case-01' }))).body;
  assert.equal(globalIssueRows.player.events.length, 4);
  assert.deepEqual(globalIssueRows.issues.map(x => [x.itemId, x.targetId, x.reason, x.count]),
    [['a', 'x', undefined, 1], ['b', 'y', undefined, 1], ['stethoscope', 'head', 'out_of_order', 1]]);
  for (const query of [{ limit: 101 }, { offset: -3 }, { issueLimit: 0 }, { caseId: 'case-03' }, { q: '\u0000' }, { stageId: ' ' },
    { q: ['gmail', 'kku'] }, { accountType: 'guest' }, { unexpected: true }, { limit: '25' }]) {
    assert.equal((await send('admin', admin, query)).status, 400, JSON.stringify(query));
  }
  assert.equal((await send('admin', admin)).status, 405);
  assert.equal((await send('admin', admin + '?limit=1', {})).status, 400);
  assert.equal((await send('admin', detail, selection('gmail', { eventLimit: 1000 }))).status, 400);
  assert.equal((await send('admin', detail, {})).status, 400);
});

test('An older marked database migrates without changing old events or round contents', t => {
  const dir = mkdtempSync(join(tmpdir(), 'cardio-test-migration-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, 'old.sqlite');
  const old = new DatabaseSync(path);
  old.exec([
    'PRAGMA application_id=1129530417;',
    'CREATE TABLE players (id TEXT PRIMARY KEY,email TEXT NOT NULL,account_type TEXT NOT NULL);',
    'CREATE TABLE rounds (player_id TEXT NOT NULL,round_id TEXT NOT NULL,revision INTEGER NOT NULL,payload TEXT NOT NULL,',
    'updated_at TEXT NOT NULL,PRIMARY KEY(player_id,round_id));',
    'CREATE TABLE play_events (player_id TEXT NOT NULL,event_id TEXT NOT NULL,payload TEXT NOT NULL,',
    'received_at TEXT NOT NULL,PRIMARY KEY(player_id,event_id));',
  ].join(' '));
  const timestamp = '2026-12-17T06:00:00.000Z';
  old.prepare('INSERT INTO players VALUES (?,?,?)').run('demo:kku', 'kku@example.invalid', 'kku');
  old.prepare('INSERT INTO rounds VALUES (?,?,?,?,?)').run('demo:kku', round.roundId, 1, JSON.stringify(round.data), timestamp);
  old.prepare('INSERT INTO play_events VALUES (?,?,?,?)').run('demo:kku', move.eventId, JSON.stringify(move), timestamp);
  old.close();
  const upgraded = createBackendStore(path);
  try {
    const { player } = upgraded.player({ playerId: 'demo:kku' });
    assert.deepEqual(player.rounds.map(withoutNumbers), [{ roundId: round.roundId, revision: 1, data: round.data, updatedAt: timestamp }]);
    assert.deepEqual(player.events.map(withoutNumbers), [move]);
    assert.deepEqual(upgraded.addEvents(identities.get('kku'), [move]), [move.eventId]);
  } finally { upgraded.close(); }
});

test('Excel last update follows newly received events per round, without changing the saved progress timestamp', async t => {
  const { send } = await fixture(t);
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-10-01T05:00:00Z') });
  const first = (await send('kku', progress, round)).body.updatedAt;
  const event = (name, roundId, id) => send(name, events, { events: [{ ...move, roundId, eventId: id }] });
  const checkTime = async (roundId, expected) => {
    const params = selection('kku', { roundId });
    const file = (await send('admin', detail, { ...params, format: 'xlsx' })).body;
    const sheet = strFromU8(unzipSync(file)['xl/worksheets/sheet1.xml']);
    assert.ok(sheet.includes('<c r="E2" t="inlineStr"><is><t xml:space="preserve">' + expected + '</t>'));
  };
  await event('kku', 'event-only', 'first');
  t.mock.timers.tick(1000);
  const lateSnapshotEvent = new Date().toISOString();
  await event('kku', round.roundId, 'late');
  t.mock.timers.tick(1000);
  const lateEventOnly = new Date().toISOString();
  await event('kku', 'event-only', 'second');
  t.mock.timers.tick(1000);
  await event('kku', round.roundId, 'late'); // An exact replay must not bump its receipt.
  await event('gmail', round.roundId, 'other-account');
  await checkTime(round.roundId, lateSnapshotEvent);
  await checkTime('event-only', lateEventOnly);
  assert.equal((await send('admin', admin, { accountType: 'kku' })).body.players[0].updatedAt, lateEventOnly);
  assert.equal((await send('kku', progress)).body.rounds[0].updatedAt, first);
  const saved = await send('kku', progress, { ...round, revision: 1, data: { ...round.data, cursor: 3 } });
  await checkTime(round.roundId, saved.body.updatedAt); // A newer snapshot still wins.
});

test('Admin survey order follows question numbers without rewriting a learner snapshot', async t => {
  const { send } = await fixture(t);
  const surveyScores = { q10: 4, q2: 1, q1: 3 };
  assert.equal((await send('kku', progress, { ...round, data: { ...round.data, surveyScores } })).status, 200);
  for (const query of [{}, { roundId: round.roundId }]) {
    const { status, body } = await send('admin', detail, selection('kku', query));
    assert.equal(status, 200);
    assert.deepEqual(Object.entries(body.player.rounds[0].data.surveyScores), [['q1', 3], ['q2', 1], ['q10', 4]]);
  }
  const saved = await send('kku', progress);
  assert.equal(saved.status, 200);
  assert.equal(saved.body.rounds[0].revision, 1);
  assert.deepEqual(Object.entries(saved.body.rounds[0].data.surveyScores), Object.entries(surveyScores));
});

test('Excel and Admin treat missing legacy submission metadata as unrecorded, without rewriting the learner snapshot', async t => {
  const store = createBackendStore(':memory:');
  const { send } = await fixture(t, ':memory:', { store });
  const { sent, ...legacy } = round.data;
  store.putRound(identities.get('kku'), { ...round, data: legacy });
  const query = selection('kku', { roundId: round.roundId });
  const view = await send('admin', detail, query);
  assert.equal(view.status, 200);
  assert.deepEqual(view.body.player.rounds[0].data.sent, []);
  const file = await send('admin', detail, { ...query, format: 'xlsx' });
  assert.equal(file.status, 200);
  const sheet = strFromU8(unzipSync(file.body)['xl/worksheets/sheet3.xml']);
  assert.equal((sheet.match(/ยังไม่มีบันทึกการส่ง/g) ?? []).length, 8);
  assert.doesNotMatch(sheet, />ส่งแล้ว</);
  assert.deepEqual(store.rounds('demo:kku')[0].data, legacy);
});

test('Excel export is filtered, scoped to the selected round, numeric, and audited', async t => {
  const history = [];
  const { send } = await fixture(t, ':memory:', {
    auditActorId: () => 'a'.repeat(64),
    auditAdminAccess: createAdminAuditWriter((line, done) => { history.push(JSON.parse(line)); done(null, line.length); }),
  });
  await send('kku', progress, round);
  await send('kku', progress, { ...round, roundId: 'round-two', data: { ...round.data, preAnswers: { 1: 'ง' }, preScore: 0 } });
  await send('gmail', progress, round);

  assert.equal((await send('gmail', admin, { format: 'xlsx' })).status, 403);
  assert.equal((await send('admin', admin, { format: 'xlsx' }, { 'X-Cardiosim-Owner': undefined })).status, 403);
  assert.equal((await send('admin', admin, { format: 'xlsx', limit: 1 })).status, 400);
  assert.equal((await send('admin', detail, selection('kku', { format: 'xlsx', roundId: 'absent' }))).status, 404);

  const roster = await send('admin', admin, { format: 'xlsx', accountType: 'kku', q: 'KKU@' });
  assert.equal(roster.status, 200);
  assert.equal(roster.headers.get('content-disposition'), 'attachment; filename="cardiosim-players.xlsx"');
  const rosterXml = strFromU8(unzipSync(roster.body)['xl/worksheets/sheet1.xml']);
  assert.match(rosterXml, /kku@example\.invalid/);
  assert.doesNotMatch(rosterXml, /gmail@example\.invalid/);
  assert.match(rosterXml, /<c r="C2"><v>2<\/v><\/c>/);
  const detailFile = await send('admin', detail, selection('kku', { format: 'xlsx', roundId: 'round-two' }));
  assert.equal(detailFile.status, 200);
  const sheets = unzipSync(detailFile.body);
  const [summary, cases, answers] = [1, 2, 3].map(i => strFromU8(sheets['xl/worksheets/sheet' + i + '.xml']));
  assert.match(summary, /<c r="B2"><v>2<\/v><\/c>/);
  assert.match(summary, /<c r="F2"><v>0<\/v><\/c>/);
  assert.match(cases, /13\.001/);
  assert.match(answers, /ง<\/t>/);
  assert.doesNotMatch(answers, /ก<\/t>/);
  assert.doesNotMatch(answers, /gmail@example\.invalid/);
  const accepted = history.filter(r => r.status === 200);
  assert.deepEqual(accepted.map(r => r.report), ['players_xlsx', 'player_xlsx']);
  assert.doesNotMatch(JSON.stringify(history), /example\.invalid|round-two/);
});

test('Excel round summaries identify the recorded instrument editions without filling missing editions', async t => {
  const { send } = await fixture(t);
  const versions = { knowledge: 'final-1', confidence: '02', satisfaction: 'rev-3' };
  const fullPre = { 1: 'ง', 2: 'ค', 3: 'ค', 4: 'ข', 5: 'ค', 6: 'ข', 7: 'ก', 8: 'ก', 9: 'ข', 10: 'ก' };
  assert.equal((await send('kku', progress, { ...round, data: { ...round.data, version: 'final-1', preAnswers: fullPre, preScore: 10, instrumentVersions: versions } })).status, 200);
  const legacy = { ...round, roundId: 'legacy', data: { ...round.data, version: 'legacy-knowledge' } };
  assert.equal((await send('kku', progress, legacy)).status, 200);
  assert.equal((await send('kku', events, { events: [{ ...move, roundId: 'event-only' }] })).status, 200);
  const values = async (roundId) => {
    const { status, body } = await send('admin', detail, selection('kku', { format: 'xlsx', roundId }));
    assert.equal(status, 200);
    const xml = strFromU8(unzipSync(body)['xl/worksheets/sheet1.xml']);
    return [...xml.matchAll(/<row r="(\d+)">(.+?)<\/row>/g)].map(([, index, row]) =>
      ['N', 'O', 'P'].map(col => row.match(new RegExp('<c r="' + col + index +
        '" t="inlineStr"><is><t xml:space="preserve">([^<]*)</t></is></c>'))?.[1] ?? null));
  };
  const headers = ['รุ่นแบบทดสอบความรู้', 'รุ่นแบบประเมินความมั่นใจ', 'รุ่นแบบประเมินความพึงพอใจ'];
  const recorded = ['final-1', '02', 'rev-3'];
  assert.deepEqual(await values(), [headers, recorded, ['legacy-knowledge', null, null], [null, null, null]]);
  assert.deepEqual(await values('round-one'), [headers, recorded]);
});

test('Excel round summaries keep actual synced mistakes separate from scored mistakes', async t => {
  const { send } = await fixture(t);
  assert.equal((await send('kku', progress, round)).status, 200);
  const batch = [
    { ...move, roundId: 'events-only' },
    { ...move, eventId: 'pair', roundId: 'events-only', kind: 'wrong_confirmation', itemId: 'V1:V2', targetId: 'V2:V1' },
    { ...move, eventId: 'ok', roundId: 'events-only', kind: 'step_success' },
  ];
  for (let repeat = 0; repeat < 2; repeat++) assert.equal((await send('kku', events, { events: batch })).status, 200);
  assert.equal((await send('gmail', events, { events: batch })).status, 200);
  const check = async (query, expected) => {
    const { body, status } = await send('admin', detail, selection('kku', { ...query, format: 'xlsx' }));
    assert.equal(status, 200);
    const sheet = strFromU8(unzipSync(body)['xl/worksheets/sheet1.xml']);
    assert.ok(sheet.includes('เหตุการณ์ที่ซิงก์ (ครั้ง)') && sheet.includes('พลาดจากเหตุการณ์ที่ซิงก์ (ครั้ง)'),
      'Round sheet needs separate event and mistake totals');
    const cells = [...sheet.matchAll(/<row r="(\d+)">(.+?)<\/row>/g)].slice(1).map(([, i, row]) =>
      ['B', 'L', 'M'].map(col => Number(row.match(new RegExp('<c r="' + col + i + '"><v>(\\d+)</v></c>'))?.[1])));
    assert.deepEqual(cells, expected);
  };
  await check({}, [[1, 0, 0], [2, 3, 2]]);
  await check({ roundId: 'events-only' }, [[2, 3, 2]]);
});

test('Excel export never returns a partial result when the bound is exceeded', async t => {
  let captured;
  const records = createBackendStore(':memory:');
  const { send } = await fixture(t, ':memory:', {
    store: { ...records, players(query) { captured = query; return { players: [], total: 1_001 }; } },
  });
  const result = await send('admin', admin, { format: 'xlsx' });
  assert.deepEqual([result.status, result.body.error], [413, 'export_too_large']);
  assert.equal(captured.limit, 1_000);
  assert.equal(captured.exportRows, true);
  const research = await send('admin', admin, { format: 'research_xlsx' });
  assert.deepEqual([research.status, research.body.error], [413, 'export_too_large']);
  assert.equal(captured.limit, 500);
  assert.equal(captured.researchRows, true);
});
