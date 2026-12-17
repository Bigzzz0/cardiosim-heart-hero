import assert from 'node:assert/strict';
import test from 'node:test';
import { start } from '../../course/session';
import { GAME_RETURN_KEY, prepareFreshGameReturn, readGameReturn, writeGameReturn, type CardioGameReturn } from '../../types/cardioGameBridge';

function bridge(owner: string, roundId?: string): CardioGameReturn {
  const student = { studentId: owner, name: 'ผู้เล่น' };
  return { student, telemetry: start(student).telemetry, roundId, roundRevision: 3 };
}
function pending(launch: CardioGameReturn): CardioGameReturn {
  return {
    ...launch,
    pendingResult: {
      completionId: 'proof-only',
      elapsedSeconds: 45,
      result: {
        caseId: 'case-01', completedAt: '2026-12-17T03:00:00.000Z', durationMs: 45_000,
        attempts: 4, mistakes: 1, hints: 0, findings: [], clinicalStatus: 'simulation',
        scoreStatus: 'demo', demoScore: 80,
      },
    },
  };
}
function withSlot(raw: string | null, run: (stored: () => string | null) => void, readFails = false) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: {
    getItem(key: string) {
      assert.equal(key, GAME_RETURN_KEY);
      if (readFails) throw new Error('storage unavailable');
      return raw;
    },
    setItem(key: string, value: string) {
      assert.equal(key, GAME_RETURN_KEY);
      raw = value;
    },
  } });
  try { run(() => raw); }
  finally {
    if (previous) Object.defineProperty(globalThis, 'sessionStorage', previous);
    else delete (globalThis as { sessionStorage?: Storage }).sessionStorage;
  }
}

test('fresh course and legacy review launches leave a staged result exactly as stored', () => {
  const current = bridge('cardiosim-account:demo:gmail', 'course-round');
  const original = JSON.stringify(pending(current));
  withSlot(original, stored => {
    assert.equal(prepareFreshGameReturn(current), 'pending');
    assert.equal(prepareFreshGameReturn(bridge('legacy-learner')), 'pending');
    assert.equal(stored(), original);
  });
});

test('an existing game may still finish its handoff, then legacy review can open normally', () => {
  const current = bridge('cardiosim-account:demo:gmail', 'course-round');
  withSlot(JSON.stringify(pending(current)), () => {
    assert.equal(writeGameReturn(current), true);
    const reviewer = bridge('legacy-learner');
    assert.equal(prepareFreshGameReturn(reviewer), 'ready');
    assert.equal(readGameReturn()?.student.studentId, reviewer.student.studentId);
    assert.equal(readGameReturn()?.pendingResult, undefined);
  });
});

test('fresh launch fails safely rather than overwriting an unreadable tab slot', () => {
  const original = JSON.stringify(pending(bridge('legacy-learner', 'course-round')));
  withSlot(original, stored => {
    assert.equal(prepareFreshGameReturn(bridge('guest')), 'unavailable');
    assert.equal(stored(), original);
  }, true);
});
