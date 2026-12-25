import { courseStageUrl } from '../../backend/session';
import { useId, useLayoutEffect, useRef } from 'react';
import { BedsideVolumeRange } from './BedsideVolumeRange';
import { ArrowLeft, Clock3, Play, Volume2 } from 'lucide-react';
import { GameArt } from './GameArt';

interface PauseDialogProps {
  opener: HTMLButtonElement | null;
  caseLabel: string;
  step: number;
  total: number;
  elapsedLabel: string;
  volume: number;
  onVolumeChange: (volume: number) => void;
  onVolumeCommit: (volume: number) => void;
  onResume: () => void;
}

/** The patient's heart naps in a nurse cap while the game is on hold. */
function NappingHeart() {
  return <GameArt className="pause-art" viewBox="0 0 132 100">{({ pearl, pink }) => <>
    <g className="pause-heart">
      <path d="M62 93Q18 66 18 42Q18 22 38 22Q54 22 62 36Q70 22 86 22Q106 22 106 42Q106 66 62 93Z" fill={pink}/>
      <path d="M28 38Q30 31 38 30" stroke="#fff" strokeWidth="5"/>
      <path d="M41 51Q47 57 53 51M71 51Q77 57 83 51" stroke="#6d1743" strokeWidth="4"/>
      <path d="M57 62Q62 66 67 62" stroke="#6d1743" strokeWidth="3.6"/>
      <path d="M34 61H42M82 61H90" stroke="#ffd3df" strokeWidth="6"/>
      <path d="M40 23Q38 5 62 4T84 23Q62 14 40 23Z" fill={pearl}/>
      <path d="M62 7V16M57.5 11.500H66.500" stroke="#e34576" strokeWidth="3.6"/>
    </g>
    <g className="pause-zzz" stroke="#2f78b8" strokeWidth="4.4">
      <path d="M100 24H110L100 35H110"/><path d="M114 8H122L114 17H122" strokeWidth="3.8"/>
    </g>
  </>}</GameArt>;
}

export function PauseDialog({
  opener, caseLabel, step, total, elapsedLabel, volume, onVolumeChange, onVolumeCommit, onResume,
}: PauseDialogProps) {
  const layer = useRef<HTMLDialogElement>(null);
  const resume = useRef<HTMLButtonElement>(null);
  const title = useId();
  const description = useId();
  const progress = useId();
  const percent = Math.round(volume * 100) + '%';

  useLayoutEffect(() => {
    const dialog = layer.current;
    if (!dialog) return;
    // Top-layer modality isolates the room from pointer, focus and assistive navigation.
    dialog.showModal();
    resume.current?.focus({ preventScroll: true });
    return () => {
      dialog.close();
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [opener]);

  return (
    <dialog ref={layer} className="pause-overlay" aria-labelledby={title} aria-describedby={`${description} ${progress}`}
      onCancel={event => { event.preventDefault(); onResume(); }}
      onKeyDown={event => {
        // Keep practice shortcuts out of the modal. Do not cancel native Escape.
        event.stopPropagation();
        if (event.key !== 'Tab') return;
        const controls = event.currentTarget.querySelectorAll<HTMLElement>('input, button, a[href]');
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (event.shiftKey ? document.activeElement === first : document.activeElement === last) {
          event.preventDefault();
          (event.shiftKey ? last : first)?.focus();
        }
      }}
    >
      <div className="pause-card">
        <h2 className="game-ribbon" id={title}>พักภารกิจชั่วคราว</h2>
        <NappingHeart/>
        <p id={description}>ผู้ป่วยและเวลาในภารกิจหยุดไว้แล้ว</p>
        <div className="pause-progress" id={progress}>
          <span>{caseLabel}</span>
          <span>ขั้น {step}/{total}</span>
          <span><Clock3 size={15} role="img" aria-label="เวลาในภารกิจ" /> {elapsedLabel}</span>
        </div>
        <div className="pause-route" aria-hidden="true"><i style={{ width: `${step / Math.max(1, total) * 100}%` }}/></div>
        <label className="pause-volume">
          <Volume2 size={22} strokeWidth={2.6} aria-hidden="true"/>
          <b>ระดับเสียง</b>
          <BedsideVolumeRange {...{ volume, onVolumeChange, onVolumeCommit }}/>
          <span className="hud-audio-percent" aria-hidden="true">{percent}</span>
        </label>
        <div className="pause-actions">
          <button ref={resume} type="button" className="primary" onClick={onResume}>
            <Play size={20} fill="currentColor" aria-hidden="true" /> กลับไปเล่น
          </button>
          <a className="pause-change-case" href={courseStageUrl('SCENARIO_SELECT')}>
            <ArrowLeft size={18} strokeWidth={3} aria-hidden="true" /> เปลี่ยนเคส
          </a>
        </div>
      </div>
    </dialog>
  );
}
