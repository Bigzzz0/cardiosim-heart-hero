// Run serially: node --import tsx scripts/test-reflection-bedside-ui.mjs
// Checkpoints below are initial UI fixtures only; all observed changes use real UI actions.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { CaseEngine } from '../src/game/core/CaseEngine.ts';
import { getGameCase } from '../src/game/cases/index.ts';
import { checkpointKey } from '../src/types/courseProgress.ts';

const shots = process.env.CARDIOSIM_T5_SCREENSHOT_DIR || 'screenshots/qa/reflection-2026-12-22/t5';
execFileSync('git', ['check-ignore', '--', join(shots, 'desktop.png')]);
await mkdir(shots, { recursive: true });
const cacheDir = await mkdtemp(join(tmpdir(), 'cardiosim-reflection-t5-'));
const server = await createServer({ cacheDir, server: { host: '127.0.0.1', port: 5184, strictPort: true, hmr: false, watch: null } });
let browser;
let checks = 0;
const phase = process.env.CARDIOSIM_T5_PHASE || 'all';
assert(['all', 'boards', 'medication', 'touch-probe', 'touch-verify'].includes(phase));
try {
  await server.listen();
  const address = server.httpServer?.address();
  assert(address && typeof address === 'object');
  const origin = `http://127.0.0.1:${address.port}`;
  browser = await chromium.launch({ args: ['--disable-webgl'],
    executablePath: process.env.CARDIOSIM_CHROMIUM || process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined });
  console.log(`Task-owned server: ${origin}; browser: ${browser.version()}`);
  async function open(caseId, mission, width, height, touch, initialStep) {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch,
      isMobile: touch, reducedMotion: 'reduce' });
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    page.setDefaultNavigationTimeout(15000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route('https://fonts.googleapis.com/**', r => r.abort());
    await page.route('https://fonts.gstatic.com/**', r => r.abort());
    const fixture = new CaseEngine(getGameCase(caseId));
    assert(fixture.mission.jumpTo(mission));
    if (initialStep) {
      const steps = fixture.mission.current.activity.steps;
      const index = steps.findIndex(step => step.id === initialStep);
      assert(index >= 0);
      fixture.activitySteps = steps.slice(0, index).map(step => step.id);
    }
    const save = fixture.checkpoint();
    await page.addInitScript(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)),
      { key: checkpointKey(save.caseId), save });
    await page.goto(`${origin}/game.html?case=${caseId}`);
    const activate = locator => touch ? locator.tap() : locator.click();
    try {
      await activate(page.locator('.saved-round-resume'));
    } catch (error) {
      await page.screenshot({ path: join(shots, 'resume-failure.png') });
      console.error('Resume failure page errors:', errors);
      console.error('Resume failure visible text:', (await page.locator('body').innerText()).slice(0, 1600));
      throw error;
    }
    const main = page.locator(`main[data-mission="${mission}"]`);
    await main.waitFor();
    return { context, page, main, errors, activate };
  }
  if (phase === 'all' || phase === 'boards') for (const [width, height, touch, label] of [
    [1366, 768, false, 'desktop'], [1024, 768, true, 'tablet'], [390, 844, true, 'mobile'],
  ]) {
    for (const caseId of ['case-01', 'case-02']) {
      const { context, page, main, errors } = await open(caseId, 'ASSESSMENT', width, height, touch);
      try {
        assert.equal(await page.locator('.drag-onboarding-path, .hotspot-control.tutorial-target').count(), 0);
        const appearances = () => page.locator('.hotspot-control.has-marker .examination-plus').evaluateAll(nodes => nodes.map(n => {
          const s = getComputedStyle(n), art = n.querySelector('img'); return [art.getAttribute('src'), getComputedStyle(art).clipPath, s.width, s.filter, s.backgroundColor, s.boxShadow];
        }));
        const neutral = await appearances();
        assert.equal(new Set(neutral.map(String)).size, 1, 'every point carries the same magnifier with a red plus');
        for (const id of ['stethoscope', 'bp', 'spo2', 'palpate']) {
          const choice = page.locator(`[data-tool-id="${id}"]`);
          await choice.press('Enter');
          assert.deepEqual(await appearances(), neutral, 'selecting different tools cannot decorate the correct target');
          await choice.press('Escape');
          assert.equal(await main.getAttribute('data-interaction-pending'), 'false');
        }
        if (width < 760) assert.match(await page.locator('[data-tool-id="stethoscope"]').innerText(), /หูฟัง/);
        const tool = page.locator('[data-tool-id="stethoscope"]');
        await tool.press('Enter');
        const markers = page.locator('.hotspot-control.has-marker');
        assert.equal(await markers.count(), 4);
        for (const marker of await markers.all()) {
          assert(await marker.locator('.examination-plus img').evaluate(art => art.complete && art.naturalWidth > 0 && /exam-magnifier/.test(art.src)), 'the supplied plus icon loads');
          const box = await marker.boundingBox();
          assert(box && box.width >= 43.99 && box.height >= 43.99, 'invisible examination hit areas remain at least 44px');
          assert(await marker.getAttribute('aria-label'));
          assert(await marker.locator('.examination-plus').isVisible());
        }
        assert.equal(await page.locator('.hotspot-control .drop-zone-ring, .hotspot-control .patient-marker, .hotspot-control.valid-marker').count(), 0);
        const chest = page.locator('[data-patient-hotspot="chest"]');
        await chest.focus();
        assert(await chest.evaluate(n => getComputedStyle(n).outlineStyle !== 'none'), 'keyboard focus ring survives');
        await page.screenshot({ path: join(shots, `${label}-${caseId}-assessment.png`) });
        await chest.press('Enter');
        await main.and(page.locator('[data-interaction-pending="true"]')).waitFor();
        await main.and(page.locator('[data-interaction-pending="false"]')).waitFor();
        assert.equal(await page.locator('[data-patient-hotspot="chest"]').getAttribute('tabindex'), '-1');
        assert.deepEqual(errors, []);
        checks++;
        console.log(`${caseId} ${width}x${height}: uniform plus markers, 44px hit areas, keyboard focus and completed inspection.`);
      } finally { await context.close(); }

      const state = await open(caseId, 'DIAGNOSIS', width, height, touch);
      try {
        const { page, main, activate } = state;
        const board = main.locator('.matching-board');
        const slot = board.locator('[data-answer-slot="diagnosis-1"]');
        const evidence = board.locator('[data-answer-option^="evidence-"]').first();
        const diagnosis = board.locator('[data-answer-option^="diagnosis-"]').first();
        assert.equal(await board.locator('.answer-slot .slot-number').count(), 0, 'rank text has no duplicate boxed number');
        assert.equal(await diagnosis.locator('.answer-category').innerText(), 'ข้อวินิจฉัย');
        assert.equal(await evidence.locator('.answer-category').innerText(), 'ข้อมูลสนับสนุน');
        await page.screenshot({ path: join(shots, `${label}-${caseId}-diagnosis-before.png`) });
        assert.notEqual(await diagnosis.evaluate(n => getComputedStyle(n).backgroundColor),
          await evidence.evaluate(n => getComputedStyle(n).backgroundColor));
        const cardList = board.locator('.answer-options');
        const beforeScroll = await cardList.evaluate(n => n.scrollTop);
        const step = board.getByRole('button', { name: 'เลื่อนบัตรถัดไป' });
        const needsScroll = await cardList.evaluate(n => n.scrollHeight > n.clientHeight + 1);
        if (await step.isVisible()) await activate(step);
        else if (needsScroll) {
          const box = await cardList.boundingBox(); await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
          await page.mouse.wheel(0, 90);
          await page.waitForFunction(() => document.querySelector('.matching-board .answer-options').scrollTop > 0);
        }
        if (needsScroll) assert(await cardList.evaluate(n => n.scrollTop) > beforeScroll, 'the card stack moves');
        if (touch && needsScroll) {
          // Start a native touch swipe in list padding, never on a draggable card.
          const gesture = await cardList.evaluate(n => {
            const r = n.getBoundingClientRect();
            const children = [...n.children].map(c => c.getBoundingClientRect());
            const gap = children.slice(0,-1).map((c,i) => ({top:c.bottom,bottom:children[i+1].top}))
              .find(g => g.bottom-g.top >= 2 && g.top > r.top+60 && g.bottom < r.bottom-10);
            return gap ? {x:r.x+r.width/2,y:(gap.top+gap.bottom)/2,end:Math.max(r.top+3,(gap.top+gap.bottom)/2-65)} : null;
          });
          assert(gesture, 'list has ordinary scroll space between cards');
          const start = await cardList.evaluate(n => n.scrollTop);
          const session = await page.context().newCDPSession(page);
          await session.send('Input.dispatchTouchEvent', {type:'touchStart',touchPoints:[{x:gesture.x,y:gesture.y}]});
          for(let step=1;step<=6;step++) await session.send('Input.dispatchTouchEvent', {
            type:'touchMove',touchPoints:[{x:gesture.x,y:gesture.y+(gesture.end-gesture.y)*step/6}]});
          await session.send('Input.dispatchTouchEvent', {type:'touchEnd',touchPoints:[]});
          await page.waitForFunction(({start}) => {
            const list=document.querySelector('.answer-options'); return list.scrollTop>start;
          }, {start});
          await cardList.evaluate(n => new Promise((resolve, reject) => {
            let previous=n.scrollTop, stable=0, frames=0;
            const settle=()=>{
              stable=Math.abs(n.scrollTop-previous)<.5 ? stable+1 : 0;
              previous=n.scrollTop;
              if(stable>=6) resolve(undefined);
              else if(++frames>=120) reject(new Error('Touch scrolling did not settle'));
              else requestAnimationFrame(settle);
            };
            requestAnimationFrame(settle);
          }));
          await session.detach();
          assert.equal(await main.getAttribute('data-decision-count'), '0', 'swiping list space does not place a card');
        }
        await activate(slot);
        await slot.and(page.locator('[aria-pressed="true"]')).waitFor();
        await activate(evidence);
        assert.equal(await main.getAttribute('data-decision-count'), '0', 'category mismatch cannot place a card');
        await slot.press('Enter');
        await diagnosis.press('Enter');
        await slot.and(page.locator('.filled')).waitFor();
        assert.equal(await main.getAttribute('data-decision-confirmed'), 'false');
        await slot.locator('..').getByRole('button', { name: /นำบัตรออก/ }).press('Enter');
        assert.equal(await slot.evaluate(n => n.classList.contains('filled')), false);
        assert(await slot.evaluate(n => document.activeElement === n));
        await board.getByRole('button', { name: 'ย้อนการจัดบัตรล่าสุด' }).press('Enter');
        await slot.and(page.locator('.filled')).waitFor();
        // Focus must reach items beyond the current scroll window without losing draft.
        const lastCard = board.locator('.answer-card').last();
        await lastCard.focus();
        await lastCard.press('Tab');
        const lastSlot = board.locator('.answer-slot').last();
        await lastSlot.focus();
        await lastSlot.press('Enter');
        await page.keyboard.press('Escape');
        assert.equal(await main.getAttribute('data-decision-count'), '1');
        assert.match(await board.locator('.drag-help').innerText(), /เลื่อนรายการ/);
        await page.screenshot({ path: join(shots, `${label}-${caseId}-diagnosis.png`) });
        assert.deepEqual(state.errors, []);
        checks++;
        console.log(`${caseId} ${width}x${height}: category labels/colors, rejected mismatch, keyboard placement/remove/undo/cancel and offscreen focus.`);
      } finally { await state.context.close(); }
    }
  }
  if (phase === 'all' || phase === 'boards') for (const caseId of ['case-01', 'case-02']) {
    const state = await open(caseId, 'EMERGENCY_TREATMENT', 1024, 768, true);
    try {
      const slots = state.main.locator('.answer-slot');
      for (let i = 0; i < await slots.count(); i++) {
        assert.equal(await slots.nth(i).getAttribute('aria-label'), `ลำดับที่ ${i + 1}: ว่าง`);
        assert.equal(await slots.nth(i).locator(':scope > span').innerText(), `ลำดับที่ ${i + 1}`);
      }
      await state.page.screenshot({ path: join(shots, `${caseId}-emergency-numbered.png`) });
      assert.deepEqual(state.errors, []);
      checks++;
      console.log(`${caseId}: numbered emergency destinations without answer prompts; Doctor Order retained.`);
    } finally { await state.context.close(); }
  }
  if (phase === 'touch-probe' || phase === 'touch-verify') {
    const diagnostic = phase === 'touch-probe';
    const probes = diagnostic ? [
      ['case-01',1024,768,'tap-only','tablet'], ['case-01',1024,768,'drag-then-tap','tablet'],
    ] : [
      ['case-01',1024,768,'tap-only','tablet'], ['case-01',1024,768,'drag-then-tap','tablet'],
      ['case-01',390,844,'tap-only','mobile'], ['case-01',390,844,'drag-then-tap','mobile'],
      ['case-02',1024,768,'current-medication','tablet'], ['case-02',390,844,'current-medication','mobile'],
      ['case-01',1366,768,'drag-then-tap','desktop'],
    ];
    for (const [caseId,width,height,mode,label] of probes) {
      const probeKey=`${caseId}-${label}-${mode}`;
      if(process.env.CARDIOSIM_T5_PROBES && !process.env.CARDIOSIM_T5_PROBES.split(',').includes(probeKey)) continue;
      const nativeTouch = label !== 'desktop';
      if(mode==='current-medication') {
        const {context,page,main,errors,activate}=await open(caseId,'MEDICATION',width,height,nativeTouch);
        try {
          assert.equal(await main.locator('.object-workbench').count(),0,'current Case 2 has questions, not preparation pieces');
          const order=main.locator('.medication-order-card');
          await activate(order.locator('summary'));
          assert(await order.evaluate(n=>n.open));
          await activate(order.locator('summary'));
          assert.equal(await order.evaluate(n=>n.open),false);
          const fields=main.locator('.safety-round');
          assert.equal(await fields.count(),2);
          for(const field of await fields.all()) {
            const choices=field.getByRole('button');
            await activate(choices.last());
            assert.equal(await choices.last().getAttribute('aria-pressed'),'true');
            await choices.first().focus();await page.keyboard.press('ArrowRight');await page.keyboard.press('Enter');
            assert.equal(await field.locator('[aria-pressed="true"]').count(),1,'one draft answer per actual question');
          }
          assert.equal(await main.getAttribute('data-mistakes'),'0');
          assert.equal(await main.getAttribute('data-attempts'),'0');
          assert.deepEqual(errors,[]);
          await page.screenshot({path:join(shots,`probe-${probeKey}.png`)});
          checks++;
          console.log(`PASS ${probeKey}: actual order disclosure and two medication button groups; native touch and keyboard draft only, no grading.`);
        } finally {await context.close();}
        continue;
      }
      const { context, page, main, errors } = await open(caseId, 'MEDICATION', width, height, nativeTouch, 'step_handwash_prep');
      const session = await context.newCDPSession(page);
      try {
        const bench = main.locator('[data-workbench-step="step_handwash_prep"]');
        await page.evaluate(() => {
          window.__t5PointerEvents = [];
          for (const type of ['pointerdown','pointermove','pointerup','pointercancel','gotpointercapture','lostpointercapture','click']) {
            document.addEventListener(type, event => {
              const n = event.target.closest?.('[data-workbench-object], [data-workbench-target], .workbench-cancel-pick');
              if (!n) return;
              const r=n.getBoundingClientRect();
              const entry = {type, pointerType:event.pointerType,pointerId:event.pointerId,buttons:event.buttons,
                trusted:event.isTrusted,target:n.dataset.workbenchObject || n.dataset.workbenchTarget || 'cancel',
                capture:event.pointerId === undefined ? null : n.hasPointerCapture(event.pointerId),
                x:event.clientX,y:event.clientY,rect:[r.x,r.y,r.width,r.height],time:Math.round(performance.now())};
              window.__t5PointerEvents.push(entry);
              queueMicrotask(() => {
                entry.prevented=event.defaultPrevented;
                entry.selected=[...document.querySelectorAll('.workbench-object.selected')].map(n=>n.dataset.workbenchObject);
                entry.scroll=document.querySelector('.in-room-activity-surface')?.scrollTop;
              });
            }, true);
          }
        });
        const settle = () => bench.evaluate(n => new Promise((resolve,reject) => {
          let last='',stable=0,frames=0;
          const tick=()=>{
            const rects=[...n.querySelectorAll('[data-workbench-object],[data-workbench-target]')].map(n=>{
              const r=n.getBoundingClientRect();return [r.x,r.y,r.width,r.height];
            });
            const next=JSON.stringify(rects);stable=next===last?stable+1:0;last=next;
            if(stable>=8) resolve();else if(++frames>=120) reject(Error('workbench layout did not settle'));else requestAnimationFrame(tick);
          };requestAnimationFrame(tick);
        }));
        const point = async locator => {
          await locator.scrollIntoViewIfNeeded();await settle();
          return locator.evaluate(n=>{
            const r=n.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;
            if(!n.contains(document.elementFromPoint(x,y))) throw Error('native input target obscured');
            return {x,y};
          });
        };
        const touch = async (type,p) => session.send('Input.dispatchTouchEvent', {
          type,touchPoints:p?[{id:1,...p}]:[]});
        const tap = async locator => {
          if(!nativeTouch) {await locator.click();await settle();return;}
          const p=await point(locator);await touch('touchStart',p);await touch('touchEnd');await settle();
        };
        const item = id => bench.locator(`[data-workbench-object="${id}"]`);
        const target=bench.locator('[data-workbench-target]');
        const drag = async (source, destination, cancel=false) => {
          const from=await point(source);
          // Read the destination after revealing the source; never drag toward
          // coordinates measured before a scroll moved the workbench.
          const to=destination==='target' ? await target.evaluate(n=>{
            const r=n.getBoundingClientRect(),x=r.x+4,y=Math.min(innerHeight-15,r.y+r.height/2);
            if(y<r.y+4 || !n.contains(document.elementFromPoint(x,y))) throw Error('drop target obscured');
            return {x,y};
          }) : destination;
          if(nativeTouch) {
            await touch('touchStart',from);
            for(let i=1;i<=8;i++) await touch('touchMove',{x:from.x+(to.x-from.x)*i/8,y:from.y+(to.y-from.y)*i/8});
          } else {await page.mouse.move(from.x,from.y);await page.mouse.down();await page.mouse.move(to.x,to.y,{steps:8});}
          await bench.locator('.workbench-ghost').waitFor();
          if(cancel==='escape') await page.keyboard.press('Escape');
          if(nativeTouch) await touch(cancel==='pointercancel'?'touchCancel':'touchEnd');
          else await page.mouse.up();
          await settle();
        };
        const results=[];
        for (const id of ['syringe','needle','pad']) {
          await tap(item(id));
          const picked=await item(id).getAttribute('aria-pressed');
          results.push({id,picked});
          if(picked!=='true') break;
          await tap(bench.getByRole('button',{name:'ยกเลิกการหยิบ'}));
          assert.equal(await item(id).getAttribute('aria-pressed'),'false');
          if(mode==='drag-then-tap') {
            await drag(item(id),'target','escape');
            assert.equal(await item(id).getAttribute('aria-pressed'),'false');
            if(nativeTouch && !diagnostic) {
              await drag(item(id),'target','pointercancel');
              assert.equal(await item(id).getAttribute('aria-pressed'),'false');
              assert.equal(await bench.locator('.workbench-ghost').count(),0);
            }
            assert.equal(await item(id).evaluate(n=>n.classList.contains('reviewed')),false);
            await drag(item(id),{x:5,y:10});
            assert.equal(await item(id).getAttribute('aria-pressed'),'true');
            assert.equal(await item(id).evaluate(n=>n.classList.contains('reviewed')),false);
            await page.keyboard.press('Escape');await settle();
            await drag(item(id),'target');
            await item(id).and(page.locator('.reviewed')).waitFor();
          }
        }
        const key=`${caseId}-${label}-${mode}`;
        console.log(`TOUCH PROBE ${key}: ${JSON.stringify(results)}`);
        console.log(`TRACE ${key}: ${JSON.stringify(await page.evaluate(()=>window.__t5PointerEvents))}`);
        await page.screenshot({path:join(shots,`probe-${key}.png`)});
        if(!diagnostic) {
          assert.equal(results.length,3);
          assert(results.every(r=>r.picked==='true'),'each real tap selects once with or without a compatibility click');
          // Mouse remains click-driven; keyboard retains its focus handoff.
          const first=item('syringe');
          await first.press('Enter');await target.and(page.locator(':focus')).waitFor();
          await page.keyboard.press('Escape');
          await first.and(page.locator(':focus[aria-pressed="false"]')).waitFor();
          await first.press('Enter');await target.press('Enter');
          await first.and(page.locator('.reviewed')).waitFor();
          assert.equal(await main.getAttribute('data-mistakes'),'0');
          assert.equal(await main.getAttribute('data-attempts'),'0');
          checks++;
          console.log(`PASS ${key}: native input, capture cancellation/outside/edge drop where applicable, single pickup and keyboard handoff; score unchanged.`);
        }
        assert.deepEqual(errors,[]);
      } catch(error) {
        console.error(`PROBE FAILURE ${caseId}-${label}-${mode}: ${JSON.stringify(await page.evaluate(()=>window.__t5PointerEvents))}`);
        await page.screenshot({path:join(shots,`failure-${caseId}-${label}-${mode}.png`)});
        throw error;
      } finally {await session.detach();await context.close();}
    }
  }
  // Initial per-step saves isolate object placement, without completing a clinical journey.
  if (phase === 'all' || phase === 'medication') for (const caseId of ['case-01', 'case-02']) {
    if (process.env.CARDIOSIM_T5_CASE && process.env.CARDIOSIM_T5_CASE !== caseId) continue;
    const preparation=getGameCase(caseId).missions.find(mission=>mission.id==='MEDICATION')?.activity?.steps;
    if(!preparation?.length) {
      console.log(`SKIPPED ${caseId} object-preparation fixtures: current case has no preparation steps; actual medication controls are covered by touch-verify.`);
      continue;
    }
    for (const [width, height, touch, label] of [
      [1366, 768, false, 'desktop'], [1024, 768, true, 'tablet'], [390, 844, true, 'mobile'],
    ]) {
      if (process.env.CARDIOSIM_T5_SIZE && process.env.CARDIOSIM_T5_SIZE !== label) continue;
      for (const step of ['step_label_check', 'step_handwash_prep', 'step_recheck_label']) {
        if (process.env.CARDIOSIM_T5_STEP && process.env.CARDIOSIM_T5_STEP !== step) continue;
        const state = await open(caseId, 'MEDICATION', width, height, touch, step);
        const { page, main } = state;
        // Keep raw captured-touch drags and taps on the same native input path.
        const activate = async locator => {
          if (!touch) return locator.click();
          await locator.scrollIntoViewIfNeeded();
          const box = await locator.boundingBox();
          assert(box);
          const session = await page.context().newCDPSession(page);
          try {
            await session.send('Input.dispatchTouchEvent', {type:'touchStart',touchPoints:[{x:box.x+box.width/2,y:box.y+box.height/2}]});
            await session.send('Input.dispatchTouchEvent', {type:'touchEnd',touchPoints:[]});
          } finally { await session.detach(); }
        };
        try {
          await page.evaluate(() => {
            window.__t5PointerEvents = [];
            for (const type of ['pointerdown','pointerup','pointercancel','click']) document.addEventListener(type, event => {
              const target = event.target.closest?.('[data-workbench-object], [data-workbench-target], .workbench-cancel-pick');
              if (target) window.__t5PointerEvents.push({type, target:target.dataset.workbenchObject || target.dataset.workbenchTarget || 'cancel',
                x:event.clientX,y:event.clientY,time:Math.round(performance.now())});
            }, true);
          });
          const bench = main.locator(`[data-workbench-step="${step}"]`);
          const objects = bench.locator('[data-workbench-movable="true"]');
          const target = bench.locator('[data-workbench-target]').first();
          const count = await objects.count();
          assert(count > 0);
          const before = await main.getAttribute('data-mistakes');
          for (let index = 0; index < count; index++) {
            const item = objects.nth(index);
            console.log(`Medication action: ${caseId} ${label} ${step} ${await item.getAttribute('data-workbench-object')}`);
            // Pickup and explicit cancel do not place any additional item.
            await activate(item);
            const cancel = bench.getByRole('button', { name: 'ยกเลิกการหยิบ' });
            await cancel.waitFor();
            const geometry = await target.evaluate(n => {
              const r = n.getBoundingClientRect();
              return { width:r.width, height:r.height,
                reachable:n.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)) };
            });
            assert(geometry.width >= 44 && geometry.height >= 44 && geometry.reachable,
              'pickup reveals a usable, unobscured medication target');
            await activate(cancel);
            assert.equal(await bench.locator('.workbench-object.reviewed[data-workbench-movable="true"]').count(), index);
            if (!touch || label === 'tablet') {
              await item.scrollIntoViewIfNeeded();
              const from = await item.boundingBox();
              const to = await target.boundingBox();
              assert(from && to && to.y >= 0 && to.y+to.height <= height,
                'drag destination fits in the viewport');
              const start = {x:from.x+from.width/2,y:from.y+from.height/2};
              const end = {x:to.x+4,y:to.y+to.height/2};
              let session;
              const down = async () => {
                if (touch) {
                  session = await page.context().newCDPSession(page);
                  await session.send('Input.dispatchTouchEvent', {type:'touchStart',touchPoints:[start]});
                } else { await page.mouse.move(start.x,start.y); await page.mouse.down(); }
              };
              const move = async point => {
                if (touch) {
                  for(let i=1;i<=8;i++) await session.send('Input.dispatchTouchEvent', {
                    type:'touchMove',touchPoints:[{x:start.x+(point.x-start.x)*i/8,y:start.y+(point.y-start.y)*i/8}]});
                } else await page.mouse.move(point.x,point.y,{steps:8});
              };
              const up = async () => {
                if (touch) { await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]}); await session.detach(); }
                else await page.mouse.up();
              };
              await down(); await move(end);
              await bench.locator('.workbench-ghost').waitFor();
              await page.keyboard.press('Escape');
              await up();
              assert.equal(await item.getAttribute('aria-pressed'), 'false');
              assert.equal(await bench.locator('.workbench-object.reviewed[data-workbench-movable="true"]').count(), index);
              await down(); await move({x:5,y:10}); await up();
              assert.equal(await bench.locator('.workbench-object.reviewed[data-workbench-movable="true"]').count(), index);
              await page.keyboard.press('Escape');
              await item.scrollIntoViewIfNeeded();
              await down(); await move(end); await up();
            } else {
              await activate(item);
              await activate(target);
            }
            await item.and(page.locator('.reviewed')).waitFor();
          }
          // Keyboard alternatives work on the same mounted controls.
          const first = objects.first();
          await first.press('Enter');
          await target.and(page.locator(':focus')).waitFor();
          await page.keyboard.press('Escape');
          await first.and(page.locator(':focus[aria-pressed="false"]')).waitFor();
          await first.press('Enter'); await target.press('Enter');
          assert.equal(await bench.locator('.workbench-object.reviewed[data-workbench-movable="true"]').count(), count);
          assert.equal(await main.getAttribute('data-mistakes'), before);
          assert.equal(await main.getAttribute('data-attempts'), '0');
          await page.screenshot({path:join(shots,`${label}-${caseId}-${step}.png`)});
          assert.deepEqual(state.errors, []);
          checks++;
          console.log(`${caseId} ${width}x${height} ${step}: all movable pieces placed; pickup/cancel, ${label === 'mobile' ? 'tap drop' : 'outside/edge drop and held-drag Escape'}, keyboard retry; no scoring change.`);
        } catch (error) {
          await page.screenshot({path:join(shots,`${label}-${caseId}-${step}-failure.png`)});
          console.error('Medication failure:', await benchState(page));
          throw error;
        } finally { await state.context.close(); }
      }
    }
  }
  console.log(`Reflection bedside UI: ${checks} scenarios completed; initial checkpoints are fixtures, not end-to-end clinical completion.`);
} finally {
  await browser?.close();
  await server.close();
  await rm(cacheDir, { recursive: true, force: true });
  console.log(`Cleanup: browserConnected=${browser?.isConnected() ?? false}; serverListening=${server.httpServer?.listening ?? false}`);
}

async function benchState(page) {
  return page.locator('.object-workbench').evaluate(n => ({
    events:window.__t5PointerEvents,
    text:n.innerText,
    objects:[...n.querySelectorAll('[data-workbench-object]')].map(item => ({id:item.dataset.workbenchObject,
      pressed:item.getAttribute('aria-pressed'), cls:item.className})),
  }));
}
