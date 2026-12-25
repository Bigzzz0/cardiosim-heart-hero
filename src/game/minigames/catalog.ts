import type { BonusKey } from '../bonusStars';
import type { MissionDefinition } from '../types';

export type MiniGameId = 'drip' | 'beat' | 'triage';
export type MiniGameInfo = { id: MiniGameId; title: string; tag: string; goal: string };

/** Points that light the first, second and third star. Every game is scored from 0 to 100. */
export const starMarks = [45, 65, 85] as const;

export const miniGames: readonly MiniGameInfo[] = [
  { id: 'drip', title: 'ปรับหยดน้ำเกลือ', tag: 'มือนิ่ง', goal: 'หมุนตัวปรับสาย แล้วประคองเข็มให้อยู่ในโซนเขียว' },
  { id: 'beat', title: 'นักสืบจังหวะหัวใจ', tag: 'หูไว ตาไว', goal: 'แตะให้ตรงยอดคลื่น แล้วจับผิดว่าจังหวะสม่ำเสมอไหม' },
  { id: 'triage', title: 'ใครก่อนดี', tag: 'คิดเร็ว', goal: 'ปัดการ์ดลงช่อง A B C ให้ทันเวลา' },
];

export const bonusKey = (id: MiniGameId): BonusKey => `mini:${id}`;
export const starsForPoints = (points: number) => starMarks.filter(mark => points >= mark).length;

/** What the player still needs for the next star, or null once all three are lit. */
export function nextStar(points: number) {
  const index = starsForPoints(points);
  return index === starMarks.length ? null : { star: index + 1, missing: Math.ceil(starMarks[index] - points) };
}

/** The mini-game that trains the same skill as this stage. The drip only fits where the order is an infusion. */
export function stageMiniGame(mission: MissionDefinition): MiniGameId | null {
  if (mission.id === 'ECG_INTERPRETATION') return 'beat';
  if (mission.id === 'ABC_ASSESSMENT') return 'triage';
  return mission.id === 'MEDICATION' && mission.activity?.rows?.some(row => row.value.includes('IV drip')) ? 'drip' : null;
}
