import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const server = await createServer({ server: { host: '127.0.0.1', port: 4254, hmr: false, watch: null } });
const profiles = [
  { width: 360, height: 640, reducedMotion: 'no-preference' },
  { width: 1280, height: 720, reducedMotion: 'no-preference' },
  { width: 844, height: 320, reducedMotion: 'no-preference' },
  { width: 768, height: 1024, reducedMotion: 'reduce' },
  { width: 360, height: 640, reducedMotion: 'no-preference', inGame: true },
];
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.CARDIOSIM_BROWSER_BINARY });
  for (const { width, height, reducedMotion, inGame } of profiles) {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion });
    page.setDefaultTimeout(7000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(server.resolvedUrls.local[0]);
    await page.evaluate(async (reduced) => {
      const { activeKey, saveRound, start } = await import('/src/course/session.ts');
      const { setPreference } = await import('/src/course/preferences.ts');
      setPreference({ reduced });
      const round = start({ studentId: 'QA-LESSON-MOTION', name: 'นักศึกษาทดสอบ' });
      round.step = 'lessons';
      await saveRound(round);
      sessionStorage.setItem(activeKey, round.id);
    }, !!inGame);
    await page.reload();
    await page.locator('.knowledge-sheet-frame').waitFor();
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.allSettled(document.querySelector('main').getAnimations().map(animation => animation.finished));
      window.lessonTurns = [];
      document.addEventListener('animationstart', (event) => {
        if (event.animationName === 'lesson-page-turn') window.lessonTurns.push(event.target.dataset.turn);
      });
    });
    const motion = inGame || reducedMotion === 'reduce' ? 'none' : 'lesson-page-turn';
    const title = page.locator('#knowledge-sheet-title');
    const turns = page.locator('.lesson-page-content');
    const activate = async (control) => width <= 360 ? control.click() : control.press('Enter');

    async function checkView() {
      await page.waitForFunction(() => document.activeElement.id === 'knowledge-sheet-title');
      const geometry = await title.evaluate((heading) => {
        const frame = heading.closest('.knowledge-sheet-frame');
        const border = parseFloat(getComputedStyle(frame).borderTopWidth);
        const clip = parseFloat(getComputedStyle(frame, '::before').top);
        const rect = heading.getBoundingClientRect();
        return {
          clipTop: frame.getBoundingClientRect().top + border + clip,
          titleTop: rect.top,
          titleBottom: rect.bottom,
          viewportHeight: innerHeight,
          noOverflow: document.documentElement.scrollWidth <= innerWidth,
        };
      });
      assert.ok(geometry.clipTop >= 0 && geometry.titleTop >= 0 &&
        geometry.titleBottom <= geometry.viewportHeight && geometry.noOverflow,
      `Navigation must keep the clipboard top and focused heading on screen: ${JSON.stringify(geometry)}`);
      assert.equal(await turns.evaluate(node => getComputedStyle(node).animationName), motion);
      await turns.evaluate(node => Promise.allSettled(node.getAnimations().map(animation => animation.finished)));
    }

    await activate(page.locator('[data-knowledge-topic="3"]'));
    await checkView();
    await page.getByRole('button', { name: 'บันทึกว่าอ่านหัวข้อนี้แล้ว' }).press('Enter');
    await activate(page.getByRole('button', { name: /^หัวข้อก่อนหน้า/ }));
    await checkView();
    await activate(page.locator('[data-knowledge-topic="2"]'));
    await checkView();
    assert.deepEqual(await page.evaluate(() => window.lessonTurns), motion === 'none' ? [] : ['forward', 'backward'],
      'Only chapter changes animate, not mark-read actions or reselecting the same chapter');
    assert.deepEqual(errors, []);
    await page.close();
    console.log(`PASS chapter navigation at ${width}×${height} with ${inGame ? 'in-game reduced motion' : reducedMotion}`);
  }
} finally {
  await browser?.close();
  await server.close();
}
