import { useEffect, useRef, type RefObject } from 'react';

type Props = {
  volume: number;
  onVolumeChange: (volume: number) => void;
  onVolumeCommit: (volume: number) => void;
  sliderRef?: RefObject<HTMLInputElement>;
  className?: string;
};

export function BedsideVolumeRange({ volume, onVolumeChange, onVolumeCommit, sliderRef, className }: Props) {
  const ownRef = useRef<HTMLInputElement>(null);
  const ref = sliderRef ?? ownRef;
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    // Native change is the settled slider gesture (or a single keyboard step).
    // React's range onChange also includes all the intermediate input samples.
    const commit = () => onVolumeCommit(node.valueAsNumber);
    node.addEventListener('change', commit);
    return () => node.removeEventListener('change', commit);
  }, [ref, onVolumeCommit]);
  return <input ref={ref} className={className} type="range" min="0" max="1" step=".01"
    aria-label="ระดับเสียง" aria-valuetext={Math.round(volume * 100) + '%'} value={volume}
    onChange={event => onVolumeChange(event.currentTarget.valueAsNumber)}/>;
}
