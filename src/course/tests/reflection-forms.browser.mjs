// Prepared for the coordinator's serialized browser lane. Requires its existing
// owned server; this file deliberately does not start or stop a server.
// CARDIOSIM_BASE_URL=http://127.0.0.1:<owned-port> node src/course/tests/reflection-forms.browser.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = process.env.CARDIOSIM_BASE_URL;
if (!base) throw new Error('Set CARDIOSIM_BASE_URL to the coordinator-owned stable app server');
assert.ok((await fetch(base, { signal: AbortSignal.timeout(10000) })).ok, 'owned server is ready');
const browser = await chromium.launch({ executablePath: process.env.CARDIOSIM_BROWSER_BINARY });
let passed = 0;
try {
  for (const viewport of [{ width: 1366, height: 768 }, { width: 1024, height: 768 }, { width: 768, height: 1024 }, { width: 390, height: 844 }]) {
    const context = await browser.newContext({ viewport, hasTouch: viewport.width !== 1366, reducedMotion: 'reduce' });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    console.log(`Checking ${viewport.width}x${viewport.height}`);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(base);
    const saved = () => page.getByText('✓ บันทึกแล้ว', { exact: true }).waitFor();
    const data = () => page.evaluate(async () => {
      const { activeKey, loadRound } = await import('/src/course/session.ts');
      return loadRound(sessionStorage.getItem(activeKey));
    });
    const seed = async (step, mode = '') => {
      await page.evaluate(async ({ step, mode }) => {
        const { activeKey, saveRound, start } = await import('/src/course/session.ts');
        const { knowledgeQuestions } = await import('/src/data/knowledgeVersions.ts');
        const { confidenceItems } = await import('/src/data/confidence.ts');
        const { ALL_SURVEY_ITEMS } = await import('/src/data/surveyData.ts');
        const round = start({ studentId: 'QA-REFLECTION-FORMS', name: 'Test Learner' });
        round.step = step;
        if (step === 'pre') {
          if (mode === 'legacy') round.versions.knowledge = 'final-1';
          round.cursor = 9;
          round.telemetry.preTestAnswers = Object.fromEntries(knowledgeQuestions('pre', round.versions.knowledge).map((q, index) =>
            [q.id, index < 3 ? q.options.find(o => o.key !== q.correctAnswer).key : q.correctAnswer]));
        } else {
          round.sent = { pre: round.created };
          if (step === 'after' || step === 'survey' || step === 'post') {
            for (const key of ['before', 'lessons', 'cases', 'report']) round.sent[key] = round.created;
            if (step !== 'post') round.sent.post = round.created;
            // One valid completed case preserves the existing Post-test route.
            // Receipts alone do not establish that a case was completed.
            round.telemetry.caseResults = { 'case-01': {
              caseId: 'case-01', completedAt: round.created, scoreStatus: 'demo', demoScore: 64,
              findings: [], attempts: 1, mistakes: 0, hints: 0, durationMs: 1000,
            } };
          }
          if (step === 'survey') round.sent.after = round.created;
          if (mode === 'missing') {
            round.cursor = step === 'survey' ? 9 : 16;
            if (step === 'survey') {
              round.telemetry.surveyScores = Object.fromEntries(ALL_SURVEY_ITEMS.filter(q => q.id !== 'q1').map(q => [q.id, 3]));
              round.telemetry.feedbackText = 'Saved optional note';
            } else {
              round.telemetry[step === 'before' ? 'confidenceBefore' : 'confidenceAfter'] =
                Object.fromEntries(confidenceItems.filter(q => q.id !== 2).map(q => [q.id, 5]));
            }
          }
        }
        await saveRound(round);
        sessionStorage.setItem(activeKey, round.id);
      }, { step, mode });
      await page.reload();
      await page.locator(`[data-course="${step}"]`).waitFor();
      await saved();
    };
    const noOverflow = async () => {
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'no horizontal page overflow');
      const ids = await page.locator('[id]').evaluateAll(nodes => nodes.map(n => n.id));
      assert.equal(new Set(ids).size, ids.length, 'all repeated form IDs are unique');
    };
    const mapTo = async id => {
      const details = page.locator('.grouped-item-map');
      await details.locator('summary').click();
      await details.getByRole('button', { name: new RegExp(`^ข้อ ${id} `) }).click();
      await saved();
    };

    // Every question is on one page. Both knowledge versions yield
    // the same deliberately constructed 7/10 fixture under their own keys.
    for (const version of ['current', 'legacy']) {
      await seed('pre', version);
      assert.equal(await page.locator('[data-form-item] .quiz-options').count(), 10);
      await page.getByRole('button', { name: 'ยืนยันและส่ง' }).evaluate(button => { button.click(); button.click(); });
      const score = page.getByRole('heading', { name: 'คะแนนก่อนเรียน 7 / 10', exact: true });
      await score.waitFor();
      await saved();
      const submitted = await data();
      assert.equal(submitted.step, 'pre');
      assert.equal(submitted.telemetry.preTestScore, 7);
      assert.ok(submitted.sent.pre);
      assert.equal(await page.locator('[data-course="before"]').count(), 0);
      assert.equal(await score.evaluate(node => document.activeElement === node), true);
      if (viewport.width === 1024) await page.setViewportSize({ width: 768, height: 1024 });
      await page.reload();
      await score.waitFor();
      await saved();
      const restored = await data();
      assert.equal(restored.sent.pre, submitted.sent.pre);
      assert.deepEqual(restored.telemetry.preTestAnswers, submitted.telemetry.preTestAnswers);
      assert.equal(restored.versions.knowledge, submitted.versions.knowledge);
      await page.getByRole('button', { name: 'ไปประเมินความมั่นใจก่อนเรียน', exact: true }).focus();
      await page.keyboard.press('Enter');
      await page.locator('[data-course="before"]').waitFor();
      await saved();
      await page.reload();
      await page.locator('[data-course="before"]').waitFor();
      assert.equal(await page.locator('.pre-test-result').count(), 0);
      assert.equal((await data()).telemetry.preTestScore, 7);
      await noOverflow();
      passed++;
    }
    await page.setViewportSize(viewport);
    await seed('post');
    assert.equal(await page.locator('[data-form-item] .quiz-options').count(), 10, 'Post-test shows every question');
    assert.equal(await page.getByRole('button', { name: /ถัดไป/ }).count(), 0, 'nothing to page through');

    for (const step of ['before', 'after']) {
      await seed(step);
      assert.equal(await page.locator('[data-form-item]').count(), 17);
      const first = page.getByRole('toolbar', { name: 'ข้อ 1 ระดับความมั่นใจ 0 ถึง 10', exact: true });
      const second = page.getByRole('toolbar', { name: 'ข้อ 2 ระดับความมั่นใจ 0 ถึง 10', exact: true });
      for (const scale of [first, second]) assert.equal(await scale.locator('[tabindex="0"]').count(), 1);
      await first.getByRole('button', { name: '0', exact: true }).focus();
      await page.keyboard.press('End');
      assert.equal(await first.locator('[aria-pressed="true"]').count(), 0, 'focus does not select');
      await page.keyboard.press('Home');
      await page.keyboard.press('Enter');
      await saved();
      await second.getByRole('button', { name: '0', exact: true }).focus();
      await page.keyboard.press('End');
      await page.keyboard.press('Enter');
      await saved();
      await page.reload();
      assert.equal(await first.getByRole('button', { name: '0', exact: true }).getAttribute('aria-pressed'), 'true');
      assert.equal(await second.getByRole('button', { name: '10', exact: true }).getAttribute('aria-pressed'), 'true');
      await noOverflow();

      await seed(step, 'missing');
      assert.equal(await page.getByRole('button', { name: 'ยืนยันและส่ง' }).count(), 0);
      await page.getByRole('button', { name: 'ไปข้อที่ยังไม่ตอบ' }).click();
      await page.locator('[data-form-item="2"][data-flagged]').waitFor();
      assert.ok(await page.locator('[data-form-item="2"]').evaluate(node => { const box = node.getBoundingClientRect(); return box.top >= 0 && box.top < innerHeight / 2; }), 'the open question comes into view');
      assert.equal(await page.locator('[data-form-item="2"] [data-item-heading]').evaluate(node => node === document.activeElement), true);
      assert.equal((await data()).telemetry[step === 'before' ? 'confidenceBefore' : 'confidenceAfter'][1], 5);
      await page.getByRole('toolbar', { name: 'ข้อ 2 ระดับความมั่นใจ 0 ถึง 10', exact: true }).getByRole('button', { name: '0', exact: true }).click();
      await saved();
      await mapTo(17);
      await page.getByRole('button', { name: 'ยืนยันและส่ง' }).click();
      await page.locator(`[data-course="${step === 'before' ? 'lessons' : 'survey'}"]`).waitFor();
      passed++;
      console.log(`PASS ${step} ${viewport.width}x${viewport.height}`);
    }

    await seed('survey', 'missing');
    await page.getByRole('textbox', { name: 'ข้อเสนอแนะเพิ่มเติม (ถ้ามี)' }).fill('Saved optional note with edits');
    await saved();
    await page.reload();
    assert.equal(await page.getByRole('textbox', { name: 'ข้อเสนอแนะเพิ่มเติม (ถ้ามี)' }).inputValue(), 'Saved optional note with edits');
    await page.getByRole('button', { name: 'ไปข้อที่ยังไม่ตอบ' }).click();
    await page.locator('[data-form-item="1"][data-flagged]').waitFor();
    const survey1 = page.getByRole('toolbar', { name: 'ข้อ 1 ระดับความพึงพอใจ 1 ถึง 5', exact: true });
    await survey1.getByRole('button', { name: /^5 / }).focus();
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    await saved();
    assert.equal(await survey1.getByRole('button', { name: '1 มีความพึงพอใจน้อยที่สุด', exact: true }).getAttribute('aria-pressed'), 'true');
    const survey2 = page.getByRole('toolbar', { name: 'ข้อ 2 ระดับความพึงพอใจ 1 ถึง 5', exact: true });
    await survey2.getByRole('button', { name: /^1 / }).focus();
    await page.keyboard.press('Home');
    await page.keyboard.press('Enter');
    await saved();
    await page.setViewportSize({ width: viewport.height, height: viewport.width });
    await noOverflow();
    await page.reload();
    const surveySaved = await data();
    assert.equal(surveySaved.telemetry.surveyScores.q1, 1);
    assert.equal(surveySaved.telemetry.surveyScores.q2, 5);
    assert.equal(surveySaved.telemetry.feedbackText, 'Saved optional note with edits');
    await mapTo(10);
    await page.getByRole('button', { name: 'ยืนยันและส่ง' }).click();
    await page.locator('[data-course="results"]').waitFor();
    assert.deepEqual(errors, [], 'no unhandled page errors');
    passed++;
    await context.close();
  }
  console.log(`PASS: ${passed} reflection form scenarios across four viewports`);
} finally { await browser.close(); }
