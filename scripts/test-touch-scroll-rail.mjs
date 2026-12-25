// Reflex p.2: iPad lists need a scrollbar that stays visible and can be dragged by finger.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { CaseEngine } from '../src/game/core/CaseEngine.ts';
import { getGameCase } from '../src/game/cases/index.ts';
import { checkpointKey } from '../src/types/courseProgress.ts';

const server = await createServer({ server: { host: '127.0.0.1', port: 0, watch: null, hmr: false } });
let browser;
try {
  await server.listen();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await chromium.launch({ args: ['--disable-webgl'], executablePath: process.env.CARDIOSIM_CHROMIUM || undefined });
  for (const [mission, width, height, touch, lists] of [
    ['DIAGNOSIS', 1024, 768, true, ['.in-room-decision-surface']],
    ['DIAGNOSIS', 390, 844, true, ['.answer-slots', '.answer-options']],
    ['IO_BALANCE', 768, 1024, true, ['.in-room-activity-surface']],
    ['DIAGNOSIS', 1366, 768, false, []],
  ]) {
    const engine = new CaseEngine(getGameCase('case-01'));
    assert(engine.mission.jumpTo(mission));
    const save = engine.checkpoint(), key = checkpointKey(save.caseId);
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, reducedMotion: 'reduce' });
    const page = await context.newPage();
    page.setDefaultTimeout(12_000);
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, route => route.abort());
    await page.addInitScript(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)), { key, save });
    await page.goto(`${origin}/game.html?case=case-01`);
    await page.locator('.saved-round-resume').press('Enter');
    await page.locator(`main[data-mission=${mission}] .mission-panel`).waitFor();
    const rails = page.locator('.touch-scroll-rail');
    if (!touch) {
      await page.waitForTimeout(300);
      assert.equal(await rails.count(), 0, 'mouse-only computers keep their native scrollbar');
    } else {
      await rails.first().waitFor();
      assert.equal(await rails.count(), lists.length);
      const cdp = await context.newCDPSession(page);
      const send = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
      for (const [index, selector] of lists.entries()) {
        const list = page.locator(`.mission-panel ${selector}`);
        const read = () => list.evaluate(el => ({ top: el.scrollTop, max: el.scrollHeight - el.clientHeight }));
        const rail = await rails.nth(index).boundingBox(), thumb = await rails.nth(index).locator('i').boundingBox();
        assert(rail.width >= 24 && thumb.height >= 44, 'the rail is wide enough for a finger');
        assert((await read()).max > 4 && (await read()).top === 0);
        const x = rail.x + rail.width / 2, y = thumb.y + thumb.height / 2;
        await send('touchStart', [{ x, y }]);
        for (let step = 1; step <= 6; step++) await send('touchMove', [{ x, y: y + (rail.height - thumb.height) * step / 6 }]);
        await send('touchEnd', []);
        const end = await read();
        assert(Math.abs(end.top - end.max) < 2, `${selector}: dragging the thumb to the end reaches the last row (${JSON.stringify(end)})`);
        const moved = await rails.nth(index).locator('i').boundingBox();
        assert(Math.abs(moved.y + moved.height - rail.y - rail.height) < 2, 'the thumb follows the list');
        await send('touchStart', [{ x, y: rail.y + 4 }]); await send('touchEnd', []);
        assert((await read()).top < 2, 'tapping the top of the rail returns to the first row');
      }
      assert.equal(await page.locator('.answer-slot.filled, .answer-ghost, .io-item-token.placed').count(), 0, 'scrolling never picks up a card');
      const cards = page.locator('[data-answer-option], [data-activity-item]');
      assert.deepEqual([...new Set(await cards.evaluateAll(items => items.map(item => getComputedStyle(item).touchAction)))], ['none'],
        'the browser must not take a card drag for a scroll');
      if (mission === 'DIAGNOSIS') {
        const list = page.locator(`.mission-panel ${lists.at(-1)}`), card = page.locator('[data-answer-option=diagnosis-output]');
        const middle = async item => { const box = await item.boundingBox(); return { x: box.x + box.width / 2, y: box.y + box.height / 2 }; };
        const swipe = async (from, to) => {
          await send('touchStart', [from]);
          for (let step = 1; step <= 10; step++) await send('touchMove', [{ x: from.x + (to.x - from.x) * step / 10, y: from.y + (to.y - from.y) * step / 10 }]);
          await send('touchEnd', []);
        };
        const start = await middle(card);
        await swipe(start, { x: start.x + 6, y: start.y - 120 });
        assert(await list.evaluate(el => el.scrollTop) > 80, 'swiping up on a card scrolls its list');
        assert.equal(await page.locator('.answer-slot.filled').count(), 0, 'a swipe does not place the card');
        await list.evaluate(el => { el.scrollTop = 0; });
        const slot = page.locator('[data-answer-slot=diagnosis-1]');
        await card.scrollIntoViewIfNeeded(); await slot.scrollIntoViewIfNeeded();
        const from = await middle(card), to = await middle(slot);
        assert(from.y - to.y > Math.abs(from.x - to.x) || width > 760, 'on a phone this drag goes up more than sideways');
        await swipe(from, to);
        await page.locator('[data-answer-slot=diagnosis-1].filled').waitFor();
      }
      assert.equal(await page.locator('main').getAttribute('data-mistakes'), '0');
    }
    assert.deepEqual(errors, []);
    await context.close();
    console.log(`PASS ${mission} ${width}x${height}: ${touch ? `${lists.length} visible rail(s), finger drag and tap; cards drag without scrolling` : 'native scrollbar only'}`);
  }
} finally {
  await browser?.close();
  await server.close();
}
