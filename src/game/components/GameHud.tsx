import { BonusStars } from './BonusStars';
import { HudAudioControls } from './HudAudioControls';
import { ChartHudArt } from './ChartHudArt';
import { EmergencyArt } from './EmergencyArt';
import { PatientBadge } from './PatientBadge';
import React from 'react';
import { Activity, Bug, ClipboardCheck, Expand, Minimize, Flame, Check, Pill, Star, Stethoscope, HeartPulse } from 'lucide-react';
import './play-hud.css';
import './bedside-ux.css';
import type { MissionDefinition, PatientState } from '../types';

type GameHudProps = {
  caseId: string;
  missions: readonly MissionDefinition[];
  missionIndex: number;
  missionPhase: string;
  emergency: boolean;
  patientCondition?: PatientState['condition'];
  score?: number;
  penalty?: { id: number; delta: number } | null;
  gradable?: boolean;
  streak?: number;
  elapsedLabel: string;
  mistakeCount: number;
  audioEnabled: boolean;
  paused: boolean;
  debug: boolean;
  volume: number;
  onToggleAudio: (action?: 'retry') => void;
  onVolumeChange: (volume: number) => void;
  onVolumeCommit: (volume: number) => void;
  recallVolume: number;
  onTogglePause: (trigger: HTMLButtonElement) => void;
};

const CONDITION_BADGE: Record<PatientState['condition'], { label: string; className: string }> = {
  stable: { label: 'STABLE', className: 'is-stable' },
  unstable: { label: 'UNSTABLE', className: 'is-unstable' },
  critical: { label: 'CRITICAL', className: 'is-critical' },
};

function FullscreenButton() {
  const [active, setActive] = React.useState(() => typeof document !== 'undefined' && !!document.fullscreenElement);
  const [notice, setNotice] = React.useState('');
  React.useEffect(() => {
    const sync = () => {
      setActive(!!document.fullscreenElement);
      setNotice('');
    };
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  React.useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 4000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  if (typeof document === 'undefined' || !document.fullscreenEnabled) return null;
  async function toggle() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      setNotice(document.fullscreenElement ? 'กด Esc เพื่อออกจากโหมดเต็มจอ' : 'เบราว์เซอร์ไม่อนุญาตให้เปิดเต็มจอ');
    }
  }
  const label = active ? 'ออกจากโหมดเต็มจอ' : 'เต็มจอ';
  return <>
    <button type="button" onClick={toggle} aria-label={label} title={label}>
      {active ? <Minimize size={17}/> : <Expand size={17}/>}
    </button>
    {notice && <span className="fullscreen-notice" role="status">{notice}</span>}
  </>;
}

export function GameHud(props: GameHudProps) {
  const {
    caseId,
    missions,
    missionIndex,
    missionPhase,
    emergency,
    patientCondition = 'unstable',
    score,
    penalty,
    gradable = false,
    streak = 0,
    elapsedLabel,
    mistakeCount,
    audioEnabled,
    paused,
    debug,
    volume,
    onToggleAudio,
    onVolumeChange,
    onVolumeCommit,
    recallVolume,
    onTogglePause,
  } = props;
  const conditionMeta = CONDITION_BADGE[patientCondition];
  const milestones = [
    {label:'ประเมิน', Icon:Stethoscope, end:'ASSESSMENT'},
    {label:'วางแผน', Icon:ClipboardCheck, end:'NURSING_INTERVENTION'},
    {label:'ยาและสารน้ำ', Icon:Pill, end:'IO_BALANCE'},
    {label:'ฉุกเฉิน', Icon:HeartPulse, end:'EMERGENCY_TREATMENT'},
  ];

  const summary = missions[missionIndex]?.kind === 'summary';
  return <header className={`game-hud${summary ? ' result-hud' : emergency ? ' is-emergency' : ''}`}>
    {summary ? <>
      <div className="results-complete" role="status">
        <Check size={17} strokeWidth={3} aria-hidden="true"/>
        <span className="results-complete-label">จบภารกิจ</span>
        <span className="hud-step-count">{missionIndex + 1} / {missions.length}</span>
      </div>
      <div className="result-route" aria-hidden="true">
        {milestones.map(({Icon, end}) => <span key={end}><Icon size={16} strokeWidth={2.4}/></span>)}
      </div>
    </> : <>
    <a className="brand" href="/game.html" aria-label={`CardioSim · ${caseId}`}>
      <span className="brand-mark"><Activity size={23}/></span>
      <span className="brand-name">cardio<span>sim</span></span>
      <small>{caseId}</small>
    </a>

    <div className="header-center">
      <div className="hud-avatar-badge" aria-hidden="true">
        <div className="hud-avatar-frame">
          <PatientBadge second={caseId==='CASE-02'}/>
        </div>
        <span className="hud-avatar-heart"><HeartPulse size={10} /></span>
      </div>
      <h1 key={`title-${missionIndex}`} className="hud-objective"><ChartHudArt kind="mission"/>{missions[missionIndex]?.title.replace(/\n/g, " ")}</h1>
      <span className="live-dot"/>
      <span className="hud-case">PATIENT CARE</span>
      <i/>
      <span key={missionIndex} className="hud-phase phase-enter" aria-live="polite">{missionPhase}</span>
      <div
        className="hud-steps"
        role="progressbar"
        aria-label="ความคืบหน้าภารกิจ"
        aria-valuemin={1}
        aria-valuemax={missions.length}
        aria-valuenow={missionIndex + 1}
        aria-valuetext={`${missionPhase} · ขั้น ${missionIndex + 1} จาก ${missions.length}`}
      >
        {missions.map((step, index) => <span
          key={step.id}
          className={index < missionIndex ? 'complete' : index === missionIndex ? 'current' : ''}
          title={step.title.replace('\n', ' ')}
        />)}
      </div>
      <span key={`count-${missionIndex}`} className="hud-step-count step-count-enter">
        {String(missionIndex + 1).padStart(2, '0')} / {String(missions.length).padStart(2, '0')}
      </span>
      {gradable && typeof score === 'number' && <span className="hud-score-tag" aria-hidden="true">
        <Star size={11}/><b>{score}</b>
        {penalty && <span key={penalty.id} className="hud-score-drop">−{-penalty.delta}</span>}
      </span>}
      {gradable && <BonusStars className="hud-bonus-tag"/>}
      <span className="bedside-sr" role="status">{penalty ? `หัก ${-penalty.delta} คะแนน เหลือ ${score}` : ''}</span>
    </div>

    <div className="header-actions">
      {emergency && <span className="hud-emergency" role="status" aria-label="Emergency · ภาวะฉุกเฉิน" title="ภารกิจฉุกเฉิน">
        <EmergencyArt/><b>EMERGENCY</b>
      </span>}
      <div className="hud-status-group">
        <span className="ward-route" title={`พลาด ${mistakeCount} ครั้ง`}>
          {milestones.map(({label,Icon,end},i)=>{
            const at = missions.findIndex(m=>m.id===end);
            const previous = i ? missions.findIndex(m=>m.id===milestones[i-1].end) : -1;
            const state = missionIndex>at ? 'done' : missionIndex>previous ? 'active' : 'later';
            return <span key={end} className={state} title={label} aria-label={label+(state==='done'?' ผ่านแล้ว':state==='active'?' กำลังทำ':' ยังไม่ถึง')}>
              <Icon size={15} strokeWidth={2.4}/>{state==='done' && <Check size={11}/>}
            </span>;
          })}
        </span>
        <span className={`hud-condition-pill ${conditionMeta.className}`} title="สถานะสัญญาณชีพผู้ป่วย">
          <ChartHudArt kind={patientCondition}/><span>{conditionMeta.label}</span>
        </span>
        {gradable ? (
          typeof score === 'number' && (
            <span className="hud-score-pill" title="คะแนนปัจจุบัน">
              <ChartHudArt kind="score"/><b>{score}</b><small>คะแนน</small>
              {penalty && <span key={penalty.id} className="hud-score-drop" aria-hidden="true">−{-penalty.delta}</span>}
            </span>
          )
        ) : (
          <span className="hud-practice-pill" title="รอบฝึก · ไม่เก็บคะแนน">โหมดฝึกหัด</span>
        )}
        {gradable && streak >= 2 && (
          <span className="hud-streak-pill" title="ทำถูกต่อเนื่อง">
            <Flame size={13}/><b key={streak}>x{streak}</b>
          </span>
        )}
        {gradable && <BonusStars className="hud-bonus-pill"/>}
      </div>
      <span className="hud-clock"><ChartHudArt kind="clock"/>{elapsedLabel}</span>
    </div>
    </>}
    <div className="hud-utilities">
      <HudAudioControls {...{audioEnabled, paused, volume, onToggleAudio, onTogglePause, onVolumeChange, onVolumeCommit, recallVolume}}/>
      <FullscreenButton/>
      {debug && <span className="debug-pill"><Bug size={13}/> DEBUG</span>}
    </div>
  </header>;
}
