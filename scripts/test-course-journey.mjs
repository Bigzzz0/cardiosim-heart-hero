import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { CaseEngine } from '../src/game/core/CaseEngine.ts';
import { getGameCase } from '../src/game/cases/index.ts';
import { checkpointKey } from '../src/types/courseProgress.ts';
import { stageStarts } from '../src/course/stages.ts';

const port = 4207,
  base = 'http://127.0.0.1:' + port;
const server = spawn(
  process.execPath,
  ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
  { stdio: 'ignore' },
);
const browser = await chromium.launch({ args: ['--disable-webgl'] });
const errors = [];
const dir = 'screenshots/course-journey';
const screens = [
  [320, 640],
  [390, 844],
  [768, 1024],
  [1024, 768],
  [1280, 720],
  [1366, 768],
  [1440, 900],
];
try {
  await mkdir(dir, { recursive: true });
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(base)).ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  for (const first of [1, 2]) {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      reducedMotion: 'reduce',
    });
    page.setDefaultTimeout(20000);
    page.on('pageerror', (e) => errors.push(e.message));
    const click = async (s) => page.locator(s).first().click();
    const saved = () => page.getByText('✓ บันทึกแล้ว', { exact: true }).waitFor();
    const check = async (name) => {
      await page.locator('[data-course="' + name + '"]').waitFor();
      await saved();
      if (first !== 1) return;
      for (const [width, height] of screens) {
        await page.setViewportSize({ width, height });
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(80);
        const metrics = await page.evaluate(() => {
          const controls = [...document.querySelectorAll('main button,.trail-bar button')].filter(
            (b) => b.offsetWidth && b.offsetHeight && !b.disabled,
          );
          return {
            extra: document.documentElement.scrollWidth - innerWidth,
            small: controls
              .filter((b) => b.offsetWidth < 44 || b.offsetHeight < 44)
              .map((b) => [b.className, b.offsetWidth, b.offsetHeight]),
          };
        });
        assert.ok(metrics.extra < 2, name + ' overflow ' + width + ' ' + metrics.extra);
        assert.deepEqual(metrics.small, [], name + ' touch ' + width + ' ' + JSON.stringify(metrics.small));
        await page.screenshot({ path: dir + '/' + name + '-' + width + '.jpg', quality: 78, fullPage: true });
      }
      await page.setViewportSize({ width: 390, height: 844 });
    };
    async function form(step, count, selector) {
      await check(step);
      for (let i = 0; i < count; i++) {
        const choices = page.locator(selector);
        const j = step === 'after' ? 10 : 0;
        await choices.nth(j).tap();
        if (i === 0) {
          await saved();
          await page.reload();
          await page.locator(selector + '[aria-pressed=true]').waitFor();
        }
        if (step === 'survey' && i === 9) await page.fill('textarea', 'ภาษาไทย, "ยอดเยี่ยม"');
        await click('.card-nav .primary-course');
      }
    }
    await page.goto(base);
    await click('.illustrated-cover-start .illustrated-button');
    await page.fill('#entry-student-id', 'QA-00' + first);
    await page.locator('.illustrated-login-form input').nth(1).fill('นักศึกษาทดสอบ');
    await click('.illustrated-login-submit');
    await form('pre', 10, '.quiz-choice');
    await form('before', 17, '.confidence-scale button');
    await check('lessons');
    await click('.knowledge-next-btn');
    await check('cases');
    const id = await page.evaluate(() => sessionStorage.getItem('cardiosim.active.v2'));
    for (const number of [first, 3 - first]) {
      // Standalone unseeded game tests cover the room. Here resume each case at its real handoff to the course.
      const config = getGameCase('case-0' + number);
      const game = new CaseEngine(config);
      const starts = stageStarts.map((m) => {
        game.mission.jumpTo(m);
        return game.checkpoint(false);
      });
      game.mission.jumpTo('PATIENT_STABILIZED');
      const save = { ...game.checkpoint(), stageStarts: starts, phaseElapsed: 7000, elapsed: 90000 };
      const key = checkpointKey(config.id, 'round:' + id);
      await page.evaluate(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)), { key, save });
      await page
        .locator('.scenario-cta')
        .nth(number - 1)
        .click();
      await click('.resume-banner button');
      await page.getByRole('button', { name: 'ดูผลภารกิจ' }).click();
      await click('.result-posttest');
      await page.locator('[data-course="' + (number === first ? 'cases' : 'report') + '"]').waitFor();
    }
    await check('report');
    assert.equal(await page.locator('.stage-row').count(), 14);
    await click('.report-sheet .primary-course');
    await form('post', 10, '.quiz-choice');
    await form('after', 17, '.confidence-scale button');
    await form('survey', 10, '.quiz-choice');
    await check('results');
    await click('.receive-cert');
    await page.locator('#certificate-canvas img').evaluate((img) => img.decode());
    await page.pdf({
      path: dir + '/award-' + first + '.pdf',
      preferCSSPageSize: true,
      printBackground: true,
    });
    await page.keyboard.press('Escape');
    await page.reload();
    await page.getByText(/พิมพ์เกียรติบัตรอีกครั้ง/).waitFor();
    await page.getByLabel('เล่นแก้เคส 1 ด่าน 2').click();
    await page.locator('[data-mission="DIAGNOSIS"]').waitFor();
    await page.goto(base);
    await page.getByText(/พิมพ์เกียรติบัตรอีกครั้ง/).waitFor();
    // Leaving a retry preserves the first result. Finish a lower-scoring attempt and verify the handoff.
    assert.match(await page.locator('.reward-score').innerText(), /^100/);
    await page.getByLabel('เล่นแก้เคส 1 ด่าน 2').click();
    for (const id of [
      'diagnosis-output',
      'evidence-output',
      'diagnosis-gas',
      'evidence-gas',
      'diagnosis-fluid',
      'evidence-fluid',
      'diagnosis-electrolyte',
      'evidence-abdominal',
    ]) {
      await page.locator('[data-answer-option=' + id + ']').press('Enter');
    }
    await click('.mission-panel .primary:visible');
    await page.locator('.feedback.error').waitFor();
    await click('[data-answer-slot=evidence-4]');
    await page.locator('[data-answer-option=evidence-electrolyte]').press('Enter');
    await click('.mission-panel .primary:visible');
    await page.locator('.answer-slot.locked').first().waitFor();
    await click('.mission-panel .primary:visible');
    await page.locator('[data-course=results]').waitFor();
    assert.match(await page.locator('.reward-score').innerText(), /98\.5/);
    page.on('dialog', (dialog) => dialog.accept());
    const event = page.waitForEvent('download');
    await click('.personal-record summary');
    await page.getByText('ดาวน์โหลด JSON').click();
    const file = await event;
    const [record] = JSON.parse((await import('node:fs')).readFileSync(await file.path(), 'utf8'));
    assert.equal(record.telemetry.caseResults['case-01'].retries.length, 1);
    assert.equal(record.telemetry.caseResults['case-02'].demoScore, 100);
    assert.equal(record.summary.change.overall, 10);
    assert.equal(record.telemetry.feedbackText, 'ภาษาไทย, "ยอดเยี่ยม"');
    assert.equal(record.telemetry.certificateDates.length, 1);
    assert.equal(record.telemetry.preTestAnswers[7], 'ก');
    await click('.trail-bar>button');
    await click('.resume-cover');
    await page.fill('#resume-id', 'QA-00' + first);
    await click('.resume-find');
    await click('.round-link');
    await page.locator('[data-course="results"]').waitFor();
    await page.close();
    console.log('PASS order', first, 3 - first);
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  server.kill();
}
