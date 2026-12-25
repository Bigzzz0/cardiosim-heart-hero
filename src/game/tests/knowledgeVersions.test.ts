import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { instruments } from '../../data/confidence';
import { knowledgeQuestions, resolveKnowledgeVersion } from '../../data/knowledgeVersions';
import { PRETEST_QUESTIONS } from '../../data/preTestData';
import { POSTTEST_QUESTIONS } from '../../data/postTestData';
import { start, update, type CourseSession, type SessionPatch } from '../../course/session';
import { restoredRound } from '../../backend/restore';
import { createBackendSync, type BackendUser, type ProgressRecord } from '../../backend/sync';
import type { GameTelemetry } from '../../types/game';

// Only CSS is ignored for these component-function tests. No browser or DOM is
// started: inspect the question each QuizBody shows and invoke the form's submit callback.
const cssHook = registerHooks({
  // A resolve hook, not a load hook: Node 22 rejects CommonJS modules that pass through a synchronous load hook.
  resolve(specifier, context, next) {
    return specifier.endsWith('.css') ? { url: 'data:text/javascript,', shortCircuit: true } : next(specifier, context);
  },
});
const { Stage1PreTest } = await import('../../components/stages/Stage1PreTest');
const { Stage14PostTest } = await import('../../components/stages/Stage14PostTest');
const { Quiz } = await import('../../course/Quiz');
cssHook.deregister();

const user: BackendUser = { id: 'demo:knowledge', email: 'knowledge@example.test', role: 'player', accountType: 'gmail' };
const round = () => start({ studentId: 'knowledge-test', name: 'Test' });
const record = (version: string): ProgressRecord => ({
  roundId: 'knowledge-round', revision: 1,
  data: {
    step: 'pre', cursor: 1, selectedLesson: 1, reviewed: [], sent: [], version,
    instrumentVersions: { ...instruments, knowledge: version },
    preAnswers: { 2: 'ค' }, postAnswers: { 2: 'ข' }, preScore: 3, postScore: 6, cases: [],
  },
});

function quizView(s: CourseSession, finish: (changes?: Partial<GameTelemetry>) => void) {
  const stage = s.step === 'pre' ? Stage1PreTest : Stage14PostTest;
  const element = stage({ round: s, patch: () => {}, finish });
  return Quiz(element.props);
}

test('fresh rounds select the supplied current bank and share every unaffected question with legacy', () => {
  const s = round();
  assert.equal(s.versions.knowledge, 'reflection-2026-12-20');
  assert.notEqual(s.versions, instruments);
  assert.notEqual(s.versions, round().versions);
  for (const [kind, current] of [['pre', PRETEST_QUESTIONS], ['post', POSTTEST_QUESTIONS]] as const) {
    assert.equal(knowledgeQuestions(kind, s.versions.knowledge), current);
    const legacy = knowledgeQuestions(kind, 'final-1')!;
    assert.equal(legacy.length, 10);
    assert.deepEqual(legacy.map(q => q.id), current.map(q => q.id));
    current.filter(q => q.id !== 2).forEach(q => assert.equal(legacy.find(old => old.id === q.id), q));
  }
});

for (const version of ['final-1', instruments.knowledge, undefined]) {
  for (const step of ['pre', 'post'] as const) {
    test(`${String(version)} ${step} displays and grades the selected bank without changing stored data`, () => {
      const s = round();
      s.step = step;
      s.cursor = 1;
      if (version === undefined) delete (s.versions as Partial<typeof s.versions>).knowledge;
      else s.versions.knowledge = version;
      const bank = knowledgeQuestions(step, version)!;
      const current = version === instruments.knowledge;
      const q2 = bank.find(q => q.id === 2)!;
      assert.equal(q2.correctAnswer, step === 'pre' ? (current ? 'ก' : 'ค') : 'ข');
      assert.match(q2.question, current ? /RAAS|กลไกการชดเชย/ : /NYHA Functional Classification/);
      assert.equal(q2.options.find(o => o.key === q2.correctAnswer)!.text,
        current ? (step === 'pre'
          ? 'ไตได้รับเลือดลดลง กระตุ้น RAAS และ ADH ทำให้ร่างกายดูดกลับน้ำและโซเดียมเพิ่มขึ้น'
          : 'ไตได้รับเลือดลดลง กระตุ้น RAAS และ ADH ทำให้ไตดูดกลับน้ำและโซเดียมเพิ่มขึ้น') : 'NYHA Class III');
      const field = step === 'pre' ? 'preTestAnswers' : 'postTestAnswers';
      const scoreField = step === 'pre' ? 'preTestScore' : 'postTestScore';
      s.telemetry[field] = Object.fromEntries(bank.map(q => [q.id, q.correctAnswer]));
      s.telemetry[scoreField] = 3;
      const before = structuredClone(s);
      let result: Partial<GameTelemetry> | undefined;
      const view = quizView(s, changes => { result = changes; });
      assert.deepEqual(bank.map((_, i) => view.props.renderItem(i, 'h').props.question), bank, 'every displayed QuizBody uses the resolved bank');
      view.props.submit();
      assert.equal(result?.[scoreField], 10, 'actual submit callback grades with that same bank');
      assert.deepEqual(s, before, 'render/submit do not mutate the original saved round');

      s.sent[step] = '2026-12-01T00:00:00.000Z';
      result = undefined;
      const submitted = quizView(s, changes => { result = changes; });
      if (step === 'pre') {
        assert.equal(submitted.type.name, 'PreTestResult');
        assert.equal(submitted.props.round.telemetry.preTestScore, 3);
      } else submitted.props.submit();
      assert.equal(result, undefined, 'completed historical quiz cannot be silently regraded');
      assert.equal(s.telemetry[scoreField], 3);
      const stage = (step === 'pre' ? Stage1PreTest : Stage14PostTest)({
        round: s, patch: () => assert.fail('submitted answers must be preserved'), finish: () => {},
      });
      if (step === 'post') Quiz(stage.props).props.renderItem(1, 'h').props.choose('ง');
    });
  }
}

test('updates preserve existing versions, answers and scores; missing knowledge is explicitly legacy', () => {
  for (const version of ['final-1', instruments.knowledge, 'future-bank', undefined]) {
    for (const completed of [false, true]) {
      const s = round();
      if (version === undefined) delete (s.versions as Partial<typeof s.versions>).knowledge;
      else s.versions.knowledge = version;
      s.telemetry.preTestAnswers = { 2: 'ค' };
      s.telemetry.postTestAnswers = { 2: 'ข' };
      s.telemetry.preTestScore = 4;
      s.telemetry.postTestScore = 7;
      if (completed) s.sent = { pre: '', post: '' };
      const before = structuredClone(s);
      const next = update(s, { versions: instruments, cursor: 1 } as unknown as SessionPatch);
      assert.equal(next.versions.knowledge, version ?? 'final-1');
      assert.deepEqual(next.telemetry, before.telemetry);
      assert.deepEqual(next.sent, before.sent);
      assert.deepEqual(s, before);
    }
  }
});

test('unknown versions block display and grading and preserve original data', () => {
  for (const version of ['future-bank', '', null, 4]) {
    assert.equal(resolveKnowledgeVersion(version), null);
    assert.equal(knowledgeQuestions('pre', version), null);
    assert.equal(knowledgeQuestions('post', version), null);
  }
  for (const step of ['pre', 'post'] as const) {
    const s = round();
    s.step = step;
    s.versions.knowledge = 'future-bank';
    const before = structuredClone(s);
    const view = quizView(s, () => assert.fail('unknown bank must not grade'));
    assert.equal(view.props.role, 'alert');
    assert.equal(view.props.submit, undefined);
    assert.deepEqual(s, before);
  }
});

test('cloud restore preserves legacy/current versions and stored scores for completed and unfinished rounds', () => {
  for (const version of ['final-1', instruments.knowledge]) {
    for (const complete of [false, true]) {
      for (const instrumentMetadata of [false, true]) {
        const snapshot = record(version);
        if (complete) { snapshot.data.step = 'results'; snapshot.data.sent = ['pre', 'post']; }
        if (!instrumentMetadata) delete snapshot.data.instrumentVersions;
        const before = structuredClone(snapshot);
        const restored = restoredRound(snapshot, user)!;
        assert.ok(restored);
        assert.equal(restored.versions.knowledge, version);
        assert.equal(update(restored, { cursor: 0 }).versions.knowledge, version);
        assert.deepEqual(restored.telemetry.preTestAnswers, snapshot.data.preAnswers);
        assert.deepEqual(restored.telemetry.postTestAnswers, snapshot.data.postAnswers);
        assert.equal(restored.telemetry.preTestScore, 3);
        assert.equal(restored.telemetry.postTestScore, 6);
        assert.deepEqual(snapshot, before);
      }
    }
  }
  assert.equal(restoredRound(record('unknown'), user), null);
  const mismatch = record('final-1');
  mismatch.data.instrumentVersions!.knowledge = instruments.knowledge;
  assert.equal(restoredRound(mismatch, user), null);
  for (const field of ['confidence', 'satisfaction'] as const) {
    const snapshot = record('final-1');
    snapshot.data.instrumentVersions![field] = 'future';
    assert.equal(restoredRound(snapshot, user), null);
  }
});

test('backend client validation and serialization accept the new version without relabelling it', async () => {
  const entries = new Map<string, string>();
  const storage: Storage = {
    get length() { return entries.size; },
    key: i => [...entries.keys()][i] ?? null,
    clear: () => entries.clear(), removeItem: key => { entries.delete(key); },
    getItem: key => entries.get(key) ?? null, setItem: (key, value) => { entries.set(key, value); },
  };
  const sync = createBackendSync(user, { storage, fetch: async () => { throw new Error('No network in focused test'); } });
  try {
    assert.equal(await sync.queueProgress(record(instruments.knowledge), 1), true);
    const queued = [...entries.values()].map(value => JSON.parse(value)).find(row => row.request);
    assert.equal(queued.request.version, instruments.knowledge);
    assert.equal(queued.request.instrumentVersions.knowledge, instruments.knowledge);
  } finally { sync.dispose(); }
});
