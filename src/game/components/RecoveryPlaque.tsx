import React, { useId } from 'react';
import { ChevronRight, HeartPulse, Trophy } from 'lucide-react';
import type { VitalSigns } from '../types';
import { VitalArt } from './VitalArt';
import './recovery-plaque.css';

type Sign = 'spo2' | 'hr' | 'rr';
type RecoveryPlaqueProps = {
  /** The sign this case is about. It gets the big tile. */
  measure: Exclude<Sign, 'rr'>;
  before: VitalSigns;
  /** What the bedside monitor shows now: a sign nobody has measured stays blank. */
  after: VitalSigns;
  duration: number;
  elapsed: number;
  ready: boolean;
  label: string;
  onContinue: () => void;
};

const signs: Record<Sign, { name: string; full: string; unit: string }> = {
  spo2: { name: 'SpO₂', full: 'ออกซิเจนในเลือด', unit: '%' },
  hr: { name: 'HR', full: 'ชีพจร', unit: 'bpm' },
  rr: { name: 'RR', full: 'RR', unit: '/min' },
};
const amount = (value: number | null, sign: Sign) => value === null ? '—' : `${Math.round(value)}${sign === 'spo2' ? '%' : ''}`;

const floaters = ['heart', 'spark', 'heart', 'spark', 'heart', 'spark', 'heart'] as const;

// Read the game's clock directly: the bar pauses and resumes with the case,
// and cannot advance the mission before its actual observation gate opens.
export function RecoveryPlaque({
  measure, before, after, duration, elapsed, ready, label, onContinue,
}: RecoveryPlaqueProps) {
  const readingId = useId();
  const remaining = Math.max(0, duration - elapsed);
  const complete = remaining === 0;
  const seconds = Math.ceil(remaining / 1000);
  const progress = complete ? 100 : Math.max(0, 100 * elapsed / duration);
  const beside = (['hr', 'rr'] as const).filter(sign => sign !== measure);
  const change = (sign: Sign) => <strong>
    {amount(before[sign], sign)} <i>→</i> <em>{amount(after[sign], sign)}</em>
  </strong>;

  return (
    <>
      <div className="recovery-air" aria-hidden="true">
        {floaters.map((shape, index) => <svg key={index} viewBox="0 0 48 48">
          {shape === 'heart'
            ? <path d="M24 42C-2 25 7 6 24 16 41 6 50 25 24 42Z" />
            : <path d="M24 3c3 13 8 18 21 21-13 3-18 8-21 21-3-13-8-18-21-21C16 21 21 16 24 3Z" />}
        </svg>)}
      </div>
      <div className="recovery-plaque" data-complete={complete}>
        <h2 className="recovery-plaque__ribbon"><HeartPulse size={22} strokeWidth={2.6} aria-hidden="true" />อาการหลังดูแล</h2>
        <div className="recovery-plaque__card">
          <div className="recovery-plaque__readings" id={readingId}>
            <p className="recovery-plaque__legend">แรกรับ <i>→</i> หลังดูแล</p>
            <p className="recovery-plaque__reading" data-vital={measure}>
              <VitalArt kind={measure} />
              <span>{signs[measure].full}{measure === 'hr' && <small> {signs.hr.unit}</small>}</span>
              {change(measure)}
            </p>
            {beside.map(sign => <p key={sign} className="recovery-plaque__beside" data-vital={sign}>
              <VitalArt kind={sign} />
              <span>{signs[sign].name}<small> {signs[sign].unit}</small></span>
              {change(sign)}
            </p>)}
          </div>
          <button
            className="recovery-plaque__go"
            type="button"
            disabled={!ready}
            aria-label={complete ? label : 'กำลังสังเกตอาการ'}
            aria-describedby={readingId}
            onClick={onContinue}
          >
            {complete ? (
              <span className="recovery-plaque__result">
                <Trophy size={24} fill="#ffcf54" aria-hidden="true" />
                {label}
                <ChevronRight size={22} strokeWidth={3} aria-hidden="true" />
              </span>
            ) : (
              <span className="recovery-plaque__wait" style={{
                '--progress': `${progress}%`,
                '--whole-seconds': `${Math.max(0, 100 - 100_000 * seconds / duration)}%`,
              } as React.CSSProperties}>
                <span>กำลังสังเกตอาการ <b>{seconds} วิ</b></span>
                <i className="recovery-plaque__track"><i /><VitalArt kind="hr" /></i>
              </span>
            )}
          </button>
        </div>
        <span className="recovery-plaque__announcement" role="status">
          {complete ? `สังเกตอาการครบแล้ว · ${label}` : 'กำลังสังเกตอาการ'}
        </span>
      </div>
    </>
  );
}
