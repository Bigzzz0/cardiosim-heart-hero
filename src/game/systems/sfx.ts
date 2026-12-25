import type { AudioCue, CueOptions } from './AudioSystem';

type Player = { cue(kind: AudioCue, options?: CueOptions): void };
let player: Player | null = null;

/** The room owns the only audio system. Panels play through here without passing it down as a prop. */
export function connectCues(next: Player) {
  player = next;
  return () => { if (player === next) player = null; };
}

export function playCue(kind: AudioCue, options?: CueOptions) { player?.cue(kind, options); }
export const cuesConnected = () => player !== null;
