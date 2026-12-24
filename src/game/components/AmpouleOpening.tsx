import React, { useEffect, useRef, useState } from 'react';
import { Check, Hand } from 'lucide-react';
import { burstFrom } from '../../course/effects';
import { bend, NECK, wipeNeck } from '../ampoule';
import { GameArt } from './GameArt';
import { WorkbenchObjectArt } from './WorkbenchObjectArt';
import './ampoule-opening.css';

type Point = { x: number; y: number };
const view = { width: 120, height: 200 };

/** Two real gestures before the needle goes in: wipe the neck, then break the top off. */
export function AmpouleOpening({ disabled, onOpened }: { disabled: boolean; onOpened: (keyboard: boolean) => void }) {
  const [clean, setClean] = useState(0);
  const [pull, setPull] = useState<Point | null>(null);
  const [open, setOpen] = useState(false);
  const [pad, setPad] = useState<Point | null>(null);
  const art = useRef<HTMLDivElement>(null);
  const press = useRef<{ id: number; start: Point; last: Point } | null>(null);
  const cleaned = useRef(0);
  const keyboard = useRef(false);
  const wiped = clean >= 1;
  const amount = pull && press.current ? bend(press.current.start, pull) : 0;

  const latest = useRef(onOpened);
  latest.current = onOpened;
  useEffect(() => {
    if (!open) return;
    burstFrom(art.current, 'spark', { count: 10, spread: 70, lift: 40 });
    const timer = window.setTimeout(() => latest.current(keyboard.current), 620);
    return () => window.clearTimeout(timer);
  }, [open]);

  // The art is centered at a fixed ratio, so both axes share one scale.
  const at = (event: React.PointerEvent): Point => {
    const box = art.current!.getBoundingClientRect();
    return { x: (event.clientX - box.left) / box.width * view.width, y: (event.clientY - box.top) / box.height * view.height };
  };
  const wipe = (value: number) => { cleaned.current = value; setClean(value); };
  const down = (event: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || open || press.current || event.button !== 0) return;
    const point = at(event);
    press.current = { id: event.pointerId, start: point, last: point };
    event.currentTarget.setPointerCapture(event.pointerId);
    if (wiped) setPull(point); else setPad(point);
  };
  const move = (event: React.PointerEvent<HTMLDivElement>) => {
    const held = press.current;
    if (!held || held.id !== event.pointerId) return;
    const point = at(event);
    if (cleaned.current >= 1) {
      // The wipe ended under this same press: the next gesture starts from here.
      if (!pull) held.start = point;
      setPull(point);
      if (pull && bend(held.start, point) >= 1) { press.current = null; setPull(null); setOpen(true); }
    } else {
      wipe(wipeNeck(cleaned.current, held.last, point));
      setPad(cleaned.current >= 1 ? null : point);
      held.last = point;
    }
  };
  const release = (event: React.PointerEvent<HTMLDivElement>) => {
    if (press.current?.id !== event.pointerId) return;
    press.current = null;
    setPull(null);
    setPad(null);
  };
  const byButton = (event: React.MouseEvent) => {
    if (open) return;
    keyboard.current = event.detail === 0;
    if (!wiped) wipe(Math.min(1, clean + .5));
    else setOpen(true);
  };

  const lean = pull && press.current ? (pull.x >= press.current.start.x ? 1 : -1) * amount * 21 : 0;
  return <div className="ampoule-opening" data-ampoule-phase={open ? 'open' : wiped ? 'snap' : 'wipe'}>
    <div className="ampoule-stage" onPointerDown={down} onPointerMove={move} onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release}>
      <div ref={art} className="ampoule-big">
        <GameArt viewBox={`0 0 ${view.width} ${view.height}`}>{({ pearl, blue, pink }) => <>
          <ellipse cx="60" cy="191" rx="38" ry="6" fill="#24496b" fillOpacity=".16" stroke="none"/>
          <g>
            <path d="M51 72Q50 88 38 98Q29 106 29 118V176Q29 190 43 190H77Q91 190 91 176V118Q91 106 82 98Q70 88 69 72Z" fill={pearl}/>
            <path d="M32 122Q46 113 60 120T88 118V175Q88 187 76 187H44Q32 187 32 175Z" fill={blue} stroke="none"/>
            <path d="M40 116V176" stroke="white" strokeWidth="6"/>
            <rect x="30.5" y="130" width="59" height="38" rx="3" fill="white" stroke="#639acd" strokeWidth="2"/>
            <path d="M55 136H65V144H73V154H65V162H55V154H47V144H55Z" fill={pink} stroke="none"/>
            {open && <ellipse cx="60" cy="72" rx="9" ry="3" fill="#dff4ff"/>}
          </g>
          <g className="ampoule-top" style={{ transform: open ? undefined : `rotate(${lean}deg)` }}>
            <path d="M51 71Q52 56 46 46V22Q46 8 60 8Q74 8 74 22V46Q68 56 69 71Z" fill={pearl}/>
            <path d="M54 18V42" stroke="white" strokeWidth="5"/>
          </g>
          {!open && <path d="M50 71H70" stroke={wiped ? '#3d89da' : '#e58a2b'} strokeWidth="5"/>}
          {!wiped && <g className="ampoule-dust" opacity={1 - clean} fill="#a08a6a" stroke="none">
            <circle cx="53" cy="62" r="2.6"/><circle cx="66" cy="58" r="2"/><circle cx="61" cy="69" r="2.4"/><circle cx="52" cy="77" r="2"/><circle cx="68" cy="75" r="2.6"/>
          </g>}
          {wiped && !open && <g className="ampoule-shine" stroke="none" fill="#fff6b4"><path d="M84 50l3 8 8 3-8 3-3 8-3-8-8-3 8-3Z"/><path d="M33 66l2 5 5 2-5 2-2 5-2-5-5-2 5-2Z"/></g>}
        </>}</GameArt>
        {!wiped && <span className={`ampoule-pad ${pad ? '' : 'is-demo'}`} aria-hidden="true"
          style={{ left: `${(pad?.x ?? NECK.x) / view.width * 100}%`, top: `${(pad?.y ?? NECK.y) / view.height * 100}%` }}><WorkbenchObjectArt visual="pad"/></span>}
        {wiped && !open && !pull && <span className="ampoule-hand" aria-hidden="true"><Hand size={30}/></span>}
      </div>
    </div>
    <div className="ampoule-guide">
      <ol>
        <li data-now={!wiped || undefined} data-done={wiped || undefined}><i>{wiped ? <Check size={15} strokeWidth={3}/> : 1}</i>เช็ดคอแอมพูล</li>
        <li data-now={(wiped && !open) || undefined} data-done={open || undefined}><i>{open ? <Check size={15} strokeWidth={3}/> : 2}</i>หักหลอดยา</li>
        <li><i>3</i>ดูดยา</li>
      </ol>
      <p role="status">{open ? 'เปิดแอมพูลแล้ว' : wiped ? 'จับส่วนบนแล้วลากออกจนหัก' : 'กดค้างแล้วถูแผ่นแอลกอฮอล์ไปมาที่คอแอมพูล'}</p>
      <div className="ampoule-meter" role="progressbar" aria-label="ความคืบหน้าการเปิดแอมพูล" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((clean + (open ? 1 : amount)) * 50)}><b style={{ width: `${(clean + (open ? 1 : amount)) * 50}%` }}/></div>
      <button type="button" className="ampoule-action" data-ampoule-action disabled={disabled || open} onClick={byButton}>{wiped ? 'หักด้วยปุ่มนี้' : 'เช็ดด้วยปุ่มนี้'}</button>
    </div>
  </div>;
}
