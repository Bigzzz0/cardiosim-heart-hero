import { HeartPulse } from 'lucide-react';
import './player-theme.css';

export function PulseLine() {
  return <svg className="player-pulse" aria-hidden="true" viewBox="0 0 240 60" fill="none">
    <path d="M1 32h35q7-12 14 0h15l6 9 10-37 11 52 8-24h15q10-19 21 0h30q7-12 14 0h10l6 8 8-31 9 42 7-19h19" />
  </svg>;
}

export function PlayerLoading() {
  return <div className="course-loading player-view" role="status">
    <div className="player-loading-card">
      <img src="/assets/ui/cardiosim-logo-hd.webp" alt="CardioSim" />
      <PulseLine />
      <span><HeartPulse size={19} aria-hidden="true" />กำลังเปิดแฟ้ม…</span>
    </div>
  </div>;
}
