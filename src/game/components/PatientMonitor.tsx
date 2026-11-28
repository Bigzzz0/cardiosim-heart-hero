import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Activity, Maximize2, X } from 'lucide-react';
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

function formatVital(value: number | null, unit = '') { return value === null ? '—' : `${Math.round(value)}${unit}`; }

export function PatientMonitor({ emergency, gradable, pulse = false, trace, vitals }: PatientMonitorProps) {
  const monitorRef = useRef<HTMLDivElement>(null);
  const closeTimerRef = useRef<number | null>(null);
  const [zoomState, setZoomState] = useState<'closed' | 'open' | 'closing'>('closed');
  const [zoomOrigin, setZoomOrigin] = useState({ x: '-26vw', y: '-4vh' });

  const openZoom = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    const rect = monitorRef.current?.getBoundingClientRect();
    if (rect && typeof window !== 'undefined') {
      const dx = rect.left + rect.width / 2 - window.innerWidth / 2;
      const dy = rect.top + rect.height / 2 - window.innerHeight / 2;
      setZoomOrigin({ x: `${Math.round(dx)}px`, y: `${Math.round(dy)}px` });
    }
    setZoomState('open');
  };

  const closeZoom = useCallback(() => {
    if (zoomState === 'closed' || zoomState === 'closing') return;
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setZoomState('closed');
      return;
    }
    setZoomState('closing');
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      setZoomState('closed');
    }, 210);
  }, [zoomState]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (zoomState !== 'open') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        closeZoom();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [zoomState, closeZoom]);

  const statusText = emergency ? 'ALARM' : pulse ? 'UPDATED' : 'LIVE';
  const footerText = gradable
    ? (emergency ? '● ALARM ACTIVE · CHECK VITALS' : '● BEDSIDE TELEMETRY · SYNC')
    : '● ข้อมูลสถานการณ์ฝึก · เอกสารทีม';

  const portalTarget = typeof document !== 'undefined'
    ? document.querySelector('.storybook-game') ?? document.body
    : null;

  return (
    <div ref={monitorRef} className={`monitor ${emergency?'monitor-alarm':''} ${pulse ? 'monitor-ping' : ''}`} aria-label="Patient Monitor">
      <MonitorHousing emergency={emergency}/>
      <div className="monitor-screen">
        <div className="monitor-title"><Activity size={14}/> PATIENT MONITOR <span>{statusText}</span></div>
        <div className="wave-label">ECG · ภาพประกอบ</div>
        {trace?<CanvasEKG rhythm={trace.rhythm} heartRate={trace.heartRate} height={60} enableAudioBeep={false} className="monitor-trace"/>:<div className="monitor-no-trace">ECG · รอภาพคลื่นจากทีม</div>}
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
        onClick={openZoom}
        aria-label="ขยายดูหน้าจอมอนิเตอร์"
        title="ขยายดูหน้าจอมอนิเตอร์"
      >
        <Maximize2 size={10} /><span>ขยายจอ</span>
      </button>
      {zoomState !== 'closed' && portalTarget && createPortal(
        <div
          className={`modal-backdrop monitor-zoom-backdrop ${zoomState === 'closing' ? 'is-closing' : ''}`}
          style={{
            ['--zoom-origin-x' as string]: zoomOrigin.x,
            ['--zoom-origin-y' as string]: zoomOrigin.y,
          }}
          onClick={closeZoom}
        >
          <section
            className="chart-modal monitor-zoom-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="monitor-zoom-title"
            onClick={event => event.stopPropagation()}
          >
            <div className="chart-header">
              <span><Activity size={16} /> BEDSIDE TELEMETRY MONITOR</span>
              <span className={`monitor-zoom-badge ${emergency ? 'is-alarm' : ''}`}>{statusText}</span>
              <button type="button" onClick={closeZoom} aria-label="ปิดหน้าจอมอนิเตอร์ขยาย"><X size={16} /></button>
            </div>
            <h2 id="monitor-zoom-title">สัญญาณชีพข้างเตียงผู้ป่วย</h2>
            <div className="monitor-zoom-screen">
              <div className="monitor-zoom-ecg">
                {trace ? (
                  <CanvasEKG rhythm={trace.rhythm} heartRate={trace.heartRate} height={116} enableAudioBeep={false} className="monitor-trace monitor-trace-zoom" />
                ) : (
                  <div className="monitor-no-trace">ECG · รอภาพคลื่นจากทีม</div>
                )}
              </div>
              <div className="monitor-zoom-grid">
                <div className="zoom-vital-card is-hr"><span>HR <small>bpm</small></span><b>{formatVital(vitals.hr)}</b></div>
                <div className="zoom-vital-card is-spo2"><span>SpO₂ <small>%</small></span><b>{formatVital(vitals.spo2, '%')}</b></div>
                <div className="zoom-vital-card is-nibp"><span>NIBP <small>mmHg</small></span><b>{formatVital(vitals.bpSystolic)}/{formatVital(vitals.bpDiastolic)}</b></div>
                <div className="zoom-vital-card is-rr"><span>RR <small>/min</small></span><b>{formatVital(vitals.rr)}</b></div>
              </div>
            </div>
          </section>
        </div>,
        portalTarget,
      )}
    </div>
  );
}
