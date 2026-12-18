import test from 'node:test';
import { trialPython } from './archive.mjs';

test('trial ZIP, per-file manifest, sidecar and deterministic rebuilds', () => {
  trialPython('./test_trial_zip.py');
});

test('trial launcher serves browser entry types and preserves a stable local origin', () => {
  trialPython('./test_play_trial.py');
});
