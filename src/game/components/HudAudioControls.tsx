import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { Pause, Play, SlidersHorizontal, Volume2, VolumeX } from 'lucide-react';
import { gameEffectsEnabled, onGameEffectsChange, setGameEffects } from '../systems/gameEffects';
import { audioIssue, onAudioIssue } from '../systems/audioStatus';
import { musicEnabled, onMusicChange, setMusicEnabled } from '../../audio/musicChoice';
import { buzz, hapticsSupported } from '../../course/haptics';
import { preferences, setPreference } from '../../course/preferences';
import { BedsideVolumeRange } from './BedsideVolumeRange';
import './HudAudioControls.css';

type Props = {
  audioEnabled: boolean;
  paused: boolean;
  volume: number;
  onToggleAudio: (action?: 'retry') => void;
  onTogglePause: (trigger: HTMLButtonElement) => void;
  onVolumeChange: (volume: number) => void;
  onVolumeCommit: (volume: number) => void;
  recallVolume: number;
};

export function HudAudioControls({ audioEnabled, paused, volume, onToggleAudio, onTogglePause, onVolumeChange, onVolumeCommit, recallVolume }: Props) {
  const [expanded, setExpanded] = useState(false);
  const effects = useSyncExternalStore(onGameEffectsChange, gameEffectsEnabled);
  const music = useSyncExternalStore(onMusicChange, musicEnabled);
  const issue = useSyncExternalStore(onAudioIssue, audioIssue);
  const [haptics, setHaptics] = useState(() => preferences().haptics);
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

  const toggleMaster = () => {
    if (interrupted) return onToggleAudio('retry');
    // Zero can come from the pause dialog too. Restore an audible level only
    // on an explicit speaker press, never when resuming or loading a scene.
    if (volume === 0) onVolumeChange(recallVolume);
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
      // Tab navigation, slider arrows, or Space on the switches.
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
      <BedsideVolumeRange sliderRef={range} className="hud-audio-range" {...{ volume, onVolumeChange, onVolumeCommit }}/>
      {(hint || !audible) && <p className="hud-audio-tip">{hint || 'กดรูปลำโพงเพื่อเปิดเสียง'}</p>}
      {interrupted && <button type="button" className="hud-interrupted-mute"
        onClick={() => { onToggleAudio(); setExpanded(false); master.current?.focus({ preventScroll: true }); }}>ปิดเสียง</button>}
      <div className="hud-audio-switches">
        <button type="button" className="hud-audio-switch" role="switch" aria-checked={music} onClick={() => setMusicEnabled(!music)}>
          เพลงประกอบ
          <span aria-hidden="true">{music ? 'เปิด' : 'ปิด'}</span>
        </button>
        <button type="button" className="hud-audio-switch" role="switch" aria-checked={effects}
          aria-describedby={panelId + '-effects'} onClick={() => setGameEffects(!effects)}>
          เสียงเอฟเฟกต์เกม
          <span aria-hidden="true">{effects ? 'เปิด' : 'ปิด'}</span>
        </button>
        <p id={panelId + '-effects'} className="hud-audio-tip">แยกจากเสียงผู้ป่วยและมอนิเตอร์</p>
        {hapticsSupported() && <button type="button" className="hud-audio-switch" role="switch" aria-checked={haptics}
          onClick={() => { setPreference({ haptics: !haptics }); setHaptics(!haptics); if (!haptics) buzz(30); }}>
          สั่นเมื่อกด
          <span aria-hidden="true">{haptics ? 'เปิด' : 'ปิด'}</span>
        </button>}
      </div>
    </div>
    <button type="button" onClick={event => { setExpanded(false); onTogglePause(event.currentTarget); }}
      aria-label={pauseLabel} aria-haspopup="dialog" title={pauseLabel}>
      {paused ? <Play size={16}/> : <Pause size={16}/>}
    </button>
  </div>;
}
