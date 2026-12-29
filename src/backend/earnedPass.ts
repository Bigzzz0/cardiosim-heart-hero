import type { CaseSummary } from './sync';
export interface QualifyingAttempt { attemptId: string; result: CaseSummary; stages?: { stage: number; attemptId: string }[] }
export function readEarnedPasses(value: unknown): QualifyingAttempt[] {
  if (!Array.isArray(value) || value.length > 2) return [];
  const seen = new Set<string>();
  const result: QualifyingAttempt[] = [];
  for (const a of value) {
    const c = a?.result;
    const stages = a?.stages;
    if (!a || typeof a.attemptId !== 'string' || !/^[a-zA-Z0-9_.:-]{1,128}$/.test(a.attemptId) ||
        !c || !['case-01', 'case-02'].includes(c.caseId) || seen.has(c.caseId) ||
        ![c.attempts, c.mistakes, c.hints].every(n => Number.isSafeInteger(n) && n >= 0 && n <= 1_000_000) ||
        !Number.isFinite(c.durationMs) || c.durationMs < 5000 || c.durationMs > 31_536_000_000 ||
        !Number.isInteger(c.score) || c.score < 70 || c.score > 100 ||
        typeof c.completedAt !== 'string' || !Number.isFinite(Date.parse(c.completedAt)) ||
        (stages !== undefined && (!Array.isArray(stages) || stages.length !== 7 || !stages.every((s,i) =>
          s?.stage === i+1 && typeof s.attemptId === 'string' && /^[a-zA-Z0-9_.:-]{1,128}$/.test(s.attemptId))))) return [];
    seen.add(c.caseId);
    result.push({ attemptId: a.attemptId, ...(stages && { stages: stages.map((s: { stage: number; attemptId: string }) => ({ stage: s.stage, attemptId: s.attemptId })) }), result: { caseId: c.caseId, durationMs: c.durationMs,
      attempts: c.attempts, mistakes: c.mistakes, hints: c.hints, score: c.score, completedAt: c.completedAt } });
  }
  return result;
}
