import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const cacheDir = await mkdtemp(join(tmpdir(), 'cardiosim-quiz-image-anchor-'));
const server = await createServer({ cacheDir, server: { host: '127.0.0.1', port: 4298, hmr: false, watch: null } });
const profiles = [
  { width: 390, height: 640, reducedMotion: 'reduce', touch: false },
  { width: 844, height: 320, reducedMotion: 'no-preference', touch: true },
  { width: 1280, height: 720, reducedMotion: 'no-preference', touch: false },
];
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.CARDIOSIM_BROWSER_BINARY });
  for (const { width, height, reducedMotion, touch } of profiles) {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion, hasTouch: touch });
    page.setDefaultTimeout(10000);
    await page.goto(server.resolvedUrls.local[0]);
    await page.evaluate(async () => {
      const { activeKey, saveRound, start } = await import('/src/course/session.ts');
      const round = start({ studentId: 'QA-IMAGE-ANCHOR', name: 'นักศึกษาทดสอบ' });
      round.cursor = 6;
      await saveRound(round);
      sessionStorage.setItem(activeKey, round.id);
    });
    await page.reload();
    const activate = button => touch ? button.tap() : button.press('Enter');
    const question = page.locator('[data-form-item="7"]');
    const opener = question.getByRole('button', { name: 'ขยายภาพเพื่อเปรียบเทียบ', exact: true });
    await activate(opener);
    const dialog = page.getByRole('dialog', { name: 'ภาพประกอบคำถาม' });
    const plus = dialog.getByRole('button', { name: 'ขยายภาพ', exact: true });
    const minus = dialog.getByRole('button', { name: 'ย่อภาพ', exact: true });
    const fit = dialog.getByRole('button', { name: 'ปรับให้พอดีจอ' });
    const pane = dialog.getByRole('region', { name: 'เลื่อนดูรายละเอียดภาพ' });
    await pane.locator('img').evaluateAll(images => Promise.all(images.map(image => image.decode())));

    const center = () => pane.evaluate(view => ({
      w: view.scrollWidth,
      h: view.scrollHeight,
      x: (view.scrollLeft + view.clientWidth / 2) / view.scrollWidth,
      y: (view.scrollTop + view.clientHeight / 2) / view.scrollHeight,
    }));
    const assertClose = (actual, expected) => {
      assert.ok(Math.abs(actual.x - expected.x) <= 0.012 && Math.abs(actual.y - expected.y) <= 0.012,
        `Zoom changed the inspected location: ${JSON.stringify({ expected, actual })}`);
    };
    await activate(plus);
    await activate(plus);
    await pane.evaluate(view => {
      view.scrollTo((view.scrollWidth - view.clientWidth) * .65, (view.scrollHeight - view.clientHeight) * .58);
    });
    const original = await center();
    await activate(plus);
    const larger = await center();
    assert.ok(larger.w > original.w && larger.h > original.h);
    assertClose(larger, original);
    await activate(plus);
    assertClose(await center(), original);
    assert.equal(await plus.isDisabled(), true);
    if (!touch) assert.equal(await pane.evaluate(node => document.activeElement === node), true,
      'the existing keyboard handoff to the zoomed image must still work');
    await activate(minus);
    await activate(minus);
    assertClose(await center(), original);
    await activate(fit);
    await dialog.getByRole('status').getByText('ขนาดภาพ 100%').waitFor({ state: 'attached' });
    assert.equal(await pane.evaluate(view => view.scrollLeft === 0 && view.scrollTop === 0), true,
      'Fit resets the position as well as the zoom');
    assert.equal(await page.locator('.quiz-choice[aria-pressed="true"]').count(), 0);
    await page.close();
    console.log(`PASS quiz image zoom preserves the selected area at ${width}×${height} (${touch ? 'touch' : 'keyboard'})`);
  }
} finally {
  await browser?.close();
  await server.close();
}
