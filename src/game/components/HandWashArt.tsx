import { memo, type Ref } from 'react';
import { BONES, HAND_AXIS, STAGE, type Side } from '../handScrub';
import { Skin, skins } from './CareHands';
import { GameArt } from './GameArt';
import { wash } from './handShapes';

type Bone = readonly [number, number, number, number, number];
const fingers = [BONES.index, BONES.middle, BONES.ring, BONES.little, BONES.thumb] as Bone[];
/** Straight up the finger, for nails and pads. */
const along = ([x1, y1, x, y]: Bone) => `translate(${x} ${y}) rotate(${(Math.atan2(y - y1, x - x1) * 180 / Math.PI + 90).toFixed(1)})`;

/** The left hand, palm side. The back is the same shape turned around its own middle line. */
const Hand = memo(function Hand({ side }: { side: Side }) {
  const { line } = skins[side];
  return <g strokeLinecap="round" fill="none">
    <Skin shape={wash} tone={side}/>
    {side === 'palm' ? <>
      <g stroke="none" fill="#ff9d92" fillOpacity=".3">
        {fingers.map((bone, i) => <ellipse key={i} transform={along(bone)} cy="1" rx={bone[4] * .3} ry={bone[4] * .4}/>)}
        <path d="M50 118Q62 116 71 128 80 143 72 156 62 158 55 146 46 134 50 118Z"/><path d="M116 116Q123 128 115 144 108 154 102 148 100 134 107 122Z"/>
        <ellipse cx="82" cy="106" rx="24" ry="6.5" fillOpacity=".2"/>
      </g>
      <g stroke="#fff" strokeOpacity=".6" strokeWidth="2.4">{fingers.map((bone, i) => <path key={i} transform={along(bone)} d="M-3.5-4Q-2-6.5 1-6.5"/>)}</g>
      <g stroke={line} strokeWidth="2.1"><path d="M56 113Q66 118 72 130 77 142 73 155"/><path d="M57 111Q74 116 86 126 96 134 107 136"/><path d="M117 111Q106 119 94 114 83 109 76 100"/></g>
      <g stroke={line} strokeOpacity=".75" strokeWidth="1.7"><path d="M52 70q6 1 12-3M50 55q5 1 10-2M75 62q6 2 12 0M75 45q5.5 2 11 0M95 66q6 2 12 1M97 51q5 2 10 1M114 80q5 3 10 3M118 70q4 3 9 3M40 122q5-2 8-8M75 162q12 4 25 0"/></g>
    </> : <>
      {fingers.map((bone, i) => <g key={i} transform={`${along(bone)} scale(${bone[4] / 20})`}>
        <path d="M-5.5-3Q-5-8.5 0-8.500T5.5-3V2.500Q5 7 0 7T-5.5 2.500Z" fill="#ffe3dc" stroke={line} strokeWidth="1.5"/>
        <path d="M-5.3-3.500Q-4.5-8.3 0-8.300T5.3-3.500Q0-6-5.3-3.500Z" fill="#fff"/><path d="M-2.8-1.500V2.5" stroke="#fff" strokeWidth="1.8"/>
      </g>)}
      <g stroke={line} strokeWidth="1.8"><path d="M54 70q5-3.5 11 0M55 73.500q4.5-2 9 0M75 62q6-3.5 12 0M76.5 65.500q4.5-2 9 0M96 66q5.5-3.5 11 0M97.5 69.500q4-2 8 0M115 81q5-2.5 9 1M44 116q5-1 7-6"/></g>
      <g fill={skins.back.shade} fillOpacity=".5" stroke="none"><ellipse cx="66" cy="101" rx="6.5" ry="4"/><ellipse cx="83" cy="97" rx="7" ry="4"/><ellipse cx="100" cy="99" rx="6.5" ry="4"/><ellipse cx="113" cy="107" rx="5" ry="3.6"/></g>
      <g stroke={skins.back.light} strokeWidth="2.2"><path d="M61 97q4-3.5 9 0M78 93q5-3.5 10 0M95 95q5-3.5 9 0M109 103q4-3 8 0"/></g>
      <path d="M71 112Q73 128 80 140M85 109V138M100 111Q99 126 92 139" stroke={skins.back.shade} strokeOpacity=".75" strokeWidth="2.6"/>
      <path d="M103 158q5 2 5 7" stroke={line} strokeWidth="1.8"/>
    </>}
    <path d="M61 206V180Q61 171 69 172 88 176 107 172 115 171 115 180V206Z" fill="#fff" stroke="#22496b" strokeWidth="3.4"/>
    <path d="M104 175Q113 172 113 181V206H101Z" fill="#d3e6f5"/>
    <path d="M63 184Q88 190 113 184" stroke="#7fc4f2" strokeWidth="5" strokeLinecap="butt"/>
  </g>;
});

export function WashHands({ side, turning, clean }: { side: Side; turning: boolean; clean: boolean }) {
  // Turning around its own middle line swaps the thumb to the other side, as real hands do.
  const face = side === 'palm' ? 1 : -1;
  const pose = { transform: `translateX(${HAND_AXIS}px) scaleX(${turning ? 0 : face}) translateX(${-HAND_AXIS}px)` };
  return <svg className="wash-hands" data-clean={clean || undefined} viewBox={`0 0 ${STAGE.width} ${STAGE.height}`} aria-hidden="true" strokeLinejoin="round">
    <g className="wash-hand" style={pose}><Hand side={side}/></g>
    <g transform={`translate(${STAGE.width} 0) scale(-1 1)`}><g className="wash-hand" style={pose}><Hand side={side}/></g></g>
  </svg>;
}

/** Tiles, a basin and the tap. The tap follows the player while rinsing. */
export function WashRoom({ tap, pouring }: { tap: Ref<SVGGElement>; pouring: boolean }) {
  return <GameArt className="wash-room" viewBox={`0 0 ${STAGE.width} ${STAGE.height}`}>{({ steel, pearl }) => <>
    <rect width="320" height="200" fill="#d9f1fc" stroke="none"/>
    <path d="M0 0H320M0 40H320M0 80H320M0 120H320M40 0V160M80 0V160M120 0V160M160 0V160M200 0V160M240 0V160M280 0V160" stroke="#fff" strokeWidth="3.4"/>
    <path d="M160 6A150 120 0 0 1 160 200A150 120 0 0 1 160 6" fill="#ffffff8c" stroke="none"/>
    <path d="M-6 158Q160 136 326 158V206H-6Z" fill={pearl} strokeWidth="3"/>
    <path d="M22 171Q160 150 298 171L282 206H38Z" fill="#a9d6ef" stroke="#6fb0d8" strokeWidth="2.4"/>
    <path d="M34 177Q160 160 286 177L276 206H44Z" fill="#c9e8f8" stroke="none"/>
    <path d="M3 164Q24 159 44 156" stroke="#fff" strokeWidth="3.4"/>
    <g stroke="#6fb0d8" strokeWidth="2"><ellipse cx="160" cy="191" rx="15" ry="5" fill="#8fbfdc"/><path d="M152 191h16M160 187.500v7" stroke="#e6f5fd" strokeWidth="1.8"/></g>
    <g ref={tap} className="wash-tap" data-pouring={pouring || undefined} transform="translate(160 0)">
      <path d="M-17-6H17V1Q17 6 11 6H-11Q-17 6-17 1Z" fill={steel} strokeWidth="3"/>
      <path d="M-9 5V14Q-9 20-11 24H11Q9 20 9 14V5Z" fill={steel} strokeWidth="3"/>
      <path d="M5 8V21" stroke="#7f9fbd" strokeWidth="2.6"/>
      <rect x="-13" y="22" width="26" height="8" rx="4" fill={steel} strokeWidth="2.8"/>
      <path d="M-7 27.500H7" stroke="#5d7f9f" strokeWidth="1.8"/>
      <path d="M-4 8V18" stroke="#fff" strokeWidth="3.4"/>
    </g>
  </>}</GameArt>;
}

const coats = [['#c6f08f', '#6fbb3f', '#3f7d29'], ['#dcc3ff', '#9a72e6', '#5a3aa6'], ['#ffd98e', '#f0913f', '#a5561a'], ['#ffc0d8', '#ea5c97', '#9c2a60']] as const;
/** A cheeky germ. Its scared face shows once the soap has reached it. */
export function Germ({ kind }: { kind: number }) {
  const [light, body, ink] = coats[kind % coats.length];
  return <svg viewBox="0 0 60 60" aria-hidden="true" fill="none" stroke={ink} strokeLinecap="round" strokeLinejoin="round">
    <circle cx="30" cy="30" r="28" fill={light} fillOpacity=".5" stroke="none"/>
    <path d="M30 5v8M30 47v8M5 30h8M47 30h8M12 12l6 6M42 42l6 6M48 12l-6 6M18 42l-6 6" strokeWidth="5"/>
    <path d="M30 12c12-1 19 8 18 18s-7 18-18 18-19-8-18-18 6-17 18-18Z" fill={body} strokeWidth="3.4"/>
    <path d="M19 21q4-6 11-6" stroke="#fff" strokeOpacity=".8" strokeWidth="3.4"/>
    <g className="germ-calm" strokeWidth="2.6"><path d="M18 24l7 3M42 24l-7 3"/><circle cx="23" cy="30" r="3.4" fill="#fff" stroke="none"/><circle cx="37" cy="30" r="3.4" fill="#fff" stroke="none"/><circle cx="24" cy="30.6" r="1.7" fill={ink} stroke="none"/><circle cx="36" cy="30.6" r="1.7" fill={ink} stroke="none"/><path d="M22 38q8 6 16 0"/></g>
    <g className="germ-scared" strokeWidth="2.4"><circle cx="22.5" cy="28" r="5" fill="#fff"/><circle cx="37.5" cy="28" r="5" fill="#fff"/><circle cx="22.5" cy="29" r="1.6" fill={ink} stroke="none"/><circle cx="37.5" cy="29" r="1.6" fill={ink} stroke="none"/><ellipse cx="30" cy="39.5" rx="4" ry="4.6" fill="#40172b"/></g>
  </svg>;
}
