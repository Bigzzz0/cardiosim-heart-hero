// Read-only preflight for a copy in a separate publication checkout.
// Verify the transfer, not the clinical content or provenance of the source build.
import { lstatSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';

function directory(path) {
  if (!lstatSync(path).isDirectory()) throw new Error(`Not a plain directory: ${path}`);
  return realpathSync(path);
}
function inside(parent, child) {
  const path = relative(parent, child);
  return path === '' || (!isAbsolute(path) && path !== '..' && !path.startsWith('..' + sep));
}
function checkCopy(staging) {
  const source = directory(resolve('dist'));
  const target = directory(resolve(staging));
  if (inside(source, target) || inside(target, source)) {
    throw new Error('The build and staged dist must be separate, non-overlapping directories.');
  }
  for (const entry of ['index.html', 'game.html', 'manifest.webmanifest']) {
    if (!lstatSync(join(source, entry)).isFile()) throw new Error(`Invalid source entry: ${entry}`);
  }

  let count = 0;
  function compare(folder) {
    const expected = readdirSync(join(source, folder), { withFileTypes: true });
    const copied = new Map(readdirSync(join(target, folder), { withFileTypes: true }).map(entry => [entry.name, entry]));
    for (const entry of expected) {
      const path = join(folder, entry.name);
      const match = copied.get(entry.name);
      if (!match) throw new Error(`Missing from staged dist: ${path}`);
      copied.delete(entry.name);
      if (entry.isDirectory() && match.isDirectory()) compare(path);
      else if (entry.isFile() && match.isFile()) {
        if (!readFileSync(join(source, path)).equals(readFileSync(join(target, path)))) {
          throw new Error(`Staged bytes differ: ${path}`);
        }
        count++;
      } else {
        throw new Error(`Expected matching plain files or directories (no symlinks): ${path}`);
      }
    }
    if (copied.size) throw new Error(`Unexpected in staged dist: ${join(folder, copied.keys().next().value)}`);
  }
  compare('');
  return count;
}

try {
  const args = process.argv.slice(2);
  if (args.length !== 1 || !args[0]) throw new Error('Usage: npm run trial:check-staging -- <publication-checkout>/dist');
  console.log(`Staged dist matches the local build byte for byte (${checkCopy(args[0])} files).`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
