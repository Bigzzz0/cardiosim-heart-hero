import { memo, useId } from 'react';
import { PinchHand } from './CareHands';

/** One ampoule for every size. Units are the 120 x 200 opening picture: the neck is scored at 60,71. */
const glass = 'M53 72Q53 80 46 86 38 92 33 99 29 105 29 115V176Q29 190 43 190H77Q91 190 91 176V115Q91 105 87 99 82 92 74 86 67 80 67 72Z';
const inside = 'M56.5 74Q56 83 48.5 89 41 95 37 101 33.5 107 33.5 116V174Q33.5 184 44 184H76Q86.5 184 86.5 174V116Q86.5 107 83 101 79 95 71.5 89 64 83 63.5 74Z';
const stem = 'M53 71Q53 65 49 60 44 52 49 44 53 37 52.5 29L51 17Q51 7 60 7 69 7 69 17L67.5 29Q67 37 71 44 76 52 71 60 67 65 67 71Z';

type Paint = { pearl: string; blue: string; pink: string; /** Outer outline, in units of this picture. */ line?: number };

/** `level` is the height of the liquid. `simple` leaves out what is lost at icon size. */
export const AmpouleBody = memo(function AmpouleBody({ pearl, blue, pink, line = 3.4, level = 114, tilted, simple }: Paint & {
  level?: number; /** The liquid stays flat while the glass leans; CSS turns it back. */ tilted?: boolean; simple?: boolean;
}) {
  const clip = useId();
  return <>
    <defs><clipPath id={clip}><path d={inside}/></clipPath></defs>
    <path d={glass} fill={pearl} strokeWidth={line}/>
    <g clipPath={`url(#${clip})`} stroke="none">
      <g className={tilted ? 'dose-flat' : 'ampoule-dose'}>
        <path d={`M-60 ${level}H180V300H-60Z`} fill={tilted ? '#62c4f9' : blue}/>
        {tilted ? <path d={`M-60 ${level}H180V${level + 7}H-60Z`} fill="#d3f6ff"/> : <>
          <ellipse cx="60" cy={level} rx="27" ry="5" fill="#d3f6ff"/>
          <path d={`M33 ${level}Q36 ${level + 5.5} 60 ${level + 5.5}T87 ${level}`} fill="none" stroke="#3f97d6" strokeWidth="1.8"/>
        </>}
      </g>
      <path d="M78 96Q88 104 88 116V186H76Q80 150 79 116Z" fill="#1d4f86" fillOpacity=".16"/>
    </g>
    {!simple && <path d={inside} stroke="#7fb4dc" strokeOpacity=".75" strokeWidth="1.6"/>}
    <path d="M29.5 128Q60 138 90.5 128V163Q60 173 29.5 163Z" fill="#fff" stroke="#4f8dc2" strokeWidth={Math.max(2, line * .5)}/>
    <path d="M80 131Q86 130 89.5 128.800V163Q86 165 80 166Z" fill="#b9d6ec" stroke="none" fillOpacity=".7"/>
    {!simple && <path d="M31 157Q60 167 89 157" stroke="#62c4f9" strokeWidth="3" strokeLinecap="butt"/>}
    <path d="M56.5 136.500H63.500Q65 136.5 65 138V143.500H70.500Q72 143.5 72 145V151Q72 152.5 70.5 152.500H65V158Q65 159.5 63.5 159.500H56.500Q55 159.5 55 158V152.500H49.500Q48 152.5 48 151V145Q48 143.5 49.5 143.500H55V138Q55 136.5 56.5 136.500Z" fill={pink} stroke="none"/>
    {/* Light runs down the left shoulder and wall, with a thin rim on the right. */}
    <path d="M47 92Q37 100 36.5 116V125.500L43 127V115Q43 104 51 95Q51 90 47 92ZM36.5 169 43 170.500V175Q42.5 178 39.5 178 36.5 178 36.5 174Z" fill="#fff" stroke="none" fillOpacity=".95"/>
    {!simple && <path d="M86.5 112V124M86.5 170V175" stroke="#fff" strokeWidth="2.4"/>}
  </>;
});

/** The sealed top, up to the scored neck. */
export const AmpouleTop = memo(function AmpouleTop({ pearl, line = 3.4 }: Pick<Paint, 'pearl' | 'line'>) {
  return <>
    <path d={stem} fill={pearl} strokeWidth={line}/>
    <path d="M65 14Q66 24 64 33 63 39 67.5 45 71 52 66.5 59 63.5 64 63.5 69H65.500Q66 63 69.5 59 74 52 69.5 45 65.5 38 66 29L67.3 17Z" fill="#5b93c4" fillOpacity=".5" stroke="none"/>
    <path d="M57 13Q55 15 55.3 20L56.5 30Q57 38 53.5 45 50.5 51 53 56 55 58 56 55 54.5 50 57.5 45 61 38 60 29L59.5 16Q59 12 57 13Z" fill="#fff" stroke="none"/>
  </>;
});

/** The scored ring, with the dot that marks where to press. */
export function NeckRing({ color, line = 5 }: { color: string; line?: number }) {
  return <><path d="M52 70.500Q60 73.5 68 70.5" stroke={color} strokeWidth={line}/><path d="M55 70.300Q57 71 59 71.1" stroke="#fff" strokeOpacity=".85" strokeWidth={line * .3}/></>;
}

/** The rim that stays after a clean break. */
export function OpenRim({ line = 3.4 }: { line?: number }) {
  return <><ellipse cx="60" cy="72" rx="7.5" ry="2.8" fill="#dff4ff" strokeWidth={line}/><path d="M55.5 72.500Q60 74.5 64.5 72.5" stroke="#fff" strokeWidth={line * .4}/></>;
}

/** Folded alcohol pad between finger and thumb. 0,0 is the middle of the pad. */
export const HeldPad = memo(function HeldPad() {
  return <>
    <PinchHand layer="back" transform="translate(17 6) scale(.62)"/>
    <g strokeWidth="2.8">
      <path d="M-25-11Q-26-17-19-17.500L18-19Q25-19 25-12L26 11Q26 17 19 17.500L-17 19Q-24 19-24 13Z" fill="#fff"/>
      <path d="M-24.5 6Q0 11 25.5 4L26 11Q26 17 19 17.500L-17 19Q-24 19-24 13Z" fill="#c4e4f7" stroke="none"/>
      <path d="M-24.5 6Q0 11 25.5 4" stroke="#6faedb" strokeWidth="1.8"/>
      <path d="M-17-11 15-12.500M-17-4 12-5" stroke="#a9d3ee" strokeWidth="1.8" strokeDasharray=".1 5"/>
      <path d="M-13 1Q-9-6-9-6-5-1-5 2A4 4 0 0 1-13 1Z" fill="#7fd3fb" stroke="#3d89da" strokeWidth="1.4"/>
      <path d="M-25-11Q-26-17-19-17.500L18-19Q25-19 25-12L26 11Q26 17 19 17.500L-17 19Q-24 19-24 13Z"/>
    </g>
    <PinchHand layer="front" transform="translate(17 6) scale(.62)"/>
  </>;
});

/** The hand that bends the top, from the side the arrow and the gauge leave free. The scored ring stays in sight. */
export const SnapHand = memo(function SnapHand() {
  return <>
    <PinchHand layer="back" transform="translate(54 38) scale(-.62 .62)"/>
    <path d="M45 35Q60 40 74 34L77 56Q61 63 43 57Z" fill="#fff" strokeWidth="2.8"/>
    <path d="M66 37 74 34 77 56Q72 58.5 67 59.200Z" fill="#c4e4f7" stroke="none"/>
    <path d="M52 42 51 54M60 43V55M69 41 70 53" stroke="#a9d3ee" strokeWidth="1.8"/>
    <path d="M45 35Q60 40 74 34L77 56Q61 63 43 57Z" strokeWidth="2.8"/>
    <PinchHand layer="front" transform="translate(54 38) scale(-.62 .62)"/>
  </>;
});
