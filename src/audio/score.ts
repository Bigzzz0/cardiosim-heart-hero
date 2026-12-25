/**
 * What plays where. One piece carries the course, one carries the ward, and a
 * screen only changes how open, how loud and how tense the same piece sounds.
 * Levels were set by measuring the files: see scripts/measure-sound.mjs.
 */
export type TrackId = 'theme' | 'ward';
export type Mood = 'title' | 'study' | 'quiz' | 'triumph' | 'ward' | 'urgent' | 'crisis' | 'relief';
export type LayerId = 'tension' | 'pulse' | 'warmth';

export interface Key { /** MIDI note of the home tone. */ root: number; minor?: boolean }

interface Track {
  src: string;
  /** Brings a loud and a quiet recording to the same loudness. */
  gain: number;
  bpm: number;
  /** Whole beats before the piece starts again, so the seam falls on a downbeat. */
  beats: number;
  /** Passages mixed louder than the rest: from beat, to beat, gain. */
  ride?: readonly (readonly [number, number, number])[];
  key: Key;
}

export const tracks: Record<TrackId, Track> = {
  // "Fancy Pop" (Track 1 loop) by 蒲鉾さちこ via OpenTracks / DOVA-SYNDROME
  theme: { src: '/assets/audio/fancy-pop.mp3', gain: 1.5, bpm: 96 * 60 / 72.5, beats: 96, key: { root: 68 } },
  // The drums enter after 8 bars and leave after 40; without this the room jumps by 4 dB twice a round.
  ward: { src: '/assets/bedside-media/room.mp3', gain: .5, bpm: 110, beats: 192, ride: [[32, 160, .62]], key: { root: 72 } },
};

interface Scene { track: TrackId; level: number; /** Low-pass in Hz. */ tone: number; layer?: LayerId; minor?: boolean;
  /** Seconds into the piece when this screen starts it afresh. */
  start?: number }

export const moods: Record<Mood, Scene> = {
  title: { track: 'theme', level: 1, tone: 18000 },
  study: { track: 'theme', level: .5, tone: 2600 },
  quiz: { track: 'theme', level: .32, tone: 1500 },
  // Skips the soft opening: the full tune comes in with the confetti, on the first beat of bar 17.
  triumph: { track: 'theme', level: 1.05, tone: 18000, start: 64 * 72.5 / 96 },
  ward: { track: 'ward', level: 1, tone: 6500 },
  // The alarm is on but there is a drawing to read: keep the heat, drop the thumps.
  // Dark enough that the ward's own bright chords leave room for the minor ones above.
  urgent: { track: 'ward', level: .45, tone: 260, layer: 'pulse', minor: true },
  crisis: { track: 'ward', level: .3, tone: 220, layer: 'tension', minor: true },
  relief: { track: 'ward', level: .5, tone: 1500, layer: 'warmth' },
};

/** A chart or a lab sheet lies over the room: the music steps back, it does not stop. */
export const behindSheet = { level: .5, tone: 900 };

const major = [0, 2, 4, 7, 9], minor = [0, 3, 5, 7, 10];
export const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
/** Five-note scale of the piece that is playing, so an effect never sounds out of tune with it. */
export function scaleNote({ root, minor: dark }: Key, degree: number) {
  const step = Math.round(degree);
  const octave = Math.floor(step / 5);
  return hz(root + 12 * octave + (dark ? minor : major)[step - octave * 5]);
}
export const keyOf = (mood: Mood): Key => ({ root: tracks[moods[mood].track].key.root, minor: moods[mood].minor });

/** Seconds into the loop for a playhead that may have run past its end. */
export function loopPosition(id: TrackId, seconds: number) {
  const { beats, bpm } = tracks[id];
  const length = beats * 60 / bpm;
  return Number.isFinite(seconds) && seconds > 0 ? seconds % length : 0;
}
