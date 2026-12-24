import test from 'node:test';
import assert from 'node:assert/strict';
import { GERMS, scrub } from '../handScrub';

test('rubbing only cleans the germs it touches', () => {
  const none = GERMS.map(() => 0), germ = GERMS[0];
  assert.deepEqual(scrub(none, { x: 5, y: 95 }, { x: 10, y: 95 }), none);
  assert.equal(scrub(none, germ, germ), none);
  const some = scrub(none, { x: germ.x - 6, y: germ.y }, { x: germ.x + 6, y: germ.y });
  assert(some[0] > 0 && some[4] === 0);
});
