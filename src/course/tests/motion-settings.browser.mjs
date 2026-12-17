import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const server = await createServer({ server: { host: '127.0.0.1', port: 4263, hmr: false, watch: null } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.CARDIOSIM_BROWSER_BINARY });
  for (const viewport of [{ width: 1280, height: 720 }, { width: 768, height: 1024 }, { width: 360, height: 640 }]) {
    const page = await browser.newPage({ viewport });
    page.setDefaultTimeout(7000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(server.resolvedUrls.local[0]);
    await page.evaluate(async () => {
      const { activeKey, saveRound, start } = await import('/src/course/session.ts');
      const round = start({ studentId: 'QA-MOTION-SETTINGS', name: 'นักศึกษาทดสอบ' });
      round.step = 'lessons';
      round.reviewed = [2];
      await saveRound(round);
      sessionStorage.setItem(activeKey, round.id);
    });
    await page.reload();
    const stage = page.locator('main[data-course="lessons"]');
    const filter = page.locator('.knowledge-filter');
    const example = page.getByRole('group', { name: 'เลือกตัวอย่าง' }).getByRole('button', { name: 'ปอด', exact: true });
    const opener = page.getByRole('button', { name: 'ตั้งค่า', exact: true });
    const settings = page.getByRole('dialog', { name: 'ตั้งค่าเกม' });
    const reduced = settings.getByRole('checkbox', { name: 'ลดการเคลื่อนไหว' });

    await filter.press('Enter');
    await example.press('Enter');
    const originalStage = await stage.elementHandle();
    const optionalTopic = page.locator('[data-knowledge-topic="2"]');
    assert.equal(await optionalTopic.count(), 0);
    assert.equal(await example.getAttribute('aria-pressed'), 'true');

    await opener.press('Enter');
    await reduced.press('Space');
    await page.waitForFunction(() => document.documentElement.classList.contains('course-reduced'));
    assert.equal(await originalStage.evaluate(node => node === document.querySelector('main')), true,
      'switching motion must not replace the active course stage');
    assert.equal(await example.getAttribute('aria-pressed'), 'true');
    assert.equal(await filter.getAttribute('aria-pressed'), 'true');
    assert.equal(await optionalTopic.count(), 0);
    await page.waitForFunction(() =>
      document.querySelector('.hub-vn-typed').textContent === document.querySelector('.hub-vn-ghost').textContent);
    assert.equal(await page.locator('.hub-vn-typed .hub-vn-cursor').count(), 0);
    assert.equal(await stage.evaluate(node => getComputedStyle(node).animationName), 'none');
    await settings.getByRole('button', { name: 'ปิดการตั้งค่า' }).press('Enter');
    assert.equal(await opener.evaluate(node => node === document.activeElement), true);

    await opener.press('Enter');
    await reduced.press('Space');
    await page.waitForFunction(() => !document.documentElement.classList.contains('course-reduced'));
    assert.equal(await originalStage.evaluate(node => node.isConnected), true);
    assert.equal(await example.getAttribute('aria-pressed'), 'true');
    assert.equal(await filter.getAttribute('aria-pressed'), 'true');
    await page.keyboard.press('Escape');
    assert.equal(await opener.evaluate(node => node === document.activeElement), true);
    assert.deepEqual(errors, []);
    await page.close();
    console.log(`PASS live motion settings preserve lesson state at ${viewport.width}×${viewport.height}`);
  }
} finally {
  await browser?.close();
  await server.close();
}
