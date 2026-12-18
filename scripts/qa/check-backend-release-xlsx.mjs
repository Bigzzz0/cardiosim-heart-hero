// Browser helpers for the local synthetic E2E scenario only. No target arguments.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const filesRoot = fileURLToPath(new URL('../../dist/', import.meta.url));
export function requireCleanFixtureConfig() {
  // Vite's dev login harness would otherwise load these files implicitly.
  for (const name of ['.env', '.env.local', '.env.development', '.env.development.local']) {
    assert(!existsSync(new URL('../../' + name, import.meta.url)), 'Use a separate checkout without ' + name);
  }
}
export async function useBuiltClient(page) {
  const origin = new URL(page.url()).origin;
  assert.equal(new URL(origin).hostname, '127.0.0.1');
  const files = new Map();
  for (const entry of await readdir(filesRoot, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name);
    files.set('/' + relative(filesRoot, path).split(sep).join('/'), path);
  }
  assert(files.has('/index.html') && files.has('/game.html'), 'Missing dist: run npm run build first');
  // get a fresh document from disk while keeping the genuine cookie and tab session
  await page.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname.startsWith('/api/cardiosim/v1/')) return route.fallback();
    const path = files.get(url.pathname === '/' ? '/index.html' : url.pathname);
    if (req.method() !== 'GET' || !path) return route.fulfill({ status: 404, body: 'not shipped' });
    return route.fulfill({ path });
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  const entry = page.locator('script[type="module"][src^="/assets/"]');
  assert(await entry.count() > 0, 'Expected Vite production entry in delivered page');
  assert.equal(await page.locator('script[src*="@vite/client"]').count(), 0);
}

export async function verifyDownloadedReports(page, kku, gmail) {
  const dir = await mkdtemp(join(tmpdir(), 'cardiosim-release-xlsx-'));
  try {
    const save = async (label, dest) => {
      const [item] = await Promise.all([
        page.waitForEvent('download'),
        page.getByRole('button', { name: label, exact: true }).click(),
      ]);
      await item.saveAs(join(dir, dest));
    };
    // The same two synthetic players and real round IDs earned by checkPlayer/
    // performAssessment; the retry already happened. Do not seed replacement rows.
    for (const [tag, person, n] of [['kku', kku, 2], ['gmail', gmail, 0]]) {
      await page.getByTestId('admin-player').filter({ hasText: person.user.email }).click();
      const selector = page.getByRole('combobox', { name: 'รอบการเล่น', exact: true });
      await selector.selectOption(person.round.roundId);
      await page.waitForFunction(n => document.querySelector('[data-testid=admin-mistakes]')?.textContent.trim() === String(n), n);
      await save('ดาวน์โหลดรอบนี้ (.xlsx)', tag + '.xlsx');
    }
    await save('ดาวน์โหลดรายชื่อผู้เล่น (.xlsx)', 'roster.xlsx');
    const parser = fileURLToPath(new URL('./check-backend-release-workbooks.py', import.meta.url));
    const expected = Object.fromEntries([['kku', kku], ['gmail', gmail]].map(([tag, p]) =>
      [tag, { email: p.user.email, answers: p.round.data.preAnswers, score: p.round.data.preScore }]));
    const result = spawnSync('python3', [parser, dir], { input: JSON.stringify(expected), encoding: 'utf8', stdio: ['pipe', 'pipe', 'inherit'] });
    if (result.error) throw result.error;
    assert.equal(result.status, 0, 'Independent workbook verification failed');
    console.log(result.stdout.trim());
  } finally { await rm(dir, { recursive: true, force: true }); }
}
