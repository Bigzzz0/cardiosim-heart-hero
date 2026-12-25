import { GameArt } from './GameArt';

export type VitalKind = 'hr' | 'bp' | 'rr' | 'spo2';

/** One picture per vital sign, shared by the handover, recovery and summary screens. */
export function VitalArt({ kind, className }: { kind: VitalKind; className?: string }) {
  return <GameArt className={className}>{({ pink, pearl, steel, violet, blue }) => {
    switch (kind) {
      case 'hr': return <>
        <path d="M32 57C10 42 5 31 7 21 9 9 24 5 32 17 40 5 55 9 57 21 59 31 54 42 32 57Z" fill={pink}/>
        <path d="M14 22c1-6 6-8 10-7" stroke="#fff"/>
        <path d="M11 34h11l4-8 7 16 5-12 3 4h12" stroke="#fff" strokeWidth="3.6"/>
      </>;
      case 'bp': return <>
        <path d="M50 44c8 2 9 9 3 13" strokeWidth="5"/>
        <ellipse cx="50" cy="58" rx="8" ry="4.5" fill={pink} strokeWidth="2.6"/>
        <circle cx="29" cy="28" r="23" fill={steel}/>
        <circle cx="29" cy="28" r="17" fill={pearl} strokeWidth="2.4"/>
        <path d="M17 30h3m2-11 2 2m5-6v3m9 1-2 2m6 9h-3" strokeWidth="2.4"/>
        <path d="m29 29 9-9" stroke="#e34576" strokeWidth="3.6"/>
        <circle cx="29" cy="29" r="3" fill="#22496b" stroke="none"/>
      </>;
      case 'rr': return <>
        <path d="M27 24C18 14 6 26 6 44c0 14 12 14 19 8 4-4 4-18 2-28Z" fill={violet}/>
        <path d="M37 24c9-10 21 2 21 20 0 14-12 14-19 8-4-4-4-18-2-28Z" fill={violet}/>
        <path d="M32 6v18m0 0-9 9m9-9 9 9" strokeWidth="6"/>
        <path d="M32 7v16m0 0-8 8m8-8 8 8" stroke="#d9efff" strokeWidth="2.4"/>
        <path d="M11 43c0-6 3-11 6-14" stroke="#fff"/>
      </>;
      default: return <>
        <path d="M32 4c9 14 21 24 21 36a21 21 0 0 1-42 0C11 28 23 18 32 4Z" fill={blue}/>
        <path d="M18 39c0-7 4-12 8-16" stroke="#fff"/>
        <circle cx="30" cy="42" r="7" stroke="#fff" strokeWidth="3.4"/>
        <path d="M41 47c1-4 6-3 5 0l-5 6h6" stroke="#fff" strokeWidth="2.6"/>
      </>;
    }
  }}</GameArt>;
}
