// Music can be switched off on its own; effects, patient and monitor keep playing.
const key = 'cardiosim.music.v1';
const listeners = new Set<() => void>();
let enabled = (() => {
  try { return localStorage.getItem(key) !== 'off'; }
  catch { return true; }
})();
export function musicEnabled() { return enabled; }
export function onMusicChange(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function setMusicEnabled(value: boolean) {
  if (enabled === value) return;
  enabled = value;
  try { localStorage.setItem(key, value ? 'on' : 'off'); }
  catch { /* The choice still holds until this page closes. */ }
  for (const listener of listeners) listener();
}
