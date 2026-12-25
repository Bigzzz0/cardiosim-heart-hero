import { path, type CourseSession } from './session';
import { names } from './stepNames';

// The course and account history must describe the same saved position.
export function roundDetail(round: CourseSession) {
  switch (round.step) {
    case 'before': return 'ความมั่นใจก่อนเรียน · ข้อ ' + (round.cursor + 1);
    case 'after': return 'ความมั่นใจหลังเรียน · ข้อ ' + (round.cursor + 1);
    case 'pre':
    case 'post':
    case 'survey': return names[path.indexOf(round.step)] + ' · ข้อ ' + (round.cursor + 1);
    case 'lessons': return 'บทเรียน · บทที่ ' + round.selectedLesson;
    case 'results': return round.telemetry.certificateDates?.length ? 'ออกเกียรติบัตรแล้ว' : 'สรุปผลการเรียน';
    default: return names[path.indexOf(round.step)];
  }
}
