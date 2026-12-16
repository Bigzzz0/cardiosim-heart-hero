import React, { useId } from 'react';
import { ChevronRight, HeartPulse, Trophy } from 'lucide-react';
import './recovery-plaque.css';

type RecoveryPlaqueProps = {
  measure: string;
  comparison: string;
  duration: number;
  elapsed: number;
  ready: boolean;
  label: string;
  onContinue: () => void;
};

// Read the game's clock directly: the trace pauses and resumes with the case,
// and cannot advance the mission before its actual observation gate opens.
export function RecoveryPlaque({
  measure, comparison, duration, elapsed, ready, label, onContinue,
}: RecoveryPlaqueProps) {
  const readingId = useId();
  const remaining = Math.max(0, duration - elapsed);
  const complete = remaining === 0;
  const progress = complete ? 100 : Math.max(0, 100 * elapsed / duration);

  return (
    <div className="recovery-plaque" data-complete={complete}>
      <button
        className="recovery-plaque__card"
        type="button"
        disabled={!ready}
        aria-label={complete ? label : 'กำลังสังเกตอาการ'}
        aria-describedby={readingId}
        onClick={onContinue}
      >
        <svg className="recovery-plaque__rim" viewBox="0 0 364 68" fill="none" preserveAspectRatio="none" aria-hidden="true">
          <rect x="3" y="3" width="358" height="62" rx="19" stroke="#c4e3f3" />
          <rect className="recovery-plaque__trace" x="3" y="3" width="358" height="62" rx="19"
            pathLength="100" strokeDasharray="100" strokeDashoffset={100 - progress} strokeLinecap="round" />
          {!complete && (
            <rect className="recovery-plaque__spark" x="3" y="3" width="358" height="62" rx="19"
              pathLength="100" strokeDasharray="0.3 99.7" strokeDashoffset={100 - progress} strokeLinecap="round" />
          )}
        </svg>
        <span className="recovery-plaque__heart" aria-hidden="true"><HeartPulse size={25} strokeWidth={2.2} /></span>
        <span className="recovery-plaque__reading" id={readingId}>
          <span>{measure} · <span className="recovery-plaque__full-label">แรกรับ → หลังดูแล</span><span className="recovery-plaque__short-label">ก่อน → หลัง</span></span>
          <strong>{comparison}</strong>
        </span>
        {complete ? (
          <span className="recovery-plaque__result">
            <Trophy size={19} fill="#ffcf54" aria-hidden="true" />
            {label}
            <ChevronRight size={16} strokeWidth={3} aria-hidden="true" />
          </span>
        ) : (
          <span className="recovery-plaque__wait">
            <svg viewBox="0 0 44 24" width="37" height="23" fill="none" aria-hidden="true">
              <path d="M2 13h9l4-6 5 14 6-18 4 10h12" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            {Math.ceil(remaining / 1000)} วิ
          </span>
        )}
      </button>
      <span className="recovery-plaque__announcement" role="status">
        {complete ? `สังเกตอาการครบแล้ว · ${label}` : 'กำลังสังเกตอาการ'}
      </span>
    </div>
  );
}
