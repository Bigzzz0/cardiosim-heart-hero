import { GameArt } from './GameArt';

export function NursingArt({name}: {name: string}) {
  return <GameArt className="care-symbol">{({blue, steel, pearl, violet, pink, gold}) =>
    <g strokeWidth="2.9">
      <ellipse cx="32" cy="57" rx="24" ry="4" fill="#416b98" opacity=".15" stroke="none"/>
      {name === 'supine' ? <>
        <path d="M16 38L46 50M47 38L17 50" strokeWidth="6"/>
        <path d="M16 38L46 50M47 38L17 50" stroke="#bbd9f1" strokeWidth="2"/>
        <rect x="11" y="47" width="42" height="6" rx="3" fill={steel}/>
        {[16,48].map(x=><circle key={x} cx={x} cy="55" r="4" fill={steel}/>)}
        <path d="M6 24L29 40H57V31H30L12 15Z" fill={blue}/>
        <path d="M7 21L12 15L31 28H56Q60 28 58 34H30Z" fill={pearl}/>
        <rect x="12" y="12" width="16" height="9" rx="4" transform="rotate(34 20 17)" fill={violet}/>
        <rect x="55" y="23" width="6" height="18" rx="3" fill={blue}/>
        <circle cx="30" cy="36" r="4" fill={gold}/>
        <path d="M35 17Q41 12 49 17L51 20M51 13V20H44" stroke="#4586c5" strokeWidth="4"/>
      </> : name === 'oxygen' ? <>
        <path d="M19 25C-3 9 -2 48 19 45M45 25C67 9 66 48 45 45" strokeWidth="6"/>
        <path d="M19 25C-3 9 -2 48 19 45M45 25C67 9 66 48 45 45" stroke="#cfbaf3"/>
        <path d="M23 10Q32 0 41 10L54 34Q60 50 32 52Q4 50 10 34Z" fill={pearl}/>
        <path d="M26 14Q32 6 38 14L49 35Q53 45 32 46Q11 45 15 35Z" fill={blue} stroke="#407698" strokeWidth="2"/>
        <path d="M21 30L27 18M32 15H35" stroke="white" strokeWidth="4"/>
        <circle cx="32" cy="38" r="9" fill={steel}/>
        <path d="M32 39V50Q32 60 46 58" strokeWidth="9"/>
        <path d="M32 39V50Q32 60 46 58" stroke="#71dfdc" strokeWidth="4"/>
        <rect x="26" y="37" width="12" height="10" rx="3" fill={pearl}/>
      </> : name === 'monitoring' ? <>
        <path d="M21 15V9Q21 5 26 5H38Q43 5 43 9V15" strokeWidth="5"/>
        <path d="M22 44L18 54H46L42 44Z" fill={steel}/>
        <rect x="4" y="14" width="56" height="35" rx="8" fill={blue}/>
        <rect x="4" y="11" width="56" height="34" rx="8" fill={pearl}/>
        <rect x="9" y="16" width="37" height="24" rx="4" fill="#183958"/>
        <path d="M12 29H19L23 22L28 35L33 25L36 29H43" stroke="#73f2cb"/>
        <path d="M14 20H23" stroke="white" opacity=".5"/>
        <circle cx="53" cy="34" r="4" fill={gold}/>
        <path d="M52 20H54M52 25H54" stroke="#5288b5"/>
      </> : <>
        {[pink,blue,violet].map((paint,i)=><g key={i} transform={'translate('+(8+i*17)+' '+(i===1?5:10)+')'}>
          <rect x="2" y="6" width="11" height="39" rx="5" fill={pearl}/>
          <path d="M4 21Q7 19 11 21V39Q8 46 4 39Z" fill={paint} stroke="none"/>
          <rect width="15" height="9" rx="3" fill={paint}/>
          <path d="M5 14V24" stroke="white" strokeWidth="2"/>
        </g>)}
        <rect x="4" y="35" width="56" height="9" rx="4" fill={blue}/>
        <rect x="6" y="51" width="52" height="6" rx="3" fill={steel}/>
      </>}
    </g>
  }</GameArt>;
}
