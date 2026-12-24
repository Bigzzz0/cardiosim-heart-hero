import type { Checkpoint, MissionState } from '../game/types';
import type { StageResult, GameResult } from '../types/game';
import { emptyBreakdown, freshScore, reflectionScore, validAccounting } from '../game/systems/ScoreSystem';

export const stageStarts: MissionState[] = [
  'PATIENT_INFORMATION',
  'DIAGNOSIS',
  'NURSING_INTERVENTION',
  'MEDICATION',
  'IO_BALANCE',
  'EMERGENCY_TRANSITION',
  'EMERGENCY_TREATMENT',
];
export const stageNames = [
  'ประเมินผู้ป่วย',
  'วินิจฉัยทางการพยาบาล',
  'วางแผนการพยาบาล',
  'บริหารยา',
  'สมดุลสารน้ำ',
  'ประเมินภาวะฉุกเฉิน',
  'จัดการภาวะฉุกเฉิน',
];
export const penaltyScore = (mistakes: number, hints: number) => Math.max(0, 100 - 3 * mistakes - 2 * hints);
export function measure(from: Checkpoint, to: Checkpoint): StageResult {
  if (from.caseId !== to.caseId || from.version !== to.version || to.elapsed < from.elapsed || to.score.attempts < from.score.attempts) throw Error('Invalid stage checkpoint delta');
  const policy = from.score.scorePolicy ?? 'legacy-v1';
  if ((to.score.scorePolicy ?? 'legacy-v1') !== policy || !validAccounting(from.score) || !validAccounting(to.score)) throw Error('Invalid stage score accounting');
  const mistakes = to.score.mistakeCount - from.score.mistakeCount;
  const hints = to.score.hintCount - from.score.hintCount;
  const before = from.score.breakdown, after = to.score.breakdown;
  if (before && after && (before.inspectionKeys.some(key => !after.inspectionKeys.includes(key)) ||
      before.calculationAttempts.some((attempt, i) => JSON.stringify(attempt) !== JSON.stringify(after.calculationAttempts[i])))) throw Error('Nonmonotonic stage accounting');
  const breakdown = policy === 'reflection-v2' && before && after ? {
    otherMistakes: after.otherMistakes - before.otherMistakes,
    inspectionKeys: after.inspectionKeys.filter(key => !before.inspectionKeys.includes(key)),
    calculationAttempts: structuredClone(after.calculationAttempts.slice(before.calculationAttempts.length)),
  } : undefined;
  if (mistakes < 0 || hints < 0 || breakdown && breakdown.otherMistakes < 0) throw Error('Invalid stage score delta');
  return {
    scorePolicy: policy,
    ...(breakdown ? { breakdown } : {}),
    stage: stageStarts.indexOf(from.mission) + 1,
    mistakes,
    hints,
    attempts: to.score.attempts - from.score.attempts,
    score: breakdown ? reflectionScore(breakdown, hints) : penaltyScore(mistakes, hints),
    durationMs: to.elapsed - from.elapsed,
    practice: to.practiceAnswers?.slice(from.practiceAnswers?.length ?? 0) ?? [],
  };
}
/** The stage that ended as this mission began. Null mid-stage, and for saves without a stage record. */
export function finishedStage(now: Checkpoint): StageResult | null {
  const next = now.mission === 'CASE_SUMMARY' ? stageStarts.length : stageStarts.indexOf(now.mission);
  const entry = next > 0 ? now.stageStarts?.[next - 1] : undefined;
  if (!entry || entry.mission !== stageStarts[next - 1]) return null;
  try { return measure(entry, now); } catch { return null; }
}
// An older checkpoint has no reliable per-stage breakdown.
export function stageResults(end: Checkpoint): Pick<GameResult, 'stages' | 'starts' | 'originalStages'> {
  const starts = end.stageStarts;
  if (!starts || starts.length !== 7 || !stageStarts.every((id, i) => starts[i]?.mission === id)) return {};
  const stages = starts.map((entry, i) => measure(entry, starts[i + 1] ?? end));
  return { stages, starts, originalStages: stages };
}
export function retryStart(original: GameResult, stage: number): Checkpoint {
  const entry = original.starts?.[stage - 1];
  if (!entry || entry.mission !== stageStarts[stage - 1]) throw Error('Missing checkpoint');
  const policy = original.scorePolicy ?? 'legacy-v1';
  if (!validAccounting({ scorePolicy: policy, breakdown: original.breakdown, attempts: original.attempts,
      mistakeCount: original.mistakes, hintCount: original.hints, completionTime: null }) ||
      (entry.score.scorePolicy ?? 'legacy-v1') !== policy || !validAccounting(entry.score)) throw Error('Invalid retry score accounting');
  return {
    ...structuredClone(entry),
    elapsed: 0,
    practiceAnswers: [],
    score: original.scorePolicy === 'reflection-v2' ? freshScore() : { scorePolicy: 'legacy-v1', attempts: 0, mistakeCount: 0, hintCount: 0, completionTime: null },
  };
}
export function replaceStage(
  original: GameResult,
  stage: number,
  end: Checkpoint,
  completedAt: string,
): GameResult {
  if (!original.stages || original.stages.length !== 7 || original.stages.some((s, i) => s.stage !== i + 1) || end.mission !== 'CASE_SUMMARY')
    throw Error('Incomplete attempt');
  const result = measure(retryStart(original, stage), end);
  const stages = original.stages.map((s) => (s.stage === stage ? result : s));
  const sum = (key: 'hints' | 'mistakes' | 'attempts' | 'durationMs') =>
    stages.reduce((n, s) => n + s[key], 0);
  const mistakes = sum('mistakes'),
    hints = sum('hints');
  const scorePolicy = original.scorePolicy ?? 'legacy-v1';
  const breakdown = scorePolicy === 'reflection-v2' ? emptyBreakdown() : undefined;
  if (breakdown) for (const s of stages) {
    if (s.scorePolicy !== scorePolicy || !s.breakdown || !validAccounting({ scorePolicy, breakdown: s.breakdown, mistakeCount: s.mistakes, hintCount: s.hints, attempts: s.attempts, completionTime: null })) throw Error('Missing or invalid reflection stage accounting');
    breakdown.otherMistakes += s.breakdown.otherMistakes;
    breakdown.inspectionKeys.push(...s.breakdown.inspectionKeys);
    breakdown.calculationAttempts.push(...structuredClone(s.breakdown.calculationAttempts));
  }
  if (breakdown) breakdown.inspectionKeys = [...new Set(breakdown.inspectionKeys)];
  return {
    ...original,
    completedAt,
    stages,
    mistakes,
    hints,
    scorePolicy,
    ...(breakdown ? { breakdown } : {}),
    attempts: sum('attempts'),
    durationMs: sum('durationMs'),
    demoScore: breakdown ? reflectionScore(breakdown, hints) : penaltyScore(mistakes, hints),
    practiceAnswers: stages.flatMap((s) => s.practice),
    originalStages: original.originalStages ?? original.stages,
    retries: [...(original.retries ?? []), { ...result, completedAt }],
  };
}
