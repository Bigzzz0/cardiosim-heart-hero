import { GameArt } from './GameArt';

export function StarArt({ earned }: { earned: boolean }) {
  return <GameArt className="mission-reward-star">{({ gold, pearl }) => <>
    <path d="M32 4 40 21 59 24 46 38 48 58 32 50 16 58 18 38 5 24 24 21Z" fill={earned ? gold : pearl}/>
    {earned && <><path d="M32 9 35 30 11 26 26 24Z" fill="#fff5a6" stroke="none"/><path d="m32 36 13 15-13-6-11 6Z" fill="#de8d33" stroke="none"/><path d="m27 22 4-8" stroke="white"/></>}
  </>}</GameArt>;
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

const medalFinish = { S: ['#fff6a8', '#ffcf3f', '#e58a1f'], A: ['#ffffff', '#bfe3fb', '#6ea6d6'], B: ['#e4fff0', '#7fdcaa', '#35a272'] };

/** Round medal on two ribbon tails. The grade itself is text laid over it. */
export function RankMedalArt({ grade }: { grade: keyof typeof medalFinish }) {
  const [light, mid, dark] = medalFinish[grade];
  const petals = Array.from({ length: 12 }, (_, i) => i * 30);
  return <GameArt className="mission-rank-medal" viewBox="0 0 96 108">{({ pink }) => <>
    <path d="m29 66-13 34 15-5 8 11 13-34Zm38 0 13 34-15-5-8 11-13-34Z" fill={pink}/>
    <g fill={mid} strokeWidth="6">{petals.map(turn => <circle key={turn} cx="48" cy="11" r="8.5" transform={`rotate(${turn} 48 44)`}/>)}</g>
    <g fill={mid} stroke="none">{petals.map(turn => <circle key={turn} cx="48" cy="11" r="8.5" transform={`rotate(${turn} 48 44)`}/>)}</g>
    <circle cx="48" cy="44" r="33" fill={mid} stroke="none"/>
    <circle cx="48" cy="44" r="27" fill={light} stroke={dark} strokeWidth="3"/>
    <path d="M27 38a22 22 0 0 1 15-15" stroke="#fff" strokeWidth="4"/>
  </>}</GameArt>;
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
