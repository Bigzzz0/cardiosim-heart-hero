// Vite copies public/ verbatim. Admin reports belong to the browser download,
// never to the static site. Check names and directory metadata only.
import { lstatSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

export function checkPublicWorkbooks(root) {
  if (!root) return;
  const info = lstatSync(root, { throwIfNoEntry: false });
  if (!info) return; // Vite permits no public dir.
  if (info.isSymbolicLink()) throw new Error('Public assets must not contain symbolic links.');
  const pending = [root];
  while (pending.length) {
    const directory = pending.pop();
    let entries;
    try { entries = readdirSync(directory, { withFileTypes: true }); }
    catch {
      throw new Error('Cannot verify public assets before serving or building.');
    }
    for (const entry of entries) {
      // The release preflight already requires regular assets. Do not traverse
      // or copy linked directories with uninspected contents.
      if (entry.isSymbolicLink()) throw new Error('Public assets must not contain symbolic links.');
      if (entry.isDirectory()) pending.push(join(directory, entry.name));
      else if (/\.xlsx$/i.test(entry.name)) {
        throw new Error('Excel workbooks are not public game assets. Move the workbook outside public/ before continuing.');
      }
    }
  }
}

export function publicWorkbookGuard() {
  let publicDir;
  return {
    name: 'cardiosim-private-workbooks',
    configResolved(config) {
      publicDir = config.publicDir;
      checkPublicWorkbooks(publicDir);
    },
    buildStart() { checkPublicWorkbooks(publicDir); },
  };
}
