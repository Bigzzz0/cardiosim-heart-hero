import { DiagnosisArt } from './DiagnosisArt';
import { NursingArt } from './NursingArt';
import { GameArt } from './GameArt';
import { FluidArt } from './FluidArt';

export function CareSymbol({ name }: { name: string }) {
  if (['monitoring','oxygen','supine','labs'].includes(name)) return <NursingArt name={name}/>;
  if (name === 'drinking') return <FluidArt kind="drink"/>;
  if (name === 'iv') return <FluidArt kind="iv"/>;
  return <GameArt className="care-symbol">{({ blue, pink, pearl, violet, gold, steel }) => {
    switch (name) {
      case 'output': return <>
        <path d="M32 56C25 51 5 37 5 21C5 6 23 2 32 15C42 2 59 6 59 21C59 37 40 51 32 56Z" fill={pink}/>
        <path d="M13 21Q14 15 20 15M12 32H23L28 24L34 40L39 30H51" stroke="white" strokeWidth="4.5"/>
      </>;
      case 'gas': return <>
        <path d="M26 17Q20 11 12 24C6 34 1 54 10 55L24 51Q29 50 28 39ZM38 17Q44 11 52 24C58 34 63 54 54 55L40 51Q35 50 36 39Z" fill={pink}/>
        <path d="M32 6V25L19 36M32 25L45 36" strokeWidth="8"/>
        <path d="M32 6V25L19 36M32 25L45 36" stroke="#e7faff" strokeWidth="3.5"/>
        <path d="M11 43L14 34M50 31L53 40" stroke="white"/>
      </>;
      case 'fluid': return <>
        <path d="M28 5C25 13 7 30 7 40A21 20 0 0 0 49 40C49 29 32 13 28 5Z" fill={blue}/>
        <path d="M16 41Q16 34 21 29" stroke="white" strokeWidth="6"/>
        <path d="M51 5Q36 25 51 26Q66 25 51 5Z" fill={pearl}/>
      </>;
      case 'electrolyte': case 'labs': return <>
        <path d="M24 10V26L7 50Q3 58 14 58H50Q61 58 57 50L40 26V10Z" fill={pearl}/>
        <path d="M21 34Q29 32 36 35L44 36L54 51Q56 55 50 55H14Q8 55 11 51Z" fill={violet} stroke="none"/>
        <rect x="19" y="5" width="26" height="9" rx="4" fill={blue}/>
        <path d="M19 48L23 42" stroke="white" strokeWidth="5"/>
        <circle cx="36" cy="44" r="4" fill="white" stroke="none"/><circle cx="30" cy="27" r="2.5" fill="#9174d6" stroke="none"/>
      </>;
      case 'monitoring': return <>
        <path d="M25 45V54H39V45M18 55H46" strokeWidth="6"/>
        <rect x="4" y="8" width="56" height="39" rx="8" fill={blue}/>
        <rect x="10" y="14" width="44" height="26" rx="5" fill="#163659"/>
        <path d="M14 28H21L26 19L32 35L38 25L42 28H49" stroke="#83f3ff" strokeWidth="4"/>
      </>;
      case 'oxygen': return <>
        <path d="M15 24C-3 20 4 54 28 46M49 24C67 20 60 54 36 46" stroke="#427ca5" strokeWidth="4"/>
        <path d="M20 15Q32 -2 44 15L54 38Q55 51 32 53Q9 51 10 38Z" fill={blue}/>
        <path d="M19 32L25 18" stroke="white" strokeWidth="5"/>
        <circle cx="32" cy="38" r="10" fill={pearl}/><path d="M32 39V60" strokeWidth="7"/><path d="M32 39V60" stroke="#a6e8ff"/>
      </>;
      case 'supine': return <>
        <path d="M6 12V50M58 31V50M6 44H58" strokeWidth="6"/>
        <path d="M8 27L16 16L34 29H54Q59 29 59 39H26Z" fill={blue}/>
        <rect x="11" y="15" width="20" height="11" rx="5" transform="rotate(33 21 21)" fill={pearl}/>
        <circle cx="12" cy="53" r="4" fill={steel}/><circle cx="52" cy="53" r="4" fill={steel}/>
      </>;
      case 'diuresis': return <g transform="rotate(42 32 32)">
        <rect x="17" y="2" width="30" height="60" rx="15" fill={pearl}/>
        <path d="M17 32V17A15 15 0 0 1 47 17V32Z" fill={pink}/>
        <path d="M25 15V24M25 39V47" stroke="white" strokeWidth="5"/>
      </g>;
      case 'injection': return <g transform="rotate(-45 32 32)">
        <path d="M3 32H56M56 24V40" strokeWidth="5"/>
        <rect x="14" y="22" width="30" height="20" rx="3" fill={blue}/>
        <path d="M44 17V47M22 22V29M31 22V29"/>
      </g>;
      case 'safe': case 'verify': return <>
        <path d="M32 4L56 14V31Q55 49 32 60Q9 49 8 31V14Z" fill={blue}/>
        <path d="M20 31L29 40L44 22" stroke="white" strokeWidth="7"/>
      </>;
      default: return <>
        <rect x="10" y="9" width="44" height="51" rx="7" fill={blue}/>
        <rect x="16" y="15" width="32" height="38" rx="3" fill={pearl} strokeWidth="2"/>
        <rect x="22" y="4" width="20" height="13" rx="5" fill={gold}/>
        <path d="M23 28H41M23 37H41M23 46H33" stroke="#4073a0" strokeWidth="4"/>
      </>;
    }
  }}</GameArt>;
}

export function CareArt({id}:{id:string}) {
  const name = id.startsWith('evidence-') ? 'note' : id.split('-').pop()!;
  return <span aria-hidden="true" className={'care-art art-'+name}>{id.startsWith('diagnosis-') || id.startsWith('evidence-') ? <DiagnosisArt id={id}/> : <CareSymbol name={name}/>}</span>;
}
