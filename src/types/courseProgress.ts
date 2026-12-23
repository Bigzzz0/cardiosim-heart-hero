import type { CaseAttempt, CasePass, GameResult, GameTelemetry } from './game';
import type { CourseSession } from '../course/session';
import { reflectionScore, validAccounting } from '../game/systems/ScoreSystem';

export type Results = NonNullable<GameTelemetry['caseResults']>;
export const cases = ['case-01','case-02'] as const;
type CaseKey = typeof cases[number];

export function isStoredResult(key: CaseKey, entry?: GameResult): entry is GameResult {
  return !!entry && entry.caseId === key &&
    (Number.isFinite(Date.parse(entry.completedAt)) || (entry.cloudSummary === true && entry.completedAt === '')) &&
    ((entry.scoreStatus === 'demo' && typeof entry.demoScore === 'number' &&
      Number.isFinite(entry.demoScore) && entry.demoScore >= 0 && entry.demoScore <= 100) ||
      (entry.scoreStatus === 'unscored' && entry.demoScore === null)) &&
    Array.isArray(entry.findings) && [entry.attempts, entry.mistakes, entry.hints, entry.durationMs]
      .every(value => Number.isFinite(value) && value >= 0);
}

// Legacy completions may have no stage detail. When detail is supplied, a
// partial stage set cannot masquerade as a completed case (including retries).
export function isCompletedResult(key: CaseKey, entry?: GameResult): entry is GameResult {
  return isStoredResult(key, entry) && entry.scoreStatus === 'demo' &&
    (entry.scorePolicy === undefined || entry.scorePolicy === 'legacy-v1' || entry.scorePolicy === 'reflection-v2') &&
    (entry.scorePolicy !== 'reflection-v2' || (validAccounting({ scorePolicy: entry.scorePolicy, breakdown: entry.breakdown,
      attempts: entry.attempts, mistakeCount: entry.mistakes, hintCount: entry.hints, completionTime: null }) &&
      reflectionScore(entry.breakdown!, entry.hints) === entry.demoScore)) &&
    (entry.stages === undefined || (Array.isArray(entry.stages) && entry.stages.length === 7 &&
      entry.stages.every((stage, i) => !!stage && stage.stage === i + 1 &&
        [stage.attempts, stage.mistakes, stage.hints, stage.durationMs, stage.score].every(n => Number.isFinite(n) && n >= 0) &&
        stage.score <= 100 && Array.isArray(stage.practice))));
}

export const caseSourceId = (result: GameResult, completionId?: string) => completionId
  ? `completion:${result.caseId}:${completionId}` : `legacy:${result.caseId}:${result.completedAt}`;
export const caseEvidenceRoundId = (round: CourseSession) => round.parentRoundId ?? round.id;

// Pure migration: only still-present results in this round are evidence.
// Saving the normalized round persists the evidence in the same CAS write.
export function withCaseEvidence(round: CourseSession): CourseSession {
  if (!round.owner || round.owner !== round.telemetry.student.studentId) return round;
  const history: CaseAttempt[] = Array.isArray(round.caseAttemptHistory) ? round.caseAttemptHistory.filter(a =>
    a && typeof a.sourceId === 'string' && (a.provenance === 'completion' || a.provenance === 'same-round-backfill') &&
    a.result && cases.some(key => isStoredResult(key, a.result))) : [];
  const passes = { ...round.casePasses };
  for (const key of cases) {
    const result = round.telemetry.caseResults?.[key];
    if (!isCompletedResult(key, result)) continue;
    if (!history.some(a => a.roundId === caseEvidenceRoundId(round) && a.owner === round.owner &&
      a.result.caseId === key && JSON.stringify(a.result) === JSON.stringify(result))) {
      history.push({ roundId: caseEvidenceRoundId(round), owner: round.owner, sourceId: caseSourceId(result),
        provenance: 'same-round-backfill', result: structuredClone(result) });
    }
  }
  for (const attempt of history) {
    const key = cases.find(k => k === attempt.result.caseId);
    if (!key || attempt.roundId !== caseEvidenceRoundId(round) || attempt.owner !== round.owner || !attempt.sourceId ||
      !isCompletedResult(key, attempt.result) || attempt.result.demoScore! < 70) continue;
    const prior = passes[key];
    if (prior && validPass(round, prior, history)) continue;
    passes[key] = { roundId: caseEvidenceRoundId(round), owner: round.owner, caseId: key, sourceId: attempt.sourceId,
      score: attempt.result.demoScore!, earnedAt: attempt.result.completedAt, provenance: attempt.provenance };
  }
  return { ...round, caseAttemptHistory: history, casePasses: passes };
}

function validPass(round: CourseSession, pass: CasePass, history: CaseAttempt[]) {
  return pass.roundId === caseEvidenceRoundId(round) && pass.owner === round.owner && pass.owner === round.telemetry.student.studentId &&
    Number.isFinite(pass.score) && pass.score >= 70 && pass.score <= 100 &&
    history.some(a => a.roundId === caseEvidenceRoundId(round) && a.owner === round.owner && a.sourceId === pass.sourceId &&
      a.provenance === pass.provenance && isCompletedResult(pass.caseId, a.result) &&
      a.result.demoScore === pass.score && a.result.completedAt === pass.earnedAt);
}

export function earnedCasePasses(round: CourseSession) {
  const normalized = withCaseEvidence(round);
  return Object.fromEntries(cases.flatMap(key => {
    const pass = normalized.casePasses?.[key];
    return pass && pass.caseId === key && validPass(normalized, pass, normalized.caseAttemptHistory ?? []) ? [[key, pass]] : [];
  })) as Partial<Record<CaseKey, CasePass>>;
}

function preferredResult(key: CaseKey, current?: GameResult, candidate?: GameResult): GameResult | undefined {
  if (!isStoredResult(key, candidate)) return isStoredResult(key, current) ? current : undefined;
  if (!isStoredResult(key, current)) return candidate;
  if (current.scoreStatus !== candidate.scoreStatus) return current.scoreStatus === 'demo' ? current : candidate;
  if (current.completedAt === '') return candidate;
  if (candidate.completedAt === '') return current;
  return Date.parse(current.completedAt) <= Date.parse(candidate.completedAt) ? candidate : current;
}

export function keepPreferredCase(results: Results, result: GameResult): Results {
  const key = cases.find(key => key === result.caseId);
  if (!key) return results;
  const preferred = preferredResult(key, results[key], result);
  return preferred ? { ...results, [key]: preferred } : results;
}

export function completedCaseKeys(results: Results) {
  return cases.filter(key => {
    const entry = results[key];
    return isStoredResult(key, entry) && entry.scoreStatus === 'demo';
  });
}

export const hasCompletedCase = (results: Results) => completedCaseKeys(results).length > 0;

const player = (studentId: string) => encodeURIComponent(studentId.trim());
export function checkpointKey(caseId: string, studentId = '') {
  return studentId ? `cardiosim.player.${player(studentId)}.checkpoint.${caseId}.v3` : `cardiosim.phaser.checkpoint.${caseId}.v2`;
}
function resultKey(id: string) { return 'cardiosim.player.' + player(id) + '.results.v1'; }

export function readResults(id: string, current?: GameTelemetry): Results {
  if (!id) return {};
  const results: Results = {};
  const collect = (key: CaseKey, entry?: GameResult) => {
    const preferred = preferredResult(key, results[key], entry);
    if (preferred) results[key] = preferred;
  };
  try {
    const saved = JSON.parse(localStorage.getItem(resultKey(id)) ?? '{}');
    cases.forEach(key => collect(key, saved?.[key]));
  } catch { /* Session results remain usable in private browsing. */ }
  const latest = current?.gameResult;
  const latestKey = cases.find(key => key === latest?.caseId);
  if (latestKey) collect(latestKey, latest);
  cases.forEach(key => collect(key, current?.caseResults?.[key]));
  return results;
}

export function saveResults(id: string, results: Results) {
  try { localStorage.setItem(resultKey(id), JSON.stringify(results)); return true; }
  catch { return false; }
}

export function average(results: Results) {
  const a = results['case-01']?.demoScore, b = results['case-02']?.demoScore;
  return a == null || b == null ? null : (a + b) / 2;
}
