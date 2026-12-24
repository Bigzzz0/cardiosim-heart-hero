// Assemble Cloudflare Pages output in tmp/cf-pages-dist/ without touching dist/ or public/.
// Preserves the exact Oracle/SQLite dist/ inventory while adding Cloudflare Pages _headers.
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const distDir = resolve('dist');
const outDir = resolve('tmp/cf-pages-dist');
const pagesDir = resolve('cloudflare/pages');

if (!existsSync(resolve(distDir, 'index.html'))) {
  console.error('Run `npm run build` before preparing Cloudflare Pages output.');
  process.exit(1);
}

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
cpSync(distDir, outDir, { recursive: true });
cpSync(resolve(pagesDir, '_headers'), resolve(outDir, '_headers'));
console.log(JSON.stringify({ ok: true, outputDir: outDir, copiedFrom: distDir }));
