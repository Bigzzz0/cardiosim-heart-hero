import React from 'react';
import {suppliedArt} from '../presentationAssets';
import { RhythmVideo } from './RhythmVideo';
import type { ActivityConfig } from '../types';
import { ActivityFields } from './ActivityFields';

interface ECGReviewConsoleProps {
  activity: ActivityConfig;
  responses: Readonly<Record<string, string>>;
  confirmed: boolean;
  onSetResponse: (id: string, value: string) => void;
}

export function ECGReviewConsole({ activity, responses, confirmed, onSetResponse }: ECGReviewConsoleProps) {
  return <section className="activity-card ecg-review-console">
    <div className="activity-head"><span>{activity.eyebrow}</span><b>{activity.title}</b></div>
    <div className="ecg-console-display" aria-label="ข้อมูลจาก Patient Monitor">
      <div className="ecg-console-bezel"><img src={suppliedArt.hospitalMonitor} alt=""/><span>EKG · บันทึกจากสถานการณ์</span></div>
      <RhythmVideo />
    </div>
    <div className="ecg-review-record"><b>บันทึกการทบทวน</b><ActivityFields activity={activity} responses={responses} confirmed={confirmed} onSetResponse={onSetResponse}/></div>
  </section>;
}
