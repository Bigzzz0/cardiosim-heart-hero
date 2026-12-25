import React from 'react';
import type { WorkbenchObject } from '../types';

import { GameArt } from './GameArt';

type Prop = NonNullable<WorkbenchObject['visual']> | 'hands' | 'history' | 'monitor' | 'recheck' | 'order' | 'file' | 'mar' | 'unread-label';

export function WorkbenchObjectArt({visual}:{visual:Prop}) {
  return <GameArt className="workbench-prop-art" viewBox="0 0 108 64">
    {({ pearl, steel, blue, pink, gold }) => <>
      {visual === 'needle' && <g transform="rotate(-18 54 32)">
        <path d="M5 32H62" strokeWidth="5"/><path d="M9 31H60" stroke="#dfedfa" strokeWidth="1.8"/>
        <path d="M52 26L87 20V44L52 38Z" fill={blue}/>
        <path d="M61 27V37M69 26V38M77 25V39" stroke="#c5efff"/>
        <rect x="85" y="15" width="12" height="34" rx="4" fill={steel}/>
      </g>}
      {visual === 'pad' && <g transform="rotate(9 54 32)">
        <rect x="20" y="6" width="68" height="52" rx="6" fill={pearl}/>
        <path d="M23 14H85M23 50H85" stroke="#68acdf" strokeDasharray="4 5"/>
        <path d="M40 24H69V43H40Z" fill="white" stroke="#649aca"/>
        <path d="M54 19L70 28L59 43L43 34Z" fill={blue} strokeWidth="2.6"/>
        <path d="M56 25L64 29" stroke="white"/>
      </g>}
      {visual === 'wristband' && <g transform="rotate(-9 54 32)">
        <rect x="4" y="20" width="100" height="25" rx="10" fill={blue}/>
        <rect x="26" y="12" width="56" height="40" rx="8" fill={pearl}/>
        <path d="M37 25H69M37 33H58M37 41H50" stroke="#5794c6"/>
        <circle cx="69" cy="39" r="6" fill={pink} strokeWidth="2"/>
        <path d="M13 32H16M92 32H95" stroke="white" strokeWidth="5"/>
      </g>}
      {visual === 'label' && <g transform="rotate(-7 54 32)">
        <path d="M13 10H80L96 26V54H13Z" fill={pearl}/>
        <path d="M80 10V26H96" fill={blue}/>
        <path d="M23 18V46" stroke="#fc739a" strokeWidth="7"/>
        <path d="M36 23H64M36 33H82M36 43H57" stroke="#578ab7"/>
      </g>}
      {visual === 'hands' && <>
        <path d="M18 58C14 46 15 37 22 31L34 19c3-3 8 1 5 5l-6 8 17-20c4-4 9 0 6 4l-13 18 17-16c4-3 8 1 5 5L51 40l10-6c4-2 7 2 4 5L48 54c-4 4-8 6-14 6Z" fill="#ffdcc8"/>
        <path d="M91 60c5-12 5-22-1-29L79 20c-3-3-8 0-6 4l5 9-15-17c-3-4-9-1-6 4l11 17-15-13c-4-3-8 1-5 4l12 14-9-4c-4-2-7 2-4 5l16 13c4 3 8 4 14 4Z" fill="#ffd2ba"/>
        <path d="M12 52h26v11H14ZM74 53h26l-2 10H74Z" fill={blue}/>
        <g fill="#eefaff" stroke="#4a9bd2" strokeWidth="2.4"><circle cx="54" cy="9" r="6"/><circle cx="71" cy="8" r="3.8"/><circle cx="38" cy="8" r="3.4"/><circle cx="90" cy="14" r="5"/><circle cx="17" cy="19" r="4.6"/></g>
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
        <path d="M44 52h20l4 9H40Z" fill={steel}/>
        <rect x="16" y="4" width="76" height="50" rx="8" fill={pearl}/>
        <rect x="22" y="10" width="64" height="34" rx="4" fill="#17324a"/>
        <path d="M26 30h13l4-12 7 20 5-11h9" stroke="#4ce3a4" strokeWidth="3"/>
        <path d="M71 19h9M71 28h9M71 37h9" stroke="#ffd35c" strokeWidth="3"/>
        <circle cx="78" cy="49" r="1.6" fill="#22496b" stroke="none"/>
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
