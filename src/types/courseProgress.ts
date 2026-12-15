import type { GameResult, GameTelemetry } from './game';

export type Results = NonNullable<GameTelemetry['caseResults']>;
export const cases = ['case-01','case-02'] as const;
const player = (studentId: string) => encodeURIComponent(studentId.trim());
export function checkpointKey(caseId: string, studentId = '') {
  return studentId ? `cardiosim.player.${player(studentId)}.checkpoint.${caseId}.v3` : `cardiosim.phaser.checkpoint.${caseId}.v2`;
}
function resultKey(id: string) { return 'cardiosim.player.' + player(id) + '.results.v1'; }

export function readResults(id: string, current?: GameTelemetry): Results {
  if (!id) return {};
  const results: Results = {};
  const collect = (entry?: GameResult) => {
    if (!entry || !cases.some(key => key === entry.caseId) || !Number.isFinite(Date.parse(entry.completedAt)) ||
        entry.scoreStatus !== 'demo' || typeof entry.demoScore !== 'number' || entry.demoScore < 0 || entry.demoScore > 100 ||
        !Array.isArray(entry.findings) || ![entry.attempts,entry.mistakes,entry.hints,entry.durationMs].every(v => Number.isFinite(v) && v >= 0)) return;
    const key = entry.caseId as typeof cases[number];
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
