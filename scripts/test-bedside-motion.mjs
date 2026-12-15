import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';

const server = await createServer({server:{host:'127.0.0.1', port:4198, strictPort:true}, logLevel:'error'});
await server.listen();
const browser = await chromium.launch({args:['--disable-webgl']});
try {
  for (const [id,mode] of [['case-02','no-preference'],['case-01','reduce']]) {
    const page = await browser.newPage({viewport:{width:1024,height:768}, reducedMotion:mode});
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(server.resolvedUrls.local[0] + 'game.html?case=' + id);
    const view = () => page.locator('.room-stage').getAttribute('data-world-view');
    const frame = () => page.locator('.phaser-host canvas').evaluate(el => el.toDataURL());
    await page.getByRole('button',{name:'เริ่มดูแลผู้ป่วย'}).click();
    await page.locator('.toolbar button').filter({hasText:'ซักประวัติ'}).click();
    assert.equal(await page.locator('.hud-objective').count(),1);
    const before = await view();
    await page.locator('.hotspot-control.valid-marker').first().click();
    const choice = page.locator('[data-question=ask-1]');
    await choice.waitFor();
    await page.waitForTimeout(750);
    assert.equal(before === await view(),mode === 'reduce','camera preference');
    await choice.click();
    const reply = page.locator('.interview-reply');
    const line = await reply.getAttribute('aria-label');
    if (mode === 'reduce') assert.equal(await reply.innerText(),line);
    await page.getByRole('button',{name:'พักเกม',exact:true}).click();
    await page.locator('main[data-game-paused=true]').waitFor();
    await page.waitForTimeout(180);
    const text = await reply.textContent();
    const freeze = await frame();
    await page.waitForTimeout(405);
    assert.equal(await reply.textContent(),text,'text paused');
    assert.ok(freeze === await frame(),'scene paused');
    await page.locator('.pause-actions .primary').click();
    await page.waitForTimeout(480);
    if (mode !== 'reduce') assert.ok(freeze !== await frame(),'scene resumed');
    await reply.click();
    assert.equal(await reply.innerText(),line);
    await page.keyboard.press('f');
    await page.locator('.chart-modal').waitFor();
    assert.equal(await reply.isVisible(),false);
    await page.keyboard.press('Escape');
    await reply.waitFor();
    assert.equal(await reply.innerText(),line,'chart preserved revealed reply');
    assert.deepEqual(errors,[]);
    console.log('PASS',id,mode,'camera, pause, resume, tap and chart');
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
