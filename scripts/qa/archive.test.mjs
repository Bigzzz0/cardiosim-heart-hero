import test from 'node:test';
import { trialPython } from './archive.mjs';

test('trial ZIP, per-file manifest, sidecar and deterministic rebuilds', () => {
  trialPython('./test_trial_zip.py');
});

test('trial launcher preserves a stable local origin across restarts', () => {
  trialPython('./test_play_trial.py');
});
