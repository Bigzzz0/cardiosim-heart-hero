import { GameArt } from './GameArt';
import './ChartHudArt.css';

type SymbolKind = 'mission' | 'score' | 'stable' | 'unstable' | 'critical' | 'clock' | 'folder';

export function ChartHudArt({ kind }: { kind: SymbolKind }) {
  return <GameArt className={'chart-hud-art chart-hud-' + kind}>{({ blue, pearl, pink, gold, violet, steel }) => {
    switch (kind) {
      case 'folder': return <>
        <path d="M6 51V14Q6 9 11 9H24L30 15H49Q54 15 54 20V53Z" fill={blue}/>
        {[pink,gold,violet].map((color,i) => <rect key={color} x="48" y={18+i*11} width="12" height="11" rx="3" fill={color} strokeWidth="2.5"/>)}
        <rect x="10" y="11" width="40" height="43" rx="4" transform="rotate(-9 30 32)" fill={pearl}/>
        <rect x="13" y="9" width="39" height="44" rx="4" fill={pearl}/>
        <rect x="23" y="5" width="18" height="9" rx="4" fill={steel}/>
        <path d="M20 21H43M20 27H36" stroke="#73afd7"/>
        <path d="M4 33H22L28 38H54L51 54Q51 58 46 58H12Q7 58 7 53Z" fill={blue}/>
        <path d="M10 38H20L26 43H31" stroke="white"/>
        <circle cx="42" cy="43" r="10" fill={pink}/>
        <path d="M37 43L41 47L47 39" stroke="white"/>
      </>;
      case 'mission': return <>
        <rect x="10" y="9" width="44" height="50" rx="8" fill={blue} strokeWidth="5"/>
        <rect x="16" y="15" width="32" height="37" rx="5" fill={pearl} stroke="none"/>
        <rect x="22" y="4" width="20" height="13" rx="5" fill={steel} strokeWidth="4"/>
        <path d="M22 34L29 41L42 26" stroke="#167b76" strokeWidth="7"/>
      </>;
      case 'score': return <>
        <path d="M32 4L41 21L60 25L46 38L49 58L32 49L14 58L18 38L4 25L23 21Z" fill={gold} strokeWidth="5"/>
        <path d="M16 28L27 26L32 16" stroke="white" strokeWidth="5"/>
      </>;
      case 'clock': return <>
        <circle cx="32" cy="32" r="28" fill={blue} strokeWidth="4"/>
        <circle cx="32" cy="32" r="21" fill={pearl} strokeWidth="2"/>
        <path d="M32 18V32L43 38" strokeWidth="6"/>
        <circle cx="32" cy="32" r="4" fill={pink} strokeWidth="2"/>
      </>;
      case 'stable': return <>
        <path d="M32 55Q4 37 4 21C4 7 23 2 32 16C41 2 60 7 60 21Q60 37 32 55Z" fill={pink} strokeWidth="5"/>
        <path d="M14 30H24L29 21L35 39L40 30H50" stroke="white" strokeWidth="5"/>
      </>;
      default: return <>
        <path d="M27 9Q32 1 37 9L59 48Q63 56 54 56H10Q1 56 5 48Z" fill={kind === 'critical' ? pink : gold} strokeWidth="5"/>
        <path d="M32 23V35M32 45V46" strokeWidth="7"/>
      </>;
    }
  }}</GameArt>;
}
