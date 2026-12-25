import assert from 'node:assert/strict';
import test from 'node:test';
import { bonusStarsFor, awardBonusStars, openBonusStars } from '../bonusStars';
import { caseRegistry, getGameCase } from '../cases';
import { beatPoints, beatSources, dealStrips, judge, missedBy, spread, windows, type Strip, type Tap } from '../minigames/beatRules';
import { nextStar, stageMiniGame, starsForPoints } from '../minigames/catalog';
import { dripLimit, dripOrders, dripPhases, dripPoints, rollerFor, startDrip, stepDrip, straighten, zoneOf, type DripState } from '../minigames/dripRules';
import { seeded } from '../minigames/random';
import { dealTurns, dueCard, flickLetter, letters, triageCards, triageMax, turnPoints } from '../minigames/triageRules';

const seeds = Array.from({ length: 40 }, (_, i) => i + 1);
const mission = (caseId: string, id: string) => getGameCase(caseId).missions.find(item => item.id === id)!;
const order = mission('case-02', 'EMERGENCY_TREATMENT').decision!.rows!.find(row => row.label.startsWith('Doctor Order'))!.value;
const phases = dripPhases(dripOrders(order));

test('one star, two stars and three stars light at 45, 65 and 85 points', () => {
  assert.deepEqual([0, 44, 45, 64, 65, 84, 85, 100].map(starsForPoints), [0, 0, 1, 1, 2, 2, 3, 3]);
  assert.deepEqual(nextStar(62), { star: 2, missing: 3 });
  assert.equal(nextStar(85), null);
});

test('each stage invites only the mini-game that trains its skill', () => {
  const invited = caseRegistry.map(item => item.missions.flatMap(entry => stageMiniGame(entry) ?? []));
  assert.deepEqual(invited.map(ids => [...ids].sort()), [['beat', 'triage'], ['beat', 'drip', 'triage']]);
});

test('a retried stage keeps the same bonus star book as its round', () => {
  const store = new Map<string, string>();
  const before = globalThis.localStorage;
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => { store.set(key, value); } } });
  try {
    openBonusStars('round-1');
    assert.equal(awardBonusStars('mini:drip', 2), 2);
    assert.equal(awardBonusStars('mini:drip', 1), 0, 'a worse round never lowers the best');
    openBonusStars('round-1:retry:3');
    assert.equal(bonusStarsFor('mini:drip'), 2);
    openBonusStars('round-2');
    assert.equal(bonusStarsFor('mini:drip'), 0);
  } finally {
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: before });
  }
});

test('the drip targets are the two infusions of the case 2 Doctor Order', () => {
  assert.deepEqual(phases.map(phase => [phase.volume, phase.hours]), [[100, 1], [500, 24]]);
  assert.equal(phases[0].rate, 100);
  assert.equal(phases[1].rate.toFixed(2), '20.83');
  for (const phase of phases) assert.ok(phase.gold < phase.green && phase.rate + phase.green < phase.dial);
});

/** A player who looks at the dial every `look` seconds, turns part of the way there, and frees a kink after `react`. */
function drip(seed: number, { look, part, react }: { look: number; part: number; react: number }, relaxed = false) {
  const random = seeded(seed);
  let s = startDrip(), next = 0, want = 0, bent = 0;
  while (!s.done && s.time < (relaxed ? 200 : dripLimit)) {
    s = stepDrip(s, 1 / 60, phases, random, relaxed).state;
    if (s.event?.kind === 'kink' && s.event.hit && (bent += 1 / 60) > react) { s = straighten(s, random, relaxed); bent = 0; }
    if (s.time > next) {
      next = s.time + look;
      want = Math.min(1, Math.max(.06, s.clamp) * (phases[s.phase].rate / Math.max(4, s.flow)) ** (part / 1.7));
    }
    s = { ...s, clamp: s.clamp + Math.min(.01, Math.max(-.01, want - s.clamp)) };
  }
  return s;
}

test('steady hands fill both bags for three stars, slow hands still earn one', () => {
  for (const seed of seeds.slice(0, 12)) {
    const good = drip(seed, { look: .2, part: .75, react: .6 });
    assert.ok(good.done && starsForPoints(dripPoints(good, 2)) === 3, `seed ${seed}: ${dripPoints(good, 2)}`);
    const slow = dripPoints(drip(seed, { look: .5, part: .5, react: 1.6 }), 2);
    assert.ok(starsForPoints(slow) >= 1, `seed ${seed}: ${slow}`);
    assert.ok(starsForPoints(dripPoints(drip(seed, { look: .5, part: .5, react: 1.6 }, true), 2, true)) >= 2, `relaxed ${seed}`);
  }
});

test('leaving the roller alone or wide open never earns more than one star', () => {
  for (const seed of seeds.slice(0, 12)) for (const roller of [0, rollerFor(phases[0].rate), 1]) {
    const random = seeded(seed);
    let s: DripState = { ...startDrip(), clamp: roller };
    while (!s.done && s.time < dripLimit) s = stepDrip(s, 1 / 60, phases, random).state;
    assert.ok(starsForPoints(dripPoints(s, 2)) <= 1, `seed ${seed} roller ${roller}: ${dripPoints(s, 2)}`);
  }
});

test('a bent tube stays bent until it is tapped, and a stopped clock changes nothing', () => {
  const s: DripState = { ...startDrip(), clamp: rollerFor(100), flow: 100, time: 10, nextEvent: 99, event: { kind: 'kink', from: 9, until: Infinity, strength: .1, hit: true } };
  let bent = s;
  for (let i = 0; i < 300; i += 1) bent = stepDrip(bent, 1 / 60, phases, seeded(1)).state;
  assert.equal(bent.event?.kind, 'kink');
  assert.equal(zoneOf(bent.flow, phases[0]), 'slow');
  assert.equal(straighten(bent, seeded(1)).event, null);
  assert.equal(stepDrip(bent, 0, phases, seeded(1)).state, bent);
});

test('every heart rate on the strips is one the two cases already show', () => {
  const [first, second] = caseRegistry;
  const rate = (item: typeof first, id?: string) => id ? item.missions.find(entry => entry.id === id)?.onEnter?.vitals?.hr : item.initialVitals.hr;
  assert.equal(beatSources.handover.bpm, rate(first));
  assert.equal(beatSources.urgent.bpm, rate(first, 'EMERGENCY_TRANSITION') ?? rate(first, 'ABC_ASSESSMENT'));
  assert.equal(beatSources.calm.bpm, rate(first, 'PATIENT_STABILIZED'));
  assert.equal(beatSources.rvr.bpm, rate(second));
  assert.equal(beatSources.af.bpm, rate(second, 'PATIENT_STABILIZED'));
});

test('three strips always hold both rhythms, and the difference can be seen', () => {
  for (const relaxed of [false, true]) for (const seed of seeds) {
    const strips = dealStrips(seeded(seed), relaxed);
    assert.equal(new Set(strips.map(strip => strip.source.regular)).size, 2);
    for (const strip of strips) {
      const { gaps, longest, shortest } = spread(strip);
      const mean = gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length;
      assert.ok(Math.abs(60 / mean - strip.source.bpm) < strip.source.bpm * .12, `${strip.source.id} runs at ${60 / mean}`);
      if (strip.source.regular) assert.ok(longest - shortest < 1e-9);
      else assert.ok(longest / shortest > 1.3, `${strip.source.id} ${longest / shortest}`);
    }
  }
});

test('taps on the peaks score, tapping wildly or not at all does not', () => {
  const play = (strip: Strip, times: readonly number[]) => {
    let taps: Tap[] = [];
    for (const at of times) taps = [...taps, ...missedBy(strip, taps, at), judge(strip, taps, at)];
    return [...taps, ...missedBy(strip, taps, Infinity)];
  };
  for (const seed of seeds) {
    const strips = dealStrips(seeded(seed));
    const exact = strips.map(strip => ({ strip, taps: play(strip, strip.peaks), answer: strip.source.regular }));
    assert.equal(beatPoints(exact), 100);
    const close = strips.map(strip => ({ strip, taps: play(strip, strip.peaks.map(peak => peak + windows.good - .01)), answer: strip.source.regular }));
    assert.equal(starsForPoints(beatPoints(close)), 2);
    const idle = strips.map(strip => ({ strip, taps: play(strip, []), answer: true }));
    assert.equal(starsForPoints(beatPoints(idle)), 0);
    const wild = strips.map(strip => ({ strip, taps: play(strip, Array.from({ length: Math.floor(strip.end / .13) }, (_, i) => i * .13)), answer: true }));
    assert.ok(starsForPoints(beatPoints(wild)) <= 1, `seed ${seed}: ${beatPoints(wild)}`);
  }
});

test('every triage card is worded in the case data under the same letter', () => {
  const text = JSON.stringify(caseRegistry);
  const guide = mission('case-01', 'ABC_ASSESSMENT').hint;
  for (const card of triageCards) {
    const [, place] = card.text.match(/^จุดตรวจ: (.+)$/) ?? [];
    if (place) assert.ok(guide.includes(`${card.letter} → ${place}`), card.text);
    else assert.ok(text.includes(card.text), `${card.text} is not in the case data`);
  }
});

test('a triage round is worth 100, speeds up and always has one first letter', () => {
  assert.equal(triageMax, 100);
  for (const seed of seeds) {
    const turns = dealTurns(seeded(seed));
    assert.deepEqual(turns.map(turn => turn.kind).join(' '), [...Array(7).fill('sort'), ...Array(5).fill('duel'), ...Array(3).fill('trio')].join(' '));
    turns.forEach((turn, i) => {
      assert.equal(new Set(turn.cards.map(card => card.letter)).size, turn.cards.length);
      assert.equal(dueCard(turn).letter, [...turn.cards.map(card => card.letter)].sort()[0]);
      if (i && turns[i - 1].kind === turn.kind) assert.ok(turn.limit < turns[i - 1].limit);
    });
    const last = turns[14];
    const taken: string[] = [];
    for (const letter of letters) { const due = dueCard(last, taken); assert.equal(due.letter, letter); taken.push(due.id); }
  }
  const [turn] = dealTurns(seeded(1));
  assert.equal(turnPoints(turn, true, 0), turn.worth);
  assert.ok(turnPoints(turn, true, turn.limit) < turn.worth);
  assert.equal(turnPoints(turn, true, 60, true), turn.worth);
  assert.equal(turnPoints(turn, false, 0), 0);
});

test('a flick needs a clear direction, and up is never an answer', () => {
  assert.equal(flickLetter(-80, 10, 1), 'A');
  assert.equal(flickLetter(5, 80, 1), 'B');
  assert.equal(flickLetter(80, 30, 1), 'C');
  assert.equal(flickLetter(0, -80, 1), null);
  assert.equal(flickLetter(12, 8, 1), null);
  assert.equal(flickLetter(-40, 0, .1), null, 'a slow short drag is a change of mind');
});
