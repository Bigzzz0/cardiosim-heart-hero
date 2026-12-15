import { DocumentArt } from '../../components/ui/DocumentArt';
import React from 'react';
import { ClipboardCheck, Monitor } from 'lucide-react';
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

const surfaceDetails: Record<DecisionPresentation, { label: string; title: string }> = {
  'bedside-clipboard': { label: 'BEDSIDE WORKSPACE', title: 'แฟ้มข้างเตียง' },
  'monitor-response': { label: 'PATIENT MONITOR', title: 'แผงตอบสนองฉุกเฉิน' },
};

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
  const detail = surfaceDetails[presentation];
  const labs = findings.find(entry => entry.section === 'Laboratory');
  const evidence = findings.filter(entry => ['Vital Signs','Respiratory Assessment','Perfusion Assessment'].includes(entry.section));
  const Icon = presentation === 'bedside-clipboard' ? ClipboardCheck : Monitor;
  return <section className={`in-room-decision-surface surface-${presentation}`} data-room-surface={presentation}>
    <header className="surface-hardware">
      <span className="surface-icon">{presentation === 'bedside-clipboard' ? <DocumentArt/> : <Icon size={24}/>}</span>
      <div className="surface-instruction"><small>{detail.title}</small><b>{missionTitle.replace('\n', ' ')}</b></div>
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
    {presentation==='bedside-clipboard' && <details className="evidence-strip" aria-label="หลักฐานที่ค้นพบแล้ว">
      <summary>เปิดแฟ้มผลตรวจและข้อมูลสนับสนุน</summary>
      <div className="evidence-reading">
        {labs && <p><b>{labs.title}</b> · {labs.text}</p>}
        {evidence.map(entry => <p key={entry.id}><b>{entry.title}</b> · {entry.text}</p>)}
      </div>
    </details>}
    <div className="surface-content">{children}</div>
  </section>;
}
