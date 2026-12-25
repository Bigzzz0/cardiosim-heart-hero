import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const cacheDir = await mkdtemp(join(tmpdir(), 'cardiosim-certificate-'));
const server = await createServer({ cacheDir, server: { host: '127.0.0.1', port: 4281, hmr: false, watch: null } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.CARDIOSIM_BROWSER_BINARY });
  const profiles = [
    { width: 844, height: 320, reducedMotion: 'reduce', overflowing: true },
    { width: 390, height: 320, reducedMotion: 'no-preference', overflowing: true },
    { width: 390, height: 640, reducedMotion: 'no-preference' },
    { width: 768, height: 1024, reducedMotion: 'no-preference' },
    { width: 1280, height: 720, reducedMotion: 'no-preference' },
  ];
  for (const { width, height, reducedMotion, overflowing } of profiles) {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(server.resolvedUrls.local[0]);
    await page.evaluate(async () => {
      const { activeKey, path, saveRound, start } = await import('/src/course/session.ts');
      const { confidenceItems } = await import('/src/data/confidence.ts');
      const { ALL_SURVEY_ITEMS } = await import('/src/data/surveyData.ts');
      const { PRETEST_QUESTIONS } = await import('/src/data/preTestData.ts');
      const { POSTTEST_QUESTIONS } = await import('/src/data/postTestData.ts');
      const round = start({ studentId: 'QA-CERT-ACTIONS', name: 'นักศึกษาทดสอบ' });
      round.step = 'results';
      round.sent = Object.fromEntries(path.slice(0, -1).map(step => [step, round.created]));
      const responses = (items, value) => Object.fromEntries(items.map(item => [item.id, value(item)]));
      Object.assign(round.telemetry, {
        preTestAnswers: responses(PRETEST_QUESTIONS, q => q.options[0].key),
        postTestAnswers: responses(POSTTEST_QUESTIONS, q => q.options[0].key),
        confidenceBefore: responses(confidenceItems, () => 5),
        confidenceAfter: responses(confidenceItems, () => 5),
        surveyScores: responses(ALL_SURVEY_ITEMS, () => 3),
        caseResults: Object.fromEntries(['case-01', 'case-02'].map(caseId => [caseId, {
          caseId, scoreStatus: 'demo', demoScore: 100, completedAt: round.created,
          findings: [], attempts: 7, mistakes: 0, hints: 0, durationMs: 1000,
        }])),
      });
      await saveRound(round);
      sessionStorage.setItem(activeKey, round.id);
    });
    await page.reload();
    const receive = page.getByRole('button', { name: 'รับเกียรติบัตร', exact: true });
    const reprint = page.getByRole('button', { name: 'พิมพ์เกียรติบัตรอีกครั้ง', exact: true });
    const dialog = page.getByRole('dialog', { name: 'เกียรติบัตร CardioSim' });
    const close = dialog.getByRole('button', { name: 'ปิด', exact: true });
    const print = dialog.getByRole('button', { name: 'พิมพ์ / บันทึก PDF' });
    await receive.press('Enter');
    await dialog.waitFor();
    const name = dialog.getByLabel('ชื่อ–นามสกุล');
    assert.equal(await name.inputValue(), 'นักศึกษาทดสอบ', 'the name already given is only checked, not asked again');
    await name.fill('นักศึกษา ทดสอบแล้ว');
    await name.press('Enter');
    await page.waitForFunction(() => document.querySelector('.award-tools .primary-course')?.disabled === false);
    const metrics = await dialog.evaluate(node => {
      node.scrollTop = node.scrollHeight;
      const root = node.getBoundingClientRect();
      const actions = [...node.querySelectorAll('.award-tools button')].map(button => {
        const rect = button.getBoundingClientRect();
        return { top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right };
      });
      return { position: node.scrollTop, viewport: root.toJSON(), actions };
    });
    if (overflowing) assert.ok(metrics.position > 0, 'expected to exercise a scrolled certificate');
    assert.ok(metrics.actions.every(button => button.top >= metrics.viewport.top &&
      button.bottom <= metrics.viewport.bottom && button.left >= metrics.viewport.left &&
      button.right <= metrics.viewport.right), JSON.stringify(metrics));

    await page.evaluate(() => {
      window.printed = 0;
      window.print = () => window.printed++;
    });
    await print.press('Enter');
    assert.equal(await page.evaluate(() => window.printed), 1);
    assert.equal(await dialog.locator('#certificate-canvas strong').textContent(), 'นักศึกษา ทดสอบแล้ว');
    assert.ok(Math.abs(await dialog.evaluate(node => node.scrollTop) - metrics.position) <= 2,
      'using a sticky action must not jump away from the certificate position');
    await page.emulateMedia({ media: 'print' });
    assert.equal(await dialog.locator('.award-tools').evaluate(node => getComputedStyle(node).display), 'none');
    assert.equal(await dialog.locator('#certificate-canvas').isVisible(), true);
    if (width === 844) {
      const pdf = await page.pdf({ preferCSSPageSize: true });
      assert.equal(pdf.toString('latin1').match(/\/Type \/Page\b/g)?.length, 1);
    }
    await page.emulateMedia({ media: 'screen' });
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    await page.waitForFunction(() => document.activeElement.matches('.receive-cert'));
    await reprint.press('Enter');
    await dialog.waitFor();
    await close.click();
    await dialog.waitFor({ state: 'hidden' });
    await page.waitForFunction(() => document.activeElement.matches('.receive-cert'));
    assert.deepEqual(errors, []);
    await page.close();
    console.log(`PASS scrolled certificate actions, print display and restored focus at ${width}×${height}`);
  }
} finally {
  await browser?.close();
  await server.close();
}
