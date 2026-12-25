import React from 'react';
import type { WorkbenchObject } from '../types';

import { GameArt } from './GameArt';

type Prop = NonNullable<WorkbenchObject['visual']> | 'hands' | 'history' | 'monitor' | 'recheck' | 'order' | 'file' | 'mar' | 'unread-label';

export function WorkbenchObjectArt({visual}:{visual:Prop}) {
  return <GameArt className="workbench-prop-art" viewBox="0 0 108 64">
    {({ pearl, steel, blue, pink, gold }) => <>
      {visual === 'needle' && <g transform="translate(0 3) rotate(-16 54 32) translate(3 2) scale(.94)">
        <path d="M3 34.500 15 28.800H57V35.200H6Q3 35.200 3 34.500Z" fill={steel} strokeWidth="2.6"/><path d="M17 31H55" stroke="#fff" strokeWidth="1.8"/><path d="M8 33.400 15 30.200" stroke="#6f93b3" strokeWidth="1.6"/>
        <path d="M52 27Q56 25 59 25L66 21H86V43H66L59 39Q56 39 52 37Z" fill={blue}/>
        <path d="M69 28H83M69 36H83" stroke="#2a679f" strokeWidth="2.2"/><path d="M61 28 67 24.500H82" stroke="#e9fbff" strokeWidth="2.4"/>
        <path d="M86 15Q86 13 88 13H95Q99 13 99 17V47Q99 51 95 51H88Q86 51 86 49Z" fill={pearl}/><path d="M91.500 18V46" stroke="#8db4d6" strokeWidth="2"/>
      </g>}
      {visual === 'pad' && <g transform="rotate(-7 54 32)">
        <path d="M11 9 15 6 19 9 23 6 27 9 31 6 35 9 39 6 43 9 47 6 51 9 55 6 59 9 63 6 67 9V52L63 55 59 52 55 55 51 52 47 55 43 52 39 55 35 52 31 55 27 52 23 55 19 52 15 55 11 52Z" fill={blue}/>
        <path d="M12 15H66M12 46H66" stroke="#2a679f" strokeWidth="1.8" strokeDasharray="2 4"/>
        <path d="M31 21q10 11 0 17-10-6 0-17Z" fill="#fff" strokeWidth="2.4"/><path d="M17 20V41" stroke="#eafaff" strokeWidth="3"/>
        <path d="M49 22Q71 18 95 21 99 22 98 27 97 40 99 53 99 58 94 58 72 56 52 59 47 59 48 54 50 40 46 27 45 23 49 22Z" fill="#a4d4f0"/>
        <path d="M48 17Q70 13 93 16 97 17 96 22 95 35 97 47 97 52 92 52 71 50 51 53 46 53 47 48 49 35 45 22 44 18 48 17Z" fill={pearl}/>
        <path d="M49 38Q61 44 73 39T95 36L96 47Q96 51 92 51 71 49 51 52 47 52 48 47Z" fill="#6cc2f1" stroke="none" opacity=".5"/>
        <path d="M58 20V48M71 19V46M84 20V47M51 27H92M52 37H93" stroke="#90c2e2" strokeWidth="1.5"/><path d="M52 21.500Q61 19 70 19" stroke="#fff" strokeWidth="2.6"/>
      </g>}
      {visual === 'wristband' && <g transform="rotate(-7 54 32)">
        <path d="M6 30C6 12 30 5 54 5S102 12 102 30L94 33C92 20 74 15 54 15S16 20 14 33Z" fill="#3a82c4"/>
        <path d="M6 28C10 40 30 45 54 45S98 40 102 28V41C98 54 78 60 54 60S10 54 6 41Z" fill={blue}/>
        <path d="M10 37Q15 44 24 47M98 37Q94 43 87 46" stroke="#e6faff" strokeWidth="2.6"/>
        <path d="M27 26Q27 22 31 22 54 25 77 22 81 22 81 26V52Q81 56 77 56 54 59 31 56 27 56 27 52Z" fill={pearl}/>
        <path d="M35 32Q50 33.500 63 32M35 40Q46 41 55 40M35 48Q43 49 50 48" stroke="#5794c6" strokeWidth="3"/>
        <circle cx="69" cy="44" r="6.400" fill={pink} strokeWidth="2.4"/><path d="M66.500 42.500q1-2 3-1.800" stroke="#fff" strokeWidth="1.8"/>
      </g>}
      {visual === 'label' && <g transform="rotate(-6 54 32)">
        <path d="M17 8H91Q96 8 96 13V38L78 57H17Q12 57 12 52V13Q12 8 17 8Z" fill={pearl}/>
        <path d="M17 9.500H25V55.500H17Q13.500 55.500 13.500 52V13Q13.500 9.500 17 9.500Z" fill={pink} stroke="none"/><path d="M26 9V56" stroke="#c93c72" strokeWidth="1.8"/>
        <path d="M35 20H66M35 31H84M35 42H62" stroke="#578ab7"/>
        <path d="M74 56Q80 50 76 40 87 43 95 38Z" fill="#22496b" stroke="none" opacity=".16"/>
        <path d="M96 38Q87 41 78 37 81 48 78 57Z" fill={blue}/><path d="M83 41.500Q84 45 83.500 48" stroke="#eafbff" strokeWidth="2.2"/>
      </g>}
      {visual === 'hands' && <>
        <WashedHand cuff={blue} transform="translate(27 37.500) rotate(-9) scale(.92)"/>
        <WashedHand cuff={blue} transform="translate(81 37.500) rotate(9) scale(-.92 .92)"/>
        <path d="M37 53Q31 52 33 46 34 41 40 42 41 34 49 36 54 30 60 36 68 34 68 42 75 41 75 47 76 53 70 53 67 60 59 57 54 62 48 57 40 60 37 53Z" fill="#f3fbff" stroke="#3f8fc6" strokeWidth="2.6"/>
        <path d="M43 50q3 4 7 1m5 2q5 2 8-2M47 42q3-3 6-1" stroke="#a5d3ee" strokeWidth="2.2"/>
        <g fill="#e4f7ff" stroke="#3f8fc6" strokeWidth="2.2"><circle cx="54" cy="20" r="6"/><circle cx="63.500" cy="9" r="3.600"/><circle cx="46" cy="7" r="2.600"/></g><path d="M51 19q.6-2.400 2.800-2.800" stroke="#fff" strokeWidth="2.2"/>
      </>}
      {visual === 'history' && <g transform="rotate(-4 54 32)">
        <rect x="16" y="6" width="76" height="52" rx="8" fill={blue}/>
        <rect x="21" y="16" width="66" height="37" rx="4" fill={pearl}/>
        <circle cx="38" cy="30" r="6.5" fill="#ffdcc8" strokeWidth="2.4"/>
        <path d="M27 49c1-8 21-8 22 0Z" fill={blue} strokeWidth="2.4"/>
        <path d="M56 25H79M56 33H72" stroke="#5794c6"/>
        <path d="M80 36 92 58H68Z" fill={gold}/><path d="M80 44v6m0 4v.4" strokeWidth="3.2"/>
      </g>}
      {visual === 'monitor' && <>
        <path d="M46 52H62L64 57H72Q75 57 75 61H33Q33 57 36 57H44Z" fill={steel} strokeWidth="2.8"/>
        <path d="M22 3H86Q94 3 94 11V46Q94 54 86 54H22Q14 54 14 46V11Q14 3 22 3Z" fill={pearl}/>
        <path d="M24 9H84Q88 9 88 13V40Q88 44 84 44H24Q20 44 20 40V13Q20 9 24 9Z" fill="#12304a" strokeWidth="2.6"/>
        <path d="M22 20H66M22 31H66M33 11V42M44 11V42M55 11V42" stroke="#2c5877" strokeWidth="1"/>
        <path d="M23 29H32L35 25 38 29H41L45 14 50 39 53 29H57L60 25 63 29H66" stroke="#4ce3a4" strokeWidth="2.8"/>
        <path d="M73 17H82" stroke="#5ff0b2" strokeWidth="4"/><path d="M73 27H80" stroke="#65cbff" strokeWidth="4"/><path d="M73 36H82" stroke="#ffd35c" strokeWidth="4"/>
        <path d="M24 11.500H42L31 25 21.500 33V14Q21.500 11.500 24 11.500Z" fill="#fff" stroke="none" opacity=".13"/>
        <path d="M24 49H38" stroke="#8db4d6" strokeWidth="2.4"/><circle cx="83" cy="49" r="2.100" fill="#2fc08c" stroke="none"/><circle cx="75" cy="49" r="2.100" fill={pink} stroke="none"/>
      </>}
      {visual === 'order' && <>
        <path d="M28 3H68L84 19V58Q84 61 81 61H31Q28 61 28 58Z" fill={pearl}/>
        <path d="M68 3V19H84" fill={blue}/>
        <path d="M37 28V11h7a5 5 0 0 1 0 10h-7m7 0 10 9m0-9-10 9" stroke="#e2468f" strokeWidth="3.8"/>
        <path d="M37 39H74M37 47H74M37 55H58" stroke="#5794c6"/>
      </>}
      {visual === 'file' && <>
        <path d="M14 13Q14 8 19 8H42L49 15H87Q92 15 92 20V50H14Z" fill="#4c97da"/>
        <path d="M23 20H82V46H23Z" fill={pearl} strokeWidth="2.4"/>
        <path d="M9 28Q8 23 13 23H93Q98 23 97 28L93 56Q92 61 87 61H19Q14 61 13 56Z" fill={blue}/>
        <rect x="32" y="30" width="44" height="23" rx="5" fill="#fff" strokeWidth="2.6"/>
        <circle cx="43" cy="38" r="4.4" fill="#ffdcc8" strokeWidth="2"/><path d="M36 49c1-6 13-6 14 0Z" fill={pink} strokeWidth="2"/>
        <path d="M57 38H69M57 45H65" stroke="#5794c6" strokeWidth="2.8"/>
      </>}
      {visual === 'mar' && <>
        <rect x="16" y="5" width="66" height="54" rx="7" fill={pearl}/>
        <path d="M16 19V12Q16 5 23 5H75Q82 5 82 12V19Z" fill={blue}/>
        <path d="M17 32H81M17 45H81M38 20V58M60 20V58" stroke="#8fbfe3" strokeWidth="2.2"/>
        <path d="m22 26 3 3 5-5m-8 15 3 3 5-5m13-11 3 3 5-5" stroke="#1f9a76" strokeWidth="3"/>
        <circle cx="82" cy="45" r="15.5" fill={gold}/><circle cx="82" cy="45" r="10" fill="#fff" strokeWidth="2.4"/><path d="M82 39v6l4 3" strokeWidth="2.8"/>
      </>}
      {visual === 'unread-label' && <g transform="rotate(-5 54 32)">
        <path d="M17 6H91V52l-9 6-9-6-9 6-10-6-9 6-10-6-9 6-9-6Z" fill={pearl}/>
        <path d="M27 6V53" stroke="#fc739a" strokeWidth="7" strokeLinecap="butt"/>
        <path d="M17 6H91V52l-9 6-9-6-9 6-10-6-9 6-10-6-9 6-9-6Z"/>
        <path d="M38 17H48M38 27H46M38 37H48" stroke="#b7d2e6" strokeDasharray="1 6"/>
        <path d="M58 21q1-9 9.500-9 9 0 9 7.500 0 5-5.500 7.500-4 2-4 6M67 43v.4" stroke="#e2468f" strokeWidth="5.4"/>
      </g>}
      {visual === 'recheck' && <>
        <rect x="27" y="9" width="48" height="52" rx="7" fill={blue}/>
        <rect x="32" y="16" width="38" height="40" rx="3" fill={pearl}/>
        <rect x="41" y="4" width="20" height="11" rx="4" fill={steel}/>
        <path d="m37 27 3 3 5-6m4 4h15m-27 11 3 3 5-6m4 4h8" stroke="#3b86c4" strokeWidth="2.8"/>
        <circle cx="77" cy="44" r="14" fill={pink}/><path d="m70 44 5 5 9-10" stroke="#fff" strokeWidth="4.4"/>
      </>}
    </>}
  </GameArt>;
}

/** One open hand with the thumb to the right: a dark shape first, the same shape in skin colour over it. */
function WashedHand({ cuff, transform }: { cuff: string; transform: string }) {
  const shape = 'M-11.500-1-16-15M-4-3-6.500-23M4-3 4.500-25M11.500-1 15-20M8 11Q16 9 22-2M-11 0H11V8Q8 15 0 15T-11 8Z';
  return <g transform={transform}>
    <path d="M-12 13H12L14 25H-14Z" fill={cuff}/>
    <path d={shape} fill="#22496b" strokeWidth="12.4"/><path d={shape} fill="#ffdcc8" stroke="#ffdcc8" strokeWidth="6.800"/>
    <path d="M-10 13Q0 19 10 12" stroke="#f3b79c" strokeWidth="3"/><path d="M-9 5Q-2 0 8 3M3 13Q3 6 9 5" stroke="#dd9a80" strokeWidth="1.800"/>
    <path d="M-17-14.500-16.500-13M-7.500-22-7-17M3.300-24 3.400-18M14-19 13.300-15" stroke="#fff3ea" strokeWidth="1.900"/>
  </g>;
}
