import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { verticalSlice } from '../src/game/cases/verticalSlice';
import { CaseEngine } from '../src/game/core/CaseEngine';

const game = new CaseEngine(verticalSlice);
game.mission.jumpTo('ECG_INTERPRETATION');
const checkpoint = game.checkpoint();
const server = await createServer({ server: { host: '127.0.0.1', port: 0, watch: null, hmr: false } });
let browser;
try {
  await server.listen();
  const address = server.httpServer?.address();
  assert.ok(address && typeof address !== 'string');
  browser = await chromium.launch({ args: ['--disable-webgl'], executablePath: process.env.CARDIOSIM_BROWSER_EXECUTABLE });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const errors: Error[] = [];
  page.on('pageerror', error => errors.push(error));
  await page.addInitScript(saved => {
    const key = `cardiosim.phaser.checkpoint.${saved.caseId}.v2`;
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(saved));
  }, checkpoint);
  await page.goto(`http://127.0.0.1:${address.port}/game.html`);
  await page.getByRole('button', { name: 'เล่นต่อจากจุดบันทึก', exact: true }).click();
  const monitor = page.getByRole('dialog', { name: 'จอทบทวนคลื่น ECG' });
  const slider = monitor.getByRole('slider', { name: 'ตำแหน่งในคลื่น ECG' });
  const videoSelector = 'video.rhythm-review';
  const video = monitor.locator(videoSelector);
  const playback = () => video.evaluate((node: HTMLVideoElement) => ({ time: node.currentTime, paused: node.paused }));
  const answer = page.locator('.ecg-answer-dock select');
  await answer.selectOption('Atrial fibrillation');
  await page.waitForFunction(selector => (document.querySelector<HTMLVideoElement>(selector)?.currentTime ?? 0) > 0.4, videoSelector);

  await slider.press('Home');
  await monitor.getByRole('button', { name: 'เล่นต่อ', exact: true }).waitFor();
  assert.deepEqual(await playback(), { time: 0, paused: true });
  for (let i = 0; i < 4; i++) await slider.press('ArrowRight');
  const held = await playback();
  assert.ok(held.paused && Math.abs(held.time - 0.2) < 0.06);
  assert.match(await slider.getAttribute('aria-valuetext') ?? '', /^0:00\.[12] \/ /);

  await monitor.getByRole('button', { name: 'ขยายจอ ECG' }).click();
  await page.locator('dialog.ecg-monitor-unit:modal').waitFor();
  const pan = monitor.getByRole('region', { name: 'คลื่น ECG แบบเลื่อนดูได้' });
  await pan.waitFor();
  assert.equal(await pan.getAttribute('tabindex'), '0');
  const panDescription = await pan.getAttribute('aria-describedby');
  assert.ok(panDescription && await page.locator(`[id="${panDescription}"]`).isVisible());
  const panPosition = () => pan.evaluate(area => area.scrollLeft);
  const panExtent = () => pan.evaluate(area => area.scrollWidth - area.clientWidth);
  assert.ok(await panExtent() > 20);
  await pan.press('ArrowRight');
  assert.ok(await panPosition() > 0);
  await pan.press('End');
  assert.equal(await panPosition(), await panExtent());
  await pan.press('Home');
  assert.equal(await panPosition(), 0);
  await page.setViewportSize({ width: 1000, height: 680 });
  await pan.waitFor({ state: 'hidden' });
  await page.setViewportSize({ width: 390, height: 844 });
  await pan.waitFor();
  await page.keyboard.press('Escape');
  await page.locator('dialog.ecg-monitor-unit:not(:modal)').waitFor();
  assert.equal(await monitor.getByRole('button', { name: 'ขยายจอ ECG' }).evaluate(button => document.activeElement === button), true);
  assert.deepEqual(await playback(), held);
  assert.equal(await answer.inputValue(), 'Atrial fibrillation');

  await monitor.getByRole('button', { name: 'เล่นซ้ำตั้งแต่ต้น' }).click();
  await monitor.getByRole('button', { name: 'หยุดชั่วคราว' }).waitFor();
  await page.waitForFunction(selector => {
    const node = document.querySelector<HTMLVideoElement>(selector);
    return node && !node.paused && node.currentTime > 0 && node.currentTime < 0.6;
  }, videoSelector);
  const width = (await slider.boundingBox())?.width;
  assert.ok(width);
  await slider.tap({ position: { x: width * 0.65, y: 22 } });
  await monitor.getByRole('button', { name: 'เล่นต่อ', exact: true }).waitFor();
  const tapped = await playback();
  assert.ok(tapped.paused && tapped.time > Number(await slider.getAttribute('max')) / 2);
  assert.equal(await page.locator('main').getAttribute('data-mistakes'), '0');
  assert.deepEqual(errors, []);
  console.log('ECG review seek and hold, keyboard pan, responsive zoom and focus, replay, and unchanged draft passed.');
} finally {
  await browser?.close();
  await server.close();
}
