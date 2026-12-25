import { useId, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { ChevronRight, Gauge, Settings2, Volume2, VolumeX, X } from 'lucide-react';
import { clinicalAudio } from '../services/clinicalAudioEngine';
import { musicEnabled, onMusicChange, setMusicEnabled } from '../audio/musicChoice';
import { buzz, hapticsSupported } from './haptics';
import { hasTemporaryPreferences, preferences, setPreference } from './preferences';
import './game-settings.css';

export function Settings() {
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const [prefs, refresh] = useState(preferences);
  const music = useSyncExternalStore(onMusicChange, musicEnabled);
  const id = useId();
  const canBuzz = hapticsSupported();
  const volumePercent = Math.round(prefs.volume * 100);
  const SoundIcon = prefs.muted ? VolumeX : Volume2;

  function openSettings() {
    if (!dialog.current || dialog.current.open) return;
    refresh(preferences());
    dialog.current.showModal();
    closeButton.current?.focus();
  }

  return (
    <>
      <button type="button" ref={opener} onClick={openSettings} aria-label="ตั้งค่า" aria-haspopup="dialog">
        <Settings2 size={20} aria-hidden="true" />
      </button>
      <dialog
        ref={dialog}
        className="game-settings"
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-description`}
        onClose={() => opener.current?.focus()}
      >
        <header className="game-settings-head">
          <span className="game-settings-emblem" aria-hidden="true"><Settings2 size={23} /></span>
          <div>
            <h2 id={`${id}-title`}>ตั้งค่าเกม</h2>
            <p id={`${id}-description`} className="sr-only">ปรับเสียงและการเคลื่อนไหวให้เหมาะกับคุณ</p>
          </div>
          <button type="button" className="game-settings-close" ref={closeButton}
            onClick={() => dialog.current?.close()} aria-label="ปิดการตั้งค่า">
            <X size={20} aria-hidden="true" />
          </button>
        </header>

        <div className="game-settings-options">
          <section className="game-settings-group" aria-labelledby={`${id}-sound`}>
            <h3 id={`${id}-sound`}><SoundIcon size={17} aria-hidden="true" /> เสียง</h3>
            <label className="game-settings-toggle">
              <span>ปิดเสียง</span>
              <input type="checkbox" checked={prefs.muted} onChange={(event) => {
                clinicalAudio.setMuted(event.target.checked);
                refresh(preferences());
              }} />
            </label>
            <label className="game-settings-volume">
              <span>ระดับเสียง <strong aria-hidden="true">{volumePercent}%</strong></span>
              <input
                aria-label="ระดับเสียง"
                aria-valuetext={`${volumePercent}%`}
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={prefs.volume}
                style={{ '--settings-level': `${volumePercent}%` } as CSSProperties}
                onChange={(event) => {
                  clinicalAudio.setVolume(Number(event.target.value));
                  refresh(preferences());
                }}
              />
            </label>
            <label className="game-settings-toggle">
              <span>เพลงประกอบ</span>
              <input type="checkbox" checked={music} onChange={event => setMusicEnabled(event.target.checked)} />
            </label>
          </section>
          <section className="game-settings-group game-settings-motion" aria-labelledby={`${id}-motion`}>
            <h3 id={`${id}-motion`}><Gauge size={17} aria-hidden="true" /> การเคลื่อนไหว</h3>
            <label className="game-settings-toggle">
              <span>ลดการเคลื่อนไหว</span>
              <input type="checkbox" checked={prefs.reduced} aria-describedby={`${id}-motion-note`} onChange={(event) => {
                setPreference({ reduced: event.target.checked });
                refresh(preferences());
              }} />
            </label>
            <p id={`${id}-motion-note`}>เกมจะเคารพการตั้งค่าลดการเคลื่อนไหวของอุปกรณ์ด้วย</p>
            <label className="game-settings-toggle">
              <span>สั่นเมื่อกด</span>
              <input type="checkbox" checked={canBuzz && prefs.haptics} disabled={!canBuzz}
                aria-describedby={canBuzz ? undefined : `${id}-haptics-note`} onChange={(event) => {
                  setPreference({ haptics: event.target.checked });
                  if (event.target.checked) buzz(30);
                  refresh(preferences());
                }} />
            </label>
            {!canBuzz && <p id={`${id}-haptics-note`}>เบราว์เซอร์นี้ไม่รองรับการสั่น (iPhone/iPad และคอมพิวเตอร์)</p>}
          </section>
        </div>

        <p className="game-settings-storage" role="status">
          {hasTemporaryPreferences() ? 'ใช้การตั้งค่านี้ได้เฉพาะหน้านี้ เบราว์เซอร์ยังบันทึกไว้ใช้ครั้งถัดไปไม่ได้' : ''}
        </p>
        <footer className="game-settings-actions">
          <button type="button" className="game-settings-done" onClick={() => dialog.current?.close()}>
            เสร็จ <ChevronRight size={17} aria-hidden="true" />
          </button>
        </footer>
      </dialog>
    </>
  );
}
