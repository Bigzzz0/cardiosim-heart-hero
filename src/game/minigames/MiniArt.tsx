import type { ReactNode } from 'react';
import { Skin, skins } from '../components/CareHands';
import { GameArt } from '../components/GameArt';
import { VitalArt } from '../components/VitalArt';
import type { MiniGameId } from './catalog';
import { wristHand } from './miniShapes';
import type { TriageArt } from './triageRules';

const { base: skin, shade, light, line } = skins.palm;
const hair = '#eef4fa', hairShade = '#b9cde0', rose = '#e34576';
const heart = 'M0 13C-15 4-17-7-10-12-5-15-1-12 0-8 1-12 5-15 10-12 17-7 15 4 0 13Z';

/** Cover picture of each mini-game, drawn in the same line and finish as the bedside tools. */
export function MiniArt({ id }: { id: MiniGameId }) {
  return <GameArt viewBox="0 0 96 96">{({ blue, pearl, pink, gold, steel, violet }) => {
    switch (id) {
      case 'drip': return <>
        <path d="M17 7v83M17 10h24v5" strokeWidth="8"/><path d="M17 8v81M17 10h24v4" stroke="#d5e9f7" strokeWidth="3.4"/>
        <path d="M8 90h18" strokeWidth="7"/><path d="M9 89.5h16" stroke="#a6c8e9" strokeWidth="2.4"/>
        <path d="M29 15h24c5 0 8 3 8 8v20c0 7-6 10-12 11l-2 5H35l-2-5c-6-1-12-4-12-11V23c0-5 3-8 8-8Z" fill={pearl}/>
        <path d="M24.5 32c6-4 10 3 16 0s10 1 17-1v12c0 5-5 7-10 8H35c-5-1-10.5-3-10.5-8Z" fill={blue} stroke="none"/>
        <path d="M25 32c6-4 10 3 16 0s10 1 16-1" stroke="#e8fbff" strokeWidth="2.2"/>
        <rect x="32" y="22" width="19" height="15" rx="3" fill="#fff" strokeWidth="2"/><path d="M36 27h11m-11 5h7" stroke={rose} strokeWidth="2.6"/>
        <path d="M27 23v19" stroke="#fff" strokeWidth="2.8"/>
        <rect x="33" y="59" width="16" height="18" rx="5" fill={pearl}/><path d="M35 70h12v2c0 2-1 3-3 3h-6c-2 0-3-1-3-3Z" fill={blue} stroke="none"/>
        <path d="M41 62c2.6 3 3 4 3 5.3a3 3 0 0 1-6 0c0-1.3.4-2.3 3-5.3Z" fill={blue} strokeWidth="1.6"/>
        <path d="M41 78c0 12 11 14 22 10" strokeWidth="6.4"/><path d="M41 78c0 12 11 14 22 10" stroke="#a8e1ff" strokeWidth="2.8"/>
        <path d="M65 45h20c4 0 7 3 7 7l-3 34c0 4-2 6-6 6H67c-4 0-6-2-6-6l-3-34c0-4 3-7 7-7Z" fill={steel}/>
        <rect x="64.5" y="51" width="21" height="35" rx="7" fill={pink} strokeWidth="2.8"/>
        <path d="M66 58h18M66 64.5h18M66 72h18M66 79h18" stroke="#a82565" strokeWidth="2.4" strokeLinecap="butt"/><path d="M66 60.3h18M66 67h18M66 74.3h18" stroke="#ffd9e6" strokeWidth="1.6" strokeLinecap="butt"/>
        <path d="m75 28-8 10h16Z" fill={gold} strokeWidth="2.8"/>
      </>;
      case 'beat': return <>
        <path d="M21 70l-5 12m59-12 5 12" strokeWidth="7"/><path d="M21 70l-5 12m59-12 5 12" stroke="#8fc0ea" strokeWidth="2.6"/>
        <rect x="5" y="9" width="86" height="62" rx="14" fill={blue}/><path d="M15 13h66" stroke="#fff" strokeWidth="2.4" opacity=".8"/>
        <rect x="12" y="17" width="72" height="44" rx="8" fill="#123455" strokeWidth="2.6"/>
        <path d="M14 29h68M14 41h68M14 53h68M28 18v42M44 18v42M60 18v42" stroke="#2d5f8a" strokeWidth="1.2" strokeLinecap="butt"/>
        <path d="M44 18v42" stroke="#ff80b8" strokeWidth="2.6"/>
        <path d="M15 48h13l3-4 3 4h4l2 3 4-23 5 28 3-8h9l4-5 4 5h13" stroke="#6ff0c4" strokeOpacity=".28" strokeWidth="6"/>
        <path d="M15 48h13l3-4 3 4h4l2 3 4-23 5 28 3-8h9l4-5 4 5h13" stroke="#7ff5cd" strokeWidth="2.8"/>
        <circle cx="44" cy="27" r="6.5" stroke="#fff" strokeWidth="2.6"/>
        <circle cx="13" cy="66" r="1.7" fill="#7ff5cd" stroke="none"/>
        <circle cx="48" cy="77" r="16" fill={pink}/><circle cx="48" cy="77" r="12.5" stroke="#fff" strokeWidth="1.8" opacity=".7"/><path d={heart} transform="translate(48 78) scale(.56)" fill="#fff" stroke="none"/>
      </>;
      default: return <>
        <rect x="35" y="7" width="37" height="45" rx="8" fill={pearl} transform="rotate(13 53 30)"/>
        <g transform="rotate(-8 40 31)"><rect x="22" y="8" width="38" height="46" rx="8" fill={violet}/>
          <rect x="27" y="13" width="28" height="36" rx="5" fill="#fff" strokeWidth="2.2"/><path d="M33 44h16" stroke="#a6c8e9" strokeWidth="3"/>
          <path d={heart} transform="translate(41 28) scale(.72)" fill={pink} strokeWidth="3.4"/><path d="M34 23q1-3 4-3" stroke="#fff" strokeWidth="2.2"/></g>
        {([['A', 4, pink], ['B', 35, gold], ['C', 66, blue]] as const).map(([letter, x, paint]) => <g key={letter}>
          <path d={`M${x} 64h26l-2.5 23c-.4 3-2 4.5-5 4.5H${x + 7.5}c-3 0-4.6-1.5-5-4.5Z`} fill={paint}/>
          <path d={`M${x + 1} 60h24a3 3 0 0 1 0 8H${x + 1}a3 3 0 0 1 0-8Z`} fill={paint} strokeWidth="2.8"/><path d={`M${x + 3} 62.7h13`} stroke="#fff" strokeWidth="1.8" opacity=".85"/>
          <text x={x + 13} y="86" textAnchor="middle" fontSize="16" fontWeight="800" fill="#fff" stroke="#22496b" strokeWidth="3.4" paintOrder="stroke">{letter}</text>
        </g>)}
      </>;
    }
  }}</GameArt>;
}

/** Grey hair, ears and the front of the face, for the cards that show the patient. */
function Face() {
  return <>
    <path d="M14 28C6 25 6 41 15 41 17 53 24 59 32 59S47 53 49 41C58 41 58 25 50 28L48 14H16Z" fill={skin} strokeWidth="3"/>
    <path d="M49 28c1 16-4 27-17 29.5 9-.5 14-6 15.5-16.5l1.5-1c5 0 5-10 1-10.5Z" fill={shade} stroke="none"/>
    <path d="M11.5 32.5q2 1 2.5 4M52.5 32.5q-2 1-2.5 4" stroke={line} strokeWidth="1.8"/>
    <path d="M12 31C5 20 11 11 18 9 22 3 33 3 38 5 50 4 59 18 51 31 50 24 46 19 39 16 34 21 23 22 17 20 14 23 13 27 12 31Z" fill={hair} strokeWidth="3"/>
    <path d="M50 27C49 20 44 16 38 14.5 46 14 51 18 51.5 24ZM18 18.5q8 2 15-1.5-6 4.5-15 1.5Z" fill={hairShade} stroke="none"/>
    <path d="M19 12q6-5 14-4" stroke={hairShade} strokeWidth="1.8"/>
    <path d="M20.5 30q3-2.6 6.5-1M37 29q3.5-1.6 6.5 1" stroke="#8fa3b8" strokeWidth="2.4"/>
    <path d="M24 35v2.4m16-2.4v2.4" strokeWidth="3.4"/>
    <path d="M32 36.5q-3.5 5.5.500 6" stroke={line} strokeWidth="2"/>
    <path d="M18.5 42.5h3.5m20 0h3.5" stroke="#ff9d8f" strokeWidth="3.6" opacity=".7"/>
    <path d="M27.5 48.5q4.5 3 9 0" strokeWidth="2.4"/>
  </>;
}

const lung = 'M27.5 22C24 15 15 18 10 29 5 40 4 53 9 57 14 60 19 54 25 53 29 52 29 45 28.5 38Z';
const lobes = 'M27.5 39Q17 38 9 47';
/** Two lungs of three and two lobes on a ringed windpipe. */
function Lungs({ paint }: { paint: string }) {
  return <>
    <path d={lung} fill={paint} strokeWidth="3"/><path d={lung} transform="matrix(-1 0 0 1 64 0)" fill={paint} strokeWidth="3"/>
    <path d={lobes} stroke="#5d47a8" strokeWidth="1.8"/><path d={lobes + 'M27 30Q20 29 14 33'} transform="matrix(-1 0 0 1 64 0)" stroke="#5d47a8" strokeWidth="1.8"/>
    <path d="M12 37q2-8 7-11" stroke="#fff" strokeWidth="2.6"/><path d="M41 23q4-1 7 3" stroke="#fff" strokeWidth="2" opacity=".8"/>
    <path d="M32 6v15M32 21l-8 9M32 21l8 9" strokeWidth="8"/><path d="M32 6v15M32 21l-8 9M32 21l8 9" stroke="#d9efff" strokeWidth="3.6"/>
    <path d="M30 8.5h4M30 12.5h4M30 16.5h4" stroke="#6b9cc6" strokeWidth="1.5"/>
  </>;
}

/** One picture per finding card. */
export function FindingArt({ art }: { art: TriageArt }) {
  if (art === 'hr' || art === 'bp' || art === 'rr' || art === 'spo2') return <VitalArt kind={art}/>;
  return <GameArt>{({ blue, pearl, pink, gold, steel, violet }) => {
    const bubble = (x: number, y: number, r: number, paint: string): ReactNode => <g key={x + ',' + y}><circle cx={x} cy={y} r={r} fill={paint} strokeWidth="2.2"/><path d={`M${x - r * .5} ${y - r * .1}q.1-${r * .4} ${r * .45}-${r * .45}`} stroke="#fff" strokeWidth="1.6"/></g>;
    switch (art) {
      case 'sputum': return <>
        <path d="M14 30h36l-3.5 25q-.6 5-5.5 5H23q-4.9 0-5.5-5Z" fill={pearl} strokeWidth="3"/>
        <path d="M17.2 40q7.4-3 14.8 0t14.8 0L45 54.5q-.4 3.8-4.3 3.8H23.3q-3.9 0-4.3-3.8Z" fill={pink} stroke="none"/>
        <path d="M13 30c-4-7 2-12 7-9 0-7 9-9 12-4 4-5 12-2 11 4 6-2 11 3 8 9Z" fill="#ffc4d4" strokeWidth="3"/>
        <path d="M43 21c6-2 10 3 7.5 7.5H36q8-1 7-7.5Z" fill="#ff9db6" stroke="none"/>
        {bubble(21, 24, 3.6, '#ffe6ed')}{bubble(32, 20.5, 4.6, '#ffe6ed')}{bubble(42.5, 25, 3.4, '#ffe6ed')}{bubble(24, 9.5, 3, pink)}{bubble(38, 7.5, 3.8, pink)}
        <rect x="10" y="27.5" width="44" height="6.5" rx="3.2" fill={steel} strokeWidth="2.8"/>
        <path d="M22 38.5l1.6 14" stroke="#fff" strokeWidth="2.8"/><path d="M42 44h-4m3.5 5H38" stroke="#fff" strokeWidth="1.8" opacity=".9"/>
      </>;
      case 'speech': return <>
        <path d="M13 8h38q9 0 9 9v16q0 9-9 9H34L21.5 54.5 22.5 42H13q-9 0-9-9V17q0-9 9-9Z" fill={pearl} strokeWidth="3"/>
        <path d="M58 20v13q0 7-7 7H33l-8.5 8 .4-5.5h.1l.6-2.5H45q10 0 13-20Z" fill="#bcd8ef" stroke="none"/>
        <path d="M9 19q.5-6 6-6h7" stroke="#fff" strokeWidth="2.6"/>
        <path d="M14 21h9M31 21h5M45 21h.1M14 31.5h5M28 31.5h.1M36 31.5h.1" stroke={rose} strokeWidth="5.6"/>
      </>;
      case 'airway': return <>
        <path d="M52 61C50 53 54 47 56.5 39 61 22 52 6 34 5 20 4.5 12.5 13 13 22 13 26 10.5 29 7.5 33 6.5 35 8 36 11 36 12 38 10 39 10.3 40.5 9.5 42 10.5 43.3 12 43.5 11 45.5 11.5 47.5 13 48 12.5 53 16 55 22 54 26 53.3 28.5 53.5 29 56L29.5 61Z" fill={skin} strokeWidth="3"/>
        <path d="M56 32c0 9-6 15-7 21l1 7h-6c-1-8 2-12 5-18 2-4 4-6 7-10Z" fill={shade} stroke="none"/>
        <path d="M13 19C14 9 23 3.5 35 5 51 6 60 21 57 37 55 44 50 46 47 42 51 36 48 31 44 32 42 24 34 21 27 19 22 20 17 20 13 19Z" fill={hair} strokeWidth="3"/>
        <path d="M56 27c1 8 0 14-4 16-2 1-4 0-4.5-1 4-5 2-10 0-11 4-1 7-2 8.5-4Z" fill={hairShade} stroke="none"/><path d="M21 13q8-5 16-3" stroke={hairShade} strokeWidth="1.8"/>
        <path d="M17.5 27q2.5 1.5 5 .2" strokeWidth="2.4"/><path d="M16 22.8q3-1.6 6 0" stroke="#8fa3b8" strokeWidth="2.2"/>
        <path d="M13 34.5q11-3 17 .5 9 5 9 14V60M13.5 43.3H26q7 0 11 4" strokeWidth="7.6"/>
        <path d="M13 34.5q11-3 17 .5 9 5 9 14V60M13.5 43.3H26q7 0 11 4" stroke="#8fdcff" strokeWidth="4"/>
        <path d="M37.5 52h3M37.5 56h3" stroke="#3f9fe0" strokeWidth="1.5"/>
      </>;
      case 'head': return <Face/>;
      case 'muscle': return <>
        <path d="M5 61C4 49 9 43 21 40L22 22H42L43 40C55 43 60 49 59 61Z" fill={skin} strokeWidth="3"/>
        <path d="M43 40c10 3 14 8 14.5 19.5H47C48 50 45 44 36 41l5-7Z" fill={shade} stroke="none"/>
        <path d="M17 5C16 20 22 29 32 29S48 20 47 5Z" fill={skin} strokeWidth="3"/><path d="M45.5 6C45 18 41 26 32 27.5 37 23 40 16 40.5 6Z" fill={shade} stroke="none"/>
        <path d="M27.5 15.5q4.5 4 9 0-1-4-4.5-4t-4.5 4Z" fill="#b8415f" strokeWidth="2.2"/>
        <path d="M22.5 27C20 34 25 43 30.5 48.5 32 43 29 32 25.5 28.5ZM41.5 27C44 34 39 43 33.5 48.5 32 43 35 32 38.5 28.5Z" fill={pink} strokeWidth="2.4"/>
        <path d="M24.8 32q1.2 6 4 10M39.2 32q-1.2 6-4 10" stroke="#fff" strokeWidth="1.4" opacity=".85"/>
        <path d="M28.5 50.5Q20 47.5 13 50M35.5 50.5Q44 47.5 51 50" stroke={line} strokeWidth="2.2"/>
        <path d="M9 34V20m-5 5.5L9 20l5 5.5M55 34V20m-5 5.5 5-5.5 5 5.5" strokeWidth="6.4"/><path d="M9 34V20m-5 5.5L9 20l5 5.5M55 34V20m-5 5.5 5-5.5 5 5.5" stroke="#62c4f9" strokeWidth="2.8"/>
      </>;
      case 'lungs': return <><Lungs paint={violet}/>
        {[[13, 51, 2.9], [20, 48, 2.3], [16, 43, 2], [51, 51, 2.9], [44, 48, 2.3], [48, 43, 2]].map(([x, y, r]) => <circle key={x} cx={x} cy={y} r={r} fill={gold} strokeWidth="1.7"/>)}
      </>;
      case 'chest': return <>
        <path d="M5 60C4 42 6 28 13 23 17 20 23 19 24 15V5H40V15C41 19 47 20 51 23 58 28 60 42 59 60Z" fill={skin} strokeWidth="3"/>
        <path d="M57.5 58.5C58 42 56 29 50 24.5 52 36 51 48 47 58.5ZM38.5 6v9q-5 4-12 2 7 6 14 1-1-1-1-4V6Z" fill={shade} stroke="none"/>
        <path d="M15 58q1-8-1.5-15M49 58q-1-8 1.5-15" stroke={line} strokeWidth="2"/>
        <path d="M28 25.5Q21 22.5 14.5 27M36 25.5Q43 22.5 49.5 27M13.5 42q7 5 15 1.5M50.5 42q-7 5-15 1.5" stroke={line} strokeWidth="2.2"/>
        <path d="M46 5C54 20 44 24 40 31 38 34 37 36 36 39" strokeWidth="6.4"/><path d="M46 5C54 20 44 24 40 31 38 34 37 36 36 39" stroke="#4c97dc" strokeWidth="2.8"/>
        <circle cx="33" cy="45" r="9.5" fill={steel} strokeWidth="3"/><circle cx="33" cy="45" r="5.8" fill={blue} strokeWidth="2"/><path d="M29.8 44q.4-2.5 2.8-3" stroke="#fff" strokeWidth="1.8"/>
      </>;
      case 'pulse': return <>
        <path d="M22 52l-3 7h26l-3-7" fill={steel} strokeWidth="2.8"/>
        <rect x="4" y="7" width="56" height="45" rx="10" fill={blue} strokeWidth="3"/><path d="M13 10.5h32" stroke="#fff" strokeWidth="2" opacity=".85"/>
        <rect x="9.5" y="14" width="45" height="31" rx="5.5" fill="#123455" strokeWidth="2.2"/>
        <path d="M11 24.5h42M11 34.5h42M21 15v29M32 15v29M43 15v29" stroke="#2d5f8a" strokeWidth="1" strokeLinecap="butt"/>
        <path d="M11.5 36h3l2.4-14 3 18 1.6-4h2l2.4-14 3 18 1.6-4h11l2.4-14 3 18 1.6-4h4" stroke="#6ff0c4" strokeOpacity=".3" strokeWidth="5"/>
        <path d="M11.5 36h3l2.4-14 3 18 1.6-4h2l2.4-14 3 18 1.6-4h11l2.4-14 3 18 1.6-4h4" stroke="#7ff5cd" strokeWidth="2.3"/>
        <circle cx="51" cy="48.5" r="1.4" fill="#7ff5cd" stroke="none"/><path d="M13 48.5h7" stroke="#d6efff" strokeWidth="1.8"/>
      </>;
      case 'refill': return <>
        <path d="M15 62C16 50 14 38 14.5 25 15 10 20 4 27 4S39 10 39.5 25C40 38 38 50 39 62Z" fill={skin} strokeWidth="3"/>
        <path d="M38 25c.4 13-1.4 24-.7 35.5H31C33 46 36 34 34 14c2 2 3.6 6 4 11Z" fill={shade} stroke="none"/>
        <path d="M18 43q9 4 18 0M19 47q8 3 16 0" stroke={line} strokeWidth="2"/>
        <path d="M18.5 27C18 13 21 8.5 27 8.5S36 13 35.5 27C35 33 19 33 18.5 27Z" fill={pink} strokeWidth="2.4"/>
        <ellipse cx="27" cy="21" rx="5" ry="7" fill="#fff4f2" stroke="none"/><path d="M20.5 11.5Q27 5.5 33.5 11.5 27 9.5 20.5 11.5Z" fill="#fff" stroke="none"/>
        <path d="M47 13C56 18 57 32 49 39m-1.5-8.5L48 40l9.5-1" strokeWidth="6.8"/><path d="M47 13C56 18 57 32 49 39m-1.5-8.5L48 40l9.5-1" stroke="#ff80a4" strokeWidth="3"/>
      </>;
      default: return <>
        <Skin shape={wristHand} tone="palm" width={2.9}/>
        <path d="M23 32.5q8 3.5 18-3M25 28q8 1.5 14-3M27 44q4-5 1.5-11M22 18.5l4.5-.8M29 16.5h4.8M36.3 17.5l4.3.9M42.5 23l3.3 1.3" stroke={line} strokeWidth="1.6"/>
        <path d="M22.5 54.5q10.5-2.6 21 0L44 61.5q-11 1.4-22 0Z" fill={pearl} strokeWidth="2.8"/><path d="M25 58.6q8-1.6 16 0" stroke="#7fc4f2" strokeWidth="2.2"/>
        <circle cx="29.5" cy="47.5" r="5" fill="#fff" strokeWidth="2.2"/><path d={heart} transform="translate(29.5 47.8) scale(.2)" fill={rose} stroke="none"/>
        <path d="M20.5 43.5q-2.5 4 0 8M16 41q-4 6.5 0 13" stroke={rose} strokeWidth="2.6"/>
      </>;
    }
  }}</GameArt>;
}
