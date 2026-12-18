import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';

// The caller builds the staged copy synchronously. Keep the verified ZIP and
// sidecar outside this private directory, even if a rebuild fails.
export function withTrialStaging(outputDirectory, build) {
  mkdirSync(outputDirectory, { recursive: true });
  const stage = mkdtempSync(join(outputDirectory, '.trial-staging-'));
  try {
    return build(stage);
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}
