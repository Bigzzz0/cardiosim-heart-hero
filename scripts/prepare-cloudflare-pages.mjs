// Assemble Cloudflare Pages output in tmp/cf-pages-dist/ without touching dist/ or public/.
// Preserves the exact Oracle/SQLite dist/ inventory while adding Cloudflare Pages _headers
// and a non-interactive top-right deploy timestamp badge on the staging HTML entries.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

function currentGitCommit() {
  try {
    const sha = execFileSync('git', ['rev-parse', '--short=12', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    return /^[0-9a-f]{7,40}$/i.test(sha) ? sha : 'unknown';
  } catch {
    return 'unknown';
  }
}
const commitSha = currentGitCommit();

const distDir = resolve('dist');
const outDir = resolve('tmp/cf-pages-dist');
const pagesDir = resolve('cloudflare/pages');

if (!existsSync(resolve(distDir, 'index.html'))) {
  console.error('Run `npm run build` before preparing Cloudflare Pages output.');
  process.exit(1);
}

const deployedAt = new Date();
const deployedLabel = new Intl.DateTimeFormat('th-TH', {
  timeZone: 'Asia/Bangkok',
  day: '2-digit',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
}).format(deployedAt);
const deployedIso = deployedAt.toISOString();

const badgeSnippet = `
    <style>
      #cf-deploy-stamp {
        position: fixed;
        top: calc(env(safe-area-inset-top, 0px) + 4px);
        right: calc(env(safe-area-inset-right, 0px) + 6px);
        z-index: 2147483647;
        pointer-events: none;
        user-select: none;
        padding: 2px 7px;
        border-radius: 999px;
        background: rgba(16, 31, 42, 0.72);
        color: #eff8ff;
        border: 1px solid rgba(255, 255, 255, 0.24);
        backdrop-filter: blur(4px);
        -webkit-backdrop-filter: blur(4px);
        font: 600 10px/1.35 system-ui, -apple-system, sans-serif;
        letter-spacing: 0.01em;
        white-space: nowrap;
      }
    </style>
    <div id="cf-deploy-stamp" aria-hidden="true" data-deployed-at="${deployedIso}">Deploy ${deployedLabel} น.</div>`;

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
cpSync(distDir, outDir, { recursive: true });

const inlineScriptHashes = new Set();
for (const entry of ['index.html', 'game.html']) {
  const file = resolve(outDir, entry);
  if (!existsSync(file)) continue;
  const html = readFileSync(file, 'utf8')
    .replace(/\r\n?/g, '\n')
    .replace('</head>', `    <meta name="cardiosim-require-auth" content="1" />\n    <meta name="cardiosim-build" content="${commitSha}" />\n  </head>`)
    .replace('</body>', `${badgeSnippet}\n  </body>`);
  writeFileSync(file, html, 'utf8');
  // Collect exact SHA-256 hashes of inline boot scripts so CSP script-src needs no 'unsafe-inline'.
  for (const match of html.matchAll(/<script(?:\s+[^>]*)?>([\s\S]*?)<\/script>/gi)) {
    const tag = match[0];
    if (/\bsrc\s*=/i.test(tag.slice(0, tag.indexOf('>')))) continue;
    const body = match[1];
    if (!body) continue;
    const digest = createHash('sha256').update(body, 'utf8').digest('base64');
    inlineScriptHashes.add(`'sha256-${digest}'`);
  }
}

// Serve `/admin` cleanly via Cloudflare Pages pretty URLs using the exact same app shell + `_headers`.
cpSync(resolve(outDir, 'index.html'), resolve(outDir, 'admin.html'));

// Provide a genuine static 404.html so Cloudflare Pages returns HTTP 404 (not 200 SPA fallback)
// for missing assets and unknown paths.
const notFoundHtml = `<!doctype html>
<html lang="th">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>404 · ไม่พบหน้านี้ | CardioSim</title>
    <style>
      body { margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 1.5rem;
        background: linear-gradient(#f4fbff, #cce6fb); color: #164676; font: 500 1rem/1.6 system-ui, sans-serif; }
      main { max-width: 26rem; padding: 1.75rem; background: #fff; border: 2px solid #a9d9fa;
        border-radius: 1.25rem; text-align: center; box-shadow: 0 10px 24px #3273a61f; }
      h1 { margin: 0 0 .5rem; font-size: 1.4rem; }
      p { margin: 0 0 1.25rem; color: #365f7a; }
      a { display: inline-block; padding: .6rem 1.2rem; border-radius: .75rem; background: #146398;
        color: #fff; text-decoration: none; font-weight: 700; }
    </style>
  </head>
  <body>
    <main>
      <h1>ไม่พบหน้าที่ต้องการ (404)</h1>
      <p>ลิงก์นี้อาจไม่ถูกต้องหรือถูกย้ายแล้ว</p>
      <a href="/">กลับหน้าหลัก CardioSim</a>
    </main>
  </body>
</html>
`;
writeFileSync(resolve(outDir, '404.html'), notFoundHtml, 'utf8');

// Generate exact immutable rules ONLY for Vite content-hashed outputs in dist/assets/,
// detaching inherited Cache-Control so browsers never receive conflicting directives.
const hashedAssetPattern = /^[^/]+-[A-Za-z0-9_-]{8,}\.(?:js|css|jpg|jpeg|png|webp|woff2?)$/i;
const hashedAssets = existsSync(resolve(distDir, 'assets'))
  ? readdirSync(resolve(distDir, 'assets'), { withFileTypes: true })
      .filter(entry => entry.isFile() && hashedAssetPattern.test(entry.name))
      .map(entry => `/assets/${entry.name}`)
      .sort()
  : [];

const scriptHashes = [...inlineScriptHashes].sort().join(' ');
const rawBaseHeaders = readFileSync(resolve(pagesDir, '_headers'), 'utf8').trimEnd();
const baseHeaders = scriptHashes
  ? rawBaseHeaders.replace("script-src 'self'", `script-src 'self' ${scriptHashes}`)
  : rawBaseHeaders;
const immutableBlocks = hashedAssets.map(
  assetPath => `${assetPath}\n  ! Cache-Control\n  Cache-Control: public, max-age=31536000, immutable`,
);
const finalHeaders = [baseHeaders, ...immutableBlocks].join('\n\n') + '\n';
writeFileSync(resolve(outDir, '_headers'), finalHeaders, 'utf8');

console.log(JSON.stringify({
  ok: true,
  outputDir: outDir,
  copiedFrom: distDir,
  commitSha,
  hashedImmutableRules: hashedAssets.length,
  inlineScriptHashes: inlineScriptHashes.size,
  deployedAt: deployedIso,
  deployedLabel,
}));
