// Input geometry only. Validation and the order are deliberately not inputs.
export const scaleAmount = (amount: number, max: number) =>
  Math.round(Math.min(max, Math.max(0, amount)) * 10) / 10;

export function amountAtPosition(x: number, width: number, max: number) {
  if (!Number.isFinite(x) || !Number.isFinite(width) || width <= 0) return null;
  return scaleAmount(x / width * max, max);
}

export function amountForKey(key: string, amount: number, max: number) {
  switch (key) {
    case 'Home': return 0;
    case 'End': return max;
    case 'PageUp': return scaleAmount(amount + 1, max);
    case 'PageDown': return scaleAmount(amount - 1, max);
    case 'ArrowRight':
    case 'ArrowUp': return scaleAmount(amount + 0.1, max);
    case 'ArrowLeft':
    case 'ArrowDown': return scaleAmount(amount - 0.1, max);
    default: return null;
  }
}
