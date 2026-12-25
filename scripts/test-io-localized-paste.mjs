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
  browser = await chromium.launch({
    args: ['--disable-webgl'],
    executablePath: process.env.CARDIOSIM_CHROMIUM || process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
  });
  for (const [caseId, width, height, amounts] of [
    ['case-01', 1440, 900, [['๑,๑๐๐', '1100'], ['3,000 mL', '3000'], ['−1,900', '-1900']]],
    ['case-02', 390, 844, [['1,300', '1300'], ['600', '600'], ['+๗๐๐ mL', '700']]],
  ]) {
    const context = await browser.newContext({
      viewport: { width, height },
      hasTouch: width < 760,
      permissions: ['clipboard-read', 'clipboard-write'],
    });
    const page = await context.newPage();
    page.setDefaultTimeout(10_000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const game = new CaseEngine(getGameCase(caseId));
    game.mission.jumpTo('IO_BALANCE');
    const { activity, decision } = game.mission.current;
    const save = game.checkpoint();
    await page.addInitScript(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)),
      { key: checkpointKey(save.caseId), save });
    await page.goto(`http://127.0.0.1:${address.port}/game.html?case=${caseId}`);
    await page.locator('.saved-round-resume').click();
    const board = page.locator('.io-balance-board');
    const fields = board.locator('input[type=number]');
    // On phones the sums open after the cards are sorted, or by their title.
    const sums = board.locator('[data-io-stage=sum] > .iob-stage-head button[aria-expanded=false]');
    if (await sums.count()) await sums.click();
    const paste = async (input, text) => {
      await input.focus();
      await page.evaluate(text => navigator.clipboard.writeText(text), text);
      await page.keyboard.press('ControlOrMeta+a');
      await page.keyboard.press('ControlOrMeta+v');
    };
    // Verify the sign first: the native number input silently dropped U+2212.
    for (const index of [2, 0, 1]) {
      const [text, expected] = amounts[index];
      await paste(fields.nth(index), text);
      assert.equal(await fields.nth(index).inputValue(), expected, `${caseId}: ${text}`);
    }
    const pasteError = board.getByRole('status').filter({ hasText: 'วางตัวเลขไม่ได้' });
    for (const text of ['1,00', '−10 mg', '1 + 2']) {
      await paste(fields.first(), text);
      assert.equal(await fields.first().inputValue(), amounts[0][1], 'invalid clipboard text must not change the draft');
      await pasteError.waitFor();
    }
    // A repeated valid paste clears the format message even if the number did not change.
    await paste(fields.first(), amounts[0][0]);
    await pasteError.waitFor({ state: 'hidden' });
    assert.equal(await page.locator('main').getAttribute('data-attempts'), '0');
    for (const item of activity.items) {
      await board.locator(`[data-activity-item="${item.id}"]`).click();
      await board.locator(`[data-activity-zone="${item.zoneId}"]`).click();
    }
    const trend = decision.options.find(option => option.id === decision.expected[0]);
    await board.getByRole('button', { name: new RegExp(trend.label) }).click();
    for (const digit of activity.careKey) await board.locator('.io-care button').nth(Number(digit) - 1).click();
    // The answer is a magnitude; the direction is its own choice.
    await fields.nth(2).fill(activity.calculation.expectedResponses['balance-total']);
    await page.getByRole('button', { name: 'ตรวจผลคำนวณ', exact: true }).click();
    await board.getByText('คำนวณถูกต้อง', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'ยืนยันคำตอบ', exact: true }).click();
    await page.locator('main[data-decision-confirmed=true]').waitFor();
    assert.equal(await page.locator('main').getAttribute('data-attempts'), '2');
    assert.equal(await page.locator('main').getAttribute('data-mistakes'), '0');
    assert.deepEqual(errors, []);
    console.log(`${caseId}: signed/localized clipboard values preserved, invalid paste rejected, attempt scored only on confirm.`);
    await context.close();
  }
} finally {
  await browser?.close();
  await server.close();
}
