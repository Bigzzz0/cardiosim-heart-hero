import assert from 'node:assert/strict';

/**
 * The music is a decoded buffer that loops on one audio device, so there is no
 * media element to ask. Keep a list of every piece that starts and stops, on the
 * native nodes. No instrumentation is shipped; this runs in the isolated QA
 * context only.
 */
function watchMusic() {
  window.pieces = [];
  const { start, stop } = AudioBufferSourceNode.prototype;
  AudioBufferSourceNode.prototype.start = function (when, offset, ...rest) {
    if (this.loop && this.buffer?.duration > 20) {
      this.piece = { ctx: this.context, from: this.context.currentTime, until: Infinity, offset: offset ?? 0 };
      window.pieces.push(this.piece);
    }
    return start.call(this, when, offset, ...rest);
  };
  AudioBufferSourceNode.prototype.stop = function (when) {
    if (this.piece) this.piece.until = when ?? this.context.currentTime;
    return stop.call(this, when);
  };
  // The clock of a sleeping device stands still, and with it everything it plays.
  window.playing = () => window.pieces.filter(({ ctx, from, until }) =>
    ctx.state === 'running' && ctx.currentTime > from && ctx.currentTime < until).length;
}
const heard = page => page.waitForFunction(() => window.playing() === 1);
const still = page => page.waitForFunction(() => window.playing() === 0);
const started = page => page.evaluate(() => window.pieces.length);

export const audioChecks = [{
  name: 'Bedside audio: touch controls, single decoded loop, mute and pause',
  options: { viewport: { width: 390, height: 844 }, hasTouch: true },
  async run(page) {
    await page.addInitScript(watchMusic);
    await page.addInitScript(() => {
      // A running source can still feed a disconnected or silent graph.
      // Read native PCM just before the device without recording.
      const connect = AudioNode.prototype.connect;
      AudioNode.prototype.connect = function (target, ...ports) {
        if (this instanceof GainNode && target === this.context.destination) {
          window.roomContext = this.context;
          const meter = this.context.createAnalyser();
          // Shorter than the rest after a fade, so silence reads as silence.
          meter.fftSize = 256;
          connect.call(this, meter);
          const data = new Float32Array(meter.fftSize);
          window.peak = () => {
            meter.getFloatTimeDomainData(data);
            return data.reduce((max, sample) => Math.max(max, Math.abs(sample)), 0);
          };
        }
        return connect.call(this, target, ...ports);
      };
    });
    await page.goto('/game.html?case=case-02');
    await page.locator('#root:not([inert]) .phaser-host canvas').waitFor();
    const button = name => page.getByRole('button', { name, exact: true });
    const settings = button('ปรับระดับเสียง');
    const slider = page.getByRole('slider', { name: 'ระดับเสียง', exact: true });
    const effects = page.getByRole('switch', { name: 'เสียงเอฟเฟกต์เกม' });
    const music = page.getByRole('switch', { name: 'เพลงประกอบ' });
    const playing = () => heard(page);
    const silent = () => still(page);
    assert.equal(await started(page), 0);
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
    assert.equal(await started(page), 1, 'the same piece carries on, it is never started again');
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
    assert.ok(await music.evaluate(el => document.activeElement === el), 'Tab should reach the music switch');
    await music.press('Space');
    assert.equal(await music.getAttribute('aria-checked'), 'false');
    await silent();
    assert.equal(await page.evaluate(() => window.roomContext.state), 'running', 'Only the music stops');
    await music.press('Space');
    await playing();
    assert.equal(await music.getAttribute('aria-checked'), 'true');
    const pieces = await started(page);
    await music.press('Tab');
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
    await music.press('Tab');
    await effects.press('Tab');
    assert.ok(await button('พักเกม').evaluate(el => document.activeElement === el));
    await slider.waitFor({ state: 'hidden' });
    await button('พักเกม').tap();
    await silent();
    await page.waitForFunction(() => window.peak() === 0);
    await button('กลับไปเล่น').tap();
    await playing();
    assert.equal(await started(page), pieces, 'the same piece carries on, it is never started again');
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
    for (const control of [music, effects])
      assert.ok((await control.boundingBox()).height >= 44, 'Each switch maintains a touch target');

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

    // The music file cannot be fetched. Opening settings and moving the volume
    // should not ask for it again; the speaker button should.
    let asked = 0;
    const refuse = route => { asked++; return route.abort(); };
    await page.route('**/room.mp3', refuse);
    await page.reload();
    await button('เปิดเสียง').tap();
    await page.locator('.hud-audio-warning').filter({ hasText: 'โหลดเสียงพื้นหลังไม่ได้' }).waitFor();
    await settings.tap();
    await slider.press('ArrowRight');
    await silent();
    assert.equal(asked, 1);
    await page.unroute('**/room.mp3', refuse);
    await slider.press('Escape');
    await button('ปิดเสียง').tap();
    await button('เปิดเสียง').tap();
    await playing();
    assert.equal(await started(page), 1);
    await page.locator('.hud-audio-warning').waitFor({ state: 'hidden' });
  },
}];

audioChecks.push({
  name: 'Bedside audio: saved rooms resume with the same audio preference as new rooms',
  options: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  async run(page) {
    await page.addInitScript(watchMusic);
    const game = '/game.html?case=case-02';
    const playing = () => heard(page);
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
    assert.equal(await started(page), 0, 'No autoplay before the resume gesture');
    await resume.tap();
    await bedside.waitFor();
    await playing();
    await mute.tap();
    await enable.waitFor(); // Explicit mute, not the browser autoplay gate.

    await page.reload();
    await resume.tap();
    await bedside.waitFor();
    await enable.waitFor();
    assert.equal(await started(page), 0, 'A saved mute stays quiet on resume');
    await enable.tap();
    await playing(); // Still possible to turn the sound back on manually.
  },
});

audioChecks.push({
  name: 'Bedside audio: a pause freezes the listening exercise and resuming finishes it once',
  options: { reducedMotion: 'reduce' },
  async run(page) {
    await page.addInitScript(() => {
      const create = AudioContext.prototype.createOscillator;
      const set = AudioParam.prototype.setValueAtTime;
      const frequencies = new WeakMap();
      // The exact pulses of the exercise. Other sounds pass through the same range.
      const pulses = new Set(Array.from({ length: 12 }, (_, i) => 120 + ((i * 71) % 170)));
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
          if (pulses.has(hz)) {
            window.listening = this.context;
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
    await page.waitForFunction(() => window.listening.state === 'suspended');
    const paused = await page.evaluate(() => ({ pulses: window.patientPulses, at: window.listening.currentTime }));
    assert.equal(paused.pulses.length, 12);
    const unheard = paused.pulses.filter(pulse => pulse.at > paused.at);
    assert.ok(unheard.length > 0 && unheard.length < 12, 'Test must pause mid-cue');
    await page.waitForTimeout(300);
    assert.equal(await page.evaluate(() => window.listening.currentTime), paused.at, 'the exercise waits where it is');
    await resume.press('Enter');
    await page.locator('.interaction-toast.success').filter({ hasText: 'fine crackles' }).waitFor();
    const finished = await page.evaluate(() => window.patientPulses);
    assert.equal(finished.length, 12, 'nothing is played twice');
    assert.ok(finished.every(pulse => pulse.cancelledAt === undefined), 'and nothing is dropped');
    assert.equal(await page.locator('main').getAttribute('data-mistakes'), '0');
  },
});

audioChecks.push({
  name: 'Bedside audio: muting in another tab keeps a resumed room quiet',
  options: { viewport: { width: 390, height: 844 }, hasTouch: true },
  async run(page) {
    const context = page.context();
    const second = await context.newPage();
    await context.addInitScript(watchMusic);
    await context.addInitScript(() => {
      window.sharedAudioMute = [];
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
    const audible = heard;
    const quiet = still;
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
    assert.equal(await started(page), 1);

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
    await page.addInitScript(watchMusic);
    await page.addInitScript(() => {
      window.courseCues = 0;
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
    const titlePlaying = () => heard(page);
    await titlePlaying();
    await coverOff.press('Space');
    await coverOn.waitFor();
    await still(page);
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
    await page.addInitScript(watchMusic);
    const button = name => page.getByRole('button', { name, exact: true });
    const slider = page.getByRole('slider', { name: 'ระดับเสียง', exact: true });
    const settings = button('ปรับระดับเสียง');
    const running = () => heard(page);
    const quiet = () => still(page);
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
    assert.equal(await started(page), 0, 'No loop before an explicit speaker gesture');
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
    assert.equal(await started(page), 0);
    await button('เปิดเสียง').tap();
    await running();
    assert.equal(await slider.getAttribute('aria-valuetext'), '7%');
  },
});

audioChecks.push({
  name: 'Course audio: one piece carries on from the cover to the questions and back',
  options: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  async run(page) {
    await page.addInitScript(watchMusic);
    const start = page.getByRole('button', { name: 'เริ่มเกม START', exact: true });
    const settings = page.getByRole('button', { name: 'เปิด/ปรับระดับเสียงเกม', exact: true });
    const bar = () => page.evaluate(() => window.pieces[0].ctx.currentTime);

    await page.goto('/');
    assert.equal(await started(page), 0, 'nothing plays before the first touch');
    await settings.press('Enter');
    await heard(page);
    await page.keyboard.press('Escape');
    await start.press('Enter');
    await page.getByLabel('รหัสนักศึกษา').fill('99009514');
    await page.getByLabel('ชื่อ–นามสกุล').fill('ผู้เล่นทดสอบเสียงหน้าปก');
    await page.getByLabel('สถาบันการศึกษา / ชั้นปี').fill('ทดสอบระบบ');
    const before = await bar();
    await page.getByRole('button', { name: 'เข้าสู่บทเรียน', exact: true }).press('Enter');
    await page.getByRole('heading', { name: 'แบบทดสอบก่อนเรียน', exact: true }).waitFor();
    await heard(page);
    await page.getByRole('button', { name: 'กลับหน้าหลัก' }).press('Enter');
    await start.waitFor();
    await heard(page);
    assert.equal(await started(page), 1, 'every page shares the piece that is already playing');
    assert.ok(await bar() > before, 'and never sends it back to the beginning');

    await settings.press('Enter');
    await page.getByRole('button', { name: 'ปิดเสียงประกอบเกม', exact: true }).press('Space');
    await still(page);
    await page.getByRole('button', { name: 'เปิดเสียงประกอบเกม', exact: true }).waitFor();
  },
});
