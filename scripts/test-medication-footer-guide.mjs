// CARDIOSIM_CHROMIUM=/path/to/chromium node --import tsx scripts/test-medication-footer-guide.mjs
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { CaseEngine } from '../src/game/core/CaseEngine.ts';
import { getGameCase } from '../src/game/cases/index.ts';
import { checkpointKey } from '../src/types/courseProgress.ts';

const cacheDir = await mkdtemp(join(tmpdir(), 'cardiosim-med-guide-'));
let server;
let browser;
try {
  server = await createServer({ cacheDir, server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
  await server.listen();
  const address = server.httpServer?.address();
  assert(address && typeof address === 'object');
  browser = await chromium.launch({ args: ['--disable-webgl'],
    executablePath: process.env.CARDIOSIM_CHROMIUM || process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined });
  for (const [id, phase, width, height, touch] of [
    ['case-01', 'prep', 568, 320, true],
    ['case-01', 'form', 1280, 800, false],
    ['case-02', 'form', 568, 320, true],
    ['case-02', 'form', 1280, 800, false],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height }, hasTouch: touch, isMobile: touch, reducedMotion: 'reduce',
    });
    page.setDefaultTimeout(10_000);
    await page.route('https://fonts.googleapis.com/**', route => route.abort());
    await page.route('https://fonts.gstatic.com/**', route => route.abort());
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const game = new CaseEngine(getGameCase(id));
    assert(game.mission.jumpTo('MEDICATION'));
    const activity = game.mission.current.activity;
    if (phase === 'form') game.activitySteps = activity.steps.map(step => step.id);
    const save = game.checkpoint();
    await page.addInitScript(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)),
      { key: checkpointKey(save.caseId), save });
    await page.goto(`http://127.0.0.1:${address.port}/game.html?case=${id}`, { waitUntil: 'domcontentloaded' });
    const activate = locator => touch ? locator.tap() : locator.click();
    await activate(page.locator('.saved-round-resume'));
    const main = page.locator('main[data-mission="MEDICATION"]');
    const guide = main.locator('.medication-footer-guide');
    const confirm = main.locator('.mode-medication-station > .full-primary');
    const status = main.getByRole('status').filter({ hasText: phase === 'prep' ? 'ต้องทำขั้นตอนเตรียมยา' : 'ข้อแรก:' });
    await guide.waitFor();

    assert(await guide.evaluate(button => {
      const surface = document.querySelector('.mode-medication-station > .in-room-activity-surface').getBoundingClientRect();
      const rect = button.getBoundingClientRect();
      return surface.height >= 124 && rect.top >= surface.bottom && rect.bottom <= innerHeight && rect.height >= 44 &&
        button.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2));
    }), 'guide fits in the footer without hiding the scrollable worksheet');

    const focusGuide = async target => {
      if (touch) await guide.tap();
      else await guide.press('Enter');
      assert(await target.evaluate(element => {
        const rect = element.getBoundingClientRect();
        return document.activeElement === element && element.contains(
          document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2));
      }), 'the current control is focused and reachable');
    };

    if (phase === 'prep') {
      const equipment = main.locator('.workbench-object');
      assert.equal(await confirm.isVisible(), false);
      assert.equal(await guide.getAttribute('aria-label'), 'ไปอุปกรณ์ขั้นปัจจุบัน');
      await focusGuide(equipment.first());
      assert.equal(await main.getAttribute('data-attempts'), '0', 'navigation does not use a tool');
      for (const item of await equipment.all()) await item.tap();
      await main.locator('[data-workbench-step] .workbench-confirm').tap();
      await main.locator(`[data-workbench-step="${activity.steps[1].id}"]`).waitFor();
      assert((await guide.textContent()).includes(activity.steps[1].label));
      await focusGuide(equipment.first());
      assert.equal(await equipment.first().getAttribute('aria-pressed'), 'false');
      assert.equal(await main.getAttribute('data-mistakes'), '0');
    } else {
      assert.equal(await guide.getAttribute('aria-label'), 'ไปข้อแรกที่ยังไม่ตอบ');
      assert(await confirm.isDisabled());
      assert.equal(await confirm.getAttribute('aria-describedby'), await status.getAttribute('id'));
      const cardQuestions = main.locator('.safety-round');
      const controls = main.locator('.station-check-fields .activity-fields-grid :is(input,select)');
      for (const [index, field] of activity.fields.entries()) {
        const value = activity.expectedResponses[field.id] ?? field.options[0];
        if (index === activity.fields.length - 1) assert((await status.textContent()).includes(field.label));
        if (id === 'case-02') {
          const question = cardQuestions.nth(index);
          const option = question.getByRole('button', { name: value, exact: true });
          const firstOption = question.locator('button').first();
          await focusGuide(firstOption);
          assert.equal(await firstOption.getAttribute('aria-pressed'), 'false', 'focus never picks an answer');
          assert(await firstOption.evaluate(element => {
            const caption = element.closest('fieldset').querySelector('legend').getBoundingClientRect();
            const pane = element.closest('.in-room-activity-surface').getBoundingClientRect();
            return caption.top >= pane.top && caption.bottom <= pane.bottom;
          }), 'show the actual question along with its first choice');
          if (process.env.CARDIOSIM_MED_GUIDE_SCREENSHOT && touch && index === activity.fields.length - 1) {
            await page.screenshot({ path: process.env.CARDIOSIM_MED_GUIDE_SCREENSHOT });
          }
          await activate(option);
        } else {
          const control = controls.nth(index);
          await focusGuide(control);
          if (field.assessmentMode === 'record-only') assert.match(await status.textContent(), /ต้องตอบ แต่ไม่คิดคะแนน/);
          if (field.type === 'select') await control.selectOption({ label: value });
          else await control.fill(value);
        }
      }
      await guide.waitFor({ state: 'detached' });
      assert(await confirm.isEnabled());
      assert.equal(await confirm.getAttribute('aria-describedby'), null);
      assert.equal(await main.getAttribute('data-attempts'), '0');
      await activate(confirm);
      await main.and(page.locator('main[data-decision-confirmed="true"]')).waitFor();
      assert.equal(await main.getAttribute('data-attempts'), '1');
      assert.equal(await main.getAttribute('data-mistakes'), '0');
    }
    assert.deepEqual(errors, []);
    console.log(`${id} ${phase} at ${width}×${height}: medication guide works with ${touch ? 'touch' : 'keyboard/mouse'}.`);
    await page.close();
  }
} finally {
  await browser?.close();
  await server?.close();
  await rm(cacheDir, { recursive: true, force: true });
}
