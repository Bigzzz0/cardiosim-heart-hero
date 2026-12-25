import { clamp, type Random } from './random';

export type Disturbance = 'arm' | 'kink' | 'bump';
export type DripOrder = { volume: number; hours: number; rate: number };
export type DripPhase = DripOrder & { /** Half width of the green and gold zones, mL/hr. */ green: number; gold: number; /** Top of the dial. */ dial: number };
export type DripState = {
  time: number;
  phase: number;
  /** How far the roller is open, 0 closed to 1 fully open. */
  clamp: number;
  /** What the dial shows, mL/hr. */
  flow: number;
  /** Fluid left in the drawn bag, 1 full. A lower bag runs slower. */
  level: number;
  squeeze: number;
  hold: number;
  event: { kind: Disturbance; from: number; until: number; strength: number; hit: boolean } | null;
  nextEvent: number;
  lastKind: Disturbance | null;
  /** A disturbance pushed the needle at this time and it has not settled yet. */
  knocked: number | null;
  saves: number;
  /** Seconds since the zone was first reached, and how many of them were green or gold. */
  tracked: number;
  steady: number;
  golden: number;
  reached: boolean;
  done: boolean;
};
export type DripCue = 'phase' | 'done' | 'warn' | 'hit' | 'clear' | 'enter' | 'leave' | 'gold' | 'save' | 'fill';

export const dripLimit = 60;
const openMax = 240;
const greenSeconds = 16;
const goldSeconds = 9;
/** Seconds a drawn bag takes to run low. Fluid drains from both bags at the same speed, only for the game. */
const bagSeconds = 26;
/** Back in the zone this soon after a disturbance is a save, worth a little extra fill. */
const saveSeconds = 2.4;
const saveBonus = .05;

/** Reads "… 100 mL IV drip over 1 hr" out of the Doctor Order, so the target always follows the case. */
export function dripOrders(order: string): DripOrder[] {
  return [...order.matchAll(/([\d,]+) mL IV drip (?:over|in) ([\d.]+) hr/g)].map(([, ml, hr]) => {
    const volume = Number(ml.replace(/,/g, '')), hours = Number(hr);
    return { volume, hours, rate: volume / hours };
  });
}

export function dripPhases(orders: readonly DripOrder[]): DripPhase[] {
  return orders.map(order => ({ ...order, green: Math.max(3.4, order.rate * .1), gold: Math.max(1.3, order.rate * .036), dial: order.rate * 2 }));
}

export const startDrip = (): DripState => ({
  time: 0, phase: 0, clamp: 0, flow: 0, level: 1, squeeze: 1, hold: 0, event: null, nextEvent: 3.6, lastKind: null, knocked: null, saves: 0,
  tracked: 0, steady: 0, golden: 0, reached: false, done: false,
});

export const openFlow = (roller: number) => openMax * clamp(roller) ** 1.7;
/** Roller position that would give this rate with a full bag and nothing in the way. */
export const rollerFor = (rate: number) => clamp((rate / openMax) ** (1 / 1.7));

/** A slow finger turns the wheel finely; a quick swipe rolls it further. Moves can arrive in bunches, so very short gaps count as one 8 ms sample. */
export const rollerTravel = (pixels: number, ms: number) => pixels * .00135 * (1 + Math.min(2.2, Math.max(0, Math.abs(pixels) / Math.max(8, ms) - .15) * 1.5));

export const zoneOf = (flow: number, phase: DripPhase) => {
  const off = Math.abs(flow - phase.rate);
  return off <= phase.gold ? 'gold' : off <= phase.green ? 'green' : flow > phase.rate ? 'fast' : 'slow';
};

export function stepDrip(state: DripState, dt: number, phases: readonly DripPhase[], random: Random, relaxed = false): { state: DripState; cues: DripCue[] } {
  if (state.done || !(dt > 0)) return { state, cues: [] };
  const s = { ...state, event: state.event && { ...state.event } };
  const cues: DripCue[] = [];
  const phase = phases[s.phase];
  s.time += dt;
  const before = zoneOf(s.flow, phase);

  if (!s.event && s.time >= s.nextEvent) {
    const kinds = (['arm', 'kink', 'bump'] as const).filter(kind => kind !== s.lastKind);
    const kind = kinds[Math.floor(random() * kinds.length)];
    const from = s.time + (relaxed ? 1.6 : .85);
    s.event = {
      kind, from, hit: false,
      until: kind === 'kink' ? Infinity : kind === 'arm' ? from + (relaxed ? 5 : 3.1) : from + .5,
      strength: kind === 'arm' ? (random() < .5 ? .62 : 1.5) : kind === 'bump' ? (random() < .5 ? -1 : 1) * (.11 + .05 * random()) : .1,
    };
    cues.push('warn');
  }
  const event = s.event;
  if (event && !event.hit && s.time >= event.from) {
    event.hit = true;
    // The roller is far more sensitive when it is nearly closed, so a knock there is smaller.
    if (event.kind === 'bump') s.clamp = clamp(s.clamp * (1 + event.strength));
    s.knocked = s.time;
    cues.push('hit');
  }
  if (event && s.time >= event.until) {
    if (event.kind === 'arm') s.knocked = s.time;
    endEvent(s, random, relaxed);
    cues.push('clear');
  }

  s.level = Math.max(.12, s.level - dt / (relaxed ? bagSeconds * 3 : bagSeconds));
  const head = .58 + .42 * s.level;
  const pinch = s.event?.hit && s.event.kind !== 'bump' ? s.event.strength : 1;
  s.squeeze += (pinch - s.squeeze) * Math.min(1, dt / .2);
  s.flow += (openFlow(s.clamp) * head * s.squeeze - s.flow) * Math.min(1, dt / .24);

  const zone = zoneOf(s.flow, phase);
  const inside = zone === 'green' || zone === 'gold';
  if (inside && !s.reached) s.reached = true;
  if (inside && before !== 'green' && before !== 'gold') cues.push('enter');
  if (zone === 'gold' && before !== 'gold') cues.push('gold');
  if (!inside && (before === 'green' || before === 'gold')) cues.push('leave');
  if (s.reached) {
    s.tracked += dt;
    if (inside) s.steady += dt;
    if (zone === 'gold') s.golden += dt;
  }
  const tenth = Math.floor(s.hold * 10);
  if (inside) s.hold += dt / (zone === 'gold' ? goldSeconds : greenSeconds);
  else if (s.reached) s.hold -= dt * (s.flow > phase.rate * 1.6 ? .09 : .035);
  if (s.knocked !== null && !(s.event?.hit && s.event.kind === 'kink')) {
    const since = s.time - s.knocked;
    // The needle takes a moment to swing out, so an early look is not a save yet.
    if (since > saveSeconds) s.knocked = null;
    else if (since > .5 && inside) {
      s.knocked = null;
      s.saves += 1;
      s.hold += saveBonus;
      cues.push('save');
    }
  }
  s.hold = clamp(s.hold);
  if (Math.floor(s.hold * 10) > tenth) cues.push('fill');
  if (s.hold >= 1) {
    if (s.phase + 1 < phases.length) {
      s.phase += 1;
      s.hold = 0;
      s.reached = false;
      s.knocked = null;
      s.level = 1;
      cues.push('phase');
    } else {
      s.done = true;
      cues.push('done');
    }
  }
  return { state: s, cues };
}

function endEvent(s: DripState, random: Random, relaxed: boolean) {
  s.lastKind = s.event?.kind ?? s.lastKind;
  s.event = null;
  // The second bag gives less rest between disturbances.
  s.nextEvent = s.time + (relaxed ? 5 : s.phase ? 1.6 : 2.6) + random() * 1.5;
}

/** One tap straightens the tube. */
export function straighten(state: DripState, random: Random, relaxed = false): DripState {
  if (state.event?.kind !== 'kink' || !state.event.hit) return state;
  const s = { ...state, knocked: state.time };
  endEvent(s, random, relaxed);
  return s;
}

/** One bag is worth the first star and both bags the second. Quick hands win the third; the relaxed way has no clock, so there it is steadiness. */
export function dripPoints(s: DripState, phaseCount: number, relaxed = false) {
  if (!s.done) {
    const bags = s.phase + s.hold;
    return Math.round(45 * Math.min(1, bags) + 19 * Math.max(0, bags - 1) / Math.max(1, phaseCount - 1));
  }
  const skill = relaxed ? (s.steady / Math.max(.1, s.tracked) - .35) / .4 : 1 - (s.time - 30) / 22;
  return Math.round(65 + 35 * clamp(skill));
}
