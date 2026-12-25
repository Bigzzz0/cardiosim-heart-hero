// Every screen from a small phone to a large monitor: readable letters, reachable points, nothing cut off or stacked.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { CaseEngine } from '../src/game/core/CaseEngine.ts';
import { verticalSlice } from '../src/game/cases/verticalSlice.ts';
import { checkpointKey } from '../src/types/courseProgress.ts';

const sizes = [[320, 568], [360, 640], [390, 844], [568, 320], [667, 375], [844, 390], [932, 430], [768, 1024], [1024, 768], [1280, 720], [1366, 768], [1920, 1080], [2560, 1440]];
const missions = ['ASSESSMENT', 'ABC_ASSESSMENT', 'DIAGNOSIS', 'NURSING_INTERVENTION', 'MEDICATION', 'IO_BALANCE', 'ECG_PLACEMENT', 'EMERGENCY_TREATMENT'];
const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
let browser;

const points = { ASSESSMENT: ['chest', 'arm', 'finger', 'leg'], ABC_ASSESSMENT: ['head', 'chest', 'wrist'] };
const fit = needed => {
  const shown = node => {
    const box = node.getBoundingClientRect(), style = getComputedStyle(node);
    return box.width > 1 && box.height > 1 && style.visibility !== 'hidden' && Number(style.opacity) > .05
      && box.bottom > 0 && box.top < innerHeight && !node.closest('.bedside-sr, .sr-only, [aria-hidden="true"], .monitor, svg');
  };
  const small = new Set();
  const words = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (words.nextNode()) {
    const text = words.currentNode.textContent.trim(), node = words.currentNode.parentElement;
    if (text.length < 2 || !shown(node)) continue;
    const size = parseFloat(getComputedStyle(node).fontSize);
    if (size > 0 && size < 11.5) small.add(`${size}px ${text.slice(0, 24)}`);
  }
  const buttons = [...document.querySelectorAll('.mission-panel > .mission-actions button')].filter(shown);
  const stacked = [], outside = [];
  buttons.forEach((button, i) => {
    const a = button.getBoundingClientRect();
    if (a.left < -1 || a.right > innerWidth + 1 || a.bottom > innerHeight + 1) outside.push(button.textContent);
    for (const other of buttons.slice(i + 1)) {
      const b = other.getBoundingClientRect();
      if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 6 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 6) stacked.push(button.textContent + ' / ' + other.textContent);
    }
  });
  const covered = [...document.querySelectorAll('[data-patient-hotspot]')].filter(node => {
    if (!needed.includes(node.dataset.patientHotspot)) return false;
    const box = node.getBoundingClientRect();
    const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    return top?.closest('[data-patient-hotspot]') !== node;
  }).map(node => node.dataset.patientHotspot);
  // The fixed pieces around the room each keep their own space.
  const pieces = ['.header-center .hud-phase, .header-center h1', '.hud-emergency', '.hud-timer', '.monitor:not(.is-extended)', '.mission-panel.mode-field', '.mission-panel .mission-actions', '.toolbar', '.form-dock .grouped-item-map summary', '.form-dock > button']
    .map(name => [name, document.querySelector(name)])
    .filter(([, node]) => node?.checkVisibility({ visibilityProperty: true, opacityProperty: true })).map(([name, node]) => [name, node.getBoundingClientRect(), node])
    // Tucked away behind a full board is not on screen.
    .filter(([, box, node]) => box.width > 1 && node.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)));
  const overlapping = pieces.flatMap(([name, a], i) => pieces.slice(i + 1).filter(([, b]) =>
    Math.min(a.right, b.right) - Math.max(a.left, b.left) > 6 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 6).map(([other]) => `${name} / ${other}`));
  const board = document.querySelector('.ecg-mobile-procedure:not(.ecg-keyboard-procedure)')?.getBoundingClientRect();
  const cutLetters = board?.width ? [...document.querySelectorAll('.ecg-mobile-target')].filter(node => {
    const box = node.getBoundingClientRect();
    return box.width && (box.left < board.left || box.right > board.right);
  }).map(node => node.textContent) : [];
  // The ECG answers sit in one glance under the trace.
  const cutRhythms = [...document.querySelectorAll('.rhythm-cards label')].filter(node => {
    let list = node.parentElement;
    while (list && !(/auto|scroll/.test(getComputedStyle(list).overflowY) && list.scrollHeight > list.clientHeight + 1)) list = list.parentElement;
    return node.getBoundingClientRect().bottom > (list ? list.getBoundingClientRect().bottom : innerHeight) + 1;
  }).map(node => node.textContent);
  const work = document.querySelector('.mission-panel')?.getBoundingClientRect();
  return { small: [...small], stacked, outside, covered, overlapping, cutLetters, cutRhythms, workHeight: work ? work.height / innerHeight : 1,
    sideways: document.documentElement.scrollWidth - innerWidth, root: parseFloat(getComputedStyle(document.documentElement).fontSize) };
};

try {
  await server.listen();
  const origin = server.resolvedUrls.local[0];
  browser = await chromium.launch({
    args: ['--disable-webgl'], channel: process.env.CARDIOSIM_BROWSER_CHANNEL || undefined,
    executablePath: process.env.CARDIOSIM_BROWSER_CHANNEL ? undefined : process.env.CARDIOSIM_CHROMIUM || undefined,
  });
  // FIT_SIZES=320x568,360x640 checks only those.
  const wanted = process.env.FIT_SIZES?.split(',');
  for (const [width, height] of sizes.filter(([w, h]) => !wanted || wanted.includes(`${w}x${h}`))) {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: width < 1100, reducedMotion: 'reduce' });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const check = async (name, extra = () => {}) => {
      const label = `${width}x${height} ${name}`, found = await page.evaluate(fit, points[name] ?? []);
      assert.ok(found.sideways <= 1, `${label} scrolls sideways by ${found.sideways}`);
      assert.deepEqual(found.small, [], `${label} has letters too small to read`);
      assert.deepEqual(found.outside, [], `${label} has buttons off the screen`);
      assert.deepEqual(found.stacked, [], `${label} has buttons on top of each other`);
      assert.deepEqual(found.overlapping, [], `${label} has pieces covering each other`);
      assert.deepEqual(found.cutLetters, [], `${label} cuts off ECG letters`);
      assert.deepEqual(found.cutRhythms, [], `${label} cuts off the ECG answers`);
      extra(found, label);
    };

    for (const step of ['pre', 'before', 'cases', 'survey', 'results']) {
      await page.goto(origin);
      await page.evaluate(async step => {
        const { path, saveRound, start, activeKey } = await import('/src/course/session.ts');
        const round = start({ name: 'ผู้เรียนทดสอบ', studentId: 'QA-FIT-' + step });
        round.step = step;
        for (const before of path.slice(0, path.indexOf(step))) round.sent[before] = round.created;
        await saveRound(round);
        sessionStorage.setItem(activeKey, round.id);
      }, step);
      await page.reload();
      await page.locator(`[data-course="${step}"]`).waitFor();
      await check(step, ({ root }, label) => {
        if (width <= 1440) assert.equal(root, 16, label);
        else assert.ok(root >= 21, `${label} stays at ${root}px on a big monitor`);
      });
    }

    for (const mission of missions) {
      const game = new CaseEngine(verticalSlice);
      game.mission.jumpTo(mission);
      const save = game.checkpoint();
      if (mission === 'ECG_PLACEMENT') save.ecgPreparation = { version: 1, completed: ['cotton', 'alcohol', 'gel'] };
      await page.goto(origin + 'game.html');
      await page.evaluate(({ key, save }) => { localStorage.clear(); localStorage.setItem(key, JSON.stringify(save)); }, { key: checkpointKey(save.caseId), save });
      await page.reload();
      const resume = page.locator('.saved-round-resume');
      await resume.waitFor();
      const seen = await resume.evaluate(node => node.getBoundingClientRect().bottom <= innerHeight);
      assert.ok(seen, `${width}x${height} hides the button back into the round`);
      await resume.click();
      await page.locator(`main[data-mission="${mission}"]`).waitFor();
      await page.waitForTimeout(350);
      await check(mission, ({ covered, workHeight }, label) => {
        if (mission.endsWith('ASSESSMENT')) assert.deepEqual(covered, [], `${label} hides exam points`);
        else if (mission !== 'ECG_PLACEMENT') assert.ok(workHeight >= .5, `${label} leaves only ${Math.round(workHeight * 100)}% of the height for the work`);
      });
    }
    assert.deepEqual(errors, []);
    await context.close();
    console.log(`PASS ${width}x${height}`);
  }
} finally {
  await browser?.close();
  await server.close();
}
