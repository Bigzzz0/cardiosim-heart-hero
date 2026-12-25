// The three mini-games in the real pages: fair stars, a shelf that remembers, any way in or out, and a case score that never moves.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { CaseEngine } from '../src/game/core/CaseEngine.ts';
import { getGameCase } from '../src/game/cases/index.ts';
import { checkpointKey } from '../src/types/courseProgress.ts';
import { install } from './minigame-bots.mjs';

const only = process.argv[2] ?? '';
const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
let browser;
let base;

const phase = (page, value, timeout = 20_000) => page.waitForFunction(value => document.querySelector('.mini-stage')?.dataset.phase === value, value, { timeout });
const stars = page => page.locator('.mini-stars [data-lit]').count();
const points = async page => Number(await page.locator('[data-mini-points]').getAttribute('data-mini-points'));
const active = page => page.evaluate(() => {
  const node = document.activeElement;
  return node.dataset.miniOpen ?? (node.closest('.mini-stage') ? 'stage' : node.tagName);
});

async function newPage(options = {}) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, reducedMotion: 'no-preference', ...options });
  page.setDefaultTimeout(30_000);
  page.setDefaultNavigationTimeout(60_000);
  page.errors = [];
  page.on('pageerror', error => page.errors.push(error.message));
  return page;
}
const close = async page => { assert.deepEqual(page.errors, []); await page.close(); };

/** The case map of a player who has reached the cases. */
async function shelf(options) {
  const page = await newPage(options);
  const code = [];
  page.on('request', request => { if (/minigames\/(Stage|DripGame|BeatGame|TriageGame)/.test(request.url())) code.push(request.url()); });
  await page.goto(base);
  await page.evaluate(async () => {
    const { activeKey, saveRound, start } = await import('/src/course/session.ts');
    const round = start({ studentId: 'qa-mini', name: 'นักศึกษาทดสอบ' });
    round.step = 'cases';
    await saveRound(round);
    sessionStorage.setItem(activeKey, round.id);
  });
  await page.reload();
  await page.locator('.mini-shelf').waitFor();
  assert.deepEqual(code, [], 'the games load only when one is opened');
  return page;
}

/** One stage of the patient room, continued from its checkpoint. */
async function room(caseId, mission, options) {
  const game = new CaseEngine(getGameCase(caseId));
  game.mission.jumpTo(mission);
  const save = game.checkpoint();
  const page = await newPage(options);
  await page.addInitScript(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)), { key: checkpointKey(save.caseId), save });
  await page.goto(`${base}game.html?case=${caseId}`);
  await page.locator('.saved-round-resume').click();
  await page.locator('.mini-invite').waitFor();
  assert.equal(await page.locator('.mini-stage').count(), 0, 'a mini-game never opens by itself');
  page.saved = () => page.evaluate(key => { const { score, mission, completedMissions, decisions } = JSON.parse(localStorage.getItem(key)); return { score, mission, completedMissions, decisions }; }, checkpointKey(save.caseId));
  return page;
}

async function play(page, id, skill) {
  const relaxed = await page.locator('.mini-relaxed input').isChecked().catch(() => false);
  await page.evaluate(install, { id, skill, relaxed });
  await page.locator('.mini-go').click();
  await phase(page, 'result', 130_000);
  const result = { points: await points(page), stars: await stars(page) };
  console.log(`  ${id} ${skill}${relaxed ? ' relaxed' : ''}: ${result.points} points, ${result.stars} stars`);
  return result;
}

const checks = {
  /** Good play earns three stars, the shelf shows them and a lazy round afterwards takes none away. */
  async stars() {
    await Promise.all(['drip', 'beat', 'triage'].map(async id => {
      const page = await shelf();
      const card = page.locator(`[data-mini-open="${id}"]`);
      await card.getByRole('img', { name: 'ยังไม่มีดาว' }).waitFor();
      await card.click();
      await page.locator('.mini-card').waitFor();
      assert.equal((await play(page, id, 'good')).stars, 3);
      await page.locator('.mini-outcome .mini-soft').click();
      await page.locator('.mini-stage').waitFor({ state: 'detached' });
      assert.equal(await active(page), id, 'focus returns to the card that opened the game');
      await card.getByRole('img', { name: 'ดาวที่ได้ 3 จาก 3' }).waitFor();
      await card.click();
      assert.ok((await play(page, id, 'lazy')).stars <= 1);
      // Replaying from the result starts a clean round.
      await page.locator('.mini-outcome .mini-go').click();
      await phase(page, 'play');
      assert.equal(await page.locator('.mini-track').getAttribute('aria-valuenow'), '0');
      await page.locator('.mini-top [aria-label="ปิดมินิเกม"]').click();
      await page.locator('.mini-stage').waitFor({ state: 'detached' });
      await card.getByRole('img', { name: 'ดาวที่ได้ 3 จาก 3' }).waitFor();
      await close(page);
    }));
  },

  /** In a stage: the round of the case stays as it was, and the clock of the game stops whenever the player is away. */
  async room() {
    for (const [caseId, mission, id] of [['case-01', 'ABC_ASSESSMENT', 'triage'], ['case-02', 'MEDICATION', 'drip']]) {
      const page = await room(caseId, mission);
      const before = await page.saved();
      const invite = page.locator('.mini-invite');
      await invite.press('Enter');
      await page.locator('.mini-card').waitFor();
      assert.equal(await page.locator('main').getAttribute('data-game-paused'), 'true', 'the case clock waits');
      for (let i = 0; i < 6; i += 1) { await page.keyboard.press('Tab'); assert.notEqual(await active(page), id, 'focus stays inside the stage'); }
      await page.locator('.mini-card .mini-go').press('Enter');
      await phase(page, 'play');
      await page.keyboard.press('p');
      await phase(page, 'pause');
      const time = () => page.locator(id === 'drip' ? '.dial-time' : '.triage-game .mini-timer > i').evaluate(node => node.textContent + node.style.transform);
      const stopped = await time();
      await page.waitForTimeout(1300);
      assert.equal(await time(), stopped, 'a paused clock stands still');
      await page.keyboard.press('Enter');
      await phase(page, 'play');
      await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: true }); document.dispatchEvent(new Event('visibilitychange')); });
      await phase(page, 'pause');
      await page.evaluate(() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); });
      await page.waitForTimeout(400);
      assert.equal(await page.locator('.mini-stage').getAttribute('data-phase'), 'pause', 'coming back waits for the player');
      await page.keyboard.press('Enter');
      if (id === 'triage') { assert.equal((await play2(page, id)).stars, 3); }
      else { await phase(page, 'play'); await page.keyboard.press('Escape'); await phase(page, 'pause'); }
      await page.keyboard.press('Escape');
      await page.locator('.mini-stage').waitFor({ state: 'detached' });
      assert.equal(await active(page), id);
      assert.equal(await page.locator('main').getAttribute('data-game-paused'), 'false');
      assert.equal(await page.locator('main').getAttribute('data-mission'), mission);
      assert.equal(await page.locator('main').getAttribute('data-mistakes'), '0');
      assert.deepEqual(await page.saved(), before, 'the case round is untouched');
      await close(page);
    }
  },

  /** The way in is reachable on every screen and never sits on another button. */
  async sticker() {
    const stages = [['case-01', 'ABC_ASSESSMENT'], ['case-01', 'ECG_INTERPRETATION'], ['case-02', 'MEDICATION']];
    for (const [width, height] of [[320, 568], [390, 844], [667, 375], [820, 1180], [1280, 720]]) {
      await Promise.all(stages.map(async ([caseId, mission]) => {
        const page = await room(caseId, mission, { viewport: { width, height }, hasTouch: width < 1100, reducedMotion: 'reduce' });
        await page.waitForTimeout(400);
        const found = await page.evaluate(() => {
          const node = document.querySelector('.mini-invite');
          const a = node.getBoundingClientRect();
          const under = [...document.querySelectorAll('button:not(.mini-invite)')].filter(other => {
            const b = other.getBoundingClientRect();
            return b.width && getComputedStyle(other).visibility !== 'hidden' && !other.closest('[inert], [aria-hidden="true"]')
              && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 3 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 3
              && document.elementsFromPoint((Math.max(a.left, b.left) + Math.min(a.right, b.right)) / 2, (Math.max(a.top, b.top) + Math.min(a.bottom, b.bottom)) / 2).includes(other);
          }).map(other => other.textContent || other.ariaLabel);
          return { size: Math.min(a.width, a.height), inside: a.left >= 0 && a.top >= 0 && a.right <= innerWidth && a.bottom <= innerHeight,
            top: node.contains(document.elementFromPoint(a.left + a.width / 2, a.top + a.height / 2)), under };
        });
        assert.ok(found.size >= 44 && found.inside && found.top && !found.under.length, `${mission} ${width}x${height}: ${JSON.stringify(found)}`);
        await close(page);
      }));
    }
  },

  /** Each game from start to answer without a pointer. */
  async keyboard() {
    const page = await shelf();
    const start = async id => {
      await page.locator(`[data-mini-open="${id}"]`).press('Enter');
      await page.locator('.mini-card').waitFor();
      await page.keyboard.press('Enter');
      await phase(page, 'play');
    };
    const leave = async () => { await page.keyboard.press('Escape'); await phase(page, 'pause'); await page.keyboard.press('Escape'); await page.locator('.mini-stage').waitFor({ state: 'detached' }); };

    await start('drip');
    for (let i = 0; i < 5; i += 1) await page.keyboard.press('Shift+ArrowUp');
    assert.equal(Number(await page.locator('.drip-game').getAttribute('data-clamp')).toFixed(2), '0.15');
    await page.keyboard.press('ArrowDown');
    assert.ok(Number(await page.locator('.drip-game').getAttribute('data-clamp')) < .15);
    await leave();

    await start('beat');
    for (const round of ['1', '2']) {
      await page.locator(`.beat-game[data-round="${round}"][data-step="tap"]`).waitFor();
      await page.waitForFunction(() => Number(document.querySelector('.beat-game').dataset.clock) > .9);
      await page.keyboard.press('Space');
      await page.locator('.beat-word').waitFor({ timeout: 2000 });
      await page.locator('.beat-game[data-step="answer"]').waitFor();
      const regular = await page.locator('.beat-game').getAttribute('data-regular') === 'true';
      await page.keyboard.press(regular ? 'ArrowLeft' : 'ArrowRight');
      await page.locator('.beat-reveal[data-right="true"]').waitFor({ timeout: 2000 });
    }
    await leave();

    await start('triage');
    for (let i = 0; i < 8; i += 1) {
      const game = page.locator(`.triage-game[data-turn="${i}"][data-due]`);
      const kind = await game.getAttribute('data-kind');
      const letter = await game.getAttribute('data-due');
      if (kind === 'sort') await page.keyboard.press(letter);
      else await page.keyboard.press(await page.locator('.triage-card').first().getAttribute('data-letter') === letter ? 'ArrowLeft' : 'ArrowRight');
    }
    await page.locator('.triage-game[data-turn="8"]').waitFor();
    assert.equal(await page.locator('.triage-head [data-state="right"]').count(), 8);
    await leave();
    await close(page);
  },

  /** Less motion opens in the way without a clock, and that way can still win every star. */
  async relaxed() {
    await Promise.all(['beat', 'triage', 'drip'].map(async id => {
      const page = await shelf({ reducedMotion: 'reduce', viewport: { width: 390, height: 844 }, hasTouch: true });
      await page.locator(`[data-mini-open="${id}"]`).click();
      await page.locator('.mini-relaxed input:checked').waitFor();
      assert.equal((await play(page, id, 'good')).stars, 3);
      assert.equal(await page.locator('.dial-time').count(), 0);
      await close(page);
    }));
  },
};

/** Lets the bot take over a round that is already running. */
async function play2(page, id) {
  await page.evaluate(install, { id, skill: 'good', relaxed: false });
  await phase(page, 'result', 130_000);
  return { points: await points(page), stars: await stars(page) };
}

try {
  await server.listen();
  base = server.resolvedUrls.local[0];
  browser = await chromium.launch({
    args: ['--disable-webgl'], channel: process.env.CARDIOSIM_BROWSER_CHANNEL || undefined,
    executablePath: process.env.CARDIOSIM_BROWSER_CHANNEL ? undefined : process.env.CARDIOSIM_CHROMIUM || undefined,
  });
  for (const [name, check] of Object.entries(checks)) {
    if (only && name !== only) continue;
    await check();
    console.log('PASS mini-games:', name);
  }
} finally {
  await browser?.close();
  await server.close();
}
