// A hint to revalidate the cookie, not an authorization or identity. Never
// include an account ID, email, credentials, or a claim about who signed in.
const key = 'cardiosim.backend.session-changed.v1';

export function notifyBackendSessionChange() {
  try { localStorage.setItem(key, crypto.randomUUID()); }
  catch { /* browsers may block storage; server authorization remains authoritative */ }
}

export function onBackendSessionChange(listener: () => void) {
  const receive = (event: StorageEvent) => { if (event.key === key) listener(); };
  window.addEventListener('storage', receive);
  return () => window.removeEventListener('storage', receive);
}
