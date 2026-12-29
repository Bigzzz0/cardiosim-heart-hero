import type { CourseSession } from '../course/session';

export function progressScore(round: CourseSession | undefined, step: 'pre' | 'post', loading = false) {
  if (loading) return 'กำลังโหลด…';
  if (!round || round.sent[step] === undefined) return '–';
  const value = step === 'pre' ? round.telemetry.preTestScore : round.telemetry.postTestScore;
  return value == null ? '–' : value + '/10';
}
