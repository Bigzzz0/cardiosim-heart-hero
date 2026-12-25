import { useId, type CSSProperties } from 'react';
import { GameArt } from './GameArt';

export function StarArt({ earned }: { earned: boolean }) {
  return <GameArt className="mission-reward-star">{({ gold, pearl }) => <>
    <path d="M32 4 40 21 59 24 46 38 48 58 32 50 16 58 18 38 5 24 24 21Z" fill={earned ? gold : pearl}/>
    {earned && <><path d="M32 9 35 30 11 26 26 24Z" fill="#fff5a6" stroke="none"/><path d="m32 36 13 15-13-6-11 6Z" fill="#de8d33" stroke="none"/><path d="m27 22 4-8" stroke="white"/></>}
  </>}</GameArt>;
}

const plumpStar = 'M44.7 18.5Q50 10 55.3 18.5L61.2 28.1Q64.4 33.2 70.2 34.6L81.2 37.3Q90.9 39.7 84.4 47.4L77.2 56Q73.3 60.6 73.7 66.6L74.6 77.8Q75.3 87.8 66 84L55.6 79.8Q50 77.5 44.4 79.8L34 84Q24.7 87.8 25.4 77.8L26.3 66.6Q26.7 60.6 22.8 56L15.6 47.4Q9.1 39.7 18.8 37.3L29.8 34.6Q35.6 33.2 38.8 28.1Z';
const innerStar = 'M46.2 27.9Q50 22 53.8 27.9L58.1 34.7Q60.6 38.4 64.9 39.6L72.7 41.6Q79.5 43.4 75.1 48.8L70 55.1Q67.1 58.6 67.4 63.1L67.8 71.1Q68.2 78.1 61.7 75.5L54.2 72.6Q50 71 45.8 72.6L38.3 75.5Q31.8 78.1 32.2 71.1L32.6 63.1Q32.9 58.6 30 55.1L24.9 48.8Q20.5 43.4 27.3 41.6L35.1 39.6Q39.4 38.4 41.9 34.7Z';

/** The big star of the case summary: a glossy gold sticker once earned, an empty place for one until then. */
export function CareStarArt({ earned }: { earned: boolean }) {
  const id = useId();
  const paint = (name: string) => `url(#${id}-${name})`;
  return <svg className="care-star-art" viewBox="4 5 92 92" aria-hidden="true" fill="none" strokeLinecap="round" strokeLinejoin="round">
    <defs>
      <linearGradient id={`${id}-face`} x1=".3" y1="0" x2=".6" y2="1">
        {earned ? <><stop stopColor="#fff09a"/><stop offset=".48" stopColor="#ffd046"/><stop offset="1" stopColor="#ff9f2e"/></>
          : <><stop stopColor="#8fb9de"/><stop offset=".5" stopColor="#bcd9f1"/><stop offset="1" stopColor="#f3d3e6"/></>}
      </linearGradient>
      <linearGradient id={`${id}-puff`} x1=".35" y1="0" x2=".6" y2="1">
        <stop stopColor="#fffbd2"/><stop offset=".55" stopColor="#ffe278"/><stop offset="1" stopColor="#ffc244"/>
      </linearGradient>
      <radialGradient id={`${id}-halo`}>
        <stop offset=".45" stopColor="#fff8cf" stopOpacity=".95"/><stop offset="1" stopColor="#fffbe6" stopOpacity="0"/>
      </radialGradient>
      <clipPath id={`${id}-edge`}><path d={plumpStar}/></clipPath>
    </defs>
    {earned && <circle cx="50" cy="52" r="66" fill={paint('halo')}/>}
    <path d={plumpStar} stroke={earned ? '#b8661a' : '#4d83b3'} strokeWidth="15"/>
    <path d={plumpStar} stroke="#fff" strokeWidth="11"/>
    <path d={plumpStar} fill={paint('face')} stroke={earned ? '#f08f25' : '#7fabd0'} strokeWidth="2.4"/>
    {earned ? <>
      <path d={innerStar} fill={paint('puff')}/>
      <path d="M27 42.5Q34 41.5 38 38T45 27" stroke="#fff" strokeWidth="5.5"/>
      <circle cx="49.6" cy="20.8" r="2.6" fill="#fff"/>
      <g clipPath={paint('edge')}><path className="care-star-glint" d="M-26 100 10 0h16L-10 100Z" fill="#fff" fillOpacity=".75"/></g>
      <g className="care-star-sparkles" stroke="#fff" strokeWidth="5" paintOrder="stroke">
        <path d="M88 11q1.5 8 9 9.5-7.5 1.5-9 9.5-1.5-8-9-9.5 7.5-1.5 9-9.5Z" fill="#ff7fb4"/>
        <path d="M11 69q1 5.5 6.5 6.5-5.5 1-6.5 6.5-1-5.5-6.5-6.5 5.5-1 6.5-6.5Z" fill="#ffc22e"/>
      </g>
    </> : <path d={innerStar} stroke="#fff" strokeWidth="2.6" strokeDasharray="5 6.5"/>}
  </svg>;
}

export function TrophyArt() {
  return <GameArt className="mission-reward-cup">{({ gold, blue, pink }) => <>
    <path d="M16 16H5c0 13 8 17 17 17m26-17h11c0 13-8 17-17 17" stroke="#87561d" strokeWidth="7"/>
    <path d="M16 16H5c0 13 8 17 17 17m26-17h11c0 13-8 17-17 17" stroke="#ffe177" strokeWidth="3.5"/>
    <path d="M15 9h34l-3 17c-1 9-5 13-11 14v8h9v6H20v-6h9v-8c-6-1-10-5-11-14Z" fill={gold}/>
    <rect x="15" y="52" width="34" height="9" rx="4" fill={blue}/>
    <path d="m32 16 2 5 6 1-4 4 1 6-5-3-5 3 1-6-4-4 6-1Z" fill={pink} strokeWidth="1.7"/>
    <path d="m21 15 2 8" stroke="white"/>
  </>}</GameArt>;
}

export function SkillArt({ skill }: { skill: 'assessment' | 'planning' | 'medication' | 'emergency' }) {
  return <GameArt>{({ blue, pearl, pink, gold, steel }) => {
    switch(skill) {
      case 'assessment': return <>
        <path d="M12 9v14a12 12 0 0 0 24 0V9M24 36v8c0 8 6 12 14 12s13-5 13-12v-8" strokeWidth="6"/>
        <path d="M12 11v12a12 12 0 0 0 24 0V11" stroke="#89d3ff" strokeWidth="2.7"/>
        <circle cx="50" cy="31" r="9" fill={blue}/><circle cx="50" cy="31" r="3" fill="white" stroke="none"/>
      </>;
      case 'planning': return <>
        <rect x="11" y="11" width="42" height="47" rx="7" fill={blue}/>
        <rect x="16" y="16" width="32" height="37" rx="4" fill={pearl}/>
        <rect x="24" y="7" width="16" height="11" rx="3" fill={gold}/>
        <path d="m21 29 3 3 5-6m3 4h10m-21 11 3 3 5-6m3 4h10" strokeWidth="2.7"/>
      </>;
      case 'medication': return <>
        <path d="M16 26 30 12a13 13 0 0 1 19 18L35 45a13 13 0 0 1-19-19Z" fill={pink}/>
        <path d="M17 26 35 44a13 13 0 0 1-19-18Z" fill={pearl}/>
        <path d="M16 26 35 45M33 17l5-3" strokeWidth="2.8"/>
        <path d="M53 36c-3 6-7 10-7 15a7 7 0 1 0 14 0c0-5-4-9-7-15Z" fill={blue}/>
      </>;
      default: return <>
        <path d="M14 43h36l-4-15a14 14 0 0 0-28 0Z" fill={pink}/>
        <rect x="9" y="44" width="46" height="12" rx="4" fill={steel}/>
        <path d="M32 3v6M12 12l5 5m35-5-5 5" stroke="#bd642b" strokeWidth="3.3"/>
        <path d="m26 23-3 12" stroke="white"/>
      </>;
    }
  }}</GameArt>;
}

const medalFinish = {
  S: { edge: '#b8661a', petals: ['#fff09a', '#ffca3a', '#ff9f2e'], pleat: '#ef8f22', disc: ['#fffdeb', '#fff0a8', '#ffd766'] },
  A: { edge: '#2f6fae', petals: ['#d3f1ff', '#7cc8f8', '#4497de'], pleat: '#3585cc', disc: ['#ffffff', '#e6f6ff', '#b5ddfa'] },
  B: { edge: '#b8407c', petals: ['#ffe0ee', '#ff9fc8', '#ee6aa6'], pleat: '#dc5595', disc: ['#ffffff', '#fff0f7', '#ffcfe3'] },
};
const around = (turn: number, radius: number) => {
  const angle = turn * Math.PI / 180;
  return `${(48 + radius * Math.sin(angle)).toFixed(2)} ${(53 - radius * Math.cos(angle)).toFixed(2)}`;
};
const petals = Array.from({ length: 12 }, (_, i) => i * 30);
const rosette = `M${around(-15, 32)}${petals.map(turn => `A8.8 8.8 0 0 1 ${around(turn + 15, 32)}`).join('')}Z`;
const pleats = petals.map(turn => `M${around(turn + 15, 27)}L${around(turn + 15, 31)}`).join('');
const toppers = {
  S: 'M35 20.5 32.4 7.6Q32.2 5.6 34 6.6L40.6 11 46.6 2.6Q48 .8 49.4 2.6L55.4 11 62 6.6Q63.8 5.6 63.6 7.6L61 20.5Q48 23.5 35 20.5Z',
  A: 'M46.2 3.4Q48 .4 49.8 3.4L52 7Q53 8.6 54.8 9L58.8 10Q62.2 10.8 59.9 13.5L57.3 16.6Q56.1 18 56.2 19.9L56.5 24Q56.8 27.4 53.6 26.1L49.8 24.5Q48 23.8 46.2 24.5L42.4 26.1Q39.2 27.4 39.5 24L39.8 19.9Q39.9 18 38.7 16.6L36.1 13.5Q33.8 10.8 37.2 10L41.2 9Q43 8.6 44 7Z',
  B: 'M48 24.5C40.5 19.5 36 15.5 36 10.2 36 3.4 44.8 1.6 48 7.2 51.2 1.6 60 3.4 60 10.2 60 15.5 55.5 19.5 48 24.5Z',
};

/** A glossy rosette sticker, crowned by rank. The grade itself is text laid over it. */
export function RankMedalArt({ grade }: { grade: keyof typeof medalFinish }) {
  const id = useId();
  const paint = (name: string) => `url(#${id}-${name})`;
  const { edge, petals: face, pleat, disc } = medalFinish[grade];
  const topper = grade === 'A' ? ['#fff09a', '#ffb52e', '#b8661a'] : ['#ffb3d2', '#ee4b93', '#a92a68'];
  const fade = (name: string, colours: string[]) => <linearGradient id={`${id}-${name}`} x1=".3" y1="0" x2=".6" y2="1">
    {colours.map((colour, i) => <stop key={i} offset={i / (colours.length - 1)} stopColor={colour}/>)}
  </linearGradient>;
  return <svg className="mission-rank-medal" viewBox="0 0 96 108" aria-hidden="true" fill="none" strokeLinecap="round" strokeLinejoin="round">
    <defs>
      {fade('face', face)}{fade('disc', disc)}{fade('topper', topper.slice(0, 2))}
      <radialGradient id={`${id}-halo`}>
        <stop offset=".5" stopColor="#fff8cf" stopOpacity=".95"/><stop offset="1" stopColor="#fffbe6" stopOpacity="0"/>
      </radialGradient>
      <clipPath id={`${id}-edge`}><path d={rosette}/></clipPath>
    </defs>
    {grade === 'S' && <circle cx="48" cy="53" r="60" fill={paint('halo')}/>}
    <path d={rosette} stroke={edge} strokeWidth="9"/>
    <path d={rosette} stroke="#fff" strokeWidth="6.4"/>
    <path d={rosette} fill={paint('face')} stroke={pleat} strokeWidth="1.4"/>
    <path d={pleats} stroke={pleat} strokeWidth="1.8"/>
    <circle cx="48" cy="53" r="26" fill={paint('disc')} stroke={pleat} strokeWidth="5"/>
    <circle cx="48" cy="53" r="26" stroke="#fff" strokeWidth="2.6"/>
    <path d="M20.2 38.5A31.4 31.4 0 0 1 32 26" stroke="#fff" strokeWidth="3.6"/>
    <circle cx="17.4" cy="45.2" r="1.8" fill="#fff"/>
    <g clipPath={paint('edge')}><path className="care-star-glint" d="M-26 100 10 0h16L-10 100Z" fill="#fff" fillOpacity=".75"/></g>
    <path d={toppers[grade]} stroke={topper[2]} strokeWidth="6.4"/>
    <path d={toppers[grade]} stroke="#fff" strokeWidth="4.2"/>
    <path d={toppers[grade]} fill={paint('topper')} stroke={topper[1]} strokeWidth="1"/>
    {grade === 'S' && <g fill="#fff3b0"><circle cx="40" cy="16.6" r="1.6"/><circle cx="48" cy="15.8" r="2.2"/><circle cx="56" cy="16.6" r="1.6"/></g>}
    {grade !== 'S' && <path d={grade === 'A' ? 'M42.4 12.2Q45 11.4 46.4 8.6' : 'M39.8 10.6Q39.8 7.8 42.2 7.2'} stroke="#fff" strokeWidth="2.2"/>}
    {grade === 'S' && <g className="care-star-sparkles" stroke="#fff" strokeWidth="4" paintOrder="stroke">
      <path d="M86 11q1.3 6.6 7.8 7.8-6.5 1.3-7.8 7.8-1.3-6.5-7.8-7.8 6.5-1.2 7.8-7.8Z" fill="#ff7fb4"/>
      <path d="M8 19q1 4.7 5.6 5.6-4.6 1-5.6 5.6-1-4.6-5.6-5.6 4.6-.9 5.6-5.6Z" fill="#4fb2f5"/>
    </g>}
  </svg>;
}

/** The score as a filled groove, with a heart riding at its tip. */
export function ScoreRingArt({ score }: { score: number }) {
  const id = useId();
  const filled = Math.max(0, Math.min(100, score));
  const ring = { cx: 60, cy: 60, r: 49, pathLength: 100, transform: 'rotate(-90 60 60)' };
  return <svg viewBox="0 0 120 120" aria-hidden="true" fill="none" strokeLinecap="round" strokeLinejoin="round"
    style={{ '--turn': `${filled * 3.6}deg` } as CSSProperties}>
    <defs>
      <linearGradient id={`${id}-fill`} x1=".85" y1="0" x2=".25" y2="1" gradientTransform="rotate(90 .5 .5)">
        <stop stopColor="#ff9fca"/><stop offset=".5" stopColor="#f75fa6"/><stop offset="1" stopColor="#dd3d8b"/>
      </linearGradient>
      <radialGradient id={`${id}-plate`} cx=".42" cy=".28" r=".8">
        <stop offset=".45" stopColor="#fff"/><stop offset="1" stopColor="#ffdcea"/>
      </radialGradient>
    </defs>
    <circle cx="60" cy="60" r="49" stroke="#eba6c8" strokeWidth="15"/>
    <circle cx="60" cy="60.8" r="49" stroke="#ffdbe9" strokeWidth="12.6"/>
    <circle {...ring} stroke="#fff" strokeWidth="3.4" strokeDasharray="0 10"/>
    <circle cx="60" cy="60" r="41.5" fill={`url(#${id}-plate)`}/>
    {filled > 0 && <>
      <circle {...ring} className="dial-fill" stroke="#b92f74" strokeWidth="14.4" strokeDasharray={`${filled} 100`}/>
      <circle {...ring} className="dial-fill" stroke={`url(#${id}-fill)`} strokeWidth="11.6" strokeDasharray={`${filled} 100`}/>
    </>}
    {filled > 8 && <circle {...ring} r="51.6" className="dial-fill" stroke="#fff" strokeOpacity=".72" strokeWidth="2.4"
      strokeDasharray={`${filled - 7} 100`} strokeDashoffset="-3.5"/>}
    <g className="dial-bead"><g className="dial-bead-face">
      <circle cx="60" cy="11" r="9.6" fill="#fff" stroke="#b92f74" strokeWidth="1.8"/>
      <path d="M60 16.6C55.6 13.6 53.4 11.4 53.4 8.8 53.4 5.2 58.2 4.4 60 7.6 61.8 4.4 66.6 5.2 66.6 8.8 66.6 11.4 64.4 13.6 60 16.6Z" fill="#f4589f"/>
      <path d="M55.7 9Q55.7 7.4 57 7.1" stroke="#fff" strokeWidth="1.4"/>
    </g></g>
  </svg>;
}

/** Small pictures for the result tiles and the chart fold-out. */
export function SummaryArt({ kind }: { kind: 'time' | 'stage' | 'chart' }) {
  return <GameArt className="summary-art">{({ blue, pearl, pink, gold, steel }) => {
    switch (kind) {
      case 'time': return <>
        <path d="M27 5h10M32 6v8m17 0 4 4" strokeWidth="5"/>
        <circle cx="32" cy="36" r="23" fill={blue}/>
        <circle cx="32" cy="36" r="16" fill={pearl} strokeWidth="2.4"/>
        <path d="M32 26v10l7 5" stroke="#e34576" strokeWidth="3.8"/>
      </>;
      case 'stage': return <>
        <path d="M16 7v52" strokeWidth="6"/>
        <path d="M18 9c10-6 17 6 32 0l-5 13 5 13c-15 6-22-6-32 0Z" fill={pink}/>
        <path d="m32 14 2 5 6 0-4 4 1 5-5-3-5 3 1-5-4-4 6 0Z" fill={gold} strokeWidth="1.6"/>
        <ellipse cx="17" cy="59" rx="10" ry="3" fill={steel} strokeWidth="2.4"/>
      </>;
      default: return <>
        <rect x="10" y="10" width="44" height="49" rx="7" fill={pink}/>
        <rect x="16" y="17" width="32" height="36" rx="3" fill={pearl} strokeWidth="2.4"/>
        <rect x="23" y="5" width="18" height="11" rx="4" fill={gold}/>
        <path d="M21 34h6l3-8 5 14 3-6h6" stroke="#e34576" strokeWidth="3"/>
        <path d="M22 47h20" stroke="#7fb4dc" strokeWidth="3"/>
      </>;
    }
  }}</GameArt>;
}
