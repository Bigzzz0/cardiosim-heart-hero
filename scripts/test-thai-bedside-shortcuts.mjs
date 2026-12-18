// Run with node scripts/test-thai-bedside-shortcuts.mjs.
import assert from 'node:assert/strict';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright';
import {createServer} from 'vite';

const cacheDir = await mkdtemp(join(tmpdir(), 'cardio-thai-keys-'));
const server = await createServer({cacheDir, server: {host: '127.0.0.1', port: 0, hmr: false, watch: null}});
let browser;
try {
  await server.listen();
  browser = await chromium.launch({args: ['--disable-webgl'],
    executablePath: process.env.CARDIOSIM_CHROMIUM || process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined});
  for (const [id, width, height, questions] of [
    ['case-01', 1280, 800, [1, 3, 5, 6, 7]],
    ['case-02', 390, 844, [1, 2, 4, 6, 7]],
  ]) {
    const page = await browser.newPage({viewport: {width, height}, reducedMotion: 'reduce'});
    page.setDefaultTimeout(10_000);
    await page.route(/^https:\/\/fonts\.(?:googleapis|gstatic)\.com\//, route => route.abort());
    const cdp = await page.context().newCDPSession(page);
    // Send the physical key plus the character a Thai Kedmanee layout produces.
    // These are browser keyboard events (including repeat), not app method calls.
    const down = (code, key, options = {}) => cdp.send('Input.dispatchKeyEvent', {type:'keyDown', code, key, text:key, ...options});
    const up = (code, key) => cdp.send('Input.dispatchKeyEvent', {type:'keyUp', code, key});
    const press = async (code, key) => { await down(code, key); await up(code, key); };
    const tool = page.locator('[data-tool-id=interview]');
    const hint = page.getByRole('button', {name:'ขอคำแนะนำ', exact:true});
    const chart = page.getByRole('dialog', {name:'แฟ้มผู้ป่วย'});
    const main = page.locator('main');
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/game.html?case=${id}`);
    await page.locator('#root:not([inert]) .mission-panel .full-primary').press('Enter');
    await tool.waitFor();
    await tool.focus();
    await down('Digit1', 'ๅ');
    assert.equal(await tool.getAttribute('aria-pressed'), 'true', 'Thai number-row key selects the labeled tool');
    await down('Digit1', 'ๅ', {autoRepeat:true});
    assert.equal(await tool.getAttribute('aria-pressed'), 'true', 'holding the key does not deselect');
    await up('Digit1', 'ๅ');
    await press('Digit1', 'ๅ');
    assert.equal(await tool.getAttribute('aria-pressed'), 'false', 'a new press still deselects');
    await press('KeyH', '้');
    await page.getByRole('region', {name:'คำแนะนำภารกิจ'}).waitFor();
    assert.equal(await hint.getAttribute('aria-expanded'), 'true');
    await page.keyboard.press('Escape');
    await tool.press('Enter');
    await page.locator('[data-patient-hotspot=head]').press('Enter');
    for (const index of questions) await page.locator(`[data-question=ask-${index}]`).press('Enter');
    await page.locator('[data-interview-finish]').press('Enter');
    await page.locator('[data-tool-id=stethoscope]:focus').waitFor();
    const attempts = await main.getAttribute('data-attempts');
    for (const [code, key, id] of [['Digit2', '/', 'bp'], ['Digit3', '-', 'spo2']]) {
      await press(code, key);
      assert.equal(await page.locator(`[data-tool-id="${id}"]`).getAttribute('aria-pressed'), 'true', code + ' selects the matching slot');
    }
    await down('KeyF', 'ด');
    await chart.waitFor();
    await down('KeyF', 'ด', {autoRepeat:true});
    assert.equal(await chart.isVisible(), true, 'holding F keeps the record open');
    if (process.env.CARDIOSIM_SCREENSHOT_DIR) await page.screenshot({path:join(process.env.CARDIOSIM_SCREENSHOT_DIR,
      `thai-shortcut-chart-${id}.png`)});
    await up('KeyF', 'ด');
    const search = chart.getByRole('searchbox');
    await search.focus();
    for (const [code, key] of [['KeyF', 'ด'], ['KeyH', '้'], ['Digit1', 'ๅ']]) await press(code, key);
    assert.equal(await search.inputValue(), 'ด้ๅ', 'Thai search input is never stolen');
    await chart.getByRole('button', {name:'ปิด Chart'}).focus();
    await press('KeyF', 'ด');
    await chart.waitFor({state:'hidden'});
    await page.keyboard.press('f');
    await chart.waitFor();
    await page.keyboard.press('f');
    await chart.waitFor({state:'hidden'});
    assert.equal(await main.getAttribute('data-attempts'), attempts);
    assert.equal(await main.getAttribute('data-mistakes'), '0');
    console.log(`${id} · ${width}×${height}: Thai chart, hint and tray keys, repeat suppression, search and English toggle passed`);
    await page.close();
  }
} finally {
  await browser?.close();
  await server.close();
  await rm(cacheDir, {recursive:true, force:true});
}
