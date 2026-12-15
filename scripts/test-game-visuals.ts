import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import { CaseEngine } from '../src/game/core/CaseEngine';
import { getGameCase } from '../src/game/cases/index';
import { skillMedals } from '../src/game/rewards';

const port = 4196;
const url = `http://127.0.0.1:${port}/game.html?case=`;
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host','127.0.0.1','--port',String(port),'--strictPort'], {stdio:'ignore'});
const browser = await chromium.launch({args:['--disable-webgl']});
const sizes = [[320,640],[390,844],[768,1024],[1024,768],[1280,720],[1366,768],[1440,900]];
const errors:string[] = [];
const folder = 'screenshots/game-ward';
mkdirSync(folder,{recursive:true});
try {
  for (let i=0;i<40;i++) {
    try { if ((await fetch(url+'case-01')).ok) break; } catch {}
    await new Promise(r => setTimeout(r,250));
  }
  const page = await browser.newPage({hasTouch:true});
  page.setDefaultNavigationTimeout(60000);
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(() => {
    const raw = sessionStorage.getItem('qa');
    if (raw) localStorage.setItem('cardiosim.phaser.checkpoint.'+JSON.parse(raw).caseId+'.v2',raw);
  });
  await page.goto(url+'case-01');
  for (const id of ['case-01','case-02']) {
    const config = getGameCase(id);
    assert.equal(skillMedals(config.findings).filter(m=>m.done).length,4);
    assert.equal(skillMedals([]).filter(m=>m.done).length,0);
    for (const mission of config.missions) {
      if (process.argv[2] && !mission.id.match(process.argv[2])) continue;
      const engine = new CaseEngine(config);
      engine.mission.jumpTo(mission.id);
      for (const step of config.missions.slice(0,engine.mission.index+1)) {
        if (step.onEnter?.patient) engine.patient.apply(step.onEnter.patient);
        if (step.onEnter?.vitals) Object.assign(engine.vitals.current,step.onEnter.vitals);
      }
      if (mission.kind==='summary') engine.chart=config.findings.map(f=>({...f,at:0,mission:'ASSESSMENT'}));
      const load = async () => {
        await page.evaluate(raw=>sessionStorage.setItem('qa',raw),JSON.stringify(engine.checkpoint()));
        await page.goto(url+id);
        if (mission.kind!=='intro') await page.locator('.resume-banner button').first().click();
        await page.locator('main[data-mission='+mission.id+']').waitFor();
        await page.locator('.phaser-host canvas').waitFor();
        await page.evaluate(()=>document.fonts.ready);
        await page.waitForTimeout(550);
      };
      await load();
      for (const [width,height] of sizes) {
        await page.setViewportSize({width,height});
        await page.waitForTimeout(315);
        if (await page.locator('main').getAttribute('data-mission')!==mission.id) await load();
        const key = id+'-'+mission.id+'-'+width;
        const finds=await page.evaluate(() => {
          const issues:string[]=[];
          const controls = [document.querySelector('button[aria-label="พักเกม"]')!];
          controls.push(...Array.from(document.querySelectorAll('.resume-banner button')));
          if(document.documentElement.scrollWidth>innerWidth+1) issues.push('horizontal overflow');
          if (innerWidth<=760 && document.querySelector('.ecg-mobile-map')) {
            if (document.querySelector('.ecg-mobile-map')!.getBoundingClientRect().bottom>document.querySelector('.ecg-mobile-tray')!.getBoundingClientRect().top) issues.push('tray overlaps body');
            const buttons=document.querySelectorAll('.ecg-mobile-target,.ecg-mobile-lead,.ecg-mobile-actions button');
            if (buttons.length!==15) issues.push('missing lead controls');
            controls.push(...Array.from(buttons));
          }
          for (const node of controls) {
            const r=node.getBoundingClientRect();
            if (r.width<43.99 || r.height<43.99 || r.x<0 || r.y<0 || r.bottom>innerHeight+1 || r.right>innerWidth+1 ||
                !node.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))) {
              issues.push(node.className+' '+node.getAttribute('aria-label')+' '+[r.x,r.y,r.width,r.height].map(Math.round));
            }
          }
          return issues;
        });
        for(const issue of finds) {console.log(key,issue);errors.push(key+' '+issue);}
        await page.screenshot({path:folder+'/'+key+'.jpg',quality:82});
      }
      console.log(id,mission.id,sizes.length);
    }
  }
  assert.deepEqual(errors,[]);
} finally { await browser.close(); server.kill(); }
