// CARDIOSIM_CHROMIUM=/path/to/chromium node --import tsx scripts/measure-sound.mjs [cues] [ward] [course]
// CARDIOSIM_SOUND_OUT=folder also keeps what was heard as WAV files.
//
// Listens to the game by numbers. `cues` draws every sound and every mood away
// from the speakers; `ward` and `course` play real pages and record what leaves
// the last gain node: levels, gaps, jumps, how many pieces play and what is left
// after muting, pausing or leaving.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { CaseEngine } from '../src/game/core/CaseEngine.ts';
import { getGameCase } from '../src/game/cases/index.ts';
import { checkpointKey } from '../src/types/courseProgress.ts';

const wanted = process.argv.slice(2);
const runs = part => !wanted.length || wanted.includes(part);
const out = process.env.CARDIOSIM_SOUND_OUT;
if (out) mkdirSync(out, { recursive: true });

const db = value => 20 * Math.log10(Math.max(value, 1e-6));
const peakOf = pcm => pcm.reduce((max, sample) => Math.max(max, Math.abs(sample)), 0);
const rms = (pcm, from = 0, to = pcm.length) => {
  let sum = 0;
  for (let i = Math.max(0, from); i < Math.min(pcm.length, to); i++) sum += pcm[i] ** 2;
  return Math.sqrt(sum / Math.max(1, to - from));
};
/** Loudness as the ear weighs it (ITU-R BS.1770 filters), for one channel. */
function weighted(pcm, rate) {
  const filter = (input, [b0, b1, b2, a1, a2]) => {
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    return input.map(x => { const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; });
  };
  let k = Math.tan(Math.PI * 1681.97445 / rate), q = .70717524;
  const high = 10 ** (3.99984385 / 20), band = high ** .49966677, a = 1 + k / q + k * k;
  const shelf = filter(Float64Array.from(pcm), [(high + band * k / q + k * k) / a, 2 * (k * k - high) / a, (high - band * k / q + k * k) / a, 2 * (k * k - 1) / a, (1 - k / q + k * k) / a]);
  k = Math.tan(Math.PI * 38.1354709 / rate); q = .50032704;
  const c = 1 + k / q + k * k;
  return filter(shelf, [1, -2, 1, 2 * (k * k - 1) / c, (1 - k / q + k * k) / c]);
}
const loudest = (pcm, rate, seconds = .1) => {
  const size = Math.round(rate * seconds);
  let sum = 0, best = 0;
  for (let i = 0; i < pcm.length; i++) {
    sum += pcm[i] ** 2 - (i >= size ? pcm[i - size] ** 2 : 0);
    best = Math.max(best, sum);
  }
  return db(Math.sqrt(best / size));
};
function wav(name, pcm, rate) {
  if (!out) return;
  const data = Buffer.alloc(44 + pcm.length * 2);
  data.write('RIFF', 0); data.writeUInt32LE(36 + pcm.length * 2, 4); data.write('WAVEfmt ', 8);
  data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20); data.writeUInt16LE(1, 22); data.writeUInt32LE(rate, 24);
  data.writeUInt32LE(rate * 2, 28); data.writeUInt16LE(2, 32); data.writeUInt16LE(16, 34); data.write('data', 36); data.writeUInt32LE(pcm.length * 2, 40);
  pcm.forEach((sample, i) => data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, sample)) * 32767), 44 + i * 2));
  writeFileSync(join(out, `${name}.wav`), data);
}

const cacheDir = await mkdtemp(join(tmpdir(), 'cardiosim-sound-'));
let server, browser;

/** Records every audio context of a browser context, page after page. */
async function listener(options = {}) {
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce', ...options });
  await context.route(/^https:\/\/fonts\.(?:googleapis|gstatic)\.com\//, route => route.abort());
  /** One entry for each audio device a page opened. */
  const devices = [];
  const presses = [];
  const errors = [];
  await context.exposeFunction('heardDevice', (url, rate) => devices.push({ url, rate, chunks: [], clock: [], pieces: [] }) - 1);
  await context.exposeFunction('heardChunk', (device, frame, wall, clock, data) => {
    const bytes = Buffer.from(data, 'base64');
    devices[device].chunks.push({ frame, pcm: new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length)) });
    devices[device].clock.push([clock, wall]);
  });
  await context.exposeFunction('heardPiece', (device, piece) => { devices[device].pieces.push(piece); });
  await context.exposeFunction('heardPress', (name, device, clock, wall) => { presses.push({ name, device, clock, wall }); });
  await context.addInitScript(() => {
    const code = `registerProcessor('tap', class extends AudioWorkletProcessor {
      constructor() { super(); this.block = new Float32Array(2048); this.count = 0; }
      process([[left, right = left]]) {
        if (!this.count) this.first = currentFrame;
        for (let i = 0; i < 128; i++) this.block[this.count++] = left ? (left[i] + right[i]) / 2 : 0;
        if (this.count === 2048) { this.port.postMessage([this.first, this.block.slice()]); this.count = 0; }
        return true;
      }
    })`;
    let latest;
    const numbers = new WeakMap();
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (target, ...ports) {
      const ctx = this.context;
      if (target === ctx.destination && this instanceof GainNode && ctx instanceof AudioContext) {
        latest = ctx;
        const number = window.heardDevice(location.pathname, ctx.sampleRate);
        numbers.set(ctx, number);
        ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([code], { type: 'text/javascript' }))).then(async () => {
          const tap = new AudioWorkletNode(ctx, 'tap', { outputChannelCount: [1] });
          const device = await number;
          tap.port.onmessage = ({ data: [frame, block] }) => {
            const bytes = new Uint8Array(block.buffer);
            let text = '';
            for (let i = 0; i < bytes.length; i += 4096) text += String.fromCharCode(...bytes.subarray(i, i + 4096));
            void window.heardChunk(device, frame, Date.now(), ctx.currentTime, btoa(text));
          };
          connect.call(this, tap);
          window.tapped = true;
        });
      }
      return connect.call(this, target, ...ports);
    };
    const start = AudioBufferSourceNode.prototype.start, stop = AudioBufferSourceNode.prototype.stop;
    AudioBufferSourceNode.prototype.start = function (when, offset, ...rest) {
      if (this.loop && this.buffer?.duration > 20 && this.context instanceof AudioContext) {
        this.piece = { length: Math.round(this.buffer.duration), from: Math.max(when ?? 0, this.context.currentTime), offset: offset ?? 0 };
        void Promise.resolve(numbers.get(this.context)).then(device => window.heardPiece(device, { ...this.piece, event: 'start' }));
      }
      return start.call(this, when, offset, ...rest);
    };
    AudioBufferSourceNode.prototype.stop = function (when) {
      const { piece } = this;
      if (piece) void Promise.resolve(numbers.get(this.context)).then(device => window.heardPiece(device, { ...piece, event: 'stop', to: when ?? this.context.currentTime }));
      return stop.call(this, when);
    };
    addEventListener('click', event => {
      const button = event.target instanceof Element && event.target.closest('button,[role=button],a,input');
      if (!button) return;
      const name = button.getAttribute('aria-label') ?? button.textContent.trim().slice(0, 40);
      const clock = latest?.currentTime ?? null, wall = Date.now();
      void Promise.resolve(latest && numbers.get(latest)).then(device => window.heardPress(name, device ?? null, clock, wall));
    }, true);
  });
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  page.on('pageerror', error => errors.push(error.message));
  /** The recording of one device, by its own clock. */
  const recording = device => {
    const { chunks, rate } = devices[device];
    const pcm = new Float32Array(Math.max(0, ...chunks.map(({ frame, pcm }) => frame + pcm.length)));
    let covered = Infinity;
    for (const chunk of chunks) { pcm.set(chunk.pcm, chunk.frame); covered = Math.min(covered, chunk.frame); }
    return { pcm, rate, from: covered / rate, clock: devices[device].clock };
  };
  return { page, context, devices, presses, errors, recording };
}

/** Never two pieces at once, except while one hands over to the next. */
function onePiece(pieces) {
  const playing = pieces.filter(piece => piece.event === 'start').map(piece => ({ ...piece, to: pieces.find(other => other.event === 'stop' && other.from === piece.from)?.to ?? Infinity }));
  playing.sort((a, b) => a.from - b.from).forEach((piece, i) => {
    const before = playing[i - 1];
    if (!before) return;
    assert(before.length !== piece.length || before.to <= piece.from + .1, `the same piece runs twice: ${JSON.stringify(playing)}`);
    assert(before.to - piece.from < 1.8, `two pieces overlap for longer than a hand-over: ${JSON.stringify(playing)}`);
  });
  return playing;
}

async function cues(url) {
  const page = await browser.newPage();
  const rendered = [];
  await page.exposeFunction('drawn', (name, data) => {
    const bytes = Buffer.from(data, 'base64');
    rendered.push({ name, pcm: new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length)) });
  });
  // Any page of the server will do; its own scripts are not needed.
  await page.route('**/quiet.html', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>quiet</title>' }));
  await page.goto(`${url}/quiet.html`);
  await page.evaluate(async () => {
    const [{ Mixer }, { sounds }, { moods, tracks }] = await Promise.all(['/src/audio/Mixer.ts', '/src/audio/cues.ts', '/src/audio/score.ts'].map(path => import(path)));
    const send = (name, buffer) => {
      const left = buffer.getChannelData(0), right = buffer.getChannelData(buffer.numberOfChannels - 1);
      const bytes = new Uint8Array(left.map((sample, i) => (sample + right[i]) / 2).buffer);
      let text = '';
      for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
      return window.drawn(name, btoa(text));
    };
    const stepped = ['combo', 'star', 'count'];
    for (const kind of Object.keys(sounds)) for (const step of stepped.includes(kind) ? [0, 1, 2, 4, 8] : [0]) {
      const ctx = new OfflineAudioContext(1, 44100 * 2.6, 44100);
      const desk = new Mixer(ctx, () => new Promise(() => {}));
      desk.setMood('ward');
      desk.open(1, 0);
      void ctx.suspend(.1).then(() => { desk.cue(kind, { step }); void ctx.resume(); });
      await send(`cue-${kind}${step ? `-${step}` : ''}`, await ctx.startRendering());
    }
    for (const mood of Object.keys(moods)) {
      const ctx = new OfflineAudioContext(2, 44100 * 36, 44100);
      const desk = new Mixer(ctx);
      desk.open(1, 0);
      desk.setMood(mood, null, .5);
      await desk.load(moods[mood].track);
      await new Promise(resolve => setTimeout(resolve, 30));
      desk.tick(36);
      await send(`mood-${mood}`, await ctx.startRendering());
      desk.dispose();
    }
    // The seam: the last second of a round and the first of the next.
    for (const id of Object.keys(tracks)) {
      const ctx = new OfflineAudioContext(2, 44100 * 6, 44100);
      const desk = new Mixer(ctx);
      desk.open(1, 0);
      desk.setMood(id === 'theme' ? 'title' : 'ward', { id, seconds: tracks[id].beats * 60 / tracks[id].bpm - 3 }, .05);
      await desk.load(id);
      await new Promise(resolve => setTimeout(resolve, 30));
      await send(`seam-${id}`, await ctx.startRendering());
      desk.dispose();
    }
  });
  await page.close();
  const level = {};
  for (const { name, pcm } of rendered) {
    wav(name, pcm, 44100);
    const heard = weighted(pcm, 44100);
    const peak = db(peakOf(pcm));
    assert(peak < -1, `${name} leaves headroom: ${peak.toFixed(1)} dBFS`);
    if (name.startsWith('cue-')) {
      level[name] = loudest(heard, 44100);
      assert(level[name] > -36 && level[name] < -12, `${name} is neither lost nor a jump scare: ${level[name].toFixed(1)}`);
      assert(db(rms(pcm, pcm.length - 2205)) < -80, `${name} ends by itself`);
      // A sound that starts or stops away from zero clicks.
      assert(Math.abs(pcm[Math.round(.1 * 44100)]) < .002, `${name} starts from silence`);
    } else if (name.startsWith('mood-')) level[name] = db(rms(heard, 44100));
    else {
      const seam = Array.from({ length: 8 }, (_, i) => db(rms(pcm, (2 + i * .25) * 44100, (2.25 + i * .25) * 44100)));
      assert(Math.min(...seam) > -48, `${name}: no hole where the piece starts again: ${seam.map(Math.round)}`);
    }
  }
  const mood = name => level[`mood-${name}`];
  const music = mood('ward');
  console.log(`cues: ${Object.entries(level).map(([name, value]) => `${name.replace('cue-', '')} ${value.toFixed(1)}`).join(', ')}`);
  for (const name of ['press', 'pick', 'chat', 'page', 'tool-pickup', 'tool-contact', 'snap'])
    assert(level[`cue-${name}`] < music + 3, `${name} stays a small sound beside the music`);
  for (const name of ['star', 'stage', 'reward', 'bonus', 'crisis'])
    assert(level[`cue-${name}`] > music + 2, `${name} is heard over the music`);
  for (const [quiet, loud] of [['quiz', 'study'], ['study', 'title'], ['title', 'triumph'], ['urgent', 'ward'], ['relief', 'ward']])
    assert(mood(quiet) < mood(loud), `${quiet} is calmer than ${loud}`);
  // No screen is more than a step louder or softer than its neighbour.
  assert(Math.abs(mood('title') - mood('ward')) < 4 && Math.abs(mood('crisis') - mood('ward')) < 6, 'the pieces sit at one level');
  // Placed right or wrong, a card must sound the same until the game has judged it.
  assert.equal(rendered.filter(({ name }) => name === 'cue-tool-contact').length, 1);
}

const seconds = (pcm, rate, from, length) => db(rms(pcm, Math.round(from * rate), Math.round((from + length) * rate)));

/** Checks one recording from the first sound to the last. */
function steady({ pcm, rate }, from, to, quietest, label) {
  const window = .8;
  const levels = [];
  for (let at = from; at + window <= to; at += .2) levels.push([at, seconds(pcm, rate, at, window)]);
  const [at, low] = levels.reduce((min, entry) => entry[1] < min[1] ? entry : min);
  assert(low > quietest, `${label}: the music never drops out (${low.toFixed(1)} dB at ${at.toFixed(1)} s)`);
  return levels;
}
function silentAfter({ pcm, rate }, clock, within, until, label) {
  let last = Math.round(clock * rate);
  const end = Math.min(pcm.length, Math.round(until * rate));
  for (let i = last; i < end; i++) if (Math.abs(pcm[i]) > .0003) last = i;
  const took = last / rate - clock;
  assert(took <= within, `${label}: silent after ${Math.round(took * 1000)} ms`);
  return Math.round(took * 1000);
}

function checkpoint(caseId, mission) {
  const game = new CaseEngine(getGameCase(caseId));
  assert(game.mission.jumpTo(mission));
  return game.checkpoint();
}

async function ward(url) {
  const { page, devices, presses, errors, recording } = await listener();
  const wait = ms => page.waitForTimeout(ms);
  await page.addInitScript(() => localStorage.getItem('cardiosim.preferences.v1')
    ?? localStorage.setItem('cardiosim.preferences.v1', JSON.stringify({ volume: 1, muted: false, reduced: false })));
  await page.goto(`${url}/game.html?case=case-01`);
  await page.locator('.mission-panel .full-primary').click();
  await page.waitForFunction(() => window.tapped);
  await wait(5000);
  await page.locator('[data-tool-id=interview]').click();
  await page.locator('[data-patient-hotspot=head]').click();
  await page.locator('.interview-sheet').waitFor();
  for (const question of [1, 3, 5]) { await page.locator(`[data-question=ask-${question}]`).click(); await wait(700); }
  await page.keyboard.press('Escape');
  await page.keyboard.press('f');
  await page.locator('.chart-modal').waitFor();
  await wait(2500);
  await page.keyboard.press('Escape');
  await wait(1500);
  await page.getByRole('button', { name: 'พักเกม', exact: true }).click();
  await wait(1200);
  await page.getByRole('button', { name: 'กลับไปเล่น' }).click();
  await wait(3500);
  await page.getByRole('button', { name: 'ปิดเสียง', exact: true }).click();
  await wait(1200);
  await page.getByRole('button', { name: 'เปิดเสียง', exact: true }).click();
  await wait(3500);
  assert.equal(devices.length, 1, 'the room opens one audio device');
  assert.equal(onePiece(devices[0].pieces).length, 1, 'one piece, started once, through every sheet, pause and mute');
  let heard = recording(0);
  wav('play-ward', heard.pcm, heard.rate);
  // By the whole name: the Thai for 'sound off' is part of the word for 'sound on'.
  const press = name => presses.filter(entry => entry.name === name).at(-1);
  const pause = press('พักเกม'), mute = press('ปิดเสียง'), back = press('เปิดเสียง');
  // The clock itself stops while paused, so the next thing on the tape is the return.
  steady(heard, 2.5, pause.clock, -46, 'start to pause');
  assert(seconds(heard.pcm, heard.rate, mute.clock - .5, .5) > -46, 'something was playing when it was muted');
  // The clock rests once the fade is over, so the rest of this stretch is what still came out.
  assert(back.clock - mute.clock < .25, 'the device goes to sleep after the fade');
  const muted = silentAfter(heard, mute.clock, .1, back.clock, 'mute');
  assert(db(peakOf(heard.pcm)) < -1, 'the ward does not clip');
  console.log(`ward: one piece, peak ${db(peakOf(heard.pcm)).toFixed(1)} dBFS, silent ${muted} ms after mute`);

  // The turn for the worse, in the second case: worksheet, alarm, assessment.
  const story = async (mission, play) => {
    const save = checkpoint('case-02', mission);
    const first = devices.length;
    await page.goto(`${url}/game.html?case=case-02`);
    await page.evaluate(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)), { key: checkpointKey(save.caseId), save });
    await page.reload();
    await page.locator('.saved-round-resume').click();
    await page.waitForFunction(() => window.tapped);
    await wait(2500);
    const from = await play();
    assert.equal(devices.length, first + 1, `${mission}: one audio device`);
    const tape = recording(first);
    wav(`play-${mission.toLowerCase()}`, tape.pcm, tape.rate);
    assert(db(peakOf(tape.pcm)) < -1, `${mission} does not clip: ${db(peakOf(tape.pcm)).toFixed(1)}`);
    return { tape, from, pieces: onePiece(devices[first].pieces) };
  };
  const clock = () => presses.at(-1).clock;
  const collapse = await story('IO_BALANCE', async () => {
    const { activity, decision } = getGameCase('case-02').missions.find(mission => mission.id === 'IO_BALANCE');
    for (const item of activity.items) {
      await page.locator(`[data-activity-item="${item.id}"]`).click();
      await page.locator(`[data-activity-zone="${item.zoneId}"]`).click();
    }
    for (const [i, amount] of ['1300', '600', '700'].entries()) await page.locator('.activity-card input[type=number]').nth(i).fill(amount);
    for (const i of [0, 1, 3, 4]) await page.locator('.io-care button').nth(i).click();
    await page.locator('.balance-options button').filter({ hasText: 'POSITIVE' }).click();
    assert(decision);
    const confirm = page.getByRole('button', { name: 'ยืนยันคำตอบ', exact: true });
    await confirm.click();
    await wait(600);
    if (await confirm.isVisible().catch(() => false)) await confirm.click();
    await page.getByRole('button', { name: 'ต่อไป' }).click();
    const from = clock();
    await page.locator('.emergency-room').waitFor();
    await wait(9000);
    return from;
  });
  assert.equal(collapse.pieces.length, 1, 'the ward piece itself turns tense, no siren replaces it');
  steady(collapse.tape, collapse.from - 2, collapse.tape.pcm.length / collapse.tape.rate - .3, -46, 'collapse');

  const recovery = await story('EMERGENCY_TREATMENT', async () => {
    const { slots } = getGameCase('case-02').missions.find(mission => mission.id === 'EMERGENCY_TREATMENT').decision;
    for (const [slot, option] of [['response', 'priority-response'], ['equipment', 'defibrillator'], ['team', 'emergency-team'], ['monitor', 'monitor-patient']]) {
      assert(slots?.length);
      await page.locator(`[data-answer-slot="${slot}"]`).click();
      await page.locator(`[data-answer-option="${option}"]`).click();
    }
    await page.getByRole('button', { name: 'ยืนยันคำตอบ' }).click();
    await page.getByRole('button', { name: 'ต่อไป' }).click();
    const from = clock();
    await wait(6000);
    await page.locator('.recovery-plaque').getByRole('button', { name: 'ดูผลภารกิจ', exact: true }).click();
    await page.locator('main[data-mission="CASE_SUMMARY"]').waitFor();
    await wait(7000);
    return from;
  });
  assert.equal(recovery.pieces.length, 2, 'the theme takes over at the result');
  steady(recovery.tape, recovery.from - 2, recovery.tape.pcm.length / recovery.tape.rate - .3, -46, 'recovery and result');
  console.log(`emergency: steady through collapse, recovery and result, peaks ${[collapse, recovery].map(({ tape }) => db(peakOf(tape.pcm)).toFixed(1)).join(' / ')} dBFS`);
  assert.deepEqual(errors, []);
  await page.context().close();
}

/** A player who arrives muted and presses the speaker first hears the theme from that press. */
async function speaker(url) {
  const { page, devices, errors, recording } = await listener();
  await page.addInitScript(() => localStorage.setItem('cardiosim.preferences.v1', JSON.stringify({ volume: .5, muted: true, reduced: false })));
  await page.goto(`${url}/`);
  await page.getByRole('button', { name: 'เปิด/ปรับระดับเสียงเกม' }).click();
  await page.waitForTimeout(300);
  assert.equal(devices.length, 0, 'a muted course opens no audio device');
  await page.getByRole('button', { name: 'เปิดเสียงประกอบเกม' }).click();
  await page.waitForFunction(() => window.tapped);
  await page.waitForTimeout(4000);
  const { pcm, rate } = recording(0);
  assert(seconds(pcm, rate, pcm.length / rate - 1.5, 1.4) > -52, 'the speaker switch alone starts the theme');
  assert.deepEqual(errors, []);
  await page.context().close();
}

async function course(url) {
  const { page, devices, presses, errors, recording } = await listener();
  const wait = ms => page.waitForTimeout(ms);
  await page.goto(`${url}/`);
  await wait(2500);
  assert.equal(devices.length, 0, 'nothing opens the speakers before the first touch');
  await page.locator('.illustrated-cover-start .illustrated-button').click();
  await page.waitForFunction(() => window.tapped);
  await wait(4500);
  assert.equal(devices.length, 1);
  assert(seconds(recording(0).pcm, recording(0).rate, recording(0).pcm.length / recording(0).rate - 2, 1.9) > -46, 'the first touch brings the theme');

  // Into the lessons, then the patient room, then back by the browser's own button.
  await page.evaluate(async () => {
    const session = await import('/src/course/session.ts');
    const round = session.start({ name: 'QA', studentId: `QA-${Math.random()}` });
    round.step = 'cases';
    for (const step of session.path.slice(0, session.path.indexOf('cases'))) round.sent[step] = round.created;
    const answers = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [i + 1, 'กขคง'[i % 4]]));
    Object.assign(round.telemetry, { preTestAnswers: answers, preTestScore: 5 });
    await session.saveRound(round);
    sessionStorage.setItem(session.activeKey, round.id);
  });
  const before = devices.length;
  await page.reload();
  await page.locator('[data-course="cases"]').waitFor();
  await wait(4000);
  await page.locator('[data-course="cases"] h1, [data-course="cases"] h2').first().click();
  await wait(3000);
  const menu = devices.at(-1);
  assert.equal(devices.length, before + 1, 'one device for the page');
  await page.locator('.scenario-cta').first().click();
  await page.waitForURL(/game\.html/);
  await page.locator('.mission-panel .full-primary').waitFor();
  await wait(2500);
  const main = page.locator('.mission-panel .full-primary');
  await main.click();
  await wait(4000);
  assert.equal(devices.length, before + 2, 'the room opens its own single device');
  const room = devices.at(-1);
  assert.equal(onePiece(menu.pieces).length, 1);
  assert.equal(onePiece(room.pieces).length, 1);
  await page.goBack();
  await wait(4000);
  await page.mouse.click(5, 5);
  await wait(3000);
  const last = devices.at(-1);
  const tapes = devices.map((_, i) => recording(i));
  tapes.forEach((tape, i) => {
    wav(`play-course-${i}`, tape.pcm, tape.rate);
    assert(db(peakOf(tape.pcm)) < -1, `page ${i} does not clip`);
  });
  assert.notEqual(last, room, 'the page we return to plays by itself');
  assert.equal(onePiece(last.pieces).length, 1);
  const [{ offset }] = menu.pieces;
  assert(offset > 1, `the next course page carries on where the last one was: ${offset.toFixed(1)} s`);
  console.log(`course: ${devices.length} pages, each with one device and one piece; the theme carried on at ${offset.toFixed(1)} s; ${presses.length} presses`);
  assert.deepEqual(errors, []);
  await page.context().close();
}

try {
  server = await createServer({ cacheDir, server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
  await server.listen();
  const url = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await chromium.launch({ args: ['--disable-webgl', '--autoplay-policy=user-gesture-required'],
    executablePath: process.env.CARDIOSIM_CHROMIUM || process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined });
  if (runs('cues')) await cues(url);
  if (runs('ward')) await ward(url);
  if (runs('course')) { await speaker(url); await course(url); }
} finally {
  await browser?.close();
  await server?.close();
  await rm(cacheDir, { recursive: true, force: true });
}
