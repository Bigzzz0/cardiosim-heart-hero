import test from 'node:test';
import assert from 'node:assert/strict';
import { cardGesture } from '../components/cardGesture';

test('a finger heading for a pocket carries the card, even when it moves up more than sideways', () => {
  assert.equal(cardGesture('pending', -17, -18, 'y'), 'drag');
  assert.equal(cardGesture('pending', -10, -19, 'y'), 'drag');
});

test('a nearly vertical swipe scrolls the list and turns into a drag towards the pockets', () => {
  assert.equal(cardGesture('pending', 3, 4, 'y'), 'pending');
  assert.equal(cardGesture('pending', -2, -20, 'y'), 'scroll');
  assert.equal(cardGesture('scroll', -30, -90, 'y'), 'scroll');
  assert.equal(cardGesture('scroll', -33, -90, 'y'), 'drag');
  assert.equal(cardGesture('drag', 0, -90, 'y'), 'drag', 'a carried card never drops back into scrolling');
});

test('a list with nothing to scroll always lets the card move', () => {
  assert.equal(cardGesture('pending', 0, -20, null), 'drag');
});

test('below the pockets the tray runs sideways: across it scrolls, upwards it carries', () => {
  assert.equal(cardGesture('pending', -20, 3, 'x'), 'scroll');
  assert.equal(cardGesture('pending', 4, -14, 'x'), 'drag');
  assert.equal(cardGesture('pending', 12, -14, 'x'), 'drag', 'a slanting pull towards a pocket is a drag');
  assert.equal(cardGesture('scroll', -90, -20, 'x'), 'scroll');
  assert.equal(cardGesture('scroll', -90, -40, 'x'), 'drag');
});
