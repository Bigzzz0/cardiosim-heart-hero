// CARDIOSIM_CHROMIUM=/path/to/chromium node --import tsx scripts/test-emergency-treatment-layout.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { CaseEngine } from '../src/game/core/CaseEngine.ts';
import { getGameCase } from '../src/game/cases/index.ts';
import { checkpointKey } from '../src/types/courseProgress.ts';

const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
let browser;
try {
  await server.listen();
  const address = server.httpServer?.address();
  assert(address && typeof address === 'object');
  browser = await chromium.launch({ args: ['--disable-webgl'],
    executablePath: process.env.CARDIOSIM_CHROMIUM || process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined });
  for (const [caseId, width, height, touch] of [
    ['case-01', 568, 320, true], ['case-02', 844, 390, true],
    ['case-01', 1280, 720, false], ['case-02', 1440, 900, false],
  ]) {
    const game = new CaseEngine(getGameCase(caseId));
    game.mission.jumpTo('EMERGENCY_TREATMENT');
    const { decision, activity } = game.mission.current;
    const save = game.checkpoint();
    const page = await browser.newPage({ viewport: { width, height }, isMobile: touch, hasTouch: touch, reducedMotion: 'reduce' });
    page.setDefaultTimeout(10_000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)),
      { key: checkpointKey(save.caseId), save });
    await page.goto(`http://127.0.0.1:${address.port}/game.html?case=${caseId}`);
    const activate = locator => touch ? locator.tap() : locator.click();
    await activate(page.locator('.saved-round-resume'));

    const mission = page.locator('main[data-mission="EMERGENCY_TREATMENT"]');
    const surface = mission.locator('.surface-monitor-response');
    const action = mission.locator('.mode-monitor-response > .full-primary');
    // Phones on their side fold the order into the band; it opens on a tap.
    const orderToggle = mission.locator('.order-toggle');
    if (touch) await activate(orderToggle);
    const geometry = await surface.evaluate(node => {
      const rect = node.getBoundingClientRect();
      const box = selector => document.querySelector(selector).getBoundingClientRect();
      const order = node.querySelector('.decision-order');
      const orderValues = [...order.querySelectorAll('dd')];
      const controls = box('.hud-utilities');
      const objective = box('.header-center');
      const clock = box('.hud-clock');
      return {
        height: rect.height, top: rect.top, bottom: rect.bottom,
        controlsBottom: controls.bottom,
        headerClear: [objective, clock].every(item => item.right <= controls.left || item.bottom <= controls.top),
        overflow: document.documentElement.scrollWidth > innerWidth,
        orderHeight: order.getBoundingClientRect().height,
        orderWidth: Math.min(...orderValues.map(value => value.getBoundingClientRect().width)),
      };
    });
    assert(geometry.height >= (touch ? 90 : 300), `usable decision view: ${JSON.stringify(geometry)}`);
    assert(geometry.top >= geometry.controlsBottom && geometry.bottom <= height && !geometry.overflow, 'surface fits the HUD and viewport');
    if (touch) assert(geometry.headerClear, 'short landscape keeps the HUD buttons untouched');
    assert(geometry.orderHeight < 220 && geometry.orderWidth >= 70, `order text has a real column: ${JSON.stringify(geometry)}`);
    assert(await action.isDisabled());
    const hit = locator => locator.evaluate(button => {
      const bounds = button.getBoundingClientRect();
      const { left, top, width, height } = bounds;
      return width >= 44 && height >= 44 &&
        button.contains(document.elementFromPoint(left + width / 2, top + height / 2));
    });
    assert(await hit(mission.locator('.mode-monitor-response .hint-button')), 'helper remains visible outside the scrollable papers');
    const card = surface.locator('[data-answer-option]').first();
    if (touch) {
      await activate(orderToggle);
      for (const control of await surface.locator('[data-answer-option], [data-answer-slot]').all())
        assert(await hit(control), 'every card and every place is in reach at once, without scrolling');
    } else assert(await hit(card), 'first card is exposed without initial scrolling on desktop');

    for (const [index, slot] of decision.slots.entries()) {
      await activate(surface.locator(`[data-answer-slot="${slot.id}"]`));
      const cardId = slot.expected || decision.options[index].id; // Case 2 is an unscored draft.
      await activate(surface.locator(`[data-answer-option="${cardId}"]`));
    }
    assert.equal(await surface.locator('.answer-slot.filled').count(), decision.slots.length);
    for (const [id, value] of Object.entries(activity?.expectedResponses ?? {})) {
      const field = activity.fields.find(item => item.id === id);
      if (field?.type === 'select') {
        const select = surface.getByLabel(field.label, { exact: true });
        if (touch) await activate(orderToggle);
        await select.scrollIntoViewIfNeeded();
        if (touch) assert(await hit(select), 'the medication field can be reached by touch');
        await select.selectOption({ label: value });
      }
    }
    assert(await hit(action), 'confirm remains safely above the bottom of the viewport');
    await activate(action);
    await mission.and(page.locator('main[data-decision-confirmed="true"]')).waitFor();
    assert.equal(await mission.getAttribute('data-mistakes'), '0');
    assert(await hit(action), 'continue remains available after feedback');
    assert.deepEqual(errors, []);
    console.log(`${caseId} at ${width}×${height}: legible order, all treatment controls and confirmation by ${touch ? 'touch' : 'mouse'}.`);
    await page.close();
  }
} finally {
  await browser?.close();
  await server.close();
}
