import { execFileSync, spawnSync } from 'node:child_process';

// Record the packaging checkout, not an assertion about who built dist/.
// Local filenames are never written to the downloadable manifest.
export function trialCheckout(cwd = process.cwd(), env = process.env) {
  const git = (...args) => execFileSync('git', args, { cwd, env, encoding: 'utf8' }).trim();
  const revision = git('rev-parse', 'HEAD');
  const diff = spawnSync('git', ['diff', '--quiet', '--ignore-submodules=none', '--'], { cwd, env });
  if (diff.error) throw diff.error;
  if (diff.status !== 0 && diff.status !== 1) throw new Error('Cannot verify the trial checkout.');
  // Do not let operator status preferences hide untracked inputs.
  if (diff.status === 1 || git('ls-files', '--others', '--exclude-standard', '--directory', '-z')) {
    return { revision, worktreeDirty: true, checkoutState: 'unrecorded', checkoutTree: null };
  }
  const checkoutTree = git('write-tree');
  const worktreeDirty = checkoutTree !== git('rev-parse', 'HEAD^{tree}');
  return { revision, worktreeDirty, checkoutState: worktreeDirty ? 'staged' : 'committed', checkoutTree };
}
