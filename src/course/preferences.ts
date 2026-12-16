export type Preferences = { volume: number; muted: boolean; reduced: boolean };
const key = 'cardiosim.preferences.v1';
export function preferences(): Preferences {
  const defaults = { volume: 0.45, muted: false, reduced: false };
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (saved && Number.isFinite(saved.volume) && saved.volume >= 0 && saved.volume <= 1)
      return { volume: saved.volume, muted: !!saved.muted, reduced: !!saved.reduced };
  } catch {
    /* Browser storage may be blocked. */
  }
  return defaults;
}
export function setPreference(patch: Partial<Preferences>) {
  const next = { ...preferences(), ...patch };
  try {
    localStorage.setItem(key, JSON.stringify(next));
  } catch {
    /* Keep current controls usable. */
  }
  if (typeof document !== 'undefined')
    document.documentElement.classList.toggle('course-reduced', next.reduced);
}
export const reducedMotion = () =>
  typeof window !== 'undefined' &&
  (document.documentElement.classList.contains('course-reduced') ||
    !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
if (typeof document !== 'undefined')
  document.documentElement.classList.toggle('course-reduced', preferences().reduced);
