import assert from 'node:assert/strict';

export const launchChecks = [
  {
    name: 'Course opens on a narrow phone while optional Thai fonts are stalled',
    options: { viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true },
    async run(page) {
      let release;
      const hold = new Promise(resolve => { release = resolve; });
      await page.route('https://fonts.googleapis.com/**', async route => {
        await hold;
        await route.fulfill({ contentType: 'text/css', body: 'html { --qa-course-font-sheet: loaded; }' });
      });
      try {
        const fontRequest = page.waitForRequest('https://fonts.googleapis.com/**');
        await page.goto('/', { waitUntil: 'commit' });
        const start = page.locator('.illustrated-cover-start .illustrated-button');
        await Promise.all([start.tap(), fontRequest]);
        await page.locator('#entry-student-id').waitFor();
        const viewport = await page.locator('meta[name="viewport"]').getAttribute('content');
        assert.doesNotMatch(viewport, /user-scalable\s*=\s*(?:no|0)|maximum-scale\s*=\s*1(?:\D|$)/i);
        assert.equal(await page.locator('#course-fonts').getAttribute('media'), 'print');
      } finally {
        release();
      }
      await page.waitForFunction(() =>
        getComputedStyle(document.documentElement).getPropertyValue('--qa-course-font-sheet').trim() === 'loaded');
    },
  },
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
    name: 'Failed module • keyboard retry keeps real bedside progress and mistakes',
    options: { viewport: { width: 360, height: 640 } },
    async run(page) {
      const scene = page.locator('main[data-mission=PATIENT_INFORMATION]');
      const interview = page.locator('.interview-sheet');
      const openInterview = async () => {
        await page.locator('[data-tool-id=interview]').press('Enter');
        await page.locator('[data-patient-hotspot=head]').press('Enter');
        await interview.waitFor();
      };
      const question = id => interview.locator('[data-question=ask-' + id + ']');
      await page.goto('/game.html?case=case-02');
      await page.locator('#root:not([inert]) .mission-panel .full-primary').press('Enter');
      await scene.waitFor();
      await openInterview();
      for (const id of [1, 3]) {
        await question(id).press('Enter');
        await interview.locator('[data-question=ask-' + id + '][aria-pressed=true]').waitFor();
      }
      assert.equal(await scene.getAttribute('data-mistakes'), '1');
      const attempts = await scene.getAttribute('data-attempts');
      assert(Number(attempts) > 0);

      await page.route('**/assets/game-*.js', route => route.abort(), { times: 1 });
      await page.reload();
      const actions = page.locator('#boot-actions');
      const retry = actions.getByRole('button', { name: 'ลองอีกครั้ง' });
      await retry.waitFor({ timeout: 5000 });
      assert.match(await page.locator('#room-boot [role=status]').innerText(), /โหลดเกมไม่สำเร็จ/);
      assert.equal(await actions.getByRole('link').getAttribute('href'), '/');
      await page.keyboard.press('Tab');
      assert.ok(await retry.evaluate(el => document.activeElement === el));
      await Promise.all([page.waitForEvent('domcontentloaded'), page.keyboard.press('Enter')]);
      await page.locator('#root:not([inert]) .phaser-host canvas').waitFor();
      assert.equal(new URL(page.url()).searchParams.get('case'), 'case-02');
      await page.locator('.saved-round-resume').press('Enter');
      await scene.waitFor();
      assert.equal(await scene.getAttribute('data-mistakes'), '1');
      assert.equal(await scene.getAttribute('data-attempts'), attempts);
      if (!await interview.isVisible()) await openInterview();
      assert.equal(await question(1).getAttribute('aria-pressed'), 'true');
      assert.equal(await question(3).getAttribute('aria-pressed'), 'true');
      assert.equal(await question(2).getAttribute('aria-pressed'), 'false');
      assert.equal(await interview.locator('[data-interview-finish]').count(), 0);
      await question(3).press('Enter');
      assert.equal(await scene.getAttribute('data-mistakes'), '1', 'Reading an answered distractor cannot charge again');
      await question(2).press('Enter');
      await interview.locator('[data-question=ask-2][aria-pressed=true]').waitFor();
      assert.equal(await scene.getAttribute('data-mistakes'), '1');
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
    name: 'Short landscape • both case briefings expose the Start action',
    options: { viewport: { width: 768, height: 352 }, isMobile: true, hasTouch: true },
    async run(page) {
      for (const id of ['case-01', 'case-02']) {
        await page.goto('/game.html?case=' + id);
        const start = page.locator('#root:not([inert]) .mission-panel .full-primary');
        await start.waitFor();
        const action = await start.boundingBox();
        assert.ok(action && action.y >= 0 && action.y + action.height <= 352, id + ' Start is outside the viewport');
        await start.tap();
        await page.locator('main[data-mission="PATIENT_INFORMATION"]').waitFor();
      }
    },
  },
  {
    name: 'Course module retry preserves local progress and returns to the cover',
    async run(page) {
      await page.route('**/assets/app-*.js', route => route.abort(), { times: 1 });
      await page.goto('/');
      const panel = page.locator('#course-start-recovery');
      const retry = panel.getByRole('button', { name: 'ลองโหลดใหม่' });
      await retry.waitFor();
      assert.match(await panel.getByRole('status').innerText(), /โหลดบทเรียนไม่สำเร็จ/);
      await page.evaluate(() => localStorage.setItem('qa.course-draft', 'kept'));
      await page.keyboard.press('Tab');
      assert.ok(await retry.evaluate(el => document.activeElement === el));
      await Promise.all([page.waitForEvent('domcontentloaded'), page.keyboard.press('Enter')]);
      await page.locator('.illustrated-cover-start .illustrated-button').waitFor();
      assert.equal(await page.evaluate(() => localStorage.getItem('qa.course-draft')), 'kept');
      assert.equal(await panel.isVisible(), false);
    },
  },
  {
    name: 'Course module retry reopens an in-progress pretest on the saved question',
    options: { viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'reduce' },
    async run(page) {
      // Start an ordinary local round without writing or seeding its storage ourselves.
      await page.goto('/');
      await page.getByRole('button', { name: 'เริ่มเกม START', exact: true }).tap();
      await page.locator('#entry-student-id').fill('QA-RETRY-02');
      await page.locator('#entry-name').fill('ผู้เรียนทดสอบ');
      await page.getByRole('button', { name: 'เข้าสู่บทเรียน', exact: true }).tap();
      const saved = page.getByText('✓ บันทึกแล้ว', { exact: true });
      const question = n => page.getByRole('group', { name: 'ข้อที่ ' + n + ' จาก 10', exact: true });
      const choice = (n, i) => question(n).locator('.quiz-choice').nth(i);
      const answered = page.getByRole('progressbar', { name: 'จำนวนข้อที่ตอบแล้ว' });
      await choice(1, 1).tap();
      await page.getByRole('button', { name: 'ข้อถัดไป', exact: true }).tap();
      await choice(2, 2).tap();
      await saved.waitFor();
      assert.equal(await answered.getAttribute('value'), '2');

      // Only the next attempt to load the shipped course entry fails.
      await page.route('**/assets/app-*.js', route => route.abort(), { times: 1 });
      await page.reload();
      const panel = page.locator('#course-start-recovery');
      const retry = panel.getByRole('button', { name: 'ลองโหลดใหม่' });
      await retry.waitFor();
      await page.keyboard.press('Tab');
      assert.ok(await retry.evaluate(el => document.activeElement === el));
      await Promise.all([page.waitForEvent('domcontentloaded'), page.keyboard.press('Enter')]);

      // Verify the user's actual round, not a synthetic storage sentinel.
      await question(2).waitFor();
      assert.equal(await panel.isVisible(), false);
      assert.equal(await answered.getAttribute('value'), '2');
      assert.equal(await choice(2, 2).getAttribute('aria-pressed'), 'true');
      await page.getByRole('button', { name: 'ย้อนกลับ', exact: true }).tap();
      assert.equal(await choice(1, 1).getAttribute('aria-pressed'), 'true');
      await page.getByRole('button', { name: 'ข้อถัดไป', exact: true }).tap();
      await page.getByRole('button', { name: 'ข้อถัดไป', exact: true }).tap();
      await choice(3, 0).tap();
      await saved.waitFor();
      assert.equal(await answered.getAttribute('value'), '3');
    },
  },
  {
    name: 'Course without JavaScript explains how to open the lesson',
    options: { javaScriptEnabled: false, viewport: { width: 320, height: 640 } },
    async run(page) {
      await page.goto('/');
      const notice = page.getByRole('heading', { name: /เปิด JavaScript เพื่อเริ่มบทเรียน/ });
      await notice.waitFor();
      assert.ok(await notice.evaluate(el => el.getBoundingClientRect().right <= innerWidth), 'notice must fit a narrow phone');
      await page.getByText(/ให้รันตัวเปิดเกมก่อน/).waitFor();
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
