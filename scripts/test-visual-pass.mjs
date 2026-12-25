import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { adoptAsGuest, guestHistory, guestOwner, markGuestTab } from './qa/guest-lobby.mjs';
const port = 4215;
const base = 'http://127.0.0.1:' + port;
const server = spawn(
  process.execPath,
  ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
  { stdio: 'ignore' },
);
const browser = await chromium.launch({ args: ['--disable-webgl'] });
const out = 'screenshots/visual-pass';
const errors = [];
try {
  await mkdir(out, { recursive: true });
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(base)).ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  const p = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
  p.setDefaultTimeout(15000);
  p.on('pageerror', (e) => errors.push(e.message));
  const click = (selector) => p.locator(selector).first().click();
  const save = async (name) => {
    await p.evaluate(() => document.fonts.ready);
    await p.waitForTimeout(650);
    await p.screenshot({ path: out + '/' + name + '.jpg', quality: 88 });
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), name);
  };
  await p.goto(base);
  await save('cover');
  await click('.illustrated-cover-start .illustrated-button');
  await p.fill('#entry-student-id', 'QA-321');
  await p.locator('.illustrated-login-form input').nth(1).fill('นักศึกษาทดสอบ');
  await save('login');
  await click('.illustrated-login-submit');
  await p.locator('.quiz-choice').first().tap();
  await p.getByText('✓ บันทึกแล้ว', { exact: true }).waitFor();
  await click('.trail-bar button');
  await p.locator('.illustrated-cover-start').waitFor();
  assert.equal(await adoptAsGuest(p, 'QA-321'), 1);
  await markGuestTab(p);
  await p.goto(base + '/?backend=1');
  const rows = await guestHistory(p);
  assert.match(await rows.first().innerText(), /ก่อนเรียน · ข้อ 1/);
  await save('resume');
  await rows.first().getByRole('button', { name: 'เปิดรอบนี้' }).click();
  await p.locator('.quiz-choice[aria-pressed=true]').waitFor();
  await click('.grouped-item-map summary');
  await p.locator('.grouped-item-map nav button').nth(2).tap();
  await p.locator('.grouped-item-map nav').waitFor({ state: 'hidden' });
  assert.ok(await p.locator('[data-form-item="3"] [data-item-heading]').evaluate(node => node === document.activeElement));
  await p.evaluate(async guestOwner => {
    const m = await import('/src/course/session.ts');
    const s = m.start({ studentId: guestOwner, name: 'นักศึกษาทดสอบ' });
    for (const k of m.path) {
      if (k === 'cases') break;
      s.sent[k] = s.created;
    }
    s.step = 'cases';
    await m.saveRound(s);
    sessionStorage.setItem(m.activeKey, s.id);
  }, guestOwner);
  await p.reload();
  await p.locator('.scenario-cta').last().tap();
  await p.locator('.open-case').press('Enter');
  await p.waitForURL(/game.html\?case=case-02/);
  await p.locator('canvas').first().waitFor();
  for (const [width, height] of [
    [320, 640],
    [390, 844],
    [768, 1024],
    [1024, 768],
    [1280, 720],
    [1366, 768],
    [1440, 900],
  ]) {
    await p.setViewportSize({ width, height });
    await save('handover-' + width);
    const panel = await p.locator('.mission-panel').boundingBox();
    assert(
      panel &&
        panel.x >= 0 &&
        panel.x + panel.width <= width + 1 &&
        panel.y >= 0 &&
        panel.y + panel.height <= height + 1,
      JSON.stringify({ width, panel }),
    );
    if (width >= 1120) assert(panel.x > width * 0.59);
    if (width <= 390) {
      // The handover is a clipboard held up in front of the room; the title, clock and score above it stay readable.
      const title = await p.locator('.hud-objective').boundingBox(), score = await p.locator('.hud-score-tag').boundingBox();
      assert(panel.y >= Math.max(title.y + title.height, score.y + score.height), 'the briefing leaves the top bar clear');
      const cta = await p.locator('.mission-panel .full-primary').boundingBox();
      assert(cta && cta.height >= 44 && cta.y + cta.height <= height && cta.y > panel.y);
    }
    const toggle = await p.locator('.mission-toggle').boundingBox();
    assert(toggle && toggle.height >= 44 && toggle.width >= 44);
    if (width === 768) assert(toggle.y > 136);
  }
  await click('.mission-panel .full-primary');
  await click('[data-tool-id=interview]');
  await click('.hotspot-control:has(.talk-target)');
  await click('[data-question]');
  await click('.interview-reply');
  await save('conversation');
  assert.equal(await p.locator('.patient-vn-speech:visible').count(), 0);
  assert.equal(
    await p.locator('.vn-patient .speaker').evaluate((el) => getComputedStyle(el).color),
    'rgb(255, 255, 255)',
  );
  assert.deepEqual(errors, []);
  console.log(
    'PASS · resume, autosave, touch, question map, keyboard skip, seven handover sizes and one visible reply',
  );
} finally {
  await browser.close();
  server.kill();
}
