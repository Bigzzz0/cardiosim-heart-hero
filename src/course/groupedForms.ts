// Cursor remains an item index, compatible with existing saved rounds. Stable
// groups never depend on viewport size, so rotation cannot change page identity.
export function groupedFormState(total: number, cursor: number, answered: (id: number) => boolean) {
  const index = Math.max(0, Math.min(total - 1, cursor));
  const start = Math.floor(index / 3) * 3;
  const end = Math.min(total, start + 3);
  const missing = Array.from({ length: total }, (_, i) => i + 1).filter(id => !answered(id));
  return {
    start, end, count: total - missing.length, missing,
    previous: start === 0 ? null : Math.max(0, start - 3),
    next: end === total ? null : end,
  };
}

export const validConfidence = (value: unknown) => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 10;
export const validSatisfaction = (value: unknown) => typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 5;
