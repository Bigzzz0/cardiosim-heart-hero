// CARDIOSIM_CHROMIUM=/path/to/chromium node --import tsx scripts/test-diagnosis-landscape.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { CaseEngine } from '../src/game/core/CaseEngine.ts';
import { getGameCase } from '../src/game/cases/index.ts';
import { checkpointKey } from '../src/types/courseProgress.ts';

const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
let browser;
try {
  await server.listen();
  const address = server.httpServer?.address();
  assert(address && typeof address === 'object');
  browser = await chromium.launch({
    args: ['--disable-webgl'],
    executablePath: process.env.CARDIOSIM_CHROMIUM || process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
  });
  for (const [caseId, width, height, mobile, reducedMotion, mission = 'DIAGNOSIS'] of [
    ['case-02', 480, 280, true, 'reduce', 'NURSING_INTERVENTION'],
    ['case-01', 568, 320, true, 'no-preference', 'NURSING_INTERVENTION'],
    ['case-02', 1280, 800, false, 'no-preference', 'NURSING_INTERVENTION'],
    ['case-02', 568, 320, true, 'reduce'],
    ['case-01', 844, 390, true, 'no-preference'],
    ['case-02', 1280, 800, false, 'no-preference'],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height }, isMobile: mobile, hasTouch: mobile, reducedMotion,
    });
    page.setDefaultTimeout(10_000);
    const game = new CaseEngine(getGameCase(caseId));
    game.mission.jumpTo(mission);
    const save = game.checkpoint();
    await page.addInitScript(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)),
      { key: checkpointKey(save.caseId), save });
    await page.goto(`http://127.0.0.1:${address.port}/game.html?case=${caseId}`);
    const activate = (button) => mobile ? button.tap() : button.click();
    await activate(page.locator('.saved-round-resume'));
    const main = page.locator(`main[data-mission=${mission}]`);
    const board = main.locator('.matching-board');
    const pocket = board.locator('.answer-slot').first();
    const choice = board.locator('.answer-card').first();
    await main.waitFor();
    if (process.env.CARDIOSIM_DIAGNOSIS_SHOT && width === 568) {
      await page.screenshot({ path: process.env.CARDIOSIM_DIAGNOSIS_SHOT });
    }
    if (process.env.CARDIOSIM_CARE_SHOT && width === 480) {
      await page.screenshot({ path: process.env.CARDIOSIM_CARE_SHOT });
    }
    const layout = await board.evaluate(node => {
      const panel = node.closest('.mission-panel');
      const frame = node.closest('.in-room-decision-surface').getBoundingClientRect();
      const help = panel.querySelector('.hint-button');
      const submit = panel.querySelector('.full-primary').getBoundingClientRect();
      const utils = document.querySelector('.hud-utilities').getBoundingClientRect();
      const hits = element => {
        const r = element.getBoundingClientRect();
        return element.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      };
      const evidence = panel.querySelector('.evidence-strip summary');
      return {
        playVisible: hits(node.querySelector('.answer-slot')) && hits(node.querySelector('.answer-card')),
        guideVisible: hits(panel.querySelector('.surface-guide summary')) && hits(evidence) &&
          evidence.getBoundingClientRect().bottom <= frame.bottom,
        // On its side a phone keeps the buttons in a rail beside the board.
        fixedActions: hits(help) && (frame.bottom <= submit.top || frame.right <= submit.left) && submit.bottom <= innerHeight,
        clearHud: utils.bottom <= panel.getBoundingClientRect().top,
        // The board rolls up and down unless all of it fits (844×390), the cards below it slide sideways.
        columnsScroll: (([slots, cards]) => slots.clientHeight >= (innerHeight <= 310 ? 44 : 60) && (slots.scrollHeight > slots.clientHeight || innerWidth > 740)
          && cards.clientHeight >= 44 && cards.scrollWidth > cards.clientWidth && cards.scrollHeight <= cards.clientHeight + 1)(
          [node.querySelector('.answer-slots'), node.querySelector('.answer-options')]),
      };
    });
    for (const [check, passed] of Object.entries(layout)) {
      if (check !== 'columnsScroll' || mobile) assert(passed, `${caseId} ${mission} ${width}×${height} ${check}`);
    }

    const evidence = main.locator('.evidence-strip');
    await activate(evidence.locator('summary'));
    await evidence.and(page.locator('[open]')).waitFor();
    await activate(evidence.locator('summary'));
    const guide = main.locator('.surface-guide');
    await activate(guide.locator('summary'));
    await guide.locator('p').waitFor();
    await activate(guide.locator('summary'));

    if (mobile) {
      await activate(pocket);
      await activate(choice);
    } else {
      await pocket.press('Enter');
      await choice.and(page.locator(':focus')).press('Enter');
    }
    await pocket.and(page.locator('.filled')).waitFor();
    assert.equal(await main.getAttribute('data-decision-confirmed'), 'false');
    assert.equal(await main.getAttribute('data-mistakes'), '0');
    if (reducedMotion === 'reduce') {
      assert.equal(await choice.locator('.placement-receipt i').evaluate(badge =>
        getComputedStyle(badge).animationName), 'none', 'confirmed visual position does not use motion when reduced');
    }
    const remove = pocket.locator('..').locator('.answer-remove');
    const undo = board.locator('.pocket-undo');
    if (mobile) {
      await activate(remove);
      await activate(undo);
    } else {
      await remove.press('Enter');
      assert.equal(await pocket.evaluate(button => document.activeElement === button), true);
      await undo.press('Enter');
      await pocket.and(page.locator(':focus')).waitFor();
    }
    await pocket.and(page.locator('.filled')).waitFor();

    // The two scroll positions are independent; keyboard focus moves the
    // appropriate list without taking the other list or the footer with it.
    const lists = board.locator('.answer-slots,.answer-options');
    // The tray may still be gliding to the next cards.
    await lists.last().evaluate(async list => {
      for (let still = 0, at = list.scrollLeft; still < 6; at = list.scrollLeft) {
        await new Promise(done => setTimeout(done, 80));
        still = list.scrollLeft === at ? still + 1 : 0;
      }
    });
    const cardsAt = await lists.last().evaluate(list => list.scrollLeft);
    const selectedPocketScroll = await lists.first().evaluate(list => {
      const mustScroll = list.scrollHeight > list.clientHeight;
      [...list.querySelectorAll('.answer-slot')].at(-1).focus();
      return { mustScroll, position: list.scrollTop };
    });
    if (selectedPocketScroll.mustScroll) {
      assert(selectedPocketScroll.position > 0, 'focus moves through the offscreen pockets');
    }
    assert.equal(await lists.last().evaluate(list => list.scrollLeft), cardsAt, 'the cards did not move');
    if (mission === 'NURSING_INTERVENTION') {
      async function touchByPaging(target, pager) {
        for (let n = 0; n < 10; n++) {
          const point = await target.evaluate(node => {
            const box = node.getBoundingClientRect();
            // Filled pockets have a separate 44px remove button at the right.
            // Tap the visible pocket itself, not an overlapping remove control.
            for (const dy of [.5, .35, .65]) {
              for (const dx of [.5, .25, .75]) {
                const x = box.x + box.width * dx;
                const y = box.y + box.height * dy;
                if (node.contains(document.elementFromPoint(x, y))) return { x, y };
              }
            }
            return null;
          });
          if (point) {
            await page.touchscreen.tap(point.x, point.y);
            return;
          }
          await pager();
          await page.waitForTimeout(260);
        }
        assert.fail('scrolling could not reveal the matching control');
      }
      const touch = mobile && await page.context().newCDPSession(page);
      let down = true;
      const moreSlots = async () => {
        const list = await board.locator('.answer-slots').evaluate(node => { const box = node.getBoundingClientRect(); return { x: box.x + box.width / 2, y: box.y + box.height / 2, end: node.scrollTop + node.clientHeight >= node.scrollHeight - 2, start: node.scrollTop < 2 }; });
        down = list.end ? false : list.start ? true : down;
        // A drag by hand: synthesizeScrollGesture does nothing in newer Chromium.
        const finger = (type, y) => touch.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: list.x, y }] });
        await finger('touchStart', list.y);
        for (let step = 1; step <= 8; step++) {
          await finger('touchMove', list.y + (down ? -8 : 8) * step);
          await page.waitForTimeout(16);
        }
        await finger('touchEnd');
      };
      const next = board.getByRole('button', { name: 'เลื่อนบัตรถัดไป', exact: true });
      const moreCards = () => next.tap();
      if (mobile) {
        const options = board.locator('.answer-options');
        const before = await options.evaluate(list => list.scrollLeft);
        const draft = await main.getAttribute('data-decision-count');
        await moreCards();
        await page.waitForFunction(from => document.querySelector('.answer-options').scrollLeft !== from, before);
        assert.equal(await main.getAttribute('data-decision-count'), draft, 'paging preserves the draft');
      }
      async function setCarePair(id, expected) {
        const destination = board.locator(`[data-answer-slot="${id}"]`);
        const card = board.locator(`[data-answer-option="${expected}"]`);
        if (mobile) {
          await touchByPaging(destination, moreSlots);
          await touchByPaging(card, moreCards);
        } else {
          await destination.press('Enter');
          await card.press('Enter');
        }
      }
      const careSlots = game.mission.current.decision.slots;
      assert.equal(await main.getAttribute('data-mistakes'), '0');
      if (mobile && width === 480) {
        for (const [index, { id }] of careSlots.entries()) {
          await setCarePair(id, careSlots[(index + 1) % careSlots.length].expected);
        }
        await activate(main.locator('.full-primary'));
        const feedback = main.locator('.feedback.error');
        await feedback.waitFor();
        assert(Number(await main.getAttribute('data-mistakes')) > 0, 'the wrong confirmation is recorded normally');
        assert(await feedback.evaluate(note => {
          const box = note.getBoundingClientRect();
          const panel = note.closest('.mission-panel').getBoundingClientRect();
          return box.height >= 44 && box.top >= panel.top && box.bottom <= panel.bottom && note.textContent.trim();
        }), 'the existing explanation remains visible during retry');
        assert(await board.locator('.answer-options').evaluate(list => list.clientHeight >= 44),
          'wrong-answer feedback must leave a full target height to correct a card');
      }
      const recordedMistakes = await main.getAttribute('data-mistakes');
      for (const { id, expected } of careSlots) await setCarePair(id, expected);
      assert.equal(await main.getAttribute('data-mistakes'), recordedMistakes, 'paging and editing do not score attempts');
      await activate(main.locator('.full-primary'));
      await main.and(page.locator('[data-decision-confirmed=true]')).waitFor();
      await activate(main.locator('.full-primary'));
      await page.locator('main[data-mission=MEDICATION]').waitFor();
    }
    console.log(`${caseId} ${mission} ${width}×${height}: ${mobile ? 'touch' : 'keyboard'} assignment, remove/undo and evidence/guide`);
    await page.close();
  }
} finally {
  await browser?.close();
  await server.close();
}
