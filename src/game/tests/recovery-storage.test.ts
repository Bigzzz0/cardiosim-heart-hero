import assert from 'node:assert/strict';
import test from 'node:test';
import { stageResults, stageStarts } from '../../course/stages';
import { GAME_RETURN_KEY } from '../../types/cardioGameBridge';
import { checkpointKey } from '../../types/courseProgress';
import { caseRegistry } from '../cases';
import { CaseEngine } from '../core/CaseEngine';
import { clearCheckpoint, openCheckpoint, readCheckpoint, saveCheckpoint } from '../core/checkpoint';

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
    removeItem: (key: string) => data.delete(key),
  };
}

function withStorage(run: (local: ReturnType<typeof memoryStorage>, session: ReturnType<typeof memoryStorage>,
                           url: {search: string}) => void) {
  const local = memoryStorage(), session = memoryStorage(), url = { search: '' };
  const previous = new Map<string, PropertyDescriptor | undefined>();
  try {
    for (const [key, value] of Object.entries({ localStorage: local, sessionStorage: session, location: url })) {
      previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
      Object.defineProperty(globalThis, key, { value, configurable: true });
    }
    run(local, session, url);
  } finally {
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
}

const learner = { student: { studentId: 'learner-A' }, telemetry: {} };

test('a lost or invalid course session cannot read, replace or reset practice saves', () => {
  withStorage((local, session, url) => {
    for (const config of caseRegistry) {
      url.search = '';
      const save = new CaseEngine(config).checkpoint();
      assert.equal(saveCheckpoint(save), true);
      const practice = checkpointKey(config.id);
      const snapshot = local.getItem(practice);
      assert(snapshot);
      url.search = '?from=web';
      for (const raw of [
        null, '{', { student: { studentId: '  ' }, telemetry: {} }, { ...learner, roundId: ' ' },
        { ...learner, retryStage: 2 }, { ...learner, roundId: 'A', retryStage: 0 },
        { ...learner, roundId: 'A', retryStage: 8 },
      ]) {
        if (raw === null) session.removeItem(GAME_RETURN_KEY);
        else session.setItem(GAME_RETURN_KEY, typeof raw === 'string' ? raw : JSON.stringify(raw));
        assert.equal(readCheckpoint(config), null);
        assert.equal(saveCheckpoint({ ...save, elapsed: 250 }), false);
        assert.equal(clearCheckpoint(config.id), false);
        assert.equal(local.getItem(practice), snapshot);
      }
      url.search = '';
      assert.equal(readCheckpoint(config)?.elapsed, save.elapsed);
    }
  });
});

test('legacy, course and retry saves stay independent across both case IDs', () => {
  withStorage((local, session, url) => {
    url.search = '?case=case-02&from=web';
    const slots = [
      [learner, 'learner-A'],
      [{ ...learner, roundId: 'B' }, 'round:B'],
      [{ ...learner, roundId: 'B', retryStage: 1 }, 'round:B:retry:1'],
      [{ ...learner, roundId: 'B', retryStage: 7 }, 'round:B:retry:7'],
    ] as const;
    for (const config of caseRegistry) {
      const save = new CaseEngine(config).checkpoint();
      for (const [index, [bridge, owner]] of slots.entries()) {
        session.setItem(GAME_RETURN_KEY, JSON.stringify(bridge));
        assert.equal(readCheckpoint(config), null);
        assert.equal(saveCheckpoint({ ...save, elapsed: index + 1 }), true);
        assert.ok(local.getItem(checkpointKey(config.id, owner)));
      }
    }
    for (const config of caseRegistry) {
      for (const [index, [bridge]] of slots.entries()) {
        session.setItem(GAME_RETURN_KEY, JSON.stringify(bridge));
        assert.equal(readCheckpoint(config)?.elapsed, index + 1);
        assert.equal(clearCheckpoint(config.id), true);
        assert.equal(readCheckpoint(config), null);
      }
    }
    assert.equal(local.data.size, 0);
  });
});

test('a compact save restores chart labels, captured values and stage starts without mutating live play', () => {
  withStorage((local) => {
    for (const config of caseRegistry) {
      const save = new CaseEngine(config).checkpoint();
      save.mission = 'DIAGNOSIS';
      save.chart = config.findings.map((finding, index) => ({
        ...finding, mission: 'PATIENT_INFORMATION', at: index,
        ...(index === 0 ? { vitals: { ...config.initialVitals } } : {}),
      }));
      save.stageStarts = [{ ...save, mission: 'PATIENT_INFORMATION' }, { ...save }];
      const legacy = JSON.stringify(save);
      const slot = checkpointKey(config.id);
      local.setItem(slot, legacy);
      const restored = readCheckpoint(config);
      assert.ok(restored);
      assert.equal(saveCheckpoint(save), true);
      const compact = local.getItem(slot);
      assert.ok(compact && compact.length < legacy.length * 0.75, 'at least a quarter smaller for a filled chart');
      assert.equal(JSON.stringify(save), legacy, 'saving does not mutate the live chart');
      assert.deepEqual(readCheckpoint(config), restored);
    }
  });
});

test('declined writes keep the previous save usable; blocked reads never throw', () => {
  withStorage((local) => {
    const config = caseRegistry[0];
    const save = new CaseEngine(config).checkpoint();
    assert.equal(saveCheckpoint(save), true);
    const unavailable = () => { throw new Error('storage unavailable'); };
    local.setItem = unavailable;
    assert.equal(saveCheckpoint({ ...save, elapsed: 5000 }), false);
    assert.equal(readCheckpoint(config)?.elapsed, save.elapsed);
    local.getItem = unavailable;
    local.removeItem = unavailable;
    assert.equal(readCheckpoint(config), null);
    assert.equal(clearCheckpoint(config.id), false);
  });
});

test('a stale tab cannot replace or remove another tab’s checkpoint, even after a preview', () => {
  withStorage(() => {
    for (const config of caseRegistry) {
      const snapshot = new CaseEngine(config).checkpoint();
      const first = openCheckpoint(config), second = openCheckpoint(config);
      assert.equal(first.read(), null);
      assert.equal(second.read(), null);
      assert.equal(first.save(snapshot), 'saved');
      assert.equal(second.save(snapshot), 'conflict');
      assert.equal(first.clear(), 'saved');
      assert.equal(second.save(snapshot), 'conflict', 'an external reset must not revive the stale tab');
      assert.equal(first.save(snapshot), 'saved');
      assert.equal(second.read()?.elapsed, snapshot.elapsed);
      assert.equal(second.save({ ...snapshot, elapsed: 250 }), 'saved');
      assert.equal(readCheckpoint(config)?.elapsed, 250);
      assert.equal(first.save({ ...snapshot, elapsed: 500 }), 'conflict');
      assert.equal(first.clear(), 'conflict');
      assert.equal(first.read()?.elapsed, 250);
      assert.equal(first.save({ ...snapshot, elapsed: 750 }), 'saved');
      assert.equal(first.clear(), 'saved');
      assert.equal(second.save(snapshot), 'conflict');
      assert.equal(readCheckpoint(config), null);
    }
  });
});

test('a failed write allows a same-round retry but never writes to a different course slot', () => {
  withStorage((local, session, url) => {
    url.search = '?from=web';
    const config = caseRegistry[0];
    const snapshot = new CaseEngine(config).checkpoint();
    const round = (roundId: string) => session.setItem(GAME_RETURN_KEY, JSON.stringify({ ...learner, roundId, retryStage: 2 }));
    round('A');
    const tab = openCheckpoint(config);
    assert.equal(tab.read(), null);
    assert.equal(tab.save(snapshot), 'saved');
    const setItem = local.setItem;
    local.setItem = () => { throw new Error('temporary quota failure'); };
    assert.equal(tab.save({ ...snapshot, elapsed: 50 }), 'unavailable');
    local.setItem = setItem;
    assert.equal(tab.save({ ...snapshot, elapsed: 100 }), 'saved');
    round('B');
    assert.equal(tab.save(snapshot), 'unavailable');
    assert.equal(tab.clear(), 'unavailable');
    assert.equal(readCheckpoint(config), null);
    round('A');
    assert.equal(tab.read()?.elapsed, 100);
  });
});

test('retrying a quota failure does not replace a newer save or resurrect a reset from another tab', () => {
  for (const reset of [false, true]) withStorage(local => {
    const config = caseRegistry[0];
    const snapshot = new CaseEngine(config).checkpoint();
    const original = openCheckpoint(config);
    assert.equal(original.read(), null);
    assert.equal(original.save(snapshot), 'saved');
    const other = openCheckpoint(config);
    assert.equal(other.read()?.elapsed, snapshot.elapsed);
    const write = local.setItem;
    local.setItem = () => { throw new Error('temporary quota failure'); };
    const pending = { ...snapshot, elapsed: 100 };
    assert.equal(original.save(pending), 'unavailable');
    local.setItem = write;
    assert.equal(reset ? other.clear() : other.save({ ...snapshot, elapsed: 200 }), 'saved');
    assert.equal(original.save(pending), 'conflict');
    assert.equal(readCheckpoint(config)?.elapsed ?? null, reset ? null : 200);
  });
});

test('damaged retry history does not invalidate the current mission or fabricate a stage result', () => {
  withStorage((local) => {
    for (const config of caseRegistry) {
      const snap = new CaseEngine(config).checkpoint();
      const finding = config.findings[0];
      const current = {
        ...snap, mission: 'MEDICATION' as const, elapsed: 4200,
        chart: [{ ...finding, mission: 'PATIENT_INFORMATION' as const, at: 900 }],
        score: { ...snap.score, hintCount: 1 },
      };
      const first = { ...snap, mission: stageStarts[0], elapsed: 600 };
      const second = { ...snap, mission: stageStarts[1], elapsed: 1800 };
      const third = { ...snap, mission: stageStarts[2], elapsed: 2400 };
      const slot = checkpointKey(config.id);
      for (const badStart of [null, { ...second, chart: [null] }, { ...second, stageStarts: [first] }, third]) {
        local.setItem(slot, JSON.stringify({ ...current, stageStarts: [first, badStart, third] }));
        const recovered = readCheckpoint(config);
        assert.ok(recovered);
        assert.deepEqual(recovered.stageStarts?.map(entry => entry.mission), [stageStarts[0]]);
        assert.deepEqual(stageResults(recovered), {}, 'incomplete history produces no stage scores');
        const resumed = new CaseEngine(config);
        resumed.restore(recovered);
        assert.equal(resumed.mission.current.id, 'MEDICATION');
        assert.equal(resumed.elapsed, 4200);
        assert.equal(resumed.score.data.hintCount, 1);
        assert.equal(resumed.chart[0]?.id, finding.id);
        assert.equal(saveCheckpoint(resumed.checkpoint()), true);
        assert.equal(readCheckpoint(config)?.stageStarts?.length, 1);
      }

      local.setItem(slot, JSON.stringify({ ...current, stageStarts: false }));
      assert.deepEqual(readCheckpoint(config)?.stageStarts, []);
      local.setItem(slot, JSON.stringify({ ...current, elapsed: -1, stageStarts: [first, second] }));
      assert.equal(readCheckpoint(config), null, 'invalid live progress is still rejected');
    }
  });
});


test('completion metadata survives a summary reload without invalidating older checkpoints', () => {
  withStorage(local => {
    const config = caseRegistry[0];
    const engine = new CaseEngine(config);
    const key = checkpointKey(config.id);
    const completion = { id: 'attempt-receipt', at: '2026-12-17T03:42:00.000Z' };
    engine.mission.jumpTo('CASE_SUMMARY');
    local.setItem(key, JSON.stringify({ ...engine.checkpoint(), completion }));
    assert.deepEqual(readCheckpoint(config)?.completion, completion);
    local.setItem(key, JSON.stringify({ ...engine.checkpoint(), completion: { id: '', at: 'invalid' } }));
    assert.equal(readCheckpoint(config)?.mission, 'CASE_SUMMARY');
    assert.equal(readCheckpoint(config)?.completion, undefined);
    engine.mission.jumpTo('PATIENT_STABILIZED');
    local.setItem(key, JSON.stringify({ ...engine.checkpoint(), attemptId: 'current-attempt', completion }));
    assert.equal(readCheckpoint(config)?.completion, undefined, 'active attempts cannot inherit old completion metadata');
    assert.equal(readCheckpoint(config)?.attemptId, 'current-attempt', 'a previous station retains the same receipt identity');
  });
});
