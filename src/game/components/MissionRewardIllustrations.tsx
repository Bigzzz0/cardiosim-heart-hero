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
