import React from 'react';
import {suppliedArt} from '../presentationAssets';
import { Activity, FileQuestion, Monitor, ShieldAlert } from 'lucide-react';
import { CanvasEKG, type EKGRhythmType } from '../../components/ekg/CanvasEKG';
import type { ActivityConfig } from '../types';
import { ActivityFields } from './ActivityFields';

interface ECGReviewConsoleProps {
  activity: ActivityConfig;
  responses: Readonly<Record<string, string>>;
  confirmed: boolean;
  onSetResponse: (id: string, value: string) => void;
}

export function ECGReviewConsole({ activity, responses, confirmed, onSetResponse }: ECGReviewConsoleProps) {
  const missing = activity.dataStatus === 'missing';
  const rowText = (activity.rows ?? []).map(row => `${row.label} ${row.value}`).join(' ');
  const lowerText = rowText.toLowerCase();
  const traceRhythm: EKGRhythmType = lowerText.includes('vt')
    ? 'VT'
    : lowerText.includes('svt')
      ? 'SVT'
      : lowerText.includes('normal')
        ? 'NORMAL'
        : 'SINUS_TACHY';
  const hrMatch = rowText.match(/(\d{2,3})(?:\s*[–-]\s*(\d{2,3}))?\s*bpm/i);
  const traceHr = hrMatch ? Number(hrMatch[2] ?? hrMatch[1]) : 125;

  return <section className={`activity-card ecg-review-console ${missing ? 'ecg-data-missing' : ''}`}>
    <div className="activity-head"><span>{activity.eyebrow}</span><b>{activity.title}</b></div>
    {activity.notice && <div className="activity-notice"><ShieldAlert size={15}/>{activity.notice}</div>}
    <div className="ecg-console-display" aria-label={missing ? 'ไม่มี ECG strip ในข้อมูล Case' : 'ข้อมูลจาก Patient Monitor'}>
      <div className="ecg-console-bezel"><img src={suppliedArt.hospitalMonitor} alt="" draggable="false"/><span>ROOM MONITOR · REVIEW</span><i/></div>
      <div className="ecg-console-screen">
        {missing
          ? <div className="ecg-no-strip"><FileQuestion size={25}/><b>ไม่มี ECG strip ใน Case 2</b><span>ช่องนี้จะแสดงเฉพาะข้อมูลที่มีต้นทาง</span></div>
          : (
            <div className="ecg-screen-telemetry">
              <div className="ecg-readout-col">
                {activity.rows?.map(row => <div className="ecg-readout" key={row.label}><span>{row.label}</span><b><Activity size={15}/>{row.value}</b></div>)}
              </div>
              <div className="ecg-trace-pane" aria-label={`Live ECG Waveform ${traceRhythm} HR ${traceHr} bpm`}>
                <div className="ecg-trace-head">
                  <span>LEAD II · 25 mm/s</span>
                  <b>LIVE · {traceHr} bpm</b>
                </div>
                <CanvasEKG rhythm={traceRhythm} heartRate={traceHr} height={78} enableAudioBeep={false} className="ecg-review-trace" />
              </div>
            </div>
          )}
      </div>
    </div>
    <div className="ecg-review-record"><b>บันทึกการทบทวน</b><ActivityFields activity={activity} responses={responses} confirmed={confirmed} onSetResponse={onSetResponse}/></div>
  </section>;
}
