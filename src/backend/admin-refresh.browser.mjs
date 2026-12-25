// Reload must fetch new reports without forcing an admin to reconstruct the
// same filtered roster, selected player, later round page and mistake filter.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { startPrototype } from '../../server/backend-demo.mjs';
import { createBackendStore } from '../../server/backend-store.mjs';

const directory = await mkdtemp(join(tmpdir(), 'cardio-refresh-'));
const dbPath = join(directory, 'synthetic.sqlite');
const store = createBackendStore(dbPath, { scope: 'demo' });
const fixture = i => ({ id: 'demo:room-' + i, email: 'room-' + i + '@example.invalid', accountType: 'gmail' });
const chosen = fixture(27);
const action = (roundId, eventId, stageId = 'ASSESSMENT') => ({
  eventId, roundId, attemptId: 'fixture-visit', atMs: 1730000000000,
  caseId: 'case-02', stageId, kind: 'wrong_target', reason: 'wrong_target', itemId: 'bp', targetId: 'wrist',
});
let app, browser;
try {
  for (let n = 0; n < 30; n++) {
    const user = fixture(String(n).padStart(2, '0'));
    store.addEvents(user, Array.from({ length: n === 27 ? 28 : 1 }, (_, i) =>
      action('round-' + i, 'record-' + i)));
  }
  app = await startPrototype({ dbPath });
  browser = await chromium.launch({ executablePath: process.env.CARDIOSIM_CHROMIUM || undefined });
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
    page.setDefaultTimeout(12_000);
    let failNextRoster = false;
    await page.route('**/*', async route => {
      const req = route.request(), url = new URL(req.url());
      if (url.origin !== app.origin) return route.abort();
      if (failNextRoster && url.pathname.endsWith('/admin/players')) {
        failNextRoster = false;
        return route.fulfill({ status: 503 });
      }
      return route.continue();
    });
    const auth = await page.request.post(app.origin + '/api/cardiosim/v1/auth/demo', {
      data: { account: 'admin' }, headers: { Origin: app.origin },
    });
    assert.equal(auth.status(), 200);
    await page.goto(app.origin + '/?backend-admin=1');
    const search = page.getByRole('searchbox'), rows = page.getByTestId('admin-player');
    const provider = page.getByRole('group', { name: 'ประเภทบัญชี' }).getByRole('button', { name: 'Gmail', exact: true });
    const rosterPage = page.getByRole('group', { name: 'หน้ารายชื่อผู้เล่น' });
    const roundPage = page.getByRole('group', { name: 'หน้ารอบการเล่น' });
    const round = page.getByRole('combobox', { name: 'รอบการเล่น' });
    const stage = page.getByRole('combobox', { name: 'กรองเคสและขั้นตอน' });
    const case2 = page.getByRole('group', { name: 'เลือกเคส' }).getByRole('button', { name: 'เคส 2', exact: true });
    const selected = rows.filter({ hasText: chosen.email });
    const reload = page.getByRole('button', { name: 'โหลดใหม่' });
    await search.fill('room-');
    await provider.click();
    await rosterPage.getByRole('button', { name: 'ถัดไป' }).click();
    await selected.click();
    await roundPage.getByRole('button', { name: 'ถัดไป' }).click();
    await round.selectOption('round-26');
    await case2.click();
    await stage.selectOption('case-02|ASSESSMENT');
    const count = page.getByTestId('admin-mistakes');
    const before = width === 1440 ? 1 : 2;
    await count.getByText(String(before), { exact: true }).waitFor();
    store.addEvents(chosen, [
      action('round-26', 'new-' + width),
      action('round-26', 'other-stage-' + width, 'IO_BALANCE'),
    ]);
    // A temporary failure must not display stale data or lose navigation.
    failNextRoster = true;
    await reload.click();
    await page.getByText('โหลดผลการเล่นไม่สำเร็จ กรุณาลองอีกครั้ง').waitFor();
    assert.equal(await rows.count(), 0);
    assert.equal(await count.count(), 0);
    await page.getByRole('button', { name: 'ลองอีกครั้ง', exact: true }).click();
    // On a small screen the open learner stands in front of the list, so only a desk shows both.
    const wide = width > 960;
    await rows.first().waitFor({ state: wide ? 'visible' : 'attached' });
    assert.equal(await search.inputValue(), 'room-');
    assert.equal(await provider.getAttribute('aria-pressed'), 'true');
    if (wide) await rosterPage.getByText('26–30 จาก 30').waitFor();
    await page.getByRole('heading', { name: chosen.email }).waitFor();
    await roundPage.getByText('26–28 จาก 28').waitFor();
    assert.equal(await round.inputValue(), 'round-26');
    assert.equal(await case2.getAttribute('aria-pressed'), 'true');
    assert.equal(await stage.inputValue(), 'case-02|ASSESSMENT');
    await count.getByText(String(before + 1), { exact: true }).waitFor();
    if (process.env.CARDIOSIM_ADMIN_SHOTS) {
      await mkdir(process.env.CARDIOSIM_ADMIN_SHOTS, { recursive: true });
      const focus = page.locator('.ca-focus');
      await focus.screenshot({ path: join(process.env.CARDIOSIM_ADMIN_SHOTS, 'admin-refresh-' + width + '.png'), animations: 'disabled' });
    }
    if (!wide) {
      await page.getByRole('button', { name: 'กลับไปดูภาพรวม' }).click();
      await rosterPage.getByText('26–30 จาก 30').waitFor();
    }
    await rows.filter({ hasText: fixture(26).email }).click();
    await case2.waitFor();
    assert.equal(await round.inputValue(), '');
    assert.equal(await case2.getAttribute('aria-pressed'), 'false');
    assert.equal(await stage.inputValue(), '');
    console.log('PASS ' + width + '×' + height + ' refresh+retry: same Gmail/search/player/roster page/round page/round/case/stage, new filtered count; other player starts clean');
    await page.close();
  }
} finally {
  try { await browser?.close(); } finally {
    try { await app?.close(); } finally { store.close(); await rm(directory, { recursive: true, force: true }); }
  }
}
