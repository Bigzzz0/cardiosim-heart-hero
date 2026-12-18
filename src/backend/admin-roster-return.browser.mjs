// Synthetic loopback only: traverse a filtered roster, inspect a player, then
// return and continue with the next row instead of starting at Search again.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { startPrototype } from '../../server/backend-demo.mjs';
import { createBackendStore } from '../../server/backend-store.mjs';

const dir = await mkdtemp(join(tmpdir(), 'cardio-roster-return-'));
const dbPath = join(dir, 'fixture.sqlite');
let app, browser;
try {
  const store = createBackendStore(dbPath, { scope: 'demo' });
  try {
    for (let i = 0; i < 38; i++) {
      const name = i === 37 ? 'other' : 'roster-' + String(i).padStart(2, '0');
      store.addEvents({ id: 'demo:' + name, email: name + '@example.invalid', accountType: 'gmail' },
        [{ eventId: 'e1', roundId: 'r1', attemptId: 'a1', atMs: 1000,
          caseId: 'case-01', stageId: 'ASSESSMENT', kind: 'step_success', itemId: 'fixture', targetId: 'fixture' }]);
    }
  } finally { store.close(); }
  app = await startPrototype({ dbPath });
  browser = await chromium.launch({ executablePath: process.env.CARDIOSIM_CHROMIUM || undefined });
  for (const [width, height, touch] of [[1440, 1000, false], [390, 844, true]]) {
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: touch, reducedMotion: 'reduce' });
    page.setDefaultTimeout(12_000);
    await page.route('**/*', route => new URL(route.request().url()).origin === app.origin ? route.continue() : route.abort());
    const login = await page.request.post(app.origin + '/api/cardiosim/v1/auth/demo', {
      data: { account: 'admin' }, headers: { Origin: app.origin },
    });
    assert.equal(login.status(), 200);
    await page.goto(app.origin + '/?backend-admin=1');
    const search = page.getByRole('searchbox');
    await search.fill('roster-');
    const pages = page.getByRole('group', { name: 'หน้ารายชื่อผู้เล่น' });
    await pages.getByText('1–25 จาก 37', { exact: true }).waitFor();
    await pages.getByRole('button', { name: 'ถัดไป' }).click();
    await pages.getByText('26–37 จาก 37', { exact: true }).waitFor();
    const rows = page.getByTestId('admin-player'), opened = rows.nth(9);
    const email = await opened.locator('strong').innerText();
    if (touch) await opened.tap();
    else { await opened.focus(); await page.keyboard.press('Enter'); }
    await page.getByRole('heading', { name: email, exact: true }).waitFor();
    await page.getByRole('combobox', { name: 'รอบการเล่น' }).waitFor();
    await page.waitForFunction(() => document.activeElement?.id === 'ca-inspect');
    const back = page.getByRole('button', { name: 'กลับไปดูภาพรวม' });
    if (touch) await back.tap();
    else {
      await page.keyboard.press('Shift+Tab');
      assert(await back.evaluate(el => el === document.activeElement));
      await page.keyboard.press('Enter');
    }
    await page.getByRole('heading', { name: 'ภาพรวมผลค้นหา' }).waitFor();
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert(await opened.evaluate(el => {
      const rect = el.getBoundingClientRect();
      return el === document.activeElement && el.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
    }), width + ': Return should restore focus to the same, visible account');
    assert.equal(await search.inputValue(), 'roster-');
    await pages.getByText('26–37 จาก 37', { exact: true }).waitFor();
    if (process.env.CARDIOSIM_ADMIN_SHOTS) {
      await mkdir(process.env.CARDIOSIM_ADMIN_SHOTS, { recursive: true });
      await page.screenshot({ path: join(process.env.CARDIOSIM_ADMIN_SHOTS, 'roster-return-' + width + '.png') });
    }
    await page.keyboard.press('Tab');
    assert(await rows.nth(10).evaluate(el => el === document.activeElement), 'Tab should move to the next player');
    console.log('PASS', width + '×' + height, touch ? 'touch' : 'keyboard', 'returned to', email, 'on filtered page 2 and Tab continued to next row');
    await page.close();
  }
} finally {
  try { await browser?.close(); } finally {
    try { await app?.close(); } finally { await rm(dir, { recursive: true, force: true }); }
  }
}
