// CARDIOSIM_CHROMIUM=/path/to/chromium node --import tsx scripts/test-emergency-pocket-names.mjs
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { CaseEngine } from '../src/game/core/CaseEngine.ts';
import { getGameCase } from '../src/game/cases/index.ts';
import { checkpointKey } from '../src/types/courseProgress.ts';

const cacheDir = await mkdtemp(join(tmpdir(), 'cardiosim-pocket-names-'));
let server, browser;
try {
  server = await createServer({cacheDir, server: {host:'127.0.0.1', port:0, hmr:false, watch:null}});
  await server.listen();
  browser = await chromium.launch({args:['--disable-webgl'],
    executablePath: process.env.CARDIOSIM_CHROMIUM || process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined});
  for (const [id, width, height, touch] of [
    ['case-01',1280,800,false], ['case-02',390,844,true], ['case-02',568,320,true],
  ]) {
    const game = new CaseEngine(getGameCase(id));
    assert(game.mission.jumpTo('EMERGENCY_TREATMENT'));
    const decision = game.mission.current.decision;
    const save = game.checkpoint();
    const page = await browser.newPage({viewport:{width,height},isMobile:touch,hasTouch:touch,reducedMotion:'reduce'});
    page.setDefaultTimeout(25000);
    await page.route('https://fonts.googleapis.com/**', route=>route.abort());
    await page.route('https://fonts.gstatic.com/**', route=>route.abort());
    await page.addInitScript(({key, save})=>localStorage.setItem(key,JSON.stringify(save)),{key:checkpointKey(save.caseId),save});
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/game.html?case=${id}`,{ waitUntil:'domcontentloaded' });
    const activate = button => touch ? button.tap() : button.press('Enter');
    await page.locator('.saved-round-resume').click();
    const main = page.locator('main[data-mission=EMERGENCY_TREATMENT]');
    const pockets = main.locator('[data-answer-slot]');
    const cards = main.locator('[data-answer-option]');
    const first = pockets.first();
    // Team reflection: the order shows numbers only, never what belongs there.
    const name = value => `ลำดับที่ 1: ${value}`;
    async function checkPocket(value) {
      assert.equal(await first.getAttribute('aria-label'),name(value),'pocket must name its current draft value');
      await main.getByRole('button',{name:name(value),exact:true}).waitFor();
    }
    await checkPocket('ว่าง');
    await activate(first);
    await activate(cards.first());
    await checkPocket(decision.options[0].label);
    await activate(first);
    await activate(cards.nth(1));
    await checkPocket(decision.options[1].label);
    assert.equal(await cards.nth(1).locator('.monitor-placement-receipt').innerText(), 'ช่อง 01');
    assert.equal(await cards.first().locator('.monitor-placement-receipt').count(), 0);
    // A touch on the text must never hit the 44px remove control layered beside the pocket.
    await first.scrollIntoViewIfNeeded();
    const clear = await first.evaluate(button => {
      const remove = button.nextElementSibling.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(button.querySelector('.placed-slip'));
      return remove.width >= 44 && remove.height >= 44 && [...range.getClientRects()].every(text =>
        text.right <= remove.left || text.left >= remove.right || text.bottom <= remove.top || text.top >= remove.bottom);
    });
    if (process.env.CARDIOSIM_POCKET_SHOT_DIR) {
      await page.screenshot({path:join(process.env.CARDIOSIM_POCKET_SHOT_DIR,`emergency-pocket-${width}.png`)});
    }
    assert(clear,`${width}×${height}: the answer text must stay clear of the remove button`);
    await activate(main.getByRole('button',{name:'ย้อนการจัดบัตรล่าสุด'}));
    await checkPocket(decision.options[0].label);
    assert.equal(await cards.first().locator('.monitor-placement-receipt').innerText(), 'ช่อง 01');
    await activate(first.locator('..').getByRole('button',{name:/นำบัตรออก/}));
    await checkPocket('ว่าง');
    assert.equal(await main.getAttribute('data-decision-confirmed'),'false');
    assert.equal(await main.getAttribute('data-attempts'),'0');
    assert.equal(await main.getAttribute('data-mistakes'),'0');
    console.log(`${id} ${width}×${height}: empty, placed, replaced, undone and removed draft readable by role; no submission`);
    await page.close();
  }
} finally {
  await browser?.close();
  await server?.close();
  await rm(cacheDir,{recursive:true,force:true});
}
