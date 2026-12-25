// `import 'eager-styles'` in an entry file loads every stylesheet of that entry up front, in the
// order it has when no screen is split off. Without this a screen that arrives later would bring
// its stylesheet later too, and beat the small-screen rules that are meant to come last.
// Only files opened through part() or panel() (src/late.tsx) are followed. A plain import() keeps
// its own stylesheet, which then arrives last.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { transformWithEsbuild } from 'vite';

const prefix = '\0eager-styles:';
const find = (from, specifier) => {
  const base = resolve(dirname(from), specifier);
  return ['', '.ts', '.tsx', '.js', '/index.ts', '/index.tsx'].map(end => base + end)
    .find(file => existsSync(file) && statSync(file).isFile());
};

/** Imports of one module in source order, including part(() => import('./Screen')). */
function specifiers(node, found = [], follow = false) {
  if (!node || typeof node !== 'object') return found;
  if (Array.isArray(node)) { for (const item of node) specifiers(item, found, follow); return found; }
  const lazy = node.type === 'ImportExpression';
  if ((lazy ? follow : /^(Import|ExportNamed|ExportAll)Declaration$/.test(node.type)) && typeof node.source?.value === 'string') found.push(node.source.value);
  else {
    const opens = node.type === 'CallExpression' && /^(part|panel)$/.test(node.callee.name);
    for (const key in node) if (key !== 'type') specifiers(node[key], found, follow || opens);
  }
  return found;
}

/** Stylesheets reached from the entry, in the order the modules would run. */
export async function stylesOf(entry, parse) {
  const seen = new Set();
  const styles = [];
  async function visit(file) {
    if (!file || seen.has(file)) return;
    seen.add(file);
    if (file.endsWith('.css')) { styles.push(file); return; }
    if (!/\.[jt]sx?$/.test(file)) return;
    // esbuild drops the type-only imports, which bring no stylesheet.
    const { code } = await transformWithEsbuild(readFileSync(file, 'utf8'), file, { jsx: 'automatic', sourcemap: false });
    for (const specifier of specifiers(parse(code))) if (specifier.startsWith('.')) await visit(find(file, specifier));
  }
  await visit(entry);
  return styles;
}

export const eagerStyles = {
  name: 'eager-styles',
  enforce: 'pre',
  resolveId(id, importer) { if (id === 'eager-styles') return prefix + importer.split('?')[0]; },
  async load(id) {
    if (!id.startsWith(prefix)) return;
    const styles = await stylesOf(id.slice(prefix.length), code => this.parse(code));
    return styles.map(file => `import ${JSON.stringify(file)};`).join('\n');
  },
};
