import { useId, useLayoutEffect, useRef } from 'react';
import { BedsideVolumeRange } from './BedsideVolumeRange';
import { ArrowLeft, Clock3, Pause, Play } from 'lucide-react';
import { courseStageUrl } from '../../backend/session';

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
        <div className="pause-heading">
          <Pause size={20} aria-hidden="true" />
          <span className="eyebrow">SIMULATION PAUSED</span>
        </div>
        <h2 id={title}>พักภารกิจชั่วคราว</h2>
        <p id={description}>ผู้ป่วยและเวลาในภารกิจหยุดไว้แล้ว</p>
        <div className="pause-progress" id={progress}>
          <span>{caseLabel}</span>
          <span>ขั้น {step}/{total}</span>
          <span><Clock3 size={15} role="img" aria-label="เวลาในภารกิจ" /> {elapsedLabel}</span>
        </div>
        <label className="pause-volume">
          ระดับเสียง
          <BedsideVolumeRange {...{ volume, onVolumeChange, onVolumeCommit }}/>
          <span className="hud-audio-percent" aria-hidden="true">{percent}</span>
        </label>
        <div className="pause-actions">
          <button ref={resume} type="button" className="primary" onClick={onResume}>
            <Play size={16} aria-hidden="true" /> กลับไปเล่น
          </button>
          <a className="pause-change-case" href={courseStageUrl('SCENARIO_SELECT')}>
            <ArrowLeft size={15} aria-hidden="true" /> เปลี่ยนเคส
          </a>
        </div>
      </div>
    </dialog>
  );
}
