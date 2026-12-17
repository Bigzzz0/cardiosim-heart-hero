import test from 'node:test';
import assert from 'node:assert/strict';
import {pocketSpeed} from '../components/pocketScroll';

test('pocket scrolling is bounded, symmetric and idle away from the edge',()=>{
  assert.equal(pocketSpeed(0,300),-360);
  assert.equal(pocketSpeed(300,300),360);
  assert.equal(pocketSpeed(16,300),-pocketSpeed(284,300));
  for(const y of [-1,32,150,268,301]) assert.equal(pocketSpeed(y,300),0);
  assert.equal(pocketSpeed(0,0),0);
  assert.equal(pocketSpeed(20,40),0);
});
