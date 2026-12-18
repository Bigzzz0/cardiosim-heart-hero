// Normal keyboard navigation through synthetic, paginated Admin reports.
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { startPrototype } from '../../server/backend-demo.mjs';
import { createBackendStore } from '../../server/backend-store.mjs';

const dir = await mkdtemp(join(tmpdir(), 'cardio-admin-pager-focus-'));
const dbPath = join(dir, 'fixture.sqlite');
let app, browser;
try {
  const store = createBackendStore(dbPath, { scope: 'demo' });
  try {
    store.addEvents({ id: 'demo:report-focus', email: 'report-focus@example.invalid', accountType: 'gmail' },
      Array.from({ length: 26 }, (_, i) => ({
        roundId: 'round-' + i, eventId: 'event-' + i, attemptId: 'entry-1', atMs: 1730000000000 + i,
        caseId: 'case-01', stageId: 'ASSESSMENT', kind: 'wrong_target', reason: 'wrong_target',
        itemId: 'bp', targetId: 'point-' + i,
      })));
  } finally { store.close(); }
  app = await startPrototype({ dbPath });
  browser = await chromium.launch({ executablePath: process.env.CARDIOSIM_CHROMIUM || undefined });
  for (const [width, height] of [[390, 844], [1440, 900]]) {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
    const auth = await page.request.post(app.origin + '/api/cardiosim/v1/auth/demo', {
      data: { account: 'admin' }, headers: { Origin: app.origin },
    });
    assert.equal(auth.status(), 200);
    // Permit ordinary loopback traffic only; hold one request to examine focus during loading.
    let pending;
    await page.route('**/*', async route => {
      const req = route.request(), url = new URL(req.url());
      if (url.origin !== app.origin) return route.abort();
      if (pending && req.method() === 'POST' && url.pathname.endsWith('/admin/' + pending.path) &&
          req.postDataJSON()[pending.field] === pending.offset) {
        const current = pending; pending = undefined;
        current.entered(); await current.pause;
        if (current.fail) return route.fulfill({ status: 503 });
      }
      return route.continue();
    });
    async function navigate({ path, field, offset, trigger, heading, fail = false }) {
      const pause = Promise.withResolvers(), entered = Promise.withResolvers();
      pending = { path, field, offset, fail, pause: pause.promise, entered: entered.resolve };
      await trigger.focus();
      await page.keyboard.press('Enter');
      try {
        const timeout = setTimeout(() => entered.reject(Error('No report request')), 7000);
        try { await entered.promise; } finally { clearTimeout(timeout); }
        assert.equal(await heading.evaluate(el => document.activeElement === el), true, 'loading left focus on body');
      } finally { pause.resolve(); }
    }
    await page.goto(app.origin + '/?backend-admin=1');
    const issues = page.getByRole('group', { name: 'หน้ารายการจุดที่พลาด' });
    const issueHeading = page.getByRole('heading', { name: 'จุดที่พลาด' });
    await navigate({ path: 'players', field: 'issueOffset', offset: 12,
      trigger: issues.getByRole('button', { name: 'ถัดไป' }), heading: issueHeading, fail: true });
    const restore = page.getByRole('button', { name: 'กลับหน้าที่ดูล่าสุด' });
    await restore.focus(); await page.keyboard.press('Enter');
    await issues.getByText('1–12 จาก 26').waitFor();
    assert.equal(await issueHeading.evaluate(el => document.activeElement === el), true);
    await navigate({ path: 'players', field: 'issueOffset', offset: 12,
      trigger: issues.getByRole('button', { name: 'ถัดไป' }), heading: issueHeading });
    await issues.getByText('13–24 จาก 26').waitFor();
    assert.equal(await issueHeading.evaluate(el => document.activeElement === el), true);
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => !!document.activeElement.closest('.ca-issues')), true);

    await page.getByTestId('admin-player').click();
    const rounds = page.getByRole('group', { name: 'หน้ารอบการเล่น' });
    const playerHeading = page.getByRole('heading', { name: 'report-focus@example.invalid' });
    await navigate({ path: 'player', field: 'roundOffset', offset: 25,
      trigger: rounds.getByRole('button', { name: 'ถัดไป' }), heading: playerHeading });
    await rounds.getByText('26–26 จาก 26').waitFor();
    assert.equal(await playerHeading.evaluate(el => document.activeElement === el), true);
    await page.keyboard.press('Tab');
    assert.equal(await page.getByRole('combobox', { name: 'รอบการเล่น' }).evaluate(el => el === document.activeElement), true);
    await page.close();
    console.log('Admin issue/round keyboard paging and failed issue-page recovery: ' + width + 'x' + height);
  }
} finally {
  await browser?.close();
  await app?.close();
  await rm(dir, { recursive: true, force: true });
}
