import test from 'node:test';
import assert from 'node:assert/strict';
import {playGridIndex} from '../components/playNavigation';

test('tray arrows skip locked leads and leave Enter and Tab native',()=>{
  const ready=[false,true,false,true,false];
  assert.equal(playGridIndex('ArrowRight',1,ready),3);
  assert.equal(playGridIndex('End',1,ready),3);
  assert.equal(playGridIndex('Home',3,ready),1);
  assert.equal(playGridIndex('Tab',3,ready),null);
  assert.equal(playGridIndex('Enter',3,ready),null);
});

test('diagram navigation stays on the same side or row without wrapping',()=>{
  const ready=[true,true,false,true,true,true];
  assert.equal(playGridIndex('ArrowDown',0,ready,2),4);
  assert.equal(playGridIndex('ArrowUp',5,ready,2),3);
  assert.equal(playGridIndex('ArrowRight',0,ready,2),1);
  assert.equal(playGridIndex('ArrowRight',1,ready,2),1);
  assert.equal(playGridIndex('ArrowLeft',3,ready,2),3);
  assert.equal(playGridIndex('Home',-1,ready,2),null);
});
