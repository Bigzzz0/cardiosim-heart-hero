// Phase 6 Finalization: Regression tests for certificate eligibility policy across
// KKU Mail, Gmail, Guest, demo:* accounts, Skip rounds, scoreStatus:'demo', and cross-device restore.
import assert from 'node:assert/strict';
import test from 'node:test';
import { restoredRound } from '../../backend/restore';
import { guestOwner, ownerOf } from '../../backend/session';
import type { BackendUser, ProgressRecord } from '../../backend/sync';
import { eligible, eligibleOwnerForCertificate } from '../../course/eligibility';
import { skipCases, start, update, type CourseSession } from '../../course/session';
import { POSTTEST_QUESTIONS } from '../../data/postTestData';
import { PRETEST_QUESTIONS } from '../../data/preTestData';
import { ALL_SURVEY_ITEMS } from '../../data/surveyData';

const fullPreAnswers = () => Object.fromEntries(PRETEST_QUESTIONS.map(q => [q.id, q.options[0].key]));
const fullPostAnswers = () => Object.fromEntries(POSTTEST_QUESTIONS.map(q => [q.id, q.options[0].key]));
const fullConfidence = (val: number) => Object.fromEntries(Array.from({ length: 17 }, (_, i) => [i + 1, val]));
const fullSurvey = () => Object.fromEntries(ALL_SURVEY_ITEMS.map(item => [item.id, 5]));

const scoredCase01 = {
  caseId: 'case-01' as const,
  completedAt: '2026-12-25T02:00:00.000Z',
  durationMs: 45_000,
  attempts: 3,
  mistakes: 1,
  hints: 0,
  findings: [],
  clinicalStatus: 'simulation' as const,
  scoreStatus: 'demo' as const, // Simulation score (NOT a demo account!)
  demoScore: 85,
};

const unscoredCase02 = {
  caseId: 'case-02' as const,
  completedAt: '2026-12-25T02:05:00.000Z',
  durationMs: 50_000,
  attempts: 4,
  mistakes: 2,
  hints: 0,
  findings: [],
  clinicalStatus: 'simulation' as const,
  scoreStatus: 'unscored' as const,
  demoScore: null,
};

function makeCompletedRound(owner: string, name: string, opts: { withCase?: boolean; skip?: boolean; unscoredOnly?: boolean } = {}): CourseSession {
  const { withCase = true, skip = false, unscoredOnly = false } = opts;
  const now = '2026-12-25T02:10:00.000Z';
  let round = start({ studentId: owner, name });
  if (skip) round = skipCases(round);
  return update(round, {
    step: 'results',
    reviewed: [1, 2, 3, 4, 5, 6],
    sent: {
      pre: now,
      before: now,
      lessons: now,
      ...(skip ? { cases: now, report: now } : { report: now }),
      post: now,
      after: now,
      survey: now,
    },
    telemetry: {
      preTestAnswers: fullPreAnswers(),
      preTestScore: 7,
      postTestAnswers: fullPostAnswers(),
      postTestScore: 9,
      confidenceBefore: fullConfidence(5),
      confidenceAfter: fullConfidence(8),
      surveyScores: fullSurvey(),
      caseResults: unscoredOnly ? { 'case-02': unscoredCase02 } : withCase ? { 'case-01': scoredCase01, 'case-02': { ...scoredCase01, caseId: 'case-02', demoScore: 70 } } : {},
      completedAt: now,
    },
  });
}

function makeCloudRecord(opts: { withCase?: boolean; skipped?: boolean } = {}): ProgressRecord & { updatedAt: string } {
  const { withCase = true, skipped = false } = opts;
  const now = '2026-12-25T02:10:00.000Z';
  const sent = skipped
    ? ['pre', 'before', 'lessons', 'cases', 'report', 'post', 'after', 'survey']
    : ['pre', 'before', 'lessons', 'report', 'post', 'after', 'survey'];
  return {
    roundId: 'cloud-round-1',
    revision: 8,
    updatedAt: now,
    data: {
      step: 'results',
      cursor: 0,
      reviewed: [1, 2, 3, 4, 5, 6],
      selectedLesson: 6,
      version: 'final-1',
      instrumentVersions: { knowledge: 'final-1', confidence: 'rev-2', satisfaction: '1' },
      sent,
      sentAt: Object.fromEntries(sent.map(k => [k, now])),
      createdAt: '2026-12-25T01:50:00.000Z',
      completedAt: now,
      totalTimeSeconds: 900,
      preAnswers: fullPreAnswers(),
      preScore: 7,
      postAnswers: fullPostAnswers(),
      postScore: 9,
      confidenceBefore: fullConfidence(5),
      confidenceAfter: fullConfidence(8),
      surveyScores: fullSurvey(),
      cases: withCase
        ? [{ caseId: 'case-01', durationMs: 45_000, attempts: 3, mistakes: 1, hints: 0, score: 85, completedAt: now },
           { caseId: 'case-02', durationMs: 50_000, attempts: 4, mistakes: 2, hints: 0, score: 70, completedAt: now }]
        : [],
    },
  };
}

test('one passed case alone cannot unlock a new certificate', () => {
  const round = makeCompletedRound(ownerOf('google:900000000000000000001'), 'KKU');
  round.telemetry.caseResults = { 'case-01': scoredCase01 };
  round.caseAttemptHistory = [];
  round.casePasses = {};
  assert.equal(eligible(round), false);
});

test('KKU Mail and personal Gmail real accounts receive certificate when both cases pass (scoreStatus:demo) and all assessments are completed', () => {
  const kkuRound = makeCompletedRound(ownerOf('google:900000000000000000001'), 'นายทดสอบ ขอนแก่น');
  const gmailRound = makeCompletedRound(ownerOf('google:900000000000000000002'), 'นางสาวทดสอบ จีเมล');
  assert.equal(eligible(kkuRound), true, 'KKU Mail player with both passes must be eligible');
  assert.equal(eligible(gmailRound), true, 'Personal Gmail player with both passes must be eligible');
});

test('Guest receives a certificate under the same rules as a real account', () => {
  const guestRound = makeCompletedRound(guestOwner, 'นายทดสอบ เกสต์');
  assert.equal(eligibleOwnerForCertificate(guestOwner), true);
  assert.equal(eligible(guestRound), true, 'Guest with both passes must be eligible');

  guestRound.telemetry.caseResults = { 'case-01': scoredCase01 };
  guestRound.caseAttemptHistory = [];
  guestRound.casePasses = {};
  assert.equal(eligible(guestRound), false, 'Guest still needs both cases');
});

test('demo:* accounts NEVER receive certificates even with completed cases and assessments', () => {
  const demoKku = makeCompletedRound(ownerOf('demo:kku'), 'ผู้ฝึก kku');
  const demoGmail = makeCompletedRound(ownerOf('demo:gmail'), 'ผู้ฝึก gmail');
  const demoAdmin = makeCompletedRound(ownerOf('demo:admin'), 'ผู้ดูแลจำลอง');

  assert.equal(eligibleOwnerForCertificate(ownerOf('demo:kku')), false);
  assert.equal(eligible(demoKku), false, 'demo:kku must NOT be eligible');
  assert.equal(eligible(demoGmail), false, 'demo:gmail must NOT be eligible');
  assert.equal(eligible(demoAdmin), false, 'demo:admin must NOT be eligible');
});

test('Skip without completing a scored case NEVER grants certificate eligibility (even for real Google accounts)', () => {
  const skippedKku = makeCompletedRound(ownerOf('google:900000000000000000001'), 'นายข้าม เคส', { withCase: false, skip: true });
  const skippedGmail = makeCompletedRound(ownerOf('google:900000000000000000002'), 'นางสาวข้าม เคส', { withCase: false, skip: true });
  const unscoredOnly = makeCompletedRound(ownerOf('google:900000000000000000002'), 'นางสาวไม่คิดคะแนน', { withCase: false, unscoredOnly: true });

  assert.equal(eligible(skippedKku), false, 'Skipped KKU round without completed case must NOT be eligible');
  assert.equal(eligible(skippedGmail), false, 'Skipped Gmail round without completed case must NOT be eligible');
  assert.equal(eligible(unscoredOnly), false, 'Unscored-only case without scored case must NOT be eligible');
});

test('Incomplete questionnaires revoke certificate eligibility even with a completed case', () => {
  const base = makeCompletedRound(ownerOf('google:900000000000000000002'), 'นายทดสอบ ไม่ครบ');
  const missingSurvey = update(base, { sent: { ...base.sent, survey: undefined } });
  const missingPost = update(base, { telemetry: { postTestAnswers: {} } });
  assert.equal(eligible(missingSurvey), false);
  assert.equal(eligible(missingPost), false);
});

test('Cross-device cloud restore preserves exact certificate policy for KKU, Gmail, Skip, and demo:* accounts', () => {
  const kkuUser: BackendUser = { id: 'google:900000000000000000001', email: 'student@kkumail.com', accountType: 'kku', role: 'player' };
  const gmailUser: BackendUser = { id: 'google:900000000000000000002', email: 'student@gmail.com', accountType: 'gmail', role: 'player' };
  const demoUser: BackendUser = { id: 'demo:kku', email: 'kku@example.invalid', accountType: 'kku', role: 'player' };

  const restoredKku = restoredRound(makeCloudRecord({ withCase: true }), kkuUser);
  const restoredGmail = restoredRound(makeCloudRecord({ withCase: true }), gmailUser);
  const restoredSkipped = restoredRound(makeCloudRecord({ withCase: false, skipped: true }), kkuUser);
  const restoredDemo = restoredRound(makeCloudRecord({ withCase: true }), demoUser);

  assert.ok(restoredKku && eligible(restoredKku), 'Restored KKU round with both passes must remain eligible');
  assert.ok(restoredGmail && eligible(restoredGmail), 'Restored Gmail round with both passes must remain eligible');
  assert.ok(restoredSkipped && !eligible(restoredSkipped), 'Restored skipped round must NOT become eligible');
  assert.ok(restoredDemo && !eligible(restoredDemo), 'Restored demo:* round must NOT become eligible');
});

test('Legacy standalone rounds (non-prototype student ID) remain eligible when completed', () => {
  const legacyRound = makeCompletedRound('650123456', 'ผู้เรียน ทดสอบ');
  assert.equal(eligible(legacyRound), true);
});
