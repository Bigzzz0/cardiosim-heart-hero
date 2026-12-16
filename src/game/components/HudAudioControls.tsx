import { useEffect, useId, useRef, useState } from 'react';
import { Pause, Play, SlidersHorizontal, Volume2, VolumeX } from 'lucide-react';
import './HudAudioControls.css';

type Props = {
  audioEnabled: boolean;
  paused: boolean;
  volume: number;
  onToggleAudio: () => void;
  onTogglePause: () => void;
  onVolumeChange: (volume: number) => void;
};

export function HudAudioControls({ audioEnabled, paused, volume, onToggleAudio, onTogglePause, onVolumeChange }: Props) {
  const [expanded, setExpanded] = useState(false);
  const group = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const volumeId = useId();
  const audioLabel = audioEnabled ? 'ปิดเสียง' : 'เปิดเสียง';
  const pauseLabel = paused ? 'เล่นต่อ' : 'พักเกม';

  useEffect(() => {
    if (!expanded) return;
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !group.current?.contains(event.target)) setExpanded(false);
    };
    document.addEventListener('pointerdown', closeOutside, true);
    return () => document.removeEventListener('pointerdown', closeOutside, true);
  }, [expanded]);

  return <div className="hud-audio-group" role="group" aria-label="เสียงและพักเกม" ref={group}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setExpanded(false); }}
    onKeyDown={event => {
      if (event.key === 'Escape' && expanded) {
        event.preventDefault();
        event.stopPropagation();
        setExpanded(false);
        toggle.current?.focus();
      }
    }}>
    <button type="button" onClick={onToggleAudio} aria-label={audioLabel} title={audioLabel}>
      {audioEnabled ? <Volume2 size={17}/> : <VolumeX size={17}/>}
    </button>
    <button ref={toggle} type="button" className="hud-volume-toggle" aria-label="ปรับระดับเสียง" title="ปรับระดับเสียง"
      aria-controls={volumeId} aria-expanded={expanded} onClick={() => setExpanded(open => !open)}>
      <SlidersHorizontal size={17}/>
    </button>
    <input id={volumeId} hidden={!expanded} aria-label="ระดับเสียง" aria-valuetext={Math.round(volume * 100) + '%'}
      className="hud-audio-range" type="range" min="0" max="1" step=".01" value={volume}
      onChange={event => onVolumeChange(Number(event.currentTarget.value))}/>
    <button type="button" onClick={onTogglePause} aria-label={pauseLabel} title={pauseLabel}>
      {paused ? <Play size={16}/> : <Pause size={16}/>}
    </button>
  </div>;
}
