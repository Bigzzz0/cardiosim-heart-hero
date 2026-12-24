// The dial is a game scale, never a source of clinical readings.
export const marks = [
  { center: 82, radius: 10, direction: 1, speed: 44 },
  { center: 51, radius: 8, direction: -1, speed: 31 },
  { center: 19, radius: 7, direction: -1, speed: 27 },
] as const;

export function dialPosition(start: number, index: number, ms: number) {
  const mark = marks[index];
  const distance = Math.max(index === 0 ? 9 : 6, ms * mark.speed / 1000);
  return Math.min(100, Math.max(0, start + mark.direction * distance));
}

export function stopNeedle(position: number, index: number) {
  const { center, radius, direction } = marks[index];
  const offset = (position - center) * direction;
  if (offset > radius) return 'past';
  if (offset < -radius) return 'short';
  return Math.abs(offset) <= 3 ? 'perfect' : 'hit';
}
