import type { TrackId } from './score';

/**
 * The course and the patient room are two web pages. The piece that was playing
 * leaves a note here, so the next page picks up at the same bar instead of
 * starting the song again.
 */
const key = 'cardiosim.playhead.v1';
const fresh = 5 * 60_000;

export function savePlayhead(place: { id: TrackId; seconds: number } | null) {
  try {
    if (place) sessionStorage.setItem(key, JSON.stringify({ ...place, at: Date.now() }));
    else sessionStorage.removeItem(key);
  } catch { /* The next page simply starts from the first bar. */ }
}

export function readPlayhead(): { id: TrackId; seconds: number } | null {
  try {
    const { id, seconds, at } = JSON.parse(sessionStorage.getItem(key) ?? 'null') ?? {};
    return (id === 'theme' || id === 'ward') && Number.isFinite(seconds) && seconds >= 0 && Date.now() - at < fresh && Date.now() >= at
      ? { id, seconds } : null;
  } catch { return null; }
}
