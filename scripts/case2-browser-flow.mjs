export async function runCase2Flow(browser,baseURL,errors=[]) {
  const case2Page=await browser.newPage({viewport:{width:1440,height:900}});
  case2Page.setDefaultTimeout(45000);
  case2Page.setDefaultNavigationTimeout(45000);
  const demoStudent={studentId:'browser-qa',name:'Browser QA'};
  const emptyTelemetry={student:demoStudent,preTestScore:0,preTestAnswers:{},postTestScore:0,postTestAnswers:{},learningGain:0,discoveredHotspots:[],prioritizationErrors:0,medicationErrors:0,ioErrors:0,crisisResponseTimeSeconds:0,totalTimeSeconds:0,surveyScores:{},feedbackText:''};
  await case2Page.addInitScript(value=>{if(!sessionStorage.getItem('cardiosim.game.return.v1'))sessionStorage.setItem('cardiosim.game.return.v1',JSON.stringify(value));},{student:demoStudent,telemetry:emptyTelemetry});
  case2Page.on('pageerror',error=>errors.push(error.message));
  case2Page.on('console',message=>{if(message.type()==='error')errors.push(`${message.text()} ${message.location().url}`);});
  await case2Page.route('**/bedside-media/vt.mp4',route=>route.fulfill({contentType:'video/mp4',body:'invalid'}));
  await case2Page.goto(`${baseURL}/?stage=SCENARIO_SELECT`,{waitUntil:'domcontentloaded'});
  await case2Page.getByRole('button',{name:'เริ่มเล่นสถานการณ์ที่ 2',exact:true}).click();
  await case2Page.waitForURL(url=>url.pathname.endsWith('/game.html')&&url.searchParams.get('case')==='case-02',{waitUntil:'domcontentloaded'});
  await case2Page.locator('.phaser-host canvas').waitFor();
  if(await case2Page.locator('.brand small').innerText()!=='CASE-02')throw new Error('Web scenario selection did not load the Case 2 patient room');
  const case2VitalText=()=>case2Page.locator('.monitor .vital-large b, .monitor .vital-small b').allTextContents();
  if(await case2Page.locator('.monitor-no-trace').count()!==1||JSON.stringify(await case2VitalText())!==JSON.stringify(['144','—','—','26']))throw new Error('Case 2 admission must keep SpO2 and NIBP blank until measured and show the sourced vitals without fabricating a rhythm strip');
  await case2Page.screenshot({path:'screenshots/game-02-handover.png'});
  const case2Canvas=case2Page.locator('.phaser-host canvas');
  const case2Point=async(x,y)=>case2Page.evaluate(({x,y})=>{const id={'550,280':'head','550,395':'chest','490,442':'arm','526,575':'finger','602,558':'wrist','616,645':'leg'}[`${x},${y}`];const at=id?JSON.parse(document.querySelector('main')?.getAttribute('data-patient-targets')??'[]').find(t=>t.id===id):null;if(at){x=at.x;y=at.y;}const canvas=document.querySelector('.phaser-host canvas');const view=JSON.parse(document.querySelector('.room-stage')?.getAttribute('data-world-view')??'null');if(!canvas||!view)throw Error('Case 2 Phaser world view unavailable');const bounds=canvas.getBoundingClientRect();return{x:bounds.left+(x-view.x)/view.width*bounds.width,y:bounds.top+(y-view.y)/view.height*bounds.height};},{x,y});
  // The camera eases back after the interview; aim only once it rests.
  const case2Rest=async()=>{for(let last='',same=0;same<3;){const now=await case2Page.locator('.room-stage').getAttribute('data-world-view');same=now===last?same+1:0;last=now;await case2Page.waitForTimeout(80);}};
  const case2Drag=async(source,target)=>{await case2Rest();const from=await source.boundingBox();if(!from)throw Error('Case 2 drag source bounds unavailable');const end=await case2Point(target.x,target.y);await case2Page.mouse.move(from.x+from.width/2,from.y+from.height/2);await case2Page.mouse.down();await case2Page.mouse.move(end.x,end.y,{steps:9});await case2Page.mouse.up();};
  await case2Page.getByRole('button',{name:'เริ่มดูแลผู้ป่วย'}).click();
  await case2Drag(case2Page.locator('.toolbar button').filter({hasText:'ซักประวัติ'}),{x:550,y:280});
  await case2Page.waitForFunction(()=>document.querySelectorAll('.objective.done').length===1);
  for(const n of [1,2,4,6,7])await case2Page.locator('[data-question=ask-'+n+']').click();
  await case2Page.locator('.interview-sheet .primary').click();
  for(const [index,[name,target]] of [['Stethoscope',{x:550,y:395}],['BP cuff',{x:490,y:442}],['SpO₂',{x:526,y:575}],['กดบุ๋ม',{x:616,y:645}]].entries()){
    await case2Drag(case2Page.locator('.toolbar button').filter({hasText:name}),target);
    await case2Page.waitForFunction(count=>document.querySelectorAll('.objective.done').length>=count,index+1);
  }
  await case2Page.waitForFunction(()=>document.querySelectorAll('.objective.done').length===4);
  if(JSON.stringify(await case2VitalText())!==JSON.stringify(['144','90%','148/88','26']))throw new Error('Measured case 2 vitals must match page 3');
  if(await case2Page.locator('.feedback.error').count())throw new Error('Case 2 assessment should record actions as ungraded practice');
  await case2Page.getByRole('button',{name:'ส่งผลตรวจ',exact:true}).click();
  const diagnosisAnswers=['output','gas','fluid','electrolyte'].flatMap((id,index)=>[[`diagnosis-${index+1}`,`diagnosis-${id}`],[`evidence-${index+1}`,`evidence-${id}`]]);
  const careAnswers=[['care-gas','care-oxygen'],['care-output','care-monitoring'],['care-fluid','care-diuresis'],['care-electrolyte','care-labs']];
  for(const answers of [diagnosisAnswers,careAnswers]){
    if(answers===careAnswers)await case2Page.setViewportSize({width:390,height:844});
    await case2Page.locator('[data-answer-slot='+answers[0][0]+']').waitFor();
    if(answers===diagnosisAnswers){
      await case2Page.locator('.evidence-strip summary').click();
      await case2Page.locator('.evidence-reading').getByText(/BNP 850/).waitFor();
      await case2Page.locator('.evidence-strip summary').click();
    }
    for(const [slot,option] of answers){
      await case2Page.locator(`[data-answer-slot="${slot}"]`).click();
      await case2Page.locator(`[data-answer-option="${option}"]`).click();
    }
    if(await case2Page.locator('.answer-slot.filled').count()!==answers.length)throw new Error('Every source-documented matching slot should be filled');
    await case2Page.getByRole('button',{name:'ยืนยันคำตอบ'}).click();
    if(await case2Page.locator('.feedback.error').count())throw new Error('Case 2 decisions must be recorded without a clinically correct/incorrect judgment');
    await case2Page.getByRole('button',{name:'ต่อไป'}).click();
  }
  await case2Page.setViewportSize({width:1440,height:900});
  await case2Page.locator('main[data-mission="MEDICATION"]').waitFor();
  if(await case2Page.locator('.safety-round').count()!==2||await case2Page.locator('.activity-equipment-token').count())throw new Error('Case 2 medication safety should use two response fields and its own order');
  await case2Page.locator('.medication-order-card summary').click();
  await case2Page.getByText('Amiodarone 150 mg + D5W 100 mL IV drip over 1 hr',{exact:true}).waitFor();
  const pack=case2Page.locator('.med-pack');
  await pack.click();
  await case2Page.locator('.med-pack[aria-expanded=true] img').waitFor();
  await pack.click();
  await case2Page.screenshot({path:'screenshots/game-02-medication.png'});
  const medicationSave=case2Page.getByRole('button',{name:'บันทึกการเตรียมยา',exact:true});
  if(!await medicationSave.isDisabled())throw new Error('Both safety responses must be supplied before saving');
  await case2Page.locator('.safety-round').nth(0).getByText('หัวใจเต้นช้าและความดันโลหิตตก',{exact:true}).click();
  await case2Page.locator('.safety-round').nth(1).getByText('Monitor EKG และเฝ้าระวัง Phlebitis',{exact:true}).click();
  await medicationSave.click();
  await case2Page.getByRole('button',{name:'ต่อไป'}).click();
  await case2Page.locator('.activity-surface-instruction b').getByText('คำนวณสมดุล สารน้ำเข้าและออก').waitFor();
  if(await case2Page.locator('.io-item-token').count()!==3)throw new Error('Case 2 I/O should expose the three source-documented items');
  const oralIntake=case2Page.locator('[data-activity-item="oral-intake"]');
  const intakeZone=case2Page.locator('[data-activity-zone="intake"]');
  await oralIntake.focus();
  await case2Page.keyboard.press('Enter');
  await intakeZone.and(case2Page.locator(':focus')).waitFor();
  await case2Page.keyboard.press('Escape');
  await oralIntake.and(case2Page.locator('[aria-pressed=false]:focus')).waitFor();
  await intakeZone.click();
  if(await case2Page.locator('.io-item-token.placed').count())throw new Error('I/O Escape must cancel without letting a later zone click place the item');
  await oralIntake.click();
  await oralIntake.and(case2Page.locator('[aria-pressed=true]')).waitFor();
  await oralIntake.click();
  await oralIntake.and(case2Page.locator('[aria-pressed=false]')).waitFor();
  await intakeZone.click();
  if(await case2Page.locator('.io-item-token.placed').count())throw new Error('Tapping the picked I/O item again must cancel without placing it');
  await oralIntake.focus();
  await case2Page.keyboard.press('Enter');
  await intakeZone.and(case2Page.locator(':focus')).waitFor();
  await case2Page.keyboard.press('Enter');
  await oralIntake.and(case2Page.locator('.placed')).waitFor();
  await case2Page.locator('[data-activity-item="iv-intake"]:focus').waitFor();
  for(const [item,zone] of [['iv-intake','intake'],['urine-output','output']]){
    await case2Page.locator(`[data-activity-item="${item}"]`).click();
    await case2Page.locator(`[data-activity-zone="${zone}"]`).click();
  }
  for(const [i,n] of ['1300','600','700'].entries())await case2Page.locator('.activity-card input[type=number]').nth(i).fill(n);
  for(const i of [1,2,4,5])await case2Page.locator('.io-care button').nth(i-1).click();
  await case2Page.locator('.balance-options button').filter({hasText:'POSITIVE'}).click();
  await case2Page.getByRole('button',{name:'ยืนยันคำตอบ',exact:true}).click();
  await case2Page.locator('.fluid-check').getByText('คำนวณถูกต้อง',{exact:true}).waitFor();
  await case2Page.getByRole('button',{name:'ยืนยันคำตอบ',exact:true}).click();
  await case2Page.locator('.feedback').getByText(/\+700 mL/).waitFor();
  if(await case2Page.locator('.feedback.error').count())throw new Error('Correct case 2 I/O should pass');
  await case2Page.getByRole('button',{name:'ต่อไป'}).click();
  await case2Page.getByRole('heading',{name:'อาการผู้ป่วย กำลังเปลี่ยนไป',level:1}).waitFor();
  await case2Page.locator('.emergency-room').waitFor();
  if(!await case2Page.locator('.game-hud.is-emergency .hud-emergency').isVisible())throw new Error('Case 2 emergency state should also be visible in the game HUD');
  await case2Page.waitForTimeout(5300);
  await case2Page.getByRole('heading',{name:'ประเมิน ABC อย่างเป็นลำดับ',level:1}).waitFor();
  if(JSON.stringify(await case2VitalText())!==JSON.stringify(['168','88%','86/54','32']))throw Error('Emergency vital signs');
  for(const [index,target] of [{x:550,y:280},{x:550,y:395},{x:602,y:558}].entries()){
    await case2Drag(case2Page.locator('.toolbar button').filter({hasText:'ประเมิน ABC'}),target);
    await case2Page.waitForFunction(count=>document.querySelectorAll('.objective.done').length>=count,index+1);
  }
  if(await case2Page.getByText('เริ่ม CPR',{exact:true}).count())throw Error('Premature CPR');
  await case2Page.getByRole('button',{name:'เตรียมติด ECG'}).click();
  await case2Page.screenshot({path:'screenshots/game-02-ecg.png'});
  for(const step of ['cotton','alcohol','gel']){await case2Page.locator(`[data-ecg-preparation=${step}]`).click();for(let press=0;press<5;press+=1)await case2Page.locator('[data-ecg-apply]').click();await case2Page.locator(`[data-ecg-preparation=${step}]:enabled`).waitFor({state:'detached'});}
  const case2Targets=JSON.parse(await case2Page.locator('main').getAttribute('data-ecg-targets')??'[]');
  const case2Layout=JSON.parse(await case2Page.locator('main').getAttribute('data-ecg-layout')??'{}');
  const case2LeadDrag=async(index)=>{const dock=case2Layout.tray,slot=dock.slots?.[index]??index,columns=dock.columns??case2Targets.length;const tray=await case2Point(dock.x+slot%columns*dock.spacing,dock.y+Math.floor(slot/columns)*(dock.rowHeight??0));const target=case2Targets[index];const end=await case2Point(target.x,target.y);await case2Page.mouse.move(tray.x,tray.y);await case2Page.mouse.down();await case2Page.mouse.move(end.x,end.y,{steps:8});await case2Page.mouse.up();};
  for(let index=0;index<10;index++){await case2LeadDrag(index);await case2Page.waitForFunction(count=>Number(document.querySelector('main')?.getAttribute('data-ecg-placed')??0)>=count,index+1);}
  await case2Page.getByRole('button',{name:'ยืนยัน ECG',exact:true}).click();
  await case2Page.getByRole('button',{name:'บันทึก ECG',exact:true}).click();
  await case2Page.locator('img.rhythm-review').waitFor();
  await case2Page.waitForFunction(()=>document.querySelector('img.rhythm-review')?.naturalWidth>0);
  await case2Page.locator('.ecg-answer-dock').getByRole('radio',{name:'Ventricular tachycardia'}).check();
  await case2Page.getByRole('button',{name:'บันทึกการอ่าน ECG'}).click();
  await case2Page.getByRole('button',{name:'ต่อไป'}).click();
  await case2Page.locator('[data-answer-slot=response]').waitFor();
  if(!await case2Page.locator('[data-room-surface="monitor-response"]').isVisible())throw new Error('Case 2 emergency response should still use the in-room monitor surface');
  for (const [slot, option] of [['response', 'priority-response'], ['equipment', 'defibrillator'], ['team', 'emergency-team'], ['monitor', 'monitor-patient']]) {
    await case2Page.locator(`[data-answer-slot="${slot}"]`).click();
    await case2Page.locator(`[data-answer-option="${option}"]`).click();
  }
  if(await case2Page.locator('.answer-slot.filled').count()!==4)throw new Error('Case 2 should record all four emergency care cards');
  await case2Page.getByRole('button',{name:'ยืนยันคำตอบ'}).click();
  if(await case2Page.locator('.feedback.error').count())throw new Error('Case 2 treatment choice must be recorded without a clinical judgment');
  await case2Page.getByRole('button',{name:'ต่อไป'}).click();
  await case2Page.locator('.recovery-plaque').getByRole('button',{name:'ดูผลภารกิจ',exact:true}).click();
  await case2Page.locator('main[data-mission="CASE_SUMMARY"]').waitFor();
  await case2Page.locator('.results-complete').getByText('จบภารกิจ',{exact:true}).waitFor();
  await case2Page.locator('[data-course-results]').waitFor();
  await case2Page.screenshot({path:'screenshots/game-case-02-result.png',fullPage:true});
  await case2Page.locator('.result-posttest').click();
  await case2Page.waitForURL(url=>url.searchParams.get('stage')==='POSTTEST',{waitUntil:'domcontentloaded'});
  const returned=await case2Page.evaluate(()=>JSON.parse(sessionStorage.getItem('cardiosim.game.return.v1')??'{}'));
  if(returned.telemetry?.gameResult?.caseId!=='case-02'||!returned.telemetry.caseResults?.['case-02'])throw Error('Missing result');
  if(returned.telemetry.caseResults?.['case-01'])throw Error('Case 2 handoff must not require or add an unplayed Case 1');
  if(errors.length)throw new Error(`Case 2/browser integration errors:\n${errors.join('\n')}`);
  console.log('Case 2 passed from web selection through the single-case posttest handoff');
}
