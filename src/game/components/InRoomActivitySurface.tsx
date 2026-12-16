import React from 'react';
import { Activity, ClipboardList, Pill } from 'lucide-react';
import { ASSETS } from '../../constants/assets';
import type { ActivityPresentation } from '../types';

interface InRoomActivitySurfaceProps {
  presentation: ActivityPresentation;
  missionTitle: string;
  instruction: string;
  children: React.ReactNode;
}

const details: Record<ActivityPresentation, { label: string; title: string; icon: typeof Activity; art: string }> = {
  'medication-station': { label: 'MEDICATION PREP', title: 'สถานีเตรียมยา', icon: Pill, art: ASSETS.nurseRig.props.syringe },
  'io-board': { label: 'BEDSIDE CHART', title: 'บอร์ดบันทึก I/O', icon: ClipboardList, art: ASSETS.nurseRig.props.lab },
  'ecg-console': { label: 'MONITOR REVIEW', title: 'จอทบทวน ECG', icon: Activity, art: ASSETS.handover.bedsideMonitor },
};

export function InRoomActivitySurface({ presentation, missionTitle, instruction, children }: InRoomActivitySurfaceProps) {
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
