import assert from 'node:assert/strict';

export const launchChecks = [
  {
    name: 'Optional font CSS cannot hold up first play or clip the Thai start label',
    options: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
    async run(page) {
      let release;
      const hold = new Promise(resolve => { release = resolve; });
      let requested = false;
      await page.route('https://fonts.googleapis.com/**', async route => {
        requested = true;
        await hold;
        await route.fulfill({ contentType: 'text/css', body: 'html { --qa-font-sheet: loaded; }' });
      });
      try {
        await page.goto('/game.html?case=case-02', { waitUntil: 'commit' });
        const start = page.locator('#root:not([inert]) .mission-panel .full-primary');
        await start.waitFor();
        assert.ok(requested);
        assert.equal(await page.locator('#room-fonts').getAttribute('media'), 'print');
        assert.ok(await start.evaluate(el => el.scrollHeight <= el.clientHeight + 1 &&
          el.scrollWidth <= el.clientWidth + 1 && /[ก-๙]/.test(el.innerText)));
        await start.tap();
        await page.locator('main[data-mission="PATIENT_INFORMATION"]').waitFor();
      } finally {
        release();
      }
      await page.waitForFunction(() =>
        getComputedStyle(document.documentElement).getPropertyValue('--qa-font-sheet').trim() === 'loaded');
      assert.equal(await page.locator('#room-fonts').getAttribute('media'), 'all');
    },
  },
  {
    name: 'Failed module • retry by keyboard without losing the requested case or local draft',
    options: { viewport: { width: 360, height: 640 } },
    async run(page) {
      await page.route('**/assets/game-*.js', route => route.abort(), { times: 1 });
      await page.goto('/game.html?case=case-02');
      const actions = page.locator('#boot-actions');
      const retry = actions.getByRole('button', { name: 'ลองอีกครั้ง' });
      await retry.waitFor({ timeout: 5000 });
      assert.match(await page.locator('#room-boot [role=status]').innerText(), /โหลดเกมไม่สำเร็จ/);
      assert.equal(await actions.getByRole('link').getAttribute('href'), '/');
      await page.evaluate(() => localStorage.setItem('qa.draft', 'kept'));
      await page.keyboard.press('Tab');
      assert.ok(await retry.evaluate(el => document.activeElement === el));
      await Promise.all([page.waitForEvent('domcontentloaded'), page.keyboard.press('Enter')]);
      await page.locator('#root:not([inert]) .phaser-host canvas').waitFor();
      assert.equal(new URL(page.url()).searchParams.get('case'), 'case-02');
      assert.equal(await page.evaluate(() => localStorage.getItem('qa.draft')), 'kept');
      await page.evaluate(() => dispatchEvent(new Event('offline')));
      assert.equal(await actions.isVisible(), false, 'connectivity events never interrupt a live game');
    },
  },
  {
    name: 'A stalled game has a readable reduced-motion launch state at 320 px',
    options: { viewport: { width: 320, height: 568 }, reducedMotion: 'reduce' },
    async run(page) {
      // Hold only the entry module. The native HTML must work without React.
      let release;
      const gate = new Promise(resolve => { release = resolve; });
      await page.route('**/assets/game-*.js', async route => {
        await gate;
        await route.fallback();
      });
      try {
        await page.goto('/game.html', { waitUntil: 'commit' });
        const loader = page.locator('#room-boot');
        await loader.getByRole('status').waitFor();
        assert.ok(await loader.evaluate(el => el.scrollWidth <= el.clientWidth));
        assert.equal(await loader.locator('.boot-track').evaluate(element =>
          getComputedStyle(element, '::before').animationName), 'none');
      } finally {
        release();
      }
      await page.locator('#root:not([inert]) .phaser-host canvas').waitFor();
      assert.equal(await page.locator('#room-boot').isVisible(), false);
    },
  },
  {
    name: 'JavaScript disabled • show an actionable instruction, not a stuck loader',
    options: { javaScriptEnabled: false },
    async run(page) {
      await page.goto('/game.html');
      await page.locator('#room-boot').getByText(/เปิด JavaScript/).waitFor();
      assert.equal(await page.locator('.boot-wait').isVisible(), false);
    },
  },
];
