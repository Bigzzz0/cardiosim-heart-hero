import { useContext, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { reducedMotion } from '../../course/preferences';
import { Playback } from './RhythmVideo';

/** The heart and its line, drawn at the head of every ECG step. */
export function HeartLineArt() {
  return <svg className="heart-line-art" viewBox="0 0 48 44" aria-hidden="true">
    <path d="M24 41C4 28 1 18 5 10 9 1 20 2 24 11 28 2 39 1 43 10 47 18 44 28 24 41Z" fill="#ff6fa9" stroke="#fff" strokeWidth="3" strokeLinejoin="round"/>
    <path d="M9 14c1-4 4-6 7-6" fill="none" stroke="#ffd3e5" strokeWidth="3" strokeLinecap="round"/>
    <path className="heart-line" pathLength={1} d="M5 24h9l4-8 6 17 5-14 3 5h11" fill="none" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>;
}

type BandProps = { title: string; done: number; total: number; complete?: boolean; children?: ReactNode };
/** Title band: what this step is, and how far along it is. */
export function EcgBand({ title, done, total, complete, children }: BandProps) {
  return <div className="ecg-band" data-complete={complete || undefined}>
    <HeartLineArt/>
    <h2>{title}</h2>
    <span className="ecg-band-count" key={done}><b>{done}</b>/{total}</span>
    {children ?? <span className="ecg-band-pips" aria-hidden="true">{Array.from({ length: total }, (_, index) => <i key={index} data-done={index < done || undefined}/>)}</span>}
  </div>;
}

/**
 * The room monitor's own clip draws one more stretch for each lead on the chest.
 * It counts leads only, so it never says whether one is in the right place.
 */
export function LiveTrace({ placed, total, running }: { placed: number; total: number; running: boolean }) {
  const { clip, paused } = useContext(Playback);
  const video = useRef<HTMLVideoElement>(null);
  const [length, setLength] = useState(0);
  const [still, setStill] = useState(false);
  const share = placed / total;

  useEffect(() => {
    const node = video.current;
    if (!node || !length) return;
    // Stop just short of the end, where the clip would start over.
    const until = running ? Infinity : Math.min(length - .1, length * share);
    if (paused) { node.pause(); return; }
    if (reducedMotion() || node.currentTime > until) node.currentTime = Math.min(until, length - .1);
    if (reducedMotion() || node.currentTime >= until) { node.pause(); return; }
    node.playbackRate = running ? 1 : 2.4;
    let frame = 0;
    const watch = () => {
      if (node.currentTime >= until) { node.pause(); return; }
      frame = requestAnimationFrame(watch);
    };
    void node.play().catch(() => undefined);
    if (!running) frame = requestAnimationFrame(watch);
    return () => cancelAnimationFrame(frame);
  }, [share, running, paused, length]);

  if (!clip) return null;
  const url = `/assets/bedside-media/${clip}`;
  return <div className="ecg-live" data-asleep={!placed || undefined} style={{ '--share': share } as CSSProperties} aria-hidden="true">
    {still ? <img src={`${url}.jpg`} alt=""/>
      : <video key={clip} ref={video} src={`${url}.mp4`} muted playsInline loop={running} preload="auto"
          onLoadedMetadata={event => setLength(event.currentTarget.duration || 0)} onError={() => setStill(true)}/>}
    {!placed && <span>ติดสายแล้วคลื่นหัวใจจะค่อยๆ ขึ้น</span>}
  </div>;
}
