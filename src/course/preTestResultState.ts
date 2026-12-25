import { nextStep, update, type CourseSession } from './session';

export const hasPreTestResult = (round: CourseSession) => round.step === 'pre' && round.sent.pre !== undefined;

// Keep the existing pre step until acknowledgment. Step + submission receipt
// already survive local saves, backend snapshots and restore; no new step or
// transient dialog flag is needed.
export function recordPreTestResult(round: CourseSession, score: number): CourseSession {
  if (round.step !== 'pre' || round.sent.pre !== undefined || !Number.isInteger(score) || score < 0 || score > 10) return round;
  return update(round, {
    cursor: 0,
    sent: { ...round.sent, pre: new Date().toISOString() },
    telemetry: { preTestScore: score },
  });
}

export function acknowledgePreTestResult(round: CourseSession): CourseSession {
  if (!hasPreTestResult(round)) return round;
  return update(round, { step: nextStep(round), cursor: 0 });
}
