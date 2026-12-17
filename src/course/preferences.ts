export type Preferences = { volume: number; muted: boolean; reduced: boolean; bedsideAudibleVolume?: number };
const key = 'cardiosim.preferences.v1';
export function preferences(): Preferences {
  const defaults = { volume: 0.45, muted: false, reduced: false };
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (saved && Number.isFinite(saved.volume) && saved.volume >= 0 && saved.volume <= 1) {
      const level = saved.bedsideAudibleVolume;
      const bedside = typeof level === 'number' && level > 0 && level <= 1 ? { bedsideAudibleVolume: level } : {};
      return { volume: saved.volume, muted: !!saved.muted, reduced: !!saved.reduced, ...bedside };
    }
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
// A deliberate mute applies to open rooms too. Never auto-enable a room from
// another tab's unmute: the local browser/player still controls activation.
export function observeSharedMute(onMute: () => void) {
  const muted = (raw: string | null) => {
    try { return JSON.parse(raw ?? 'null')?.muted === true; }
    catch { return false; }
  };
  const sync = (event: StorageEvent) => {
    if (event.key === key && event.storageArea === window.localStorage &&
      muted(event.newValue) && !muted(event.oldValue) && preferences().muted) onMute();
  };
  const syncOnReturn = () => {
    // A background tab's storage event may not have run yet when it wakes.
    if (!document.hidden && preferences().muted) onMute();
  };
  window.addEventListener('storage', sync);
  document.addEventListener('visibilitychange', syncOnReturn);
  return () => {
    window.removeEventListener('storage', sync);
    document.removeEventListener('visibilitychange', syncOnReturn);
  };
}

export const reducedMotion = () =>
  typeof window !== 'undefined' &&
  (document.documentElement.classList.contains('course-reduced') ||
    !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

// Keep JavaScript effects in sync with both preference sources without replacing their stage.
export function observeReducedMotion(listener: () => void) {
  const media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const observer = new MutationObserver(listener);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  media?.addEventListener?.('change', listener);
  return () => {
    observer.disconnect();
    media?.removeEventListener?.('change', listener);
  };
}

if (typeof document !== 'undefined')
  document.documentElement.classList.toggle('course-reduced', preferences().reduced);
