// CARDIOSIM_CHROMIUM=/path/to/chromium node --import tsx scripts/test-io-compact-sorting.mjs
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { CaseEngine } from '../src/game/core/CaseEngine.ts';
import { getGameCase } from '../src/game/cases/index.ts';
import { checkpointKey } from '../src/types/courseProgress.ts';

const cacheDir = await mkdtemp(join(tmpdir(), 'cardiosim-io-compact-'));
let browser;
let server;

async function pointAt(locator) {
  return locator.evaluate(button => {
    const rect = button.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const hit = document.elementFromPoint(x, y);
    if (rect.width < 44 || rect.height < 44 || !button.contains(hit)) {
      throw new Error(`Not tappable at ${innerWidth}×${innerHeight}: ${button.textContent} ${JSON.stringify(rect.toJSON())}`);
    }
    return { x, y };
  });
}

async function tapAt(page, locator) {
  const { x, y } = await pointAt(locator);
  await page.touchscreen.tap(x, y);
}

async function dragAt(page, source, recipient) {
  const from = await pointAt(source);
  const to = await pointAt(recipient);
  const session = await page.context().newCDPSession(page);
  try {
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
    for (let step = 1; step <= 8; step++) {
      await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [
        { x: from.x + (to.x - from.x) * step / 8, y: from.y + (to.y - from.y) * step / 8 },
      ] });
    }
    await page.locator('.station-ghost').waitFor();
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.locator('.station-ghost').waitFor({ state: 'detached' });
  } finally {
    await session.detach();
  }
}

try {
  server = await createServer({ cacheDir, server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
  await server.listen();
  const address = server.httpServer?.address();
  assert(address && typeof address === 'object');
  browser = await chromium.launch({ args: ['--disable-webgl'],
    executablePath: process.env.CARDIOSIM_CHROMIUM || process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined });
  for (const [id, width, height, drag] of [
    ['case-01', 480, 270, false], ['case-02', 480, 270, false],
    ['case-01', 480, 270, true], ['case-02', 568, 320, true],
  ]) {
    const page = await browser.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
    page.setDefaultTimeout(10_000);
    await page.route('https://fonts.googleapis.com/**', route => route.abort());
    await page.route('https://fonts.gstatic.com/**', route => route.abort());
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const game = new CaseEngine(getGameCase(id));
    assert(game.mission.jumpTo('IO_BALANCE'));
    const { activity, decision } = game.mission.current;
    const save = game.checkpoint();
    await page.addInitScript(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)),
      { key: checkpointKey(save.caseId), save });
    await page.goto(`http://127.0.0.1:${address.port}/game.html?case=${id}`, { waitUntil: 'domcontentloaded' });
    await page.locator('.saved-round-resume').tap();
    const main = page.locator('main[data-mission=IO_BALANCE]');
    const surface = main.locator('.in-room-activity-surface');
    const board = surface.locator('.io-balance-board');
    const paperScroll = () => surface.evaluate(element => element.scrollTop);
    const token = id => board.locator(`[data-activity-item="${id}"]`);
    const zone = id => board.locator(`[data-activity-zone="${id}"]`);
    const confirm = main.locator('.mode-io-board > .full-primary');
    const guide = main.getByRole('button', { name: 'ไปส่วนแรกที่ขาด' });
    await board.waitFor();
    assert.equal(await paperScroll(), 0);
    for (const item of activity.items) await pointAt(token(item.id));
    for (const group of activity.zones) await pointAt(zone(group.id));

    if (drag) {
      const first = activity.items[0];
      await dragAt(page, token(first.id), zone(first.zoneId));
      await zone(first.zoneId).locator('.io-zone-items').getByText(first.label, { exact: true }).waitFor({ state: 'attached' });
      assert.equal(await paperScroll(), 0, 'the drag should not need the worksheet to scroll');
      await pointAt(guide);
      assert(await confirm.isDisabled());
    } else {
      const first = activity.items[0];
      const other = activity.zones.find(group => group.id !== first.zoneId);
      // A wrong tentative placement is reversible and keeps both zones usable.
      await tapAt(page, token(first.id));
      await tapAt(page, zone(other.id));
      await token(first.id).and(page.locator('.placed')).waitFor();
      assert(await zone(other.id).locator('.io-zone-items').getByText(first.label, { exact: true }).count());
      assert.equal(await main.getAttribute('data-mistakes'), '0');
      assert(await confirm.isDisabled());

      for (const item of activity.items) {
        await tapAt(page, token(item.id));
        await tapAt(page, zone(item.zoneId));
        await zone(item.zoneId).locator('.io-zone-items').getByText(item.label, { exact: true }).waitFor({ state: 'attached' });
      }
      assert.equal(await paperScroll(), 0, 'both sides remain on the first screen through all placements');
      assert.equal(await board.locator('.io-item-token.placed').count(), activity.items.length);
      for (const placed of await board.locator('.io-item-token.placed').all()) {
        assert(await placed.evaluate(button => {
          const pane = button.closest('.in-room-activity-surface').getBoundingClientRect();
          const text = button.querySelector('b').getBoundingClientRect();
          const badge = button.querySelector('small').getBoundingClientRect();
          const art = button.querySelector('.io-token-art').getBoundingClientRect();
          return text.bottom <= pane.bottom && badge.top >= pane.top && badge.bottom <= text.top && art.right <= badge.left;
        }), 'the quantity and its assigned zone badge both fit on the first screen');
      }
      assert.equal(await zone(other.id).locator('.io-zone-items').getByText(first.label, { exact: true }).count(), 0);
      for (const group of activity.zones) await pointAt(zone(group.id));
      assert(await confirm.isDisabled());
      if (process.env.CARDIOSIM_IO_COMPACT_SCREENSHOT && id === 'case-01') {
        await page.screenshot({ path: process.env.CARDIOSIM_IO_COMPACT_SCREENSHOT });
      }

      // After sorting, the next required action is taking the first total.
      const inputs = board.locator('.io-calculation-panel input[type=number]');
      await tapAt(page, guide);
      await inputs.first().and(page.locator(':focus')).waitFor();
      assert(await paperScroll() > 0, 'the worksheet can leave the compact tray and show calculations');
      for (const [index, field] of activity.fields.entries()) {
        await inputs.nth(index).fill(activity.calculation.expectedResponses[field.id]);
      }
      const trend = decision.options.find(option => decision.expected.includes(option.id));
      await board.locator('.balance-options button').filter({ hasText: trend.label }).tap();
      for (const choice of activity.careKey) await board.locator('.io-care button').nth(Number(choice) - 1).tap();
      assert.equal(await main.getAttribute('data-attempts'), '0');
      // The first Confirm checks only the calculation. A wrong one can take
      // another row of the short panel; the answer must still be reachable.
      const retry = id === 'case-02';
      if (retry) {
        await inputs.first().fill('0');
        await tapAt(page, confirm);
        await main.locator('.feedback.error').waitFor();
        assert.equal(await main.getAttribute('data-mistakes'), '1');
        const answer = board.locator('.fluid-check').getByText(activity.calculation.explanation, { exact: true });
        await answer.scrollIntoViewIfNeeded();
        assert(await answer.evaluate(element => {
          const rect = element.getBoundingClientRect();
          return element.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2));
        }), 'the error row does not cover the revealed calculation');
        assert(await inputs.first().isDisabled(), 'a checked calculation is kept as submitted');
      } else {
        await tapAt(page, confirm);
        await board.getByText('คำนวณถูกต้อง', { exact: true }).waitFor();
      }
      await tapAt(page, confirm);
      await main.and(page.locator('main[data-decision-confirmed=true]')).waitFor();
      assert.equal(await main.getAttribute('data-attempts'), '2');
      assert.equal(await main.getAttribute('data-mistakes'), retry ? '1' : '0');
      await tapAt(page, confirm);
      await page.locator('main[data-mission=EMERGENCY_TRANSITION]').waitFor();
    }
    assert.deepEqual(errors, []);
    console.log(`${id} ${width}×${height}: compact sorting with ${drag ? 'real drag' : 'hit-tested taps, correction and confirmed worksheet'}.`);
    await page.close();
  }
} finally {
  await browser?.close();
  await server?.close();
  await rm(cacheDir, { recursive: true, force: true });
}
