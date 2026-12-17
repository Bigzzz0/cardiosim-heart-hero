import { canOpenPrototypeGameBridge } from '../backend/session';

if (canOpenPrototypeGameBridge()) {
  // Do not evaluate the room module until the prototype handoff is verified
  // for this tab. That module hydrates the saved case during initialization.
  void import('./main').catch(() => window.dispatchEvent(new Event('cardiosim:room-load-failed')));
  window.addEventListener('pageshow', event => {
    if (event.persisted && !canOpenPrototypeGameBridge()) location.replace('/?backend=1');
  });
} else location.replace('/?backend=1');
