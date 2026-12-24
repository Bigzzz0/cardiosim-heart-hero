import test from 'node:test';
import assert from 'node:assert/strict';
import { railThumb, scrollTopForThumb } from '../components/scrollRail';

const board = (scrollTop: number) => ({ scrollTop, scrollHeight: 833, clientHeight: 358 });

test('touch scroll rail appears only when the list really scrolls', () => {
  assert.equal(railThumb({ scrollTop: 0, scrollHeight: 360, clientHeight: 358 }), null);
  assert.equal(railThumb({ scrollTop: 0, scrollHeight: 100, clientHeight: 0 }), null);
  assert.ok(railThumb(board(0)));
});

test('touch scroll rail thumb covers the whole rail and survives overscroll', () => {
  const top = railThumb(board(0))!, end = railThumb(board(475))!;
  assert.equal(top.top, 0);
  assert.ok(Math.abs(end.top + end.height - 358) < .001);
  assert.deepEqual(railThumb(board(-60)), top);
  assert.deepEqual(railThumb(board(900)), end);
  assert.equal(railThumb({ scrollTop: 0, scrollHeight: 9000, clientHeight: 300 })!.height, 44, 'long lists keep a finger-sized thumb');
});

test('dragging the thumb is the inverse of drawing it', () => {
  for (const scrollTop of [0, 120, 300, 475]) {
    assert.ok(Math.abs(scrollTopForThumb(railThumb(board(scrollTop))!.top, board(0)) - scrollTop) < .001);
  }
  assert.equal(scrollTopForThumb(-50, board(0)), 0);
  assert.equal(scrollTopForThumb(5000, board(0)), 475);
});
