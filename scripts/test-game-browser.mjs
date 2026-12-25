async function interviewPatient(page){
  const touch = await page.evaluate(()=>navigator.maxTouchPoints>0);
  for(const n of [1,3,5,6,7]){
    const button=page.locator('[data-question=ask-'+n+']');
    if(touch)await button.tap();else await button.click();
    await page.locator('[data-question=ask-'+n+'][aria-pressed=true]').waitFor();
  }
}
import {runCase2Flow} from './case2-browser-flow.mjs';
// Same as fingerLift in src/game/dragFeel.ts; this script runs on plain node.
const fingerLift=62;
import {clearAir,openAmpoule,performWorkbenchStep} from './workbench-browser-helpers.mjs';
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';

const port = 4179;
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'], { stdio:'ignore' });
const browser = await chromium.launch({args:['--disable-webgl'],headless:true,...(process.env.CARDIOSIM_BROWSER_CHANNEL?{channel:process.env.CARDIOSIM_BROWSER_CHANNEL}:{})});
const touchDragGesture = async (page, from, to, id=41) => {
  const cdp=await page.context().newCDPSession(page);
  try {
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id,x:from.x,y:from.y,radiusX:4,radiusY:4,force:1}]});
    for(let step=1;step<=8;step++){
      const ratio=step/8;
      await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{id,x:from.x+(to.x-from.x)*ratio,y:from.y+(to.y-from.y)*ratio,radiusX:4,radiusY:4,force:1}]});
    }
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  } finally { await cdp.detach(); }
};
try {
  let ready = false;
  for (let i = 0; i < 40 && !ready; i++) {
    try { const response = await fetch(`http://127.0.0.1:${port}/game.html`); ready = response.ok; } catch { await new Promise(resolve=>setTimeout(resolve,250)); }
  }
  if (!ready) throw new Error('Vite test server did not start');
  const page = await browser.newPage({ viewport:{width:1440,height:1100} });
  await page.addInitScript(()=>{
    const trace=[]; window.__cardioPointerTrace=trace;
    for(const type of ['pointerdown','pointermove','pointerup','pointercancel'])window.addEventListener(type,event=>trace.push({type,pointerId:event.pointerId,button:event.button,x:event.clientX,y:event.clientY,target:event.target instanceof Element?`${event.target.tagName}.${typeof event.target.className==='string'?event.target.className:''}`:'unknown'}),true);
  });
  page.setDefaultTimeout(30000);
  page.setDefaultNavigationTimeout(45000);
  const errors=[]; page.on('pageerror',error=>errors.push(error.message));
  page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
  await page.goto(`http://127.0.0.1:${port}/game.html`);
  await page.locator('.phaser-host canvas').waitFor(); await page.waitForTimeout(900);
  if (await page.title() !== 'CardioSim | Patient Room') throw new Error('Wrong game entry point');
  if (!await page.locator('.phaser-host canvas').isVisible()) throw new Error('Phaser canvas was not rendered');
  const missionPanel=page.locator('.mission-panel');
  const introMetrics=await page.evaluate(()=>{
    const primary=document.querySelector('.full-primary');const toggle=document.querySelector('.mission-toggle');
    if(!primary||!toggle)throw new Error('Missing primary or mission toggle control');
    const primaryBox=primary.getBoundingClientRect();const toggleBox=toggle.getBoundingClientRect();
    return{primary:{width:primaryBox.width,height:primaryBox.height,font:parseFloat(getComputedStyle(primary).fontSize)},toggle:{width:toggleBox.width,height:toggleBox.height}};
  });
  if(introMetrics.primary.width<44||introMetrics.primary.height<44||introMetrics.primary.font<14||introMetrics.toggle.width<44||introMetrics.toggle.height<44)throw new Error('Primary mission controls or text are below the target-size/readability baseline');
  if(await page.getByRole('progressbar',{name:'ความคืบหน้าภารกิจ'}).getAttribute('aria-valuenow')!=='1')throw new Error('Mission progress should be exposed to assistive technology');
  await page.getByRole('button',{name:'เปิดเสียง'}).click();
  await page.getByRole('button',{name:'ปิดเสียง'}).waitFor();
  const volumeToggle=page.getByRole('button',{name:'ปรับระดับเสียง',exact:true});
  const volume=page.getByRole('slider',{name:'ระดับเสียง',exact:true});
  if(await volume.isVisible())throw new Error('Volume slider must stay hidden until its control is opened');
  await volumeToggle.click();
  await volume.waitFor();
  await volume.press('Escape');
  await volume.waitFor({state:'hidden'});
  await page.getByRole('button',{name:'ปิดเสียง'}).click();
  await page.getByRole('button',{name:'เปิดเสียง'}).waitFor();
  await page.getByRole('button',{name:'ย่อภารกิจ'}).click();
  if(!await missionPanel.evaluate(element=>element.classList.contains('mission-collapsed')))throw new Error('Mission panel did not collapse');
  await page.getByRole('button',{name:'แสดงภารกิจ'}).click();
  if(await missionPanel.evaluate(element=>element.classList.contains('mission-collapsed')))throw new Error('Mission panel did not expand');
  await page.screenshot({path:'screenshots/game-handover.png'});
  await page.getByRole('button',{name:'เริ่มดูแลผู้ป่วย'}).click();
  if(await page.locator('.mission-beat').count()!==0)throw new Error('Mission changes should not place a temporary banner over the room');
  const phaseBadge=page.locator('.game-hud .hud-phase');
  if(!(await phaseBadge.innerText()).includes('PATIENT INFORMATION')||!await phaseBadge.evaluate(element=>element.classList.contains('phase-enter')))throw new Error('The game HUD should animate and announce the configured current phase');
  if(!await missionPanel.evaluate(element=>element.classList.contains('mission-collapsed')))throw new Error('Field assessment should start with the compact mission tracker');
  if(await page.locator('.comms-eyebrow').isVisible()||await page.locator('.mission-panel.mode-field .mission-step').isVisible())throw new Error('Field prompt must omit duplicate labels and step counters');
  if(await missionPanel.isVisible())throw Error('Do not duplicate the tutorial');
  await page.locator('.tool-tutorial-tip').waitFor();
  // Team reflection: every point is a same plus icon, so nothing gives the answer away.
  if(await page.locator('.hotspot-control.tutorial-target').count())throw new Error('Patient points must not highlight the correct answer');
  for(const [width,height] of [[320,640],[390,844],[768,1024],[1024,768],[1280,720],[1366,768],[1440,900]]){
    const name='screenshots/game-field-'+width+'x'+height+'.png';
    await page.setViewportSize({width,height});await page.waitForFunction(()=>Math.abs(document.querySelector('.app-shell').getBoundingClientRect().height-innerHeight)<1);await page.waitForTimeout(120);
    const fieldLayout=await page.evaluate(()=>{const room=document.querySelector('.room-stage')?.getBoundingClientRect();const toolbar=document.querySelector('.toolbar')?.getBoundingClientRect();const controls=[...document.querySelectorAll('.toolbar button')].map(element=>{const rect=element.getBoundingClientRect();return{width:rect.width,height:rect.height,visible:rect.width>0&&rect.height>0};});return{width:innerWidth,height:innerHeight,scrollWidth:document.documentElement.scrollWidth,room:room?.toJSON(),toolbar:toolbar?.toJSON(),controls};});
    if(fieldLayout.scrollWidth>width||!fieldLayout.room||!fieldLayout.toolbar||fieldLayout.toolbar.left<0||fieldLayout.toolbar.right>width||fieldLayout.toolbar.bottom>height||fieldLayout.controls.some(control=>!control.visible||control.width<44||control.height<44))throw new Error(`Patient-room controls are clipped or below touch size at ${width}x${height}: ${JSON.stringify(fieldLayout)}`);
    if(width<=760&&(!await page.locator('.game-hud .hud-steps').isVisible()||await page.locator('.game-hud .hud-phase').isVisible()||!await page.locator('.game-hud .hud-step-count').isVisible()))throw new Error('Mobile HUD should use a compact progress rail and readable step count instead of clipping the full phase name');
    await page.screenshot({path:name,fullPage:true});
  }
  await page.setViewportSize({width:1440,height:1100});await page.waitForFunction(()=>Math.abs(document.querySelector('.app-shell').getBoundingClientRect().height-innerHeight)<1);await page.waitForTimeout(120);
  const canvas=page.locator('.phaser-host canvas');
  const point=async (x,y) => page.evaluate(({x,y})=>{const id={'550,280':'head','550,395':'chest','490,442':'arm','526,575':'finger','602,558':'wrist','616,645':'leg'}[`${x},${y}`];const at=id?JSON.parse(document.querySelector('main')?.getAttribute('data-patient-targets')??'[]').find(t=>t.id===id):null;if(at){x=at.x;y=at.y;}const canvas=document.querySelector('.phaser-host canvas');const view=JSON.parse(document.querySelector('.room-stage')?.getAttribute('data-world-view')??'null');if(!canvas||!view)throw Error('Phaser camera world view unavailable');const bounds=canvas.getBoundingClientRect();return{x:bounds.left+(x-view.x)/view.width*bounds.width,y:bounds.top+(y-view.y)/view.height*bounds.height};},{x,y});
  const tap=async(x,y)=>{const p=await point(x,y);await page.mouse.click(p.x,p.y);};
  const drag=async(from,to)=>{const start=await from.boundingBox();if(!start)throw Error('Drag start unavailable');const end=await point(to.x,to.y);await page.mouse.move(start.x+start.width/2,start.y+start.height/2);await page.mouse.down();await page.mouse.move(end.x,end.y,{steps:9});await page.mouse.up();};
  const dragCardTo=async(label,slot)=>{
    const from=page.locator('.answer-card').filter({hasText:label}).first();
    const slotLocator=page.locator(`[data-answer-slot="${slot}"]`);
    await slotLocator.scrollIntoViewIfNeeded(); await from.scrollIntoViewIfNeeded();
    let start=await from.boundingBox(); if(!start)throw Error(`Answer drag bounds unavailable for ${slot}`);
    let startPoint={x:start.x+start.width/2,y:start.y+start.height/2}; let startHit={target:'none',option:false};
    for(let attempt=0;attempt<5&&!startHit.option;attempt++){
      await page.mouse.move(startPoint.x,startPoint.y); await page.waitForTimeout(80);
      const state=await from.evaluate((element,point)=>{const rect=element.getBoundingClientRect();const hit=document.elementFromPoint(point.x,point.y);return{rect:{x:rect.x,y:rect.y,width:rect.width,height:rect.height},hit:hit?`${hit.tagName}.${typeof hit.className==='string'?hit.className:''}`:'none',option:hit?.closest('[data-answer-option]')?.getAttribute('data-answer-option')===element.getAttribute('data-answer-option')};},startPoint);
      start=state.rect; startHit={target:state.hit,option:state.option};
      if(!startHit.option)startPoint={x:start.x+start.width/2,y:start.y+start.height/2};
    }
    if(!startHit.option)throw Error(`Answer card did not settle under the pointer before drag: ${label} ${JSON.stringify({start,startHit})}`);
    const target=await slotLocator.boundingBox(); if(!target)throw Error(`Answer slot bounds unavailable for ${slot}`);
    const endPoint={x:target.x+target.width/2,y:target.y+target.height/2};
    await page.mouse.down(); await page.mouse.move(endPoint.x,endPoint.y,{steps:8}); await page.mouse.up();
    try{await page.waitForFunction(selector=>document.querySelector(selector)?.classList.contains('filled'),`[data-answer-slot="${slot}"]`,{timeout:1500});}
    catch{await page.screenshot({path:`screenshots/game-answer-drag-${slot}.png`,fullPage:true});throw new Error(`Answer card did not reach ${slot}: ${JSON.stringify({label,start,target,startHit,disabled:await from.isDisabled(),ghost:await page.locator('.answer-ghost').count(),gameState:await page.locator('main').evaluate(element=>({paused:element.dataset.gamePaused,pending:element.dataset.interactionPending,confirmed:element.dataset.decisionConfirmed,decisions:element.dataset.decisionCount})),pointerTrace:await page.evaluate(()=>window.__cardioPointerTrace.slice(-14)),viewport:await page.evaluate(()=>({width:innerWidth,height:innerHeight,devicePixelRatio,scrollX,scrollY})),slotText:await slotLocator.innerText(),feedback:await page.locator('.feedback').innerText()})}`);}
  };
  const checkLeadLayout=async(width,height,screenshot)=>{
    await page.setViewportSize({width,height}); await page.waitForFunction(()=>Math.abs(document.querySelector('.app-shell').getBoundingClientRect().height-innerHeight)<1);await page.waitForTimeout(120);
    if(width<=760&&(!await page.locator('.game-hud.is-emergency .hud-emergency').isVisible()||await page.locator('.game-hud.is-emergency .hud-step-count').isVisible()))throw new Error('Emergency mobile HUD should keep the alarm badge and compact progress rail in view');
    const layout=await page.evaluate(()=>{
      const canvas=document.querySelector('.phaser-host canvas');if(!canvas)throw new Error('Missing Phaser canvas');
      const canvasRect=canvas.getBoundingClientRect();const panelRect=document.querySelector('.mission-panel')?.getBoundingClientRect();
      const gameLayout=JSON.parse(document.querySelector('main')?.dataset.ecgLayout??'{}');
      const configuredTargets=JSON.parse(document.querySelector('main')?.dataset.ecgTargets??'[]');
      const confirmRect=document.querySelector('.compact-primary')?.getBoundingClientRect();
      let targetsInView;
      if(innerWidth<=760){
        targetsInView=[...document.querySelectorAll('.ecg-mobile-target')].map(element=>{const rect=element.getBoundingClientRect();return{id:element.getAttribute('aria-label')||element.dataset.mobileEcgTarget,left:rect.left,top:rect.top,right:rect.right,bottom:rect.bottom,width:rect.width,height:rect.height,inside:rect.left>=0&&rect.top>=0&&rect.right<=innerWidth&&rect.bottom<=innerHeight,covered:false};});
      }else{
        const view=JSON.parse(document.querySelector('.room-stage')?.getAttribute('data-world-view')??'null');if(!view)throw new Error('Phaser world view missing during ECG layout check');const scaleX=canvasRect.width/view.width,scaleY=canvasRect.height/view.height;
        const overlays=['.monitor','.toolbar','.room-topline','.mission-panel'].map(selector=>document.querySelector(selector)?.getBoundingClientRect()).filter(Boolean);
        targetsInView=configuredTargets.map(target=>{const x=canvasRect.left+(target.x-view.x)*scaleX,y=canvasRect.top+(target.y-view.y)*scaleY,r=23*Math.min(scaleX,scaleY);return{id:target.id,left:x-r,top:y-r,right:x+r,bottom:y+r,width:r*2,height:r*2,inside:x-r>=0&&x+r<=innerWidth&&y-r>=0&&y+r<=innerHeight&&x-r>=canvasRect.left&&x+r<=canvasRect.right&&y-r>=canvasRect.top&&y+r<=canvasRect.bottom,covered:overlays.some(rect=>rect&&x+r>rect.left&&x-r<rect.right&&y+r>rect.top&&y-r<rect.bottom)};});
      }
      const view=JSON.parse(document.querySelector('.room-stage')?.getAttribute('data-world-view')??'null');
      const trayPoints=innerWidth<=760?[]:configuredTargets.map((target,index)=>{const scaleX=canvasRect.width/view.width,scaleY=canvasRect.height/view.height;const dock=gameLayout.tray,slot=dock.slots?.[index]??index,columns=dock.columns??configuredTargets.length;const x=canvasRect.left+(dock.x+slot%columns*dock.spacing-view.x)*scaleX,y=canvasRect.top+(dock.y+Math.floor(slot/columns)*(dock.rowHeight??0)-view.y)*scaleY,r=23*Math.min(scaleX,scaleY);return{id:target.id,left:x-r,top:y-r,right:x+r,bottom:y+r,inside:x-r>=0&&x+r<=innerWidth&&y-r>=0&&y+r<=innerHeight};});
      const room=document.querySelector(innerWidth<=760?'.room-stage':'.simulation')?.getBoundingClientRect();const procedure=document.querySelector('.ecg-mobile-procedure')?.getBoundingClientRect();
      return{scrollWidth:document.documentElement.scrollWidth,viewportWidth:innerWidth,viewportHeight:innerHeight,canvas:canvasRect.toJSON(),panel:panelRect?.toJSON(),confirm:confirmRect?.toJSON(),targets:targetsInView,trayPoints,room:room?.toJSON(),procedure:procedure?.toJSON(),toolbar:document.querySelector('.toolbar')?.getBoundingClientRect().toJSON()};
    });
    if(layout.scrollWidth>layout.viewportWidth)throw new Error(`ECG layout overflows horizontally at ${width}x${height}`);
    if(!layout.room||layout.canvas.left<layout.room.left-1||layout.canvas.top<layout.room.top-1||layout.canvas.right>layout.room.right+1||layout.canvas.bottom>layout.room.bottom+1)throw new Error(`Phaser canvas escapes the visible Patient Room at ${width}x${height}: ${JSON.stringify(layout)}`);
    const failed=layout.targets.find(target=>!target.inside||target.covered);
    if(failed)throw new Error(`ECG target ${failed.id} is hidden or covered at ${width}x${height}: ${JSON.stringify(layout)}`);
    if(width<=760){
      if(layout.targets.length!==10||layout.targets.some(target=>target.width<44||target.height<44))throw new Error(`Portrait ECG must expose ten accessible touch targets: ${JSON.stringify(layout.targets)}`);
      if(!await page.locator('.ecg-mobile-procedure').isVisible())throw new Error('Portrait ECG screen must expose its touch procedure overlay');
      if(!layout.room||!layout.procedure||layout.procedure.top<140||layout.procedure.bottom>layout.room.bottom+1)throw new Error(`Portrait ECG procedure must stay below the emergency HUD while keeping its controls in view: ${JSON.stringify(layout)}`);
      for(const control of await page.locator('.ecg-mobile-lead,.ecg-mobile-target').all()){
        const box=await control.boundingBox();if(!box||box.width<44||box.height<44||box.left<0||box.right>width||box.top<layout.procedure.top||box.bottom>height)throw new Error('Portrait ECG touch control is too small or outside the visible procedure panel');
      }
    }else{
      const failedTray=layout.trayPoints.find(point=>!point.inside);
      if(failedTray)throw new Error(`ECG tray item ${failedTray.id} is outside the viewport at ${width}x${height}: ${JSON.stringify(layout)}`);
      if(await page.locator('.toolbar').isVisible())throw new Error('Medical toolbar must be hidden during ECG placement');
      const confirm=layout.confirm;
      if(!confirm||confirm.width<44||confirm.height<44||confirm.left<0||confirm.right>width||confirm.top<0||confirm.bottom>height)throw new Error(`ECG confirm is not reachable at ${width}x${height}: ${JSON.stringify(layout)}`);
    }
    await page.screenshot({path:screenshot,fullPage:true});
  };
  const prepareSkin=async(target,action)=>{for(const step of ['cotton','alcohol','gel']){await target.locator(`[data-ecg-preparation=${step}]`)[action]();for(let press=0;press<5;press+=1)await target.locator('[data-ecg-apply]')[action]();await target.locator(`[data-ecg-preparation=${step}]:enabled`).waitFor({state:'detached'});}};
  const dragDomTo=async(source,target,label)=>{
    await target.scrollIntoViewIfNeeded();await source.scrollIntoViewIfNeeded();
    const from=await source.boundingBox(),to=await target.boundingBox();
    if(!from||!to)throw new Error(`Activity drag bounds unavailable: ${label}`);
    const start={x:from.x+from.width/2,y:from.y+from.height/2},end={x:to.x+to.width/2,y:to.y+to.height/2};
    await page.mouse.move(start.x,start.y);await page.waitForTimeout(80);await page.mouse.down();await page.mouse.move(end.x,end.y,{steps:8});await page.mouse.up();
  };
  const dragMedicationStep=async(stepId)=>{
    await dragDomTo(page.locator('.activity-equipment-token'),page.locator(`[data-activity-step-target="${stepId}"]`),stepId);
    await page.waitForFunction(id=>document.querySelector(`[data-activity-step-target="${id}"]`)?.classList.contains('complete'),stepId,{timeout:2500});
  };
  const dragSyringePlungerTo=async(amount)=>{
    const plunger=page.locator('[data-syringe-plunger]');await plunger.scrollIntoViewIfNeeded();const box=await plunger.boundingBox();const instrument=await page.locator('[data-syringe-track]').boundingBox();const maximum=Number(await plunger.getAttribute('aria-valuemax'));if(!box||!instrument||!maximum)throw Error('Syringe geometry missing');
    const value=Number(await plunger.getAttribute('aria-valuenow'));const start={x:box.x+box.width/2,y:box.y+box.height/2};const end={x:start.x+(amount-value)/maximum*instrument.width,y:start.y};
    await page.mouse.move(start.x,start.y);await page.mouse.down();await page.mouse.move(end.x,end.y,{steps:10});await page.mouse.up();
  };
  const dragIoItemToZone=async(itemId,zoneId)=>{
    await dragDomTo(page.locator(`[data-activity-item="${itemId}"]`),page.locator(`[data-activity-zone="${zoneId}"]`),itemId);
  };
  const checkActivityResponsive=async(surfaceId)=>{
    const original=page.viewportSize();
    for(const [width,height] of [[1440,900],[1280,720],[1024,768],[390,844]]){
      await page.setViewportSize({width,height});await page.waitForTimeout(90);
      const layout=await page.evaluate(selector=>{
        const panel=document.querySelector('.mission-panel');const surface=document.querySelector(selector);const primary=document.querySelector('.mission-panel[data-preparing="true"] .workbench-confirm,.mission-panel[data-preparing="true"] .syringe-confirm,.mission-panel:not([data-preparing="true"]) .full-primary');
        const primaryRect=primary?.getBoundingClientRect();return{scrollWidth:document.documentElement.scrollWidth,panel:panel?.getBoundingClientRect().toJSON(),surface:surface?.getBoundingClientRect().toJSON(),primarySize:primary&&primaryRect?{width:primaryRect.width,height:primaryRect.height,font:parseFloat(getComputedStyle(primary).fontSize)}:null};
      },`[data-room-surface="${surfaceId}"]`);
      if(layout.scrollWidth>width||!layout.panel||!layout.surface||layout.panel.left<0||layout.panel.right>width||layout.surface.left<0||layout.surface.right>width)throw new Error(`${surfaceId} overflows at ${width}x${height}: ${JSON.stringify(layout)}`);
      const minFont=surfaceId==='io-board'&&width<=430?13:14;
      if(!layout.primarySize||layout.primarySize.width<44||layout.primarySize.height<44||layout.primarySize.font<minFont)throw new Error(`${surfaceId} primary control is below the touch/readability baseline at ${width}x${height}: ${JSON.stringify(layout)}`);
      // The worksheet scrolls inside its own surface, not the whole panel.
      await page.locator('.mission-panel[data-preparing="true"] .workbench-confirm,.mission-panel[data-preparing="true"] .syringe-confirm,.mission-panel:not([data-preparing="true"]) .full-primary').scrollIntoViewIfNeeded();
      const reachable=await page.locator('.mission-panel[data-preparing="true"] .workbench-confirm,.mission-panel[data-preparing="true"] .syringe-confirm,.mission-panel:not([data-preparing="true"]) .full-primary').evaluate(element=>{const rect=element.getBoundingClientRect();return rect.width>=44&&rect.height>=44&&rect.top>=0&&rect.bottom<=innerHeight&&element.contains(document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2));});
      if(!reachable)throw new Error(`${surfaceId} Confirm is not reachable at ${width}x${height}`);
      await page.locator('.in-room-activity-surface').first().evaluate(element=>{element.scrollTop=0;});
      await page.screenshot({path:`screenshots/game-${surfaceId}-${width}x${height}.png`,fullPage:true});
    }
    await page.setViewportSize(original);await page.waitForTimeout(100);
  };
  const tool=name=>page.locator('.toolbar button').filter({hasText:name});
  console.log('after intro',await page.locator('.phase-label').innerText(),await canvas.boundingBox());
  const interview=tool('ซักประวัติ');
  await page.keyboard.press('1');
  if(await interview.getAttribute('aria-pressed')!=='true')throw new Error('Keyboard shortcut 1 should select the active mission tool');
  await page.keyboard.press('Escape');
  if(await interview.getAttribute('aria-pressed')!=='false')throw new Error('Escape should clear the selected tool');
  const interviewBox=await interview.boundingBox(); if(!interviewBox)throw Error('Interview tool bounds unavailable');
  await page.mouse.move(interviewBox.x+interviewBox.width/2,interviewBox.y+interviewBox.height/2); await page.mouse.down(); await page.mouse.move(100,30,{steps:5}); await page.mouse.up();
  if(await interview.getAttribute('aria-pressed')!=='false'||await page.locator('.objective.done').count())throw new Error('Dropping outside the room should cancel the tool drag');
  await interview.click();
  if(await interview.getAttribute('aria-pressed')!=='true'||await page.locator('.objective.done').count()||await page.evaluate(()=>document.body.classList.contains('dragging')))throw new Error('A click should select the tool without starting a drag or assessment');
  const interviewStart=await interview.boundingBox();if(!interviewStart)throw Error('Interview tool bounds unavailable for focused drag test');
  const interviewTarget=await point(550,280);
  await page.mouse.move(interviewStart.x+interviewStart.width/2,interviewStart.y+interviewStart.height/2);await page.mouse.down();
  await page.mouse.move(interviewStart.x+interviewStart.width/2+24,interviewStart.y+interviewStart.height/2,{steps:2});
  await page.waitForFunction(()=>document.body.classList.contains('dragging')&&getComputedStyle(document.querySelector('.mission-panel')).visibility==='hidden');
  await page.mouse.move(interviewTarget.x,interviewTarget.y,{steps:8});await page.mouse.up();
  await page.waitForFunction(()=>!document.body.classList.contains('dragging'));
  await page.locator('.interview-sheet').waitFor();
  await page.getByRole('button',{name:'พักเกม'}).click();
  await page.getByRole('dialog',{name:'พักภารกิจชั่วคราว'}).waitFor();
  await page.getByRole('button',{name:'กลับไปเล่น'}).click();
  await interviewPatient(page);
  await page.screenshot({path:'screenshots/game-interview.png'});
  await page.locator('.interview-sheet .primary').click();
  await page.getByRole('button',{name:'แสดงภารกิจ'}).click();
  await page.getByRole('button',{name:/Patient chart/}).click();
  const chartClose=page.getByRole('button',{name:'ปิด Chart'});
  await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='ปิด Chart');
  for(const key of ['Tab','Shift+Tab','Shift+Tab','Tab']){
    await page.keyboard.press(key);
    if(!await page.evaluate(()=>document.querySelector('.chart-modal')?.contains(document.activeElement)))throw new Error(`${key} should remain inside the Patient Chart dialog`);
  }
  await page.keyboard.press('Escape');
  await page.locator('.chart-modal').waitFor({state:'detached'});
  if(!await page.evaluate(()=>document.activeElement instanceof HTMLElement&&document.activeElement.classList.contains('chart-button')))throw new Error('Closing Patient Chart should restore focus to its opener');
  await page.getByRole('button',{name:/Patient chart/}).click();
  await page.locator('.unknown').first().waitFor();
  await page.locator('.chart-entry').getByText(/ผู้ป่วยหญิงอายุ 65 ปี/).waitFor();
  await chartClose.click();
  await page.getByRole('button',{name:'ย่อภารกิจ'}).click();
  await drag(tool('Stethoscope'),{x:550,y:280});
  await page.locator('.interaction-toast.error').waitFor();
  if(await page.locator('.mission-panel .feedback.error').isVisible())throw new Error('Immediate interaction feedback should not repeat in the mission tracker');
  await page.locator('.interaction-toast.error').waitFor({state:'detached'});
  await page.locator('.mission-panel .feedback.error').waitFor();
  if(await page.locator('.objective.done').count()!==0)throw new Error('A tool dropped on the wrong hotspot must show feedback without completing the assessment');
  await drag(tool('Stethoscope'),{x:550,y:395});
  await page.locator('.interaction-toast.success').getByText(/fine crackles/i).waitFor();
  if((await page.locator('.interaction-toast.success').innerText()).includes('✓'))throw new Error('Success feedback should use one confirmation icon instead of duplicating check marks in its message');
  await page.locator('.interaction-toast.success').waitFor({state:'detached'});
  await page.locator('.mission-panel [data-result-slot="lungs"][data-received="true"]').waitFor();
  if(await page.locator('.mission-panel .feedback').getByText(/fine crackles/i).isVisible())throw new Error('Collected findings should not duplicate the success message in the mission tracker');
  await page.screenshot({path:'screenshots/game-interaction-desktop.png',fullPage:true});
  await page.keyboard.press('1');
  const armTarget=page.locator('[data-patient-hotspot="arm"]');
  await armTarget.focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(1200);
  if(await page.locator('.objective.done').count()!==2)throw new Error('Keyboard selection and focused hotspot activation should perform the same configured patient interaction');
  await drag(tool('SpO₂'),{x:526,y:575}); await page.waitForTimeout(1000);
  await drag(tool('กดบุ๋ม'),{x:616,y:645}); await page.waitForTimeout(1000);
  await page.screenshot({path:'screenshots/game-assessment.png',fullPage:true});
  await page.getByRole('button',{name:'ส่งผลตรวจ',exact:true}).click();
  await page.locator('[data-answer-slot=diagnosis-1]').waitFor();
  if(!await missionPanel.evaluate(element=>element.classList.contains('mode-bedside-clipboard'))||await missionPanel.evaluate(element=>element.classList.contains('mission-collapsed'))||!await page.locator('[data-room-surface="bedside-clipboard"]').isVisible())throw new Error('Diagnosis and nursing answers should open on the in-room bedside clipboard');
  const decisionBoardLayout=await page.locator('.matching-board').evaluate(element=>{
    const laneBoard=element.classList.contains('lane-board');
    const container=laneBoard?element.closest('.board-surface')??element:element;
    const gridTarget=laneBoard?element.querySelector('.answer-slots')??element:element;
    return {columns:getComputedStyle(gridTarget).gridTemplateColumns.split(' ').length,box:container.getBoundingClientRect().toJSON()};
  });
  if(decisionBoardLayout.columns<2||decisionBoardLayout.box.width<500)throw new Error('Decision answers should use a readable multi-column board');
  const answerFont=await page.locator('.answer-card b').first().evaluate(element=>parseFloat(getComputedStyle(element).fontSize));
  if(answerFont<14)throw new Error(`Decision answer text is too small: ${answerFont}px`);
  await page.locator('.evidence-strip summary').click();
  await page.locator('.evidence-reading').getByText(/BUN 35/).waitFor();
  await page.screenshot({path:'screenshots/game-labs.png'});
  await page.locator('.evidence-strip summary').click();
  const answer=id=>page.locator('[data-answer-option="'+id+'"]').click();
  await dragCardTo('Decreased Cardiac Output','diagnosis-1');
  for(const id of ['evidence-abdominal','diagnosis-gas','evidence-gas','diagnosis-fluid','evidence-fluid','diagnosis-electrolyte','evidence-electrolyte'])await answer(id);
  await page.getByRole('button',{name:'ยืนยันคำตอบ'}).click();
  await page.locator('.feedback.error').waitFor();
  await page.locator('[data-answer-slot=evidence-1]').click();await answer('evidence-output');
  await page.getByRole('button',{name:'ยืนยันคำตอบ'}).click(); await page.locator('.feedback.success').waitFor();
  await page.getByRole('button',{name:'ต่อไป'}).click();
  await page.screenshot({path:'screenshots/game-care-plan.png'});
  for(const id of ['care-monitoring','care-drinking','care-diuresis','care-labs'])await answer(id);
  await page.getByRole('button',{name:'ยืนยันคำตอบ'}).click(); await page.locator('.feedback.error').waitFor();
  await page.locator('[data-answer-slot=care-gas]').click();await answer('care-oxygen');
  await page.getByRole('button',{name:'ยืนยันคำตอบ'}).click(); await page.locator('.feedback.success').waitFor();
  await page.getByRole('button',{name:'ต่อไป'}).click();
  await page.locator('main[data-mission="MEDICATION"]').waitFor();await page.locator('[data-workbench-step="step_order_check"]').waitFor();
  if(!await missionPanel.evaluate(element=>element.classList.contains('mode-medication-station'))||!await page.locator('[data-room-surface="medication-station"]').isVisible()||!await page.locator('.activity-notice').isVisible())throw new Error('Medication should use the in-room preparation station and show its demo status');
  await checkActivityResponsive('medication-station');
  const prepSteps=['step_order_check','step_label_check','step_handwash_prep','step_draw_med','step_recheck_label','step_patient_id','step_administer_record'];
  await page.locator('.workbench-confirm').click();await page.locator('.feedback.error').waitFor();
  for(const step of prepSteps.slice(0,3))await performWorkbenchStep(page,step,dragDomTo);
  await openAmpoule(page);
  await dragDomTo(page.locator('.syringe-tool-token'),page.locator('[data-syringe-ampoule-target="ampoule"]'),'syringe to ampoule');
  await page.locator('[data-syringe-plunger]').waitFor();
  await dragSyringePlungerTo(2);
  await page.locator('.syringe-confirm').click();await page.locator('.feedback.error').waitFor();
  if(await page.locator('[data-activity-step-target="step_draw_med"]').evaluate(element=>element.classList.contains('complete')))throw new Error('An incorrect syringe volume should not complete the medication step');
  await dragSyringePlungerTo(4);
  await page.locator('.syringe-confirm').click();await clearAir(page);await page.locator('[data-activity-step-target="step_draw_med"].complete').waitFor({state:'attached'});
  for(const step of prepSteps.slice(4))await performWorkbenchStep(page,step,dragDomTo);
  const medicationSelects=page.locator('.activity-card select');
  const medicationNumbers=page.locator('.activity-card input[type="number"]');
  await medicationSelects.nth(0).selectOption({label:'Furosemide (Lasix)'});
  await medicationNumbers.nth(0).fill('10');
  await medicationSelects.nth(1).selectOption({label:'IV stat'});
  await page.locator('.field-review-note').getByText(/ยังไม่ตัดสินถูกผิด/).waitFor();
  await medicationSelects.nth(2).selectOption({label:'Hypokalemia'});
  await medicationSelects.nth(3).selectOption({label:'BP, urine output, K⁺'});
  await page.getByRole('button',{name:'บันทึกการเตรียมยา'}).click();
  await page.locator('.feedback.error').waitFor();
  await medicationNumbers.nth(0).fill('40');
  await page.getByRole('button',{name:'บันทึกการเตรียมยา'}).click();
  await page.locator('.feedback.success').waitFor();
  await page.getByRole('button',{name:'ต่อไป'}).click();
  await page.locator('.activity-surface-instruction b').getByText('คำนวณสมดุล สารน้ำเข้าและออก').waitFor();
  await checkActivityResponsive('io-board');
  const ioNumbers=page.locator('.activity-card input[type="number"]');
  await ioNumbers.nth(0).fill('1100');await ioNumbers.nth(1).fill('3000');await ioNumbers.nth(2).fill('200');
  for(const i of [1,2,4,7])await page.locator('.io-care button').nth(i-1).click();
  await dragIoItemToZone('iv-intake','output'); await dragIoItemToZone('oral-intake','intake'); await dragIoItemToZone('urine-output','output');
  await page.getByRole('button',{name:/POSITIVE/}).click(); await page.getByRole('button',{name:'ยืนยันคำตอบ'}).click();
  await page.locator('.feedback.error').waitFor();
  await dragIoItemToZone('iv-intake','intake');
  if(!await ioNumbers.nth(2).isDisabled())throw new Error('A checked calculation must stay as submitted');
  await page.locator('.io-calculation-panel .fluid-check').getByText('1,900',{exact:false}).first().waitFor();
  await page.getByRole('button',{name:'ยืนยันคำตอบ'}).click();
  await page.locator('.feedback.success').waitFor(); await page.emulateMedia({reducedMotion:'reduce'}); await page.getByRole('button',{name:'ต่อไป'}).click();
  await page.getByRole('heading',{name:'อาการผู้ป่วย กำลังเปลี่ยนไป',level:1}).waitFor();
  const alarmMotion=await page.locator('.emergency-room').evaluate(element=>({reduced:matchMedia('(prefers-reduced-motion: reduce)').matches,duration:parseFloat(getComputedStyle(element,'::after').animationDuration)}));
  if(!alarmMotion.reduced||alarmMotion.duration>0.001)throw new Error('Emergency visual motion should honor prefers-reduced-motion');
  await page.screenshot({path:'screenshots/game-alarm.png'});
  // Reduced motion also holds the EKG clip, so go back to normal motion here.
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.waitForTimeout(5300);
  await page.getByRole('heading',{name:'ประเมิน ABC อย่างเป็นลำดับ',level:1}).waitFor();
  if(!await page.locator('.game-hud.is-emergency .hud-emergency').isVisible())throw new Error('Emergency should visibly change the game HUD and identify the urgent state');
  const hand=tool('ประเมิน ABC');
  for(const [x,y] of [[550,280],[550,395],[602,558]]) { await drag(hand,{x,y}); await page.waitForTimeout(1000); }
  await page.screenshot({path:'screenshots/game-emergency.png',fullPage:true});
  await page.getByRole('button',{name:'เตรียมติด ECG'}).click();
  await page.getByRole('heading',{name:'เชื่อมต่อ สัญญาณหัวใจ',level:1}).waitFor();
  await prepareSkin(page,'click');
  if(!await missionPanel.evaluate(element=>element.classList.contains('mode-procedure'))||!await missionPanel.locator('.ecg-band').isVisible())throw new Error('ECG placement should show the compact procedure side card');
  for(const [width,height,path] of [[1440,900,'screenshots/game-ecg-1440x900.png'],[1280,720,'screenshots/game-ecg-1280x720.png'],[1024,768,'screenshots/game-ecg-1024x768.png'],[390,844,'screenshots/game-ecg-390x844.png']])await checkLeadLayout(width,height,path);
  await page.setViewportSize({width:1440,height:1100}); await page.waitForFunction(()=>Math.abs(document.querySelector('.app-shell').getBoundingClientRect().height-innerHeight)<1);await page.waitForTimeout(120);
  // Wait for the Phaser backing canvas and its camera to finish the portrait-to-desktop change.
  // CSS can reach its final size several frames before the world coordinates match.
  await page.waitForFunction(() => {
    const canvas = document.querySelector('.phaser-host canvas');
    const view = JSON.parse(document.querySelector('.room-stage')?.dataset.worldView ?? 'null');
    if (!canvas || !view || canvas.width !== innerWidth || canvas.height !== innerHeight) return false;
    return Math.abs(view.width / view.height - innerWidth / innerHeight) < .001 &&
      Math.abs(canvas.getBoundingClientRect().width - innerWidth) < 1;
  });
  const ecgLayout=JSON.parse(await page.locator('main').getAttribute('data-ecg-layout')??'{}');
  const configuredLeads=JSON.parse(await page.locator('main').getAttribute('data-ecg-targets')??'[]');
  const dock=ecgLayout.tray,columns=dock.columns??configuredLeads.length;
  const starts=configuredLeads.map((_,index)=>{const slot=dock.slots?.[index]??index;return{x:dock.x+slot%columns*dock.spacing,y:dock.y+Math.floor(slot/columns)*(dock.rowHeight??0)};});
  const targets=configuredLeads.map(target=>[target.x,target.y]);
  const dragLead=async(index,target)=>{const from=await point(starts[index].x,starts[index].y);const to=await point(target[0],target[1]);await page.mouse.move(from.x,from.y);await page.mouse.down();await page.mouse.move(to.x,to.y,{steps:8});await page.mouse.up();};
  // Dropping a chest lead off-target keeps it unplaced and retryable.
  await dragLead(0,[targets[0][0]-60,targets[0][1]+30]);
  await page.locator('.mission-panel .feedback').getByText(/ถือสาย V1 อยู่|ยังไม่เกาะตำแหน่ง/).waitFor({timeout:12000}).catch(async()=>{
    await page.screenshot({path:'screenshots/game-ecg-wrong-drop-debug.png',fullPage:true});
    throw new Error(`Incorrect ECG placement did not show retry feedback: ${JSON.stringify({feedback:await page.locator('.mission-panel .feedback').innerText(),placed:await page.locator('main').getAttribute('data-ecg-placed'),canvas:await canvas.boundingBox(),camera:await page.locator('.room-stage').evaluate(element=>({world:element.getAttribute('data-world-view'),stage:element.getBoundingClientRect().toJSON(),host:element.querySelector('.phaser-host')?.getBoundingClientRect().toJSON()})),canvasBuffer:await page.locator('.phaser-host canvas').evaluate(element=>({width:element.width,height:element.height})),pointerTrace:await page.evaluate(()=>window.__cardioPointerTrace.slice(-12))})}`);
  });
  if(await page.locator('main').getAttribute('data-ecg-placed')!=='0')throw new Error('Off-target ECG drop must not place the lead');
  await page.waitForTimeout(350); // Allow the visibly returning lead to reach its tray before retrying it.
  for(let index=0;index<targets.length;index++){
    await dragLead(index,targets[index]);
    await page.waitForFunction(expected=>Number(document.querySelector('main')?.getAttribute('data-ecg-placed')??0)>=expected,index+1,{timeout:3500}).catch(async()=>{
      await page.screenshot({path:'screenshots/game-ecg-placement-failure.png',fullPage:true});
      throw new Error(`ECG lead ${index+1} did not snap; placed=${await page.locator('main').getAttribute('data-ecg-placed')}; feedback=${await page.locator('.feedback').innerText()}`);
    });
  }
  await missionPanel.locator('.ecg-band-count').getByText('10/10').waitFor();
  if(await missionPanel.locator('.compact-primary').isDisabled())throw new Error('ECG confirm should be enabled at 10/10 leads');
  await page.screenshot({path:'screenshots/game-ecg.png',fullPage:true});
  await page.getByRole('button',{name:'ยืนยัน ECG',exact:true}).click();
  await page.getByRole('button',{name:'บันทึก ECG',exact:true}).click();
  await page.getByRole('dialog',{name:'จอทบทวนคลื่น ECG'}).waitFor();
  const rhythm=name=>page.locator('.ecg-review-console').getByRole('radio',{name});
  const trace=page.locator('video.rhythm-review');
  await trace.waitFor();
  await page.waitForFunction(()=>document.querySelector('video.rhythm-review')?.currentTime>0);
  if(!await trace.evaluate(v=>v.loop&&v.muted&&v.videoWidth>0))throw Error('Expected a looping silent EKG clip');
  await page.getByRole('button',{name:'พักเกม'}).click();
  await page.waitForFunction(()=>document.querySelector('video.rhythm-review')?.paused);
  await page.getByRole('button',{name:'กลับไปเล่น'}).click();
  await page.waitForFunction(()=>document.querySelector('video.rhythm-review')?.paused===false);
  await page.screenshot({path:'screenshots/game-rhythm-review.png'});
  await rhythm('Atrial fibrillation').check();
  await page.getByRole('button',{name:'บันทึกการอ่าน ECG'}).click(); await page.locator('.feedback.error').waitFor();
  await rhythm('Sinus tachycardia').check();
  await page.getByRole('button',{name:'บันทึกการอ่าน ECG'}).click(); await page.locator('.feedback.success').waitFor();
  await page.getByRole('button',{name:'ต่อไป'}).click();
  await page.locator('.surface-instruction b').getByText('เลือกการตอบสนอง แล้วดูผลที่ผู้ป่วย').waitFor();
  const emergencyBoard=page.locator('[data-room-surface="monitor-response"]');
  await emergencyBoard.getByText('จัดการ์ดข้อความลงกรอบ').waitFor();
  if(await emergencyBoard.locator('.answer-card svg, .answer-card .drag-grip').count())throw new Error('Emergency answer cards should display text without icons');
  await emergencyBoard.getByText('Furosemide 40 mg IV stat',{exact:true}).waitFor();
  await page.screenshot({path:'screenshots/game-urgent-care.png'});
  await dragCardTo('เพิ่มสารน้ำ IV อย่างรวดเร็ว','response');
  await dragCardTo('Monitor EKG และ Vital signs อย่างต่อเนื่อง','monitoring');
  await dragCardTo('เตรียม/เพิ่มระดับการให้ออกซิเจนตามอาการ','oxygen');
  await dragCardTo('ให้ Furosemide ตามแผนการรักษา','medication');
  if(!await page.getByRole('button',{name:'ยืนยันคำตอบ',exact:true}).isDisabled())throw new Error('Case 1 requires choosing a medication as well as all four care cards');
  await emergencyBoard.getByLabel('เลือกยาตาม Doctor Order',{exact:true}).selectOption({label:'Furosemide (Lasix)'});
  if(await emergencyBoard.locator('.answer-slot.filled b svg').count())throw new Error('An emergency answer should stay text-only after dropping it');
  await page.getByRole('button',{name:'ยืนยันคำตอบ'}).click();
  await page.locator('.feedback.error').waitFor();
  await dragCardTo('จัดท่า High Fowler’s position','response');
  await page.getByRole('button',{name:'ยืนยันคำตอบ'}).click(); await page.locator('.feedback.success').waitFor();
  await page.getByRole('button',{name:'ต่อไป'}).click();
  await page.getByRole('heading',{name:'ผู้ป่วยตอบสนอง ต่อการดูแล',level:1}).waitFor();
  if(!await page.locator('.room-stage.recovery-room').isVisible()||await page.locator('.room-stage.emergency-room').count())throw new Error('Patient recovery should shift the room out of emergency mode and acknowledge stabilization in-scene');
  const recoveryResult=page.locator('.recovery-plaque').getByRole('button',{name:'ดูผลภารกิจ',exact:true});
  await recoveryResult.waitFor();
  await page.screenshot({path:'screenshots/game-recovery.png'});
  await recoveryResult.click();
  await page.locator('main[data-mission="CASE_SUMMARY"]').waitFor();
  await page.locator('.results-complete').getByText('จบภารกิจ',{exact:true}).waitFor();
  for(const [width,height] of [[1440,900],[1280,720],[1024,768],[390,844]]){
    await page.setViewportSize({width,height});await page.waitForTimeout(100);
    const resultLayout=await page.locator('.mission-panel.mode-result').evaluate(element=>{const rect=element.getBoundingClientRect();return{left:rect.left,top:rect.top,right:rect.right,bottom:rect.bottom,width:rect.width,height:rect.height,scrollHeight:element.scrollHeight,clientHeight:element.clientHeight};});
    if(resultLayout.left<0||resultLayout.top<0||resultLayout.right>width||resultLayout.bottom>height||resultLayout.scrollHeight>resultLayout.clientHeight+2||await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw new Error(`Mission result is clipped at ${width}x${height}: ${JSON.stringify(resultLayout)}`);
    if(!await page.getByRole('button',{name:'เล่นซ้ำ'}).isVisible())throw new Error(`Restart action is not visible at ${width}x${height}`);
  }
  await page.setViewportSize({width:1440,height:900});await page.waitForTimeout(100);
  await page.screenshot({path:'screenshots/game-result.png',fullPage:true});
  if(errors.length)throw new Error(`Browser errors:\n${errors.join('\n')}`);

  await page.close();
  const mobile=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  mobile.setDefaultTimeout(12000);
  await mobile.goto(`http://127.0.0.1:${port}/game.html`); await mobile.locator('.phaser-host canvas').waitFor();
  const overflow=await mobile.evaluate(()=>document.documentElement.scrollWidth>innerWidth);
  if(overflow)throw new Error('Mobile layout has horizontal overflow');
  await mobile.getByRole('button',{name:'เริ่มดูแลผู้ป่วย'}).tap();
  await mobile.locator('.tool-tutorial-tip').waitFor();
  const mobileCanvas=await mobile.locator('.phaser-host canvas').boundingBox();
  const mobileTool=await mobile.locator('.toolbar button').filter({hasText:'ซักประวัติ'}).boundingBox();
  if(!mobileCanvas||!mobileTool)throw new Error('Mobile drag bounds unavailable');
  const mobileInterviewTarget=await mobile.evaluate(()=>{const canvas=document.querySelector('.phaser-host canvas');const view=JSON.parse(document.querySelector('.room-stage')?.getAttribute('data-world-view')??'null');const bounds=canvas.getBoundingClientRect();return{x:bounds.left+(550-view.x)/view.width*bounds.width,y:bounds.top+(280-view.y)/view.height*bounds.height};});

  await touchDragGesture(mobile,{x:mobileTool.x+mobileTool.width/2,y:mobileTool.y+mobileTool.height/2},mobileInterviewTarget,11);
  await interviewPatient(mobile);
  const touchDrag=async(source,target)=>{
    if(target.slot){
      await source.scrollIntoViewIfNeeded();
      await mobile.locator('[data-answer-slot='+target.slot+']').scrollIntoViewIfNeeded();
    }
    const start=await source.boundingBox();if(!start)throw Error('Touch drag source unavailable');
    const currentCanvas=await mobile.locator('.phaser-host canvas').boundingBox();if(!currentCanvas)throw Error('Touch canvas bounds unavailable');
    const from={x:start.x+start.width/2,y:start.y+start.height/2};
    const to=target.canvas?await mobile.evaluate(({x,y})=>{const id={'550,280':'head','550,395':'chest','490,442':'arm','526,575':'finger','602,558':'wrist','616,645':'leg'}[`${x},${y}`];const at=id?JSON.parse(document.querySelector('main')?.getAttribute('data-patient-targets')??'[]').find(t=>t.id===id):null;if(at){x=at.x;y=at.y;}const canvas=document.querySelector('.phaser-host canvas');const view=JSON.parse(document.querySelector('.room-stage')?.getAttribute('data-world-view')??'null');if(!canvas||!view)throw Error('Phaser world view unavailable for touch');const bounds=canvas.getBoundingClientRect();return{x:bounds.left+(x-view.x)/view.width*bounds.width,y:bounds.top+(y-view.y)/view.height*bounds.height};},{x:target.x,y:target.y}):await (async()=>{const box=await mobile.locator(`[data-answer-slot="${target.slot}"]`).boundingBox();if(!box)throw Error('Touch answer slot unavailable');return{x:box.x+box.width/2,y:box.y+box.height/2};})();
    // The piece floats above the fingertip and lands where it is seen.
    await touchDragGesture(mobile,from,{x:to.x,y:to.y+fingerLift},22);
  };
  await mobile.locator('.interview-sheet .primary').tap();
  const mobileStethoscope=mobile.locator('.toolbar button').filter({hasText:'Stethoscope'});
  await mobileStethoscope.tap();
  if(await mobileStethoscope.getAttribute('aria-pressed')!=='true')throw new Error('A touch tap should select the medical tool without a drag');
  const mobileChecklist=mobile.locator('.mission-panel.mode-field .objectives');
  if(await mobileChecklist.isVisible())throw new Error('The collapsed mobile quest HUD should keep the room clear of its expanded checklist');
  await mobile.getByRole('button',{name:'แสดงภารกิจ'}).tap();
  if(!await mobileChecklist.isVisible())throw new Error('Expanding the mobile quest HUD should reveal its full checklist');
  await mobile.getByRole('button',{name:'ย่อภารกิจ'}).tap();
  const mobileViewport=await mobile.evaluate(()=>({height:innerHeight,scrollHeight:document.documentElement.scrollHeight,toolbar:document.querySelector('.toolbar')?.getBoundingClientRect().toJSON()}));
  if(mobileViewport.scrollHeight>mobileViewport.height+1||!mobileViewport.toolbar||mobileViewport.toolbar.bottom>mobileViewport.height)throw new Error(`Mobile field play should fit the game viewport without page scrolling: ${JSON.stringify(mobileViewport)}`);
  await mobile.screenshot({path:'screenshots/game-interaction-mobile.png',fullPage:true});
  const mobileAssessmentCanvas=await mobile.locator('.phaser-host canvas').boundingBox();
  if(!mobileAssessmentCanvas)throw new Error('Mobile assessment canvas bounds unavailable');
  const mobileChestPoint=await mobile.evaluate(()=>{const target=JSON.parse(document.querySelector('main')?.getAttribute('data-patient-targets')??'[]').find(item=>item.id==='chest');const canvas=document.querySelector('.phaser-host canvas');const view=JSON.parse(document.querySelector('.room-stage')?.getAttribute('data-world-view')??'null');const bounds=canvas.getBoundingClientRect();return{x:bounds.left+(target.x-view.x)/view.width*bounds.width,y:bounds.top+(target.y-view.y)/view.height*bounds.height};});
  await mobile.touchscreen.tap(mobileChestPoint.x,mobileChestPoint.y);
  await mobile.waitForFunction(()=>document.querySelectorAll('.objective.done').length===1);
  let mobileAssessmentCount=1;
  for(const [name,position] of [['BP cuff',{x:490,y:442}],['SpO₂',{x:526,y:575}],['กดบุ๋ม',{x:616,y:645}]]){
    await touchDrag(mobile.locator('.toolbar button').filter({hasText:name}),{canvas:true,...position});
    mobileAssessmentCount+=1;
    await mobile.waitForTimeout(1700);
    if(await mobile.locator('.objective.done').count()<mobileAssessmentCount){
      await mobile.screenshot({path:'screenshots/game-mobile-touch-failure.png',fullPage:true});
      throw new Error(`Mobile touch drag failed: ${name}; feedback=${await mobile.locator('.feedback').innerText()}; tool=${await mobile.locator('.toolbar button').filter({hasText:name}).getAttribute('aria-pressed')}; canvas=${JSON.stringify(await mobile.locator('.phaser-host canvas').boundingBox())}`);
    }
  }
  await mobile.getByRole('button',{name:'ส่งผลตรวจ',exact:true}).click();
  await mobile.locator('[data-answer-slot=diagnosis-1]').waitFor();
  const mobileBoardOk=await mobile.locator('.matching-board').evaluate(element=>{
    if(element.classList.contains('lane-board')){
      const slots=element.querySelector('.answer-slots')?.getBoundingClientRect();
      const tray=element.querySelector('.answer-options')?.getBoundingClientRect();
      return !!slots&&!!tray&&slots.height>=60&&tray.height>=60&&slots.bottom<=tray.top+8;
    }
    return getComputedStyle(element).gridTemplateColumns.split(' ').length===2;
  });
  if(!mobileBoardOk)throw new Error('Touch answer board needs visible slots and card tray');
  await touchDrag(mobile.locator('[data-answer-option=diagnosis-output]'),{slot:'diagnosis-1'});
  await touchDrag(mobile.locator('[data-answer-option=evidence-output]'),{slot:'evidence-1'});
  if(await mobile.locator('.answer-slot.filled').count()!==2)throw new Error('Touch drag did not place answers into slots');
  if(errors.length)throw new Error(`Mobile browser errors:\n${errors.join('\n')}`);

  const mobileActivity=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const mobileMedicationCheckpoint={version:2,caseId:'cardiosim-vertical-slice',mission:'MEDICATION',completed:['history','lungs','bp','oxygen'],chart:[],leads:[],score:{mistakeCount:0,hintCount:0,attempts:0,completionTime:null},elapsed:9000,phaseElapsed:0,emergencyElapsed:0,vitals:{hr:112,bpSystolic:168,bpDiastolic:98,rr:24,spo2:95},decisions:[],decisionConfirmed:false,responses:{},activitySteps:[],activityPlacements:{},activityStepProgress:{}};
  await mobileActivity.addInitScript(checkpoint=>localStorage.setItem('cardiosim.phaser.checkpoint.cardiosim-vertical-slice.v2',JSON.stringify(checkpoint)),mobileMedicationCheckpoint);
  mobileActivity.on('pageerror',error=>errors.push(error.message));
  await mobileActivity.goto(`http://127.0.0.1:${port}/game.html`);await mobileActivity.locator('.phaser-host canvas').waitFor();
  await mobileActivity.getByRole('button',{name:'เล่นต่อจากจุดบันทึก',exact:true}).tap();
  await mobileActivity.locator('[data-room-surface="medication-station"]').waitFor();
  const mobileWorkbenchDrag=async(source,target)=>{
    const a=await source.boundingBox(),b=await target.boundingBox();if(!a||!b)throw Error('Workbench objects missing');
    await touchDragGesture(mobileActivity,{x:a.x+a.width/2,y:a.y+a.height/2},{x:b.x+b.width/2,y:b.y+b.height/2},71);
  };
  for(const id of ['step_order_check','step_label_check','step_handwash_prep'])await performWorkbenchStep(mobileActivity,id,mobileWorkbenchDrag);
  await openAmpoule(mobileActivity);
  await mobileActivity.waitForFunction(()=>{const element=document.querySelector('.syringe-minigame');const rect=element?.getBoundingClientRect();return !!rect&&rect.top>=0&&rect.bottom<=innerHeight;});
  const mobileSyringe=mobileActivity.locator('.syringe-tool-token');const mobileAmpoule=mobileActivity.locator('[data-syringe-ampoule-target="ampoule"]');const mobileSyringeBox=await mobileSyringe.boundingBox(),mobileAmpouleBox=await mobileAmpoule.boundingBox();if(!mobileSyringeBox||!mobileAmpouleBox)throw Error('Touch syringe or ampoule target is not reachable');
  await touchDragGesture(mobileActivity,{x:mobileSyringeBox.x+mobileSyringeBox.width/2,y:mobileSyringeBox.y+mobileSyringeBox.height/2},{x:mobileAmpouleBox.x+mobileAmpouleBox.width/2,y:mobileAmpouleBox.y+mobileAmpouleBox.height/2},61);
  await mobileActivity.locator('[data-syringe-plunger]').waitFor();
  const mobilePlunger=await mobileActivity.locator('[data-syringe-plunger]').boundingBox();if(!mobilePlunger)throw Error('Touch syringe plunger bounds unavailable');
  await touchDragGesture(mobileActivity,{x:mobilePlunger.x+mobilePlunger.width/2,y:mobilePlunger.y+mobilePlunger.height/2},{x:mobilePlunger.x+mobilePlunger.width/2+(await mobileActivity.locator('[data-syringe-track]').boundingBox()).width*4/Number(await mobileActivity.locator('[data-syringe-plunger]').getAttribute('aria-valuemax')),y:mobilePlunger.y+mobilePlunger.height/2},61);
  if(Number(await mobileActivity.locator('[data-syringe-plunger]').getAttribute('aria-valuenow'))<3.5)throw Error('Touch drag should visibly pull the syringe plunger');
  if(await mobileActivity.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw new Error('Mobile medication station has horizontal overflow');
  await mobileActivity.screenshot({path:'screenshots/game-medication-touch-390x844.png',fullPage:true});

  const mobileECG=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const mobileECGCheckpoint={version:2,caseId:'cardiosim-vertical-slice',mission:'ECG_PLACEMENT',completed:['history','lungs','bp','oxygen','a','b','c'],chart:[],leads:[],score:{mistakeCount:0,hintCount:0,attempts:0,completionTime:null},elapsed:15000,phaseElapsed:0,emergencyElapsed:8000,vitals:{hr:148,bpSystolic:220,bpDiastolic:130,rr:36,spo2:82},decisions:[],decisionConfirmed:false,responses:{}};
  await mobileECG.addInitScript(checkpoint=>localStorage.setItem('cardiosim.phaser.checkpoint.cardiosim-vertical-slice.v2',JSON.stringify(checkpoint)),mobileECGCheckpoint);
  mobileECG.on('pageerror',error=>errors.push(error.message));
  await mobileECG.goto(`http://127.0.0.1:${port}/game.html`); await mobileECG.locator('.phaser-host canvas').waitFor();
  await mobileECG.getByRole('button',{name:'เล่นต่อจากจุดบันทึก',exact:true}).tap(); await prepareSkin(mobileECG,'tap'); await mobileECG.locator('.ecg-mobile-procedure').waitFor();
  const mobileLeadDrag=async(id)=>{
    const source=mobileECG.locator('.ecg-mobile-lead').filter({hasText:id});const from=await source.boundingBox();
    const end=await mobileECG.evaluate(leadId=>{
      const layout=JSON.parse(document.querySelector('main')?.dataset.ecgLayout??'{}');
      const target=JSON.parse(document.querySelector('main')?.dataset.ecgTargets??'[]').find((item)=>item.id===leadId);
      const image=document.querySelector('.ecg-mobile-map img')?.getBoundingClientRect();
      if(!target||!image)throw new Error(`Mobile ECG lead ${leadId} has no configured chest point`);
      return{x:image.left+(target.x-layout.image.x)/layout.image.width*image.width,y:image.top+(target.y-layout.image.y)/layout.image.height*image.height};
    },id);
    if(!from)throw new Error(`Mobile ECG lead ${id} has no touch bounds`);
    const start={x:from.x+from.width/2,y:from.y+from.height/2};
    await touchDragGesture(mobileECG,start,{x:end.x,y:end.y+fingerLift},61);
  };
  for(const [index,id] of ['V1','V2','V3','V4','V5','V6','RA','LA','RL','LL'].entries()){
    await mobileLeadDrag(id);await mobileECG.locator(`[data-ecg-attached="${id}"]`).waitFor();
    if(await mobileECG.locator('.ecg-attached-lead').count()!==index+1)throw new Error(`Mobile ECG placement count did not advance for ${id}`);
  }
  await mobileECG.getByRole('button',{name:'ยืนยัน ECG',exact:true}).click();
  await mobileECG.getByRole('button',{name:'บันทึก ECG',exact:true}).click();
  await mobileECG.getByRole('dialog',{name:'จอทบทวนคลื่น ECG'}).waitFor();
  if(!await mobileECG.locator('.phaser-host canvas').isVisible())throw new Error('Mobile ECG confirmation should remain in the PatientRoomScene');
  if(errors.length)throw new Error(`Mobile ECG browser errors:\n${errors.join('\n')}`);

  await runCase2Flow(browser,`http://127.0.0.1:${port}`,errors);
  console.log('Browser flow passed: desktop drag/drop and retry, chart privacy, Case 1 demo worksheets and treatment, emergency and ABC, ten ECG leads, mobile touch and ECG layouts, and complete Case 2 through return to the course posttest.');
} finally { await browser.close(); server.kill(); }
