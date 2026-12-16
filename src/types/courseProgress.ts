import type { GameResult, GameTelemetry } from './game';

export type Results = NonNullable<GameTelemetry['caseResults']>;
export const cases = ['case-01','case-02'] as const;
type CaseKey = typeof cases[number];

function isCompletedResult(key: CaseKey, entry?: GameResult) {
  return !!entry && entry.caseId === key && Number.isFinite(Date.parse(entry.completedAt)) &&
    entry.scoreStatus === 'demo' && typeof entry.demoScore === 'number' &&
    Number.isFinite(entry.demoScore) && entry.demoScore >= 0 && entry.demoScore <= 100 &&
    Array.isArray(entry.findings) && [entry.attempts, entry.mistakes, entry.hints, entry.durationMs]
      .every(value => Number.isFinite(value) && value >= 0);
}

export function completedCaseKeys(results: Results) {
  return cases.filter(key => isCompletedResult(key, results[key]));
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
  const collect = (entry?: GameResult) => {
    if (!entry) return;
    const key = cases.find(caseId => caseId === entry.caseId);
    if (!key || !isCompletedResult(key, entry)) return;
    if (!results[key] || Date.parse(results[key]!.completedAt) <= Date.parse(entry.completedAt)) results[key] = entry;
  };
  try {
    const saved = JSON.parse(localStorage.getItem(resultKey(id)) ?? '{}');
    cases.forEach(key => collect(saved?.[key]));
  } catch { /* Session results remain usable in private browsing. */ }
  collect(current?.gameResult);
  cases.forEach(key => collect(current?.caseResults?.[key]));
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
