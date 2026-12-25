import type { PlayableCaseEngine } from './core/PlayableCaseEngine';
import type { GameEvent } from './types';

/** Right answers in a row that earn the first, second and third bonus star of a case. */
export const comboGoals = [8, 18, 28] as const;

export const comboStars = (run: number) => comboGoals.filter(goal => run >= goal).length;

/** How far the run is towards the next star; undefined once all three are won. */
export function comboProgress(run: number) {
  const next = comboStars(run);
  if (next >= comboGoals.length) return undefined;
  const from = next ? comboGoals[next - 1] : 0;
  return { star: next + 1, left: comboGoals[next] - run, share: (run - from) / (comboGoals[next] - from) };
}

/**
 * Answers this event has just judged right. A piece that only sits in a slot is
 * not judged yet, so it counts for nothing. A stage put right after a mistake counts once.
 */
export function judgedRight(event: Pick<GameEvent, 'type'>, app: Pick<PlayableCaseEngine, 'mission' | 'ecg'>, missed: ReadonlySet<string>) {
  const mission = app.mission.current;
  const whole = (pieces: number | undefined) => missed.has(mission.id) ? 1 : Math.max(1, pieces ?? 1);
  switch (event.type) {
    case 'QUESTION_ASKED': case 'ASSESSMENT_RECORDED': case 'ACTIVITY_STEP_COMPLETED': case 'CALCULATION_CONFIRMED': return 1;
    case 'DECISION_CORRECT': return whole(mission.decision?.slots?.length ?? mission.activity?.items?.length);
    case 'ECG_CONFIRMED': return whole(app.ecg.targets.length);
    case 'ACTIVITY_CONFIRMED': return whole(mission.activity?.items?.length);
    default: return 0;
  }
}
