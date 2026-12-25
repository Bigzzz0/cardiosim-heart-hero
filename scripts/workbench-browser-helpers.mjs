export async function performWorkbenchStep(page, stepId, drag) {
 const bench=page.locator(`[data-workbench-step="${stepId}"]`);
 await bench.waitFor();
 for(const id of await bench.locator('[data-workbench-object]').evaluateAll(nodes=>nodes.map(node=>node.dataset.workbenchObject))) {
  const object=bench.locator(`[data-workbench-object="${id}"]`);
  if(await object.getAttribute('data-workbench-movable')==='true') {
   const target=bench.locator('[data-workbench-target]').first();
   await object.scrollIntoViewIfNeeded();
   if(drag)await drag(object,target,`workbench ${stepId}`);
   else {await object.click();await target.click();}
  } else {
   await object.click();
   if(id==='aseptic-review') await scrubHands(page);
  }
 }
 await bench.locator('.workbench-confirm').click();
 await page.locator(`[data-activity-step-target="${stepId}"].complete`).waitFor({state:'attached'});
}
/** The stars go on by themselves; the button only saves the wait. Fresh presses count after half a second. */
async function goOn(page) {
 const next=page.locator('[data-hands-on-next]');
 await next.waitFor();
 await page.waitForTimeout(520);
 await next.click({timeout:1500}).catch(()=>{});
 await next.waitFor({state:'detached'});
}
/** Wipe the neck and break the top off with the button; real strokes are covered by test-ampoule-bench. */
export async function openAmpoule(page) {
 const action=page.locator('[data-ampoule-action]');
 for(const phase of ['wipe','wipe','snap']) {
  await page.locator(`[data-ampoule-phase="${phase}"]`).waitFor();
  await action.click();
 }
 await goOn(page);
 await page.locator('.syringe-tool-token').waitFor();
}
/** The confirmed volume still holds three bubbles; one more tap pushes the gathered air out. */
export async function clearAir(page) {
 for(const left of [3,2,1]) await page.locator(`[data-syringe-barrel][aria-label*="${left} ฟอง"]`).click();
 await page.locator('[data-syringe-push]').click();
 await goOn(page);
}
/** Both palms, both backs and the rinse with the button; real rubbing is covered by test-hand-care. */
export async function scrubHands(page) {
 const action=page.locator('[data-scrub-action]:not([aria-disabled])');
 for(const side of ['palm','back']) {
  await page.locator(`[data-wash-phase="${side}"]:not([data-turning])`).waitFor();
  for(const left of [4,2]) {
   await page.locator('.scrub-guide p',{hasText:`อีก ${left} ตัว`}).waitFor();
   await action.click();
  }
 }
 await page.locator('[data-wash-phase="rinse"]').waitFor();
 await action.click();
 await goOn(page);
 await page.locator('.hand-scrub').waitFor({state:'detached'});
}
