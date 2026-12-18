import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const cacheDir = await mkdtemp(join(tmpdir(), 'cardiosim-lesson-refresh-'));
const server = await createServer({ cacheDir, server: { host: '127.0.0.1', port: 0, open: false, watch: null, hmr: false } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.CARDIOSIM_BROWSER_BINARY });
  for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 720 }]) {
    const context = await browser.newContext({ viewport, reducedMotion: 'reduce' });
    const errors = [];
    await context.route('https://fonts.googleapis.com/**', route => route.abort());
    await context.route('https://fonts.gstatic.com/**', route => route.abort());
    const origin = server.resolvedUrls.local[0];
    const a = await context.newPage();
    const b = await context.newPage();
    for (const page of [a, b]) {
      page.setDefaultTimeout(12000);
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(origin);
    }
    const id = await a.evaluate(async () => {
      const { start, saveRound } = await import('/src/course/session.ts');
      const round = start({ studentId: 'QA-LESSON-RELOAD', name: 'ผู้เรียนทดสอบ' });
      Object.assign(round, { step: 'lessons', selectedLesson: 1, reviewed: [1] });
      await saveRound(round);
      return round.id;
    });
    const saved = page => page.getByText('✓ บันทึกแล้ว', { exact: true });
    for (const page of [a, b]) {
      await page.evaluate(async id => {
        const { activeKey } = await import('/src/course/session.ts');
        sessionStorage.setItem(activeKey, id);
      }, id);
      await page.reload();
      await saved(page).waitFor();
    }
    const checkedTopics = page => page.locator('[data-knowledge-topic] .knowledge-topic-status.is-done')
      .evaluateAll(nodes => nodes.map(node => Number(node.closest('button').dataset.knowledgeTopic)));
    const mark = page => page.locator('.knowledge-review-button');
    const open = async (page, topic) => {
      await page.locator('[data-knowledge-topic="' + topic + '"]').click();
      await saved(page).waitFor();
    };
    // B saves two chapters while A is looking at its original copy of the same lesson hub.
    for (const topic of [2, 5]) {
      await open(b, topic);
      await mark(b).click();
      await saved(b).waitFor();
    }
    await mark(a).click();
    const conflict = a.getByRole('alert').filter({ hasText: 'อีกแท็บ' });
    await conflict.waitFor();
    a.once('dialog', dialog => dialog.accept());
    await conflict.getByRole('button', { name: 'โหลดรอบล่าสุด' }).click();
    await saved(a).waitFor();
    const restored = {
      chapter: await a.locator('.knowledge-sheet').getAttribute('data-polished-lesson'),
      reviewed: await checkedTopics(a),
      pressed: await mark(a).getAttribute('aria-pressed'),
    };
    await open(a, 3);
    await mark(a).click();
    await saved(a).waitFor();
    await a.reload();
    await saved(a).waitFor();
    assert.deepEqual({ restored, persisted: await checkedTopics(a) }, {
      restored: { chapter: '5', reviewed: [1, 2, 5], pressed: 'true' }, persisted: [1, 2, 3, 5],
    }, 'reload the authoritative lesson, then preserve all previous read markers on the next save');
    assert.equal(await a.locator('.knowledge-sheet').getAttribute('data-polished-lesson'), '3');
    // An unread-only filter in B must not leave the index empty if A has
    // since reviewed everything and the filter control is no longer offered.
    await b.locator('.knowledge-filter').click();
    for (const topic of [4, 6]) {
      await open(a, topic);
      await mark(a).click();
      await saved(a).waitFor();
    }
    await b.locator('[data-knowledge-topic="3"]').click();
    const secondConflict = b.getByRole('alert').filter({ hasText: 'อีกแท็บ' });
    await secondConflict.waitFor();
    b.once('dialog', dialog => dialog.accept());
    await secondConflict.getByRole('button', { name: 'โหลดรอบล่าสุด' }).click();
    await saved(b).waitFor();
    assert.deepEqual(await checkedTopics(b), [1, 2, 3, 4, 5, 6]);
    assert.equal(await b.locator('.knowledge-filter').count(), 0);
    assert.deepEqual(errors, []);
    await context.close();
    console.log('PASS two-tab lesson reload and subsequent saved review at ' + viewport.width + '×' + viewport.height);
  }
} finally {
  await browser?.close();
  await server.close();
  await rm(cacheDir, { recursive: true, force: true });
}
