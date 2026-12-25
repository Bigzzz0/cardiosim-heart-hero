import type { Decision } from './types';

/**
 * Case text is pinned to the clinical review snapshot, so control names are
 * translated where the text is shown instead of being edited at the source.
 */
const controlNames: [RegExp, string][] = [
  [/ลองแตะจุดตรวจที่มีวงสีฟ้า/g, 'ลองแตะแว่นขยายบนตัวผู้ป่วย'],
  // The hint draws the sites; it never says which lead belongs where.
  [/ใช้ปุ่ม Hint เพื่อแสดงชื่อและตำแหน่งของแต่ละ lead/g, 'เส้นหรือวงชี้จุดวาง ไม่บอกว่าสายไหนต้องอยู่จุดใด'],
  [/เครื่องมือ(จาก|ใน) Toolbar(?: (?=ก่อน))?/g, 'เครื่องมือ$1ถาดด้านล่าง'],
  [/กด Confirm(?: (?=เพื่อ|เมื่อ)|(?= |$))/g, 'กดปุ่มยืนยัน'],
  [/ปุ่ม Hint/g, 'ปุ่มคำใบ้'],
  [/(^|· )-(\d+)(?= ·|$)/g, '$1−$2'],
  [/ตามลำดับใน Checklist/g, 'ตามลำดับ A B C'],
];
export const playerText = (text: string) =>
  controlNames.reduce((value, [name, label]) => value.replace(name, label), text);

/** Emergency response slots show only their order, so their name must not give the answer away. */
export function numberedSlots(slots: Decision['slots']) {
  return !!slots?.some(slot => slot.id === 'response')
    && !slots.some(slot => slot.id.startsWith('diagnosis-') || slot.id === 'care-output');
}

const wrongSlotPrefix = 'ลองแก้ช่อง “';

/** The slot named by the engine's last rejected answer; undefined once the board changes. */
export function rejectedSlot(decision: Decision | undefined, selections: readonly string[], feedback: { kind: string; text: string }) {
  if (feedback.kind !== 'error' || !feedback.text.startsWith(wrongSlotPrefix)) return undefined;
  return decision?.slots?.find(slot => !selections.includes(`${slot.id}::${slot.expected}`))?.id;
}

/** Name the slot exactly as the board labels it. */
export function decisionFeedback(text: string, decision: Decision | undefined) {
  if (!text.startsWith(wrongSlotPrefix) || !numberedSlots(decision?.slots)) return text;
  const index = decision!.slots!.findIndex(slot => text.startsWith(`${wrongSlotPrefix}${slot.label}”`));
  return index < 0 ? text : `ลองแก้ “ลำดับที่ ${index + 1}”${text.slice(wrongSlotPrefix.length + decision!.slots![index].label.length + 1)}`;
}

/** Say what a mistake cost, unless the engine already did. */
export function withPenalty(text: string, delta: number) {
  if (delta >= 0 || new RegExp(`(^|\\s)[-−]${-delta}(?!\\d)`).test(text)) return text;
  return `${text} · −${-delta} คะแนน`;
}
