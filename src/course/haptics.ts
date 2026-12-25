import { preferences } from './preferences';

/** One soft tap for a press that has no buzz of its own. */
const TAP = 18;
const pressable = 'button,summary,input[type="checkbox"],input[type="radio"],[role="button"],[role="switch"],[role="tab"],[role="slider"],[role="radio"],[role="option"]';
// On the page, not the module: a hot-reloaded copy must see the same buzzes.
type Page = { count: number; until: number; remove?: () => void };
const store = globalThis as typeof globalThis & { cardiosimHaptics?: Page };
const page = store.cardiosimHaptics ??= { count: 0, until: 0 };

export const hapticsSupported = () => typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';

function vibrate(pattern: number | number[]) {
  try {
    if (!hapticsSupported() || (typeof document !== 'undefined' && document.hidden) || !preferences().haptics) return false;
    return navigator.vibrate(pattern);
  } catch {
    return false;
  }
}

/** A buzz that means something (success, error, snap). The light tap never cuts it off. */
export function buzz(pattern: number | number[]) {
  if (!vibrate(pattern)) return;
  page.count++;
  page.until = Date.now() + (Array.isArray(pattern) ? pattern.reduce((sum, part) => sum + part, 0) : pattern);
}

/** Every enabled control answers a press. Safe to call again: the old listeners are replaced. */
export function installHaptics() {
  if (typeof document === 'undefined') return;
  page.remove?.();
  // Buzzes heard since the finger went down belong to this press.
  let pressed: number | undefined;
  const down = () => { pressed = page.count; };
  const key = () => { pressed = undefined; };
  // Click, because browsers only allow vibration once the player has activated the page.
  const click = (event: Event) => {
    const control = (event.target as Partial<Element> | null)?.closest?.(pressable);
    if (!control || control.matches(':disabled') || control.getAttribute('aria-disabled') === 'true') return;
    const before = pressed ?? page.count;
    pressed = undefined;
    // The click's own handlers run first; if one of them buzzed, stay out of the way.
    setTimeout(() => { if (page.count === before && Date.now() >= page.until) vibrate(TAP); }, 0);
  };
  const listeners = [['pointerdown', down], ['keydown', key], ['click', click]] as const;
  for (const [type, listener] of listeners) document.addEventListener(type, listener, true);
  page.remove = () => { for (const [type, listener] of listeners) document.removeEventListener(type, listener, true); };
}
