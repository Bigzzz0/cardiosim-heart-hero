import assert from 'node:assert/strict';
import { runBuildChecks } from './browser.mjs';
import { audioChecks } from './audio.mjs';
import { bundleChecks } from './budget.mjs';
import { certificateChecks } from './certificate.mjs';
import { launchChecks } from './launch.mjs';
import { interruptionChecks } from './interruptions.mjs';
import { resumeChecks } from './resume.mjs';
import { rotationChecks } from './rotation.mjs';

const cases = ['case-01', 'case-02'].map(id => ({
  name: id + ' • clean launch and first bedside action',
  async run(page) {
    await page.goto('/game.html?case=' + id);
    await page.locator('#root:not([inert]) .phaser-host canvas').waitFor();
    assert.equal(await page.locator('main').getAttribute('data-mission'), 'CASE_INTRO');
    const label = await page.locator('.brand').getAttribute('aria-label');
    assert.ok(label?.includes(id.toUpperCase()), 'the chosen case is displayed');
    await page.locator('.mission-panel .full-primary').click();
    await page.locator('main[data-mission="PATIENT_INFORMATION"]').waitFor();
    const control = page.locator('[data-tool-id="interview"]');
    await control.click();
    assert.equal(await control.getAttribute('aria-pressed'), 'true');
    assert.equal(await page.locator('main').getAttribute('data-mistakes'), '0');
  },
}));

const suites = new Map([
  ['startup', [...bundleChecks, ...launchChecks]],
  ['bedside', cases],
  ['controls', [...interruptionChecks, ...rotationChecks]],
  ['resume', resumeChecks],
  ['certificate', certificateChecks],
  ['audio', audioChecks],
]);
const requested = process.argv.slice(2);
const selected = requested.length ? [...new Set(requested)] : [...suites.keys()];
for (const key of selected) {
  assert.ok(suites.has(key), 'Unknown QA suite. Choose: ' + [...suites.keys()].join(', '));
}
const scenarios = selected.flatMap(key => suites.get(key));
await runBuildChecks(scenarios);
console.log('Production QA • ' + scenarios.length + ' scenarios passed (' + selected.join(', ') + ')');
