import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const cacheDir = await mkdtemp(join(tmpdir(), 'cardiosim-confidence-'));
const server = await createServer({ cacheDir, server: { host: '127.0.0.1', port: 4286, hmr: false, watch: null } });
const profiles = [
  { width: 360, height: 640, reducedMotion: 'reduce' },
  { width: 844, height: 320, reducedMotion: 'no-preference' },
  { width: 768, height: 1024, reducedMotion: 'no-preference' },
  { width: 1280, height: 720, reducedMotion: 'no-preference' },
];
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.CARDIOSIM_BROWSER_BINARY });
  for (const { width, height, reducedMotion } of profiles) {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(server.resolvedUrls.local[0]);
    await page.evaluate(async () => {
      const { activeKey, saveRound, start } = await import('/src/course/session.ts');
      const round = start({ studentId: 'QA-CONFIDENCE-GRID', name: 'นักศึกษาทดสอบ' });
      round.step = 'before';
      round.sent = { pre: round.created };
      await saveRound(round);
      sessionStorage.setItem(activeKey, round.id);
    });
    await page.reload();
    const scale = page.getByRole('toolbar', { name: 'ระดับความมั่นใจ 0 ถึง 10' }).first();
    const rating = number => scale.getByRole('button', { name: String(number), exact: true });
    const focused = () => scale.evaluate(node => {
      if (!node.contains(document.activeElement)) return -1;
      return Number(document.activeElement.textContent);
    });
    await rating(1).focus();
    const layout = await scale.getByRole('button').evaluateAll(buttons => buttons.map(button => ({
      top: button.offsetTop, x: button.offsetLeft + button.offsetWidth / 2,
    })));
    const rows = [...new Set(layout.map(cell => cell.top))].sort((a, b) => a - b);
    if (width === 360) assert.ok(rows.length > 1, 'compact viewport must exercise a wrapped scale');
    const start = layout[1];
    const below = rows[rows.indexOf(start.top) + 1];
    await page.keyboard.press('ArrowDown');
    if (below != null) {
      const target = await focused();
      assert.notEqual(target, -1);
      assert.equal(layout[target].top, below, 'down must reach the immediately following visible row');
      const distance = Math.abs(layout[target].x - start.x);
      assert.ok(layout.filter(cell => cell.top === below).every(cell => Math.abs(cell.x - start.x) >= distance),
        'down must choose the closest column in the adjacent row');
      await page.keyboard.press('ArrowUp');
      assert.equal(await focused(), 1, 'up must reach the original column');
    } else {
      assert.equal(await focused(), 1, 'single-row desktop scale must not move focus on Down');
    }
    assert.equal(await scale.locator('[aria-pressed="true"]').count(), 0, 'navigation must not choose a rating');
    await page.keyboard.press('End');
    assert.equal(await focused(), 10);
    await page.keyboard.press('ArrowLeft');
    assert.equal(await focused(), 9);
    await page.keyboard.press('Home');
    assert.equal(await focused(), 0);
    await page.keyboard.press('Enter');
    assert.equal(await rating(0).getAttribute('aria-pressed'), 'true');
    await page.keyboard.press('ArrowRight');
    assert.equal(await focused(), 1);
    assert.equal(await rating(0).getAttribute('aria-pressed'), 'true', 'moving off 0 must preserve the chosen value');
    await page.waitForFunction(async () => {
      const { activeKey, loadRound } = await import('/src/course/session.ts');
      return (await loadRound(sessionStorage.getItem(activeKey)))?.telemetry.confidenceBefore[1] === 0;
    });
    await page.reload();
    assert.equal(await rating(0).getAttribute('aria-pressed'), 'true');
    assert.equal(await rating(0).getAttribute('tabindex'), '0');
    assert.deepEqual(errors, []);
    await page.close();
    console.log(`PASS confidence navigation and deliberate zero answer at ${width}×${height}`);
  }
} finally {
  await browser?.close();
  await server.close();
}
