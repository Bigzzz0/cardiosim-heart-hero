import assert from 'node:assert/strict';

// Observe native playback, not a mock decoder. No instrumentation is shipped
// to the patient room; this runs in the isolated production QA context only.
export const audioChecks = [{
  name: 'Bedside audio: touch controls, single decoded loop, mute and pause',
  options: { viewport: { width: 390, height: 844 }, hasTouch: true },
  async run(page) {
    await page.addInitScript(() => {
      // A playing HTML element can still feed a disconnected or silent Web
      // Audio graph. Read native PCM just before the device without recording.
      const connect = AudioNode.prototype.connect;
      AudioNode.prototype.connect = function (target, ...ports) {
        if (this instanceof GainNode && target === this.context.destination) {
          window.roomContext = this.context;
          const meter = this.context.createAnalyser();
          connect.call(this, meter);
          const data = new Float32Array(meter.fftSize);
          window.peak = () => {
            meter.getFloatTimeDomainData(data);
            return data.reduce((max, sample) => Math.max(max, Math.abs(sample)), 0);
          };
        }
        return connect.call(this, target, ...ports);
      };
      window.loops = [];
      window.Audio = class extends window.Audio {
        constructor(src) {
          super(src);
          window.loops.push(this);
        }
      };
    });
    await page.goto('/game.html?case=case-02');
    await page.locator('#root:not([inert]) .phaser-host canvas').waitFor();
    const button = name => page.getByRole('button', { name, exact: true });
    const settings = button('ปรับระดับเสียง');
    const slider = page.getByRole('slider', { name: 'ระดับเสียง', exact: true });
    const effects = page.getByRole('switch', { name: 'เสียงเอฟเฟกต์เกม' });
    const playing = () => page.waitForFunction(() =>
      window.loops.some(a => a.loop && !a.paused && a.currentTime > 0 && a.duration > 0));
    const silent = () => page.waitForFunction(() => window.loops.every(a => a.paused));
    assert.equal(await page.evaluate(() => window.loops.filter(a => a.loop).length), 0);
    await button('เปิดเสียง').tap();
    await playing();
    await page.waitForFunction(() => window.peak?.() > .0001);
    // An OS interruption need not hide the tab. Freeze the real audio clock
    // while the room is visible; a single speaker tap must restore its signal.
    const interrupt = async () => {
      await page.evaluate(() => window.roomContext.suspend());
      await silent();
      await page.locator('.hud-audio-warning').filter({ hasText: 'เสียงหยุดชั่วคราว' }).waitFor();
    };
    await interrupt();
    await button('เปิดเสียงอีกครั้ง').tap();
    await playing();
    await page.waitForFunction(() => window.roomContext.state === 'running' && window.peak() > .0001);
    await page.locator('.hud-audio-warning').waitFor({ state: 'hidden' });
    await interrupt();
    await settings.tap();
    await button('ปิดเสียง').tap();
    await silent();
    assert.equal(await page.evaluate(() => window.roomContext.state), 'suspended', 'Mute should not wake the device');
    await button('เปิดเสียง').tap();
    await playing();
    assert.equal(await page.evaluate(() => window.loops.filter(a => a.loop).length), 1);
    const title = page.locator('.game-hud .header-center');
    const width = (await title.boundingBox()).width;
    await settings.tap();
    await slider.waitFor();
    assert.equal((await title.boundingBox()).width, width, 'Sound settings must not squeeze the mission');
    assert.ok((await slider.boundingBox()).width >= 160);
    const { x, y, width: trackWidth, height } = await slider.boundingBox();
    await page.mouse.move(x + trackWidth * .45, y + height / 2);
    await page.mouse.down();
    await page.mouse.move(x + 1, y + height / 2, { steps: 25 });
    await page.mouse.up();
    assert.equal(await slider.getAttribute('aria-valuetext'), '0%');
    await button('เปิดเสียง').tap();
    assert.equal(await slider.getAttribute('aria-valuetext'), '45%', 'Dragging to zero restores the level before the drag');
    await slider.press('Home');
    await silent();
    await page.waitForFunction(() => window.peak() === 0);
    await button('เปิดเสียง').tap();
    await playing();
    assert.equal(await slider.getAttribute('aria-valuetext'), '45%', 'Restore the prior audible level');
    await slider.press('Home');
    await silent();
    await slider.press('ArrowRight');
    await playing();
    assert.equal(await slider.getAttribute('aria-valuetext'), '1%');
    await slider.press('Tab');
    assert.ok(await effects.evaluate(el => document.activeElement === el), 'Tab should reach the effects switch');
    await effects.press('f');
    assert.equal(await page.getByRole('dialog', { name: 'แฟ้มผู้ป่วย' }).isVisible(), false,
      'The chart shortcut must stay inactive in audio settings');
    assert.ok(await effects.evaluate(el => document.activeElement === el), 'Effects should retain keyboard focus');
    await effects.tap();
    assert.equal(await effects.getAttribute('aria-checked'), 'false');
    await effects.press('Escape');
    await slider.waitFor({ state: 'hidden' });
    assert.ok(await settings.evaluate(el => document.activeElement === el));
    await settings.press('Enter');
    await slider.press('Tab');
    await effects.press('Tab');
    assert.ok(await button('พักเกม').evaluate(el => document.activeElement === el));
    await slider.waitFor({ state: 'hidden' });
    await button('พักเกม').tap();
    await silent();
    await page.waitForFunction(() => window.peak() === 0);
    await button('กลับไปเล่น').tap();
    await playing();
    assert.equal(await page.evaluate(() => window.loops.filter(a => a.loop).length), 1);
    await button('ปิดเสียง').tap();
    await silent();
    await page.waitForFunction(() => window.peak() === 0);
    await page.reload();
    await settings.tap();
    assert.equal(await effects.getAttribute('aria-checked'), 'false');
    assert.equal(await slider.getAttribute('aria-valuetext'), '1%');
    await silent();
    await page.setViewportSize({ width: 568, height: 320 });
    const panel = await page.getByRole('group', { name: 'ตั้งค่าเสียง' }).boundingBox();
    assert.ok(panel.x >= 0 && panel.y + panel.height <= 320, 'All sound controls fit on a short phone');
    assert.ok((await effects.boundingBox()).height >= 44, 'Effect switch maintains a touch target');

    // Reject only the first unlock to check the actual user recovery path.
    // The next gesture must play the real stream, not a synthetic success.
    await slider.press('Escape');
    await page.evaluate(() => {
      const resume = AudioContext.prototype.resume;
      AudioContext.prototype.resume = function () {
        AudioContext.prototype.resume = resume;
        return Promise.reject(new DOMException('Audio gesture blocked', 'NotAllowedError'));
      };
    });
    await button('เปิดเสียง').tap();
    await page.locator('.hud-audio-warning').filter({ hasText: 'ลองใหม่' }).waitFor();
    await silent();
    await button('เปิดเสียง').tap();
    await playing();
    await button('ปิดเสียง').waitFor();
    await page.locator('.hud-audio-warning').waitFor({ state: 'hidden' });

    // Simulate a stream error after the native room loop has begun decoding.
    // Opening settings and moving the volume should not restart the bad loop.
    const loopCount = () => page.evaluate(() => window.loops.filter(a => a.loop).length);
    const oldCount = await loopCount();
    await page.evaluate(() => {
      window.loops.find(a => a.loop && !a.paused).dispatchEvent(new Event('error'));
    });
    await silent();
    await page.locator('.hud-audio-warning').filter({ hasText: 'โหลดเสียงพื้นหลังไม่ได้' }).waitFor();
    await settings.tap();
    await slider.press('ArrowRight');
    await silent();
    assert.equal(await loopCount(), oldCount);
    await slider.press('Escape');
    await button('ปิดเสียง').tap();
    await button('เปิดเสียง').tap();
    await playing();
    assert.equal(await loopCount(), oldCount + 1);
    await page.locator('.hud-audio-warning').waitFor({ state: 'hidden' });
  },
}];

audioChecks.push({
  name: 'Bedside audio: saved rooms resume with the same audio preference as new rooms',
  options: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  async run(page) {
    await page.addInitScript(() => {
      window.bedsideLoops = [];
      window.Audio = class extends window.Audio {
        constructor(src) { super(src); window.bedsideLoops.push(this); }
      };
    });
    const game = '/game.html?case=case-02';
    const playing = () => page.waitForFunction(() =>
      window.bedsideLoops.some(loop => loop.loop && !loop.paused && loop.currentTime > 0 && loop.duration > 0),
    null, { timeout: 5_000 });
    const bedside = page.locator('main[data-mission="PATIENT_INFORMATION"]');
    const start = page.locator('#root:not([inert]) .mission-panel .full-primary');
    const resume = page.locator('#root:not([inert]) .saved-round-resume');
    const mute = page.getByRole('button', { name: 'ปิดเสียง', exact: true });
    const enable = page.getByRole('button', { name: 'เปิดเสียง', exact: true });
    await page.goto(game);
    await start.tap();
    await bedside.waitFor();
    await playing();

    await page.reload();
    await resume.waitFor();
    assert.equal(await page.evaluate(() => window.bedsideLoops.length), 0, 'No autoplay before the resume gesture');
    await resume.tap();
    await bedside.waitFor();
    await playing();
    await mute.tap();
    await enable.waitFor(); // Explicit mute, not the browser autoplay gate.

    await page.reload();
    await resume.tap();
    await bedside.waitFor();
    await enable.waitFor();
    assert.equal(await page.evaluate(() => window.bedsideLoops.length), 0, 'A saved mute stays quiet on resume');
    await enable.tap();
    await playing(); // Still possible to turn the sound back on manually.
  },
});

audioChecks.push({
  name: 'Bedside audio: resume unheard listening pulses without replaying completed ones',
  options: { reducedMotion: 'reduce' },
  async run(page) {
    await page.addInitScript(() => {
      const create = AudioContext.prototype.createOscillator;
      const set = AudioParam.prototype.setValueAtTime;
      const frequencies = new WeakMap();
      window.patientPulses = [];
      AudioParam.prototype.setValueAtTime = function (value, time) {
        if (frequencies.has(this)) frequencies.set(this, value);
        return set.call(this, value, time);
      };
      AudioContext.prototype.createOscillator = function () {
        const oscillator = create.call(this);
        const { start, stop } = oscillator;
        let pulse;
        frequencies.set(oscillator.frequency, null);
        oscillator.start = function (at) {
          const hz = frequencies.get(this.frequency);
          if (hz >= 120 && hz < 290) {
            pulse = { hz, at };
            window.patientPulses.push(pulse);
            // Pause through the real control on the third pulse so the test
            // doesn't depend on the scheduler speed of the Chromium host.
            if (window.patientPulses.length === 3) {
              this.addEventListener('ended', () =>
                document.querySelector('.hud-audio-group button[aria-label="พักเกม"]')?.click(), { once: true });
            }
          }
          return start.call(this, at);
        };
        oscillator.stop = function (...args) {
          if (pulse && !args.length) pulse.cancelledAt = this.context.currentTime;
          return stop.apply(this, args);
        };
        return oscillator;
      };
    });
    await page.goto('/game.html?case=case-01');
    await page.locator('#root:not([inert]) .mission-panel .full-primary').press('Enter');
    await page.getByRole('button', { name: 'ปิดเสียง', exact: true }).waitFor();
    await page.locator('[data-tool-id="interview"]').press('Enter');
    await page.locator('[data-patient-hotspot="head"]').press('Enter');
    for (const index of [1, 3, 5, 6, 7]) await page.locator(`[data-question="ask-${index}"]`).press('Enter');
    await page.locator('[data-interview-finish]').press('Enter');
    await page.locator('[data-tool-id="stethoscope"]').press('Enter');
    await page.locator('[data-patient-hotspot="chest"]').press('Enter');

    const resume = page.getByRole('button', { name: 'กลับไปเล่น', exact: true });
    await resume.waitFor();
    const pending = page.locator('main[data-mission="ASSESSMENT"][data-interaction-pending="true"]');
    await pending.waitFor();
    const original = await page.evaluate(() => window.patientPulses);
    assert.equal(original.length, 12);
    const unheard = original.filter(pulse => pulse.at > pulse.cancelledAt);
    assert.ok(unheard.length > 0 && unheard.length < 12, 'Test must pause mid-cue');
    await resume.press('Enter');
    await page.locator('.interaction-toast.success').filter({ hasText: 'fine crackles' }).waitFor();
    const resumed = await page.evaluate(() => window.patientPulses.slice(12));
    assert.deepEqual(resumed.map(pulse => pulse.hz), unheard.map(pulse => pulse.hz));
    assert.equal(await page.locator('main').getAttribute('data-mistakes'), '0');
  },
});

audioChecks.push({
  name: 'Bedside audio: muting in another tab keeps a resumed room quiet',
  options: { viewport: { width: 390, height: 844 }, hasTouch: true },
  async run(page) {
    const context = page.context();
    const second = await context.newPage();
    await context.addInitScript(() => {
      window.testLoops = [];
      window.sharedAudioMute = [];
      window.Audio = class extends window.Audio {
        constructor(src) { super(src); window.testLoops.push(this); }
      };
      addEventListener('storage', event => {
        if (event.key === 'cardiosim.preferences.v1' && event.newValue) {
          window.sharedAudioMute.push(JSON.parse(event.newValue).muted);
          // The first return must be safe even if a frozen page didn't handle
          // its storage event before the browser made it visible again.
          if (window.deferSharedMute) event.stopImmediatePropagation();
        }
      }, true);
      // Headless tabs on Chromium don't reliably occlude each other.
      // Signal background/foreground state, but use real cross-tab storage.
      window.testSetHidden = hidden => {
        Object.defineProperties(document, {
          hidden: { configurable: true, value: hidden },
          visibilityState: { configurable: true, value: hidden ? 'hidden' : 'visible' },
        });
        document.dispatchEvent(new Event('visibilitychange'));
      };
      window.testSetHidden(false);
    });
    const speaker = (tab, name) => tab.getByRole('button', { name, exact: true });
    const audible = tab => tab.waitForFunction(() =>
      window.testLoops.some(loop => loop.loop && !loop.paused && loop.currentTime > 0 && loop.duration > 0));
    const quiet = tab => tab.waitForFunction(() => window.testLoops.every(loop => loop.paused));
    await page.goto('/game.html?case=case-01');
    await page.locator('#root:not([inert]) .phaser-host canvas').waitFor();
    await speaker(page, 'เปิดเสียง').tap();
    await audible(page);
    await speaker(page, 'พักเกม').tap();
    await page.getByRole('button', { name: 'กลับไปเล่น', exact: true }).waitFor();
    await page.evaluate(() => { window.deferSharedMute = true; window.testSetHidden(true); });
    await quiet(page);
    await second.goto('/game.html?case=case-02');
    await second.locator('#root:not([inert]) .phaser-host canvas').waitFor();
    await speaker(second, 'เปิดเสียง').tap();
    await audible(second);
    await speaker(second, 'ปิดเสียง').tap();
    await quiet(second);
    await page.waitForFunction(() => window.sharedAudioMute.at(-1) === true);
    await page.evaluate(() => { window.deferSharedMute = false; window.testSetHidden(false); });
    await page.getByRole('button', { name: 'กลับไปเล่น', exact: true }).tap();
    await speaker(page, 'เปิดเสียง').waitFor({ timeout: 3_000 });
    await quiet(page);

    await speaker(second, 'เปิดเสียง').tap();
    await audible(second);
    await page.waitForFunction(() => window.sharedAudioMute.at(-1) === false);
    await speaker(page, 'เปิดเสียง').waitFor();
    await quiet(page);
    await speaker(page, 'เปิดเสียง').tap();
    await audible(page);
    assert.equal(await page.evaluate(() => window.testLoops.filter(loop => loop.loop).length), 1);

    // A real storage event also stops an already-playing foreground room.
    await speaker(second, 'ปิดเสียง').tap();
    await speaker(page, 'เปิดเสียง').waitFor();
    await quiet(page);
    await second.close();
  },
});

audioChecks.push({
  name: 'Course audio: keyboard volume changes respect mute without breaking the cover speaker',
  options: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  async run(page) {
    await page.addInitScript(() => {
      window.titleLoops = [];
      window.courseCues = 0;
      window.Audio = class extends window.Audio {
        constructor(src) {
          super(src);
          if (src?.endsWith('/fancy-pop.mp3')) window.titleLoops.push(this);
        }
      };
      const create = AudioContext.prototype.createOscillator;
      AudioContext.prototype.createOscillator = function () {
        const oscillator = create.call(this);
        const start = oscillator.start;
        oscillator.start = function (...args) {
          window.courseCues++;
          return start.apply(this, args);
        };
        return oscillator;
      };
    });
    await page.goto('/');
    await page.getByRole('button', { name: 'เปิด/ปรับระดับเสียงเกม', exact: true }).press('Enter');
    const coverOn = page.getByRole('button', { name: 'เปิดเสียงประกอบเกม', exact: true });
    const coverOff = page.getByRole('button', { name: 'ปิดเสียงประกอบเกม', exact: true });
    const titlePlaying = () => page.waitForFunction(() =>
      window.titleLoops.some(audio => !audio.paused && !audio.muted && audio.volume > 0 && audio.currentTime > 0));
    await titlePlaying();
    await coverOff.press('Space');
    await coverOn.waitFor();
    await page.waitForFunction(() => window.titleLoops.every(audio => audio.paused));
    await page.getByRole('slider', { name: 'ปรับระดับเสียงเกม', exact: true }).press('ArrowRight');
    await coverOff.waitFor();
    await titlePlaying(); // Raising the title slider from zero remains a play gesture.
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'เริ่มเกม START', exact: true }).press('Enter');
    await page.getByLabel('รหัสนักศึกษา').fill('99009301');
    await page.getByLabel('ชื่อ–นามสกุล').fill('ผู้เล่นทดสอบตั้งค่าเสียง');
    await page.getByLabel('สถาบันการศึกษา / ชั้นปี').fill('ทดสอบระบบ');
    await page.getByRole('button', { name: 'เข้าสู่บทเรียน', exact: true }).press('Enter');
    await page.getByRole('heading', { name: 'แบบทดสอบก่อนเรียน', exact: true }).waitFor();

    const settings = page.getByRole('button', { name: 'ตั้งค่า', exact: true });
    const panel = page.getByRole('dialog', { name: 'ตั้งค่าเกม', exact: true });
    const mute = panel.getByRole('checkbox', { name: 'ปิดเสียง', exact: true });
    const slider = panel.getByRole('slider', { name: 'ระดับเสียง', exact: true });
    const choice = page.locator('.quiz-choice').first();
    await settings.press('Enter');
    assert.equal(await slider.getAttribute('aria-valuetext'), '5%');
    await mute.press('Space');
    await slider.press('ArrowRight');
    assert.equal(await slider.getAttribute('aria-valuetext'), '6%');
    assert.equal(await mute.isChecked(), true, 'Changing a level must not turn off the separate mute setting');
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('cardiosim.preferences.v1')).muted), true);
    await page.keyboard.press('Escape');
    assert.ok(await settings.evaluate(button => button === document.activeElement));
    const cues = await page.evaluate(() => window.courseCues);
    await choice.press('Enter');
    assert.equal(await choice.getAttribute('aria-pressed'), 'true');
    assert.equal(await page.evaluate(() => window.courseCues), cues, 'Muted quiz actions must not start an oscillator');

    await settings.press('Enter');
    assert.equal(await slider.getAttribute('aria-valuetext'), '6%');
    await mute.press('Space');
    assert.equal(await mute.isChecked(), false);
    await page.keyboard.press('Escape');
    // Native dialog close can schedule restoration of focus after Escape returns.
    await panel.waitFor({ state: 'hidden' });
    await settings.and(page.locator(':focus')).waitFor();
    assert.equal(await choice.getAttribute('aria-pressed'), 'true', 'Changing sound must not replace the course draft');
    const nextChoice = page.locator('.quiz-choice').nth(1);
    await nextChoice.press('Enter');
    assert.equal(await nextChoice.getAttribute('aria-pressed'), 'true', 'The unmuted key press must reach the quiz');
    await page.waitForFunction(previous => window.courseCues > previous, cues);
  },
});

audioChecks.push({
  name: 'Bedside audio: a silent reload remembers the chosen level without starting playback',
  options: { viewport: { width: 390, height: 844 }, hasTouch: true },
  async run(page) {
    await page.addInitScript(() => {
      window.recallLoops = [];
      window.Audio = class extends window.Audio {
        constructor(src) { super(src); window.recallLoops.push(this); }
      };
    });
    const button = name => page.getByRole('button', { name, exact: true });
    const slider = page.getByRole('slider', { name: 'ระดับเสียง', exact: true });
    const settings = button('ปรับระดับเสียง');
    const running = () => page.waitForFunction(() =>
      window.recallLoops.some(loop => loop.loop && !loop.paused && loop.duration > 0 && loop.currentTime > 0));
    const quiet = () => page.waitForFunction(() => window.recallLoops.every(loop => loop.paused));
    const room = page.locator('#root:not([inert]) .phaser-host canvas');
    await page.goto('/game.html?case=case-02');
    await room.waitFor();
    await button('เปิดเสียง').tap();
    await running();
    await settings.tap();
    await slider.press('Home');
    for (let step = 0; step < 7; step++) await slider.press('ArrowRight');
    assert.equal(await slider.getAttribute('aria-valuetext'), '7%');

    const { x, y, width, height } = await slider.boundingBox();
    await page.mouse.move(x + width * .07, y + height / 2);
    await page.mouse.down();
    await page.mouse.move(x + 1, y + height / 2, { steps: 15 });
    await page.mouse.up();
    assert.equal(await slider.getAttribute('aria-valuetext'), '0%');
    await quiet();

    await page.reload();
    await room.waitFor();
    await settings.tap();
    assert.equal(await slider.getAttribute('aria-valuetext'), '0%', 'Reloading should stay at zero');
    assert.equal(await page.evaluate(() => window.recallLoops.length), 0, 'No loop before an explicit speaker gesture');
    await button('เปิดเสียง').tap();
    await running();
    assert.equal(await slider.getAttribute('aria-valuetext'), '7%', 'The speaker should recall the settled level, not a default or a drag preview');

    // A separately saved mute must still win even after a quiet reload.
    await button('ปิดเสียง').tap();
    await quiet();
    await slider.press('Home');
    await page.reload();
    await room.waitFor();
    await settings.tap();
    assert.equal(await slider.getAttribute('aria-valuetext'), '0%');
    assert.equal(await page.evaluate(() => window.recallLoops.length), 0);
    await button('เปิดเสียง').tap();
    await running();
    assert.equal(await slider.getAttribute('aria-valuetext'), '7%');
  },
});

audioChecks.push({
  name: 'Course audio: a fast return to the title reverses its pending music fade',
  options: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  async run(page) {
    await page.addInitScript(() => {
      window.coverLoops = [];
      window.Audio = class extends window.Audio {
        constructor(src) {
          super(src);
          if (src?.endsWith('/fancy-pop.mp3')) window.coverLoops.push(this);
        }
      };
    });
    const start = page.getByRole('button', { name: 'เริ่มเกม START', exact: true });
    const settings = page.getByRole('button', { name: 'เปิด/ปรับระดับเสียงเกม', exact: true });
    const playingAtLevel = () => page.waitForFunction(() => {
      const loop = window.coverLoops[0];
      return loop?.currentTime > 0 && !loop.paused && !loop.muted && loop.volume > .145;
    }, null, { timeout: 4_000 });

    await page.goto('/');
    await settings.press('Enter'); // Browser gesture for the native title loop.
    await playingAtLevel();
    await page.keyboard.press('Escape');
    await start.press('Enter');
    await page.getByLabel('รหัสนักศึกษา').fill('99009514');
    await page.getByLabel('ชื่อ–นามสกุล').fill('ผู้เล่นทดสอบเสียงหน้าปก');
    await page.getByLabel('สถาบันการศึกษา / ชั้นปี').fill('ทดสอบระบบ');

    await page.evaluate(() => {
      // Race the actual Home control, not a mock episode of play()/pause().
      // Wait for the saved-round button and verify the real exit fade began.
      const until = performance.now() + 5_000;
      const homeDuringFade = () => {
        const home = document.querySelector('button[aria-label="กลับหน้าหลัก"]:enabled');
        const loop = window.coverLoops[0];
        if (home && loop && !loop.paused && loop.volume > 0 && loop.volume < .12) {
          window.coverReturn = { volume: loop.volume, time: loop.currentTime };
          home.click();
        } else if (performance.now() < until) {
          requestAnimationFrame(homeDuringFade);
        }
      };
      requestAnimationFrame(homeDuringFade);
    });
    await page.getByRole('button', { name: 'เข้าสู่บทเรียน', exact: true }).press('Enter');
    await page.waitForFunction(() => Boolean(window.coverReturn));
    await start.waitFor();
    assert.ok(await page.evaluate(() => window.coverReturn.volume > 0 && window.coverReturn.volume < .12),
      'Home returned before fade-out stopped the original stream');
    await playingAtLevel();
    assert.equal(await page.evaluate(() => window.coverLoops.length), 1, 'Returning must reuse the same title track');
    assert.ok(await page.evaluate(() => window.coverLoops[0].currentTime >= window.coverReturn.time),
      'A quick return must not restart the decoded loop from the beginning');

    await settings.press('Enter');
    await page.getByRole('button', { name: 'ปิดเสียงประกอบเกม', exact: true }).press('Space');
    await page.waitForFunction(() => window.coverLoops[0].paused && window.coverLoops[0].muted);
    await page.getByRole('button', { name: 'เปิดเสียงประกอบเกม', exact: true }).waitFor();
  },
});
