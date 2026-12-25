// Serial, task-owned UI verification; checkpoints seed only the initial assessment.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { CaseEngine } from '../src/game/core/CaseEngine.ts';
import { getGameCase } from '../src/game/cases/index.ts';
import { checkpointKey } from '../src/types/courseProgress.ts';

const shots=process.env.CARDIOSIM_T7_SCREENSHOT_DIR || 'screenshots/qa/reflection-2026-12-22/t7-observations';
execFileSync('git',['check-ignore','--',join(shots,'desktop.png')]);
await mkdir(shots,{recursive:true});
const taskTemp=process.env.CARDIOSIM_T7_TEMP || 'D:/CodexTaskCache/cardiosim-heart-hero/t7-observations';
await mkdir(taskTemp,{recursive:true});
const cacheDir=await mkdtemp(join(taskTemp,'vite-'));
let browser,server;
let scenarios=0;
try {
  server=await createServer({cacheDir,server:{host:'127.0.0.1',port:5184,strictPort:true,hmr:false,watch:null}});
  await server.listen();
  const origin='http://127.0.0.1:5184';
  browser=await chromium.launch({args:['--disable-webgl'],executablePath:process.env.CARDIOSIM_CHROMIUM || undefined});
  console.log(`Owned server ${origin}; Chromium ${browser.version()}; cache ${cacheDir}`);
  for(const [width,height,touch,label] of [[1366,768,false,'desktop'],[1024,768,true,'tablet'],[768,1024,true,'portrait'],[390,844,true,'mobile']]) {
    for(const caseId of ['case-01','case-02']) for(const order of [['bp','oxygen'],['oxygen','bp']]) {
      const key=`${caseId}-${label}-${order[0]}-first`;
      if(process.env.CARDIOSIM_T7_FILTER && !key.includes(process.env.CARDIOSIM_T7_FILTER)) continue;
      const keyboard=!touch && order[0]==='bp';
      const context=await browser.newContext({viewport:{width,height},hasTouch:touch,isMobile:touch,reducedMotion:'reduce'});
      const page=await context.newPage();
      page.setDefaultTimeout(10000);page.setDefaultNavigationTimeout(15000);
      const errors=[];page.on('pageerror',error=>errors.push(error.message));
      await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//,route=>route.abort());
      const config=getGameCase(caseId);
      const fixture=new CaseEngine(config);assert(fixture.mission.jumpTo('ASSESSMENT'));
      const save=fixture.checkpoint(),storageKey=checkpointKey(save.caseId);
      await page.addInitScript(({save,storageKey})=>{
        if(sessionStorage.getItem('t7.initial-fixture')) return;
        localStorage.setItem(storageKey,JSON.stringify(save));
        sessionStorage.setItem('t7.initial-fixture','1');
      },{save,storageKey});
      const activate=async locator=>{
        if(!keyboard) return touch?locator.tap():locator.click();
        await locator.waitFor();await locator.focus();await locator.press('Enter');
      };
      const main=page.locator('main[data-mission="ASSESSMENT"]');
      const monitor=page.getByRole('region',{name:'Patient Monitor',exact:true});
      const expectChannels=async(bp,oxygen)=>{
        assert.equal(await monitor.locator('.vital-nibp').getAttribute('data-observed'),String(bp));
        assert.equal(await monitor.locator('.vital-spo2').getAttribute('data-observed'),String(oxygen));
        if(!bp) assert.equal(await monitor.locator('.vital-nibp b').innerText(),'—');
        if(!oxygen) assert.equal(await monitor.locator('.vital-spo2 b').innerText(),'—');
        assert.equal(await monitor.locator('.vital-hr b').innerText(),String(config.initialVitals.hr));
        assert.equal(await monitor.locator('.vital-rr b').innerText(),String(config.initialVitals.rr));
      };
      const zoomCheck=async(bp,oxygen)=>{
        await activate(monitor.locator('.monitor-zoom-btn'));
        await monitor.and(page.locator('.is-extended')).waitFor();
        await expectChannels(bp,oxygen);
        await page.keyboard.press('Escape');
        await monitor.and(page.locator(':not(.is-extended)')).waitFor();
      };
      const resume=async()=>{
        await page.locator('.room-stage[data-world-view]').waitFor();
        await page.waitForFunction(()=>document.querySelector('main')?.dataset.gamePaused==='false');
        await activate(page.locator('.saved-round-resume'));await main.waitFor();
      };
      const waitSaved=id=>page.waitForFunction(({storageKey,id})=>{
        const save=JSON.parse(localStorage.getItem(storageKey)||'{}');
        return save.chart?.some(entry=>entry.id===id);
      },{storageKey,id});
      try {
        await page.goto(`${origin}/game.html?case=${caseId}`,{waitUntil:'domcontentloaded'});
        await resume();await expectChannels(false,false);
        const lab=page.locator('[data-lab-control]');
        assert(await lab.locator('[data-supplied-tool-art="lab"]').isVisible());
        assert.equal(await lab.locator('img').getAttribute('src'),'/assets/reflection-2026-12-22/lab-flask.png');
        const attempts=await main.getAttribute('data-attempts'),mistakes=await main.getAttribute('data-mistakes');
        const count=await page.locator('.tray-count').allTextContents();
        for(let repeat=0;repeat<2;repeat++) {
          await lab.focus();await activate(lab);
          const dialog=page.getByRole('dialog',{name:`ผลแล็บ · เคส ${caseId==='case-01'?'1':'2'}`});
          await dialog.waitFor();
          assert.equal(await dialog.locator('[data-lab-result]').innerText(),config.findings.find(f=>f.id==='labs').text);
          await page.keyboard.press('h');
          if(order[0]==='bp' && repeat===0) await page.screenshot({path:join(shots,`${key}-lab.png`)});
          if(keyboard) await page.keyboard.press('Escape');else await activate(dialog.getByRole('button',{name:'ปิดผลแล็บ'}));
          await dialog.waitFor({state:'detached'});
          assert(await lab.evaluate(n=>n===document.activeElement),'Lab restores opener focus');
        }
        assert.equal(await main.getAttribute('data-attempts'),attempts);
        assert.equal(await main.getAttribute('data-mistakes'),mistakes);
        assert.deepEqual(await page.locator('.tray-count').allTextContents(),count,'Lab reading does not duplicate a chart finding');
        await zoomCheck(false,false);
        await activate(page.locator('[data-tool-id="bp"]'));
        await expectChannels(false,false);
        await page.keyboard.press('Escape');await expectChannels(false,false);
        if(order[0]==='bp') await page.screenshot({path:join(shots,`${key}-fresh.png`)});
        for(let index=0;index<order.length;index++) {
          const channel=order[index],toolId=channel==='bp'?'bp':'spo2',target=channel==='bp'?'arm':'finger';
          const tool=page.locator(`[data-tool-id="${toolId}"]`);
          await activate(tool);await tool.and(page.locator('[aria-pressed="true"]')).waitFor();
          await activate(page.locator(`[data-patient-hotspot="${target}"]`));
          await main.and(page.locator('[data-interaction-pending="true"]')).waitFor();
          await expectChannels(index>0 && order[0]==='bp',index>0 && order[0]==='oxygen');
          await main.and(page.locator('[data-interaction-pending="false"]')).waitFor();
          const bp=index===1||channel==='bp',oxygen=index===1||channel==='oxygen';
          await expectChannels(bp,oxygen);await zoomCheck(bp,oxygen);
          await waitSaved(channel);
          if(order[0]==='bp') await page.screenshot({path:join(shots,`${key}-${index===0?'first':'both'}.png`)});
          if(index===0) {
            await activate(page.getByRole('button',{name:'เปิดแฟ้มผู้ป่วย',exact:true}));
            const chart=page.getByRole('dialog',{name:'แฟ้มผู้ป่วย'});
            await chart.waitFor();
            const unseen=channel==='bp'?'SpO₂':'BP';
            const row=chart.locator('.finding-values > div').filter({has:page.locator('dt',{hasText:new RegExp(`^${unseen}$`)})});
            assert.equal(await row.locator('strong').innerText(),channel==='bp'?'—':'—/—','chart rows mask the unobserved sibling');
            await activate(chart.getByRole('button',{name:'ปิด Chart'}));
          }
          await page.reload({waitUntil:'domcontentloaded'});await resume();await expectChannels(bp,oxygen);
        }
        assert.equal(await main.getAttribute('data-mistakes'),'0');
        // Use the actual saved-round restart UI; init fixture is never reseeded on reload.
        await page.reload({waitUntil:'domcontentloaded'});
        await activate(page.locator('.saved-round-restart'));
        await Promise.all([page.waitForEvent('domcontentloaded'),activate(page.locator('.saved-round-confirm'))]);
        await page.locator('main[data-mission="CASE_INTRO"]').waitFor();
        await expectChannels(false,false);
        assert.deepEqual(errors,[]);
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'no horizontal page overflow');
        scenarios++;
        console.log(`PASS ${key}: Lab case/focus/no-charge; independent channels pending/completed/zoom/chart/reload/reset; ${keyboard?'keyboard':touch?'touch':'mouse'}.`);
      } catch(error) {
        await page.screenshot({path:join(shots,`${key}-failure.png`)});
        console.error(`FAIL ${key}; page errors=${JSON.stringify(errors)}`);throw error;
      } finally {await context.close();}
    }
  }
  console.log(`Reflection observations: ${scenarios} scenarios completed; the leg point is provisional (blanket covers the legs, pending team approval).`);
} finally {
  await browser?.close();await server?.close();await rm(cacheDir,{recursive:true,force:true});
  console.log(`Cleanup browserConnected=${browser?.isConnected()??false}; serverListening=${server?.httpServer?.listening??false}`);
}
