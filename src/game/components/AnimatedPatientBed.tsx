import {reducedMotion} from '../../course/preferences';
import React, { useEffect, useState } from 'react';
import { ASSETS } from '../../constants/assets';

export type BedPostureMode = 'low' | 'semi_fowler' | 'high_fowler';

interface AnimatedPatientBedProps {
  posture?: BedPostureMode;
  breathing?: 'normal' | 'labored' | 'severe';
  interactive?: boolean;
  onSelectPosture?: (posture: BedPostureMode) => void;
  className?: string;
}

const POSTURE_ANGLES: Record<BedPostureMode, { bedDeg: number; label: string; angleTag: string }> = {
  low: { bedDeg: -14, label: 'เอนนอนพัก', angleTag: '15° Low' },
  semi_fowler: { bedDeg: 0, label: 'ท่ากึ่งนั่ง', angleTag: '30° Semi-Fowler' },
  high_fowler: { bedDeg: 11.5, label: 'ยกหัวเตียงสูง', angleTag: '75°–90° High Fowler' },
};

/**
 * Web-native articulated hospital bed + breathing patient rig adapted from
 * C:\Users\User\Downloads\rive\patient_bed\scene.rml.
 */
export function AnimatedPatientBed({
  posture = 'semi_fowler',
  breathing = 'normal',
  interactive = false,
  onSelectPosture,
  className = '',
}: AnimatedPatientBedProps) {
  const [localPosture, setLocalPosture] = useState<BedPostureMode>(posture);
  const [blinking, setBlinking] = useState(false);

  useEffect(() => {
    setLocalPosture(posture);
  }, [posture]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (reducedMotion()) return;
    let closeTimer = 0;
    let loopTimer = 0;
    const scheduleBlink = () => {
      loopTimer = window.setTimeout(() => {
        setBlinking(true);
        closeTimer = window.setTimeout(() => {
          setBlinking(false);
          scheduleBlink();
        }, 125);
      }, 3600 + Math.random() * 2000);
    };
    scheduleBlink();
    return () => {
      window.clearTimeout(loopTimer);
      window.clearTimeout(closeTimer);
    };
  }, []);

  const pb = ASSETS.patientBed;
  const activePosture = interactive ? localPosture : posture;
  const { bedDeg, label, angleTag } = POSTURE_ANGLES[activePosture];
  const counterPitchDeg = Number((-bedDeg * 0.34).toFixed(2));
  const torsoDeg = Number((bedDeg * 0.9).toFixed(2));
  const pistonDy = Number((-bedDeg * 0.7).toFixed(1));

  const choose = (next: BedPostureMode) => {
    setLocalPosture(next);
    onSelectPosture?.(next);
  };

  return (
    <div className={`patient-bed-rig breathing-${breathing} ${className}`.trim()}>
      <div className="patient-bed-meta">
        <div className="patient-bed-stage-head">
          <span className="patient-bed-badge">{angleTag}</span>
          <b>{label}</b>
        </div>
        {interactive && (
          <div className="patient-bed-controls" role="group" aria-label="ทดลองปรับระดับหัวเตียง">
            {(['low', 'semi_fowler', 'high_fowler'] as const).map(mode => (
              <button
                key={mode}
                type="button"
                className={activePosture === mode ? 'is-active' : ''}
                onClick={() => choose(mode)}
              >
                {POSTURE_ANGLES[mode].label}
              </button>
            ))}
          </div>
        )}
      </div>
      <svg viewBox="360 170 1245 925" className="patient-bed-svg" role="img" aria-label={`เตียงผู้ป่วยปรับระดับ ${label}`}>
        {/* Static Lower Chassis, Wheels & Headboard */}
        <image href={pb.bedWheelLeft} x={450} y={784} width={93} height={155} />
        <image href={pb.bedWheelRight} x={1423} y={953} width={52} height={72} />
        <image href={pb.bedFrameAndHeadboard} x={382} y={419} width={943} height={661} />
        <image href={pb.bedRailFar} x={1015} y={488} width={413} height={160} />

        {/* Articulated Hydraulic Piston Under Mattress */}
        <line
          x1={735}
          y1={792}
          x2={702}
          y2={644 + pistonDy}
          stroke="#64748b"
          strokeWidth={14}
          strokeLinecap="round"
          className="pb-hydraulic"
        />
        <line
          x1={735}
          y1={792}
          x2={716}
          y2={710 + pistonDy * 0.45}
          stroke="#94a3b8"
          strokeWidth={20}
          strokeLinecap="round"
        />

        {/* Backrest Hinge Group (pivots cleanly at Hinge_Near 688, 608) */}
        <g
          className="pb-backrest-hinge"
          style={{ transform: `rotate(${bedDeg}deg)`, transformOrigin: '688px 608px' }}
        >
          <image href={pb.bedRailBackrestFar} x={842} y={220} width={196} height={284} />
          <image href={pb.bedMattress} x={465} y={177} width={985} height={797} />
          <image href={pb.pillow} x={630} y={317} width={374} height={318} />
        </g>

        {/* Patient Body & Counter-Pitched Head Skeleton (Pat_Torso_Pivot 821, 564.5) */}
        <g
          className="pb-torso-pivot"
          style={{ transform: `rotate(${torsoDeg}deg)`, transformOrigin: '821px 564.5px' }}
        >
          <g className="pb-breath-layer">
            <image href={pb.neck} x={739} y={316} width={81} height={76} />
            <image href={pb.topwear} x={704} y={365} width={246} height={213} />
          </g>

          <g
            className="pb-head-counter"
            transform="translate(776, 326)"
            style={{ transform: `translate(776px, 326px) rotate(${counterPitchDeg}deg)` }}
          >
            <g className="pb-head-motion">
              <image href={pb.backHair} x={-69} y={-99} width={150} height={154} />
              <image href={pb.ears} x={-50} y={-20} width={31} height={45} />
              <image href={pb.face} x={-68} y={-104} width={141} height={159} />
              <image href={pb.eyewhiteR} x={-4} y={-22} width={28} height={13} />
              <image href={pb.eyewhiteL} x={42} y={-29} width={21} height={14} />
              <g opacity={blinking ? 0 : 1}>
                <image href={pb.iridesR} x={-2} y={-21} width={26} height={13} />
                <image href={pb.iridesL} x={41} y={-29} width={22} height={16} />
              </g>
              <image
                href={pb.eyelashR}
                x={-14}
                y={-31}
                width={41}
                height={24}
                style={{ transform: blinking ? 'scaleY(0.18)' : 'scaleY(1)', transformOrigin: '6px -19px' }}
              />
              <image
                href={pb.eyelashL}
                x={44}
                y={-33}
                width={22}
                height={12}
                style={{ transform: blinking ? 'scaleY(0.18)' : 'scaleY(1)', transformOrigin: '55px -27px' }}
              />
              <image href={pb.nose} x={36} y={-33} width={19} height={42} />
              <image href={pb.mouth} x={12} y={11} width={47} height={19} />
              <image href={pb.eyebrowR} x={-11} y={-42} width={38} height={17} />
              <image href={pb.eyebrowL} x={41} y={-47} width={25} height={15} />
              <image href={pb.frontHair} x={-50} y={-105} width={118} height={102} />
              <image href={pb.headwear} x={-45} y={-101} width={112} height={96} />
            </g>
          </g>
        </g>

        {/* Patient Blanket stays planted; Hands follow torso softly in lockstep */}
        <image href={pb.blanket} x={724} y={494} width={726} height={433} />
        <g
          className="pb-torso-pivot"
          style={{ transform: `rotate(${torsoDeg * 0.35}deg)`, transformOrigin: '821px 564.5px' }}
        >
          <g className="pb-breath-layer">
            <image href={pb.handwear} x={705} y={371} width={297} height={249} />
          </g>
        </g>

        <g
          className="pb-backrest-hinge"
          style={{ transform: `rotate(${bedDeg}deg)`, transformOrigin: '688px 608px' }}
        >
          <image href={pb.bedRailBackrestNear} x={470} y={267} width={252} height={337} />
        </g>
        <image href={pb.bedRailFront} x={592} y={653} width={620} height={388} />
        <image href={pb.bedFootboard} x={1310} y={566} width={270} height={514} />
        <image href={pb.bedWheelCenter} x={964} y={944} width={150} height={136} />
      </svg>
    </div>
  );
}
