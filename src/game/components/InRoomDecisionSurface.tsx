import { DocumentArt } from '../../components/ui/DocumentArt';
import React from 'react';
import { ChartHudArt } from './ChartHudArt';
import { FindingCard } from './FindingCard';
import { SkillArt } from './MissionRewardIllustrations';
import type { ChartEntry, DecisionPresentation } from '../types';
import { AnimatedPatientBed, type BedPostureMode } from './AnimatedPatientBed';

interface InRoomDecisionSurfaceProps {
  presentation: DecisionPresentation;
  missionTitle: string;
  instruction: string;
  findings: readonly ChartEntry[];
  bedPosture?: BedPostureMode;
  bedBreathing?: 'normal' | 'labored' | 'severe';
  bedTitle?: string;
  children: React.ReactNode;
}

export function InRoomDecisionSurface({
  presentation,
  missionTitle,
  instruction,
  findings,
  bedPosture,
  bedBreathing = 'normal',
  bedTitle,
  children,
}: InRoomDecisionSurfaceProps) {
  const labs = findings.find(entry => entry.section === 'Laboratory');
  const evidence = findings.filter(entry => ['Vital Signs','Respiratory Assessment','Perfusion Assessment'].includes(entry.section));
  if (presentation === 'bedside-clipboard') return <section className="in-room-decision-surface board-surface" data-room-surface={presentation}>
    <header className="board-band">
      <span className="surface-icon"><DocumentArt/></span>
    </header>
    <details className="evidence-strip dossier-evidence" aria-label="หลักฐานที่ค้นพบแล้ว" onKeyDown={event => {
      if (event.key !== 'Escape' || !event.currentTarget.open) return;
      event.stopPropagation();
      event.currentTarget.open = false;
      event.currentTarget.querySelector('summary')?.focus();
    }}>
      <summary><ChartHudArt kind="folder" /><span className="when-closed">แฟ้มผลตรวจ</span><span className="when-open">ปิดแฟ้ม</span></summary>
      <div className="evidence-reading">
        {labs && <FindingCard entry={labs} compact />}
        {evidence.map(entry => <FindingCard key={entry.id} entry={entry} compact />)}
      </div>
    </details>
    <details className="surface-guide"><summary aria-label="วิธีเล่นกิจกรรม">?</summary><p>{instruction}</p></details>
    <div className="board-content">{children}</div>
  </section>;
  return <section className={`in-room-decision-surface surface-${presentation}`} data-room-surface={presentation}>
    <header className="surface-hardware">
      <span className="surface-icon"><SkillArt skill="emergency"/></span>
      <div className="surface-instruction"><small>แผงตอบสนองฉุกเฉิน</small><b>{missionTitle.replace('\n', ' ')}</b></div>
      <details className="surface-guide"><summary aria-label="วิธีเล่นกิจกรรม">วิธีเล่น</summary><p>{instruction}</p></details>
    </header>
    {bedPosture && (
      <div className="surface-bed-strip" aria-label={bedTitle ?? 'ภาพจำลองการปรับระดับเตียงผู้ป่วย'}>
        <AnimatedPatientBed
          posture={bedPosture}
          breathing={bedBreathing}
          interactive={true}
          className="surface-patient-bed"
        />
      </div>
    )}
    <div className="surface-content">{children}</div>
  </section>;
}
