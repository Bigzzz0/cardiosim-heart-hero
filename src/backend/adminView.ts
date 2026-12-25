// The staff room's address, words and arithmetic. No DOM and no requests, so each rule is tested alone.
import type { QuizQuestion } from '../types/game';

export const stepNames = new Map(Object.entries({
  pre: 'ทดสอบก่อนเรียน', before: 'ประเมินก่อนเรียน', lessons: 'บทเรียน', cases: 'ฝึกในเกม',
  report: 'สรุปผลเคส', post: 'ทดสอบหลังเรียน', after: 'ประเมินหลังเรียน', survey: 'แบบสอบถาม', results: 'สรุปผล',
}));
export const stepIds = [...stepNames.keys()];

export const statusNames = { finished: 'จบรอบแล้ว', active: 'กำลังฝึก', idle: 'ค้างเกิน 3 วัน', unsynced: 'ยังไม่ซิงก์ผล' } as const;
export type Status = keyof typeof statusNames;
export const statuses = Object.keys(statusNames) as Status[];
export const statusHelp: Record<Status, string> = {
  finished: 'รอบล่าสุดถึงหน้าสรุปผลแล้ว',
  active: 'รอบล่าสุดยังไม่จบ และมีความเคลื่อนไหวใน 3 วันที่ผ่านมา',
  idle: 'รอบล่าสุดยังไม่จบ และไม่มีความเคลื่อนไหวเกิน 3 วัน',
  unsynced: 'มีเหตุการณ์ในเกมส่งมาแล้ว แต่ยังไม่มีผลรอบที่บันทึก ให้ผู้เรียนเปิดเกมอีกครั้งขณะต่ออินเทอร์เน็ต',
};

export const sortNames = {
  email: 'อีเมล', step: 'ขั้นล่าสุด', post: 'คะแนนหลังเรียน', mistakes: 'จำนวนที่พลาด', activity: 'เวลาเล่นล่าสุด',
} as const;
export type Sort = keyof typeof sortNames;
export const sorts = Object.keys(sortNames) as Sort[];
export type Direction = 'asc' | 'desc';
/** The first press asks the useful question: who made most mistakes, who played last, who scored lowest. */
export const firstDirection: Record<Sort, Direction> = { email: 'asc', step: 'asc', post: 'asc', mistakes: 'desc', activity: 'desc' };

export type Period = { from: string; to: string };
export type View = Period & { type: '' | 'kku' | 'gmail'; status: '' | Status; step: string; sort: Sort; dir: Direction; page: number };
export const plainView: View = { type: '', from: '', to: '', status: '', step: '', sort: 'email', dir: 'asc', page: 1 };

const validDay = (day: string | null) => {
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return '';
  const at = new Date(day + 'T00:00:00Z');
  return !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === day ? day : '';
};
/** The filters live after the #, which browsers never send. Anything unknown is left out, not guessed. */
export function readView(hash: string): View {
  const at = new URLSearchParams(hash.replace(/^#/, ''));
  const one = <T extends string>(key: string, allowed: readonly T[]) => allowed.find(value => value === at.get(key));
  const sort = one('sort', sorts) ?? plainView.sort;
  let from = validDay(at.get('from')), to = validDay(at.get('to'));
  if (from && to && from > to) from = to = '';
  const page = Number(at.get('page'));
  return {
    type: one('type', ['kku', 'gmail'] as const) ?? '', from, to,
    status: one('status', statuses) ?? '', step: one('step', stepIds) ?? '',
    sort, dir: one('dir', ['asc', 'desc'] as const) ?? firstDirection[sort],
    page: Number.isSafeInteger(page) && page > 0 && page <= 10_000 ? page : 1,
  };
}
export function viewHash(view: View): string {
  const at = new URLSearchParams();
  for (const key of ['type', 'from', 'to', 'status', 'step'] as const) if (view[key]) at.set(key, view[key]);
  if (view.sort !== plainView.sort || view.dir !== firstDirection[view.sort]) at.set('sort', view.sort);
  if (view.dir !== firstDirection[view.sort]) at.set('dir', view.dir);
  if (view.page > 1) at.set('page', String(view.page));
  const text = at.toString();
  return text && '#' + text;
}
export const nextSort = (view: Pick<View, 'sort' | 'dir'>, sort: Sort): Pick<View, 'sort' | 'dir'> =>
  ({ sort, dir: view.sort !== sort ? firstDirection[sort] : view.dir === 'asc' ? 'desc' : 'asc' });

const dayMs = 86_400_000;
const thaiDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit' });
/** Reports group days in Thai time, so “today” is Thailand's today wherever the browser is. */
export const today = (now = Date.now()) => thaiDay.format(now);
export const periodPresets = [['', 'ทุกช่วงเวลา'], ['1', 'วันนี้'], ['7', '7 วันล่าสุด'], ['30', '30 วันล่าสุด'], ['custom', 'กำหนดวันที่เอง']] as const;
export const presetPeriod = (days: string, now = Date.now()): Period => {
  if (!days) return { from: '', to: '' };
  const to = today(now);
  return { from: new Date(Date.parse(to) - (Number(days) - 1) * dayMs).toISOString().slice(0, 10), to };
};
export function periodPreset(period: Period, now = Date.now()): string {
  if (!period.from && !period.to) return '';
  return ['1', '7', '30'].find(days => {
    const known = presetPeriod(days, now);
    return known.from === period.from && known.to === period.to;
  }) ?? 'custom';
}

/** Whole days since something happened, or null when the time cannot be read. */
export function daysSince(value: string | null | undefined, now = Date.now()): number | null {
  const at = value ? Date.parse(value) : NaN;
  return Number.isNaN(at) ? null : Math.max(0, Math.floor((now - at) / dayMs));
}
export function agoText(value: string | null | undefined, now = Date.now()): string {
  const days = daysSince(value, now);
  if (days == null) return '–';
  if (days) return days < 60 ? `${days} วันก่อน` : `${Math.floor(days / 30)} เดือนก่อน`;
  const hours = Math.floor(Math.max(0, now - Date.parse(value!)) / 3_600_000);
  return hours ? `${hours} ชม.ก่อน` : 'ไม่ถึง 1 ชม.';
}

export type Progress = { step: string | null; status: Status; players: number };
export type StepCount = Record<Exclude<Status, 'unsynced'>, number> & { step: string; total: number };
export const countBy = (progress: Progress[]) => Object.fromEntries(statuses.map(status =>
  [status, progress.reduce((sum, row) => sum + (row.status === status ? row.players : 0), 0)])) as Record<Status, number>;
export const peopleByStep = (progress: Progress[]): StepCount[] => stepIds.map(step => {
  const rows = progress.filter(row => row.step === step), counts = countBy(rows);
  return { step, finished: counts.finished, active: counts.active, idle: counts.idle, total: counts.finished + counts.active + counts.idle };
});
/** Who needs a nudge, and the step where most of them stopped. */
export function stuck(progress: Progress[]): { players: number; step: string; atStep: number } | null {
  const steps = peopleByStep(progress), players = steps.reduce((sum, row) => sum + row.idle, 0);
  if (!players) return null;
  const top = steps.reduce((best, row) => row.idle > best.idle ? row : best);
  return { players, step: top.step, atStep: top.idle };
}

export type ChoiceCount = { version: string | null; test: 'pre' | 'post'; question: number; choice: string; count: number };
export type HardQuestion = {
  id: number; question: string; total: number; wrong: number; percent: number;
  options: { key: string; text: string; right: boolean; count: number }[];
  /** The wrong option chosen most, when there is one. */
  trap?: { key: string; text: string; count: number };
};
/** Submitted answers against the same bank the learner saw. Rounds with an unknown version are left out. */
export function hardQuestions(choices: ChoiceCount[], test: 'pre' | 'post',
  bank: (test: 'pre' | 'post', version: unknown) => QuizQuestion[] | null): HardQuestion[] {
  const found = new Map<string, HardQuestion>();
  for (const { version, test: from, question, choice, count } of choices) {
    if (from !== test) continue;
    const asked = bank(test, version ?? undefined)?.find(item => item.id === question);
    if (!asked?.options.some(option => option.key === choice)) continue;
    const key = question + asked.question;
    let entry = found.get(key);
    if (!entry) found.set(key, entry = {
      id: question, question: asked.question, total: 0, wrong: 0, percent: 0,
      options: asked.options.map(option => ({ ...option, right: option.key === asked.correctAnswer, count: 0 })),
    });
    entry.options.find(option => option.key === choice)!.count += count;
    entry.total += count;
    if (choice !== asked.correctAnswer) entry.wrong += count;
  }
  return [...found.values()].filter(entry => entry.total).map(entry => {
    const trap = entry.options.filter(option => !option.right && option.count)
      .reduce<HardQuestion['trap']>((best, option) => !best || option.count > best.count ? option : best, undefined);
    return { ...entry, percent: Math.round(100 * entry.wrong / entry.total), trap };
  }).sort((a, b) => b.wrong / b.total - a.wrong / a.total || b.wrong - a.wrong || a.id - b.id);
}
