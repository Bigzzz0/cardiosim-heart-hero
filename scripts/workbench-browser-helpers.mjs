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
/** Wipe the neck and break the top off with the button; real strokes are covered by test-ampoule-bench. */
export async function openAmpoule(page) {
 const action=page.locator('[data-ampoule-action]');
 for(const phase of ['wipe','wipe','snap']) {
  await page.locator(`[data-ampoule-phase="${phase}"]`).waitFor();
  await action.click();
 }
 await page.locator('.syringe-tool-token').waitFor();
}
/** The confirmed volume still holds three bubbles. */
export async function clearAir(page) {
 for(const left of [3,2,1]) await page.locator(`[data-syringe-barrel][aria-label*="${left} ฟอง"]`).click();
}
/** Clear the six germs with the button. */
export async function scrubHands(page) {
 for(const left of [6,4,2]) {
  await page.locator('.scrub-guide p',{hasText:`เหลือ ${left} ตัว`}).waitFor();
  await page.locator('[data-scrub-action]').click();
 }
 await page.locator('.hand-scrub').waitFor({state:'detached'});
}
