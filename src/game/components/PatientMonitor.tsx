import { Playback, RhythmVideo } from './RhythmVideo';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Activity, Maximize2, Minimize2 } from 'lucide-react';
import { MonitorHousing } from './MonitorHousing';
import { reducedMotion } from '../../course/preferences';
import './bedside-ux.css';
import './short-monitor.css';
import { CanvasEKG } from '../../components/ekg/CanvasEKG';
import { isPhone, uiScale } from '../screen';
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

function computeExtendTransform(rect: Pick<DOMRect, 'left' | 'top' | 'height' | 'width'>): ExtendTransform {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const mobile = isPhone(vw, vh);
  const targetMaxW = mobile ? vw - 24 : Math.min(600 * uiScale(), vw * 0.48);
  const targetMaxH = mobile ? vh - 140 : vh - 130;
  const scale = Math.max(1, Math.min(2.2, targetMaxW / rect.width, targetMaxH / rect.height));
  // Anchor transform at the left wall mount joint (0%, 76%) so the arm stays attached to the left edge
  const dx = Math.round(-4 - rect.left);
  const naturalTop = rect.top - (scale - 1) * rect.height * 0.76;
  const minTop = mobile ? 86 : 94 * uiScale();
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
  const { clip, paused } = React.useContext(Playback);
  const screenId = React.useId();
  const zoomRef = useRef<HTMLButtonElement>(null);
  const monitorRef = useRef<HTMLDivElement>(null);
  const [extended, setExtended] = useState(false);
  const [returning, setReturning] = useState(false);
  const [extendTransform, setExtendTransform] = useState<ExtendTransform>({ x: 260, y: 20, scale: 2.05 });

  React.useLayoutEffect(() => {
    const el = monitorRef.current;
    if (!extended || !el) return;
    function fit() {
      if (!el?.offsetWidth || !el.offsetHeight) return;
      // Measuring transformed bounds would multiply the current zoom each
      // time the screen rotates or the animated mount changes size.
      const origin = el.offsetParent?.getBoundingClientRect();
      setExtendTransform(computeExtendTransform({
        width: el.offsetWidth, height: el.offsetHeight,
        left: (origin?.left ?? 0) + el.offsetLeft,
        top: (origin?.top ?? 0) + el.offsetTop,
      }));
    }
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [extended]);

  const closeExtend = useCallback(() => {
    setReturning(!reducedMotion());
    setExtended(false);
  }, []);

  const toggleExtend = () => {
    if (extended) closeExtend();
    else {
      // Some touch browsers don't focus buttons on tap. Keep subsequent
      // keyboard input inside the inspector until the player leaves it.
      zoomRef.current?.focus({ preventScroll: true });
      setReturning(false);
      setExtended(true);
    }
  };

  React.useLayoutEffect(() => {
    if (!returning) return;
    // Hold the stacking layer only until the actual motion finishes. A
    // resize or live reduced-motion change can cancel it instead of ending it.
    const motions = monitorRef.current?.getAnimations?.().filter(animation =>
      ('transitionProperty' in animation && animation.transitionProperty === 'transform') ||
      ('animationName' in animation && animation.animationName === 'monitor-mobile-return')) ?? [];
    if (!motions.length) {
      setReturning(false);
      return;
    }
    let current = true;
    void Promise.allSettled(motions.map(animation => animation.finished)).then(() => {
      if (current) setReturning(false);
    });
    return () => { current = false; };
  }, [returning]);

  useEffect(() => {
    // Opening pause or the chart takes precedence over monitor inspection.
    if (paused) {
      setReturning(false);
      setExtended(false);
      return;
    }
    if (!extended) return;
    const closeOutside = (event: FocusEvent) => {
      if (event.target instanceof Node && !monitorRef.current?.contains(event.target)) closeExtend();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        closeExtend();
        zoomRef.current?.focus({ preventScroll: true });
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('focusin', closeOutside);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('focusin', closeOutside);
    };
  }, [extended, paused, closeExtend]);

  const statusText = emergency ? 'ALARM' : pulse ? 'UPDATED' : 'LIVE';
  const footerText = gradable
    ? (emergency ? '● ALARM ACTIVE · CHECK VITALS' : '● BEDSIDE TELEMETRY · SYNC')
    : '● ข้อมูลสถานการณ์ฝึก · เอกสารทีม';

  return (
    <>
      {(extended || returning) && <div className={`monitor-extend-scrim ${returning ? 'is-returning' : ''}`}
        onClick={extended ? closeExtend : undefined} aria-hidden="true" />}
      <div
        ref={monitorRef}
        className={`monitor ${emergency ? 'monitor-alarm' : ''} ${pulse ? 'monitor-ping' : ''} ${extended || returning ? 'is-extended' : ''} ${returning ? 'is-returning' : ''}`}
        style={extended ? {
          ['--monitor-dx' as string]: `${extendTransform.x}px`,
          ['--monitor-dy' as string]: `${extendTransform.y}px`,
          ['--monitor-scale' as string]: String(extendTransform.scale),
        } : undefined}
        role="region"
        aria-label="Patient Monitor"
        onKeyDown={event => {
          // Preserve native Tab and button activation, but never send an
          // inspection key to the ward (e.g. a scored hint or tool shortcut).
          if (extended) event.stopPropagation();
        }}
      >
        <MonitorHousing emergency={emergency}/>
        <div id={screenId} className="monitor-screen">
          <div className="monitor-title"><Activity size={14}/> PATIENT MONITOR <span>{statusText}</span></div>
          <div className="wave-label">ECG · ภาพประกอบ</div>
          {clip ? <RhythmVideo compact /> : trace?<CanvasEKG paused={paused} rhythm={trace.rhythm} heartRate={trace.heartRate} height={60} enableAudioBeep={false} className="monitor-trace"/>:<div className="monitor-no-trace">ECG · ดูค่าชีพจรบนจอ</div>}
          <div className="vital-large vital-hr"><span>HR <small>bpm</small></span><b>{formatVital(vitals.hr)}</b></div>
          <div className="vital-large vital-spo2 oxygen" data-observed={vitals.spo2 !== null}><span>SpO₂ <small>%</small></span><b aria-label={vitals.spo2 === null ? 'SpO₂ ยังไม่วัด' : undefined}>{formatVital(vitals.spo2, '%')}</b></div>
          <div className="vital-small">
            <div className="vital-nibp" data-observed={vitals.bpSystolic !== null}><span>NIBP <small>mmHg</small></span><b aria-label={vitals.bpSystolic === null ? 'NBP ยังไม่วัด' : undefined}>{vitals.bpSystolic === null ? '—' : `${formatVital(vitals.bpSystolic)}/${formatVital(vitals.bpDiastolic)}`}</b></div>
            <div className="vital-rr"><span>RR <small>/min</small></span><b>{formatVital(vitals.rr)}</b></div>
          </div>
          <div className="monitor-footer">{footerText}</div>
        </div>
        <button
          type="button"
          className="monitor-zoom-btn"
          ref={zoomRef}
          aria-controls={screenId}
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
