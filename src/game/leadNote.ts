import type { Feedback } from './types';

type LeadBoard = { feedback: Feedback; selected: string | null; placed: ReadonlySet<string>; total: number; confirmed: boolean };

/**
 * One line that says what to do next on the lead board. A verdict, a hint or a missed
 * drop keeps its own words; the routine receipts become the next step instead.
 */
export function leadNote({ feedback, selected, placed, total, confirmed }: LeadBoard) {
  if (feedback.kind !== 'info') return feedback.text;
  if (confirmed) return feedback.text;
  if (selected) return placed.has(selected) ? `ถือสาย ${selected} อยู่ แตะจุดใหม่เพื่อย้าย` : `ถือสาย ${selected} อยู่ แตะจุดที่จะวาง`;
  const left = total - placed.size;
  const next = left ? `เหลืออีก ${left} สาย` : 'ครบแล้ว ดูอีกรอบแล้วกดยืนยัน';
  const landed = feedback.text.match(/^(\S+) วางแล้ว/)?.[1];
  if (landed) return `ติดสาย ${landed} แล้ว ${next}`;
  if (/^คืน \S+ เข้าถาดแล้ว/.test(feedback.text)) return `${feedback.text} ${next}`;
  // A saved round, a finished preparation and the mission text only open the board.
  if (/^(เล่นต่อ|เตรียมผิวครบ|ลาก V1)/.test(feedback.text) || !feedback.text)
    return placed.size ? next : 'ลากสายไปวางบนหน้าอก หรือแตะสายแล้วแตะจุด';
  return feedback.text;
}
