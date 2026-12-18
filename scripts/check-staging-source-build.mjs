// Compare the bytes the packager will publish, not files reread later from dist/.
// Work in a disposable directory so the previously tested frontend is never overwritten.
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';
import { build } from 'vite';

export async function checkStagingSourceBuild(entries) {
  if (Object.keys(process.env).some(key => /^VITE_/i.test(key))) {
    throw new Error('Unset all VITE_ environment overrides before packaging the generic staging frontend.');
  }
  const mismatch = path => new Error('Staging build differs from checked-out sources: ' + path + '. Run npm run build, test the new dist, then package again.');
  const pending = new Set([...entries.keys()].filter(path => path.startsWith('dist/')));
  const fresh = mkdtempSync(join(tmpdir(), 'cardiosim-source-build-'));
  try {
    // Staging ships a generic frontend. Do not load local .env files.
    await build({ envFile: false, logLevel: 'error', build: { outDir: fresh, emptyOutDir: false } });
    for (const e of readdirSync(fresh, { recursive: true, withFileTypes: true })) {
      if (e.isDirectory()) continue;
      const file = join(e.parentPath, e.name);
      const path = 'dist/' + relative(fresh, file).split(sep).join('/');
      if (!e.isFile() || !pending.delete(path) || !entries.get(path).equals(readFileSync(file))) throw mismatch(path);
    }
    if (pending.size) throw mismatch(pending.values().next().value);
  } finally {
    rmSync(fresh, { recursive: true, force: true });
  }
}
