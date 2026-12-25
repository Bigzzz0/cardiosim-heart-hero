import assert from 'node:assert/strict';
import test from 'node:test';
import {
  agoText, countBy, daysSince, hardQuestions, nextSort, peopleByStep, periodPreset, plainView, presetPeriod, readView, stuck, today, viewHash,
} from '../../backend/adminView';
import { knowledgeQuestions } from '../../data/knowledgeVersions';
// @ts-expect-error The server module is plain JavaScript.
import { idleAfterMs, rosterSorts, rosterStatuses, rosterSteps } from '../../../server/admin-overview.mjs';
import { sorts, statuses, statusNames, stepIds } from '../../backend/adminView';

const at = Date.parse('2026-12-24T18:30:00Z'); // 01:30 on the 25th in Thailand

test('the admin address keeps every filter and drops what it does not know', () => {
  assert.deepEqual(readView(''), plainView);
  assert.equal(viewHash(plainView), '');
  const view = { type: 'kku', from: '2026-12-01', to: '2026-12-24', status: 'idle', step: 'cases', sort: 'post', dir: 'desc', page: 3 } as const;
  assert.deepEqual(readView(viewHash(view)), view);
  assert.equal(viewHash({ ...plainView, sort: 'mistakes', dir: 'desc' }), '#sort=mistakes', 'the usual direction needs no words');
  assert.deepEqual(readView('#sort=mistakes').dir, 'desc');
  assert.deepEqual(readView(viewHash({ ...plainView, dir: 'desc' })), { ...plainView, dir: 'desc' });
  assert.deepEqual(readView('#type=admin&status=gone&step=nowhere&sort=password&dir=up&page=-1&from=2026-02-31&to=x'), plainView);
  assert.deepEqual(readView('#from=2026-12-24&to=2026-12-01'), plainView, 'a backwards period is no period');
});

test('the browser, the address and both stores agree on the same words', () => {
  assert.deepEqual([...statuses].sort(), [...rosterStatuses].sort());
  assert.deepEqual([...sorts].sort(), [...rosterSorts].sort());
  assert.deepEqual(stepIds, [...rosterSteps]);
  assert.ok(statusNames.idle.includes(`${idleAfterMs / 86_400_000} วัน`));
});

test('sorting starts with the useful end and then turns around', () => {
  assert.deepEqual(nextSort(plainView, 'mistakes'), { sort: 'mistakes', dir: 'desc' });
  assert.deepEqual(nextSort({ sort: 'mistakes', dir: 'desc' }, 'mistakes'), { sort: 'mistakes', dir: 'asc' });
  assert.deepEqual(nextSort(plainView, 'post'), { sort: 'post', dir: 'asc' });
});

test('dates follow Thai time', () => {
  assert.equal(today(at), '2026-12-25');
  assert.deepEqual(presetPeriod('7', at), { from: '2026-12-19', to: '2026-12-25' });
  for (const days of ['', '1', '7', '30']) assert.equal(periodPreset(presetPeriod(days, at), at), days);
  assert.equal(periodPreset({ from: '2026-12-01', to: '' }, at), 'custom');
  assert.equal(daysSince('2026-12-20T18:00:00Z', at), 4);
  assert.deepEqual([null, 'x', '2026-12-24T18:00:00Z', '2026-12-24T10:00:00Z', '2026-12-22T10:00:00Z', '2026-06-01T00:00:00Z'].map(v => agoText(v, at)),
    ['–', '–', 'ไม่ถึง 1 ชม.', '8 ชม.ก่อน', '2 วันก่อน', '6 เดือนก่อน']);
  assert.equal(agoText('2026-12-24T18:40:00Z', at), 'ไม่ถึง 1 ชม.', 'a fast clock is not the future');
});

test('people are counted once, at the step where they stopped', () => {
  const progress = [
    { step: 'lessons', status: 'idle', players: 5 }, { step: 'cases', status: 'idle', players: 2 },
    { step: 'cases', status: 'active', players: 4 }, { step: 'results', status: 'finished', players: 9 },
    { step: null, status: 'unsynced', players: 1 },
  ] as const;
  assert.deepEqual(countBy([...progress]), { finished: 9, active: 4, idle: 7, unsynced: 1 });
  assert.deepEqual(peopleByStep([...progress]).find(row => row.step === 'cases'), { step: 'cases', finished: 0, active: 4, idle: 2, total: 6 });
  assert.deepEqual(stuck([...progress]), { players: 7, step: 'lessons', atStep: 5 });
  assert.equal(stuck([progress[2], progress[3], progress[4]]), null);
});

test('hard questions use the answer key of the version each learner saw', () => {
  const bank = knowledgeQuestions('post', 'final-1')!;
  const right = (id: number) => bank.find(q => q.id === id)!.correctAnswer;
  const wrongs = (id: number) => bank.find(q => q.id === id)!.options.map(o => o.key).filter(key => key !== right(id));
  const list = hardQuestions([
    { version: 'final-1', test: 'post', question: 1, choice: right(1), count: 3 },
    { version: null, test: 'post', question: 1, choice: wrongs(1)[0], count: 1 },
    { version: 'final-1', test: 'post', question: 3, choice: wrongs(3)[1], count: 4 },
    { version: 'final-1', test: 'post', question: 3, choice: wrongs(3)[0], count: 2 },
    { version: 'final-1', test: 'post', question: 3, choice: right(3), count: 2 },
    { version: 'final-1', test: 'pre', question: 5, choice: 'ก', count: 50 },
    { version: 'someday', test: 'post', question: 4, choice: 'ก', count: 50 },
    { version: 'final-1', test: 'post', question: 4, choice: 'z', count: 50 },
  ], 'post', knowledgeQuestions);
  assert.deepEqual(list.map(({ id, wrong, total, percent, trap }) => ({ id, wrong, total, percent, trap: trap?.key })), [
    { id: 3, wrong: 6, total: 8, percent: 75, trap: wrongs(3)[1] },
    { id: 1, wrong: 1, total: 4, percent: 25, trap: wrongs(1)[0] },
  ]);
  assert.ok(list[0].options.find(o => o.right)?.count === 2);
  assert.deepEqual(hardQuestions([], 'pre', knowledgeQuestions), []);
});
