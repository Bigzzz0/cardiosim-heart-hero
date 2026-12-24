import assert from 'node:assert/strict';

export async function measurePressure(page, expected) {
  const action = page.locator('.bp-action');
  await action.waitFor();
  const useButton = async () => {
    if (await page.evaluate(() => navigator.maxTouchPoints > 0)) await action.tap();
    else await action.press('Enter');
  };
  await useButton();
  for (let tap = 0; tap < 22 && !await page.locator('.bp-reading').count(); tap++) await useButton();
  await page.locator('.bp-reading').waitFor();
  assert.equal(await page.locator('.bp-result .bp-stars svg').count(), 3);
  assert.equal(await page.locator('.vital-nibp b').textContent(), '—');
  assert.equal((await page.locator('.bp-reading').textContent()).trim(), expected + ' mmHg');
  await useButton();
  await page.locator('.vital-nibp b').filter({hasText:expected}).waitFor({state:'attached'});
}
