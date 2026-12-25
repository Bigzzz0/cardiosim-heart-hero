import { tsImport } from 'tsx/esm/api';

// Build just the precondition (a synthetic learner who has finished the course).
// Only the runner reads instrument IDs; the browser runs the actual built app.
export async function finishFixture(page, neighbors = [], scores = { 'case-01': 40 }) {
  const [{ PRETEST_QUESTIONS }, { POSTTEST_QUESTIONS }, { confidenceItems }, { ALL_SURVEY_ITEMS }] =
    await Promise.all(['preTestData', 'postTestData', 'confidence', 'surveyData']
      .map(file => tsImport('../../src/data/' + file + '.ts', import.meta.url)));
  const answers = (items, value) => Object.fromEntries(items.map(item => [item.id, value(item)]));
  const confidence = answers(confidenceItems, () => 5);
  await page.goto('/');
  await page.getByRole('button', { name: 'เริ่มเกม START', exact: true }).click();
  await page.locator('#entry-student-id').fill('QA-CERT');
  await page.locator('#entry-name').fill('ผู้เรียน ทดสอบ');
  await page.getByRole('button', { name: 'เข้าสู่บทเรียน', exact: true }).click();
  await page.getByText('✓ บันทึกแล้ว', { exact: true }).waitFor();
  return page.evaluate(({ assessment, neighbors, scores }) => new Promise((resolve, reject) => {
    const id = sessionStorage.getItem('cardiosim.active.v2');
    const open = indexedDB.open('cardiosim.course', 1);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const transaction = db.transaction('rounds', 'readwrite');
      transaction.onabort = () => { db.close(); reject(transaction.error); };
      transaction.oncomplete = () => { db.close(); resolve(id); };
      const store = transaction.objectStore('rounds');
      const read = store.get(id);
      read.onsuccess = () => {
        const round = read.result;
        const at = round.created;
        round.step = 'results';
        round.sent = Object.fromEntries(['pre', 'before', 'lessons', 'cases', 'report', 'post', 'after', 'survey'].map(step => [step, at]));
        Object.assign(round.telemetry, assessment, { caseResults: Object.fromEntries(Object.entries(scores).map(([caseId, demoScore]) => [caseId, {
          caseId, demoScore, completedAt: at, scoreStatus: 'demo', findings: [],
          attempts: 1, mistakes: 0, hints: 0, durationMs: 1000, clinicalStatus: 'simulation',
        }])) });
        store.put(round);
        for (const [index, { id, owner, name }] of neighbors.entries()) {
          const other = structuredClone(round);
          other.id = id;
          other.owner = other.telemetry.student.studentId = owner;
          other.telemetry.student.name = name;
          other.created = other.updated = new Date(Date.parse(at) + (index + 1) * 1000).toISOString();
          store.add(other);
        }
      };
    };
  }), { neighbors, scores, assessment: { preTestAnswers: answers(PRETEST_QUESTIONS, q => q.options[0].key),
    postTestAnswers: answers(POSTTEST_QUESTIONS, q => q.options[0].key), confidenceBefore: confidence,
    confidenceAfter: confidence, surveyScores: answers(ALL_SURVEY_ITEMS, () => 4) } });
}
