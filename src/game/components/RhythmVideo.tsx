import React, { createContext, useContext, useEffect, useRef, useState } from 'react';

export type Clip = 'af' | 'st' | 'vt' | 'nsr';
export const Playback = createContext<{paused:boolean; clip?:Clip}>({paused:false});

export function RhythmVideo({ compact = false }: { compact?: boolean }) {
  const {clip, paused} = useContext(Playback);
  const ref = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState<Clip>();
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (paused) node.pause();
    else void node.play().catch(e => { if (e.name !== 'AbortError') setFailed(clip); });
  }, [clip,paused]);
  if (!clip) return null;
  const url = '/assets/bedside-media/' + clip;
  const cls = compact ? 'monitor-trace bedside-trace' : 'rhythm-review';
  return failed === clip
    ? <img className={cls} src={url + '.jpg'} alt="ภาพนิ่งสำรองของคลื่น EKG" />
    : <video key={clip} ref={ref} className={cls} muted playsInline loop controls={!compact}
        aria-label="คลื่น EKG จากสถานการณ์จำลอง" poster={url + '.jpg'} src={url + '.mp4'}
        onError={() => setFailed(clip)} />;
}
