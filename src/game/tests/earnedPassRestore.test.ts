import test from 'node:test';
import assert from 'node:assert/strict';
import { applyCaseResult, start } from '../../course/session';
import { courseSnapshot, ownerOf } from '../../backend/session';
import { restoredRound, retainLocalDetails } from '../../backend/restore';
import { earnedCasePasses } from '../../types/courseProgress';
import { eligible } from '../../course/eligibility';
import { knowledgeQuestions } from '../../data/knowledgeVersions';
import type { BackendUser } from '../../backend/sync';
import { createBackendSync } from '../../backend/sync';
import type { GameResult } from '../../types/game';

test('high full case then lower full replay and stage retry: snapshot proof and fresh-storage earned rights remain separate from latest60', async () => {
  const user: BackendUser = { id: 'google:synthetic-earned', email: 'earned@example.test', accountType: 'gmail', role: 'player' };
  let round = start({ studentId: ownerOf(user.id), name: 'Earned Student' });
  const date = '2026-12-29T05:00:00.000Z';
  const result = (caseId: string, score: number, completedAt = date): GameResult => ({ caseId, scoreStatus: 'demo', demoScore: score,
    completedAt, attempts: 24, mistakes: score < 70 ? 14 : 0, hints: 0, durationMs: 6000, findings: [], clinicalStatus: 'simulation' });
  round = applyCaseResult(round, result('case-01',100), 6, 'original-case-01');
  round = applyCaseResult(round, result('case-02',100), 6, 'original-case-02');
  const highProofs = courseSnapshot(round).data.qualifyingAttempts!;
  round = applyCaseResult(round, result('case-01',60,'2026-12-29T06:00:00.000Z'),6,'lower-full');
  const stage = applyCaseResult(round, result('case-01',90,'2026-12-29T07:00:00.000Z'),6,'stage-only',5);
  const composite = courseSnapshot(stage).data.qualifyingAttempts![0];
  assert.equal(composite.attemptId, 'stage-only');
  assert.equal(composite.stages![0].attemptId, 'lower-full', 'unchanged stages keep their actual latest full-case source');
  assert.equal(composite.stages![4].attemptId, 'stage-only', 'only retried stage changes source');
  round.step = 'results';
  round.sent = Object.fromEntries(['pre','post','before','after','survey'].map(s => [s,date]));
  round.telemetry.preTestAnswers = Object.fromEntries(knowledgeQuestions('pre',round.versions.knowledge)!.map(q => [q.id,q.options[0].key]));
  round.telemetry.postTestAnswers = Object.fromEntries(knowledgeQuestions('post',round.versions.knowledge)!.map(q => [q.id,q.options[0].key]));
  round.telemetry.confidenceBefore = round.telemetry.confidenceAfter = Object.fromEntries(Array.from({length:17},(_,i) => [i+1,5]));
  round.telemetry.surveyScores = Object.fromEntries(Array.from({length:10},(_,i) => ['q'+(i+1),5]));
  const snapshot = courseSnapshot(round);
  assert.equal(snapshot.data.cases.find(c => c.caseId === 'case-01')!.score,60);
  const sync = createBackendSync(user, {
    storage: { getItem:()=>null,setItem:()=>{},removeItem:()=>{},clear:()=>{},key:()=>null,length:0 },
    fetch: async () => Response.json({ rounds: [{ ...snapshot, revision:3, earnedPasses:highProofs }],nextCursor:null }),
  });
  const [pulled] = await sync.pull(); sync.dispose();
  const fresh = restoredRound(pulled, user)!;
  assert.equal(fresh.certificate, undefined);
  assert.equal(fresh.telemetry.caseResults!['case-01']!.demoScore,60);
  assert.equal(earnedCasePasses(fresh)['case-01']!.score,100);
  assert.equal(eligible(fresh),true, 'first issuance remains offered before any receipt');
  const noServerProof = restoredRound({ ...snapshot, revision: 3 }, user)!;
  assert.equal(eligible(noServerProof),false, 'raw candidate claim is not a restored server pass');
  assert.equal(earnedCasePasses(retainLocalDetails(fresh,noServerProof).candidate)['case-01']!.score,100);
});
