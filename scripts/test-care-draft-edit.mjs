// CARDIOSIM_CHROMIUM=/path/to/chromium node --import tsx scripts/test-care-draft-edit.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { CaseEngine } from '../src/game/core/CaseEngine.ts';
import { getGameCase } from '../src/game/cases/index.ts';
import { checkpointKey } from '../src/types/courseProgress.ts';

async function dragOutside(page, card, touch) {
  await card.scrollIntoViewIfNeeded();
  const bounds = await card.boundingBox();
  assert(bounds);
  const from = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
  assert(await card.evaluate((node, point) => node.contains(document.elementFromPoint(point.x, point.y)), from),
    'the outside drag starts on a real, visible card');
  // The care tray slides sideways on a phone, so its cards leave it upwards. The
  // emergency cards sit in a list that rolls up and down, so those leave sideways.
  const sideways = await card.evaluate(node => { const list = node.closest('.answer-options'); return list.scrollWidth > list.clientWidth + 4; });
  const to = touch && sideways ? { x: from.x, y: 70 } : { x: 6, y: from.y }; // Room/margin, never a pocket.
  assert(await page.evaluate(point => !document.elementFromPoint(point.x, point.y)?.closest('[data-answer-slot]'), to));
  const ghost = page.locator('.answer-ghost');
  if (!touch) {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 8 });
    await ghost.waitFor();
    await page.mouse.up();
    await ghost.waitFor({ state: 'detached' });
    return;
  }
  const session = await page.context().newCDPSession(page);
  try {
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
    for (let i = 1; i <= 8; i++) await session.send('Input.dispatchTouchEvent', {
      type: 'touchMove', touchPoints: [{ x: from.x + (to.x - from.x) * i / 8, y: from.y + (to.y - from.y) * i / 8 }],
    });
    await ghost.waitFor();
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await ghost.waitFor({ state: 'detached' });
  } finally {
    await session.detach();
  }
}

const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
let browser;
try {
  await server.listen();
  const address = server.httpServer?.address();
  assert(address && typeof address === 'object');
  browser = await chromium.launch({ args: ['--disable-webgl'],
    executablePath: process.env.CARDIOSIM_CHROMIUM || process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined });
  for (const [caseId, stage] of [['case-01', 'NURSING_INTERVENTION'], ['case-02', 'EMERGENCY_TREATMENT']]) {
    for (const touch of [false, true]) {
      const page = await browser.newPage({
        viewport: touch ? { width: 390, height: 844 } : { width: 1280, height: 800 },
        isMobile: touch, hasTouch: touch, reducedMotion: 'reduce',
      });
      page.setDefaultTimeout(12_000);
      await page.route('https://fonts.googleapis.com/**', route => route.abort());
      await page.route('https://fonts.gstatic.com/**', route => route.abort());
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      const game = new CaseEngine(getGameCase(caseId));
      game.mission.jumpTo(stage);
      const save = game.checkpoint();
      await page.addInitScript(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)),
        { key: checkpointKey(save.caseId), save });
      await page.goto(`http://127.0.0.1:${address.port}/game.html?case=${caseId}`, { waitUntil: 'domcontentloaded' });
      const activate = locator => touch ? locator.tap() : locator.click();
      await activate(page.locator('.saved-round-resume'));
      const main = page.locator(`main[data-mission="${stage}"]`);
      const cards = main.locator('[data-answer-option]');
      const pockets = main.locator('[data-answer-slot]');
      const firstPocket = pockets.first();
      const pressedPocket = firstPocket.and(page.locator('[aria-pressed=true]'));
      const replacement = cards.nth(1);
      const undo = main.locator('.pocket-undo');
      const draft = () => pockets.locator('.placed-slip').allTextContents();
      const count = await pockets.count();
      assert(count > 1);

      for (let index = 0; index < count; index++) await activate(cards.nth(index));
      const original = await draft();
      assert.equal(original.length, count);
      assert(await undo.isEnabled());

      await activate(replacement);
      await main.getByRole('status').filter({ hasText: 'เลือกช่องที่ต้องการแก้' }).waitFor();
      assert.deepEqual(await draft(), original, 'tapping without a target leaves every answer in place');
      assert(await undo.isEnabled(), 'a blocked action does not consume the previous Undo');
      if (process.env.CARDIOSIM_CARE_EDIT_SCREENSHOT && caseId === 'case-01' && !touch) {
        await page.screenshot({ path: process.env.CARDIOSIM_CARE_EDIT_SCREENSHOT });
      }

      if (touch) {
        await activate(firstPocket);
        await pressedPocket.waitFor();
        await activate(replacement);
      } else {
        await firstPocket.press('Enter');
        await cards.first().and(page.locator(':focus')).waitFor();
        await page.keyboard.press('ArrowDown');
        await replacement.and(page.locator(':focus')).waitFor();
        await page.keyboard.press('Enter');
      }
      const replaced = [original[1], ...original.slice(1)];
      assert.deepEqual(await draft(), replaced, 'choosing an explicit pocket replaces only that slot');

      await activate(firstPocket);
      await pressedPocket.waitFor();
      await activate(replacement);
      await pressedPocket.waitFor({ state: 'detached' });
      assert.deepEqual(await draft(), replaced);
      assert(await undo.isEnabled(), 'reapplying the same card keeps the real edit available for Undo');

      if (touch) await activate(undo);
      else await undo.press('Enter');
      assert.deepEqual(await draft(), original);
      if (!touch) await firstPocket.and(page.locator(':focus')).waitFor();
      assert(await undo.isDisabled());

      // Test the missed drag separately from native tap activation. Chromium
      // may suppress a compatibility click immediately after a raw touch drag.
      await activate(firstPocket);
      await pressedPocket.waitFor();
      await dragOutside(page, replacement, touch);
      assert.deepEqual(await draft(), original, 'a drop outside does not replace even a preselected pocket');
      await pressedPocket.waitFor();
      assert(await undo.isDisabled(), 'the rejected drag did not create an edit');
      assert.equal(await main.getAttribute('data-decision-confirmed'), 'false');
      assert.equal(await main.getAttribute('data-attempts'), '0');
      assert.equal(await main.getAttribute('data-mistakes'), '0');
      assert.deepEqual(errors, []);
      await page.close();
      console.log(`${caseId} ${stage}: explicit replacement, cancelled drop and Undo pass (${touch ? 'touch' : 'mouse/keyboard'}).`);
    }
  }
} finally {
  await browser?.close();
  await server.close();
}
