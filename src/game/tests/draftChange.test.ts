import test from 'node:test';
import assert from 'node:assert/strict';
import {changedPocket} from '../components/draftChange';

test('pocket undo identifies additions, replacements and removals without consulting a key',()=>{
  assert.deepEqual(changedPocket([],['a::x']),{id:'a',previous:undefined});
  assert.deepEqual(changedPocket(['a::x','b::y'],['b::y','a::z']),{id:'a',previous:'x'});
  assert.deepEqual(changedPocket(['a::x','b::x'],['a::x']),{id:'b',previous:'x'});
});

test('reorders and bulk swaps are not individual draft edits',()=>{
  assert.equal(changedPocket(['a::x','b::y'],['b::y','a::x']),null);
  assert.equal(changedPocket(['a::x','b::y'],['b::x','a::y']),null);
});
