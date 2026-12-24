import { useEffect, useRef, useState } from 'react';
import { Check, HeartPulse, X } from 'lucide-react';
import './pressure-game.css';

const steps = ['พันผ้า', 'บีบลม', 'ปล่อยลม', 'ผลตรวจ'];
const actions = ['พันผ้าที่แขน', 'บีบลูกยาง', 'คลายวาล์ว', 'บันทึกผล'];
const prompts = ['แตะผ้าพันแขนเพื่อเริ่ม', 'บีบให้เข็มถึงแถบสีทอง', 'ค่อย ๆ ปล่อยลมจนเข็มกลับจุดเริ่ม', 'วัดความดันเรียบร้อย'];

export function PressureGame({reading, onClose}: {reading: string; onClose: (record: boolean) => void}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [turn, setTurn] = useState(0);
  const stage = turn === 0 ? 0 : turn < 5 ? 1 : turn < 9 ? 2 : 3;
  const air = turn ? Math.min(turn - 1, 9 - turn) : 0;
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  function advance() {
    if (stage === 3) onClose(true);
    else setTurn(n => Math.min(9, n + 1));
  }
  return <dialog className="bp-play" ref={dialog} aria-labelledby="bp-title"
    onCancel={event => { event.preventDefault(); onClose(false); }}>
    <header><HeartPulse size={26}/><h2 id="bp-title">วัดความดันโลหิต</h2>
      <button type="button" aria-label="ยกเลิกการวัด" onClick={()=>onClose(false)}><X/></button>
    </header>
    <ol>{steps.map((text,i)=><li key={text} aria-current={stage===i?'step':undefined}>
      <b>{i<stage?<Check size={15}/>:i+1}</b>{text}</li>)}</ol>
    <div className="bp-table">
      <svg viewBox="0 0 360 228" aria-hidden="true" fill="none" stroke="#214d79" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
        <defs>
          {Object.entries({sky:['#d4f5ff','#66c4ff','#337ad1'],navy:['#518ac7','#264e89','#133660'],metal:['#fff','#d7ebff','#87adcf'],skin:['#ffe4ca','#ffcba7','#eb997f'],pink:['#ffbcd6','#ff71a7','#db4287']}).map(([name,c])=>
            <linearGradient key={name} id={'cuff-'+name} x2="0" y2="1">{c.map((s,i)=><stop key={s} offset={i/2} stopColor={s}/>)}</linearGradient>)}
        </defs>
        <ellipse cx="101" cy="179" rx="92" ry="12" fill="#6ba6d6" opacity=".18" stroke="none"/>
        <path d="M-5 49 Q29 46 89 73 L189 110 Q210 116 215 133 L234 157 Q238 162 231 166 L214 164 Q195 159 181 150 Q163 148 141 139 L-5 113" fill="url(#cuff-skin)" stroke="#ab675a"/>
        <path d="M-3 41 Q23 38 60 56 L35 135 L-3 123" fill="url(#cuff-metal)"/>
        <path d="M48 54L24 129" stroke="#80adc9" strokeWidth="4"/>
        <path d="M152 113Q172 107 184 117M157 116Q174 115 177 127" stroke="#bc7d69" strokeWidth="1.5"/>
        <g className="bp-part" data-active={stage===0} onClick={()=>stage===0&&advance()}>
          <g style={{transform:'translate(94px,98px) rotate(18deg) scaleY('+(1+air*.034)+')',transition:'transform .26s'}}>
            <rect x="-45" y="-47" width="93" height="94" rx="13" fill="url(#cuff-sky)"/>
            <rect x="-39" y="-41" width="81" height="82" rx="9" stroke="#e4fcff" strokeWidth="1.6" strokeDasharray="4 4"/>
            <rect x="-29" y="-46" width="58" height="92" rx="6" fill="url(#cuff-navy)"/>
            <path d="M-19 -14h38v29h-38z" fill="#ebfbff"/>
            <path d="M-14 1h7l4-9 6 17 4-8h7" stroke="#ef5998"/>
            <path d="M-12 27h24m-18 6h12" stroke="#84cafa"/>
            {!turn&&<g transform="rotate(-24 -38 -38)"><rect x="-43" y="-55" width="87" height="42" rx="10" fill="url(#cuff-sky)"/><path d="M-30 -35H26m-11 -9 11 9-11 9" stroke="white" strokeWidth="4"/></g>}
          </g>
        </g>
        {['#163b69','#6090be'].map((stroke,i)=><path key={stroke} d="M68 142C34 222 247 229 242 119M91 149C93 186 164 189 194 183" stroke={stroke} strokeWidth={i?3:8}/>)}
        <g transform="translate(260 79)">
          <circle r="70" cy="4" fill="#527eac"/>
          <circle r="70" fill="url(#cuff-metal)"/>
          <circle r="60" fill="white"/>
          <path d="M27 -45A52 52 0 0 1 40 34" stroke="#ffce55" strokeWidth="9"/>
          {Array.from({length:33},(_,i)=><path key={i} d={'M0 -54V'+(i%4?-50:-43)} strokeWidth={i%4?1.5:3} transform={'rotate('+(-135+i*270/32)+')'}/>)}
          <path d="M-16 -22h9l4-9 6 17 4-8h9" stroke="#6ab6ee"/>
          <g style={{transform:'rotate('+(-135+67.5*air)+'deg)',transition:'transform .35s cubic-bezier(.22,1.3,.6,1)'}}>
            <path d="M-3 11L0 -47 3 11Z" fill="#ff548e" stroke="#cd366c" strokeWidth="1.4"/>
          </g>
          <circle r="6" fill="url(#cuff-metal)"/>
          <text y="31" fontSize="12" fill="#386998" fontWeight="bold" textAnchor="middle" stroke="none">AIR</text>
        </g>
        <g className="bp-part" data-active={stage===2} onClick={()=>stage===2&&advance()}>
          <rect x="188" y="174" width="51" height="18" rx="6" fill="url(#cuff-metal)"/>
          <rect x="202" y="162" width="10" height="14" fill="#90adca"/>
          <rect x="192" y="155" width="30" height="14" rx="4" fill="#ffd253"/>
          <path d="M199 159v6m7-6v6m7-6v6"/>
          <rect x="183" y="148" width="46" height="54" stroke="none" fill="transparent"/>
        </g>
        <g className="bp-part bp-bulb" key={turn} data-squeeze={turn>1 && turn<=5} data-active={stage===1} onClick={()=>stage===1&&advance()}>
          <path d="M229 171C253 168 267 150 301 151C352 152 352 215 301 216C269 216 252 196 229 195Z" fill="url(#cuff-navy)"/>
          <path d="M252 175Q307 143 322 172" stroke="#88caff" strokeWidth="5"/>
          <path d="M273 198q20 10 37 5" stroke="#416ea5" strokeWidth="3"/>
          <rect x="226" y="168" width="14" height="30" rx="5" fill="url(#cuff-metal)"/>
        </g>
      </svg>
      {stage===3&&<div className="bp-reading">{reading} <small>mmHg</small></div>}
    </div>
    <div role="status">{prompts[stage]} {stage===3?reading+' mmHg':null}</div>
    <button className="bp-action" autoFocus onClick={advance}>{actions[stage]}
      {(stage===1||stage===2)&&<span>{stage===1?air:4-air} / 4</span>}</button>
    <small>ฝึกใช้อุปกรณ์จำลอง · ไม่มีคะแนนเพิ่มหรือลด</small>
  </dialog>
}
