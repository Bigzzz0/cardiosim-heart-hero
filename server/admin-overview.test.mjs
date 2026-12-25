import assert from 'node:assert/strict';
import test from 'node:test';
import { createD1Store } from '../cloudflare/d1-store.mjs';
import { createLocalD1Database } from '../cloudflare/local-d1-adapter.mjs';
import { reportQuery as cloudflareQuery } from '../cloudflare/validation.mjs';
import { idleAfterMs, rosterOrder } from './admin-overview.mjs';
import { createBackendStore } from './backend-store.mjs';

const day = 24 * 60 * 60 * 1000;
const today = Date.UTC(2026, 11, 24, 9);
const keys = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [i + 1, 'ก']));
const learner = (id, email = id + '@example.invalid') => ({ id: 'demo:' + id, email, accountType: id < 'm' ? 'kku' : 'gmail' });
const snapshot = (step, extra = {}) => ({
  step, selectedLesson: 1, cursor: 0, reviewed: [], version: 'final-1', sent: [], preAnswers: {}, postAnswers: {},
  confidenceBefore: {}, confidenceAfter: {}, surveyScores: {}, cases: [], ...extra,
});
const wrong = (id, round) => ({ eventId: id, roundId: round, caseId: 'case-01', stageId: 'ASSESSMENT', kind: 'wrong_target', itemId: 'bp', targetId: 'head', atMs: today });

async function classroom(store, clock) {
  const save = async (user, roundId, data, ago, revision = 0) => { clock.now = today - ago; await store.putRound(user, { roundId, revision, data }); };
  const [ann, bob, cat, mia, zed] = [learner('ann', 'Zoe@example.invalid'), learner('bob'), learner('cat'), learner('mia'), learner('zed')];
  // Ann finished an old round, then began another: today's round describes her.
  await save(ann, 'a1', snapshot('results', { sent: ['pre', 'post'], preScore: 3, postScore: 9 }), 6 * day);
  await save(ann, 'a2', snapshot('lessons', { sent: ['pre'], preAnswers: keys, preScore: 4 }), day);
  await save(bob, 'b1', snapshot('cases', { sent: ['pre'], preAnswers: { ...keys, 2: 'ข' }, preScore: 2,
    cases: [{ caseId: 'case-01', attempts: 1, mistakes: 1, hints: 0, durationMs: 1, score: 60 }] }), 5 * day);
  await save(cat, 'c1', snapshot('results', { sent: ['pre', 'post'], preAnswers: keys, postAnswers: { ...keys, 1: 'ง' }, preScore: 5, postScore: 8,
    cases: [{ caseId: 'case-01', attempts: 1, mistakes: 0, hints: 0, durationMs: 1, score: 100 },
      { caseId: 'case-02', attempts: 1, mistakes: 0, hints: 0, durationMs: 1, score: null }] }), 10 * day);
  // Answered but not yet submitted: neither a score nor a hard question.
  await save(mia, 'm1', snapshot('pre', { preAnswers: keys, preScore: 1 }), 0);
  clock.now = today - 4 * day;
  await store.addEvents(zed, [wrong('z', 'z1')]);
  clock.now = today - 1000;
  await store.addEvents(bob, [wrong('b', 'b0'), wrong('b2', 'b0')]);
  clock.now = today;
}

const stores = {
  Node: clock => { const store = createBackendStore(':memory:', { now: () => new Date(clock.now) }); return { store, close: () => store.close() }; },
  D1: clock => { const db = createLocalD1Database(':memory:'); return { store: createD1Store(db, { now: () => new Date(clock.now) }), close: () => db.close() }; },
};
const answers = {};
for (const [name, create] of Object.entries(stores)) test(`${name}: everyone’s latest round, status, scores, sorting and chosen answers`, async t => {
  const clock = { now: today };
  const { store, close } = create(clock);
  t.after(close);
  await classroom(store, clock);
  const report = await store.players({ issueLimit: 1 });
  const row = id => report.players.find(p => p.id === 'demo:' + id);
  const shown = ({ status, step, pre, post, case1, case2 }) => ({ status, step, pre, post, case1, case2 });
  assert.deepEqual(shown(row('ann')), { status: 'active', step: 'lessons', pre: 4, post: null, case1: null, case2: null });
  // Fresh game events count as activity even before the next save.
  assert.deepEqual(shown(row('bob')), { status: 'active', step: 'cases', pre: 2, post: null, case1: 60, case2: null });
  assert.deepEqual(shown(row('cat')), { status: 'finished', step: 'results', pre: 5, post: 8, case1: 100, case2: null });
  assert.deepEqual(shown(row('mia')), { status: 'active', step: 'pre', pre: null, post: null, case1: null, case2: null });
  assert.deepEqual(shown(row('zed')), { status: 'unsynced', step: null, pre: null, post: null, case1: null, case2: null });
  assert.deepEqual(report.progress.map(p => ({ ...p })), [
    { step: null, status: 'unsynced', players: 1 }, { step: 'cases', status: 'active', players: 1 },
    { step: 'lessons', status: 'active', players: 1 }, { step: 'pre', status: 'active', players: 1 },
    { step: 'results', status: 'finished', players: 1 },
  ]);
  clock.now = today + idleAfterMs + 1;
  const later = await store.players({ status: 'idle', limit: 2, issueLimit: 1 });
  assert.equal(later.total, 3, 'the pager counts the chosen status');
  assert.equal(later.accounts, 5, 'the class size does not change with the roster filter');
  assert.deepEqual([later.totals.roundCount, later.totals.mistakeCount], [report.totals.roundCount, 3]);
  assert.equal(later.players.length, 2);
  assert.ok(later.players.every(p => p.status === 'idle'));
  assert.equal(later.progress.reduce((n, p) => n + p.players, 0), 5);
  clock.now = today;

  const ids = async query => (await store.players({ issueLimit: 1, ...query })).players.map(p => p.id.slice(5)).join(' ');
  assert.equal(await ids({}), 'ann bob cat mia zed');
  assert.equal(await ids({ sort: 'email', dir: 'asc' }), 'bob cat mia zed ann', 'case-insensitive, by the visible e-mail');
  assert.equal(await ids({ sort: 'email', dir: 'desc' }), 'ann zed mia cat bob');
  assert.equal(await ids({ sort: 'post', dir: 'asc' }), 'cat ann bob mia zed', 'missing scores stay last');
  assert.equal(await ids({ sort: 'step', dir: 'desc' }), 'cat bob ann mia zed');
  assert.equal(await ids({ sort: 'mistakes', dir: 'desc' }), 'bob zed ann cat mia');
  assert.equal(await ids({ sort: 'activity', dir: 'desc' }), 'mia bob ann zed cat');
  assert.equal(await ids({ sort: 'activity', dir: 'desc', status: 'active', limit: 1, offset: 1 }), 'bob');
  assert.equal(await ids({ status: 'finished', exportRows: true }), 'cat');
  assert.equal(await ids({ step: 'cases' }), 'bob');
  const stuck = await store.players({ step: 'lessons', status: 'idle', issueLimit: 1 });
  assert.deepEqual([stuck.total, stuck.accounts, stuck.players.length], [0, 5, 0], 'both roster filters apply together');

  const picked = (test, question) => Object.fromEntries(report.choices
    .filter(c => c.test === test && c.question === question && c.version === 'final-1').map(c => [c.choice, c.count]));
  assert.deepEqual(picked('pre', 2), { ก: 2, ข: 1 }, 'only submitted tests count');
  assert.deepEqual(picked('post', 1), { ง: 1 });
  assert.equal((await store.players({ accountType: 'gmail' })).choices.length, 0);
  assert.ok(!JSON.stringify([report.choices, report.progress]).includes('@'));
  answers[name] = { ...report, later };
});

test('Both stores return the same class overview', () => {
  const plain = value => JSON.parse(JSON.stringify(value));
  assert.deepEqual(plain(answers.D1), plain(answers.Node));
});

test('Unknown sorting never reaches the query', () => {
  assert.equal(rosterOrder('id; DROP TABLE players', 'desc'), ' ORDER BY id');
  assert.equal(rosterOrder('constructor'), ' ORDER BY id');
  assert.match(rosterOrder('post', 'desc; --'), /^ ORDER BY post ASC NULLS LAST, id$/);
  assert.equal(cloudflareQuery({ sort: 'password' }, false), null);
  assert.equal(cloudflareQuery({ dir: 'up' }, false), null);
  assert.equal(cloudflareQuery({ status: 'admin' }, false), null);
  assert.equal(cloudflareQuery({ step: 'admin' }, false), null);
  assert.equal(cloudflareQuery({ playerId: 'demo:kku', status: 'idle' }, true), null);
  assert.equal(cloudflareQuery({ status: '', step: '', sort: 'post', dir: 'desc' }, false).status, undefined);
});
