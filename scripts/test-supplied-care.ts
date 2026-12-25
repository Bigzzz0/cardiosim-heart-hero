import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';
import { CaseEngine } from '../src/game/core/CaseEngine';
import { verticalSlice } from '../src/game/cases/verticalSlice';
import { case02 } from '../src/game/cases/case02';
import type { GameCase, MissionState } from '../src/game/types';

const port = 4191;
const base = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { stdio: 'ignore' });
let browser;
try {
  let ready = false;
  for (let i = 0; i < 60 && !ready; i++) {
    try { ready = (await fetch(base)).ok; } catch { /* Vite starting */ }
    if (!ready) await new Promise(resolve => setTimeout(resolve, 250));
  }
  assert(ready);
  browser = await chromium.launch({ headless: true, args:['--disable-webgl'], channel: process.env.CARDIOSIM_BROWSER_CHANNEL });
  await mkdir('screenshots/supplied-care', { recursive: true });
  for (const [width, height] of [[1440, 900], [1024, 768], [390, 844]]) {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: width < 760, reducedMotion: 'reduce' });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('response', response => { if (response.url().includes('/assets/') && response.status() >= 400) errors.push(response.url()); });
    const capture = async (name: string) => {
      await page.evaluate(async () => { await document.fonts.ready; });
      if (await page.locator('.course-sheet').count()) await page.evaluate(() => window.scrollTo(0, 0));
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${name}: horizontal overflow`);
      await page.screenshot({ path: `screenshots/supplied-care/${width}-${name}.png`, fullPage: true });
    };
    const launch = async (config: GameCase, mission: MissionState, prepared = false) => {
      const engine = new CaseEngine(config);
      engine.mission.jumpTo(mission);
      if (prepared) engine.activitySteps = engine.mission.current.activity!.steps!.map(step => step.id);
      await page.goto(base);
      await page.evaluate(checkpoint => localStorage.setItem(`cardiosim.phaser.checkpoint.${checkpoint.caseId}.v2`, JSON.stringify(checkpoint)), engine.checkpoint());
      await page.goto(`${base}/game.html?case=${config.scenarios.find(scenario => scenario.enabled)!.id}`);
      await page.locator('.saved-round-resume').click();
      await page.locator(`main[data-mission="${mission}"]`).waitFor();
    };
    try {
      for (const stage of ['PRETEST', 'POSTTEST']) {
        await page.goto(base);
        await page.evaluate(async step=>{
          const modulePath='/src/course/session.ts';
          const {start,saveRound,activeKey}=await import(modulePath);
          const session=start({studentId:'quiz-qa',name:'Quiz QA'});
          session.step=step;
          if(step==='post'){
            session.sent={pre:session.created,before:session.created,lessons:session.created,report:session.created};
            session.telemetry.caseResults=Object.fromEntries(['case-01','case-02'].map(caseId=>[caseId,{
              caseId,demoScore:100,scoreStatus:'demo',completedAt:session.created,durationMs:30000,attempts:24,
              mistakes:0,hints:0,findings:[],clinicalStatus:'simulation',
            }]));
          }
          await saveRound(session);
          sessionStorage.setItem(activeKey,session.id);
        },stage==='PRETEST'?'pre':'post');
        await page.reload();
        const quiz=page.locator('.course-sheet');
        await quiz.waitFor();
        const option=quiz.locator('.quiz-choice').first();
        await option.focus();
        await page.keyboard.press('Enter');
        assert.equal(await option.getAttribute('aria-pressed'), 'true');
        assert.equal(await quiz.locator('[data-form-item]').count(), 10, 'every question is on the page');
        await capture(stage);
        for (let i = 0; i < 10; i++) await quiz.locator('[data-form-item]').nth(i).locator('.quiz-choice').first().click();
        assert.equal(await option.getAttribute('aria-pressed'), 'true', 'Answers lost further down the page');
        await quiz.locator('button').filter({ hasText: /ยืนยันและส่ง/ }).click();
        // The saved pre-test score stays on screen until the player continues.
        if (stage==='PRETEST') await page.locator('.pre-test-result .primary-course').click();
        await page.locator(stage==='PRETEST'?'[data-course=before]':'[data-course=after]').waitFor();
      }
      await launch(verticalSlice, 'MEDICATION');
      if(!await page.locator('.supplied-order-document').evaluate(node=>node.hasAttribute('open'))){
        await page.locator('.supplied-order-document>summary').click();
      }
      await page.locator('.order-document-body').waitFor();
      assert.match(await page.locator('.order-document-body').innerText(), /Furosemide/i);
      await capture('order');
      // The order is a sheet over the tray; the tab puts it away again.
      await page.locator('.supplied-order-document>summary').click();
      await page.locator('[data-workbench-object="order"]').click();
      await page.locator('[data-workbench-object="order"].reviewed').waitFor();
      await launch(verticalSlice, 'MEDICATION', true);
      await page.locator('.field-review-note').waitFor();
      const medicationSelects = page.locator('.activity-card select');
      await medicationSelects.nth(0).selectOption({ label: 'Furosemide (Lasix)' });
      await page.locator('.activity-card input[type="number"]').fill('40');
      await medicationSelects.nth(1).selectOption({ label: 'IV stat' });
      await medicationSelects.nth(3).selectOption({ label: 'BP, urine output, K⁺' });
      assert(await page.getByRole('button', { name: 'บันทึกการเตรียมยา', exact: true }).isDisabled(), 'Record-only response still requires an explicit selection');
      await medicationSelects.nth(2).selectOption({ label: 'Hypokalemia' });
      await capture('pending-side-effect');
      await page.getByRole('button', { name: 'บันทึกการเตรียมยา', exact: true }).click();
      assert.equal(await page.locator('main').getAttribute('data-decision-confirmed'), 'true');
      assert.equal(await page.locator('main').getAttribute('data-mistakes'), '0', 'Pending field must not reject a listed practice response');
      assert.match(await page.locator('.feedback.success').innerText(), /ยังไม่ตัดสินถูกผิด/);
      await launch(case02, 'MEDICATION');
      const safety = page.locator('.safety-round');
      assert.equal(await safety.count(),2);
      await safety.nth(0).getByText('หัวใจเต้นช้าและความดันโลหิตตก',{exact:true}).click();
      await safety.nth(1).getByText('Monitor EKG และเฝ้าระวัง Phlebitis',{exact:true}).click();
      await page.getByRole('button',{name:'บันทึกการเตรียมยา',exact:true}).click();
      assert.equal(await page.locator('main').getAttribute('data-decision-confirmed'),'true');
      await capture('amiodarone');
      await launch(case02, 'EMERGENCY_TRANSITION');
      await page.locator('.room-alert .supplied-emergency-art').waitFor();
      await capture('emergency');
      await page.getByRole('button', { name: 'พักเกม', exact: true }).click();
      if (width === 390) {
        await page.waitForTimeout(5500);
        assert.equal(await page.locator('main').getAttribute('data-mission'), 'EMERGENCY_TRANSITION', 'Pause must freeze transition');
      }
      await page.getByRole('button', { name: 'กลับไปเล่น', exact: true }).click();
      await page.locator('main[data-mission="ABC_ASSESSMENT"]').waitFor();
      assert.equal(await page.locator('.room-alert').count(), 0);
      assert(await page.locator('.hud-emergency').isVisible());
      assert((await page.locator('.hud-emergency b').boundingBox())!.width > 40, 'Emergency label must remain visible on mobile');
      await page.locator('[data-tool-id="hand"]').click();
      for (const target of ['head', 'chest', 'wrist']) {
        const point = await page.locator(`[data-patient-hotspot="${target}"]`).boundingBox();
        assert(point);
        assert(await page.evaluate(({ x, y }) => !document.elementFromPoint(x, y)?.closest('.hud-emergency,.room-alert'), { x: point.x + point.width / 2, y: point.y + point.height / 2 }), 'Emergency art blocks examination');
      }
      await capture('ABC');
      assert.deepEqual(errors, []);
      console.log(`PASS ${width}px: both quizzes, answer persistence/submission, readable order/inspection, Amiodarone order, emergency pause/transition and unobstructed ABC`);
    } catch (error) {
      await capture('failure').catch(()=>{});
      throw error;
    } finally { await context.close(); }
  }
} finally {
  await browser?.close();
  server.kill();
}
