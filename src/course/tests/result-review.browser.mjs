import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const server = await createServer({ server: { host: '127.0.0.1', port: 4251, hmr: false, watch: null } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.CARDIOSIM_BROWSER_BINARY });
  for (const viewport of [{ width: 360, height: 640 }, { width: 1280, height: 720 }]) {
    const page = await browser.newPage({ viewport, reducedMotion: 'reduce' });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(server.resolvedUrls.local[0]);
    await page.evaluate(async () => {
      const { activeKey, saveRound, start } = await import('/src/course/session.ts');
      const round = start({ studentId: 'QA-RESULTS', name: 'ผู้ทดสอบ' });
      round.step = 'results';
      for (const caseId of ['case-01', 'case-02']) {
        const first = caseId === 'case-01';
        round.telemetry.caseResults[caseId] = {
          caseId, completedAt: round.updated, scoreStatus: 'demo', findings: [],
          attempts: 7, durationMs: 7000, mistakes: Number(first), hints: Number(!first), demoScore: first ? 97 : 98,
          stages: Array.from({ length: 7 }, (_, i) => ({
            stage: i + 1, attempts: 1, durationMs: 1000, practice: [],
            mistakes: Number(first && i === 0), hints: Number(!first && i === 6),
            score: first && !i ? 97 : !first && i === 6 ? 98 : 100,
          })),
        };
      }
      await saveRound(round);
      sessionStorage.setItem(activeKey, round.id);
    });
    await page.reload();
    const recommendations = page.locator('.review-note');
    const journal = page.getByRole('group', { name: 'เปิดสมุดรายเคส' });
    const first = page.getByRole('region', { name: 'ด่านของเคส 1' });
    const second = page.getByRole('region', { name: 'ด่านของเคส 2' });
    await first.waitFor();
    assert.equal(await second.isVisible(), false);
    assert.equal(await recommendations.getByRole('button').count(), 2, 'one shortcut per case with missed stages');
    const shortcut = recommendations.getByRole('button', { name: /เคส 2.*จัดการภาวะฉุกเฉิน/ });
    if (viewport.width < 500) await shortcut.click();
    else await shortcut.press('Enter');
    await second.waitFor();
    const current = journal.getByRole('button', { name: /เคส 2/ });
    assert.equal(await current.getAttribute('aria-pressed'), 'true');
    assert.equal(await current.evaluate(node => node === document.activeElement), true);
    assert.equal(await second.locator('.stage-row').count(), 1);
    assert.match(await second.locator('.stage-row').innerText(), /7\. จัดการภาวะฉุกเฉิน/);
    assert.equal(await second.locator('.stage-row').evaluate(node => node.getBoundingClientRect().bottom <= innerHeight), true);
    await page.keyboard.press('Tab');
    const reset = second.getByRole('button', { name: 'ดูทุกด่าน' });
    assert.equal(await reset.evaluate(node => node === document.activeElement), true);
    await reset.press('Enter');
    assert.equal(await second.locator('.stage-row').count(), 7);
    await recommendations.getByRole('button', { name: /เคส 1.*ประเมินผู้ป่วย/ }).press('Space');
    await first.waitFor();
    assert.equal(await first.locator('.stage-row').count(), 1);
    assert.match(await first.locator('.stage-row').innerText(), /ตอบผิด 1/);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    // A clean single-case round must not get an empty recommendation or lose the optional case.
    await page.evaluate(async () => {
      const { activeKey, loadRound, saveRound } = await import('/src/course/session.ts');
      const round = await loadRound(sessionStorage.getItem(activeKey));
      const results = round.telemetry.caseResults;
      delete results['case-01'];
      Object.assign(results['case-02'], { hints: 0, demoScore: 100 });
      Object.assign(results['case-02'].stages[6], { hints: 0, score: 100 });
      await saveRound(round);
    });
    await page.reload();
    await second.waitFor();
    assert.equal(await recommendations.count(), 0);
    assert.equal(await second.locator('.stage-row').count(), 7);
    assert.equal(await page.getByRole('button', { name: /ลองเล่นเคส 1/ }).isEnabled(), true);
    assert.deepEqual(errors, []);
    await page.close();
    console.log(`PASS results review shortcuts, focus and filter at ${viewport.width}×${viewport.height}`);
  }
} finally {
  await browser?.close();
  await server.close();
}
