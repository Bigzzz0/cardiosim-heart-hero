import { Playback, RhythmVideo } from './RhythmVideo';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Activity, Maximize2, Minimize2 } from 'lucide-react';
import { MonitorHousing } from './MonitorHousing';
import { CanvasEKG } from '../../components/ekg/CanvasEKG';
import type { GameCase, PatientState, VitalSigns } from '../types';

type PatientMonitorProps = {
  emergency: boolean;
  gradable: boolean;
  pulse?: boolean;
  trace: NonNullable<GameCase['monitorTraces']>[PatientState['condition']] | undefined;
  vitals: VitalSigns;
};

type ExtendTransform = { x: number; y: number; scale: number };

function formatVital(value: number | null, unit = '') { return value === null ? '—' : `${Math.round(value)}${unit}`; }

function computeExtendTransform(rect: DOMRect): ExtendTransform {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const mobile = vw <= 760;
  const targetMaxW = mobile ? vw - 24 : Math.min(600, vw * 0.48);
  const targetMaxH = mobile ? vh - 140 : vh - 130;
  const scale = Math.max(1.45, Math.min(2.2, targetMaxW / rect.width, targetMaxH / rect.height));
  // Anchor transform at the left wall mount joint (0%, 76%) so the arm stays attached to the left edge
  const dx = Math.round(-4 - rect.left);
  const naturalTop = rect.top - (scale - 1) * rect.height * 0.76;
  const minTop = mobile ? 86 : 94;
  const maxTop = vh - (mobile ? 18 : 24) - scale * rect.height;
  const targetTop = Math.max(minTop, Math.min(maxTop, naturalTop));
  const dy = Math.round(targetTop - naturalTop);
  return {
    x: dx,
    y: dy,
    scale: Number(scale.toFixed(3)),
  };
}

export function PatientMonitor({ emergency, gradable, pulse = false, trace, vitals }: PatientMonitorProps) {
  const monitorRef = useRef<HTMLDivElement>(null);
  const [extended, setExtended] = useState(false);
  const [extendTransform, setExtendTransform] = useState<ExtendTransform>({ x: 260, y: 20, scale: 2.05 });

  const openExtend = () => {
    const el = monitorRef.current;
    if (el && typeof window !== 'undefined') {
      // Measure un-transformed resting bounds so extend vector works cleanly from any viewport or stage
      const rect = el.getBoundingClientRect();
      setExtendTransform(computeExtendTransform(rect));
    }
    setExtended(true);
  };

  const closeExtend = useCallback(() => {
    setExtended(false);
  }, []);

  const toggleExtend = () => {
    if (extended) closeExtend();
    else openExtend();
  };

  useEffect(() => {
    if (!extended) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        closeExtend();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [extended, closeExtend]);

  const { clip } = React.useContext(Playback);
  const statusText = emergency ? 'ALARM' : pulse ? 'UPDATED' : 'LIVE';
  const footerText = gradable
    ? (emergency ? '● ALARM ACTIVE · CHECK VITALS' : '● BEDSIDE TELEMETRY · SYNC')
    : '● ข้อมูลสถานการณ์ฝึก · เอกสารทีม';

  return (
    <>
      {extended && <div className="monitor-extend-scrim" onClick={closeExtend} aria-hidden="true" />}
      <div
        ref={monitorRef}
        className={`monitor ${emergency ? 'monitor-alarm' : ''} ${pulse ? 'monitor-ping' : ''} ${extended ? 'is-extended' : ''}`}
        style={extended ? {
          ['--monitor-dx' as string]: `${extendTransform.x}px`,
          ['--monitor-dy' as string]: `${extendTransform.y}px`,
          ['--monitor-scale' as string]: String(extendTransform.scale),
        } : undefined}
        aria-label="Patient Monitor"
      >
        <MonitorHousing emergency={emergency}/>
        <div className="monitor-screen">
          <div className="monitor-title"><Activity size={14}/> PATIENT MONITOR <span>{statusText}</span></div>
          <div className="wave-label">ECG · ภาพประกอบ</div>
          {clip ? <RhythmVideo compact /> : trace?<CanvasEKG rhythm={trace.rhythm} heartRate={trace.heartRate} height={60} enableAudioBeep={false} className="monitor-trace"/>:<div className="monitor-no-trace">ECG · ดูค่าชีพจรบนจอ</div>}
          <div className="vital-large vital-hr"><span>HR <small>bpm</small></span><b>{formatVital(vitals.hr)}</b></div>
          <div className="vital-large vital-spo2 oxygen"><span>SpO₂ <small>%</small></span><b>{formatVital(vitals.spo2, '%')}</b></div>
          <div className="vital-small">
            <div className="vital-nibp"><span>NIBP <small>mmHg</small></span><b>{formatVital(vitals.bpSystolic)}/{formatVital(vitals.bpDiastolic)}</b></div>
            <div className="vital-rr"><span>RR <small>/min</small></span><b>{formatVital(vitals.rr)}</b></div>
          </div>
          <div className="monitor-footer">{footerText}</div>
        </div>
        <button
          type="button"
          className="monitor-zoom-btn"
          onClick={toggleExtend}
          aria-expanded={extended}
          aria-label={extended ? 'ย่อหน้าจอมอนิเตอร์' : 'ขยายดูหน้าจอมอนิเตอร์'}
          title={extended ? 'ย่อหน้าจอมอนิเตอร์' : 'ขยายดูหน้าจอมอนิเตอร์'}
        >
          {extended ? <Minimize2 size={10} /> : <Maximize2 size={10} />}
          <span>{extended ? 'ย่อจอ' : 'ขยายจอ'}</span>
        </button>
      </div>
    </>
  );
}
