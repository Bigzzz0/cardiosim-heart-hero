import React from 'react';
import { ASSETS } from '../../constants/assets';

export type ClinicPropKind = 'edema' | 'syringe' | 'lab' | 'stethoscope' | 'firstaid' | 'chart';

interface AnimatedClinicPropProps {
  kind: ClinicPropKind;
  className?: string;
  label?: string;
}

/**
 * Web-native SVG skeletal prop animations adapted from C:\Users\User\Downloads\rive\clinic_pack\scene.rml.
 * Uses CSS keyframes with reduced-motion fallback so no .riv runtime is needed.
 */
export function AnimatedClinicProp({ kind, className = '', label }: AnimatedClinicPropProps) {
  const uid = React.useId().replace(/:/g, '');
  const syrClipId = `syr-barrel-clip-${uid}`;
  const labClipId = `lab-flask-clip-${uid}`;
  const cm = ASSETS.clinicMotion;

  if (kind === 'edema') {
    return (
      <div className={`clinic-prop-rig clinic-prop-edema ${className}`.trim()} aria-hidden={!label} aria-label={label}>
        <svg viewBox="145 190 735 610" className="clinic-prop-svg" role={label ? 'img' : 'presentation'}>
          <g className="cp-edema-skin-group">
            <image href={cm.edemaSkin} x={162} y={207.5} width={664.5} height={253} />
            <ellipse className="cp-edema-blanch" cx={471} cy={334} rx={82} ry={52} />
            <g transform="translate(471, 334)">
              <image className="cp-edema-dent" href={cm.edemaDent} x={-112.25} y={-101} width={224.5} height={202} />
            </g>
            <ellipse className="cp-edema-ring cp-edema-ring-1" cx={469} cy={322} rx={68} ry={39} />
            <ellipse className="cp-edema-ring cp-edema-ring-2" cx={469} cy={322} rx={83} ry={47} />
          </g>
          <g transform="translate(620, 740)">
            <g className="cp-edema-hand">
              <image href={cm.edemaHand} x={-132.25} y={-238} width={435} height={570.5} />
            </g>
          </g>
        </svg>
      </div>
    );
  }

  if (kind === 'syringe') {
    return (
      <div className={`clinic-prop-rig clinic-prop-syringe ${className}`.trim()} aria-hidden={!label} aria-label={label}>
        <svg viewBox="170 65 680 860" className="clinic-prop-svg" role={label ? 'img' : 'presentation'}>
          <defs>
            <clipPath id={syrClipId}>
              <polygon points="365,248 640,248 605,645 400,645" />
            </clipPath>
          </defs>
          <g className="cp-syringe-tilt">
            <g className="cp-syringe-plunger">
              <image href={cm.syrPlunger} x={241} y={446} width={291.5} height={421} />
            </g>
            <g clipPath={`url(#${syrClipId})`}>
              <g className="cp-syringe-liquid">
                <image href={cm.syrLiquid} x={471.5} y={348} width={117} height={137.5} />
              </g>
              <circle className="cp-syr-bubble cp-syr-bub-1" cx={516} cy={462} r={5} />
              <circle className="cp-syr-bubble cp-syr-bub-2" cx={542} cy={442} r={4} />
              <circle className="cp-syr-bubble cp-syr-bub-3" cx={526} cy={424} r={3.5} />
            </g>
            <image href={cm.syrBarrel} x={313} y={108} width={401} height={622.5} />
            <g transform="translate(708.5, 110.5) rotate(30.7)">
              <g className="cp-syringe-drop">
                <path d="M0,-12 C6,-3 9,3 9,8 A9,9 0 1,1 -9,8 C-9,3 -6,-3 0,-12 Z" fill="#10b981" stroke="#065f46" strokeWidth="2" />
              </g>
            </g>
          </g>
        </svg>
      </div>
    );
  }

  if (kind === 'lab') {
    return (
      <div className={`clinic-prop-rig clinic-prop-lab ${className}`.trim()} aria-hidden={!label} aria-label={label}>
        <svg viewBox="170 90 700 810" className="clinic-prop-svg" role={label ? 'img' : 'presentation'}>
          <defs>
            <clipPath id={labClipId}>
              <path d="M448,260 L578,260 L578,430 L740,715 Q756,745 724,758 L302,758 Q270,745 286,715 L448,430 Z" />
            </clipPath>
          </defs>
          <g className="cp-lab-steam">
            <circle className="cp-steam-dot cp-steam-1" cx={475} cy={175} r={16} />
            <circle className="cp-steam-dot cp-steam-2" cx={520} cy={145} r={14} />
            <circle className="cp-steam-dot cp-steam-3" cx={552} cy={182} r={12} />
          </g>
          <g className="cp-lab-flask-pivot">
            <g clipPath={`url(#${labClipId})`}>
              <g className="cp-lab-liquid-counter">
                <image href={cm.labLiquid} x={242} y={548} width={540} height={290} />
              </g>
              <circle className="cp-lab-bubble cp-lab-bub-1" cx={440} cy={720} r={8} />
              <circle className="cp-lab-bubble cp-lab-bub-2" cx={515} cy={705} r={6} />
              <circle className="cp-lab-bubble cp-lab-bub-3" cx={585} cy={725} r={7} />
            </g>
            <image href={cm.labFlask} x={262.5} y={149} width={568.5} height={744} />
          </g>
        </svg>
      </div>
    );
  }

  if (kind === 'stethoscope') {
    return (
      <div className={`clinic-prop-rig clinic-prop-stetho ${className}`.trim()} aria-hidden={!label} aria-label={label}>
        <svg viewBox="95 95 860 790" className="clinic-prop-svg" role={label ? 'img' : 'presentation'}>
          <ellipse cx={560} cy={835} rx={300} ry={26} fill="rgba(22, 68, 97, 0.12)" />
          <path
            className="cp-stetho-cable"
            d="M 765 676 C 830 705, 875 645, 861 490"
            fill="none"
            stroke="#16212b"
            strokeWidth="21"
            strokeLinecap="round"
          />
          <g className="cp-stetho-tubing">
            <image href={cm.stethoTubing} x={247} y={418} width={538.7} height={421.8} />
          </g>
          <g className="cp-stetho-ear-l">
            <image href={cm.stethoEarL} x={201} y={139} width={158.2} height={351.9} />
            <circle className="cp-ear-wave cp-ear-wave-l" cx={255} cy={160} r={24} />
          </g>
          <g className="cp-stetho-ear-r">
            <image href={cm.stethoEarR} x={85} y={185} width={333.5} height={242.9} />
            <circle className="cp-ear-wave cp-ear-wave-r" cx={115} cy={210} r={24} />
          </g>
          <g transform="translate(878.5, 423.4)">
            <g className="cp-stetho-pulse">
              <circle className="cp-sonar-ring cp-sonar-1" cx={0} cy={0} r={78} />
              <circle className="cp-sonar-ring cp-sonar-2" cx={0} cy={0} r={78} />
              <circle className="cp-sonar-ring cp-sonar-3" cx={0} cy={0} r={78} />
              <g className="cp-stetho-chest">
                <image href={cm.stethoChest} x={-74.3} y={-78.2} width={148.6} height={156.4} />
              </g>
              <path
                className="cp-stetho-heart"
                d="M0,16 C-26,-2 -24,-22 -9,-22 C-2,-22 0,-15 0,-15 C0,-15 2,-22 9,-22 C24,-22 26,-2 0,16 Z"
                fill="#f43f5e"
              />
            </g>
          </g>
        </svg>
      </div>
    );
  }

  if (kind === 'firstaid') {
    return (
      <div className={`clinic-prop-rig clinic-prop-firstaid ${className}`.trim()} aria-hidden={!label} aria-label={label}>
        <svg viewBox="110 130 805 740" className="clinic-prop-svg" role={label ? 'img' : 'presentation'}>
          <g className="cp-box-whole">
            <g className="cp-box-sparkles">
              <path className="cp-spark cp-spark-1" d="M295,237 L300,250 L313,255 L300,260 L295,273 L290,260 L277,255 L290,250 Z" fill="#10b981" />
              <path className="cp-spark cp-spark-2" d="M415,194 L418.5,201.5 L426,205 L418.5,208.5 L415,216 L411.5,208.5 L404,205 L411.5,201.5 Z" fill="#f59e0b" />
              <path className="cp-spark cp-spark-3" d="M640,199 L643.5,206.5 L651,210 L643.5,213.5 L640,221 L636.5,213.5 L629,210 L636.5,206.5 Z" fill="#ec4899" />
            </g>
            <g className="cp-box-supplies">
              <g transform="translate(345, 365) rotate(-24)">
                <g className="cp-supply-thermo">
                  <rect x={-10} y={-55} width={20} height={106} rx={10} fill="#f8fafc" stroke="#334155" strokeWidth="3.5" />
                  <circle cx={0} cy={38} r={9} fill="#ef4444" />
                  <rect x={-3.5} y={-14} width={7} height={52} rx={3.5} fill="#ef4444" />
                </g>
              </g>
              <g transform="translate(495, 345) rotate(-14)">
                <g className="cp-supply-capsule">
                  <rect x={-44} y={-20} width={44} height={40} rx={20} fill="#ef4444" />
                  <rect x={-6} y={-20} width={44} height={40} rx={20} fill="#ffffff" stroke="#cbd5e1" strokeWidth="3" />
                </g>
              </g>
              <g transform="translate(650, 368) rotate(17)">
                <g className="cp-supply-bandage">
                  <rect x={-68} y={-26} width={136} height={52} rx={22} fill="#fde68a" stroke="#92400e" strokeWidth="3.5" />
                  <rect x={-26} y={-17} width={52} height={34} rx={6} fill="#fffbeb" stroke="#d97706" strokeWidth="2.5" />
                </g>
              </g>
            </g>
            <g className="cp-box-lid">
              <image href={cm.boxLid} x={130.15} y={308.15} width={751.4} height={244.8} />
            </g>
            <image href={cm.boxBody} x={153.9} y={370.15} width={720.8} height={573.75} />
          </g>
        </svg>
      </div>
    );
  }

  return (
    <div className={`clinic-prop-rig clinic-prop-chart ${className}`.trim()} aria-hidden={!label} aria-label={label}>
      <svg viewBox="200 70 620 845" className="clinic-prop-svg" role={label ? 'img' : 'presentation'}>
        <image href={cm.chartBoard} x={243.6} y={144} width={536.8} height={748.4} />
        <image href={cm.chartPaper} x={275.1} y={192.5} width={475} height={650.8} />
        <rect x={312} y={386} width={400} height={84} rx={12} fill="#f0f9ff" stroke="#bae6fd" strokeWidth="2.5" />
        <polyline
          className="cp-chart-ecg"
          points="337,428 417,428 437,402 457,444 477,428 557,428 577,400 597,442 617,428 687,428"
          fill="none"
          stroke="#0284c7"
          strokeWidth="4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <g className="cp-chart-checks" stroke="#10b981" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <polyline className="cp-check cp-check-1" points="326,525 331,531 341,519" />
          <polyline className="cp-check cp-check-2" points="326,595 331,601 341,589" />
          <polyline className="cp-check cp-check-3" points="326,665 331,671 341,659" />
        </g>
        <g fill="#475569">
          <rect x={358} y={518} width={220} height={14} rx={7} opacity="0.22" />
          <rect x={358} y={588} width={250} height={14} rx={7} opacity="0.22" />
          <rect x={358} y={658} width={190} height={14} rx={7} opacity="0.22" />
        </g>
        <g transform="translate(620, 740) rotate(-8)">
          <g className="cp-chart-stamp">
            <rect x={-64} y={-22} width={128} height={44} rx={10} fill="#ecfdf5" stroke="#10b981" strokeWidth="3.5" />
            <text x={0} y={5} textAnchor="middle" fill="#059669" fontSize="18" fontWeight="800">
              ✓ บันทึกแล้ว
            </text>
          </g>
        </g>
        <g className="cp-chart-clip">
          <image href={cm.chartClip} x={365.2} y={88} width={285.4} height={141.75} />
        </g>
      </svg>
    </div>
  );
}
