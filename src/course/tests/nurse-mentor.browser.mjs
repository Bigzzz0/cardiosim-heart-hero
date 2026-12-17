import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const server = await createServer({ server: { host: '127.0.0.1', port: 4264, hmr: false, watch: null } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.CARDIOSIM_BROWSER_BINARY });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(server.resolvedUrls.local[0]);
  // The artwork's final SVG joint is the nurse's free greeting hand.
  const hand = page.locator('.animated-nurse-svg > g:last-of-type');
  const pose = () => hand.getAttribute('transform');
  async function expectMoving() {
    const frame = await pose();
    await page.waitForFunction((frame) =>
      document.querySelector('.animated-nurse-svg > g:last-of-type')?.getAttribute('transform') !== frame, frame);
  }
  async function expectStill(message) {
    const frame = await pose();
    await page.waitForTimeout(200);
    assert.equal(await pose(), frame, message);
  }
  await hand.waitFor({ state: 'visible' });
  await expectMoving();
  // Chromium normally throttles hidden page rAF; keep this page active to verify the explicit pause.
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expectStill('a hidden tab must stop animating instead of depending on browser throttling');
  await page.evaluate(() => {
    delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expectMoving();

  async function angleRange(duration) {
    return hand.evaluate(async (joint, duration) => {
      const start = performance.now();
      let min = Infinity;
      let max = -Infinity;
      while (performance.now() - start < duration) {
        await new Promise(requestAnimationFrame);
        const angle = Number(joint.getAttribute('transform').match(/rotate\(([-.\d]+)/)?.[1]);
        if (Number.isFinite(angle)) {
          min = Math.min(min, angle);
          max = Math.max(max, angle);
        }
      }
      return max - min;
    }, duration);
  }
  const start = page.getByRole('button', { name: 'เริ่มเกม START' });
  await start.focus();
  const wave = await angleRange(1450);
  await page.waitForTimeout(700);
  const idle = await angleRange(700);
  assert.ok(wave > 9 && idle < wave / 2, `Greeting should be visible, then settle despite held focus: ${wave}° → ${idle}°`);
  await start.press('Enter');
  await page.getByRole('heading', { name: 'เข้าสู่บทเรียน' }).waitFor();
  await expectMoving();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.waitForFunction(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  await page.waitForTimeout(100);
  await expectStill('the registration mentor must become still immediately when the device preference changes');

  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.evaluate(async () => {
    const { activeKey, saveRound, start } = await import('/src/course/session.ts');
    const round = start({ studentId: 'QA-NURSE-MENTOR', name: 'นักศึกษาทดสอบ' });
    round.step = 'lessons';
    round.sent = { pre: round.created, before: round.created };
    await saveRound(round);
    sessionStorage.setItem(activeKey, round.id);
  });
  await page.reload();
  await page.locator('.hub-nurse-stage .animated-nurse-svg').waitFor();
  await expectMoving();
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForFunction(() => document.querySelector('.hub-nurse-stage').getBoundingClientRect().bottom < 0);
  await page.waitForTimeout(150);
  await expectStill('the mentor must not animate while scrolled away from view');
  const cases = page.getByRole('button', { name: 'เข้าสู่การเลือกสถานการณ์ (เลือกเคส)' });
  await cases.press('Enter');
  await page.locator('.scenario-nurse-stage .animated-nurse-svg').waitFor();
  await expectMoving();
  assert.deepEqual(errors, []);
  console.log('PASS mentor greeting, still mode and visibility on cover, sign-in, lessons and scenario chooser');

  for (const viewport of [{ width: 360, height: 640 }, { width: 768, height: 1024 }]) {
    const compact = await browser.newPage({ viewport, reducedMotion: 'reduce' });
    await compact.goto(server.resolvedUrls.local[0]);
    const compactHand = compact.locator('.cover-nurse-stage .animated-nurse-svg > g:last-of-type');
    await compactHand.waitFor({ state: 'visible', timeout: 7000 });
    const neutral = await compactHand.getAttribute('transform');
    await compact.waitForTimeout(200);
    assert.equal(await compactHand.getAttribute('transform'), neutral);
    await compact.emulateMedia({ reducedMotion: 'no-preference' });
    await compact.waitForFunction((neutral) =>
      document.querySelector('.cover-nurse-stage .animated-nurse-svg > g:last-of-type')?.getAttribute('transform') !== neutral,
    neutral, { timeout: 7000 });
    await compact.close();
    console.log(`PASS cover mentor still/animated at ${viewport.width}×${viewport.height}`);
  }
} finally {
  await browser?.close();
  await server.close();
}
