import type { Checkpoint, MissionState } from '../game/types';
import type { StageResult, GameResult } from '../types/game';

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
  const mistakes = to.score.mistakeCount - from.score.mistakeCount;
  const hints = to.score.hintCount - from.score.hintCount;
  return {
    stage: stageStarts.indexOf(from.mission) + 1,
    mistakes,
    hints,
    attempts: to.score.attempts - from.score.attempts,
    score: penaltyScore(mistakes, hints),
    durationMs: to.elapsed - from.elapsed,
    practice: to.practiceAnswers?.slice(from.practiceAnswers?.length ?? 0) ?? [],
  };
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
  return {
    ...structuredClone(entry),
    elapsed: 0,
    practiceAnswers: [],
    score: { attempts: 0, mistakeCount: 0, hintCount: 0, completionTime: null },
  };
}
export function replaceStage(
  original: GameResult,
  stage: number,
  end: Checkpoint,
  completedAt: string,
): GameResult {
  if (!original.stages || original.stages.length !== 7 || end.mission !== 'CASE_SUMMARY')
    throw Error('Incomplete attempt');
  const result = measure(retryStart(original, stage), end);
  const stages = original.stages.map((s) => (s.stage === stage ? result : s));
  const sum = (key: 'hints' | 'mistakes' | 'attempts' | 'durationMs') =>
    stages.reduce((n, s) => n + s[key], 0);
  const mistakes = sum('mistakes'),
    hints = sum('hints');
  return {
    ...original,
    completedAt,
    stages,
    mistakes,
    hints,
    attempts: sum('attempts'),
    durationMs: sum('durationMs'),
    demoScore: penaltyScore(mistakes, hints),
    practiceAnswers: stages.flatMap((s) => s.practice),
    originalStages: original.originalStages ?? original.stages,
    retries: [...(original.retries ?? []), { ...result, completedAt }],
  };
}
