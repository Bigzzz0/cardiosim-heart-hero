import type { CourseSession } from './session';
import { confidenceSummary } from '../data/confidence';
import { ALL_SURVEY_ITEMS } from '../data/surveyData';
import { PRETEST_QUESTIONS } from '../data/preTestData';
import { POSTTEST_QUESTIONS } from '../data/postTestData';
import { hasCompletedCase } from '../types/courseProgress';

export function eligible(round: CourseSession) {
  const t = round.telemetry;
  const results = t.caseResults ?? {};
  return (
    round.step === 'results' &&
    !!round.owner &&
    round.owner === t.student.studentId &&
    !!t.student.name.trim() &&
    hasCompletedCase(results) &&
    !!(round.sent.pre && round.sent.post && round.sent.before && round.sent.after && round.sent.survey) &&
    PRETEST_QUESTIONS.every((q) => q.options.some((o) => o.key === t.preTestAnswers[q.id])) &&
    POSTTEST_QUESTIONS.every((q) => q.options.some((o) => o.key === t.postTestAnswers[q.id])) &&
    confidenceSummary(t.confidenceBefore).overall !== null &&
    confidenceSummary(t.confidenceAfter).overall !== null &&
    ALL_SURVEY_ITEMS.every((q) => [1, 2, 3, 4, 5].includes(t.surveyScores[q.id]))
  );
}
