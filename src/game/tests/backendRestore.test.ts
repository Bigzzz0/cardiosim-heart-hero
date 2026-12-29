import test from 'node:test';
import assert from 'node:assert/strict';
import { restoredRound, retainLocalDetails, pullAfterUploads } from '../../backend/restore';
import { ownerOf } from '../../backend/session';
import type { BackendUser, ProgressRecord } from '../../backend/sync';
import { nextStep } from '../../course/session';
import { instruments } from '../../data/confidence';
import { researchRow } from '../../services/researchExporter';
import { storageOwner } from '../../types/cardioGameBridge';
import { hasCompletedCase } from '../../types/courseProgress';
import { eligible } from '../../course/eligibility';

const user: BackendUser = { id: 'demo:gmail', email: 'player@example.test', role: 'player', accountType: 'gmail' };
const created = '2026-10-01T02:30:00.000Z';
const preDate = '2026-10-01T02:34:00.000Z';
const caseDate = '2026-10-01T02:50:00.000Z';
const completed = '2026-10-01T03:00:00.000Z';
const updated = '2026-10-01T04:00:00.000Z';
const snapshot: ProgressRecord = {
  roundId: 'round-1', revision: 3, updatedAt: updated,
  data: {
    step: 'results', cursor: 0, reviewed: [1, 2], selectedLesson: 2, version: instruments.knowledge,
    sent: ['pre', 'before', 'lessons', 'cases', 'report', 'post', 'after', 'survey'],
    preAnswers: { 1: 'ก' }, postAnswers: { 1: 'ข' }, preScore: 4, postScore: 7,
    confidenceBefore: { 1: 3 }, confidenceAfter: { 1: 4 }, surveyScores: { q1: 4 },
    cases: [{ caseId: 'case-01', completedAt: caseDate, durationMs: 3000, attempts: 4, mistakes: 1, hints: 0, score: 90 }],
    createdAt: created, completedAt: completed, instrumentVersions: instruments,
    sentAt: { pre: preDate, survey: '2026-10-01T03:00:00.001Z' }, totalTimeSeconds: 85.25,
  },
};

test('fresh storage restores immutable receipt separately from editable profile and retains legacy local dates', () => {
  const certificate = { roundId: snapshot.roundId, name: 'Issued Student', email: 'student@example.test', issuedAt: created };
  const fresh = restoredRound({ ...snapshot, certificate }, { ...user, id: 'google:synthetic' })!;
  assert.deepEqual(fresh.certificate, certificate);
  assert.deepEqual(fresh.telemetry.certificateDates, [created]);
  assert.equal(eligible(fresh), true, 'issued receipt reprints despite unknown legacy assessment dates');
  const local = structuredClone(fresh);
  local.telemetry.student.name = 'Edited Profile';
  local.telemetry.certificateDates = [updated];
  const merged = retainLocalDetails(fresh, local).candidate;
  assert.equal(merged.telemetry.student.name, 'Edited Profile');
  assert.equal(merged.certificate?.name, 'Issued Student');
  assert.equal(merged.certificate?.issuedAt, created);
  assert.equal(merged.certificate?.email, 'student@example.test');
  assert.deepEqual(merged.telemetry.certificateDates, [updated], 'legacy dates preserved separately');
});

test('restored progress preserves account, revisions, dates, time, telemetry and Hake gain without fabricating missing detail', () => {
  const round = restoredRound(snapshot, user)!;
  assert.equal(round.owner, ownerOf(user.id));
  assert.deepEqual(round.cloud, { revision: 3, dirty: false });
  assert.deepEqual(round.versions, instruments);
  assert.equal(round.created, created);
  assert.equal(round.updated, updated);
  assert.equal(round.sent.pre, preDate);
  assert.equal(round.sent.post, '');
  assert.equal(round.telemetry.completedAt, completed);
  assert.equal(round.telemetry.totalTimeSeconds, 85.25);
  assert.equal(round.telemetry.learningGain, 0.5);
  assert.equal(round.telemetry.caseResults?.['case-01']?.completedAt, caseDate);
  assert.equal(hasCompletedCase(round.telemetry.caseResults!), true);
  assert.equal(nextStep(round), 'results');
  assert.equal(round.telemetry.certificateDates, undefined);
});

test('a legacy snapshot leaves absent dates and elapsed time unknown but does not drop completed case/course status', () => {
  const data = { ...snapshot.data, createdAt: undefined, updatedAt: undefined, sentAt: undefined,
    totalTimeSeconds: undefined, completedAt: undefined, instrumentVersions: undefined,
    cases: snapshot.data.cases.map(item => ({ ...item, completedAt: undefined })),
  };
  const round = restoredRound({ ...snapshot, data }, user)!;
  assert.equal(round.created, '');
  assert.equal(round.sent.survey, '');
  assert.equal(round.telemetry.completedAt, undefined);
  assert.equal(round.telemetry.caseResults?.['case-01']?.completedAt, '');
  assert.equal(round.cloud?.unknownElapsed, true);
  assert.equal(researchRow(round).duration_s, null);
  assert.equal(hasCompletedCase(round.telemetry.caseResults!), true);
  assert.equal(nextStep(round), 'results');
  const perfect = restoredRound({ ...snapshot, data: { ...data, preScore: 10 } }, user)!;
  assert.equal(perfect.telemetry.learningGain, undefined);
});

test('an unsupported instrument version is refused; same-version remote update preserves local-only case detail', () => {
  assert.equal(restoredRound({ ...snapshot, data: { ...snapshot.data,
    instrumentVersions: { ...instruments, confidence: 'future' } } }, user), null);
  const local = restoredRound(snapshot, user)!;
  local.telemetry.feedbackText = 'local only';
  local.caseCompletions = { 'case-01': 'receipt' };
  local.telemetry.caseResults!['case-01']!.findings = ['assessment'];
  local.telemetry.caseResults!['case-01']!.cloudSummary = undefined;
  const remote = restoredRound({ ...snapshot, revision: 4 }, user)!;
  const equal = retainLocalDetails(remote, local);
  assert.equal(equal.preserve, false);
  assert.equal(equal.candidate.telemetry.feedbackText, 'local only');
  assert.deepEqual(equal.candidate.telemetry.caseResults!['case-01']!.findings, ['assessment']);
  assert.equal(equal.candidate.caseCompletions?.['case-01'], 'receipt');
  remote.telemetry.caseResults!['case-01']!.attempts++;
  const changed = retainLocalDetails(remote, local);
  assert.equal(changed.preserve, true);
  assert.equal(changed.candidate.caseCompletions?.['case-01'], undefined);
});

test('an isolated duplicate uses the original game checkpoint lane without taking its old sync identity', () => {
  const round = restoredRound(snapshot, user)!;
  const bridge = { roundId: 'copy-id', gameStorageId: round.id, retryStage: 2, student: round.telemetry.student, telemetry: round.telemetry };
  assert.equal(storageOwner(bridge), 'round:round-1:retry:2');
  assert.equal(storageOwner({ ...bridge, gameStorageId: undefined }), 'round:copy-id:retry:2');
  assert.equal(bridge.roundId, 'copy-id');
});

test('an empty server list is read again after waiting rounds have uploaded', async () => {
  const server: ProgressRecord[] = [];
  let durability = 'queued';
  const sync = {
    pull: async () => [...server],
    flush: async () => { server.push(snapshot); durability = 'confirmed'; },
    status: () => ({ durability }),
  };
  assert.deepEqual(await pullAfterUploads(sync), [snapshot]);
  server.length = 0;
  assert.deepEqual(await pullAfterUploads(sync), [], 'nothing waiting: a truly empty account stays empty');
});
