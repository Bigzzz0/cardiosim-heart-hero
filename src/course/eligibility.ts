import type { CourseSession } from './session';
import { confidenceSummary } from '../data/confidence';
import { ALL_SURVEY_ITEMS } from '../data/surveyData';
import { PRETEST_QUESTIONS } from '../data/preTestData';
import { POSTTEST_QUESTIONS } from '../data/postTestData';
import { average, cases } from '../types/courseProgress';

export function eligible(round: CourseSession) {
  const t = round.telemetry;
  const results = t.caseResults ?? {};
  const score = average(results);
  return (
    round.step === 'results' &&
    !!round.owner &&
    round.owner === t.student.studentId &&
    !!t.student.name.trim() &&
    score !== null &&
    score >= 70 &&
    cases.every((k) => {
      const r = results[k];
      return (
        r?.caseId === k &&
        r.scoreStatus === 'demo' &&
        typeof r.demoScore === 'number' &&
        r.demoScore >= 0 &&
        r.demoScore <= 100 &&
        Number.isFinite(Date.parse(r.completedAt))
      );
    }) &&
    !!(round.sent.pre && round.sent.post && round.sent.before && round.sent.after && round.sent.survey) &&
    PRETEST_QUESTIONS.every((q) => q.options.some((o) => o.key === t.preTestAnswers[q.id])) &&
    POSTTEST_QUESTIONS.every((q) => q.options.some((o) => o.key === t.postTestAnswers[q.id])) &&
    confidenceSummary(t.confidenceBefore).overall !== null &&
    confidenceSummary(t.confidenceAfter).overall !== null &&
    ALL_SURVEY_ITEMS.every((q) => [1, 2, 3, 4, 5].includes(t.surveyScores[q.id]))
  );
}
