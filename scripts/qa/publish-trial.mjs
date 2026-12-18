import { createHash } from 'node:crypto';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { trialPython } from './archive.mjs';
import { withTrialStaging } from './trial-staging.mjs';

// Several review copies may share a commit and even the same "-working" label.
// Verify a private ZIP + sidecar pair before placing either in the output folder.
// Different bytes always get different output names, even across concurrent builds.
export function publishTrialArchive(stage, outputDirectory, prefix) {
  return withTrialStaging(outputDirectory, work => {
    const draft = join(work, 'candidate.zip');
    trialPython('./trial_zip.py', 'create', stage, draft);
    const sha256 = createHash('sha256').update(readFileSync(draft)).digest('hex');
    const filename = `${prefix}-${sha256}.zip`;
    const candidate = join(work, filename);
    const archive = join(outputDirectory, filename);
    renameSync(draft, candidate);
    writeFileSync(`${candidate}.sha256`, `${sha256}  ${filename}\n`);
    trialPython('./trial_zip.py', 'verify', candidate, '--quiet');
    renameSync(candidate, archive);
    renameSync(`${candidate}.sha256`, `${archive}.sha256`);
    return { archive, sha256 };
  });
}
