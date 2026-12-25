// Assemble Cloudflare Pages output in tmp/cf-pages-dist/ without touching dist/ or public/.
// Preserves the exact Oracle/SQLite dist/ inventory while adding Cloudflare Pages _headers
// and a non-interactive top-right deploy timestamp badge on the staging HTML entries.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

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

// Generate exact immutable rules ONLY for Vite content-hashed outputs in dist/assets/,
// detaching inherited Cache-Control so browsers never receive conflicting directives.
const hashedAssetPattern = /^[^/]+-[A-Za-z0-9_-]{8,}\.(?:js|css|jpg|jpeg|png|webp|woff2?)$/i;
const hashedAssets = existsSync(resolve(distDir, 'assets'))
  ? readdirSync(resolve(distDir, 'assets'), { withFileTypes: true })
      .filter(entry => entry.isFile() && hashedAssetPattern.test(entry.name))
      .map(entry => `/assets/${entry.name}`)
      .sort()
  : [];

const baseHeaders = readFileSync(resolve(pagesDir, '_headers'), 'utf8').trimEnd();
const immutableBlocks = hashedAssets.map(
  assetPath => `${assetPath}\n  ! Cache-Control\n  Cache-Control: public, max-age=31536000, immutable`,
);
const finalHeaders = [baseHeaders, ...immutableBlocks].join('\n\n') + '\n';
writeFileSync(resolve(outDir, '_headers'), finalHeaders, 'utf8');

for (const entry of ['index.html', 'game.html']) {
  const file = resolve(outDir, entry);
  if (!existsSync(file)) continue;
  const html = readFileSync(file, 'utf8')
    .replace('</head>', '    <meta name="cardiosim-require-auth" content="1" />\n  </head>')
    .replace('</body>', `${badgeSnippet}\n  </body>`);
  writeFileSync(file, html, 'utf8');
}

console.log(JSON.stringify({ ok: true, outputDir: outDir, copiedFrom: distDir, hashedImmutableRules: hashedAssets.length, deployedAt: deployedIso, deployedLabel }));
