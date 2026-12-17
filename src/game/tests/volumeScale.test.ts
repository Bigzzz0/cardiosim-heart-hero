import test from 'node:test';
import assert from 'node:assert/strict';
import {amountAtPosition, amountForKey} from '../components/volumeScale';

test('rail input snaps to tenths at every width and ignores hidden rails', () => {
  for (const width of [112, 217.75, 352]) {
    assert.equal(amountAtPosition(width * .5, width, 5), 2.5);
    assert.equal(amountAtPosition(width * .927, width, 5), 4.6);
    assert.equal(amountAtPosition(-1, width, 5), 0);
    assert.equal(amountAtPosition(width+10, width, 5), 5);
  }
  assert.equal(amountAtPosition(0, 0, 5), null);
  assert.equal(amountAtPosition(NaN, 100, 5), null);
});

test('coarse and fine keys preserve tenths, clamp and leave Tab alone', () => {
  let amount = 0;
  for (let i=0; i<13; i++) amount = amountForKey('ArrowUp', amount, 5)!;
  assert.equal(amount, 1.3);
  assert.equal(amountForKey('PageUp', amount, 5), 2.3);
  assert.equal(amountForKey('PageDown', .1, 5), 0);
  assert.equal(amountForKey('ArrowRight', 5, 5), 5);
  assert.equal(amountForKey('Tab', amount, 5), null);
});
