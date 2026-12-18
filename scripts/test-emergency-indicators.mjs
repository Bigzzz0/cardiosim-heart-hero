// CARDIOSIM_CHROMIUM=/path/to/chromium node --import tsx scripts/test-emergency-indicators.mjs
// Optional: CARDIOSIM_EMERGENCY_EVIDENCE=/directory writes real synthetic-game screenshots.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { CaseEngine } from '../src/game/core/CaseEngine.ts';
import { getGameCase } from '../src/game/cases/index.ts';
import { checkpointKey } from '../src/types/courseProgress.ts';

const alertName = 'Emergency · ภาวะฉุกเฉิน';
const transition = 'EMERGENCY_TRANSITION';
const active = [transition, 'ABC_ASSESSMENT', 'ECG_PLACEMENT', 'ECG_INTERPRETATION', 'EMERGENCY_TREATMENT'];
const cases = ['case-01', 'case-02'];
const evidence = process.env.CARDIOSIM_EMERGENCY_EVIDENCE;
if (evidence) await mkdir(evidence, { recursive: true });
const failures = [];

function checkpoint(caseId, step) {
  const game = new CaseEngine(getGameCase(caseId));
  assert(game.mission.jumpTo(step));
  return game.checkpoint();
}

// Check the one-shot arrival at the engine boundary, independent of browser/CI speed.
for (const caseId of cases) {
  const engine = new CaseEngine(getGameCase(caseId));
  engine.restore(checkpoint(caseId, transition));
  assert(engine.emergency.alarm);
  const beforeScore = structuredClone(engine.score.data);
  engine.update(4999);
  assert.equal(engine.mission.current.id, transition);
  engine.update(1);
  assert.equal(engine.mission.current.id, 'ABC_ASSESSMENT');
  assert(engine.emergency.alarm);
  assert.deepEqual(engine.score.data, beforeScore, 'the passive warning must not score a response');
}

// Check text ranges themselves (not just the box) so a 1px/clipped label cannot pass.
function audit({ transition }) {
  const root = document.querySelector('.hud-emergency');
  const room = document.querySelector('.room-alert');
  const failures = [];
  const box = n => n?.getBoundingClientRect();
  const visible = r => r && r.width > 0 && r.height > 0;
  const txt = el => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return Array.from(range.getClientRects()).filter(visible);
  };
  const fits = (a, b) => a.left >= b.left - 1 && a.right <= b.right + 1 &&
    a.top >= b.top - 1 && a.bottom <= b.bottom + 1;
  const overlaps = (a, b) => visible(a) && visible(b) &&
    Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
    Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
  const viewport = { left: 0, right: innerWidth, top: 0, bottom: innerHeight };
  const check = (pass, message) => { if (!pass) failures.push(message); };
  // Compare label color with every stop in its rendered badge fill, including gradient extremes.
  const rgb = value => (value.match(/rgba?\(([^)]*)\)/g) || []).map(c => c.match(/[\d.]+/g).map(Number));
  const luminance = ([r, g, b]) => [r, g, b].map(n => n / 255)
    .map(n => n <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4)
    .reduce((v, n, i) => v + n * [.2126, .7152, .0722][i], 0);
  const badge = box(root);
  check(visible(badge) && fits(badge, viewport), 'badge outside viewport');
  const label = [...root.querySelectorAll('*')].find(el => !el.children.length && el.textContent.trim() === 'EMERGENCY');
  check(label && txt(label).length > 0 && txt(label).every(rect => fits(rect, badge)), 'missing or clipped EMERGENCY label');
  if (label) {
    const surface = getComputedStyle(root);
    const ink = rgb(getComputedStyle(label).color)[0];
    const stops = rgb(surface.backgroundImage === 'none' ? surface.backgroundColor : surface.backgroundImage);
    check(ink && stops.length && stops.every(color => {
      if ((color[3] ?? 1) !== 1) return false;
      const a = luminance(ink), b = luminance(color);
      return (Math.max(a, b) + .05) / (Math.min(a, b) + .05) >= 4.5;
    }), 'badge text contrast below 4.5:1 or non-opaque text surface');
  }
  const art = [...root.querySelectorAll('[aria-hidden=true]')].find(el => visible(box(el)));
  check(art && fits(box(art), badge), 'missing, clipped or non-decorative badge icon');
  if (label && art) check(!txt(label).some(r => overlaps(r, box(art))), 'badge icon over text');
  for (const sel of ['.header-center', '.brand', '.hud-status-group', '.hud-clock', '.hud-utilities']) {
    check(!overlaps(badge, box(document.querySelector(sel))), 'badge over ' + sel);
  }
  if (transition && room) {
    const rect = box(room);
    check(visible(rect) && fits(rect, viewport), 'room warning outside viewport');
    check(!overlaps(rect, badge), 'room warning over HUD badge');
    for (const sel of ['.monitor', '.mission-toggle', '.mission-panel button']) {
      for (const control of document.querySelectorAll(sel)) {
        check(!overlaps(rect, box(control)), 'room warning over ' + sel);
      }
    }
    const walker = document.createTreeWalker(room, NodeFilter.SHOW_TEXT);
    let count = 0;
    while (walker.nextNode()) {
      const n = walker.currentNode;
      if (!n.textContent.trim() || n.parentElement.closest('[aria-hidden=true],svg')) continue;
      count++;
      check(txt(n).length > 0 && txt(n).every(r => fits(r, rect)), 'room warning text clipped: ' + n.textContent.trim());
    }
    check(count > 0, 'no visible warning copy');
  }
  for (const node of [root, room].filter(Boolean)) {
    const reduce = document.documentElement.classList.contains('course-reduced') || matchMedia('(prefers-reduced-motion: reduce)').matches;
    const effects = node.getAnimations({ subtree: true }).map(a => a.effect?.getTiming()).filter(Boolean);
    check(effects.every(t => t.iterations <= 1), 'repeating motion on emergency status');
    if (reduce) check(effects.every(t => Number(t.duration) <= 1 || t.iterations === 0), 'moving emergency status with reduced motion');
  }
  return failures;
}

const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
let browser;
try {
  await server.listen();
  const address = server.httpServer?.address();
  assert(address && typeof address === 'object');
  browser = await chromium.launch({ args: ['--disable-webgl'],
    executablePath: process.env.CARDIOSIM_CHROMIUM || process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined });
  for (const [width, height, reducedMotion, transitionOnly = false] of [
    [320, 640, 'reduce'], [568, 320, 'reduce'], [820, 1180, 'saved'], [1280, 800, 'no-preference'],
    [568, 220, 'reduce', true], [844, 390, 'reduce', true],
  ]) {
    for (const caseId of cases) {
      for (const step of transitionOnly ? [transition] : [
        ...(width === 320 ? ['IO_BALANCE'] : []), ...active, ...(width === 320 ? ['PATIENT_STABILIZED'] : []),
      ]) {
        const save = checkpoint(caseId, step);
        const touch = width < 1024;
        const page = await browser.newPage({ viewport: { width, height }, reducedMotion: reducedMotion === 'saved' ? 'no-preference' : reducedMotion, isMobile: touch, hasTouch: touch });
        const key = caseId + '-' + width + 'x' + height + '-' + step;
        const handleError = e => { failures.push(key + ': ' + e.message); console.error(failures.at(-1)); };
        page.on('pageerror', handleError);
        try {
          page.setDefaultTimeout(12000);
          await page.addInitScript(({ id, save, reduce }) => {
            localStorage.setItem(id, JSON.stringify(save));
            if (reduce) localStorage.setItem('cardiosim.preferences.v1', JSON.stringify({ volume: .45, muted: false, reduced: true }));
          }, { id: checkpointKey(save.caseId), save, reduce: reducedMotion === 'saved' });
          await page.goto('http://127.0.0.1:' + address.port + '/game.html?case=' + caseId);
          const resume = page.locator('.saved-round-resume');
          if (touch) await resume.tap(); else await resume.click();
          await page.locator('main[data-mission="' + step + '"]').waitFor();
          const badge = page.getByRole('status', { name: alertName, exact: true });
          const room = page.locator('.room-alert');
          if (active.includes(step)) {
            await badge.waitFor();
            assert.equal(await badge.count(), 1);
            if (step === transition) {
              await room.waitFor();
              assert.equal(await room.getAttribute('role'), 'status');
              const text = (await room.innerText()).replace(/\s+/g, ' ');
              for (const fragment of ['ฉุกเฉิน', 'ผู้ป่วยทรุดลง', 'เตรียมประเมิน ABC',
                caseId === 'case-01' ? 'สังเกตค่าออกซิเจน' : 'ความดันกำลังลดลง']) {
                assert(text.includes(fragment), 'missing warning: ' + fragment);
              }
            } else assert.equal(await room.count(), 0);
            for (const message of await page.evaluate(audit, { transition: step === transition })) handleError(new Error(message));
            if (evidence && step === transition) {
              // Wait for type/arrival art to settle without extending or pausing the actual game clock.
              await page.evaluate(() => document.fonts.ready);
              await badge.screenshot({ path: join(evidence, key + '-badge.png'), animations: 'allow' });
              await page.screenshot({ path: join(evidence, key + '.png'), animations: 'allow' });
            }
          } else {
            assert.equal(await badge.count(), 0);
            assert.equal(await room.count(), 0);
          }
        } catch (e) { handleError(e); } finally { await page.close(); }
      }
      console.log(caseId + ' ' + width + '×' + height + ': checked emergency presentations');
    }
  }
  assert.deepEqual(failures, []);
} finally {
  await browser?.close();
  await server.close();
}
