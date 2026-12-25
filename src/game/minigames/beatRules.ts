import { clamp, type Random } from './random';

/** Heart rates and rhythms already shown in the two cases. `label` avoids naming a rhythm the learner still has to answer. */
export type BeatSource = { id: string; bpm: number; regular: boolean; label: string };
export const beatSources = {
  calm: { id: 'calm', bpm: 92, regular: true, label: 'เคส 1 หลังดูแล · HR 92' },
  handover: { id: 'handover', bpm: 108, regular: true, label: 'เคส 1 แรกรับ · HR 108' },
  urgent: { id: 'urgent', bpm: 125, regular: true, label: 'เคส 1 ช่วงฉุกเฉิน · HR 125' },
  af: { id: 'af', bpm: 88, regular: false, label: 'เคส 2 หลังดูแล · AF · HR 88' },
  rvr: { id: 'rvr', bpm: 144, regular: false, label: 'เคส 2 แรกรับ · AF with RVR · HR 144' },
} as const satisfies Record<string, BeatSource>;

export type Strip = { source: BeatSource; /** Seconds at which each R peak reaches the line. */ peaks: number[]; end: number; /** Pixels the paper moves per second. */ speed: number; wander: number };
export type Verdict = 'perfect' | 'good' | 'miss';
export type Tap = { at: number; verdict: Verdict | 'extra'; peak?: number };

export const windows = { perfect: .075, good: .15 };
/** The still strip is judged by distance, so these are wide enough for a finger. */
export const relaxedWindows = { perfect: .12, good: .22 };
const leadIn = 1.5;
const relaxedBeats = 8;
const seconds = 6.6;
const answerPoints = [12, 12, 16];
const tapPoints = 20;

export function dealStrips(random: Random, relaxed = false): Strip[] {
  const first: BeatSource = random() < .5 ? beatSources.calm : beatSources.af;
  let second: BeatSource = random() < .5 ? beatSources.handover : beatSources.af;
  if (second === first) second = beatSources.handover;
  // Three strips always hold both kinds, so guessing one answer never wins.
  const third: BeatSource = first.regular && second.regular ? beatSources.rvr
    : random() < .5 ? beatSources.rvr : beatSources.urgent;
  return [first, second, third].map((source, i) => makeStrip(source, i, random, relaxed));
}

export function makeStrip(source: BeatSource, round: number, random: Random, relaxed = false): Strip {
  const mean = 60 / source.bpm;
  const count = relaxed ? relaxedBeats : Math.round(seconds / mean);
  let gaps: number[];
  if (source.regular) gaps = Array.from({ length: count - 1 }, () => mean);
  else {
    const raw: number[] = [];
    while (raw.length < count - 1) {
      const next = .6 + random() * .95;
      // Neighbours always differ enough to be seen, never two alike in a row.
      if (raw.length && Math.abs(next - raw[raw.length - 1]) < .2) continue;
      raw.push(next);
    }
    const average = raw.reduce((sum, value) => sum + value, 0) / raw.length;
    gaps = raw.map(value => Math.max(.3, value / average * mean));
  }
  const peaks = [relaxed ? .5 : leadIn];
  for (const gap of gaps) peaks.push(peaks[peaks.length - 1] + gap);
  return { source, peaks, end: peaks[peaks.length - 1] + .55, speed: [230, 265, 300][round] ?? 300, wander: [0, .05, .13][round] ?? .13 };
}

/** The nearest unanswered peak inside the window, if any. */
export function judge(strip: Strip, taps: readonly Tap[], at: number, limits = windows): Tap {
  const answered = new Set(taps.map(tap => tap.peak));
  let best = -1;
  strip.peaks.forEach((peak, i) => {
    if (!answered.has(i) && Math.abs(peak - at) <= limits.good && (best < 0 || Math.abs(peak - at) < Math.abs(strip.peaks[best] - at))) best = i;
  });
  if (best < 0) return { at, verdict: 'extra' };
  return { at, peak: best, verdict: Math.abs(strip.peaks[best] - at) <= limits.perfect ? 'perfect' : 'good' };
}

/** Peaks that went past the line without a tap. */
export function missedBy(strip: Strip, taps: readonly Tap[], now: number, limits = windows): Tap[] {
  const answered = new Set(taps.map(tap => tap.peak));
  return strip.peaks.flatMap((peak, i) => !answered.has(i) && now > peak + limits.good ? [{ at: now, peak: i, verdict: 'miss' as const }] : []);
}

export function tapShare(strip: Strip, taps: readonly Tap[]) {
  const worth = { perfect: 1, good: .68, miss: 0, extra: -.4 };
  return clamp(taps.reduce((sum, tap) => sum + worth[tap.verdict], 0) / strip.peaks.length);
}

export type RoundResult = { strip: Strip; taps: Tap[]; answer: boolean | null };
export function beatPoints(rounds: readonly RoundResult[]) {
  return Math.round(rounds.reduce((sum, { strip, taps, answer }, i) =>
    sum + tapPoints * tapShare(strip, taps) + (answer === strip.source.regular ? answerPoints[i] ?? 0 : 0), 0));
}

/** Drawn height of the schematic trace at `t` seconds: a sharp QRS and a soft T, nothing to diagnose. 1 is the R peak. */
export function traceAt(strip: Strip, t: number) {
  let y = strip.wander * (Math.sin(t * 1.9) + .55 * Math.sin(t * 5.3 + 1));
  const bump = (offset: number, width: number, height: number) => height * Math.exp(-((offset / width) ** 2));
  for (let i = 0; i < strip.peaks.length; i += 1) {
    const d = t - strip.peaks[i];
    if (d < -.2 || d > .5) continue;
    const gap = (strip.peaks[i + 1] ?? strip.peaks[i] + 60 / strip.source.bpm) - strip.peaks[i];
    y += bump(d, .014, 1) + bump(d + .036, .012, -.1) + bump(d - .036, .014, -.24) + bump(d - Math.min(.22, gap * .5), .045, .17);
  }
  return y;
}

/** Longest and shortest R to R distance of a strip, for the reveal. */
export function spread(strip: Strip) {
  const gaps = strip.peaks.slice(1).map((peak, i) => peak - strip.peaks[i]);
  return { gaps, longest: Math.max(...gaps), shortest: Math.min(...gaps) };
}
