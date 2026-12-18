import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const server = await createServer({ server: { host: '127.0.0.1', port: 4243, hmr: false, watch: null } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.CARDIOSIM_BROWSER_BINARY });
  for (const viewport of [{ width: 390, height: 650 }, { width: 568, height: 320 }, { width: 844, height: 320 },
    { width: 768, height: 1024 }, { width: 1280, height: 720 }]) {
    const page = await browser.newPage({ viewport, reducedMotion: 'reduce' });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(server.resolvedUrls.local[0]);
    await page.evaluate(async () => {
      const { saveRound, start } = await import('/src/course/session.ts');
      for (let i = 0; i < 8; i++) {
        const round = start({ studentId: 'QA-RESUME', name: 'ผู้ทดสอบ ' + i });
        round.updated = new Date(2026, 11, i + 1).toISOString();
        if (i < 2) round.step = 'results';
        await saveRound(round);
      }
    });
    const opener = page.getByRole('button', { name: 'เล่นต่อ · ประวัติ' });
    const dialog = page.getByRole('dialog', { name: 'แฟ้มของฉัน' });
    const close = dialog.getByRole('button', { name: 'ปิดแฟ้ม' });
    const input = dialog.getByRole('textbox', { name: 'รหัสนักศึกษา' });
    const search = dialog.getByRole('button', { name: 'ค้นหารอบเรียน' });
    await opener.press('Enter');
    assert.equal(await input.evaluate(node => node === document.activeElement), true);
    const feedback = dialog.getByRole('status');
    await input.fill('QA-NO-ROUND');
    await input.press('Enter');
    await feedback.filter({ hasText: 'ไม่พบรอบเรียน' }).waitFor();
    const formFits = await dialog.evaluate(node => {
      const top = node.querySelector('header').getBoundingClientRect().bottom;
      const bottom = node.getBoundingClientRect().top + node.clientTop + node.clientHeight;
      return ['.round-status', 'input', '.resume-find'].every(selector => {
        const rect = node.querySelector(selector).getBoundingClientRect();
        return rect.top >= top && rect.bottom <= bottom;
      });
    });
    assert.ok(formFits, 'feedback, ID and retry must be fully visible together without scrolling');
    assert.equal(await input.evaluate(node => node === document.activeElement), true);
    assert.match(await input.getAttribute('aria-describedby'), /resume-feedback/);

    await input.fill('QA-RESUME');
    assert.equal(await feedback.innerText(), '');
    assert.equal(await input.getAttribute('aria-describedby'), 'resume-hint');
    // Simulate unavailable browser storage, then retry the same ID normally.
    await page.evaluate(() => {
      const original = IDBDatabase.prototype.transaction;
      IDBDatabase.prototype.transaction = function () {
        IDBDatabase.prototype.transaction = original;
        throw new Error('Storage unavailable for this test');
      };
    });
    await search.click();
    await feedback.filter({ hasText: 'เปิดแฟ้มไม่ได้' }).waitFor();
    assert.equal(await search.evaluate(node => node === document.activeElement), true);
    await search.press('Enter');
    const heading = dialog.getByRole('heading', { name: /พบ 8 รอบ/ });
    await heading.waitFor();
    assert.equal(await heading.evaluate(node => node === document.activeElement), true);
    assert.equal(await feedback.innerText(), '');
    const last = dialog.locator('.round-link').last();
    await last.focus();
    const metrics = await dialog.evaluate(node => ({
      scrolled: node.scrollTop,
      close: node.querySelector('.round-close').getBoundingClientRect().toJSON(),
      bounds: node.getBoundingClientRect().toJSON(),
    }));
    assert.ok(metrics.scrolled > 0, 'test must reach a scrolled result');
    assert.ok(metrics.close.top >= metrics.bounds.top && metrics.close.bottom <= metrics.bounds.bottom,
      JSON.stringify(metrics));
    await close.click();
    await dialog.waitFor({ state: 'hidden' });
    assert.equal(await opener.evaluate(node => node === document.activeElement), true);
    await opener.press('Enter');
    assert.equal(await input.inputValue(), '');
    assert.equal(await dialog.locator('.round-link').count(), 0);
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    assert.equal(await opener.evaluate(node => node === document.activeElement), true);
    assert.deepEqual(errors, []);
    await page.close();
    console.log(`PASS visible no-match feedback, storage retry, result focus and sticky close at ${viewport.width}×${viewport.height}`);
  }
} finally {
  await browser?.close();
  await server.close();
}
