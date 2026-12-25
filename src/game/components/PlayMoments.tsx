import { useEffect, useState } from 'react';
import type { StageResult } from '../../types/game';
import { stageNames } from '../../course/stages';
import { burst } from '../../course/effects';
import { reducedMotion } from '../../course/preferences';
import { starsFor } from '../systems/ScoreSystem';
import { StarArt } from './MissionRewardIllustrations';
import './play-moments.css';

/** One big stamp when a stage ends. The score pill next to it stays for reading. */
export function StageClearStamp({ result }: { result: StageResult | null }) {
  const [shown, setShown] = useState<StageResult | null>(null);
  useEffect(() => {
    if (!result || reducedMotion()) return;
    setShown(result);
    const throwAt = window.setTimeout(() => burst({ x: window.innerWidth / 2, y: window.innerHeight * .4 }, 'confetti', { count: 30, spread: 210, lift: 70 }), 330);
    const end = window.setTimeout(() => setShown(null), 1900);
    return () => { window.clearTimeout(throwAt); window.clearTimeout(end); setShown(null); };
  }, [result]);
  if (!shown) return null;
  const practice = shown.attempts === 0 && shown.practice.length > 0;
  const stars = practice ? 3 : starsFor(shown.score);
  return <div className="stage-clear" key={shown.stage} aria-hidden="true">
    <i className="stage-clear-rays"/>
    <div className="stage-clear-stars">{[1, 2, 3].map(n => <span key={n}><StarArt earned={n <= stars}/></span>)}</div>
    <strong>ผ่านด่าน {shown.stage}</strong>
    <em>{stageNames[shown.stage - 1]}</em>
  </div>;
}

/** The room turns: one red sweep with the patient's trace across it. */
export function EmergencySweep() {
  return <div className="emergency-sweep" aria-hidden="true">
    <i/><i/>
    <svg viewBox="0 0 1200 160" preserveAspectRatio="none"><path pathLength={1} d="M0 84H330l22-14 20 14h42l12 22 26-92 28 128 22-58h70l24-18 24 18h110l12 22 26-92 28 128 22-58H1200"/></svg>
    <strong>ฉุกเฉิน!</strong>
  </div>;
}

const emotes = {
  celebrate: <path d="M24 39C2 24 9 8 24 17 39 8 46 24 24 39Z" fill="#ff7fa8" stroke="#a62f5b" strokeWidth="2.5"/>,
  alert: <g fill="#e2485e" stroke="#8f1f33" strokeWidth="2"><path d="M20 9h8l-2 18h-4Z"/><circle cx="24" cy="35" r="3.6"/></g>,
  focused: <g fill="#3a8fd0">{[13, 24, 35].map(x => <circle key={x} cx={x} cy="24" r="3.8"/>)}</g>,
};
/** What the nurse is feeling, readable at a glance from across the room. */
export function NurseEmote({ mood }: { mood: 'calm' | 'focused' | 'alert' | 'celebrate' }) {
  return mood === 'calm' ? null : <span className="nurse-emote" data-emote={mood} key={mood}>
    <svg viewBox="0 0 48 56"><path d="M24 3C38 3 46 12 46 24S38 45 28 45L18 54l1-9C9 44 2 36 2 24S10 3 24 3Z" fill="#fff" stroke="#285376" strokeWidth="2.6" strokeLinejoin="round"/>{emotes[mood]}</svg>
  </span>;
}
