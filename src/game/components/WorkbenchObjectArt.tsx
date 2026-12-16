import React from 'react';
import type { WorkbenchObject } from '../types';

import { GameArt } from './GameArt';

export function WorkbenchObjectArt({visual}:{visual:NonNullable<WorkbenchObject['visual']>}) {
  return <GameArt className="workbench-prop-art" viewBox="0 0 108 64">
    {({ pearl, steel, blue, pink }) => <>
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
    </>}
  </GameArt>;
}
