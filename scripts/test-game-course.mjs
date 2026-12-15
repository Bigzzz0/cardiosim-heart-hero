import {checkpointKey} from '../src/types/courseProgress.ts';
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {CaseEngine} from '../src/game/core/CaseEngine.ts';
import {getGameCase} from '../src/game/cases/index.ts';
const port=4192;
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{stdio:'ignore'});
const browser=await chromium.launch({args:["--disable-webgl"],headless:true});
try{
 for(let i=0;i<40;i++){try{if((await fetch(`http://127.0.0.1:${port}`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,250));}
 const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true});
 const base='http://127.0.0.1:'+port;
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base+'/game.html', {waitUntil:'domcontentloaded', timeout:60000});
 for(const order of [['case-01','case-02'],['case-02','case-01']]){
  const student={studentId:'course-'+order[0],name:'Course QA'};
  await page.evaluate(student=>sessionStorage.setItem('cardiosim.game.return.v1',JSON.stringify({
   student,telemetry:{student,preTestScore:0,preTestAnswers:{},postTestScore:0,postTestAnswers:{},discoveredHotspots:[]}
  })),student);
  for(const [index,id] of [...order,order[0]].entries()){
   // Resume the final scene. Full unseeded bedside play is exercised by test-game-browser.
   const config=getGameCase(id);
   const game=new CaseEngine(config);
   game.mission.jumpTo('PATIENT_STABILIZED');
   const save=game.checkpoint();
   save.phaseElapsed=7000;
   save.elapsed=90000;
   save.score.mistakeCount=index;
   const key=checkpointKey(config.id,student.studentId);
   await page.evaluate(({key,save})=>localStorage.setItem(key,JSON.stringify(save)),{key,save});
   await page.goto(base+'/game.html?from=web&case='+id);
   await page.locator('.resume-banner button').first().click();
   await page.getByRole('button',{name:'ดูผลภารกิจ'}).click();
   const results=page.locator('[data-course-results]');
   await results.waitFor();
   assert.equal((await results.innerText()).includes('เฉลี่ย'),index>0);
   const current=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('cardiosim.game.return.v1')).telemetry);
   assert.equal(Object.keys(current.caseResults).length,Math.min(index+1,2));
   assert.equal(current.gameResult.caseId,id);
   assert.equal(current.caseResults[id].demoScore,100-index*3);
   assert.deepEqual(current.caseResults[id].patientComparison.before,config.initialVitals);
   assert.deepEqual(current.caseResults[id].patientComparison.after,config.missions.find(m=>m.id==='PATIENT_STABILIZED').onEnter.vitals);
   assert.ok(Array.isArray(current.caseResults[id].medals));
   assert.equal(await page.locator('.course-unlock').count(),Number(index===1));
   if(index>0){
    assert.equal(current.caseResults[order[1]].demoScore,97);
    assert((await results.innerText()).includes(index===1?'98.5':'95.5'));
    await page.screenshot({path:'screenshots/game-course-'+id+'.png'});
   }
   await page.locator('.result-posttest').click();
   const stage=index===0?'SCENARIO_SELECT':'POSTTEST';
   await page.waitForURL(url=>url.searchParams.get('stage')===stage);
   if(!index){
    await page.locator('.scenario-stage').waitFor();
    await page.goto(base+'/?stage=POSTTEST');
    await page.locator('.scenario-stage').waitFor();
   }else await page.getByText(/แบบทดสอบหลังเรียน|POST.TEST/i).first().waitFor();
   console.log(student.studentId, id, stage);
  }
 }
 assert.deepEqual(errors,[]);
}finally{await browser.close();server.kill();}
