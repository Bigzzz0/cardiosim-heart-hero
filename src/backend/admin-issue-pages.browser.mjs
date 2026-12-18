// Verify failed paging does not substitute unfiltered counts or strand an admin.
// Successful reports always come from the real synthetic loopback API.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { startPrototype } from '../../server/backend-demo.mjs';
import { createBackendStore } from '../../server/backend-store.mjs';

const dir = await mkdtemp(join(tmpdir(), 'cardio-issue-pages-'));
const dbPath = join(dir, 'fixture.sqlite');
let app, browser;
try {
  const store = createBackendStore(dbPath, { scope: 'demo' });
  try {
    store.addEvents({ id: 'demo:fixture', email: 'fixture@example.invalid', accountType: 'gmail' },
      Array.from({ length: 23 }, (_, i) => ({
        eventId: 'event-' + i, roundId: 'round-a', attemptId: 'attempt-a', atMs: 1000 + i,
        caseId: i < 15 ? 'case-01' : 'case-02', stageId: 'ASSESSMENT',
        kind: 'wrong_target', reason: 'wrong_target', itemId: 'tool-' + i, targetId: 'arm',
      })));
  } finally { store.close(); }
  app = await startPrototype({ dbPath });
  browser = await chromium.launch({ executablePath: process.env.CARDIOSIM_CHROMIUM || undefined });
  for (const [scope, width, height] of [['players', 1366, 768], ['player', 390, 844]]) {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
    page.setDefaultTimeout(12_000);
    let failOffset;
    const filteredRequests = [];
    await page.route('**/*', async route => {
      const req = route.request(), url = new URL(req.url());
      if (url.origin !== app.origin) return route.abort();
      if (url.pathname === '/api/cardiosim/v1/admin/' + scope && req.method() === 'POST') {
        const body = req.postDataJSON();
        if (body.caseId === 'case-01') {
          filteredRequests.push(body.issueOffset);
          if (body.issueOffset === failOffset) return route.fulfill({ status: 503, body: 'temporarily unavailable' });
        }
      }
      return route.continue();
    });
    const login = await page.request.post(app.origin + '/api/cardiosim/v1/auth/demo', {
      data: { account: 'admin' }, headers: { Origin: app.origin },
    });
    assert.equal(login.status(), 200);
    await page.goto(app.origin + '/?backend-admin=1');
    if (scope === 'player') {
      await page.getByTestId('admin-player').click();
      await page.getByRole('combobox', { name: 'รอบการเล่น' }).selectOption('round-a');
      await page.getByText('ยังไม่มีผลการฝึก', { exact: false }).first().waitFor();
    }
    const panel = page.getByRole('region', { name: 'จุดที่พลาด', exact: true });
    const pager = panel.getByRole('group', { name: 'หน้ารายการจุดที่พลาด' });
    await pager.getByText('1–12 จาก 23', { exact: true }).waitFor();
    const selected = panel.getByRole('button', { name: 'เคส 1', exact: true });
    await selected.click();
    await pager.getByText('1–12 จาก 15', { exact: true }).waitFor();
    for (const [button, to, expected] of [['ถัดไป', 12, '1–12 จาก 15'], ['ก่อนหน้า', 0, '13–15 จาก 15']]) {
      const rows = await panel.getByTestId('admin-problem').allTextContents();
      failOffset = to;
      await pager.getByRole('button', { name: button }).click();
      await panel.getByRole('alert').waitFor();
      const wrongRange = await pager.allTextContents();
      assert.equal(wrongRange.length, 0, 'failed page must not show a made-up range: ' + wrongRange.join(', '));
      const count = filteredRequests.length;
      if (process.env.CARDIOSIM_ADMIN_SHOTS && to === 12) {
        await mkdir(process.env.CARDIOSIM_ADMIN_SHOTS, { recursive: true });
        await panel.screenshot({ path: join(process.env.CARDIOSIM_ADMIN_SHOTS, 'issue-recovery-' + scope + '.png') });
      }
      await panel.getByRole('button', { name: 'กลับหน้าที่ดูล่าสุด' }).click();
      await pager.getByText(expected, { exact: true }).waitFor();
      assert.equal(filteredRequests.length, count, 'return to last page must not require the server');
      assert.deepEqual(await panel.getByTestId('admin-problem').allTextContents(), rows);
      assert.equal(await selected.getAttribute('aria-pressed'), 'true');
      failOffset = undefined;
      await pager.getByRole('button', { name: button }).click();
      await pager.getByText(to ? '13–15 จาก 15' : '1–12 จาก 15', { exact: true }).waitFor();
    }
    console.log('PASS', scope, width + '×' + height, 'filtered mistake pages: fail and restore in both directions; retry navigation fetches real reports');
    await page.close();
  }
} finally {
  try { await browser?.close(); } finally {
    try { await app?.close(); } finally { await rm(dir, { recursive: true, force: true }); }
  }
}
