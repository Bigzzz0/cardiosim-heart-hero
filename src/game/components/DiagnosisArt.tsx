import { GameArt, type Paints } from './GameArt';
import './diagnosis-art.css';

function CardItem({ topic, paints }: { topic: string; paints: Paints }) {
  const { pink, blue, gold, violet, pearl, steel } = paints;
  switch (topic) {
    case 'output': return <>
      <path d="M21 27L16 9L25 6L31 23M35 22V6H44V22" fill={blue}/>
      <path d="M29 21C28 5 51 3 53 20" strokeWidth="10"/>
      <path d="M29 21C28 5 51 3 53 20" stroke="#ff9fb3" strokeWidth="4"/>
      <path d="M32 58C20 50 4 39 4 26C4 13 22 8 32 22C42 8 60 13 60 26C60 39 44 50 32 58Z" fill={pink}/>
      <path d="M11 26Q12 20 18 20M15 35H24L28 28L34 44L39 33L42 35H50" stroke="#fff" strokeWidth="4"/>
      <path d="M42 45Q50 39 53 32" stroke="#bb3162" strokeWidth="2.5"/>
    </>;
    case 'gas': return <>
      <path d="M25 17C17 11 4 31 4 49Q4 58 14 56L23 53Q29 51 28 39L27 21ZM39 17C47 11 60 31 60 49Q60 58 50 56L41 53Q35 51 36 39L37 21Z" fill={pink}/>
      <path d="M32 6V25L18 37M32 25L46 37" strokeWidth="10"/>
      <path d="M32 6V25L18 37M32 25L46 37" stroke="#9ae9ff" strokeWidth="4.5"/>
      <path d="M10 43Q11 35 15 29M47 24L50 29" stroke="white" strokeWidth="4"/>
      <path d="M21 36L23 42M44 36L42 42" stroke="#f2ffff" strokeWidth="3"/>
      <circle cx="53" cy="10" r="6" fill={blue} strokeWidth="2.5"/><circle cx="12" cy="13" r="4" fill={pearl} strokeWidth="2.5"/>
    </>;
    case 'fluid': return <>
      <path d="M27 5C22 16 5 28 5 39A22 21 0 0 0 49 39C49 28 32 16 27 5Z" fill={blue}/>
      <path d="M9 39Q17 34 27 39T45 39C42 61 13 61 9 39" fill="#216bb8" opacity=".48" stroke="none"/>
      <path d="M14 38Q14 33 21 26M17 46L18 47" stroke="white" strokeWidth="5"/>
      <path d="M52 7Q36 30 52 31Q69 30 52 7Z" fill={pearl} strokeWidth="3"/>
      <circle cx="36" cy="43" r="3.4" stroke="#ceffff" strokeWidth="2"/>
      <circle cx="30" cy="49" r="1.6" fill="#ceffff" stroke="none"/>
    </>;
    default: return <>
      <path d="M20 11V26L5 49Q1 58 13 58H46Q59 58 54 49L39 26V11Z" fill={pearl}/>
      <path d="M19 35Q25 31 32 34T42 35L51 50Q53 55 45 55H13Q7 55 9 50Z" fill={violet} stroke="none"/>
      <rect x="15" y="5" width="29" height="10" rx="4" fill={steel}/>
      <path d="M16 49L21 41M25 25V21" stroke="#fff" strokeWidth="4"/>
      <circle cx="36" cy="45" r="3" fill="white" stroke="none"/>
      <circle cx="51" cy="23" r="9" fill={gold} strokeWidth="2.5"/>
      <path d="M47 23H55M51 19V27" strokeWidth="2.5"/>
    </>;
  }
}

// Every evidence slip uses the same paper and clip, including the distractors.
// The miniature represents the observation, never the slot or its correctness.
function Observation({ topic, paints }: { topic: string; paints: Paints }) {
  const { pink, blue, violet, pearl, gold } = paints;
  const mark = (() => {
    switch (topic) {
      case 'output': return <path d="M7 21H14L18 13L24 28L29 18L32 21H38" stroke="#d34570" strokeWidth="4"/>;
      case 'gas': return <><circle cx="17" cy="21" r="7" fill={blue}/><circle cx="30" cy="15" r="4" fill={blue} strokeWidth="2.5"/></>;
      case 'fluid': return <><rect x="9" y="11" width="26" height="18" rx="5" fill={blue}/><path d="M16 19Q22 13 28 19M22 23L25 18" strokeWidth="2.5"/></>;
      case 'electrolyte': return <><path d="M15 13V25A4 4 0 0 0 23 25V13M27 13V25A4 4 0 0 0 35 25V13" fill={violet} strokeWidth="2.5"/><path d="M13 12H25M26 12H36" strokeWidth="3"/></>;
      case 'abdominal': return <path d="M18 11V16C18 24 27 8 32 18C38 31 21 24 18 29L13 26Q15 20 12 17V11Z" fill={pink} strokeWidth="2.5"/>;
      default: return <path d="M9 18Q16 17 18 14T23 17Q28 10 36 17L32 28Q25 22 20 28L15 25L9 27Z" fill={blue} strokeWidth="2.5"/>;
    }
  })();
  return <g transform="translate(8 7) rotate(-7 23 25)">
    <rect x="5" y="4" width="43" height="48" rx="6" fill={blue}/>
    <rect x="0" y="0" width="44" height="48" rx="5" fill={pearl}/>
    <rect x="12" y="-4" width="20" height="10" rx="4" fill={gold} strokeWidth="2.8"/>
    {mark}
    <path d="M9 35H34M9 41H25" stroke="#5583a8" strokeWidth="3"/>
  </g>;
}

export function DiagnosisArt({ id }: { id: string }) {
  const topic = id.slice(id.indexOf('-') + 1);
  return <GameArt className="care-symbol diagnosis-symbol">{paints => <>
    <ellipse cx="32" cy="58" rx="23" ry="4" fill="#1c517f" opacity=".16" stroke="none"/>
    {id.startsWith('evidence-') ? <Observation topic={topic} paints={paints}/> : <CardItem topic={topic} paints={paints}/>}
  </>}</GameArt>;
}

