import { clamp, seeded, shuffled, type Random } from './random';

export type Letter = 'A' | 'B' | 'C';
export type TriageArt = 'sputum' | 'speech' | 'airway' | 'head' | 'rr' | 'spo2' | 'muscle' | 'lungs' | 'chest' | 'hr' | 'bp' | 'pulse' | 'refill' | 'wrist';
export type TriageCard = { id: string; letter: Letter; text: string; art: TriageArt };

/** Every card is a finding, a check or a contact point that the two cases already file under A, B or C. */
export const triageCards: readonly TriageCard[] = [
  { id: 'sputum', letter: 'A', text: 'ไอมีเสมหะเป็นฟองสีชมพู', art: 'sputum' },
  { id: 'speech', letter: 'A', text: 'พูดเป็นประโยคยาวไม่ได้', art: 'speech' },
  { id: 'airway', letter: 'A', text: 'ประเมินความโล่งของทางเดินหายใจ', art: 'airway' },
  { id: 'head', letter: 'A', text: 'จุดตรวจ: ศีรษะ', art: 'head' },
  { id: 'rr-34', letter: 'B', text: 'RR 34 ครั้ง/นาที', art: 'rr' },
  { id: 'rr-32', letter: 'B', text: 'RR 32 ครั้ง/นาที', art: 'rr' },
  { id: 'spo2-82', letter: 'B', text: 'SpO₂ 82%', art: 'spo2' },
  { id: 'spo2-88', letter: 'B', text: 'SpO₂ 88%', art: 'spo2' },
  { id: 'muscle', letter: 'B', text: 'ใช้กล้ามเนื้อช่วยหายใจ', art: 'muscle' },
  { id: 'crackles', letter: 'B', text: 'fine crackles ทั้งสองข้าง', art: 'lungs' },
  { id: 'chest', letter: 'B', text: 'จุดตรวจ: ทรวงอก', art: 'chest' },
  { id: 'hr-125', letter: 'C', text: 'HR 125 ครั้ง/นาที', art: 'hr' },
  { id: 'hr-168', letter: 'C', text: 'HR 168 ครั้ง/นาที', art: 'hr' },
  { id: 'bp-180', letter: 'C', text: 'BP 180/105 mmHg', art: 'bp' },
  { id: 'bp-86', letter: 'C', text: 'BP 86/54 mmHg', art: 'bp' },
  { id: 'pulse', letter: 'C', text: 'ชีพจรไม่สม่ำเสมอ', art: 'pulse' },
  { id: 'refill', letter: 'C', text: 'capillary refill 3 วินาที', art: 'refill' },
  { id: 'wrist', letter: 'C', text: 'จุดตรวจ: ข้อมือ', art: 'wrist' },
];

export const letterNames: Record<Letter, string> = { A: 'ทางเดินหายใจ', B: 'การหายใจ', C: 'การไหลเวียน' };
export const letters: readonly Letter[] = ['A', 'B', 'C'];

export type Turn = { kind: 'sort' | 'duel' | 'trio'; cards: TriageCard[]; /** Seconds to answer. */ limit: number; worth: number };
export const waves = [
  { kind: 'sort', title: 'ลงช่องให้ถูก', tip: 'ปัดการ์ดไปช่อง A B หรือ C', turns: 7 },
  { kind: 'duel', title: 'ใครก่อนดี', tip: 'แตะใบที่ต้องดูก่อนตามลำดับ A B C', turns: 5 },
  { kind: 'trio', title: 'เรียงให้ครบ', tip: 'แตะ A แล้ว B แล้ว C ให้ทัน', turns: 3 },
] as const;
const worths = { sort: 5, duel: 7, trio: 10 };

export function dealTurns(random: Random): Turn[] {
  const decks = Object.fromEntries(letters.map(letter => [letter, shuffled(triageCards.filter(card => card.letter === letter), random)])) as Record<Letter, TriageCard[]>;
  const used: Record<Letter, number> = { A: 0, B: 0, C: 0 };
  const draw = (letter: Letter) => decks[letter][used[letter]++ % decks[letter].length];

  // Seven singles, never three of one letter in a row.
  let order: Letter[];
  do { order = shuffled<Letter>(['A', 'A', 'B', 'B', 'B', 'C', 'C'], random); }
  while (order.some((letter, i) => letter === order[i + 1] && letter === order[i + 2]));
  const sort = order.map((letter, i): Turn => ({ kind: 'sort', cards: [draw(letter)], limit: 3.8 - i * .24, worth: worths.sort }));
  const pairs = shuffled<[Letter, Letter]>([['A', 'B'], ['A', 'C'], ['B', 'C'], ['B', 'C'], ['A', 'B']], random);
  const duel = pairs.map((pair, i): Turn => ({ kind: 'duel', cards: shuffled(pair.map(draw), random), limit: 3.6 - i * .28, worth: worths.duel }));
  const trio = [0, 1, 2].map((i): Turn => ({ kind: 'trio', cards: shuffled(letters.map(draw), random), limit: 6 - i * .8, worth: worths.trio }));
  return [...sort, ...duel, ...trio];
}

/** The first letter of the turn, or the next one still open in a set of three. */
export function dueCard(turn: Turn, taken: readonly string[] = []) {
  return [...turn.cards].filter(card => !taken.includes(card.id)).sort((a, b) => a.letter.localeCompare(b.letter))[0];
}

/** Full marks inside the first half of the time, falling to 70% at the last moment. */
export const turnPoints = (turn: Turn, right: boolean, used: number, relaxed = false) =>
  !right ? 0 : relaxed ? turn.worth : turn.worth * (1 - .3 * clamp((used / turn.limit - .5) / .5));

export const triageMax = (() => dealTurns(seeded(1)).reduce((sum, turn) => sum + turn.worth, 0))();

/** Which way a flick points: left for A, down for B, right for C. */
export function flickLetter(dx: number, dy: number, speed: number): Letter | null {
  if (Math.hypot(dx, dy) < (speed > .45 ? 26 : 62)) return null;
  if (Math.abs(dx) > Math.max(24, dy * .55)) return dx < 0 ? 'A' : 'C';
  return dy > 0 ? 'B' : null;
}
