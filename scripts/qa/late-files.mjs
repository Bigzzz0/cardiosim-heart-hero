import assert from 'node:assert/strict';
import { tsImport } from 'tsx/esm/api';

const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' };

/** Screens and panels arrive in their own files. A lost one must be easy to ask for again. */
async function lose(page, file) {
  const state = { lost: true };
  await page.route(`**/assets/${file}-*.js`, route => state.lost ? route.abort() : route.fallback());
  return state;
}

export const lateFileChecks = [{
  name: 'Course • a screen that did not arrive says so and opens on the next try',
  options: phone,
  async run(page) {
    const network = await lose(page, 'Stage1PreTest');
    await page.goto('/');
    await page.getByRole('button', { name: 'เริ่มเกม START', exact: true }).click();
    await page.locator('#entry-student-id').fill('QA-LATE');
    await page.locator('#entry-name').fill('ผู้เรียน ทดสอบ');
    await page.getByRole('button', { name: 'เข้าสู่บทเรียน', exact: true }).click();
    const retry = page.getByRole('alert').getByRole('button', { name: 'ลองใหม่' });
    await retry.waitFor();
    network.lost = false;
    await retry.click();
    await page.locator('main[data-course="pre"]').waitFor();
    assert.equal(await page.getByRole('alert').count(), 0);
  },
}, {
  name: 'Room • the medicine desk that did not arrive keeps the round and opens on the next try',
  options: phone,
  async run(page) {
    const [{ CaseEngine }, { getGameCase }, { checkpointKey }] = await Promise.all(
      ['game/core/CaseEngine', 'game/cases/index', 'types/courseProgress'].map(file => tsImport(`../../src/${file}.ts`, import.meta.url)));
    const engine = new CaseEngine(getGameCase('case-01'));
    engine.mission.jumpTo('MEDICATION');
    const network = await lose(page, 'MissionWorksheet');
    const save = engine.checkpoint();
    await page.goto('/index.html');
    await page.evaluate(([key, value]) => localStorage.setItem(key, value), [checkpointKey(save.caseId), JSON.stringify(save)]);
    await page.goto('/game.html?case=case-01');
    await page.locator('.saved-round-resume').click();
    const retry = page.locator('.mission-panel').getByRole('alert').getByRole('button', { name: 'ลองใหม่' });
    await retry.waitFor();
    network.lost = false;
    await retry.click();
    await page.getByRole('button', { name: 'ยืนยันขั้นตอน' }).waitFor();
    assert.equal(await page.locator('main').getAttribute('data-mission'), 'MEDICATION');
  },
}];
