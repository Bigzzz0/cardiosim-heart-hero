import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const cacheDir = await mkdtemp(join(tmpdir(), 'cardiosim-practice-history-'));
const server = await createServer({ cacheDir, server: { host: '127.0.0.1', port: 0, open: false, hmr: false, watch: null } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.CARDIOSIM_BROWSER_BINARY });
  const page = await browser.newPage({ reducedMotion: 'reduce', viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(10000);
  const origin = server.resolvedUrls.local[0];
  await page.goto(origin);
  await page.evaluate(async () => {
    const { checkpointKey, saveResults } = await import('/src/types/courseProgress.ts');
    const { getGameCase } = await import('/src/game/cases/index.ts');
    const { CaseEngine } = await import('/src/game/core/CaseEngine.ts');
    const { parseCheckpoint } = await import('/src/game/core/checkpoint.ts');
    const config = getGameCase('case-01');
    const game = new CaseEngine(config);
    game.mission.jumpTo('CASE_SUMMARY');
    // The final room snapshot may persist even when the course's result write fails.
    const snapshot = game.checkpoint();
    snapshot.score.completionTime = 0;
    const raw = JSON.stringify(snapshot);
    if (!parseCheckpoint(raw, config)) throw Error('Invalid room checkpoint fixture');
    localStorage.setItem(checkpointKey(config.id, 'practice-history'), raw);
    if (!saveResults('practice-history', { 'case-02': {
      caseId: 'case-02', completedAt: '2026-12-01T10:00:00Z', clinicalStatus: 'simulation',
      durationMs: 1000, attempts: 1, mistakes: 0, hints: 0, findings: [],
      demoScore: null, scoreStatus: 'unscored',
    } })) throw Error('Failed to seed practice fixture');
  });
  await page.reload();
  await page.getByRole('button', { name: 'เล่นต่อ · ประวัติ' }).click();
  await page.getByRole('textbox', { name: 'รหัสนักศึกษา' }).fill('practice-history');
  await page.getByRole('button', { name: 'ค้นหารอบเรียน' }).click();
  const practice = page.getByRole('button', { name: 'เคส 2 · ทบทวน' });
  await practice.waitFor();
  // Exercise the visible history action to create the real game-return bridge.
  await page.route('**/game.html?from=web&case=case-02', route => route.fulfill({ body: 'Practice entry' }));
  await practice.click();
  await page.waitForURL('**/game.html?from=web&case=case-02');
  await page.goto(new URL('?stage=POSTTEST', origin).href);
  await page.getByRole('heading', { name: 'เลือกเคสผู้ป่วย' }).waitFor();
  const practiceBadge = page.locator('#case-file-case-02 .scenario-progress-badge');
  await practiceBadge.getByText('ฝึกแล้ว · ไม่คิดคะแนน').waitFor();
  assert.doesNotMatch(await practiceBadge.innerText(), /จบแล้ว|\/100/);
  const quickLinks = page.getByRole('navigation', { name: 'ไปที่แฟ้มเคส' });
  await quickLinks.getByRole('link', { name: /เคส 2.*ฝึกแล้ว · ไม่คิดคะแนน/ }).waitFor();
  const checkpointCard = page.locator('#case-file-case-01');
  await checkpointCard.locator('.scenario-progress-badge').getByText('มีจุดเล่นต่อ').waitFor();
  await checkpointCard.getByRole('button', { name: 'เล่นต่อสถานการณ์ที่ 1' }).waitFor();
  await quickLinks.getByRole('link', { name: /เคส 1.*มีจุดเล่นต่อ/ }).waitFor();
  await page.getByText(/จบเคสที่มีคะแนนจำลอง 1 เคสเพื่อทำแบบทดสอบหลังเรียน/).waitFor();
  assert.equal(await page.getByRole('heading', { name: 'แบบทดสอบหลังเรียน · รอบเดิม' }).count(), 0);
  await checkpointCard.getByRole('button', { name: 'เล่นต่อสถานการณ์ที่ 1' }).click();
  await page.getByRole('button', { name: 'เล่นต่อจากจุดบันทึก' }).waitFor();
  await page.goto(new URL('?stage=POSTTEST', origin).href);
  await checkpointCard.locator('.scenario-progress-badge').getByText('มีจุดเล่นต่อ').waitFor();
  await page.evaluate(async () => {
    const { readResults, saveResults } = await import('/src/types/courseProgress.ts');
    const results = readResults('practice-history');
    results['case-01'] = { ...results['case-02'], caseId: 'case-01', scoreStatus: 'demo', demoScore: 0 };
    if (!saveResults('practice-history', results)) throw Error('Failed to seed scored fixture');
  });
  await page.goto(new URL('?stage=SCENARIO_SELECT', origin).href);
  await page.locator('#case-file-case-01 .scenario-progress-badge').getByText('คะแนนจำลอง 0/100').waitFor();
  await practiceBadge.getByText('ฝึกแล้ว · ไม่คิดคะแนน').waitFor();
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `no horizontal overflow at ${width}px`);
    const badgesFit = await page.locator('.scenario-progress-badge').evaluateAll(badges =>
      badges.every(badge => {
        const card = badge.closest('.scenario-card').getBoundingClientRect();
        const rect = badge.getBoundingClientRect();
        return rect.left >= card.left && rect.right <= card.right;
      }));
    assert.ok(badgesFit, `badges fit inside their cards at ${width}px`);
  }
  await page.goto(new URL('?stage=POSTTEST', origin).href);
  await page.getByRole('heading', { name: 'แบบทดสอบหลังเรียน · รอบเดิม' }).waitFor();
  console.log('PASS checkpoint-only, unscored practice and committed demo result stay distinct, and only the committed result unlocks the post-test');
} finally {
  await browser?.close();
  await server.close();
}
