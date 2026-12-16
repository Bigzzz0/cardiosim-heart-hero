import React from 'react';
import { ASSETS } from '../../constants/assets';
import './bedside-display.css';

/** Supplied artwork beneath live, accessible readings, anchored to a bedside wall bracket. */
export function MonitorHousing({ emergency }: { emergency: boolean }) {
  return (
    <>
      <svg className="monitor-wall-mount" viewBox="0 0 44 120" fill="none" aria-hidden="true">
        <rect x="0" y="6" width="24" height="108" rx="6" fill="#d9eaf3" stroke="#3c4b52" strokeWidth="3.5" />
        <rect x="5" y="12" width="6" height="96" rx="3" fill="#f7fcff" opacity="0.88" />
        <circle cx="13" cy="24" r="4" fill="#89a8ba" stroke="#3c4b52" strokeWidth="2" />
        <circle cx="13" cy="60" r="4.5" fill="#9bc0d4" stroke="#3c4b52" strokeWidth="2" />
        <circle cx="13" cy="96" r="4" fill="#89a8ba" stroke="#3c4b52" strokeWidth="2" />
      </svg>
      <img className="monitor-housing" src={ASSETS.handover.monitorWithArm} alt="" aria-hidden="true" data-alarm={emergency} draggable={false} />
    </>
  );
}
