import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const server = await createServer({ server: { host: '127.0.0.1', port: 0, open: false } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.CARDIOSIM_BROWSER_BINARY });
  const page = await browser.newPage({ reducedMotion: 'reduce', viewport: { width: 390, height: 844 } });
  const origin = server.resolvedUrls.local[0];
  await page.goto(origin);
  await page.evaluate(async () => {
    const { saveResults } = await import('/src/types/courseProgress.ts');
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
  await page.route('**/game.html?*', route => route.fulfill({ body: 'Practice entry' }));
  await practice.click();
  await page.waitForURL('**/game.html?from=web&case=case-02');
  await page.goto(new URL('?stage=POSTTEST', origin).href);
  await page.getByRole('heading', { name: 'เลือกเคสผู้ป่วย' }).waitFor();
  assert.equal(await page.getByRole('heading', { name: 'แบบทดสอบหลังเรียน · รอบเดิม' }).count(), 0);
  console.log('PASS unscored Case 02 history survives reload and does not unlock a post-test');
} finally {
  await browser?.close();
  await server.close();
}
