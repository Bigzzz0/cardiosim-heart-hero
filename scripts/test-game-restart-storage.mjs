import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { CaseEngine } from '../src/game/core/CaseEngine.ts';
import { getGameCase } from '../src/game/cases/index.ts';

const server = await createServer({ server: { host: '127.0.0.1', port: 0, open: false } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.CARDIOSIM_BROWSER_BINARY });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const origin = server.resolvedUrls.local[0];
  const game = new CaseEngine(getGameCase('case-01'));
  game.mission.jumpTo('MEDICATION');
  const key = `cardiosim.phaser.checkpoint.${game.config.id}.v2`;
  const saved = JSON.stringify(game.checkpoint());
  await page.addInitScript(({ key, saved }) => {
    if (!sessionStorage.getItem('seeded-restart-checkpoint')) {
      localStorage.setItem(key, saved);
      sessionStorage.setItem('seeded-restart-checkpoint', 'yes');
    }
  }, { key, saved });

  await page.goto(new URL('/game.html?case=case-01', origin).href);
  await page.getByRole('button', { name: 'เล่นต่อจากจุดบันทึก' }).waitFor();
  await page.evaluate((key) => {
    const remove = Storage.prototype.removeItem;
    Storage.prototype.removeItem = function (slot) {
      if (this === localStorage && slot === key) throw new DOMException('Test storage block', 'SecurityError');
      return remove.call(this, slot);
    };
    window.restoreCheckpointStorage = () => { Storage.prototype.removeItem = remove; };
  }, key);

  const restart = page.getByRole('button', { name: 'เริ่มใหม่', exact: true });
  const dialog = page.getByRole('dialog', { name: 'เริ่มเคสนี้ใหม่ไหม?' });
  const confirm = dialog.getByRole('button', { name: 'ยืนยันเริ่มใหม่' });
  await restart.click();
  await confirm.click();
  await dialog.getByRole('alert').getByText('จุดเดิมยังอยู่', { exact: false }).waitFor();
  assert.equal(await page.evaluate(key => localStorage.getItem(key), key), saved);
  await dialog.getByRole('button', { name: 'ยกเลิก' }).click();
  await restart.waitFor();
  await page.getByRole('button', { name: 'เล่นต่อจากจุดบันทึก' }).waitFor();

  await restart.click();
  assert.equal(await dialog.getByRole('alert').count(), 0);
  await page.evaluate(() => window.restoreCheckpointStorage());
  await Promise.all([page.waitForEvent('domcontentloaded'), confirm.click()]);
  await page.locator('main[data-mission="CASE_INTRO"]').waitFor();
  assert.equal(await page.evaluate(key => localStorage.getItem(key), key), null);
  assert.equal(await page.getByRole('button', { name: 'เล่นต่อจากจุดบันทึก' }).count(), 0);
  console.log('PASS denied restart preserves the checkpoint and allows retry without a reload loop');
} finally {
  await browser?.close();
  await server.close();
}
