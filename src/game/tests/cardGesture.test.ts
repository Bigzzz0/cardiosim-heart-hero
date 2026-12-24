import test from 'node:test';
import assert from 'node:assert/strict';
import { cardGesture } from '../components/cardGesture';

test('a finger heading for a pocket carries the card, even when it moves up more than sideways', () => {
  assert.equal(cardGesture('pending', -17, -18, true), 'drag');
  assert.equal(cardGesture('pending', -10, -19, true), 'drag');
});

test('a nearly vertical swipe scrolls the list and turns into a drag towards the pockets', () => {
  assert.equal(cardGesture('pending', 3, 4, true), 'pending');
  assert.equal(cardGesture('pending', -2, -20, true), 'scroll');
  assert.equal(cardGesture('scroll', -30, -90, true), 'scroll');
  assert.equal(cardGesture('scroll', -33, -90, true), 'drag');
  assert.equal(cardGesture('drag', 0, -90, true), 'drag', 'a carried card never drops back into scrolling');
});

test('a list with nothing to scroll always lets the card move', () => {
  assert.equal(cardGesture('pending', 0, -20, false), 'drag');
});
