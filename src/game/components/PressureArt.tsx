import type { marks } from '../pressureDial';

const star = 'M0 -8 2.6 -3 8 -2 4 2 5 8 0 5 -5 8 -4 2 -8 -2 -2.6 -3Z';
const paint = {
  sky:['#e1fbff','#66c4ff','#337ad1'], navy:['#518ac7','#264e89','#133660'],
  metal:['#fff','#d7ebff','#87adcf'], skin:['#ffe4ca','#ffcba7','#eb997f'],
  gold:['#fff6a3','#ffcf41','#f09a1c'], pink:['#ffbcd6','#ff71a7','#db4287'],
};
type Mark = (typeof marks)[number];

function Dial({position, target}: {position:number; target?: Mark}) {
  const angle = (value:number) => -135 + value * 2.7;
  const halfArc = target ? target.radius * 2.7 * Math.PI / 180 : 0;
  const x = 48 * Math.sin(halfArc), y = -48 * Math.cos(halfArc);
  return <g transform="translate(263 80) scale(1.045)">
    <circle r="70" cy="4" fill="#527eac"/>
    <circle r="70" fill="url(#cuff-metal)"/>
    <circle r="65" stroke="#fff" strokeWidth="2"/>
    <circle r="60" fill="#f8fcff"/>
    <circle r="57" stroke="#b5d6f0" strokeWidth="1.4"/>
    <path d="M-34 34A48 48 0 1 1 34 34" stroke="#deedfc" strokeWidth="12"/>
    <path d="M-34 34A48 48 0 1 1 34 34" stroke="#77c9ff" pathLength="100" strokeDasharray={position+' 100'} strokeWidth="9"/>
    {target && <g transform={'rotate('+angle(target.center)+')'}>
      <path className="bp-zone" d={'M'+(-x)+' '+y+'A48 48 0 0 1 '+x+' '+y} stroke="#ffca35" strokeWidth="15"/>
      <path d={star} transform="translate(0 -61)" fill="url(#cuff-gold)" stroke="#af630a" strokeWidth="1.4"/>
    </g>}
    {Array.from({length:41},(_,i)=><path key={i} d={'M0 -53V'+(i%5?-50:-43)} strokeWidth={i%5?1.2:2.4} transform={'rotate('+angle(i*2.5)+')'}/>)}
    <text y="29" fontSize="10" fill="#497399" fontWeight="bold" textAnchor="middle" stroke="none">AIR</text>
    <text x="-23" y="42" fontSize="14" fill="#497399" textAnchor="middle" stroke="none">−</text>
    <text x="23" y="42" fontSize="14" fill="#497399" textAnchor="middle" stroke="none">+</text>
    <g className="bp-needle" style={{transform:'rotate('+angle(position)+'deg)'}}>
      <path d="M-3 12L0 -49 3 12Z" fill="#ff548e" stroke="#bd285d" strokeWidth="1.4"/>
    </g>
    <circle r="7" fill="url(#cuff-metal)"/>
    <circle r="3" fill="#ff6292" stroke="none"/>
  </g>;
}

export function PressureArt({stage, position, target}: {stage:number; position:number; target?:Mark}) {
  return <svg viewBox="0 0 360 228" aria-hidden="true" fill="none" stroke="#214d79" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
        <defs>
          {Object.entries(paint).map(([name,c])=>
            <linearGradient key={name} id={'cuff-'+name} x2="0" y2="1">{c.map((s,i)=><stop key={s} offset={i/2} stopColor={s}/>)}</linearGradient>)}
        </defs>
        <g stroke="#fff" strokeWidth="4">
          <path d="M14 27h12m-6-6v12m125 127h10m-5-5v10M344 135h9m-4-5v10"/>
        </g>
        <ellipse cx="283" cy="210" rx="56" ry="9" fill="#6ba6d6" opacity=".24" stroke="none"/>
        <ellipse cx="101" cy="179" rx="92" ry="12" fill="#6ba6d6" opacity=".18" stroke="none"/>
        <path d="M-5 49 Q29 46 89 73 L189 110 Q210 116 215 133 L234 157 Q238 162 231 166 L214 164 Q195 159 181 150 Q163 148 141 139 L-5 113" fill="url(#cuff-skin)" stroke="#ab675a"/>
        <path d="M-3 41 Q23 38 60 56 L35 135 L-3 123" fill="url(#cuff-metal)"/>
        <path d="M48 54L24 129" stroke="#80adc9" strokeWidth="4"/>
        <path d="M152 113Q172 107 184 117M157 116Q174 115 177 127" stroke="#bc7d69" strokeWidth="1.5"/>
        <g className="bp-part" data-active={stage===0}>
          <g style={{transform:'translate(94px,98px) rotate(18deg) scaleY('+(1+position*.0016)+')',transition:'transform .26s'}}>
            <rect x="-45" y="-47" width="93" height="94" rx="13" fill="url(#cuff-sky)"/>
            <rect x="-39" y="-41" width="81" height="82" rx="9" stroke="#e4fcff" strokeWidth="1.6" strokeDasharray="4 4"/>
            <rect x="-29" y="-46" width="58" height="92" rx="6" fill="url(#cuff-navy)"/>
            <rect x="-21" y="-17" width="42" height="34" rx="7" fill="#ebfbff"/>
            <path d="M-14 1h7l4-9 6 17 4-8h7" stroke="#ef5998"/>
            <path d="M-12 27h24m-18 6h12" stroke="#84cafa"/>
            {stage===0&&<g transform="rotate(-16 -38 -38)"><rect x="-43" y="-55" width="87" height="42" rx="10" fill="url(#cuff-sky)"/><path d="M-30 -35H26m-11 -9 11 9-11 9" stroke="white" strokeWidth="4"/></g>}
          </g>
        </g>
        {['#163b69','#6090be'].map((stroke,i)=><path key={stroke} d="M68 142C34 222 247 229 242 119M91 149C93 186 164 189 194 183" stroke={stroke} strokeWidth={i?3:8}/>)}
        <Dial position={position} target={target}/>
        <g className="bp-part" data-active={stage===2}>
          <rect x="188" y="174" width="51" height="18" rx="6" fill="url(#cuff-metal)"/>
          <rect x="202" y="162" width="10" height="14" fill="#90adca"/>
          <g className="bp-valve"><rect x="192" y="155" width="30" height="14" rx="4" fill="url(#cuff-gold)"/>
          <path d="M199 159v6m7-6v6m7-6v6"/></g>
          <rect x="183" y="148" width="46" height="54" stroke="none" fill="transparent"/>
        </g>
        <g className="bp-part bp-bulb" data-active={stage===1}>
          <path d="M229 171C253 168 267 150 301 151C352 152 352 215 301 216C269 216 252 196 229 195Z" fill="url(#cuff-navy)"/>
          <path d="M252 175Q307 143 322 172" stroke="#88caff" strokeWidth="5"/>
          <path d="M273 198q20 10 37 5" stroke="#416ea5" strokeWidth="3"/>
          <path d="M280 186h7l4-8 5 14 4-6h7" stroke="#8cceff" strokeWidth="2"/>
          <rect x="226" y="168" width="14" height="30" rx="5" fill="url(#cuff-metal)"/>
        </g>
        <g className="bp-buddy" transform="translate(164 42) rotate(-10)">
          <path d="M0 19C-35 -1 -14 -23 0 -10C14 -23 35 -1 0 19Z" fill="url(#cuff-pink)" stroke="#ad3a6c" strokeWidth="1.8"/>
          <path d="M-13 -6q1 -4 5 -4" stroke="white" strokeWidth="3"/>
          <path d={stage===3?'M-9 0q3 -5 6 0M3 0q3 -5 6 0':'M-7 -2v3M7 -2v3'} stroke="#552a52"/>
          <path d="M-3 4q3 4 6 0" stroke="#552a52" strokeWidth="1.7"/>
          <path d="M-12 2h2M10 2h2" stroke="#ffb3cf"/>
          <path d={star} transform="translate(13 -18) scale(.7)" fill="url(#cuff-gold)" stroke="#bc7600" strokeWidth="1.5"/>
        </g>
  </svg>;
}
