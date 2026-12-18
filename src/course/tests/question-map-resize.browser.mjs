import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const cacheDir = await mkdtemp(join(tmpdir(), 'cardiosim-question-map-'));
const server = await createServer({ cacheDir, server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
const wide = { width: 1024, height: 768 };
const compact = { width: 390, height: 844 };
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.CARDIOSIM_BROWSER_BINARY });
  const page = await browser.newPage({ viewport: wide, reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(server.resolvedUrls.local[0]);
  await page.locator('.illustrated-cover-start .illustrated-button').click();
  await page.locator('#entry-student-id').fill('QA-MAP-ROTATE');
  await page.locator('.illustrated-login-form input').nth(1).fill('นักศึกษาทดสอบ');
  await page.locator('.illustrated-login-submit').click();
  const tile = n => page.locator(`[data-question-tile="${n}"]`);
  const map = page.locator('.question-map');
  const focused = node => node.evaluate(el => el === document.activeElement);
  const settle = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const resize = async size => { await page.setViewportSize(size); await settle(); };
  const question = page.locator('.page-turn');
  await question.waitFor();
  // A learner can browse the index without opening another question or answering it.
  await tile(1).focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  assert.ok(await focused(tile(3)));
  await resize(compact);
  assert.ok(await tile(3).isVisible() && await focused(tile(3)), 'focused tile must survive a wide-to-compact redraw');
  assert.equal(await map.getAttribute('aria-expanded'), 'true');
  assert.equal(await tile(1).getAttribute('aria-current'), 'step');
  if (process.env.CARDIOSIM_MAP_SCREENSHOT) {
    await tile(3).scrollIntoViewIfNeeded();
    await page.screenshot({ path: process.env.CARDIOSIM_MAP_SCREENSHOT });
  }
  await page.keyboard.press('Escape');
  assert.ok(await focused(map) && !(await tile(3).isVisible()));
  await resize(wide);
  assert.ok(!(await map.isVisible()) && await focused(tile(1)), 'wide index must receive focus from the retiring disclosure');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  assert.equal(await tile(2).getAttribute('aria-current'), 'step');
  assert.ok(await focused(question));
  await page.locator('.quiz-choice').first().focus();
  await resize(compact);
  assert.equal(await map.getAttribute('aria-expanded'), 'false', 'map should not open when focus was outside it');
  assert.ok(await focused(page.locator('.quiz-choice').first()));
  assert.equal(await page.locator('.quiz-choice[aria-pressed=true]').count(), 0);
  assert.deepEqual(errors, []);
  console.log('PASS quiz map retains focus across both breakpoints without selecting a question or answer');
} finally {
  await browser?.close();
  await server.close();
}
