import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.CARDIOSIM_BROWSER_BINARY });
  for (const viewport of [
    { width: 568, height: 320 }, { width: 390, height: 844 },
    { width: 768, height: 1024 }, { width: 1280, height: 720 },
  ]) {
    const touch = viewport.width <= 768;
    const page = await browser.newPage({ viewport, hasTouch: touch, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(server.resolvedUrls.local[0]);
    for (const [step, position] of [['survey', 8], ['pre', 1]]) {
      await page.evaluate(async step => {
        const { start, saveRound, activeKey } = await import('/src/course/session.ts');
        const round = start({ studentId: 'QA-JOURNEY', name: 'ผู้ทดสอบ' });
        round.step = step;
        await saveRound(round);
        sessionStorage.setItem(activeKey, round.id);
      }, step);
      await page.reload();
      const opener = page.getByRole('button', { name: new RegExp('ดูเส้นทางการเรียน · ขั้นที่ ' + position + ' จาก 9') });
      const guide = page.getByRole('dialog', { name: 'เส้นทางการเรียน' });
      const close = guide.getByRole('button', { name: 'ปิดเส้นทางการเรียน' });
      for (let open = 0; open < 2; open++) {
        if (touch) await opener.tap(); else await opener.press('Enter');
        await guide.waitFor();
        const current = guide.locator('li[aria-current="step"]');
        assert.match(await current.innerText(), new RegExp(position + '\\..*ตอนนี้', 's'));
        const metrics = await current.evaluate(row => {
          const dlg = row.closest('dialog');
          const bounds = dlg.getBoundingClientRect();
          return {
            headerBottom: dlg.querySelector('header').getBoundingClientRect().bottom,
            rowTop: row.getBoundingClientRect().top, rowBottom: row.getBoundingClientRect().bottom,
            panelBottom: Math.min(bounds.bottom, innerHeight),
          };
        });
        if (!open && step === 'survey' && viewport.width === 568 && process.env.CARDIOSIM_JOURNEY_SCREENSHOT) {
          await page.screenshot({ path: process.env.CARDIOSIM_JOURNEY_SCREENSHOT });
        }
        assert.ok(metrics.rowTop >= metrics.headerBottom - 1 && metrics.rowBottom <= metrics.panelBottom + 1,
          step + ' must open with current row visible below header: ' + JSON.stringify(metrics));
        assert.equal(await close.evaluate(node => node === document.activeElement), true);
        // Scroll to the opposite end, close, then reopen: stale scroll must not hide the current stage.
        await guide.locator('li').nth(position === 1 ? 8 : 0).scrollIntoViewIfNeeded();
        if (touch) await close.tap(); else await page.keyboard.press('Escape');
        await guide.waitFor({ state: 'hidden' });
        assert.equal(await opener.evaluate(node => node === document.activeElement), true);
        assert.equal(await page.locator('main').getAttribute('data-course'), step);
      }
    }
    assert.deepEqual(errors, []);
    await page.close();
    console.log('PASS current course step on open and reopen at ' + viewport.width + '×' + viewport.height);
  }
} finally {
  await browser?.close();
  await server.close();
}
