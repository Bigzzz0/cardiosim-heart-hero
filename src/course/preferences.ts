export type Preferences = { volume: number; muted: boolean; reduced: boolean; haptics: boolean; bedsideAudibleVolume?: number };
const key = 'cardiosim.preferences.v1';
function storedPreferences(): Preferences {
  const defaults = { volume: 0.45, muted: false, reduced: false, haptics: true };
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (saved && Number.isFinite(saved.volume) && saved.volume >= 0 && saved.volume <= 1) {
      const level = saved.bedsideAudibleVolume;
      const bedside = typeof level === 'number' && level > 0 && level <= 1 ? { bedsideAudibleVolume: level } : {};
      return { volume: saved.volume, muted: !!saved.muted, reduced: !!saved.reduced, haptics: saved.haptics !== false, ...bedside };
    }
  } catch {
    /* Browser storage may be blocked. */
  }
  return defaults;
}
// A full/blocked store must not make active accessibility controls snap back.
// Keep only the unsaved fields in this document, never the learner's records.
let temporary: Partial<Preferences> = {};
let lastStored: Preferences | undefined;
function currentPreferences(stored: Preferences) {
  if (lastStored) {
    for (const field of Object.keys(temporary) as (keyof Preferences)[]) {
      // A newer persisted choice in another tab wins for that field only.
      if (stored[field] !== lastStored[field]) delete temporary[field];
    }
  }
  lastStored = stored;
  return { ...stored, ...temporary };
}
export function preferences(): Preferences {
  return currentPreferences(storedPreferences());
}
export function hasTemporaryPreferences() {
  return Object.keys(temporary).length > 0;
}
export function setPreference(patch: Partial<Preferences>) {
  const stored = storedPreferences();
  const next = { ...currentPreferences(stored), ...patch };
  try {
    localStorage.setItem(key, JSON.stringify(next));
    temporary = {};
  } catch {
    temporary = { ...temporary, ...patch };
    for (const field of Object.keys(temporary) as (keyof Preferences)[]) {
      if (temporary[field] === stored[field]) delete temporary[field];
    }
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
