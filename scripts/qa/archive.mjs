import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// GNU tar -a silently writes a TAR file for a .zip destination. Use the
// Python standard library on all platforms; no shell or external packages.
export function trialPython(script, ...parameters) {
  const writer = fileURLToPath(new URL(script, import.meta.url));
  const interpreters = process.platform === 'win32'
    ? [['py', '-3'], ['python'], ['python3']]
    : [['python3'], ['python']];
  for (const [command, ...args] of interpreters) {
    try {
      execFileSync(command, [...args, writer, ...parameters], { stdio: 'inherit' });
      return;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  throw new Error('Python 3 is needed to create and verify a trial ZIP.');
}
