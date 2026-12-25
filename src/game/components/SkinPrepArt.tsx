import { memo, useId } from 'react';
import type { ECGPreparationStep } from '../types';
import { PinchHand } from './CareHands';

/** Beads of sweat around a site, in thousandths of the chest width. */
const beads = [[-29, -15, 12], [17, -27, 9], [31, 9, 13], [-13, 27, 10], [2, 0, 7]] as const;
const bead = (r: number) => `M0 ${-r * 1.45}C${r * .35} ${-r * .8} ${r} ${-r * .35} ${r} ${r * .25}A${r} ${r} 0 0 1 ${-r} ${r * .25}C${-r} ${-r * .35} ${-r * .35} ${-r * .8} 0 ${-r * 1.45}Z`;

/** Paints shared by every site; they live once in the chest drawing. */
export const SkinPaints = memo(function SkinPaints({ id }: { id: string }) {
  return <defs>
    <radialGradient id={`${id}-bead`} cx=".36" cy=".34" r=".8"><stop stopColor="#f4fcff"/><stop offset=".45" stopColor="#a5ddf8"/><stop offset="1" stopColor="#4a9fd6"/></radialGradient>
    <radialGradient id={`${id}-wet`} cx=".45" cy=".4" r=".6"><stop stopColor="#e9f9ff" stopOpacity=".85"/><stop offset=".7" stopColor="#b4e4fb" stopOpacity=".7"/><stop offset="1" stopColor="#8fd2f5" stopOpacity=".45"/></radialGradient>
    <radialGradient id={`${id}-gel`} cx=".36" cy=".28" r=".85"><stop stopColor="#d8f3ff"/><stop offset=".4" stopColor="#74c4f4"/><stop offset="1" stopColor="#2b7fce"/></radialGradient>
    <linearGradient id={`${id}-star`} x1=".2" y1="0" x2=".7" y2="1"><stop stopColor="#fffbd0"/><stop offset=".5" stopColor="#ffdc5c"/><stop offset="1" stopColor="#f7a631"/></linearGradient>
  </defs>;
});

export const SweatBeads = memo(function SweatBeads({ id }: { id: string }) {
  return <>{beads.map(([x, y, r]) => <g key={x} transform={`translate(${x} ${y})`}>
    <ellipse cx={r * .15} cy={r * 1.2} rx={r * .85} ry={r * .3} fill="#7d3f2c" opacity=".2"/>
    <path d={bead(r)} fill={`url(#${id}-bead)`} stroke="#2f7fb8" strokeWidth="2.2" strokeLinejoin="round"/>
    <path d={`M${r * .55} ${r * .35}A${r * .62} ${r * .62} 0 0 1 ${-r * .1} ${r * .84}`} fill="none" stroke="#e8f8ff" strokeWidth={r * .2} strokeLinecap="round"/>
    <ellipse cx={-r * .36} cy={-r * .1} rx={r * .22} ry={r * .36} transform={`rotate(24 ${-r * .36} ${-r * .1})`} fill="#fff"/>
  </g>)}</>;
});

export const WetSheen = memo(function WetSheen({ id }: { id: string }) {
  return <>
    <path d="M-37-6C-37-26-18-33 1-31S37-22 38-3 24 29 4 31-37 15-37-6Z" fill={`url(#${id}-wet)`}/>
    <path d="M-27-7Q-23-21-7-24M2-25l5 .6M27 6Q22 19 8 23" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round"/>
  </>;
});

export const GelDab = memo(function GelDab({ id }: { id: string }) {
  return <g className="skin-prep-pop">
    <ellipse cx="2" cy="16" rx="23" ry="9" fill="#7d3f2c" opacity=".24"/>
    <path d="M-23 4C-25-8-14-13-8-19-4-24 1-28 5-27 8-26 6-21 11-17 19-12 25-5 23 5 21 17 9 21-1 21S-21 15-23 4Z" fill={`url(#${id}-gel)`} stroke="#1f5f9f" strokeWidth="3" strokeLinejoin="round"/>
    <path d="M17 5Q14 14 3 15.500" fill="none" stroke="#c9efff" strokeWidth="3.4" strokeLinecap="round"/>
    <path d="M-14 1Q-13-7-5-12" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round"/><circle cx="-13" cy="9" r="2.6" fill="#fff"/>
  </g>;
});

export const CleanSparkle = memo(function CleanSparkle({ id }: { id: string }) {
  const star = 'M0-27C2.500-8 8-2.500 27 0 8 2.500 2.500 8 0 27-2.500 8-8 2.500-27 0-8-2.500-2.500-8 0-27Z';
  return <g className="skin-prep-pop" strokeLinejoin="round">
    <path d={star} fill="none" stroke="#fff" strokeWidth="11"/><path d={star} fill={`url(#${id}-star)`} stroke="#b8741a" strokeWidth="2.8"/>
    <path d="M-3-10Q-4-4-10-3" fill="none" stroke="#fff" strokeWidth="3.4" strokeLinecap="round"/>
    <g transform="translate(21 -20) scale(.4)"><path d={star} fill="#fff" stroke="#e39a2b" strokeWidth="5"/></g>
  </g>;
});

/** A closed ring of soft lobes. */
const fluff = (radii: readonly number[], squash = 1) => {
  const at = radii.map((r, i) => { const turn = i / radii.length * Math.PI * 2 - 1.4; return [Math.cos(turn) * r, Math.sin(turn) * r * squash]; });
  return `M${at[0].map(n => n.toFixed(1))}` + at.map((from, i) => {
    const to = at[(i + 1) % at.length], bulge = Math.hypot(to[0] - from[0], to[1] - from[1]) * .56;
    return `A${bulge.toFixed(1)} ${bulge.toFixed(1)} 0 0 1 ${to.map(n => n.toFixed(1)).join(' ')}`;
  }).join('') + 'Z';
};
const COTTON = fluff([19, 20.5, 18.5, 20, 21, 19, 20.5, 18.5, 20], .92);

// The hand reaches in from the upper left: the sites still to do always lie to the right or below.
const reach = (x: number, y: number, turn: number, size: number) => `translate(${x} ${y}) rotate(${turn}) scale(${-size} ${size})`;
const grip = { cotton: reach(-9, -8, 62, .62), alcohol: reach(-13, -8, 62, .62), gel: reach(-31, -27, 62, .62) };

/** What the player holds. The working point is 0,0 and one unit is one pixel. */
export const HeldPrepTool = memo(function HeldPrepTool({ step }: { step: ECGPreparationStep }) {
  const id = useId(), hand = grip[step];
  return <svg viewBox="-32 -28 64 56" stroke="#22496b" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" fill="none">
    <defs>
      <radialGradient id={`${id}-cotton`} cx=".36" cy=".28" r=".85"><stop stopColor="#fff"/><stop offset=".55" stopColor="#f6fbff"/><stop offset="1" stopColor="#b9d3e8"/></radialGradient>
      <linearGradient id={`${id}-gauze`} x1=".1" y1="0" x2=".8" y2="1"><stop stopColor="#fff"/><stop offset=".45" stopColor="#dcf3ff"/><stop offset="1" stopColor="#86cbf2"/></linearGradient>
      <linearGradient id={`${id}-tube`} x1="0" x2="1"><stop stopColor="#16368a"/><stop offset=".28" stopColor="#4b7be2"/><stop offset=".55" stopColor="#2450b4"/><stop offset="1" stopColor="#142f7b"/></linearGradient>
      <linearGradient id={`${id}-cap`} x1="0" x2="1"><stop stopColor="#a9bccd"/><stop offset=".35" stopColor="#fff"/><stop offset="1" stopColor="#8fa6ba"/></linearGradient>
    </defs>
    {step !== 'gel' && <ellipse cx="3" cy="13" rx="23" ry="12" fill="#5a2c22" stroke="none" opacity=".2"/>}
    <PinchHand layer="back" transform={hand}/>
    {step === 'cotton' && <>
      <path d={COTTON} fill={`url(#${id}-cotton)`}/>
      <path d="M-13 9q4 6 10 3 6 5 12-1 5 0 6-5" stroke="#a5c3da" strokeWidth="2"/>
      <path d="M-6-3q2-5 7-3M7-7q5-1 6 4M-1 5q4 2 7-1" stroke="#c1d6e6" strokeWidth="1.8"/>
      <path d="M-9-11q5-5 11-3" stroke="#fff" strokeWidth="3"/>
    </>}
    {step === 'alcohol' && <g transform="rotate(-9)">
      <path d="M-18-13Q0-17 19-13 22-12 22-8 20 2 22 13 22 17 18 17 0 14-17 18-21 18-21 14-19 1-21-9-21-12-18-13Z" fill="#a9d6ef"/>
      <path d="M-19-17Q0-20 17-17 20-16 20-12 18-2 20 8 20 12 16 12 0 10-17 13-20 13-20 9-18-3-21-13-21-16-19-17Z" fill={`url(#${id}-gauze)`}/>
      <path d="M-12-15V10M-4-16V10M4-16V9M12-15V9M-18-9H18M-17-2H17M-17 5H18" stroke="#8fc4e2" strokeWidth="1" opacity=".75"/>
      <path d="M-19-4Q-6 1 3-3T19-5V8Q19 11 16 11 0 9-17 12-19 12-19 9Z" fill="#5fb8ec" stroke="none" opacity=".34"/>
      <path d="M6 6q6 1 9-4" stroke="#fff" strokeWidth="2.6"/>
      <path d="M15 16q4.600 5 0 7.500-4.600-2.500 0-7.500Z" fill="#a8e2ff" strokeWidth="1.8"/>
    </g>}
    {step === 'gel' && <g transform="rotate(-49)">
      <path d="M-3-1-3.500-9H3.500L3-1Q0 .8-3-1Z" fill={`url(#${id}-cap)`} strokeWidth="2"/>
      <path d="M-5-9H5L11.500-18H-11.500Z" fill={`url(#${id}-cap)`} strokeWidth="2.2"/>
      <path d="M-11.500-18Q0-15.500 11.500-18L15-66H-15Z" fill={`url(#${id}-tube)`}/>
      <path d="M-15.500-72H15.500V-65.500H-15.500Z" fill="#eaf3fb" strokeWidth="2.2"/><path d="M-10-71v4M-5-71v4M0-71v4M5-71v4M10-71v4" stroke="#8ba7c0" strokeWidth="1.2"/>
      <path d="M-8-22-10.500-61" stroke="#a9c8ff" strokeWidth="2.6" opacity=".8"/>
      <path d="M3-21V-27L-3-30 9-34 1-38V-60" stroke="#fff" strokeWidth="1.8"/>
    </g>}
    <PinchHand layer="front" transform={hand}/>
  </svg>;
});
