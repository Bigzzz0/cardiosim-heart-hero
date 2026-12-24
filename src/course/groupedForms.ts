// Cursor stays an item index, compatible with existing saved rounds and with the
// position the teacher sees. It follows the item answered last.
export function formState(total: number, cursor: number, answered: (id: number) => boolean) {
  const index = Math.max(0, Math.min(total - 1, cursor));
  const missing = Array.from({ length: total }, (_, i) => i + 1).filter(id => !answered(id));
  // Reading on from the current item first, then back to anything skipped above it.
  const next = missing.find(id => id > index) ?? missing[0] ?? null;
  return { index, count: total - missing.length, missing, next };
}

export const validConfidence = (value: unknown) => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 10;
export const validSatisfaction = (value: unknown) => typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 5;
