import type { Ref } from 'react';
import { BONES, HAND_AXIS, STAGE, type Side } from '../handScrub';
import { GameArt } from './GameArt';

type Bone = readonly [number, number, number, number, number];
const line = ([x1, y1, x2, y2]: Bone, dx = 0, dy = 0) => `M${x1 + dx} ${y1 + dy}L${x2 + dx} ${y2 + dy}`;
const bones = Object.values(BONES) as Bone[];
const fingers = [BONES.index, BONES.middle, BONES.ring, BONES.little, BONES.thumb] as Bone[];

/** The left hand, palm side. The back is the same shape turned around its own middle line. */
function Hand({ side }: { side: Side }) {
  return <g strokeLinecap="round" fill="none">
    {bones.map((bone, i) => <path key={i} d={line(bone)} stroke="#22496b" strokeWidth={bone[4] + 6.4}/>)}
    {bones.map((bone, i) => <path key={i} d={line(bone)} stroke={side === 'palm' ? '#f2ad92' : '#e99f80'} strokeWidth={bone[4]}/>)}
    {bones.map((bone, i) => <path key={i} d={line(bone, -1.6, -1.8)} stroke={side === 'palm' ? '#ffd9c6' : '#fcc5aa'} strokeWidth={bone[4] - 5}/>)}
    {side === 'palm' ? <>
      <g stroke="none" fill="#ffb9a6" fillOpacity=".62">{fingers.map(([, , x, y, width], i) => <ellipse key={i} cx={x} cy={y - 1} rx={width * .3} ry={width * .36}/>)}
        <ellipse cx="64" cy="132" rx="14" ry="18" transform="rotate(18 64 132)"/><ellipse cx="108" cy="130" rx="9" ry="16"/></g>
      <g stroke="#db8f74" strokeWidth="2.4"><path d="M54 111Q76 122 92 108T118 101"/><path d="M57 104Q80 104 90 121T89 149"/><path d="M66 121Q82 127 112 118"/></g>
      <g stroke="#e8a288" strokeWidth="1.9"><path d="M53 69l13-4M74 60h13M94 64l13 1M113 82l11 3"/></g>
    </> : <>
      <g fill="#ffece5" stroke="#d88d74" strokeWidth="1.8">{fingers.map(([x1, y1, x, y, width], i) => {
        const turn = Math.atan2(y - y1, x - x1) * 180 / Math.PI + 90;
        return <rect key={i} x={x - width * .29} y={y - width * .4} width={width * .58} height={width * .68} rx={width * .26} transform={`rotate(${turn} ${x} ${y})`}/>;
      })}</g>
      <g stroke="#dc9275" strokeWidth="2.2"><path d="M55 71q6-4 11-1M75 62q6-4 12 0M95 66q6-3 11 1M114 84q5-3 9 1"/><path d="M59 99q6-5 11 0M77 95q6-5 11 0M95 97q6-5 10 1M110 105q5-4 8 1"/></g>
      <path d="M72 116Q74 130 80 138M88 113V136M102 115Q101 128 96 137" stroke="#f0b196" strokeWidth="2.4"/>
    </>}
    <path d="M62 194V178Q62 171 69 171H107Q114 171 114 178V204H62Z" fill="#fff" stroke="#22496b" strokeWidth="3.4"/>
    <path d="M64 184H112" stroke="#8fcdf5" strokeWidth="5" strokeLinecap="butt"/>
  </g>;
}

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
    <path d="M-6 160Q160 138 326 160V206H-6Z" fill={pearl} strokeWidth="3"/>
    <path d="M22 172Q160 152 298 172L282 206H38Z" fill="#b9dff4" stroke="#7fb9dc" strokeWidth="2.4"/>
    <g ref={tap} className="wash-tap" data-pouring={pouring || undefined} transform="translate(160 0)">
      <path d="M-9-6V14Q-9 21-11 25H11Q9 21 9 14V-6Z" fill={steel} strokeWidth="3"/>
      <rect x="-13" y="22" width="26" height="7" rx="3.5" fill={steel} strokeWidth="2.8"/>
      <path d="M-4 0V15" stroke="#fff" strokeWidth="3.4"/>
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
