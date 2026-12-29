import type { CourseSession } from './session';
import { confidenceSummary } from '../data/confidence';
import { ALL_SURVEY_ITEMS } from '../data/surveyData';
import { knowledgeQuestions } from '../data/knowledgeVersions';
import { cases, earnedCasePasses } from '../types/courseProgress';
import { readCertificateReceipt } from '../backend/certificateReceipt';

// Previously issued certificates remain available without inventing passes.
export const historicalCertificate = (round: CourseSession) => round.certificatePolicy === undefined &&
  (round.telemetry.certificateDates ?? []).some(date => Number.isFinite(Date.parse(date)));

const DEMO_ACCOUNT_OWNER_PREFIX = 'cardiosim-account:demo:';

// demo:* accounts cannot receive certificates. Guests can, under the same pass and
// assessment rules as everyone else. Note that completed gameplay cases carry
// `scoreStatus: 'demo'` (simulation score), which is distinct from a `demo:*` account.
export function eligibleOwnerForCertificate(owner: string): boolean {
  if (!owner) return false;
  if (owner.startsWith(DEMO_ACCOUNT_OWNER_PREFIX)) return false;
  return true;
}

export function eligible(round: CourseSession) {
  const t = round.telemetry;
  // An already-issued server receipt proves the original award. Later replay
  // summaries and unknown legacy assessment dates must not revoke reprinting.
  if (round.owner.startsWith('cardiosim-account:') && readCertificateReceipt(round.certificate, round.id)) {
    return round.step === 'results' && eligibleOwnerForCertificate(round.owner) && round.owner === t.student.studentId;
  }
  const passes = earnedCasePasses(round);
  const pre = knowledgeQuestions('pre', round.versions?.knowledge);
  const post = knowledgeQuestions('post', round.versions?.knowledge);
  return (
    round.step === 'results' &&
    eligibleOwnerForCertificate(round.owner) &&
    round.owner === t.student.studentId &&
    !!t.student.name.trim() &&
    (cases.every(key => passes[key]) || historicalCertificate(round)) &&
    !!(round.sent.pre && round.sent.post && round.sent.before && round.sent.after && round.sent.survey) &&
    !!pre && pre.every((q) => q.options.some((o) => o.key === t.preTestAnswers[q.id])) &&
    !!post && post.every((q) => q.options.some((o) => o.key === t.postTestAnswers[q.id])) &&
    confidenceSummary(t.confidenceBefore).overall !== null &&
    confidenceSummary(t.confidenceAfter).overall !== null &&
    ALL_SURVEY_ITEMS.every((q) => [1, 2, 3, 4, 5].includes(t.surveyScores[q.id]))
  );
}
