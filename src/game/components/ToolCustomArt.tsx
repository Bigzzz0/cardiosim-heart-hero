import { GameArt, type Paints } from './GameArt';
import { ASSETS } from '../../constants/assets';

const ink = '#22496b';
const heart = 'M0 11C-3 8-13 3-13-4C-13-12-4-14 0-8C4-14 13-12 13-4C13 3 3 8 0 11Z';

function PressureCuff({ blue, pearl }: Paints) {
  return <>
    {/* Two hoses run behind the fabric and emerge at the valve and gauge. */}
    <path d="M24 48C18 79 64 86 62 40M34 45C37 64 45 67 60 60" stroke={ink} strokeWidth="6" />
    <path d="M24 48C18 79 64 86 62 40M34 45C37 64 45 67 60 60" stroke="#7399b5" strokeWidth="2" />
    <g transform="rotate(-12 27 34)">
      <path d="M6 16Q26 2 49 15V53Q29 66 6 54Z" fill={blue} />
      <ellipse cx="27.5" cy="16" rx="21.5" ry="7.5" fill="#b3e6ff" />
      <ellipse cx="27.5" cy="16" rx="16.5" ry="4.2" fill="#305b86" stroke="none" />
      <path d="M7 24Q26 34 48 24V47Q28 58 7 47Z" fill="#397ec0" stroke="#275888" strokeWidth="2" />
      <path d="M11 30Q27 37 44 30M11 44Q28 50 44 44" stroke="#a1d6ff" strokeDasharray="3 4" strokeWidth="1.8" />
      <path d="M11 22V50" stroke="white" strokeOpacity=".45" strokeWidth="2" />
      <path d={heart} transform="translate(26 39) scale(.56)" fill="white" stroke="none" />
    </g>
    <path d="M58 38H69V50H58Z" fill="#8baec9" />
    <circle cx="64" cy="25" r="21.5" fill={pearl} />
    <circle cx="64" cy="25" r="16.6" fill="#fffef6" strokeWidth="2.5" />
    <path d="M51 25A13 13 0 0 1 70 13.5" stroke="#4fb4ed" strokeWidth="4" />
    <path d="M74 17L76 21" stroke="#fa7094" strokeWidth="4" />
    <path d="M54 30L56 29M56 18L58 20M64 14V17M74 30L72 29" strokeWidth="2.4" />
    <path d="M61 29L72 16" stroke="#e33e72" strokeWidth="4" />
    <circle cx="64" cy="25" r="3.4" fill={ink} stroke="none" />
    <g transform="rotate(-19 72 60)">
      <path d="M52 56H67V64H52Z" fill={pearl} strokeWidth="3" />
      <path d="M59 55V51M56 51H62" strokeWidth="3" />
      <path d="M62 55Q73 46 82 49C95 52 94 69 82 71Q72 73 62 65Z" fill="#365885" />
      <path d="M69 56Q77 51 82 54" stroke="#9ec9ec" strokeWidth="3.5" />
    </g>
  </>;
}

function Oximeter({ blue, pearl }: Paints) {
  return <g transform="rotate(-17 48 40)">
    {/* Finger recess, lower jaw and the hinged top shell. */}
    <path d="M7 36L88 37V50Q88 61 76 64L35 69Q17 71 10 61Q6 55 7 36Z" fill={blue} />
    <path d="M8 37L78 35L75 50L34 59Q12 62 8 50Z" fill="#203854" strokeWidth="3" />
    <path d="M14 53Q18 47 31 47L55 44L50 51L28 56Q19 57 14 53Z" fill="#fb91ac" stroke="none" />
    <path d="M8 35Q7 23 21 17L58 10Q69 8 78 14L86 21Q91 27 88 41Q86 48 78 49L34 53Q22 54 15 48L9 43Z" fill="#88bce1" />
    <path d="M8 33Q8 23 21 17L57 10Q69 8 78 14L85 20Q94 30 80 36L36 44Q22 47 14 41Q8 38 8 33Z" fill={pearl} strokeWidth="3.5" />
    <path d="M15 29Q19 22 30 21L59 15" stroke="white" strokeWidth="4" />
    <g transform="matrix(1 -.16 .18 1 18 23)">
      <rect width="44" height="20" rx="7" fill="#102c4a" stroke="#42729c" strokeWidth="2.5" />
      <path d={heart} transform="translate(10 10) scale(.46)" fill="#ff719a" stroke="none" />
      <path d="M19 11H23L26 5L30 16L34 9L36 11H40" stroke="#73edff" strokeWidth="2.8" />
    </g>
    <ellipse cx="74" cy="24" rx="6" ry="5" fill="#429fe7" stroke="#31699d" strokeWidth="2.5" />
    <path d="M72 23L75 22" stroke="white" strokeWidth="2.3" />
    <circle cx="78" cy="47" r="5" fill="#ecf8ff" strokeWidth="3" />
    <path d="M34 64L59 61" stroke="#b9ecff" strokeWidth="2.4" />
  </g>;
}

function Interview({ blue, pink }: Paints) {
  return <>
    <path d="M27 7H55C68 7 76 14 76 26V39C76 50 67 58 55 58H38L17 71L21 57Q5 53 5 39V26Q5 7 27 7Z" fill={blue} />
    <path d="M12 26Q13 13 28 13H46" stroke="#e8faff" strokeWidth="4" />
    <g fill="white" stroke="none">
      <circle cx="23" cy="33" r="4.7" /><circle cx="39" cy="33" r="4.7" /><circle cx="55" cy="33" r="4.7" />
    </g>
    <path d="M65 34H73Q91 34 91 50Q91 60 82 65L85 75L70 68H64Q47 68 47 51Q47 34 65 34Z" fill={pink} />
    <path d={heart} transform="translate(69 51) scale(.85)" fill="white" stroke="none" />
  </>;
}

function Chart({ blue, pink, pearl }: Paints) {
  return <g transform="rotate(-8 46 40)">
    <rect x="16" y="10" width="56" height="65" rx="8" fill={blue} />
    <rect x="23" y="17" width="42" height="50" rx="4" fill="#fffef7" strokeWidth="2.5" />
    <path d="M33 21V14Q33 10 39 10A6 6 0 0 1 51 10Q57 10 57 14V21Z" fill={pearl} strokeWidth="3.5" />
    <path d="M31 33L34 36L40 29M31 46L34 49L40 42" stroke="#2485ca" strokeWidth="4" />
    <path d="M47 33H57M47 46H54M32 58H48" stroke="#86a9c2" strokeWidth="3.5" />
    <circle cx="69" cy="57" r="16.5" fill={pink} strokeWidth="3.6" />
    <path d="M69 49V65M61 57H77" stroke="white" strokeWidth="6" />
  </g>;
}

function Hint({ gold, pearl }: Paints) {
  return <>
    <path d="M36 57C36 47 24 46 24 30A24 24 0 0 1 72 30C72 46 60 47 60 57Z" fill={gold} />
    <path d="M32 28Q34 16 45 14" stroke="#fffef2" strokeWidth="6" />
    <path d="M44 55L39 36L48 42L57 36L52 55" stroke="#d37b26" strokeWidth="3.6" />
    <path d="M42 67Q42 75 48 75T54 67" fill="#52779a" />
    <rect x="35" y="54" width="26" height="15" rx="6" fill={pearl} />
    <path d="M39 63L57 60" stroke="#547492" strokeWidth="3" />
    <path d="M13 18L7 13M13 45L6 49M81 37L88 39" stroke="#e99928" strokeWidth="5" />
    <path d="M82 5Q83 14 92 16Q83 18 82 27Q80 18 72 16Q80 14 82 5Z" fill="#ffe771" stroke="#dc8d21" strokeWidth="2.4" />
  </>;
}

function Stethoscope({ blue, pearl, pink }: Paints) {
  return <>
    <path d="M29 44C28 89 89 80 76 41" strokeWidth="12"/>
    <path d="M29 44C28 89 89 80 76 41" stroke="#3d97de" strokeWidth="5.8"/>
    <path d="M32 51C36 71 59 73 68 63" stroke="#9ce9ff" strokeWidth="2.5"/>
    <path d="M19 10C2 6 8 42 28 44C47 44 56 8 40 10" strokeWidth="10"/>
    <path d="M19 10C2 6 8 42 28 44C47 44 56 8 40 10" stroke="#d9f4ff" strokeWidth="4"/>
    <path d="M14 33Q28 58 43 33" strokeWidth="12"/>
    <path d="M14 33Q28 58 43 33" stroke="#55b9f5" strokeWidth="5"/>
    <rect x="15" y="4" width="10" height="14" rx="5" fill={blue}/>
    <rect x="33" y="4" width="10" height="14" rx="5" fill={blue}/>
    <circle cx="73" cy="28" r="18.5" fill={blue}/>
    <circle cx="73" cy="26" r="14" fill={pearl} strokeWidth="3"/>
    <path d={heart} transform="translate(73 26) scale(.64)" fill={pink} strokeWidth="2"/>
  </>;
}

const tools = { stethoscope: Stethoscope, bp: PressureCuff, spo2: Oximeter, interview: Interview, ehr: Chart, hint: Hint };

export function hasToolCustomArt(toolId: string) { return toolId === 'lab' || Object.prototype.hasOwnProperty.call(tools, toolId); }

export function ToolCustomArt({ toolId, sprite }: { toolId: string; sprite?: string }) {
  if (toolId === 'lab') return <img className="tool-art" data-supplied-tool-art="lab" src={ASSETS.reflection.labFlask} alt="" draggable={false}/>;
  const Art = tools[toolId as keyof typeof tools];
  if (!Art) return sprite ? <img className="tool-art" src={sprite} alt="" draggable={false}/> : <span className="tool-text-symbol">{toolId}</span>;
  return <GameArt className="tool-art tool-custom-svg" viewBox="0 0 96 80">
    {paints => <g strokeWidth="4"><Art {...paints}/></g>}
  </GameArt>;
}
