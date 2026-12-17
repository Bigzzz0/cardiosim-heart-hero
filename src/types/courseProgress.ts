import type { GameResult, GameTelemetry } from './game';

export type Results = NonNullable<GameTelemetry['caseResults']>;
export const cases = ['case-01','case-02'] as const;
type CaseKey = typeof cases[number];

function isStoredResult(key: CaseKey, entry?: GameResult): entry is GameResult {
  return !!entry && entry.caseId === key &&
    (Number.isFinite(Date.parse(entry.completedAt)) || (entry.cloudSummary === true && entry.completedAt === '')) &&
    ((entry.scoreStatus === 'demo' && typeof entry.demoScore === 'number' &&
      Number.isFinite(entry.demoScore) && entry.demoScore >= 0 && entry.demoScore <= 100) ||
      (entry.scoreStatus === 'unscored' && entry.demoScore === null)) &&
    Array.isArray(entry.findings) && [entry.attempts, entry.mistakes, entry.hints, entry.durationMs]
      .every(value => Number.isFinite(value) && value >= 0);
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
