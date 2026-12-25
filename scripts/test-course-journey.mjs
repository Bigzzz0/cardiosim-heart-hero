import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { CaseEngine } from '../src/game/core/CaseEngine.ts';
import { getGameCase } from '../src/game/cases/index.ts';
import { checkpointKey } from '../src/types/courseProgress.ts';
import { stageStarts } from '../src/course/stages.ts';
import { adoptAsGuest, guestHistory, markGuestTab } from './qa/guest-lobby.mjs';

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
        const choices = page.locator(`[data-form-item="${i + 1}"] ${selector}`);
        const j = step === 'after' ? 10 : 0;
        await choices.nth(j).tap();
        if (i === 0) {
          await saved();
          await page.reload();
          await page.locator(selector + '[aria-pressed=true]').waitFor();
        }
        if (step === 'survey' && i === 9) await page.fill('textarea', 'ภาษาไทย, "ยอดเยี่ยม"');
      }
      await click('.form-dock .primary-course');
    }
    await page.goto(base);
    await click('.illustrated-cover-start .illustrated-button');
    await page.fill('#entry-student-id', 'QA-00' + first);
    await page.locator('.illustrated-login-form input').nth(1).fill('นักศึกษาทดสอบ');
    await click('.illustrated-login-submit');
    await form('pre', 10, '.quiz-choice');
    // The starting score has its own moment before the confidence form.
    await click('.pre-test-result .primary-course');
    await form('before', 17, '.confidence-scale button');
    await check('lessons');
    await click('.knowledge-next-btn');
    await check('cases');
    const id = await page.evaluate(() => sessionStorage.getItem('cardiosim.active.v2'));
    async function finishCase(number, choose, mistakes = 0) {
      // Standalone unseeded game tests cover the room. Here resume each case at its real handoff to the course.
      const config = getGameCase('case-0' + number);
      const game = new CaseEngine(config);
      const starts = stageStarts.map((m) => {
        game.mission.jumpTo(m);
        return game.checkpoint(false);
      });
      game.mission.jumpTo('PATIENT_STABILIZED');
      const save = { ...game.checkpoint(), stageStarts: starts, phaseElapsed: 7000, elapsed: 90000 };
      // The current score policy reads the ledger; the plain count is only a total.
      save.score.mistakeCount = save.score.breakdown.otherMistakes = mistakes;
      const key = checkpointKey(config.id, 'round:' + id);
      await page.evaluate(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)), { key, save });
      await choose();
      await click('.saved-round-resume');
      await page.getByRole('button', { name: 'ดูผลภารกิจ' }).click();
      await click('.result-posttest');
    }
    await finishCase(first, () => page.locator('.scenario-cta').nth(first - 1).click(), 12);
    await check('report');
    assert.equal(await page.locator('.receive-cert').count(), 0);
    assert.equal(await page.locator('.stage-row').count(), 7);
    await click('.report-sheet .primary-course');
    await form('post', 10, '.quiz-choice');
    await form('after', 17, '.confidence-scale button');
    await form('survey', 10, '.confidence-scale button');
    await check('results');
    const savedRound = async () => page.evaluate(async id => (await import('/src/course/session.ts')).loadRound(id), id);
    const single = await savedRound();
    assert.deepEqual(Object.keys(single.telemetry.caseResults), ['case-0' + first]);
    assert.equal(single.telemetry.caseResults['case-0' + first].demoScore, 64);
    assert.equal(await page.locator('.receive-cert').count(), 0, 'one case below 70 earns no certificate');
    const second = 3 - first;
    const forCertificate = (verb, number) => page.getByRole('button', { name: `${verb}เคส ${number} เพื่อผ่านเกณฑ์เกียรติบัตร` }).click();
    await finishCase(second, () => forCertificate('เริ่ม', second));
    await check('results');
    assert.equal(await page.locator('.receive-cert').count(), 0, 'the average does not carry a case below 70');
    await finishCase(first, () => forCertificate('เล่นซ้ำ', first));
    await check('results');
    await click('.receive-cert');
    await click('.award-dialog [data-name-confirm]');
    await page.locator('#certificate-canvas img').evaluate((img) => img.decode());
    await page.pdf({
      path: dir + '/award-' + first + '.pdf',
      preferCSSPageSize: true,
      printBackground: true,
    });
    await page.keyboard.press('Escape');
    await page.reload();
    await page.getByText(/พิมพ์เกียรติบัตรอีกครั้ง/).waitFor();
    assert.equal((await savedRound()).telemetry.certificateDates.length, 1);
    assert.equal(await page.locator('.stage-row').count(), 14);
    // The retry exercise uses Case 1's own answer board once; both loops verify that each case has to pass.
    if (first === 1) {
      const meanBeforeRetry = 100;
      await page.getByLabel('เล่นซ้ำเคส 1 ด่าน 2').click();
      await page.locator('[data-mission="DIAGNOSIS"]').waitFor();
      await page.goto(base);
      await page.getByText(/พิมพ์เกียรติบัตรอีกครั้ง/).waitFor();
      // Leaving a retry preserves the first result. Finish a lower-scoring attempt and verify the handoff.
      assert.equal(parseFloat(await page.locator('.reward-score').innerText()), meanBeforeRetry);
      await page.getByLabel('เล่นซ้ำเคส 1 ด่าน 2').click();
      await page.locator('[data-mission="DIAGNOSIS"]').waitFor();
      const slots = getGameCase('case-01').missions.find(m => m.id === 'DIAGNOSIS').decision.slots;
      for (const [index, id] of [
        'diagnosis-output',
        'evidence-output',
        'diagnosis-gas',
        'evidence-gas',
        'diagnosis-fluid',
        'evidence-fluid',
        'diagnosis-electrolyte',
        'evidence-abdominal',
      ].entries()) {
        const slot = '[data-answer-slot=' + slots[index].id + ']';
        await click(slot);
        await page.locator(slot + '[aria-pressed=true]').waitFor();
        await page.locator('[data-answer-option=' + id + ']').press('Enter');
        await page.locator(slot + '.filled').waitFor();
      }
      await click('.mission-panel .primary:visible');
      await page.locator('.feedback.error').waitFor();
      await click('[data-answer-slot=evidence-4]');
      await page.locator('[data-answer-option=evidence-electrolyte]').press('Enter');
      await click('.mission-panel .primary:visible');
      await page.locator('.answer-slot.locked').first().waitFor();
      await click('.mission-panel .primary:visible');
      await page.locator('[data-course=results]').waitFor();
      assert.equal(parseFloat(await page.locator('.reward-score').innerText()), meanBeforeRetry - 1.5);
    }
    page.on('dialog', (dialog) => dialog.accept());
    const event = page.waitForEvent('download');
    await click('.personal-record summary');
    assert.equal(await page.getByRole('button', { name: 'ดาวน์โหลด JSON', exact: true }).count(), 0);
    await page.getByRole('button', { name: 'ดาวน์โหลด CSV', exact: true }).click();
    const file = await event;
    const [header, row] = (await import('node:fs')).readFileSync(await file.path(), 'utf8').trimStart().split('\r\n');
    // The synthetic survey includes quotes and a comma; preserve CSV quoting.
    const cells = [...row.matchAll(/(?:^|,)("(?:[^"]|"")*"|[^,]*)/g)].map(([, value]) =>
      value.startsWith('"') ? value.slice(1, -1).replace(/""/g, '"') : value);
    const record = Object.fromEntries(header.split(',').map((key, index) => [key, cells[index]]));
    assert.equal(Number(record.case1_retry_count), first === 1 ? 1 : 0);
    // Case 2 has a clean finish in both orders, including the required full retry.
    assert.equal((await savedRound()).telemetry.caseResults['case-02'].demoScore, 100);
    assert.equal(Number(record.case2_score), 100);
    assert.equal(Number(record.change_mean), 10);
    assert.equal(record.feedback, 'ภาษาไทย, "ยอดเยี่ยม"');
    assert.equal(record.issued.split('|').length, 1);
    assert.equal(record.pre_7, 'ก');
    await click('.trail-bar>button');
    // A finished round reopens from the lobby's Guest history.
    await page.locator('.illustrated-cover-start').waitFor();
    assert.equal(await adoptAsGuest(page, 'QA-00' + first), 1);
    await markGuestTab(page);
    await page.goto(base + '/?backend=1');
    const rows = await guestHistory(page);
    assert.equal(await rows.count(), 1);
    await rows.getByRole('button', { name: 'เปิดรอบนี้' }).click();
    await page.locator('[data-course="results"]').waitFor();
    await page.close();
    console.log('PASS certificate only after both cases pass, starting with Case', first);
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  server.kill();
}
