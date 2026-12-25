import { GameArt } from '../components/GameArt';
import { VitalArt } from '../components/VitalArt';
import type { MiniGameId } from './catalog';
import type { TriageArt } from './triageRules';

/** Cover picture of each mini-game, drawn in the same line and finish as the bedside tools. */
export function MiniArt({ id }: { id: MiniGameId }) {
  return <GameArt viewBox="0 0 96 96">{({ blue, pearl, pink, gold, steel, violet }) => {
    switch (id) {
      case 'drip': return <>
        <path d="M22 6v84" stroke="#22496b" strokeWidth="8"/><path d="M22 7v82" stroke="#d5e9f7" strokeWidth="3.6"/>
        <path d="M22 10h16" strokeWidth="6"/>
        <path d="M28 15h26c4 0 6 3 6 7v22c0 7-6 10-11 11v4H33v-4c-5-1-11-4-11-11V22c0-4 2-7 6-7Z" fill={pearl}/>
        <path d="M25 32c6-4 10 3 16 0 6-3 10 1 16-1v13c0 6-5 8-10 9H35c-5-1-10-3-10-9Z" fill={blue} stroke="none"/>
        <path d="M30 21h11" stroke="#e34576" strokeWidth="4"/>
        <rect x="33" y="59" width="16" height="17" rx="5" fill={pearl}/>
        <path d="M41 62c3 4 4 5 4 7a4 4 0 0 1-8 0c0-2 1-3 4-7Z" fill={blue} strokeWidth="2"/>
        <path d="M41 76c0 12 12 14 22 10" strokeWidth="6"/><path d="M41 76c0 12 12 14 22 10" stroke="#a8e1ff" strokeWidth="2.6"/>
        <rect x="62" y="56" width="26" height="36" rx="8" fill={steel}/>
        <circle cx="75" cy="74" r="10" fill={pink}/>
        <path d="M75 64v20m-7-17 14 14m0-14L68 81" stroke="#fff" strokeWidth="2.2"/>
        <path d="m75 38-6 9h12Zm0 0v0" fill={gold} strokeWidth="2.6"/>
      </>;
      case 'beat': return <>
        <rect x="6" y="14" width="84" height="56" rx="13" fill={blue}/>
        <rect x="13" y="21" width="70" height="42" rx="7" fill="#123455" strokeWidth="2.6"/>
        <path d="M16 47h11l4-5 4 5h5l4-20 6 30 4-10h7l3-4 4 4h11" stroke="#6ff0c4" strokeWidth="3.4"/>
        <circle cx="44" cy="28" r="8" stroke="#ff80a4" strokeWidth="3.4"/>
        <path d="M61 95c-1-7-10-10-13-15-2-4 3-7 6-4l4 4V58c0-6 9-6 9 0v13c10 1 17 3 16 12l-2 12Z" fill={pearl}/>
        <path d="M67 71v8m7-7v8" strokeWidth="2.6"/>
        <path d="m19 72-4 9m13-9 4 9" strokeWidth="5"/>
      </>;
      default: return <>
        <rect x="35" y="7" width="37" height="45" rx="8" fill={pearl} transform="rotate(11 53 30)"/>
        <rect x="22" y="9" width="37" height="45" rx="8" fill={violet} transform="rotate(-8 40 31)"/>
        <rect x="27" y="14" width="26" height="33" rx="5" fill={pearl} strokeWidth="2.4" transform="rotate(-8 40 31)"/>
        <path d="M40 41c-12-7-10-17-4-16 3 0 4 3 4 3s2-3 5-3c6 1 6 10-5 16Z" fill={pink} strokeWidth="2.6" transform="rotate(-8 40 31)"/>
        {([['A', 5, pink], ['B', 35, gold], ['C', 65, blue]] as const).map(([letter, x, paint]) => <g key={letter}>
          <path d={`M${x} 64h26l-3 24a4 4 0 0 1-4 3H${x + 7}a4 4 0 0 1-4-3Z`} fill={paint}/>
          <text x={x + 13} y="84" textAnchor="middle" fontSize="16" fontWeight="800" fill="#fff" stroke="#22496b" strokeWidth="3.4" paintOrder="stroke">{letter}</text>
        </g>)}
      </>;
    }
  }}</GameArt>;
}

/** One picture per finding card. */
export function FindingArt({ art }: { art: TriageArt }) {
  if (art === 'hr' || art === 'bp' || art === 'rr' || art === 'spo2') return <VitalArt kind={art}/>;
  const skin = '#ffe1cc';
  return <GameArt>{({ blue, pearl, pink, gold, steel, violet }) => {
    switch (art) {
      case 'sputum': return <>
        <path d="M14 27h36l-4 27a5 5 0 0 1-5 4H23a5 5 0 0 1-5-4Z" fill={steel}/>
        <path d="M12 27c4-8 9-4 13-9 5 4 9-3 13 2 6-3 9 2 14 7Z" fill={pink}/>
        <circle cx="23" cy="14" r="5" fill={pink} strokeWidth="2.6"/><circle cx="40" cy="10" r="6.5" fill={pink} strokeWidth="2.6"/><circle cx="33" cy="22" r="4" fill={pearl} strokeWidth="2.2"/>
      </>;
      case 'speech': return <>
        <path d="M8 10h48a4 4 0 0 1 4 4v26a4 4 0 0 1-4 4H32L20 56V44H8a4 4 0 0 1-4-4V14a4 4 0 0 1 4-4Z" fill={pearl}/>
        <path d="M15 27h6m8 0h3m9 0h2" stroke="#e34576" strokeWidth="6"/>
      </>;
      case 'airway': return <>
        <path d="M44 6C24 4 12 14 13 28l-6 9 7 2v7c0 4 4 5 10 4v10h24c-2-14 8-18 8-32C56 14 52 8 44 6Z" fill={skin}/>
        <path d="M9 41h15c9 0 11 5 11 18" stroke="#22496b" strokeWidth="8"/><path d="M10 41h14c8 0 11 6 11 17" stroke="#8fdcff" strokeWidth="4"/>
        <path d="M23 25h.1" strokeWidth="5"/>
      </>;
      case 'head': return <>
        <path d="M13 30C5 26 6 42 15 42c3 12 9 16 17 16s14-4 17-16c9 0 10-16 2-12L49 15H15Z" fill={skin}/>
        <path d="M12 32C5 20 13 6 32 6s27 14 20 26c-3-8-9-12-16-13-3 5-14 7-24 13Z" fill={pearl}/>
        <path d="M24 34v2m16-2v2m-13 10q5 3 10 0" strokeWidth="3"/>
      </>;
      case 'muscle': return <>
        <path d="M10 58c1-16 9-20 14-22V24h16v12c5 2 13 6 14 22Z" fill={skin}/>
        <path d="M22 22c-6-14 6-18 10-18s16 4 10 18c-2 7-18 7-20 0Z" fill={skin}/>
        <path d="M26 32 18 45m20-13 8 13" stroke="#e34576" strokeWidth="4"/><path d="M25 52h14" strokeWidth="2.6"/>
        <path d="m8 30 5-7 5 7M46 30l5-7 5 7" stroke="#3478c5"/>
      </>;
      case 'lungs': return <>
        <path d="M27 24C18 14 6 26 6 44c0 14 12 14 19 8 4-4 4-18 2-28Z" fill={violet}/><path d="M37 24c9-10 21 2 21 20 0 14-12 14-19 8-4-4-4-18-2-28Z" fill={violet}/>
        <path d="M32 6v18m0 0-7 7m7-7 7 7" strokeWidth="4.6"/>
        {[[14, 46], [20, 39], [44, 40], [50, 47], [16, 36], [48, 34]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="2.7" fill={gold} strokeWidth="1.6"/>)}
      </>;
      case 'chest': return <>
        <path d="M8 58V30c0-9 8-12 15-14 3 6 15 6 18 0 7 2 15 5 15 14v28Z" fill={skin}/>
        <path d="M23 16C22 34 28 42 32 42s10-8 9-26" stroke="#3478c5" strokeWidth="4"/><circle cx="32" cy="45" r="7" fill={blue}/><circle cx="32" cy="45" r="2" fill="#fff" stroke="none"/>
      </>;
      case 'pulse': return <>
        <rect x="5" y="12" width="54" height="40" rx="9" fill={blue}/><rect x="10" y="17" width="44" height="30" rx="5" fill="#123455" strokeWidth="2.4"/>
        <path d="M12 36h4l3-12 4 17 2-5h9l3-12 4 17 2-5h1l3-12 4 17" stroke="#6ff0c4" strokeWidth="2.8"/>
      </>;
      case 'refill': return <>
        <path d="M22 60V24c0-22 22-22 22 0v36Z" fill={skin}/><path d="M26 27c0-16 14-16 14 0 0 9-14 9-14 0Z" fill={pink}/>
        <path d="M52 14c8 5 8 17 1 23m0 0 1-8m-1 8 7-2" stroke="#e34576"/>
      </>;
      default: return <>
        <path d="M4 26h20c6-10 14-14 22-13 5 0 6 5 2 6l-6 2h14c6 0 6 6 1 7 5 1 4 7 0 7 3 1 2 7-3 7 2 2 0 6-4 6H36c-6 0-9-2-12-4H4Z" fill={skin}/>
        <path d="M6 24v23" stroke="#3478c5" strokeWidth="7"/><circle cx="21" cy="36" r="5.5" stroke="#e34576" strokeWidth="3.4"/>
      </>;
    }
  }}</GameArt>;
}
