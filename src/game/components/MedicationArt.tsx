import { AmpouleBody, AmpouleTop, NeckRing, OpenRim } from './AmpouleArt';
import { GameArt } from './GameArt';

export function Ampoule({ className = 'workbench-prop-art', open = false }: { className?: string; open?: boolean }) {
  return <GameArt className={className} viewBox="0 0 64 96">{({ pearl, blue, pink }) => <>
    <g transform="translate(2.6 .4) scale(.49)">
      <AmpouleBody pearl={pearl} blue={blue} pink={pink} line={6.6} simple/>
      {open ? <OpenRim line={5}/> : <><AmpouleTop pearl={pearl} line={6.6}/><NeckRing color="#3d89da" line={8}/></>}
    </g>
  </>}</GameArt>;
}

export function SyringeArt({ ratio, className = 'workbench-prop-art', scaleMax = 5 }:
  { ratio?: number; className?: string; scaleMax?: number }) {
  const compact = ratio === undefined;
  const level = (ratio ?? 0) * 200;
  const handle = compact ? 332 : 296 + level * .5;
  return <GameArt className={className} viewBox={compact ? '0 0 360 100' : '0 0 420 100'} stretch={!compact}>
    {({ blue, steel, pearl, pink }) => <g strokeWidth={compact ? 7 : 4}>
      <path d="M3 53L17 46.5H48V53.5Z" fill={steel} strokeWidth={compact ? 4 : 2.6}/>
      <path d="M36 45L52 39V30Q52 27 55 27H66V73H55Q52 73 52 70V61L36 55Z" fill={blue} strokeWidth={compact ? 5.5 : 3.5}/>
      <path d="M42 48L52 44M58 34V45" stroke="#e9fbff" strokeWidth="3"/>
      <rect x="62" y="23" width="214" height="54" rx="9" fill={pearl}/>
      <rect x={70+level} y="41" width={handle-70-level} height="18" rx="4" fill={steel} strokeWidth={compact ? 5 : 3.5}/>
      <path d={`M${78+level} 53H${handle-3}`} stroke="#6d93b8" strokeWidth="2.5"/>
      <path d={`M${handle+6} 24q-6 0-6 7v38q0 7 6 7h4q7 0 6-7-3-19 0-38 1-7-6-7Z`} fill={pink}/>
      <path d={`M${handle+6} 33v14`} stroke="white" strokeWidth="3"/>
      <rect x="65" y="27" width={level} height="46" rx="3" fill={blue} fillOpacity=".78" stroke="none"/>
      <rect x={65+level} y="30" width="14" height="40" rx="2" fill="#1b3450" stroke="none"/>
      <path d={`M${67.5+level} 29V71M${76.5+level} 29V71`} stroke="#33567c" strokeWidth="5"/>
      <path d={`M${67.5+level} 34V48M${76.5+level} 34V48`} stroke="#8db4d6" strokeWidth="1.8"/>
      <path d="M90 60H262V69H90Z" fill="#1d4f86" fillOpacity=".12" stroke="none"/>
      <path d="M90 47H226M240 47H254" stroke="#fff" strokeWidth="6"/>
      <rect x="273" y="12" width="14" height="76" rx="6" fill={steel}/>
      {Array.from({length: scaleMax * 2 + 1}, (_, i) =>
        <path key={i} d={`M${65+i*100/scaleMax} 24v${i%2 ? 9 : 17}`} stroke="#213e61" strokeWidth={compact ? 3.5 : i % 2 ? 1.6 : 2.5}/>)}
    </g>}
  </GameArt>;
}
