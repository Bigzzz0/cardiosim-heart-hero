import { useId, useLayoutEffect, useRef } from 'react';
import { ArrowLeft, Pause, Play } from 'lucide-react';

interface PauseDialogProps {
  opener: HTMLButtonElement | null;
  volume: number;
  onVolumeChange: (volume: number) => void;
  onResume: () => void;
}

export function PauseDialog({ opener, volume, onVolumeChange, onResume }: PauseDialogProps) {
  const layer = useRef<HTMLDialogElement>(null);
  const resume = useRef<HTMLButtonElement>(null);
  const title = useId();
  const description = useId();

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
    <dialog ref={layer} className="pause-overlay" aria-labelledby={title} aria-describedby={description}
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
        <Pause size={28} aria-hidden="true" />
        <span className="eyebrow">SIMULATION PAUSED</span>
        <h2 id={title}>พักภารกิจชั่วคราว</h2>
        <p id={description}>ผู้ป่วยและเวลาในภารกิจหยุดไว้แล้ว</p>
        <label className="pause-volume">
          ระดับเสียง
          <input type="range" min="0" max="1" step="0.01" value={volume}
            onChange={event => onVolumeChange(Number(event.target.value))} />
        </label>
        <div className="pause-actions">
          <button ref={resume} type="button" className="primary" onClick={onResume}>
            <Play size={16} aria-hidden="true" /> กลับไปเล่น
          </button>
          <a className="pause-change-case" href="/?stage=SCENARIO_SELECT">
            <ArrowLeft size={15} aria-hidden="true" /> เปลี่ยนเคส (กลับหน้าเลือกเคส)
          </a>
        </div>
      </div>
    </dialog>
  );
}
