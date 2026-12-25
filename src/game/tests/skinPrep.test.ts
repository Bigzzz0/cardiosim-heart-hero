import assert from 'node:assert/strict';
import test from 'node:test';
import { dab, doneCount, isDone, rub, RUB_LENGTH, type SiteProgress } from '../skinPrep';

const sites = [{ id: 'a', x: .2, y: .2 }, { id: 'b', x: .8, y: .2 }, { id: 'c', x: .84, y: .2 }];

test('rubbing cleans only the sites under the stroke', () => {
  let progress: SiteProgress = {};
  for (let i = 0; i < 4; i += 1) progress = rub(progress, sites, { x: .12, y: .2 }, { x: .28, y: .2 }, RUB_LENGTH.cotton);
  assert.equal(isDone(progress, 'a'), true);
  assert.equal(progress.b, undefined);
  assert.equal(doneCount(progress, sites), 1);
});

test('a still pointer does nothing and a fast swipe still counts for sites it crosses', () => {
  assert.deepEqual(rub({}, sites, sites[0], sites[0], .3), {});
  const swipe = rub({}, sites, { x: 0, y: .2 }, { x: 1, y: .2 }, RUB_LENGTH.alcohol);
  assert.equal(doneCount(swipe, sites), 3);
  assert.deepEqual(rub({}, sites, { x: NaN, y: 0 }, sites[0], .3), {});
});

test('one dab gels one bare site, and dabbing again reaches its neighbour', () => {
  const first = dab({}, sites, { x: .81, y: .2 }, .06);
  assert.deepEqual(first, { b: 1 });
  assert.deepEqual(dab(first, sites, { x: .81, y: .2 }, .06), { b: 1, c: 1 });
  assert.deepEqual(dab({}, sites, { x: .5, y: .5 }, .06), {});
});
