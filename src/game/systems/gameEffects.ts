// A local preference separate from course-wide master volume and mute.
// The bedside monitor, listening exercise and emergency loop never use it.
const key = 'cardiosim.gameEffects.v1';
const listeners = new Set<() => void>();

function readChoice() {
  try { return localStorage.getItem(key) !== 'off'; }
  catch { return true; }
}

let enabled = readChoice();
export function gameEffectsEnabled() { return enabled; }

export function onGameEffectsChange(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function setGameEffects(value: boolean) {
  if (enabled === value) return;
  enabled = value;
  try { localStorage.setItem(key, value ? 'on' : 'off'); }
  catch { /* A blocked store must not prevent a quiet session. */ }
  for (const listener of listeners) listener();
}
