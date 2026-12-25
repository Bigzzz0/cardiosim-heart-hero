import React from 'react';
import { Activity, Pill } from 'lucide-react';
import { ASSETS } from '../../constants/assets';
import type { ActivityPresentation } from '../types';

interface InRoomActivitySurfaceProps {
  presentation: ActivityPresentation;
  missionTitle: string;
  instruction: string;
  children: React.ReactNode;
}

const details: Record<Exclude<ActivityPresentation, 'io-board'>, { label: string; title: string; icon: typeof Activity; art: string }> = {
  'medication-station': { label: 'MEDICATION PREP', title: 'สถานีเตรียมยา', icon: Pill, art: ASSETS.nurseRig.props.syringe },
  'ecg-console': { label: 'MONITOR REVIEW', title: 'จอทบทวน ECG', icon: Activity, art: ASSETS.handover.bedsideMonitor },
};

export function InRoomActivitySurface({ presentation, missionTitle, instruction, children }: InRoomActivitySurfaceProps) {
  // The I/O sheet draws its own title band with the four parts on it.
  if (presentation === 'io-board') return <section className="in-room-activity-surface activity-surface-io-board" data-room-surface={presentation}>
    <div className="activity-surface-content">{children}</div>
  </section>;
  const detail = details[presentation];
  const Icon = detail.icon;
  return <section className={`in-room-activity-surface activity-surface-${presentation}`} data-room-surface={presentation}>
    <header className="activity-surface-hardware">
      <span className="activity-surface-icon has-art">{detail.art ? <img className="surface-icon-art" src={detail.art} alt="" draggable={false}/> : <Icon size={18}/>}</span>
      <span><small>{detail.label}</small><b>{detail.title}</b></span>
      <i className="activity-surface-ready">READY</i>
    </header>
    <div className="activity-surface-instruction"><b>{missionTitle.replace('\n',' ')}</b><span>{instruction}</span></div>
    <div className="activity-surface-content">{children}</div>
  </section>;
}
