import { useRef, useState } from 'react';
import { Settings2, X } from 'lucide-react';
import { clinicalAudio } from '../services/clinicalAudioEngine';
import { preferences, setPreference } from './preferences';
export function Settings({ redraw }: { redraw: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [prefs, refresh] = useState(preferences);
  return (
    <>
      <button onClick={() => dialog.current?.showModal()} aria-label="ตั้งค่า">
        <Settings2 size={20} />
      </button>
      <dialog ref={dialog} className="round-picker settings-box" aria-label="ตั้งค่า">
        <button style={{ float: 'right' }} onClick={() => dialog.current?.close()} aria-label="ปิดการตั้งค่า">
          <X />
        </button>
        <h2>ตั้งค่าเกม</h2>
        <label>
          <input
            type="checkbox"
            checked={prefs.muted}
            onChange={(e) => {
              clinicalAudio.setMuted(e.target.checked);
              refresh(preferences());
            }}
          />
          ปิดเสียง
        </label>
        <label>
          ระดับเสียง {Math.round(prefs.volume * 100)}%
          <input
            aria-label="ระดับเสียง"
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={prefs.volume}
            onChange={(e) => {
              clinicalAudio.setVolume(Number(e.target.value));
              refresh(preferences());
            }}
          />
        </label>
        <label>
          <input
            type="checkbox"
            checked={prefs.reduced}
            onChange={(e) => {
              setPreference({ reduced: e.target.checked });
              refresh(preferences());
              redraw();
            }}
          />
          ลดการเคลื่อนไหว
        </label>
        <small>ระบบจะเคารพการตั้งค่าลดการเคลื่อนไหวของอุปกรณ์ด้วย</small>
      </dialog>
    </>
  );
}
