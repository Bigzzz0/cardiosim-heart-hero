import { EmergencyArt } from './EmergencyArt';
import React from 'react';
import { Activity, AlertTriangle, Bug, ClipboardCheck, Clock3, Expand, Flame, Heart, HeartPulse, Pause, Play, ShieldAlert, Star, Volume2, VolumeX } from 'lucide-react';
import type { MissionDefinition, PatientState } from '../types';

type GameHudProps = {
  caseId: string;
  missions: readonly MissionDefinition[];
  missionIndex: number;
  missionPhase: string;
  emergency: boolean;
  patientCondition?: PatientState['condition'];
  score?: number;
  gradable?: boolean;
  streak?: number;
  elapsedLabel: string;
  mistakeCount: number;
  audioEnabled: boolean;
  paused: boolean;
  debug: boolean;
  volume: number;
  onToggleAudio: () => void;
  onVolumeChange: (volume: number) => void;
  onTogglePause: () => void;
  onFullscreen: () => void;
};

const CONDITION_BADGE: Record<PatientState['condition'], { label: string; className: string }> = {
  stable: { label: 'STABLE', className: 'is-stable' },
  unstable: { label: 'UNSTABLE', className: 'is-unstable' },
  critical: { label: 'CRITICAL', className: 'is-critical' },
};

export function GameHud(props: GameHudProps) {
  const {
    caseId,
    missions,
    missionIndex,
    missionPhase,
    emergency,
    patientCondition = 'unstable',
    score,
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
    onTogglePause,
    onFullscreen,
  } = props;
  const conditionMeta = CONDITION_BADGE[patientCondition];
  const heartsRemaining = emergency || patientCondition === 'critical' ? 1 : mistakeCount >= 2 ? 2 : 3;

  return <header className={`game-hud${emergency ? ' is-emergency' : ''}`}>
    <a className="brand" href="/game.html" aria-label={`CardioSim · ${caseId}`}>
      <span className="brand-mark"><Activity size={23}/></span>
      <span className="brand-name">cardio<span>sim</span></span>
      <small>{caseId}</small>
    </a>

    <div className="header-center">
      <div className="hud-avatar-badge" aria-hidden="true">
        <div className="hud-avatar-frame">
          <ClipboardCheck size={20} strokeWidth={2.3} />
        </div>
        <span className="hud-avatar-heart"><HeartPulse size={10} /></span>
      </div>
      <h1 className="hud-objective">{missions[missionIndex]?.title.replace(/\n/g, " ")}</h1>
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
    </div>

    <div className="header-actions">
      {emergency && <span className="hud-emergency" role="status" aria-label="Emergency · ภาวะฉุกเฉิน" title="ภารกิจฉุกเฉิน">
        <EmergencyArt/><b>EMERGENCY</b>
      </span>}
      <div className="hud-status-group">
        <span className={`mistake-chip hud-lives-pill ${mistakeCount > 0 ? 'has-mistakes' : ''}`} title="ความพร้อมและจำนวนครั้งที่ลองผิด">
          <span className="hud-hearts" aria-hidden="true">
            {[1, 2, 3].map((slot) => (
              <Heart
                key={slot}
                size={13}
                className={slot <= heartsRemaining ? 'is-full' : 'is-empty'}
                fill={slot <= heartsRemaining ? 'currentColor' : 'none'}
              />
            ))}
          </span>
          <i className="lives-sep" aria-hidden="true" />
          <ShieldAlert size={12}/><b>{mistakeCount}</b><small>พลาด</small>
        </span>
        <span className={`hud-condition-pill ${conditionMeta.className}`} title="สถานะสัญญาณชีพผู้ป่วย">
          {patientCondition === 'stable' ? <HeartPulse size={13}/> : <AlertTriangle size={13}/>}<span>{conditionMeta.label}</span>
        </span>
        {gradable ? (
          typeof score === 'number' && (
            <span className="hud-score-pill" title="คะแนนปัจจุบัน">
              <Star size={13}/><b>{score}</b><small>คะแนน</small>
            </span>
          )
        ) : (
          <span className="hud-practice-pill" title="รอบฝึก · ไม่เก็บคะแนน">โหมดฝึกหัด</span>
        )}
        {gradable && streak >= 2 && (
          <span className="hud-streak-pill" title="ทำถูกต่อเนื่อง">
            <Flame size={13}/><b>x{streak}</b>
          </span>
        )}
      </div>
      <span className="hud-clock"><Clock3 size={14}/>{elapsedLabel}</span>
    </div>
    <div className="hud-utilities">
      <button onClick={onToggleAudio} aria-label={audioEnabled ? 'ปิดเสียง' : 'เปิดเสียง'} title={audioEnabled ? 'ปิดเสียง' : 'เปิดเสียง'}>
        {audioEnabled ? <Volume2 size={17}/> : <VolumeX size={17}/>}
      </button>
      {audioEnabled && <input
        aria-label="ระดับเสียง"
        className="volume"
        type="range"
        min="0"
        max="1"
        step=".01"
        value={volume}
        onChange={event => onVolumeChange(Number(event.target.value))}
      />}
      <button onClick={onTogglePause} aria-label={paused ? 'เล่นต่อ' : 'พักเกม'} title={paused ? 'เล่นต่อ' : 'พักเกม'}>
        {paused ? <Play size={16}/> : <Pause size={16}/>}
      </button>
      <button onClick={onFullscreen} aria-label="เต็มจอ" title="เต็มจอ"><Expand size={17}/></button>
      {debug && <span className="debug-pill"><Bug size={13}/> DEBUG</span>}
    </div>
  </header>;
}
