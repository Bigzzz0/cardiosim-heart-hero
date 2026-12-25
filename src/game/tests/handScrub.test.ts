import test from 'node:test';
import assert from 'node:assert/strict';
import { coverage, foamLeft, freshLather, GERMS, germsLeft, germSpot, onHands, PATCHES, rinse, scrub, scrubHand, STAGE, washStars, type Lather, type Side } from '../handScrub';

const sides: Side[] = ['palm', 'back'];
const rubAll = (side: Side) => {
  let lather = freshLather(side);
  for (let pass = 0; pass < 3; pass += 1) for (let y = 30; y < 178; y += 22) lather = scrub(lather, { x: 8, y }, { x: 312, y });
  return lather;
};

test('every germ and every patch of foam sits on a hand', () => {
  for (const side of sides) {
    assert(PATCHES[side].length > 80);
    assert(PATCHES[side].every(patch => onHands(patch, side)));
    for (const germ of GERMS[side]) assert(onHands(germ, side) && (!germ.hop || onHands(germ.hop, side)), JSON.stringify(germ));
  }
});

test('rubbing only cleans what it touches', () => {
  const none = freshLather('palm'), germ = GERMS.palm[0];
  assert.equal(scrub(none, germ, germ), none);
  assert.equal(scrub(none, germ, { x: Number.NaN, y: 0 }), none);
  const some = scrub(none, { x: germ.x - 8, y: germ.y }, { x: germ.x + 8, y: germ.y });
  assert(some.germs[0] > 0 && some.germs.slice(1).every(worn => worn === 0));
  assert(coverage(some) < .3);
});

test('a slow rub does the same work as a fast one', () => {
  const from = { x: 20, y: 120 }, to = { x: 140, y: 120 };
  const fast = scrub(freshLather('palm'), from, to);
  let slow: Lather = freshLather('palm');
  for (let i = 0; i < 40; i += 1) slow = scrub(slow, { x: 20 + i * 3, y: 120 }, { x: 23 + i * 3, y: 120 });
  assert(Math.abs(coverage(fast) - coverage(slow)) < .08, `${coverage(fast)} ${coverage(slow)}`);
});

test('some germs run once before they give up', () => {
  const index = GERMS.palm.findIndex(germ => germ.hop), germ = GERMS.palm[index];
  assert.deepEqual(germSpot('palm', index, .4), germ);
  assert.deepEqual(germSpot('palm', index, .6), germ.hop);
});

test('both hands can be fully lathered by rubbing or with the button', () => {
  for (const side of sides) {
    const rubbed = rubAll(side);
    assert.equal(germsLeft(rubbed), 0);
    assert(coverage(rubbed) > .9, String(coverage(rubbed)));
    const once = scrubHand(freshLather(side));
    assert.equal(germsLeft(once), 2);
    const twice = scrubHand(once);
    assert.equal(germsLeft(twice), 0);
    assert.equal(coverage(twice), 1);
    assert.equal(scrubHand(twice), twice);
  }
});

test('water clears the column under the tap and one slow sweep clears it all', () => {
  const full = PATCHES.back.map(() => 1);
  const column = rinse(full, 'back', 60, 1);
  assert(foamLeft(column) < 1 && foamLeft(column) > .5);
  assert.equal(rinse(full, 'back', Number.NaN, 1), full);
  assert.equal(rinse(full, 'back', 60, 0), full);
  let foam: readonly number[] = full;
  for (let i = 0; i <= 120; i += 1) foam = rinse(foam, 'back', STAGE.width * i / 120, 1 / 60);
  assert.equal(foamLeft(foam), 0);
});

test('stars follow the side with the least foam', () => {
  assert.equal(washStars([1, .92]), 3);
  assert.equal(washStars([1, .75]), 2);
  assert.equal(washStars([.95, .3]), 1);
  assert.equal(washStars([]), 1);
});
