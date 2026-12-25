// What a carried piece does when a drag is interrupted, shared with a second finger, or judged wrong.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { CaseEngine } from '../src/game/core/CaseEngine.ts';
import { getGameCase } from '../src/game/cases/index.ts';
import { checkpointKey } from '../src/types/courseProgress.ts';
import { leadDock } from '../src/game/ecgVisuals.ts';

const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
let browser;
try {
  await server.listen();
  const { port } = server.httpServer.address();
  browser = await chromium.launch({ args: ['--disable-webgl'], executablePath: process.env.CARDIOSIM_CHROMIUM });

  async function open(viewport, touch, caseId, stage, prepare) {
    const context = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch });
    const page = await context.newPage();
    page.setDefaultTimeout(12_000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const game = new CaseEngine(getGameCase(caseId));
    game.mission.jumpTo(stage);
    prepare?.(game);
    const save = game.checkpoint();
    await page.addInitScript(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)), { key: checkpointKey(save.caseId), save });
    await page.goto(`http://127.0.0.1:${port}/game.html?case=${caseId}`);
    await page.locator('.saved-round-resume').click();
    await page.locator(`main[data-mission=${stage}]`).waitFor();
    await page.locator(stage === 'ECG_PLACEMENT' ? '.room-stage[data-world-view]' : '[data-answer-option],[data-activity-item]').first().waitFor();
    await page.waitForTimeout(500);
    const cdp = await context.newCDPSession(page);
    return { page, context, errors, main: page.locator('main'),
      fingers: (type, ...points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map((point, id) => ({ id, ...point })) }) };
  }
  const middle = async element => {
    const box = await element.boundingBox();
    assert(box);
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  /** Nothing of a finished drag may stay behind. */
  async function tidy(page, why) {
    await page.waitForFunction(() => !document.querySelector('.drag-ghost'));
    assert.deepEqual(await page.evaluate(() => [document.querySelectorAll('[data-in-hand],[data-drop-hover]').length,
      document.body.classList.contains('dragging')]), [0, false], why);
  }

  for (const caseId of ['case-01', 'case-02']) {
    const { page, context, errors, main } = await open({ width: 1366, height: 768 }, false, caseId, 'DIAGNOSIS');
    const card = page.locator('[data-answer-option]').first();
    const slots = page.locator('[data-answer-slot]');
    const placed = () => main.getAttribute('data-decision-count');
    const from = await middle(card);
    const lift = async to => {
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(to.x, to.y, { steps: 8 });
      await page.locator('.answer-ghost').waitFor();
    };

    // Every slot answers a near piece in the same way, whichever one is right.
    const looks = [];
    await lift(await middle(slots.nth(0)));
    for (const index of [0, 2, 4, 6]) {
      const to = await middle(slots.nth(index));
      await page.mouse.move(to.x, to.y, { steps: 4 });
      const slot = slots.nth(index);
      await slot.and(page.locator('[data-drop-hover]')).waitFor();
      assert.equal(await page.locator('[data-drop-hover]').count(), 1);
      await page.waitForTimeout(250);
      looks.push(await slot.evaluate(node => { const style = getComputedStyle(node); return [style.outline, style.borderColor, style.backgroundColor].join('|'); }));
    }
    assert.equal(new Set(looks).size, 1, 'a slot must not give away whether it is right');

    // Escape: the card goes home, and letting go over its own button does not place it.
    await page.keyboard.press('Escape');
    await page.mouse.move(from.x, from.y);
    await page.mouse.up();
    await page.waitForTimeout(200);
    assert.equal(await placed(), '0', 'a cancelled card must not be placed by the trailing click');
    await tidy(page, 'Escape');

    // The window loses focus over a slot.
    const target = await middle(slots.first());
    await lift(target);
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    await page.mouse.up();
    assert.equal(await placed(), '0');
    await tidy(page, 'blur');

    // Opening the chart puts the card down.
    await lift(target);
    await page.keyboard.press('f');
    await page.locator('.chart-modal').waitFor();
    await page.mouse.up();
    assert.equal(await placed(), '0');
    await tidy(page, 'chart');
    await page.keyboard.press('Escape');
    await page.locator('.chart-modal').waitFor({ state: 'detached' });

    // Dropped on nothing, it returns; a click still places it, and so does the next drag.
    await lift({ x: 20, y: 700 });
    await page.mouse.up();
    assert.equal(await placed(), '0');
    await tidy(page, 'missed');
    await card.click();
    assert.equal(await placed(), '1', 'click to place still works');
    assert.equal(await main.getAttribute('data-mistakes'), '0');
    assert.deepEqual(errors, []);
    await context.close();
  }

  {
    // The large chest board is drawn on the canvas and follows the same rules.
    const { page, context, errors, main } = await open({ width: 1366, height: 768 }, false, 'case-01', 'ECG_PLACEMENT', game => {
      for (const item of ['cotton', 'alcohol', 'gel']) { game.selectECGPreparation(item); game.completeECGPreparation(); }
    });
    await page.locator('.room-stage[data-world-view]').waitFor();
    const view = await page.evaluate(() => {
      const canvas = document.querySelector('.phaser-host canvas').getBoundingClientRect(), main = document.querySelector('main').dataset;
      return { world: JSON.parse(document.querySelector('.room-stage').dataset.worldView), canvas: { x: canvas.x, y: canvas.y, w: canvas.width, h: canvas.height },
        layout: JSON.parse(main.ecgLayout), targets: JSON.parse(main.ecgTargets) };
    });
    const client = ({ x, y }) => ({ x: view.canvas.x + (x - view.world.x) / view.world.width * view.canvas.w, y: view.canvas.y + (y - view.world.y) / view.world.height * view.canvas.h });
    const well = client(leadDock(view.layout.tray, 0)), site = client(view.targets[0]);
    const carry = async () => {
      await page.mouse.move(well.x, well.y);
      await page.mouse.down();
      await page.mouse.move(site.x, site.y, { steps: 10 });
      await page.waitForTimeout(80);
    };
    await carry();
    await page.keyboard.press('Escape');
    await page.mouse.move(site.x + 1, site.y);
    await page.mouse.up();
    await page.waitForTimeout(500);
    assert.equal(await main.getAttribute('data-ecg-placed'), '0', 'Escape puts the lead on the canvas back');
    await carry();
    await page.mouse.up();
    await page.waitForFunction(() => document.querySelector('main').dataset.ecgPlaced === '1');
    assert.deepEqual(errors, []);
    await context.close();
  }

  for (const caseId of ['case-01', 'case-02']) {
    const { page, context, errors, main, fingers } = await open({ width: 390, height: 844 }, true, caseId, 'NURSING_INTERVENTION');
    const cards = page.locator('[data-answer-option]'), slot = page.locator('[data-answer-slot]').nth(1);
    const id = await cards.first().getAttribute('data-answer-option');
    const start = await middle(cards.first()), home = await middle(slot), other = await middle(cards.nth(1));
    const steps = async (a, b) => { for (let i = 1; i <= 8; i += 1) await fingers('touchMove', { x: a.x + (b.x - a.x) * i / 8, y: a.y + (b.y - a.y) * i / 8 }); };
    await fingers('touchStart', start);
    // Upwards: a sideways swipe slides the tray. The finger is below the slot. The card above it decides.
    const finger = { x: home.x, y: home.y + 62 };
    await steps(start, { x: start.x, y: start.y - 60 });
    await steps({ x: start.x, y: start.y - 60 }, finger);
    await slot.and(page.locator('[data-drop-hover]')).waitFor();
    const ghost = await page.locator('.answer-ghost').boundingBox();
    assert(Math.abs(ghost.y + ghost.height / 2 - home.y) < 14, 'the card floats above the fingertip');
    // A second finger neither takes the card away nor places its own.
    await page.evaluate(() => {
      window.lifted = [];
      window.addEventListener('pointerup', event => window.lifted.push(event.isPrimary), true);
    });
    await fingers('touchStart', finger, other);
    await fingers('touchEnd', { ...other, id: 1 });
    await page.waitForTimeout(60);
    assert.deepEqual(await page.evaluate(() => window.lifted), [false], 'only the second finger was lifted');
    assert.equal(await page.locator('.answer-ghost').count(), 1, 'a second finger must not end the drag');
    assert.equal(await cards.first().getAttribute('data-in-hand'), '');
    await fingers('touchMove', { x: finger.x + 2, y: finger.y });
    await fingers('touchEnd');
    assert.equal(await main.getAttribute('data-decision-count'), '1');
    assert.match(await slot.innerText(), new RegExp((await cards.first().locator('b').first().innerText()).trim().slice(0, 12).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    await tidy(page, `two fingers · ${id}`);
    assert.deepEqual(errors, []);
    await context.close();
  }

  for (const [caseId, stage] of [['case-01', 'DIAGNOSIS'], ['case-02', 'DIAGNOSIS'], ['case-01', 'NURSING_INTERVENTION'], ['case-02', 'NURSING_INTERVENTION']]) {
    let slotId = '';
    const { page, context, errors, main } = await open({ width: 844, height: 390 }, true, caseId, stage, game => {
      const { slots, options } = game.mission.current.decision;
      game.mission.decisions = slots.map(slot => `${slot.id}::${slot.expected}`);
      // One wrong card of the same kind in the last slot.
      const last = slots[slots.length - 1];
      slotId = last.id;
      const spare = options.find(option => option.id !== last.expected && !slots.some(slot => slot.expected === option.id)) ?? options.find(option => option.id === slots[slots.length - 3]?.expected);
      game.mission.decisions[slots.length - 1] = `${last.id}::${spare.id}`;
    });
    const count = Number(await main.getAttribute('data-decision-count'));
    await page.getByRole('button', { name: 'ยืนยันคำตอบ', exact: true }).locator('visible=true').first().press('Enter');
    const said = page.locator('.mission-panel .nurse-says-words').locator('visible=true');
    await said.waitFor();
    const reason = await said.innerText();
    const cost = await main.getAttribute('data-mistakes');
    await page.waitForFunction(count => document.querySelector('main').dataset.decisionCount === String(count - 1), count);
    assert.equal(await page.locator(`[data-answer-slot="${slotId}"] .placed-slip`).count(), 0, 'only the named card goes back');
    await tidy(page, 'returned card');
    await page.locator(`[data-answer-slot="${slotId}"]:focus`).waitFor();
    assert.equal(await page.locator('.pocket-undo').isDisabled(), true, 'undo must not offer the wrong card again');
    await page.waitForTimeout(300);
    assert.equal(await said.innerText(), reason, 'the reason stays after the card has gone');
    assert.equal(await main.getAttribute('data-mistakes'), cost, 'the flight home costs nothing');
    assert.deepEqual(errors, []);
    console.log(`${caseId} ${stage}: ${reason.replace(/\s+/g, ' ')}`);
    await context.close();
  }
  for (const caseId of ['case-01', 'case-02']) {
    let filed = '';
    const { page, context, errors, main } = await open({ width: 390, height: 844 }, true, caseId, 'IO_BALANCE', game => {
      const { activity, decision } = game.mission.current;
      activity.items.forEach((item, index) => game.placeActivityItem(item.id, index ? item.zoneId : activity.zones.find(zone => zone.id !== item.zoneId).id));
      for (const [id, value] of Object.entries(activity.calculation.expectedResponses)) game.setResponse(id, value);
      if (activity.careKey) game.setResponse('care', activity.careKey);
      game.choose(decision.expected[0]);
      game.submitCalculation();
      filed = activity.items[0].id;
    });
    await page.locator(`[data-filed-item="${filed}"]`).waitFor();
    await page.getByRole('button', { name: 'ยืนยันคำตอบ', exact: true }).locator('visible=true').first().click();
    await page.locator('.mission-panel .nurse-says-words').locator('visible=true').waitFor();
    const cost = await main.getAttribute('data-mistakes');
    await page.waitForFunction(id => !document.querySelector(`[data-filed-item="${id}"]`), filed);
    if (process.env.DRAG_SHOTS) for (const at of [1, 2, 3]) { await page.screenshot({ path: `${process.env.DRAG_SHOTS}/${caseId}-io-${at}.png` }); await page.waitForTimeout(110); }
    await tidy(page, 'returned item');
    assert.equal(await page.locator('[data-filed-item]').count(), 2, 'items in the right place stay');
    assert.equal(await main.getAttribute('data-mistakes'), cost, 'the flight home costs nothing');
    assert.deepEqual(errors, []);
    await context.close();
  }
  console.log('drag feel: interruptions, a second finger and returned cards behave');
} finally { await browser?.close(); await server.close(); }
