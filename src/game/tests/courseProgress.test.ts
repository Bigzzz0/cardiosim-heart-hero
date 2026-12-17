import test from 'node:test';
import assert from 'node:assert/strict';
import { average, checkpointKey, completedCaseKeys, hasCompletedCase, readResults, saveResults } from '../../types/courseProgress';
import { applyCaseResult, start } from '../../course/session';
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

test('valid unscored practice survives reload without granting or replacing graded credit', (t) => {
  const data = new Map<string, string>();
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    setItem: (key: string, value: string) => data.set(key, value),
    getItem: (key: string) => data.get(key) ?? null,
  } });
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  });

  const practice: GameResult = {
    caseId: 'case-02', completedAt: '2026-12-01T10:00:00Z', clinicalStatus: 'simulation',
    durationMs: 1000, attempts: 1, mistakes: 0, hints: 0, findings: ['read-chart'],
    demoScore: null, scoreStatus: 'unscored',
  };
  assert.equal(saveResults('learner', { 'case-02': practice }), true);
  const restored = readResults('learner');
  assert.deepEqual(restored, { 'case-02': practice });
  assert.equal(hasCompletedCase(restored), false);
  assert.deepEqual(completedCaseKeys(restored), []);
  assert.equal(average(restored), null);
  assert.deepEqual(readResults('other'), {});

  const graded = { ...practice, completedAt: '2026-11-01T10:00:00Z', scoreStatus: 'demo' as const, demoScore: 78 };
  assert.deepEqual(readResults('learner', { gameResult: graded } as GameTelemetry), { 'case-02': graded });
  saveResults('learner', { 'case-02': graded });
  assert.deepEqual(readResults('learner', { gameResult: practice } as GameTelemetry), { 'case-02': graded });
  assert.equal(hasCompletedCase(readResults('learner')), true);

  saveResults('learner', { 'case-01': practice, 'case-02': { ...practice, demoScore: 0 } });
  assert.deepEqual(readResults('learner'), {}, 'reject mismatched keys and inconsistent score status');
});

test('applying a game return preserves accepted credit, newest result, and unrelated course data', () => {
  const round = start({ studentId: 'course-owner', name: 'Test' });
  const completed: GameResult = {
    caseId: 'case-01', completedAt: '2026-12-02T10:00:00Z', clinicalStatus: 'simulation',
    durationMs: 1000, attempts: 1, mistakes: 0, hints: 0, findings: [],
    demoScore: 78, scoreStatus: 'demo',
  };
  round.telemetry = { ...round.telemetry, preTestAnswers: { 1: 'ข' }, caseResults: { 'case-01': completed } };
  const older = { ...completed, demoScore: 95, completedAt: '2026-12-01T10:00:00Z' };
  const practice = { ...completed, scoreStatus: 'unscored' as const, demoScore: null, completedAt: '2026-12-03T10:00:00Z' };
  for (const candidate of [older, practice]) {
    const saved = applyCaseResult(round, candidate, 2);
    assert.deepEqual(saved.telemetry.caseResults, { 'case-01': completed });
    assert.deepEqual(saved.telemetry.preTestAnswers, { 1: 'ข' });
    assert.equal(hasCompletedCase(saved.telemetry.caseResults ?? {}), true);
  }
  const newest = { ...completed, demoScore: 94, completedAt: '2026-12-04T10:00:00Z' };
  assert.deepEqual(applyCaseResult(round, newest, 2).telemetry.caseResults, { 'case-01': newest });
});
