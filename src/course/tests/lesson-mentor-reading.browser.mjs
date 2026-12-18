import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.CARDIOSIM_BROWSER_BINARY });
  for (const [viewport, reducedMotion] of [
    [{ width: 1280, height: 720 }, 'no-preference'],
    [{ width: 390, height: 844 }, 'reduce'],
  ]) {
    const page = await browser.newPage({ viewport, reducedMotion });
    page.setDefaultTimeout(9000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(server.resolvedUrls.local[0]);
    await page.evaluate(async () => {
      const { activeKey, saveRound, start } = await import('/src/course/session.ts');
      const round = start({ studentId: 'QA-LESSON-READING', name: 'นักศึกษาทดสอบ' });
      round.step = 'lessons';
      await saveRound(round);
      sessionStorage.setItem(activeKey, round.id);
    });
    await page.reload();
    const hub = page.getByRole('region', { name: 'คลังความรู้ประจำวอร์ด' });
    const sheet = page.locator('#knowledge-sheet');
    const title = sheet.locator('h3');
    const visualCopy = hub.locator('.hub-vn-ghost');
    async function checkTip() {
      const expected = (await visualCopy.textContent()).trim();
      assert.ok(expected.length > 20);
      const snapshot = await hub.ariaSnapshot();
      assert.equal(snapshot.split(expected).length - 1, 1, 'expose the complete mentor line once, not animation frames');
      const note = sheet.getByRole('note', { name: 'คำแนะนำจากพี่พยาบาล' });
      assert.equal(await note.innerText(), expected);
      assert.ok(await note.evaluate(node => Boolean(document.querySelector('#knowledge-sheet-title')
        .compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING)));
      assert.equal(await note.evaluate(node => node.closest('[aria-live], [role="status"], [role="alert"]') !== null), false,
        'navigating notes must not interrupt the learner through a live announcement');
      return expected;
    }

    const lines = new Set();
    for (let id = 1; id <= 6; id++) {
      await hub.locator(`[data-knowledge-topic="${id}"]`).press('Enter');
      await page.waitForFunction(() => document.activeElement?.id === 'knowledge-sheet-title');
      lines.add(await checkTip());
      assert.ok(await title.evaluate(node => node === document.activeElement));
      await sheet.getByRole('button', { name: 'บันทึกว่าอ่านหัวข้อนี้แล้ว' }).press('Enter');
    }
    const ready = await checkTip();
    assert.equal(lines.size, 6);
    assert.ok(!lines.has(ready) && ready.includes('ครบทั้ง 6 บท'));
    assert.deepEqual(errors, []);
    await page.close();
    console.log(`PASS all six lesson tips and completion in Chromium's accessibility tree at ${viewport.width}×${viewport.height} (${reducedMotion})`);
  }
} finally {
  await browser?.close();
  await server.close();
}
