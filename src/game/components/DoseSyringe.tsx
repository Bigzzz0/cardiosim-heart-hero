import React, { useEffect, useRef, useState } from 'react';
import { reducedMotion } from '../../course/preferences';
import { airOut, BUBBLES, dropsOut } from '../ampoule';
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
  const left = 1 - ratio * .82;
  return <GameArt className="dose-art" viewBox={`0 0 ${DOSE.width} ${DOSE.height}`}>{({ blue, steel, pearl, pink }) => <>
    <defs><clipPath id={clip}><rect x={barrel} y={top + 3} width={scale + 7} height={bottom - top - 6} rx="6"/></clipPath></defs>
    {/* The ampoule leans in to meet the needle, then steps aside for the bubbles. */}
    <g className="dose-ampoule" data-away={clearing || undefined}>
      <g transform={`translate(66 ${middle}) rotate(66) scale(.86)`}>
        <path d="M-9 0Q-10 14-22 24Q-31 32-31 44V96Q-31 108-19 108H19Q31 108 31 96V44Q31 32 22 24Q10 14 9 0Z" fill={pearl}/>
        <path d={`M-27 ${46 + (1 - left) * 40}Q-12 ${40 + (1 - left) * 40} 0 ${46 + (1 - left) * 40}T27 ${44 + (1 - left) * 40}V94Q27 104 17 104H-17Q-27 104-27 94Z`} fill={blue} stroke="none"/>
        <path d="M-20 46V92" stroke="#fff" strokeWidth="5"/>
        <path d="M-5 62H5V71H14V81H5V90H-5V81H-14V71H-5Z" fill={pink} strokeWidth="2"/>
      </g>
    </g>
    <path d={`M50 ${middle}H84`} strokeWidth="5"/><path d={`M52 ${middle}H82`} stroke="#eaf6ff" strokeWidth="1.8"/>
    {Math.abs(speed) > .04 && !clearing && <path className="dose-stream" d={`M50 ${middle}H112`} stroke="#7fdcff" strokeWidth="3" strokeDasharray="7 9"/>}
    <path d={`M74 ${middle - 7}L100 ${middle - 17}V${middle + 17}L74 ${middle + 7}Z`} fill={blue}/>
    <rect x={barrel - 3} y={top} width={scale + 13} height={bottom - top} rx="10" fill={pearl}/>
    {/* Rod and thumb rest move with the seal. */}
    <rect x={seal + 6} y={middle - 9} width={Math.max(8, handle - seal - 4)} height="18" rx="4" fill={steel} strokeWidth="3"/>
    <rect className="dose-thumb" x={handle} y={middle - 27} width="17" height="54" rx="8" fill={pink}/>
    <path d={`M${handle + 6} ${middle - 17}v15`} stroke="#fff" strokeWidth="3"/>
    <g clipPath={`url(#${clip})`}>
      <rect x={barrel} y={top} width={scale + 10} height={bottom - top} fill="#e8f7ff" fillOpacity=".5" stroke="none"/>
      <path d={`M${barrel + air} ${top}H${liquid}Q${liquid + wave} ${middle} ${liquid} ${bottom}H${barrel + air}${air ? `Q${barrel + air - 8} ${middle} ${barrel + air} ${top}` : ''}Z`} fill={blue} stroke="none"/>
      <path d={`M${barrel + air + 3} ${top + 9}Q${(barrel + liquid) / 2} ${top + 9 + wave} ${liquid - 4} ${top + 9}`} stroke="#fff" strokeOpacity=".75" strokeWidth="4"/>
      {!clearing && ratio > .04 && [0, 1, 2].map(i => <circle key={i} className="dose-fizz" cx={barrel + 16 + i * 25 * Math.max(.4, ratio)} cy={middle + 8 - i * 7} r={2.2 + i * .5} fill="#fff" fillOpacity={Math.min(.9, Math.abs(speed) * 1.6)} stroke="none"/>)}
      <rect x={seal - 4} y={top + 1} width="13" height={bottom - top - 2} rx="4" fill="#24405f" strokeWidth="2.4"/>
      <path d={`M${seal + 1} ${top + 8}V${bottom - 14}`} stroke="#6c93b8" strokeWidth="2.4"/>
    </g>
    {clearing && BUBBLES.map((bubble, i) => {
      const free = i < loose;
      const spot = free ? { x: barrel + 10, y: top + 13 } : { x: barrel + 12 + bubble.at * (ratio * scale - 26), y: top + bubble.y * (bottom - top) };
      return <g key={bubble.at} className="dose-bubble" data-free={free || undefined} style={{ transform: `translate(${spot.x}px, ${spot.y}px)` }}>
        <circle r={bubble.r} fill="#f1fbff" stroke="#2f7fb6" strokeWidth="2"/><circle cx={-bubble.r * .32} cy={-bubble.r * .36} r={bubble.r * .28} fill="#fff" stroke="none"/>
      </g>;
    })}
    <rect x={barrel - 3} y={top} width={scale + 13} height={bottom - top} rx="10"/>
    <path d={`M${barrel + 8} ${bottom - 7}H${barrel + scale - 6}`} stroke="#fff" strokeOpacity=".8" strokeWidth="3"/>
    <rect x={barrel + scale + 9} y={top - 14} width="13" height={bottom - top + 28} rx="6" fill={steel}/>
    {Array.from({ length: Math.round(scaleMax * 5) + 1 }, (_, i) => {
      const whole = i % 5 === 0;
      return <path key={i} d={`M${x(i / (scaleMax * 5))} ${bottom - 1}v${whole ? -19 : -10}`} stroke="#1f3d60" strokeWidth={whole ? 2.6 : 1.5}/>;
    })}
    {clearing && Array.from({ length: Math.max(1, dropsOut(pushed)) }, (_, i) => i < dropsOut(pushed) && <path key={i} className="dose-drop" data-falling={i < dropsOut(pushed) - 1 || undefined}
      d={`M49 ${middle - 2}c5 7 7 10 7 14a7 7 0 0 1-14 0c0-4 2-7 7-14Z`} fill="#7fdcff" strokeWidth="2.6"/>)}
  </>}</GameArt>;
}
