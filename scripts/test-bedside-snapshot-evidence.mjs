// CARDIOSIM_CHROMIUM=/path/to/chromium node --import tsx scripts/test-bedside-snapshot-evidence.mjs
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { CaseEngine } from '../src/game/core/CaseEngine.ts';
import { getGameCase } from '../src/game/cases/index.ts';
import { checkpointKey } from '../src/types/courseProgress.ts';

const cacheDir = await mkdtemp(join(tmpdir(), 'cardio-bedside-evidence-'));
const server = await createServer({ cacheDir, server: { host: '127.0.0.1', port: 0, watch: null, hmr: false } });
let browser;
try {
  await server.listen();
  const address = server.httpServer.address();
  browser = await chromium.launch({
    args: ['--disable-webgl'],
    executablePath: process.env.CARDIOSIM_CHROMIUM || process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
  });
  for (const [id, width, height] of [['case-02', 1280, 800], ['case-01', 390, 844]]) {
    const game = new CaseEngine(getGameCase(id));
    game.mission.jumpTo('ASSESSMENT');
    const save = game.checkpoint();
    const touch = width < 760;
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: touch, isMobile: touch, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(12_000);
    await page.route(/^https:\/\/fonts\.(?:googleapis|gstatic)\.com\//, route => route.abort());
    await page.addInitScript(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)), { key: checkpointKey(save.caseId), save });
    await page.goto(`http://127.0.0.1:${address.port}/game.html?case=${id}`);
    await page.locator('.saved-round-resume').press('Enter');
    const main = page.locator('main');
    const stages = [['stethoscope', 'chest'], ['bp', 'arm'], ['spo2', 'finger'], ['palpate', 'leg']];
    for (const [index, [tool, target]] of stages.entries()) {
      await page.locator(`[data-tool-id=${tool}]`).press('Enter');
      await page.locator(`[data-patient-hotspot=${target}]`).press('Enter');
      await page.waitForFunction(n => document.querySelectorAll('.objective.done').length >= n, index + 1);
    }
    const measurements = view => view.locator('.finding-card[data-section="Vital Signs"]');
    const collect = locator => locator.evaluateAll(cards => cards.map(card => ({
      title: card.querySelector('h3').textContent.trim(),
      rows: [...card.querySelectorAll('.finding-values > div')].map(row => row.textContent.trim()),
      elapsed: card.querySelector('.finding-time')?.textContent.match(/\d+:\d\d/)?.[0],
    })).sort((a, b) => a.title.localeCompare(b.title)));
    await page.keyboard.press('f');
    const chart = page.getByRole('dialog', { name: 'แฟ้มผู้ป่วย' });
    await chart.waitFor();
    const reference = await collect(measurements(chart));
    assert.equal(reference.length, 2);
    assert.ok(reference.every(item => item.rows.length === 4 && /^\d+:\d\d$/.test(item.elapsed)));
    await page.keyboard.press('Escape');
    await chart.waitFor({ state: 'hidden' });

    await page.getByRole('button', { name: 'ส่งผลตรวจ', exact: true }).press('Enter');
    await page.locator('main[data-mission="DIAGNOSIS"]').waitFor();
    const evidence = page.locator('.dossier-evidence');
    const trigger = evidence.locator('summary');
    if (touch) await trigger.tap();
    else await trigger.press('Enter');
    await evidence.locator('.evidence-reading').waitFor();
    const bedside = measurements(evidence);
    assert.equal(await bedside.count(), reference.length);
    if (process.env.CARDIOSIM_SCREENSHOT_DIR) {
      await bedside.first().screenshot({ path: join(process.env.CARDIOSIM_SCREENSHOT_DIR, `bedside-evidence-${id}.png`) });
    }
    assert.equal(await bedside.locator('.finding-copy > p').count(), 0,
      'a captured measurement must not show the replaced case-template paragraph');
    assert.deepEqual(await collect(bedside), reference, 'the compact measurements and elapsed stamps agree with the full record');
    await evidence.locator('.finding-card[data-section="Laboratory"] p').waitFor();
    await evidence.locator('.finding-card[data-section="Respiratory Assessment"] p').waitFor();
    assert.equal(await main.getAttribute('data-decision-confirmed'), 'false');
    assert.equal(await main.getAttribute('data-mistakes'), '0');
    assert.deepEqual(errors, []);
    console.log(`${id} · ${width}px: compact bedside evidence uses the same timed snapshots as the full chart`);
    await page.close();
  }
} finally {
  await browser?.close();
  await server.close();
  await rm(cacheDir, { recursive: true, force: true });
}
