import { HeartPulse } from 'lucide-react';
import { GameArt } from '../game/components/GameArt';
import './candy.css';
import './player-theme.css';

export function PulseLine() {
  return <svg className="player-pulse" aria-hidden="true" viewBox="0 0 240 60" fill="none">
    <path d="M1 32h35q7-12 14 0h15l6 9 10-37 11 52 8-24h15q10-19 21 0h30q7-12 14 0h10l6 8 8-31 9 42 7-19h19" />
  </svg>;
}

// Same line weight and finishes as the bedside tools and mission rewards.
export function BookArt() {
  return <GameArt>{({ violet, pearl, pink }) => <>
    <path d="M6 16q14-6 26 2 12-8 26-2v38q-14-5-26 3-12-8-26-3Z" fill={violet}/>
    <path d="M11 13q12-4 21 4 9-8 21-4v35q-12-3-21 4-9-7-21-4Z" fill={pearl}/>
    <path d="M32 17v34M17 23l9 2m-9 6 9 2m-9 6 9 2" strokeWidth="2.6"/>
    <path d="M43 36c-9-6-7-13-3-13 2 0 3 2 3 2s1-2 3-2c4 0 6 7-3 13Z" fill={pink} strokeWidth="2.4"/>
  </>}</GameArt>;
}

/** Round score dial shared by the pre-test score and the end-of-round reward. */
export function ScoreMedal({ value, max, unit }: { value: number | null; max: number; unit: string }) {
  const percent = value == null ? 0 : Math.max(0, Math.min(100, value / max * 100));
  return <div className="reward-score">
    <svg viewBox="0 0 120 120" aria-hidden="true">
      <circle cx="60" cy="60" r="49" />
      {percent > 0 && <circle cx="60" cy="60" r="49" pathLength="100" strokeDasharray={`${percent} 100`} />}
    </svg>
    <b>{value ?? '—'}</b>{value != null && <small>{unit}</small>}
  </div>;
}

export function PlayerLoading() {
  return <div className="course-loading player-view" role="status">
    <div className="player-loading-card">
      <img src="/assets/ui/web/cardiosim-logo.webp" alt="CardioSim" />
      <PulseLine />
      <span><HeartPulse size={19} aria-hidden="true" />กำลังเปิดแฟ้ม…</span>
    </div>
  </div>;
}
