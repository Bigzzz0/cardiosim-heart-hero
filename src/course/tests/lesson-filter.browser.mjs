import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const server = await createServer({ server: { host: '127.0.0.1', port: 4252, hmr: false, watch: null } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.CARDIOSIM_BROWSER_BINARY });
  for (const viewport of [{ width: 360, height: 640 }, { width: 1280, height: 720 }]) {
    const page = await browser.newPage({ viewport, reducedMotion: 'reduce' });
    page.setDefaultTimeout(7000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(server.resolvedUrls.local[0]);
    await page.evaluate(async () => {
      const { activeKey, saveRound, start } = await import('/src/course/session.ts');
      const round = start({ studentId: 'QA-LESSON-FILTER', name: 'นักศึกษาทดสอบ' });
      round.step = 'lessons';
      await saveRound(round);
      sessionStorage.setItem(activeKey, round.id);
    });
    await page.reload();
    const index = page.getByRole('navigation', { name: 'หัวข้อใบความรู้' });
    const topic = id => index.locator(`[data-knowledge-topic="${id}"]`);
    const filter = page.locator('.knowledge-filter');
    const previous = page.getByRole('button', { name: /^หัวข้อก่อนหน้า/ });
    const next = page.getByRole('button', { name: /^หัวข้อถัดไป/ });
    const mark = page.getByRole('button', { name: 'บันทึกว่าอ่านหัวข้อนี้แล้ว' });
    const activate = async button => viewport.width < 500 ? button.click() : button.press('Enter');
    const lesson = () => page.locator('.knowledge-sheet').getAttribute('data-polished-lesson');
    const focused = () => page.waitForFunction(() => document.activeElement.id === 'knowledge-sheet-title');

    for (const id of [2, 4, 6]) {
      await activate(topic(id));
      await focused();
      await activate(mark);
    }
    await activate(topic(1));
    await focused();
    await activate(filter);
    assert.equal(await filter.getAttribute('aria-pressed'), 'true');
    assert.equal(await topic(2).count(), 0);
    assert.equal(await topic(4).count(), 0);
    assert.equal(await previous.isDisabled(), true);
    assert.match(await next.innerText(), /บทที่ 3/);

    await activate(next);
    await focused();
    assert.equal(await lesson(), '3', 'next should skip a reviewed lesson hidden by the filter');
    await activate(next);
    await focused();
    assert.equal(await lesson(), '5');
    assert.equal(await next.isDisabled(), true, 'last visible lesson must not move to hidden chapter 6');
    await activate(previous);
    await focused();
    assert.equal(await lesson(), '3', 'previous should also skip hidden lessons');
    await activate(mark);
    assert.equal(await topic(3).count(), 0);
    assert.equal(await lesson(), '3', 'marking a lesson must not dismiss it before the learner can undo');
    await activate(next);
    await focused();
    assert.equal(await lesson(), '5');
    await activate(previous);
    await focused();
    assert.equal(await lesson(), '1');
    assert.equal(await previous.isDisabled(), true);

    await activate(filter);
    assert.equal(await filter.getAttribute('aria-pressed'), 'false');
    assert.equal(await topic(2).isVisible(), true);
    await activate(next);
    await focused();
    assert.equal(await lesson(), '2', 'show all restores regular chapter order');
    await page.getByRole('status').getByText('✓ บันทึกแล้ว').waitFor();
    await page.reload();
    await index.waitFor();
    assert.equal(await lesson(), '2');
    assert.equal(await topic(2).getByText('ทบทวนแล้ว').isVisible(), true);
    assert.deepEqual(errors, []);
    await page.close();
    console.log(`PASS lesson filter, pagination, focus and reload at ${viewport.width}×${viewport.height}`);
  }
} finally {
  await browser?.close();
  await server.close();
}
