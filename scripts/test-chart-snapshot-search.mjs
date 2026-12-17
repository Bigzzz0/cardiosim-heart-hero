// Run with node scripts/test-chart-snapshot-search.mjs.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
let browser;
try {
  await server.listen();
  const address = server.httpServer.address();
  browser = await chromium.launch({
    args: ['--disable-webgl'],
    executablePath: process.env.CARDIOSIM_CHROMIUM || process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
  });
  for (const [id, width, height, questions, hiddenText] of [
    ['case-01', 390, 844, [1, 3, 5, 6, 7], 'บันทึกสัญญาณชีพ ณ เวลาที่ตรวจ'],
    ['case-02', 1280, 800, [1, 2, 4, 6, 7], 'ตามหน้า 3'],
  ]) {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
    page.setDefaultTimeout(10_000);
    const press = key => page.keyboard.press(key);
    const search = page.getByRole('searchbox');
    const cards = page.locator('.chart-entry');
    const openChart = async () => {
      await press('f');
      await page.locator('.chart-header button:focus').waitFor();
      await press('/');
      await search.and(page.locator(':focus')).waitFor();
    };
    await page.goto(`http://127.0.0.1:${address.port}/game.html?case=${id}`);
    await page.locator('#root:not([inert]) .mission-panel .full-primary').press('Enter');
    await page.locator('[data-tool-id=interview]').press('Enter');
    await page.locator('[data-patient-hotspot=head]').press('Enter');
    for (const index of questions) await page.locator(`[data-question=ask-${index}]`).press('Enter');
    await page.locator('[data-interview-finish]').press('Enter');
    await page.locator('[data-tool-id=stethoscope]:focus').waitFor();
    await openChart();
    await search.fill('mmHg');
    assert.equal(await cards.count(), 0, 'live readings are not records');
    await press('Escape');
    await press('Escape');

    await page.locator('[data-tool-id=bp]').press('Enter');
    await page.locator('[data-patient-hotspot=arm]').press('Enter');
    await page.locator('[data-tool-id]:focus').waitFor();
    await openChart();
    const rows = await cards.locator('.finding-values > div').evaluateAll(nodes => nodes.map(node =>
      ['dt', 'strong', 'small'].map(selector => node.querySelector(selector).textContent)));
    assert.deepEqual(rows.map(row => row[2]), ['mmHg', 'bpm', '/min', '%']);
    for (const [label, value, unit] of rows) {
      for (const query of [unit, `${label} ${value} ${unit}`, `${value}${unit}`]) {
        await search.fill(query);
        assert.equal(await cards.count(), 1, `expected the recorded snapshot for "${query}"`);
        assert.equal(await cards.getAttribute('data-section'), 'Vital Signs');
      }
    }
    await search.fill(hiddenText);
    assert.equal(await cards.count(), 0, 'the original text replaced by a snapshot stays hidden');
    await search.fill('mmHg');
    await page.locator('.dossier-tab').filter({ hasText: 'ประวัติผู้ป่วย' }).click();
    assert.equal(await cards.count(), 0, 'a matching snapshot cannot escape the chosen section');
    assert.equal(await page.locator('main').getAttribute('data-mistakes'), '0');
    console.log(`${id} · ${width}px: recorded units, compact readings and section isolation passed`);
    await page.close();
  }
} finally {
  await browser?.close();
  await server.close();
}
