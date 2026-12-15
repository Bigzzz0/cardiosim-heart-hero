import test from 'node:test';
import assert from 'node:assert/strict';
import { average, checkpointKey, readResults, saveResults } from '../../types/courseProgress';
import type { GameResult, GameTelemetry } from '../../types/game';

test('both routes, latest completed replay, old session, and player isolation', () => {
  const store = new Map<string,string>();
  const result = (caseId: string, demoScore: number): GameResult => ({
    caseId, demoScore, completedAt:new Date().toISOString(), scoreStatus:'demo', findings:[],
    attempts:1,mistakes:0,hints:0,durationMs:1000,clinicalStatus:'simulation',
  });
  const old = Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    setItem:(k:string,v:string)=>store.set(k,v), getItem:(k:string)=>store.get(k),
  }});
  try {
    for (const order of [['case-01','case-02'],['case-02','case-01']]) {
      store.clear();
      const first = readResults('a',{gameResult:result(order[0],85)} as GameTelemetry);
      assert.equal(average(first),null);
      saveResults('a',{...first,[order[1]]:result(order[1],90)});
      assert.equal(average(readResults('a')),87.5);
      saveResults('a',{...readResults('a'),[order[0]]:result(order[0],72)});
      assert.equal(average(readResults('a')),81);
      assert.deepEqual(readResults('b'),{});
      assert.notEqual(checkpointKey(order[0],'a'),checkpointKey(order[0],'b'));
    }
  } finally {
    if (old) Object.defineProperty(globalThis,'localStorage',old);
    else Reflect.deleteProperty(globalThis,'localStorage');
  }
});
