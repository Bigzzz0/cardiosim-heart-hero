import React, { createContext, useContext, useEffect, useRef, useState } from 'react';

export type Clip = 'af' | 'st' | 'vt' | 'nsr';
/** The words printed on each clip, set again as text because a phone shows the clip small. */
export const clipPrint: Record<Clip, { rate: number; lead: string }> = {
  af: { rate: 88, lead: 'II' }, st: { rate: 125, lead: 'II' }, vt: { rate: 168, lead: 'II' }, nsr: { rate: 92, lead: 'II' },
};
export const Playback = createContext<{paused:boolean; clip?:Clip}>({paused:false});

type ReviewTransport = {
  video: React.RefObject<HTMLVideoElement>;
  held: boolean;
  still: boolean;
  onFailure: (node: HTMLVideoElement) => void;
  onMetadata: (node: HTMLVideoElement) => void;
  onFrame: (node: HTMLVideoElement) => void;
  updateTime: (node: HTMLVideoElement) => void;
};

export function RhythmVideo({ compact = false, review }: { compact?: boolean; review?: ReviewTransport }) {
  const {clip, paused} = useContext(Playback);
  const compactVideo = useRef<HTMLVideoElement>(null);
  const ref = review?.video ?? compactVideo;
  const stopped = paused || Boolean(review?.held);
  const [failed, setFailed] = useState<Clip>();
  const reviewStill = review?.still ?? false;
  const onReviewFailure = review?.onFailure;
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (stopped) node.pause();
    if (stopped || reviewStill || !node.paused) return;
    let current = true;
    void node.play().catch(e => {
      if (!current || e.name === 'AbortError') return;
      if (onReviewFailure) onReviewFailure(node);
      else setFailed(clip);
    });
    return () => { current = false; };
  }, [clip,stopped,ref,reviewStill,onReviewFailure]);
  if (!clip) return null;
  const url = '/assets/bedside-media/' + clip;
  const cls = compact ? 'monitor-trace bedside-trace' : 'rhythm-review';
  const poster = <img className={cls} src={url + '.jpg'} alt="ภาพนิ่งสำรองของคลื่น EKG" />;
  if (!review && failed === clip) return poster;
  return <>
    {reviewStill && poster}
    <video key={clip} ref={ref} className={cls} hidden={reviewStill} preload={review ? "auto" : undefined} muted playsInline loop controls={!compact && !review}
      onLoadedMetadata={event => review?.onMetadata(event.currentTarget)}
      onLoadedData={event => review?.onFrame(event.currentTarget)}
      onTimeUpdate={event => review?.updateTime(event.currentTarget)}
      aria-label="คลื่น EKG จากสถานการณ์จำลอง" poster={url + '.jpg'} src={url + '.mp4'}
      onError={event => {
        if (review) review.onFailure(event.currentTarget);
        else setFailed(clip);
      }} />
  </>;
}
