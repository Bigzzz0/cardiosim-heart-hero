import { startPrototype } from '../server/backend-demo.mjs';

const playerPreview = process.argv.includes('--player');

// Creates a fresh, loopback-only demo on every launch. No real identities or saved games.
function seedAdminPreview(store, setTime) {
  const now = Date.now();
  const daysBack = [13, 12, 11, 10, 9, 9, 8, 8, 7, 7, 7, 6, 5, 5, 5, 4, 4, 3, 3, 3, 3, 2, 2, 2, 1, 1, 1, 0, 0, 0, 0, 0];
  const steps = ['pre', 'before', 'lessons', 'cases', 'report', 'post', 'after', 'survey', 'results'];
  const samples = [
    ['ASSESSMENT', 'stethoscope', 'head'],
    ['IO_BALANCE', 'iv-intake', 'output'],
    ['ECG_PLACEMENT', 'leads', 'board'],
    ['ABC_ASSESSMENT', 'hand', 'wrist'],
  ];
  const answers = seed => Object.fromEntries(Array.from({ length: 10 }, (_, i) => [i + 1, 'กขคง'[(seed + i) % 4]]));
  const confidence = base => Object.fromEntries(Array.from({ length: 17 }, (_, i) => [i + 1, base + i % 3]));
  for (let i = 1; i <= 24; i++) {
    const account = playerPreview && (i === 1 ? 'kku' : i === 4 ? 'gmail' : null);
    const name = account || 'learner' + String(i).padStart(2, '0');
    const user = { id: 'demo:' + name, email: name + '@example.invalid', accountType: account || (i % 3 ? 'kku' : 'gmail') };
    for (let j = 0; j < (i <= 8 ? 2 : 1); j++) {
      const n = i + j * 24;
      const roundId = 'sample-' + n;
      const step = n % 4 ? 'results' : n % 8 ? 'cases' : 'post';
      const finished = step === 'results';
      const start = now - daysBack[n - 1] * 86400000 - 900000;
      setTime(new Date(start + 900000));
      const preScore = 3 + n % 6 + j;
      const events = [];
      const cases = ['case-01', 'case-02'].slice(0, step === 'cases' ? 1 : 2).map((caseId, k) => {
        const mistakes = k ? (n * 3) % 5 : n % 3;
        const durationMs = 95000 + n * 2500 + k * 8000;
        for (let m = 0; m < mistakes; m++) {
          const [stageId, itemId, targetId] = samples[k * 2 + Number((n + m) % 3 === 0)];
          events.push({
            roundId, eventId: roundId + '-' + k + '-' + m, attemptId: 'try-1', caseId,
            stageId, kind: 'wrong_target', reason: 'wrong_target', itemId, targetId,
            atMs: start + k * 300000 + (m + 1) * 15000,
          });
        }
        return { caseId, durationMs, mistakes, attempts: 14 + mistakes, hints: n % 2,
          score: 98 - 9 * mistakes - 3 * (n % 4), completedAt: new Date(start + k * 300000 + durationMs).toISOString() };
      });
      store.putRound(user, { roundId, revision: 0, data: {
        step, selectedLesson: 6, cursor: 0, reviewed: [1, 2, 3, 4, 5, 6], version: 'final-1',
        sent: steps.slice(0, steps.indexOf(step)), createdAt: new Date(start).toISOString(),
        preScore, preAnswers: answers(n), confidenceBefore: confidence(3 + n % 3),
        postAnswers: finished ? answers(n + 1) : {}, cases,
        ...(finished && { postScore: Math.min(10, preScore + 2 + n % 3),
          confidenceAfter: confidence(6 + n % 3),
          surveyScores: Object.fromEntries(Array.from({ length: 10 }, (_, k) => ['q' + (k + 1), 3 + (n + k) % 3])),
          completedAt: new Date(start + 900000).toISOString(), totalTimeSeconds: 900 }),
      } });
      if (events.length) store.addEvents(user, events);
    }
  }
}

const app = await startPrototype({ port: playerPreview ? 4182 : 4181, seedAdminPreview });
console.log(app.origin + (playerPreview ? '/?backend=1' : '/admin-preview'));
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => app.close());
