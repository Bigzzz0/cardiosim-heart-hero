// A failed move must not claim an unconfirmed range or advance past unseen events.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { startPrototype } from '../../server/backend-demo.mjs';
import { createBackendStore } from '../../server/backend-store.mjs';

const dir = await mkdtemp(join(tmpdir(), 'cardio-timeline-'));
const dbPath = join(dir, 'synthetic.sqlite');
let app, browser;
try {
  const store = createBackendStore(dbPath, { scope: 'demo' });
  try {
    for (const [round, n] of [['round-a', 56], ['round-b', 2]]) {
      store.addEvents({ id: 'demo:timeline', email: 'timeline@example.invalid', accountType: 'gmail' },
        Array.from({ length: n }, (_, i) => ({
          roundId: round, eventId: round + '-' + i, attemptId: 'synthetic', atMs: 1730000000000 + i * 60000,
          caseId: 'case-01', stageId: 'ASSESSMENT', kind: 'wrong_target', reason: 'wrong_target',
          itemId: 'bp', targetId: 'wrist',
        })));
    }
  } finally { store.close(); }
  app = await startPrototype({ dbPath });
  browser = await chromium.launch({ executablePath: process.env.CARDIOSIM_CHROMIUM || undefined });
  for (const [width, height, round, total] of [[1440, 900, '', 58], [390, 844, 'round-a', 56]]) {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
    let fail, calls = 0;
    await page.route('**/*', async route => {
      const req = route.request(), url = new URL(req.url());
      if (url.origin !== app.origin) return route.abort();
      if (url.pathname.endsWith('/admin/player') && req.method() === 'POST') {
        const body = req.postDataJSON();
        if (body.eventOffset > 0) {
          calls++;
          assert.equal(body.roundId || '', round);
          if (body.eventOffset === fail) return route.fulfill({ status: 503 });
        }
      }
      return route.continue();
    });
    const auth = await page.request.post(app.origin + '/api/cardiosim/v1/auth/demo', {
      data: { account: 'admin' }, headers: { Origin: app.origin },
    });
    assert.equal(auth.status(), 200);
    await page.goto(app.origin + '/?backend-admin=1');
    await page.getByTestId('admin-player').click();
    if (round) await page.getByRole('combobox', { name: 'รอบการเล่น' }).selectOption(round);
    const panel = page.locator('.ca-toggle').filter({ has: page.locator('summary').filter({ hasText: 'ลำดับการเล่น' }) });
    const summary = panel.locator('summary');
    await summary.getByText('ลำดับการเล่น (' + total + ' เหตุการณ์)').click();
    const pager = panel.getByRole('group', { name: 'หน้าลำดับการเล่น' });
    const first = '1–25 จาก ' + total, second = '26–50 จาก ' + total, third = '51–' + total + ' จาก ' + total;
    await pager.getByText(first, { exact: true }).waitFor();
    async function failAndRestore(button, offset, previousRange) {
      const entries = await panel.getByTestId('admin-event').allTextContents();
      fail = offset;
      await pager.getByRole('button', { name: button }).click();
      await panel.getByRole('alert').waitFor();
      assert.equal(await pager.count(), 0, 'do not claim or navigate a page which failed to load');
      assert.equal(await panel.getByTestId('admin-event').count(), 0);
      if (button === 'ถัดไป' && process.env.CARDIOSIM_ADMIN_SHOTS) {
        await mkdir(process.env.CARDIOSIM_ADMIN_SHOTS, { recursive: true });
        await panel.screenshot({ path: join(process.env.CARDIOSIM_ADMIN_SHOTS, 'timeline-recovery-' + width + '.png') });
      }
      const before = calls;
      await panel.getByRole('button', { name: 'กลับหน้าที่ดูล่าสุด' }).click();
      await pager.getByText(previousRange, { exact: true }).waitFor();
      assert.deepEqual(await panel.getByTestId('admin-event').allTextContents(), entries);
      assert.equal(calls, before, 'restore must work without the API');
      await page.waitForFunction(() => document.activeElement?.tagName === 'SUMMARY');
      fail = undefined;
    }
    // The initial timeline uses its player's already-loaded report; later pages
    // have a separate scoped cache. Both paths should recover and navigate again.
    await failAndRestore('ถัดไป', 25, first);
    await pager.getByRole('button', { name: 'ถัดไป' }).click();
    await pager.getByText(second, { exact: true }).waitFor();
    await pager.getByRole('button', { name: 'ถัดไป' }).click();
    await pager.getByText(third, { exact: true }).waitFor();
    await failAndRestore('ก่อนหน้า', 25, third);
    if (process.env.CARDIOSIM_ADMIN_SHOTS) {
      await mkdir(process.env.CARDIOSIM_ADMIN_SHOTS, { recursive: true });
      await panel.screenshot({ path: join(process.env.CARDIOSIM_ADMIN_SHOTS, 'timeline-return-' + width + '.png') });
    }
    await pager.getByRole('button', { name: 'ก่อนหน้า' }).click();
    await pager.getByText(second, { exact: true }).waitFor();
    console.log('PASS', width + 'x' + height, round || 'all rounds', 'failed timeline navigation restores exact events and keyboard focus; both directions can be attempted again.');
    await page.close();
  }
} finally {
  try { await browser?.close(); } finally {
    try { await app?.close(); } finally { await rm(dir, { recursive: true, force: true }); }
  }
}
