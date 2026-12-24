import { GameArt } from './GameArt';

export function Ampoule({ className = 'workbench-prop-art', open = false }: { className?: string; open?: boolean }) {
  return <GameArt className={className} viewBox="0 0 64 96">{({ pearl, blue, pink }) => <>
    <path d={`${open ? 'M27 25H37' : 'M24 6Q32 3 40 6L37 25'}C37 31 51 32 51 45V82Q51 91 42 91H22Q13 91 13 82V45C13 32 27 31 27 25Z`} fill={pearl}/>
    <path d="M16 48Q25 43 33 47T48 46V82Q48 88 42 88H22Q16 88 16 82Z" fill={blue} stroke="none"/>
    {open ? <ellipse cx="32" cy="25" rx="6.5" ry="2.2" fill="#dff4ff"/> : <><path d="M25 24H39" stroke="#3d89da" strokeWidth="5"/><path d="M30 10V18" stroke="white" strokeWidth="5"/></>}
    <path d="M21 42V77" stroke="white" strokeWidth="5"/>
    <rect x="14" y="54" width="36" height="24" rx="3" fill="white" stroke="#639acd" strokeWidth="2"/>
    <path d="M29 57H35V63H41V69H35V75H29V69H23V63H29Z" fill={pink} stroke="none"/>
    <path d="M31 33L26 37M40 83H34" stroke="white"/>
  </>}</GameArt>;
}

export function SyringeArt({ ratio, className = 'workbench-prop-art', scaleMax = 5 }:
  { ratio?: number; className?: string; scaleMax?: number }) {
  const compact = ratio === undefined;
  const level = (ratio ?? 0) * 200;
  const handle = compact ? 332 : 296 + level * .5;
  return <GameArt className={className} viewBox={compact ? '0 0 360 100' : '0 0 420 100'} stretch={!compact}>
    {({ blue, steel, pearl }) => <g strokeWidth={compact ? 7 : 4}>
      <path d="M3 50H54" strokeWidth={compact ? 6 : 3}/>
      <path d="M39 44L66 37V63L39 56Z" fill={blue}/>
      <rect x="53" y="35" width="12" height="30" rx="4" fill={pearl}/>
      <rect x="62" y="27" width="214" height="54" rx="9" fill="#234669" fillOpacity=".16" stroke="none"/>
      <rect x="62" y="23" width="214" height="54" rx="9" fill={pearl}/>
      <rect x={70+level} y="41" width={handle-70-level} height="18" rx="4" fill={steel}/>
      <rect x={handle} y="25" width="15" height="50" rx="7" fill={blue}/>
      <path d={`M${handle+6} 32v16`} stroke="white" strokeWidth="3"/>
      <rect x="65" y="26" width="205" height="48" rx="5" fill="#e8f7ff" fillOpacity=".48" stroke="none"/>
      <rect x="65" y="27" width={level} height="46" rx="3" fill={blue} fillOpacity=".78" stroke="none"/>
      {level >= 4 && <path d={`M${63+level} 29q-4 20 0 42`} stroke="#e9fbff" strokeWidth="2" opacity=".72"/>}
      <rect x={65+level} y="25" width="10" height="50" rx="3" fill="#244464" stroke="none"/>
      <path d="M71 30H254M72 69H258" stroke="#fff" opacity=".85" strokeWidth="3"/>
      <path d="M84 36h24m8 0h9M76 68h21m125 0h27" stroke="#f8fdff" opacity=".76" strokeWidth="2"/>
      <path d="M74 73H260" stroke="#467ba5" opacity=".34" strokeWidth="2"/>
      {compact && <g fill="#fff" fillOpacity=".38" stroke="#80b6da" strokeWidth="1.5">
        <circle cx="124" cy="53" r="5"/><circle cx="139" cy="59" r="2.8"/><circle cx="150" cy="46" r="3.5"/>
      </g>}
      <rect x="273" y="12" width="14" height="76" rx="6" fill={steel}/>
      {Array.from({length: scaleMax * 2 + 1}, (_, i) =>
        <path key={i} d={`M${65+i*100/scaleMax} 24v${i%2 ? 9 : 17}`} stroke="#213e61" strokeWidth={compact ? 3.5 : i % 2 ? 1.6 : 2.5}/>)}
    </g>}
  </GameArt>;
}
