import { backendEntryUrl, canOpenPrototypeGameBridge, requiresStrictAuth, verifyPrototypeGameSession } from '../backend/session';

const redirectSignIn = () => location.replace(backendEntryUrl());
const emitBootStage = (stage: 'auth' | 'bundle' | 'session-expired') => {
  window.dispatchEvent(new CustomEvent('cardiosim:boot-stage', { detail: { stage } }));
};

if (canOpenPrototypeGameBridge()) {
  const isBackend = requiresStrictAuth() || new URLSearchParams(location.search).get('backend') === '1';
  if (isBackend) emitBootStage('auth');
  // Do not evaluate the room module until both the tab handoff and (for
  // account launches) the live server session cookie are verified.
  void verifyPrototypeGameSession().then(allowed => {
    if (!allowed) {
      if (isBackend) emitBootStage('session-expired');
      redirectSignIn();
      return;
    }
    emitBootStage('bundle');
    void import('./main').catch(() => window.dispatchEvent(new Event('cardiosim:room-load-failed')));
  });
  window.addEventListener('pageshow', event => {
    if (!event.persisted) return;
    if (!canOpenPrototypeGameBridge()) {
      redirectSignIn();
      return;
    }
    void verifyPrototypeGameSession().then(allowed => {
      if (!allowed) redirectSignIn();
    });
  });
} else redirectSignIn();
