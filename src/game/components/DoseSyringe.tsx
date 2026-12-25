import React, { memo, useEffect, useRef, useState } from 'react';
import { reducedMotion } from '../../course/preferences';
import { airOut, BUBBLES, dropsOut } from '../ampoule';
import { AmpouleBody, OpenRim } from './AmpouleArt';
import { PinchHand } from './CareHands';
import { GameArt } from './GameArt';

/** One drawing for drawing up and for clearing the air. Lengths are in units of this picture. */
export const DOSE = { width: 470, height: 128, barrel: 98, scale: 268, top: 40, bottom: 96 } as const;
const middle = (DOSE.top + DOSE.bottom) / 2, POCKET = 26;

/** The liquid trails the plunger and settles, so a fast pull looks heavy. */
function useSettling(target: number) {
  const [level, setLevel] = useState(target);
  const motion = useRef({ at: target, speed: 0, frame: 0, before: 0, target });
  motion.current.target = target;
  useEffect(() => {
    const now = motion.current;
    if (reducedMotion()) { now.at = target; now.speed = 0; setLevel(target); return; }
    if (now.frame) return;
    now.before = performance.now();
    const step = (time: number) => {
      const seconds = Math.min(.032, Math.max(.001, (time - now.before) / 1000));
      now.before = time;
      now.speed += ((now.target - now.at) * 190 - now.speed * 17) * seconds;
      now.at += now.speed * seconds;
      const resting = Math.abs(now.target - now.at) < .0008 && Math.abs(now.speed) < .006;
      if (resting) { now.at = now.target; now.speed = 0; }
      setLevel(now.at);
      now.frame = resting ? 0 : window.requestAnimationFrame(step);
    };
    now.frame = window.requestAnimationFrame(step);
  }, [target]);
  useEffect(() => () => { window.cancelAnimationFrame(motion.current.frame); motion.current.frame = 0; }, []);
  return { level, speed: motion.current.speed };
}

/** Bevelled needle on its hub. The tip is where the drops leave. */
const Needle = memo(function Needle({ blue, steel }: { blue: string; steel: string }) {
  return <>
    <path d={`M48 ${middle + 2.6}L57 ${middle - 2.6}H80V${middle + 2.6}Z`} fill={steel} strokeWidth="2.2"/>
    <path d={`M59 ${middle - .8}H76`} stroke="#fff" strokeWidth="1.4"/>
    <path d={`M73 ${middle - 5}Q73 ${middle - 7} 75 ${middle - 7.5}L88 ${middle - 11}V${middle - 15}Q88 ${middle - 17} 90 ${middle - 17}H98V${middle + 17}H90Q88 ${middle + 17} 88 ${middle + 15}V${middle + 11}L75 ${middle + 7.5}Q73 ${middle + 7} 73 ${middle + 5}Z`} fill={blue} strokeWidth="3"/>
    <path d={`M79 ${middle - 4}V${middle + 5}M84 ${middle - 5}V${middle + 6}`} stroke="#1f62a8" strokeOpacity=".55" strokeWidth="1.8"/>
    <path d={`M77 ${middle - 5}L86 ${middle - 7.5}M92 ${middle - 12}V${middle - 4}`} stroke="#e9fbff" strokeWidth="2"/>
  </>;
});

/** Glass in front of the medicine: wall, light bands and the scale. */
const Glass = memo(function Glass({ scaleMax, steel }: { scaleMax: number; steel: string }) {
  const { barrel, scale, top, bottom } = DOSE, end = barrel + scale;
  return <>
    <rect x={barrel} y={bottom - 13} width={scale + 7} height="10" rx="4" fill="#1d4f86" fillOpacity=".13" stroke="none"/>
    <path d={`M${barrel + 9} ${top + 7}H${end - 30}q4 0 4 3t-4 3H${barrel + 9}q-4 0-4-3t4-3Z`} fill="#fff" fillOpacity=".72" stroke="none"/>
    <path d={`M${end - 18} ${top + 10}H${end - 8}`} stroke="#fff" strokeOpacity=".72" strokeWidth="5"/>
    <rect x={barrel} y={top + 3} width={scale + 7} height={bottom - top - 6} rx="7" stroke="#8fc0e4" strokeOpacity=".8" strokeWidth="1.6"/>
    <rect x={barrel - 3} y={top} width={scale + 13} height={bottom - top} rx="10"/>
    <rect x={end + 9} y={top - 14} width="13" height={bottom - top + 28} rx="6" fill={steel}/>
    <path d={`M${end + 13.5} ${top - 7}V${bottom - 8}`} stroke="#fff" strokeWidth="2.6"/>
    <path d={`M${end + 18.5} ${top - 4}V${bottom + 7}`} stroke="#4f7da8" strokeOpacity=".6" strokeWidth="2"/>
    {Array.from({ length: Math.round(scaleMax * 5) + 1 }, (_, i) => {
      const whole = i % 5 === 0;
      return <path key={i} d={`M${barrel + i / (scaleMax * 5) * scale} ${bottom - 1}v${whole ? -19 : -10}`} stroke="#1f3d60" strokeWidth={whole ? 2.6 : 1.5}/>;
    })}
  </>;
});

export function DoseSyringe({ ratio, scaleMax, loose, pushed, clearing }: {
  /** Drawn dose as a share of the scale. */ ratio: number; scaleMax: number;
  /** Bubbles already tapped free. */ loose: number; /** Seconds of pushing. */ pushed: number; clearing: boolean;
}) {
  const { level, speed } = useSettling(ratio);
  const clip = React.useId();
  const { barrel, scale, top, bottom } = DOSE, x = (share: number) => barrel + share * scale;
  const air = clearing ? POCKET * loose / BUBBLES.length * (1 - airOut(pushed)) : 0;
  const lost = clearing ? Math.max(0, dropsOut(pushed) - 1) * 4 : 0;
  // The scale reads the same before and after: the gathered air takes its own room and leaves again.
  const seal = x(ratio) + air - lost;
  const liquid = Math.max(barrel, Math.min(seal, x(level) + air - lost));
  const wave = Math.max(-7, Math.min(7, speed * 5));
  const handle = 402 + ratio * 44 + air * .4 - lost * .5;
  return <GameArt className="dose-art" viewBox={`0 0 ${DOSE.width} ${DOSE.height}`}>{({ blue, steel, pearl, pink }) => <>
    <defs><clipPath id={clip}><rect x={barrel} y={top + 3} width={scale + 7} height={bottom - top - 6} rx="6"/></clipPath></defs>
    {/* The ampoule leans in to meet the needle, then steps aside for the bubbles. */}
    <g className="dose-ampoule" data-away={clearing || undefined}>
      <g transform={`translate(66 ${middle}) rotate(66) scale(.86)`}>
        <g transform="translate(-60 -72)"><AmpouleBody pearl={pearl} blue={blue} pink={pink} level={78 + ratio * 34} tilted/><OpenRim/></g>
      </g>
    </g>
    <Needle blue={blue} steel={steel}/>
    {Math.abs(speed) > .04 && !clearing && <path className="dose-stream" d={`M54 ${middle}H112`} stroke="#7fdcff" strokeWidth="3" strokeDasharray="7 9"/>}
    <rect x={barrel - 3} y={top} width={scale + 13} height={bottom - top} rx="10" fill={pearl}/>
    {/* Rod and thumb rest move with the seal. */}
    <rect x={seal + 6} y={middle - 9} width={Math.max(8, handle - seal - 4)} height="18" rx="3" fill={steel} strokeWidth="3"/>
    <path d={`M${seal + 12} ${middle + 3.5}H${handle - 2}`} stroke="#6d93b8" strokeWidth="2"/><path d={`M${seal + 12} ${middle - 4}H${handle - 2}`} stroke="#fff" strokeWidth="2.2"/>
    <PinchHand layer="back" transform={`translate(${handle + 7} ${middle + 4}) rotate(22) scale(.5)`}/>
    <path className="dose-thumb" d={`M${handle + 6} ${middle - 27}q-6 0-6 7v40q0 7 6 7h5q7 0 6-7-3-20 0-40 1-7-6-7Z`} fill={pink}/>
    <path d={`M${handle + 5.5} ${middle - 19}v17`} stroke="#fff" strokeWidth="2.8"/>
    <PinchHand layer="front" transform={`translate(${handle + 7} ${middle + 4}) rotate(22) scale(.5)`}/>
    <g clipPath={`url(#${clip})`}>
      <rect x={barrel} y={top} width={scale + 10} height={bottom - top} fill="#e8f7ff" fillOpacity=".5" stroke="none"/>
      <path d={`M${barrel + air} ${top}H${liquid}Q${liquid + wave} ${middle} ${liquid} ${bottom}H${barrel + air}${air ? `Q${barrel + air - 8} ${middle} ${barrel + air} ${top}` : ''}Z`} fill={blue} stroke="none"/>
      <path d={`M${barrel + air + 3} ${top + 9}Q${(barrel + liquid) / 2} ${top + 9 + wave} ${liquid - 4} ${top + 9}`} stroke="#fff" strokeOpacity=".75" strokeWidth="4"/>
      {!clearing && ratio > .04 && [0, 1, 2].map(i => <circle key={i} className="dose-fizz" cx={barrel + 16 + i * 25 * Math.max(.4, ratio)} cy={middle + 8 - i * 7} r={2.2 + i * .5} fill="#fff" fillOpacity={Math.min(.9, Math.abs(speed) * 1.6)} stroke="none"/>)}
      {/* Rubber stopper: two ribs press on the glass. */}
      <rect x={seal - 3} y={top + 5} width="11" height={bottom - top - 10} rx="2" fill="#1b3450" stroke="none"/>
      <rect x={seal - 4} y={top + 2} width="5.4" height={bottom - top - 4} rx="2.6" fill="#33567c" stroke="#152c45" strokeWidth="1.4"/>
      <rect x={seal + 4} y={top + 2} width="5.4" height={bottom - top - 4} rx="2.6" fill="#33567c" stroke="#152c45" strokeWidth="1.4"/>
      <path d={`M${seal - 1.6} ${top + 8}v18M${seal + 6.4} ${top + 8}v18`} stroke="#8db4d6" strokeWidth="1.6"/>
    </g>
    {clearing && BUBBLES.map((bubble, i) => {
      const free = i < loose;
      const spot = free ? { x: barrel + 10, y: top + 13 } : { x: barrel + 12 + bubble.at * (ratio * scale - 26), y: top + bubble.y * (bottom - top) };
      return <g key={bubble.at} className="dose-bubble" data-free={free || undefined} style={{ transform: `translate(${spot.x}px, ${spot.y}px)` }}>
        <circle r={bubble.r} fill="#f1fbff" stroke="#2f7fb6" strokeWidth="2"/><circle cx={-bubble.r * .32} cy={-bubble.r * .36} r={bubble.r * .28} fill="#fff" stroke="none"/>
      </g>;
    })}
    <Glass scaleMax={scaleMax} steel={steel}/>
    {clearing && Array.from({ length: Math.max(1, dropsOut(pushed)) }, (_, i) => i < dropsOut(pushed) && <path key={i} className="dose-drop" data-falling={i < dropsOut(pushed) - 1 || undefined}
      d={`M49 ${middle - 2}c5 7 7 10 7 14a7 7 0 0 1-14 0c0-4 2-7 7-14Z`} fill="#7fdcff" strokeWidth="2.6"/>)}
  </>}</GameArt>;
}
