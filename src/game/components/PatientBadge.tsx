import React from 'react';

export function PatientBadge({second}:{second:boolean}) {
  return <svg className="ward-portrait" viewBox="0 0 64 64" aria-hidden="true">
    <circle cx="32" cy="32" r="32" fill="#cbeeff"/>
    <g stroke="#47536a" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path fill="#a2dcf6" d="M7 66Q10 49 32 49T57 66"/>
      <path fill="#ffe1cc" d="M14 27C6 24 7 41 15 41Q18 54 32 55Q46 54 49 41C57 41 57 24 50 27L48 14H16Z"/>
      <path fill={second?'#a6b6c8':'#f7fafc'} d={second?
        'M12 30Q5 15 17 11Q18 6 34 6L30 3Q55 4 52 29L46 24L43 15Q35 21 24 17Q18 18 12 30Z':
        'M12 32Q5 22 13 13Q18 4 32 6C47 2 57 20 51 32Q48 21 36 16Q34 23 17 23Z'}/>
      <path fill="none" d="M18 28Q22 25 26 27M38 27Q42 25 46 28M21 10Q27 8 32 10"/>
      <path strokeWidth="3" d="M22 33v2m20-2v2"/>
      <path stroke="#f2a494" strokeWidth="3" d="M17 39h5m20 0h5"/>
      {second?<path fill="#9caabb" d="M32 41Q29 38 23 45Q28 47 32 44Q36 47 41 45Q35 38 32 41Z"/>:<path fill="none" d="M28 44Q32 47 36 44"/>}
      <path fill="white" d="M19 54L32 62L45 54L42 51L32 56L22 51Z"/>
    </g>
  </svg>;
}
