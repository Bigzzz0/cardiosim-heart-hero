// Read-only preflight for generated entries and runtime public assets; no HTTP or env.
import assert from 'node:assert/strict';
import { lstatSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const origin = 'https://cardiosim-build.example.invalid';
const linkRels = new Set(['stylesheet', 'modulepreload', 'preload', 'icon', 'apple-touch-icon', 'manifest']);

// Inspect generated JS without executing it. The room loader imports the actual
// game later; its CSS appears only in Vite's root-relative preload table.
function checkChunk(path, code, localRef) {
  const tree = ts.createSourceFile(path, code, ts.ScriptTarget.Latest, false, ts.ScriptKind.JS);
  assert(!tree.parseDiagnostics.length, 'Invalid generated JavaScript: ' + path);
  function visit(node) {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === '__vite__mapDeps') {
      let found = false;
      function readTable(child) {
        if (ts.isArrayLiteralExpression(child)) {
          for (const ref of child.elements) {
            assert(ts.isStringLiteralLike(ref), 'Invalid Vite preload entry: ' + path);
            localRef(ref.text, '/');
            found = true;
          }
        } else ts.forEachChild(child, readTable);
      }
      readTable(node);
      assert(found, 'Missing Vite preload table: ' + path);
      return;
    }
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      if (node.moduleSpecifier) localRef(node.moduleSpecifier.text, path);
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      const ref = node.arguments[0];
      if (ref && ts.isStringLiteralLike(ref)) localRef(ref.text, path);
    }
    ts.forEachChild(node, visit);
  }
  visit(tree);
}

function lookupBuildFile(root, path) {
  const parts = decodeURIComponent(path).slice(1).split('/');
  assert(parts.every(part => part && part !== '.' && part !== '..' && !/[\\\x00-\x1f]/.test(part)), 'Invalid build reference: ' + path);
  let file = root;
  let info;
  for (const part of parts) {
    file = join(file, part);
    info = lstatSync(file, { throwIfNoEntry: false });
    assert(info, 'Missing build file: ' + path);
    assert(!info.isSymbolicLink(), 'Build file must not use symlinks: ' + path);
  }
  assert(info.isFile() && info.size > 0, 'Build file must be non-empty: ' + path);
  return file;
}

export function readBuildReferences(buildRoot) {
  const root = resolve(buildRoot);
  assert(lstatSync(root, { throwIfNoEntry: false })?.isDirectory(), 'Build output missing: run npm run build');
  const assets = new Set();
  const manifests = new Set();
  const lookup = path => lookupBuildFile(root, path);
  function localRef(ref, entry) {
    if (!ref || ref.startsWith('#')) return null;
    const url = new URL(ref, origin + entry);
    // External fonts/connections are not checked, nor contacted.
    if (url.origin !== origin) return null;
    if (!assets.has(url.pathname)) {
      lookup(url.pathname);
      assets.add(url.pathname);
    }
    return url.pathname;
  }
  for (const entry of ['/index.html', '/game.html']) {
    const html = readFileSync(lookup(entry), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
    let moduleFound = false;
    // Match the attributes Vite emits (including quoted > characters).
    for (const [, tag, raw] of html.matchAll(/<(script|link)\b((?:"[^"]*"|'[^']*'|[^'"<>])*)>/gi)) {
      const attrs = new Map([...raw.matchAll(/([^\s"'<>\/=]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>\x60=]+))/g)]
        .map(([, name, double, single, bare]) => [name.toLowerCase(), double ?? single ?? bare]));
      if (tag.toLowerCase() === 'script') {
        const path = localRef(attrs.get('src'), entry);
        if (attrs.get('type')?.toLowerCase() === 'module' && path?.endsWith('.js')) moduleFound = true;
      } else {
        const rel = attrs.get('rel')?.toLowerCase();
        if (!linkRels.has(rel)) continue;
        const path = localRef(attrs.get('href'), entry);
        if (rel === 'manifest' && path) manifests.add(path);
      }
    }
    assert(moduleFound, 'Missing local JavaScript module in ' + entry);
  }
  for (const manifest of manifests) {
    const { icons = [], orientation } = JSON.parse(readFileSync(lookup(manifest), 'utf8'));
    assert(orientation === undefined || orientation === 'any',
      'App manifest must allow both portrait and landscape: ' + manifest);
    for (const icon of icons) localRef(icon.src, manifest);
  }
  const bootstrapAssets = assets.size;
  // Set iteration includes newly discovered dependencies and terminates on cycles.
  for (const path of assets) {
    if (path.endsWith('.js')) checkChunk(path, readFileSync(lookup(path), 'utf8'), localRef);
  }
  return { assets, bootstrapAssets };
}

export function checkBackendBuild(buildRoot, publicRoot) {
  const root = resolve(buildRoot);
  const { assets, bootstrapAssets } = readBuildReferences(root);
  // Vite copies public/ without transforms. The app constructs some of these
  // URLs at runtime, so neither HTML links nor a healthy index prove they exist.
  let publicAssets = 0;
  if (publicRoot !== undefined) {
    const source = resolve(publicRoot);
    assert(lstatSync(source, { throwIfNoEntry: false })?.isDirectory(), 'Expected public source assets directory');
    for (const entry of readdirSync(source, { recursive: true, withFileTypes: true })) {
      if (entry.isDirectory()) continue;
      const src = join(entry.parentPath, entry.name);
      const assetPath = relative(source, src).split(sep).join('/');
      assert(entry.isFile(), 'Invalid public source asset: /' + assetPath);
      const copy = lookupBuildFile(root, '/' + assetPath.split('/').map(encodeURIComponent).join('/'));
      assert(readFileSync(src).equals(readFileSync(copy)), 'Changed public asset in build: /' + assetPath);
      publicAssets++;
    }
    assert(publicAssets > 0, 'No public source assets to verify');
  }
  return { bootstrapAssets, deferredAssets: assets.size - bootstrapAssets, publicAssets };
}

if (import.meta.main) {
  if (process.argv.length !== 2) {
    console.error('Usage: node scripts/check-backend-build.mjs (no arguments)');
    process.exitCode = 2;
  } else {
    try {
      const dist = fileURLToPath(new URL('../dist/', import.meta.url));
      const publicDir = fileURLToPath(new URL('../public/', import.meta.url));
      const { bootstrapAssets, deferredAssets, publicAssets } = checkBackendBuild(dist, publicDir);
      console.log(`PASS: both entry pages, ${bootstrapAssets} bootstrap assets and ${deferredAssets} deferred dependencies present; ${publicAssets} public asset copies match.`);
    } catch (error) {
      console.error('Build preflight failed: ' + error.message);
      process.exitCode = 1;
    }
  }
}
