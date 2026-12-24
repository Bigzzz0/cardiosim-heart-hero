import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const cacheDir = await mkdtemp(join(tmpdir(), 'cardiosim-result-review-'));
const server = await createServer({ cacheDir, server: { host: '127.0.0.1', port: 4251, hmr: false, watch: null } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.CARDIOSIM_BROWSER_BINARY });
  for (const viewport of [{ width: 360, height: 640 }, { width: 1280, height: 720 }]) {
    const page = await browser.newPage({ viewport, reducedMotion: 'reduce' });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(server.resolvedUrls.local[0]);
    await page.evaluate(async () => {
      const { activeKey, saveRound, start } = await import('/src/course/session.ts');
      const { confidenceItems } = await import('/src/data/confidence.ts');
      const round = start({ studentId: 'QA-RESULTS', name: 'ผู้ทดสอบ' });
      round.step = 'results';
      round.telemetry.preTestScore = 0;
      round.telemetry.postTestScore = 5;
      round.telemetry.learningGain = 0.5;
      // Only the first confidence domain is complete; zero is a valid response.
      for (const item of confidenceItems.filter(item => item.domain === 0)) {
        round.telemetry.confidenceBefore[item.id] = 0;
        round.telemetry.confidenceAfter[item.id] = 6;
      }
      round.telemetry.confidenceBefore[6] = 0; // One answer in the second domain; not a complete mean.
      for (const caseId of ['case-01', 'case-02']) {
        const first = caseId === 'case-01';
        round.telemetry.caseResults[caseId] = {
          caseId, completedAt: round.updated, scoreStatus: 'demo', findings: [],
          attempts: 7, durationMs: 7000, mistakes: Number(first), hints: Number(!first), demoScore: first ? 97 : 98,
          stages: Array.from({ length: 7 }, (_, i) => ({
            stage: i + 1, attempts: 1, durationMs: 1000, practice: first && i === 3 ? ['practice item'] : [],
            mistakes: Number(first && i === 0), hints: Number(!first && i === 6),
            score: first && !i ? 97 : !first && i === 6 ? 98 : 100,
          })),
        };
      }
      await saveRound(round);
      sessionStorage.setItem(activeKey, round.id);
    });
    await page.reload();
    const recommendations = page.locator('.review-note');
    const journal = page.getByRole('group', { name: 'เปิดสมุดรายเคส' });
    const first = page.getByRole('region', { name: 'ด่านของเคส 1' });
    const second = page.getByRole('region', { name: 'ด่านของเคส 2' });
    await first.waitFor();
    const knowledge = page.getByRole('region', { name: 'คะแนนแบบทดสอบก่อนและหลังเรียน' });
    const confidence = page.getByRole('region', { name: 'ความมั่นใจที่ประเมินด้วยตนเอง' });
    const satisfaction = page.getByRole('region', { name: 'ความพึงพอใจที่ประเมินด้วยตนเอง' });
    await satisfaction.getByText('ไม่มีคำตอบแบบประเมินในรอบนี้').waitFor();
    assert.doesNotMatch(await satisfaction.innerText(), /เฉลี่ย|\/ 5/, 'missing survey must not look like a score');
    await knowledge.getByText(/Learning Gain.*0\.50/).waitFor();
    assert.deepEqual(await knowledge.locator('.compare-row strong').allTextContents(), ['0', '5']);
    assert.deepEqual(await page.locator('.reward-summary dd').allTextContents(), ['0 / 10', '5 / 10', '+5']);
    const jumps = page.getByRole('navigation', { name: 'ไปที่ผลการเรียน' });
    for (const [label, region] of [['แบบทดสอบ', knowledge], ['ความมั่นใจ', confidence], ['ความพึงพอใจ', satisfaction]]) {
      await jumps.getByRole('button', { name: label }).press('Enter');
      assert.ok(await region.locator('h2').evaluate(el => document.activeElement === el));
    }
    assert.equal(await knowledge.locator('.compare-row em').first().evaluate(el => el.style.width), '0%');
    await confidence.getByText(/ไม่ใช่คะแนนทดสอบทักษะ/).waitFor();
    const overall = confidence.locator('.compare-row').first();
    assert.deepEqual(await overall.locator('strong').allTextContents(), ['ตอบ 6 จาก 17 ข้อ', 'ตอบ 5 จาก 17 ข้อ']);
    assert.equal(await overall.locator('em').count(), 0, 'missing values should not draw zero-valued bars');
    assert.deepEqual(await confidence.locator('.compare-row').nth(1).locator('strong').allTextContents(), ['0', '6']);
    const partialDomain = confidence.locator('.compare-row').nth(2);
    assert.deepEqual(await partialDomain.locator('strong').allTextContents(), ['ตอบ 1 จาก 3 ข้อ', 'ไม่มีข้อมูล']);
    assert.equal(await partialDomain.locator('em, .result-delta').count(), 0, 'partial data must not create a mean or change');
    const mixed = first.locator('.stage-row').nth(3);
    assert.match(await mixed.innerText(), /1 รายการ.*ไม่คิดคะแนน/);
    assert.equal(await mixed.locator('b').innerText(), '100%', 'mixed stage retains its demo score');
    assert.match(await page.locator('.end-hero').innerText(), /คะแนนจำลอง.*สองเคส/);
    assert.match(await page.locator('.end-hero').innerText(), /รอผู้เชี่ยวชาญตรวจรับรอง/);
    assert.equal(await second.isVisible(), false);
    assert.equal(await page.locator('.journal-summary').count(), 0, 'local detail must not be replaced by cloud totals');
    assert.equal(await recommendations.getByRole('button').count(), 2, 'one shortcut per case with missed stages');
    const shortcut = recommendations.getByRole('button', { name: /เคส 2.*จัดการภาวะฉุกเฉิน/ });
    if (viewport.width < 500) await shortcut.click();
    else await shortcut.press('Enter');
    await second.waitFor();
    const current = journal.getByRole('button', { name: /เคส 2/ });
    assert.equal(await current.getAttribute('aria-pressed'), 'true');
    assert.equal(await current.evaluate(node => node === document.activeElement), true);
    assert.equal(await second.locator('.stage-row').count(), 1);
    assert.match(await second.locator('.stage-row').innerText(), /7\. จัดการภาวะฉุกเฉิน/);
    assert.equal(await second.locator('.stage-row').evaluate(node => node.getBoundingClientRect().bottom <= innerHeight), true);
    await page.keyboard.press('Tab');
    const reset = second.getByRole('button', { name: 'ดูทุกด่าน' });
    assert.equal(await reset.evaluate(node => node === document.activeElement), true);
    await reset.press('Enter');
    assert.equal(await second.locator('.stage-row').count(), 7);
    await recommendations.getByRole('button', { name: /เคส 1.*ประเมินผู้ป่วย/ }).press('Space');
    await first.waitFor();
    assert.equal(await first.locator('.stage-row').count(), 1);
    assert.match(await first.locator('.stage-row').innerText(), /ตอบผิด 1/);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    // A clean single-case round must not get an empty recommendation or lose the optional case.
    await page.evaluate(async () => {
      const { activeKey, loadRound, saveRound } = await import('/src/course/session.ts');
      const round = await loadRound(sessionStorage.getItem(activeKey));
      const results = round.telemetry.caseResults;
      delete results['case-01'];
      Object.assign(results['case-02'], { hints: 0, demoScore: 100 });
      // A record-only stage has no scored attempt, yet the penalty counter defaults to 100.
      Object.assign(results['case-02'].stages[6], { hints: 0, attempts: 0, score: 100, practice: ['a', 'b', 'c', 'd'] });
      await saveRound(round);
    });
    await page.reload();
    await second.waitFor();
    assert.equal(await recommendations.count(), 0);
    assert.equal(await second.locator('.stage-row').count(), 7);
    const practice = second.locator('.stage-row').last();
    assert.match(await practice.innerText(), /4 รายการ.*ไม่คิดคะแนน/);
    assert.doesNotMatch(await practice.innerText(), /%|ผ่าน/);
    assert.equal(parseFloat(await page.locator('.reward-score').innerText()), 100);
    assert.equal(await page.getByRole('button', { name: /ลองเล่นเคส 1/ }).isEnabled(), true);
    await page.evaluate(async () => {
      const { activeKey, loadRound, saveRound } = await import('/src/course/session.ts');
      const round = await loadRound(sessionStorage.getItem(activeKey));
      const results = round.telemetry.caseResults;
      results['case-01'] = { ...results['case-02'], caseId: 'case-01', scoreStatus: 'unscored', demoScore: null };
      await saveRound(round);
    });
    await page.reload();
    await journal.getByRole('button', { name: /เคส 1.*ไม่คิดคะแนน/ }).click();
    await first.waitFor();
    assert.equal(await first.locator('.stage-row').count(), 7);
    assert.doesNotMatch(await first.innerText(), /%|ผ่าน/);
    assert.equal(parseFloat(await page.locator('.reward-score').innerText()), 100);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.evaluate(async () => {
      const { activeKey, loadRound, saveRound } = await import('/src/course/session.ts');
      const round = await loadRound(sessionStorage.getItem(activeKey));
      const results = round.telemetry.caseResults;
      delete results['case-02'];
      delete results['case-01'].stages;
      Object.assign(results['case-01'], { cloudSummary: true, attempts: 5, mistakes: 0, hints: 2, durationMs: 64400 });
      round.telemetry.preTestScore = 10;
      delete round.telemetry.learningGain;
      round.telemetry.surveyScores = { q1: 5 };
      await saveRound(round);
    });
    await page.reload();
    await first.waitFor();
    assert.match(await first.innerText(), /ข้อมูลที่ซิงก์มีเฉพาะผลรวม/);
    const summary = first.locator('.journal-summary');
    assert.deepEqual(await summary.locator('dd').allTextContents(), ['5 ครั้ง', '0 ครั้ง', '2 ครั้ง', '1 นาที 4 วิ']);
    const columns = await summary.evaluate(node => getComputedStyle(node).gridTemplateColumns.split(' ').length);
    assert.equal(columns, viewport.width < 640 ? 2 : 4, 'keep a balanced grid');
    assert.equal(await first.getByRole('button').count(), 0, 'summary-only cases cannot offer stage retries');
    assert.doesNotMatch(await first.innerText(), /%|ผ่าน/);
    assert.match(await page.locator('.end-hero').innerText(), /ยังไม่มีคะแนนจำลอง/);
    await knowledge.getByText(/คำนวณไม่ได้ เพราะคะแนนก่อนเรียนเต็ม/).waitFor();
    await satisfaction.getByText('ความพึงพอใจเฉลี่ยเฉพาะข้อที่ตอบ 5.00 / 5', { exact: true }).waitFor();
    await satisfaction.getByText('มีคำตอบ 1 จาก 10 ข้อ · ข้อมูลไม่ครบ', { exact: true }).waitFor();
    await page.evaluate(async () => {
      const { activeKey, loadRound, saveRound } = await import('/src/course/session.ts');
      const round = await loadRound(sessionStorage.getItem(activeKey));
      const { confidenceItems } = await import('/src/data/confidence.ts');
      round.telemetry.confidenceBefore = Object.fromEntries(confidenceItems.map(({ id }) => [id, 0]));
      round.telemetry.confidenceAfter = Object.fromEntries(confidenceItems.map(({ id }) => [id, 10]));
      delete round.telemetry.postTestScore;
      round.telemetry.surveyScores = Object.fromEntries(Array.from({ length: 10 }, (_, i) =>
        ['q' + (i + 1), i === 9 ? 5 : 4]));
      await saveRound(round);
    });
    await page.reload();
    await knowledge.getByText(/ต้องมีคะแนนทั้งก่อนและหลังเรียน/).waitFor();
    assert.deepEqual(await overall.locator('strong').allTextContents(), ['0', '10']);
    assert.equal(await overall.locator('.result-delta').innerText(), 'เพิ่มขึ้น 10');
    await satisfaction.getByText('ความพึงพอใจเฉลี่ย 4.10 / 5', { exact: true }).waitFor();
    await satisfaction.getByText('มีคำตอบครบ 10 ข้อ', { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    // The same journal appears before the post-test. Keep details scoped to the selected case.
    await page.evaluate(async () => {
      const { activeKey, loadRound, saveRound } = await import('/src/course/session.ts');
      const round = await loadRound(sessionStorage.getItem(activeKey));
      round.step = 'report';
      const results = round.telemetry.caseResults;
      results['case-02'] = {
        ...results['case-01'], caseId: 'case-02', scoreStatus: 'demo', demoScore: 97,
        attempts: 12, mistakes: 1, hints: 0, durationMs: 7000,
      };
      await saveRound(round);
    });
    await page.reload();
    await second.waitFor();
    assert.deepEqual(await second.locator('.journal-summary dd').allTextContents(), ['12 ครั้ง', '1 ครั้ง', '0 ครั้ง', '7 วิ']);
    assert.equal(await page.getByRole('button', { name: 'ไปแบบทดสอบหลังเรียน' }).isEnabled(), true);
    await journal.getByRole('button', { name: /เคส 1.*ไม่คิดคะแนน/ }).click();
    assert.deepEqual(await summary.locator('dd').allTextContents(), ['5 ครั้ง', '0 ครั้ง', '2 ครั้ง', '1 นาที 4 วิ']);
    assert.equal(await second.isVisible(), false);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.deepEqual(errors, []);
    await page.close();
    console.log(`PASS results review, focus, practice, demo labels synced case summaries and satisfaction coverage at ${viewport.width}×${viewport.height}`);
  }
} finally {
  await browser?.close();
  await server.close();
}
