// CARDIOSIM_CHROMIUM=/path/to/chromium node --import tsx scripts/test-io-readiness.mjs
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { CaseEngine } from '../src/game/core/CaseEngine.ts';
import { getGameCase } from '../src/game/cases/index.ts';
import { checkpointKey } from '../src/types/courseProgress.ts';

const cacheDir = await mkdtemp(join(tmpdir(), 'cardiosim-io-readiness-'));
let server;
let browser;
try {
  server = await createServer({ cacheDir, server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
  await server.listen();
  const address = server.httpServer?.address();
  assert(address && typeof address === 'object');
  browser = await chromium.launch({ args: ['--disable-webgl'],
    executablePath: process.env.CARDIOSIM_CHROMIUM || process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined });
  for (const [caseId, width, height, touch] of [
    ['case-01', 1280, 800, false], ['case-02', 568, 320, true],
    ['case-01', 390, 844, true], ['case-02', 1280, 800, false],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height }, hasTouch: touch, isMobile: touch, reducedMotion: 'reduce',
    });
    page.setDefaultTimeout(10_000);
    await page.route('https://fonts.googleapis.com/**', route => route.abort());
    await page.route('https://fonts.gstatic.com/**', route => route.abort());
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const game = new CaseEngine(getGameCase(caseId));
    assert(game.mission.jumpTo('IO_BALANCE'));
    const { activity, decision } = game.mission.current;
    const save = game.checkpoint();
    await page.addInitScript(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)),
      { key: checkpointKey(save.caseId), save });
    await page.goto(`http://127.0.0.1:${address.port}/game.html?case=${caseId}`, { waitUntil: 'domcontentloaded' });
    const activate = locator => touch ? locator.tap() : locator.click();
    await activate(page.locator('.saved-round-resume'));
    const main = page.locator('main[data-mission="IO_BALANCE"]');
    const form = main.locator('.io-balance-board');
    const confirm = main.locator('.mode-io-board > .full-primary');
    const guide = main.getByRole('button', { name: 'ไปส่วนแรกที่ขาด', exact: true });
    const description = main.getByRole('status').filter({ hasText: 'ยังต้องทำ:' });
    const focusGap = async target => {
      if (touch) await guide.tap();
      else await guide.press('Enter');
      assert(await target.evaluate(element => {
        const rect = element.getBoundingClientRect();
        return document.activeElement === element && element.contains(
          document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2));
      }), 'the first incomplete control receives focus and scrolls into the usable worksheet');
    };
    await guide.waitFor();
    assert(await confirm.isDisabled());
    assert.equal(await confirm.getAttribute('aria-describedby'), await description.getAttribute('id'));
    const initial = await description.textContent();
    for (const section of ['จัดรายการสารน้ำ', 'กรอกยอดสารน้ำ', 'เลือกแนวโน้ม', 'เลือกการดูแล']) assert(initial.includes(section));
    const layout = await main.locator('.in-room-activity-surface').evaluate(surface => {
      const box = surface.getBoundingClientRect();
      const action = surface.parentElement.querySelector('.full-primary').getBoundingClientRect();
      const guide = surface.parentElement.querySelector('.io-readiness');
      const rect = guide.getBoundingClientRect();
      const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      return { sheetHeight: box.height, footerClear: rect.top >= box.bottom && rect.bottom <= innerHeight &&
        (rect.right <= action.left || rect.bottom <= action.top) && rect.height >= 44 && guide.contains(hit) };
    });
    assert(layout.footerClear && layout.sheetHeight >= 124, `the guide fits beside Confirm: ${JSON.stringify(layout)}`);

    await focusGap(form.locator('[data-activity-item]').first());
    for (const item of activity.items) {
      await activate(form.locator(`[data-activity-item="${item.id}"]`));
      await activate(form.locator(`[data-activity-zone="${item.zoneId}"]`));
    }
    assert(!(await description.textContent()).includes('จัดรายการสารน้ำ'));
    const fields = form.locator('.activity-fields-grid input');
    await focusGap(fields.first());
    for (const [i, field] of activity.fields.entries()) {
      if (field.assessmentMode !== 'record-only') await fields.nth(i).fill(activity.calculation.expectedResponses[field.id]);
    }
    const practice = activity.fields.findIndex(field => field.assessmentMode === 'record-only');
    if (practice >= 0) {
      assert(await confirm.isDisabled());
      assert.match(await description.textContent(), /สมดุลสุทธิ.*ต้องกรอก แต่ไม่คิดคะแนน/);
      await focusGap(fields.nth(practice));
      await fields.nth(practice).fill('0'); // Present but intentionally not a grading key.
    }

    const trends = form.locator('.balance-options button');
    await focusGap(trends.first());
    assert.equal(await trends.and(page.locator('[aria-pressed=true]')).count(), 0);
    const expectedTrend = decision.options.find(option => option.id === decision.expected[0]);
    await activate(trends.filter({ hasText: expectedTrend.label }));
    const choices = form.locator('.io-care button');
    await focusGap(choices.first());
    assert.equal(await choices.and(page.locator('[aria-pressed=true]')).count(), 0);
    for (const digit of activity.careKey) await activate(choices.nth(Number(digit) - 1));

    if (practice >= 0) {
      // Reproduce the original dead end exactly: every other section is ready.
      await fields.nth(practice).fill('');
      assert(await confirm.isDisabled());
      assert.match((await guide.innerText()).trim(), /^ยังขาด: สมดุลสุทธิ\s/);
      await focusGap(fields.nth(practice));
      assert(await fields.nth(practice).evaluate(input => {
        const label = input.closest('.activity-field').querySelector('span').getBoundingClientRect();
        const surface = input.closest('.in-room-activity-surface').getBoundingClientRect();
        return label.top >= surface.top && label.bottom <= surface.bottom;
      }), 'the destination also shows the field label, not just a clipped input');
      if (process.env.CARDIOSIM_IO_READINESS_SCREENSHOT && touch) {
        await page.screenshot({ path: process.env.CARDIOSIM_IO_READINESS_SCREENSHOT });
      }
      await fields.nth(practice).fill('0');
    }
    await guide.waitFor({ state: 'detached' });
    assert.equal(await confirm.getAttribute('aria-describedby'), null);
    assert(await confirm.isEnabled());
    assert.equal(await main.getAttribute('data-attempts'), '0');
    // The first Confirm checks only the calculation; the second saves the sheet.
    await activate(confirm);
    await form.getByText('คำนวณถูกต้อง', { exact: true }).waitFor();
    assert.equal(await main.getAttribute('data-decision-confirmed'), 'false');
    await activate(confirm);
    await main.and(page.locator('main[data-decision-confirmed="true"]')).waitFor();
    assert.equal(await main.getAttribute('data-attempts'), '2');
    assert.equal(await main.getAttribute('data-mistakes'), '0');
    assert.deepEqual(errors, []);
    console.log(`${caseId} ${width}×${height}: all readiness steps and Confirm passed (${touch ? 'touch' : 'keyboard/mouse'}).`);
    await page.close();
  }
} finally {
  await browser?.close();
  await server?.close();
  await rm(cacheDir, { recursive: true, force: true });
}
