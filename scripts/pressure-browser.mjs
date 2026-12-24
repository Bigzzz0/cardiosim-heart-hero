import assert from 'node:assert/strict';

export async function measurePressure(page, expected) {
  const action = page.locator('.bp-action');
  await action.waitFor();
  const useButton = async () => {
    if (await page.evaluate(() => navigator.maxTouchPoints > 0)) await action.tap();
    else await action.press('Enter');
  };
  for (let step = 0; step < 9; step++) await useButton();
  assert.equal(await page.locator('.vital-nibp b').textContent(), '—');
  assert.equal((await page.locator('.bp-reading').textContent()).trim(), expected + ' mmHg');
  await useButton();
  await page.locator('.vital-nibp b').filter({hasText:expected}).waitFor({state:'attached'});
}
