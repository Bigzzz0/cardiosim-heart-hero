// The bending characters: they move, stop when asked, and give way to the layered art.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const server = await createServer({ server: { host: '127.0.0.1', port: 4265, hmr: false, watch: null } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.CARDIOSIM_BROWSER_BINARY,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  // Machines without a graphics chip keep the layered art; ask for the mesh on purpose.
  await context.addInitScript(() => localStorage.setItem('cardiosim.mesh', 'force'));
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const picture = selector => page.locator(selector).evaluate(canvas => canvas.toDataURL());
  const moves = async selector => {
    const first = await picture(selector);
    await page.waitForFunction(({ selector, first }) => document.querySelector(selector)?.toDataURL() !== first, { selector, first });
  };

  await page.goto(server.resolvedUrls.local[0]);
  const cover = '.cover-nurse-stage .mesh-figure';
  await page.locator(cover).waitFor();
  await moves(cover);
  const [box, frame] = await Promise.all([cover, '.cover-nurse-stage .animated-nurse-svg'].map(item => page.locator(item).boundingBox()));
  assert.ok(Math.abs(box.y + box.height - frame.y - frame.height) < 2, 'she stands on the same line as the layered art');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.locator('.cover-nurse-stage .animated-nurse-svg image').first().waitFor({ state: 'attached' });
  assert.equal(await page.locator(cover).count(), 0, 'reduced motion returns to the still, layered art');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.locator(cover).waitFor();
  console.log('PASS cover nurse bends, keeps her place, and respects reduced motion');

  for (const id of ['case-01', 'case-02']) {
    await page.goto(new URL('/game.html?case=' + id, server.resolvedUrls.local[0]).href);
    await page.locator('#root:not([inert]) .mission-panel .full-primary').click();
    const nurse = '.nurse2-stage-host.is-room .mesh-figure';
    await page.locator(nurse).waitFor();
    await moves(nurse);
    await page.getByRole('button', { name: 'พักเกม', exact: true }).click();
    await page.locator('.nurse2-stage-host .nurse2-rig[data-still=true]').waitFor({ state: 'attached' });
    await page.waitForTimeout(100);
    const held = await picture(nurse);
    await page.waitForTimeout(300);
    assert.equal(await picture(nurse), held, 'a paused game holds her still');
    console.log('PASS ' + id + ': room nurse bends and stops with the game');
  }
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await server.close();
}
