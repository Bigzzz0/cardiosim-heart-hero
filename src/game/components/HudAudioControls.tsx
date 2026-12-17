import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { Pause, Play, SlidersHorizontal, Volume2, VolumeX } from 'lucide-react';
import { gameEffectsEnabled, onGameEffectsChange, setGameEffects } from '../systems/gameEffects';
import { audioIssue, onAudioIssue } from '../systems/audioStatus';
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
  const effects = useSyncExternalStore(onGameEffectsChange, gameEffectsEnabled);
  const issue = useSyncExternalStore(onAudioIssue, audioIssue);
  const [notice, setNotice] = useState(false);
  const hint = issue ? {
    unsupported: 'เบราว์เซอร์นี้ไม่รองรับเสียง เล่นต่อแบบปิดเสียงได้',
    blocked: 'เปิดเสียงไม่สำเร็จ กดรูปลำโพงเพื่อลองใหม่',
    track: 'โหลดเสียงพื้นหลังไม่ได้ ลองปิดแล้วเปิดเสียงอีกครั้ง',
  }[issue] : '';
  const master = useRef<HTMLButtonElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const range = useRef<HTMLInputElement>(null);
  const lastAudible = useRef(volume || .2);
  const percent = Math.round(volume * 100) + '%';
  const audible = audioEnabled && volume > 0;
  const audioLabel = audible ? 'ปิดเสียง' : 'เปิดเสียง';
  const pauseLabel = paused ? 'เล่นต่อ' : 'พักเกม';

  useEffect(() => {
    if (!issue) return;
    setNotice(true);
    const hide = window.setTimeout(() => setNotice(false), 5000);
    return () => window.clearTimeout(hide);
  }, [issue]);

  useEffect(() => {
    if (volume > 0) lastAudible.current = volume;
  }, [volume]);

  const toggleMaster = () => {
    // Zero can come from the pause dialog too. Restore an audible level only
    // on an explicit speaker press, never when resuming or loading a scene.
    if (volume === 0) onVolumeChange(lastAudible.current);
    if (!audioEnabled || audible) onToggleAudio();
  };

  useEffect(() => {
    if (!expanded) return;
    range.current?.focus({ preventScroll: true });
    const closeOutside = (event: Event) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (![master, toggle, panel].some(control => control.current?.contains(target))) setExpanded(false);
    };
    document.addEventListener('pointerdown', closeOutside, true);
    document.addEventListener('focusin', closeOutside, true);
    return () => {
      document.removeEventListener('pointerdown', closeOutside, true);
      document.removeEventListener('focusin', closeOutside, true);
    };
  }, [expanded]);

  return <div className="hud-audio-group" role="group" aria-label="เสียงและพักเกม"
    onKeyDown={event => {
      if (!expanded) return;
      // Keep gameplay shortcuts out of audio settings without blocking native
      // Tab navigation, slider arrows, or Space on the effects switch.
      event.stopPropagation();
      if (event.key === 'Escape') {
        event.preventDefault();
        setExpanded(false);
        toggle.current?.focus({ preventScroll: true });
      }
    }}>
    <button ref={master} type="button" onClick={toggleMaster} aria-label={audioLabel} title={hint || audioLabel + ' · ' + percent}
      aria-describedby={hint ? panelId + '-issue' : undefined} disabled={issue === 'unsupported'}>
      {audible ? <Volume2 size={17}/> : <VolumeX size={17}/>}
    </button>
    <span id={panelId + '-issue'} role="status" hidden={!hint || expanded || !notice}
      className="hud-audio-warning">{hint}</span>
    <button ref={toggle} type="button" className="hud-volume-toggle" aria-label="ปรับระดับเสียง" title="ปรับระดับเสียง"
      aria-controls={panelId} aria-expanded={expanded} onClick={() => setExpanded(open => !open)}>
      <SlidersHorizontal size={17}/>
    </button>
    <div ref={panel} id={panelId} className="hud-audio-panel" hidden={!expanded} role="group" aria-label="ตั้งค่าเสียง">
      <div className="hud-audio-heading">
        <span>ระดับเสียง</span>
        <span className="hud-audio-percent" aria-hidden="true">{percent}</span>
      </div>
      <input ref={range} aria-label="ระดับเสียง" aria-valuetext={percent}
        className="hud-audio-range" type="range" min="0" max="1" step=".01" value={volume}
        onChange={event => onVolumeChange(Number(event.currentTarget.value))}/>
      {(hint || !audible) && <p className="hud-audio-tip">{hint || 'กดรูปลำโพงเพื่อเปิดเสียง'}</p>}
      <button type="button" className="hud-effects-switch" role="switch" aria-checked={effects}
        aria-describedby={panelId + '-effects'} onClick={() => setGameEffects(!effects)}>
        เสียงเอฟเฟกต์เกม
        <span aria-hidden="true">{effects ? 'เปิด' : 'ปิด'}</span>
      </button>
      <p id={panelId + '-effects'} className="hud-audio-tip">แยกจากเสียงผู้ป่วยและมอนิเตอร์</p>
    </div>
    <button type="button" onClick={() => { setExpanded(false); onTogglePause(); }} aria-label={pauseLabel} title={pauseLabel}>
      {paused ? <Play size={16}/> : <Pause size={16}/>}
    </button>
  </div>;
}
