// CARDIOSIM_CHROMIUM=/path/to/chromium node scripts/test-interview-camera.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
let browser;
try {
  await server.listen();
  const address = server.httpServer.address();
  browser = await chromium.launch({
    args: ['--disable-webgl'],
    executablePath: process.env.CARDIOSIM_CHROMIUM || process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
  });
  for (const [caseId, width, height, mobile, reducedMotion, rotate = false] of [
    ['case-02', 480, 280, true, 'reduce'],
    ['case-01', 480, 280, true, 'no-preference', true],
    ['case-02', 568, 320, true, 'reduce'],
    ['case-02', 667, 375, true, 'no-preference'],
    ['case-01', 568, 320, true, 'no-preference'],
    ['case-01', 667, 375, true, 'reduce', true],
    ['case-02', 844, 390, true, 'reduce'],
    ['case-02', 390, 844, true, 'reduce'],
    ['case-01', 1280, 800, false, 'no-preference'],
  ]) {
    const page = await browser.newPage({
      viewport: rotate ? { width: 390, height: 844 } : { width, height },
      isMobile: mobile, hasTouch: mobile, reducedMotion,
    });
    page.setDefaultTimeout(8_000);
    const activate = control => mobile ? control.tap() : control.click();
    await page.goto(`http://127.0.0.1:${address.port}/game.html?case=${caseId}`);
    await activate(page.locator('.mode-briefing .full-primary'));
    const bedside = page.locator('main[data-mission=PATIENT_INFORMATION]');
    const interview = bedside.locator('[data-tool-id=interview]');
    await activate(interview);
    if (rotate) await page.setViewportSize({ width, height });
    const head = bedside.locator('[data-patient-hotspot=head]');
    await head.waitFor();
    const canvas = bedside.locator('.phaser-host canvas');
    await canvas.waitFor();
    const readTargets = () => head.evaluate(button => {
      const rect = button.getBoundingClientRect();
      const canvas = button.closest('.room-stage').querySelector('.phaser-host canvas');
      const map = JSON.parse(button.closest('.room-stage').dataset.worldView);
      const anatomy = JSON.parse(button.closest('main').dataset.patientTargets).find(target => target.id === 'head');
      const canvasRect = canvas.getBoundingClientRect();
      const x = rect.x + rect.width / 2;
      const y = rect.y + rect.height / 2;
      const hit = document.elementFromPoint(x, y);
      return {
        realCanvas: canvas.width === Math.floor(canvasRect.width) && canvas.height === Math.floor(canvasRect.height),
        mapped: Math.abs(x - (canvasRect.x + (anatomy.x - map.x) * canvasRect.width / map.width)) <= 1 &&
          Math.abs(y - (canvasRect.y + (anatomy.y - map.y) * canvasRect.height / map.height)) <= 1,
        reachable: [-15, 0, 15].every(dy => [-15, 0, 15].every(dx =>
          button.contains(document.elementFromPoint(x + dx, y + dy)))),
        center: [x, y],
        canvasOffset: [canvasRect.x, canvasRect.y],
        top: hit?.className,
      };
    });
    async function assertReachable(label) {
      const deadline = Date.now() + 2_000;
      let state;
      // A CSS resize lands before Phaser's new render buffer and DOM map.
      do {
        state = await readTargets();
        if (state.realCanvas && state.mapped && state.reachable) return;
        await page.evaluate(() => new Promise(requestAnimationFrame));
      } while (Date.now() < deadline);
      const scrolled = await bedside.evaluate(room => [room, ...room.querySelectorAll('.simulation, .room-stage'), room.closest('.app-shell')]
        .map(layer => [layer.className, layer.scrollLeft, layer.scrollTop]));
      assert.fail(`${label}: ${JSON.stringify({ ...state, scrolled })}`);
    }
    if (caseId === 'case-02' && width === 480 && process.env.CARDIOSIM_CAMERA_SHOT) {
      await page.screenshot({ path: process.env.CARDIOSIM_CAMERA_SHOT });
    }
    const label = `${caseId} ${width}×${height}`;
    await assertReachable(label);
    const monitor = bedside.getByRole('button', { name: 'ขยายดูหน้าจอมอนิเตอร์' });
    if (width === 480) {
      const metrics = await bedside.locator('.monitor-screen').evaluate(screen => {
        const bounds = screen.getBoundingClientRect();
        return [...screen.querySelectorAll('.vital-large b, .vital-small b')].map(number => {
          const rect = number.getBoundingClientRect();
          return number.textContent.trim() && rect.width > 0 && rect.height >= 12 &&
            rect.left >= bounds.left && rect.right <= bounds.right &&
            rect.top >= bounds.top && rect.bottom <= bounds.bottom;
        });
      });
      assert.deepEqual(metrics, [true, true, true, true], `${label}: all four vitals fit in the compact monitor`);
      const trayControls = await bedside.locator('.toolbar button').evaluateAll(controls => controls.map(control => {
        const rect = control.getBoundingClientRect();
        return control.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
      }));
      assert(trayControls.length >= 3 && trayControls.every(Boolean), `${label}: tray shortcuts remain tappable`);
    }
    await activate(monitor);
    await activate(bedside.getByRole('button', { name: 'ย่อหน้าจอมอนิเตอร์' }));
    await bedside.locator('.monitor:not(.is-extended)').waitFor();
    await assertReachable(`${label} after monitor`);

    await activate(head);
    const sheet = bedside.locator('.interview-sheet');
    await sheet.waitFor();
    await activate(sheet.locator('[data-question]').first());
    assert.equal(await sheet.locator('[data-question]').first().getAttribute('aria-pressed'), 'true');
    assert.equal(await bedside.getAttribute('data-mistakes'), '0');
    console.log(`${label}: monitor and actual ${mobile ? 'touch' : 'mouse'} on the Phaser-mapped head remain usable`);
    await page.close();
  }
} finally {
  await browser?.close();
  await server.close();
}
