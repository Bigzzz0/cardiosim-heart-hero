import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { Pause, Play, SlidersHorizontal, Volume2, VolumeX } from 'lucide-react';
import { gameEffectsEnabled, onGameEffectsChange, setGameEffects } from '../systems/gameEffects';
import { audioIssue, onAudioIssue } from '../systems/audioStatus';
import { preferences, setPreference } from '../../course/preferences';
import './HudAudioControls.css';

type Props = {
  audioEnabled: boolean;
  paused: boolean;
  volume: number;
  onToggleAudio: (action?: 'retry') => void;
  onTogglePause: (trigger: HTMLButtonElement) => void;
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
    interrupted: 'เสียงหยุดชั่วคราว กดลำโพงเพื่อฟังต่อ',
    track: 'โหลดเสียงพื้นหลังไม่ได้ ลองปิดแล้วเปิดเสียงอีกครั้ง',
  }[issue] : '';
  const master = useRef<HTMLButtonElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const range = useRef<HTMLInputElement>(null);
  const [previousLevel] = useState(() => preferences().bedsideAudibleVolume);
  const lastAudible = useRef(volume || previousLevel || .2);
  const savedLevel = useRef(previousLevel);
  const rememberLevel = useCallback((next: number) => {
    if (!(next > 0 && next <= 1)) return;
    lastAudible.current = next;
    if (savedLevel.current === next) return;
    savedLevel.current = next;
    setPreference({ bedsideAudibleVolume: next });
  }, []);
  const volumeDrag = useRef<{ pointerId: number } | null>(null);
  const percent = Math.round(volume * 100) + '%';
  const interrupted = issue === 'interrupted';
  const audible = audioEnabled && volume > 0 && !interrupted;
  const audioLabel = interrupted ? 'เปิดเสียงอีกครั้ง' : audible ? 'ปิดเสียง' : 'เปิดเสียง';
  const pauseLabel = paused ? 'เล่นต่อ' : 'พักเกม';

  useEffect(() => {
    if (!issue) return;
    setNotice(true);
    const hide = window.setTimeout(() => setNotice(false), 5000);
    return () => window.clearTimeout(hide);
  }, [issue]);

  useEffect(() => {
    if (!volumeDrag.current) rememberLevel(volume);
  }, [volume, rememberLevel]);

  const toggleMaster = () => {
    if (interrupted) return onToggleAudio('retry');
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
    const commitLevel = () => {
      if (!volumeDrag.current) return;
      volumeDrag.current = null;
      const value = range.current?.valueAsNumber;
      if (value !== undefined) rememberLevel(value);
    };
    const finishDrag = (event: PointerEvent) => {
      const drag = volumeDrag.current;
      if (drag?.pointerId !== event.pointerId) return;
      // Let the browser deliver any final input event before we remember the
      // settled level. The intermediate steps on a drag toward zero aren't
      // the volume the player wanted to return to.
      window.setTimeout(() => {
        if (volumeDrag.current === drag) commitLevel();
      }, 0);
    };
    document.addEventListener('pointerdown', closeOutside, true);
    document.addEventListener('focusin', closeOutside, true);
    window.addEventListener('pointerup', finishDrag, true);
    window.addEventListener('pointercancel', finishDrag, true);
    window.addEventListener('blur', commitLevel);
    return () => {
      document.removeEventListener('pointerdown', closeOutside, true);
      document.removeEventListener('focusin', closeOutside, true);
      window.removeEventListener('pointerup', finishDrag, true);
      window.removeEventListener('pointercancel', finishDrag, true);
      window.removeEventListener('blur', commitLevel);
      commitLevel();
    };
  }, [expanded, rememberLevel]);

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
        onPointerDown={event => {
          if (event.isPrimary && event.button === 0) volumeDrag.current = { pointerId: event.pointerId };
        }}
        onChange={event => onVolumeChange(Number(event.currentTarget.value))}/>
      {(hint || !audible) && <p className="hud-audio-tip">{hint || 'กดรูปลำโพงเพื่อเปิดเสียง'}</p>}
      {interrupted && <button type="button" className="hud-interrupted-mute"
        onClick={() => { onToggleAudio(); setExpanded(false); master.current?.focus({ preventScroll: true }); }}>ปิดเสียง</button>}
      <button type="button" className="hud-effects-switch" role="switch" aria-checked={effects}
        aria-describedby={panelId + '-effects'} onClick={() => setGameEffects(!effects)}>
        เสียงเอฟเฟกต์เกม
        <span aria-hidden="true">{effects ? 'เปิด' : 'ปิด'}</span>
      </button>
      <p id={panelId + '-effects'} className="hud-audio-tip">แยกจากเสียงผู้ป่วยและมอนิเตอร์</p>
    </div>
    <button type="button" onClick={event => { setExpanded(false); onTogglePause(event.currentTarget); }}
      aria-label={pauseLabel} aria-haspopup="dialog" title={pauseLabel}>
      {paused ? <Play size={16}/> : <Pause size={16}/>}
    </button>
  </div>;
}
