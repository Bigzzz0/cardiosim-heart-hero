import { GameArt } from './GameArt';
import type { ActivityItem } from '../types';

export function FluidArt({ kind, className }: { kind: NonNullable<ActivityItem['visual']>; className?: string }) {
  return <GameArt className={className}>{({ pearl, blue, gold }) => <>
    {kind === 'iv' ? <>
      <path d="M25 12V9A7 7 0 0 1 39 9V12M32 49V58Q32 62 39 61H45"/>
      <path d="M16 13Q31 8 48 13L51 21V44Q51 50 45 50H19Q13 50 13 44V21Z" fill={pearl}/>
      <path d="M15 29Q23 25 32 29T49 28V43Q49 48 44 48H20Q15 48 15 43Z" fill={blue} stroke="none"/>
      <path d="M20 19V40" stroke="white" strokeWidth="4"/>
      <path d="M40 20H46M43 26H46M40 32H46M43 38H46" strokeWidth="2.4"/>
      <rect x="26" y="50" width="12" height="7" rx="2" fill={blue}/>
      <path d="M30 20V32M24 26H36" stroke="#eb5486" strokeWidth="4"/>
    </> : kind === 'urine' ? <>
      <path d="M11 17H53L49 53Q48 60 32 60T15 53Z" fill={pearl}/>
      <path d="M15 33Q22 30 32 33T49 32L46 52Q42 59 18 53Z" fill={gold} stroke="none"/>
      <path d="M20 24L23 49" stroke="white" strokeWidth="4"/>
      <path d="M37 27H48M41 35H47M36 43H46M40 50H45" strokeWidth="2.7"/>
      <rect x="8" y="8" width="48" height="12" rx="5" fill={gold}/>
      <path d="M16 12H37" stroke="#fff9da" strokeWidth="3"/>
    </> : <>
      <path d="M10 18H52L46 55Q45 60 31 60T16 55Z" fill={pearl}/>
      <path d="M15 31Q22 27 30 31T48 30L44 53Q42 58 19 54Z" fill={blue} stroke="none"/>
      <path d="M28 44L39 9L53 3" strokeWidth="7"/>
      <path d="M28 44L39 9L53 3" stroke="#ff85a7" strokeWidth="4"/>
      <path d="M18 25L22 48" stroke="white" strokeWidth="4"/>
      <path d="M10 18Q31 23 52 18" strokeWidth="4"/>
      <circle cx="39" cy="40" r="3.5" fill="white" stroke="none"/>
      <circle cx="33" cy="49" r="2" fill="white" stroke="none"/>
    </>}
  </>}</GameArt>;
}
