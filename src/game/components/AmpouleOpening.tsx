import React, { useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { burst, burstFrom } from '../../course/effects';
import { bend, HOLD_TO_BREAK, NECK, snapAt, snapStars, SNAP_ZONE, wipeNeck, type Snap } from '../ampoule';
import { playCue } from '../systems/sfx';
import { useHold } from '../useHold';
import { GameArt } from './GameArt';
import { WorkbenchObjectArt } from './WorkbenchObjectArt';
import { HandsOnNext, HandsOnStars } from './HandsOnResult';
import './ampoule-opening.css';

type Point = { x: number; y: number };
const view = { width: 120, height: 200 };
const lines = {
  rough: { title: 'หักแรงไปนิด', text: 'ดึงเลยโซนเขียว คอหลอดเลยบิ่น ลองใหม่ให้คมได้' },
  good: { title: 'หักได้สวย!', text: 'คอหลอดเรียบดี ปล่อยตรงกลางโซนเขียวจะได้ 3 ดาว' },
  perfect: { title: 'เป๊ะ! หักคมกริบ', text: 'ปล่อยตรงจังหวะพอดี คอหลอดเรียบสวย' },
} as const;

/** Two hands-on beats before the needle goes in: wipe the neck until it shines, then bend the top and let go in the green band. */
export function AmpouleOpening({ disabled, onOpened }: { disabled: boolean; onOpened: (keyboard: boolean) => void }) {
  const [clean, setClean] = useState(0);
  const [tension, setTension] = useState(0);
  const [side, setSide] = useState(1);
  const [snap, setSnap] = useState<Snap>('none');
  const [pad, setPad] = useState<Point | null>(null);
  const [slipped, setSlipped] = useState(false);
  const [round, setRound] = useState(0);
  const [settled, setSettled] = useState(false);
  const art = useRef<HTMLDivElement>(null);
  const press = useRef<{ id: number; start: Point; last: Point; way: number; bending: boolean } | null>(null);
  const cleaned = useRef(0);
  const notch = useRef(0);
  const keyboard = useRef(false);
  const wiped = clean >= 1, open = snap !== 'none';
  const inZone = tension >= SNAP_ZONE.from && tension <= SNAP_ZONE.to;

  // The art is centered at a fixed ratio, so both axes share one scale.
  const at = (event: React.PointerEvent): Point => {
    const box = art.current!.getBoundingClientRect();
    return { x: (event.clientX - box.left) / box.width * view.width, y: (event.clientY - box.top) / box.height * view.height };
  };
  const onScreen = (point: Point) => {
    const box = art.current!.getBoundingClientRect();
    return { x: box.left + point.x / view.width * box.width, y: box.top + point.y / view.height * box.height };
  };
  const wipe = (value: number) => {
    if (cleaned.current < 1 && value >= 1) {
      burst(onScreen(NECK), 'spark', { count: 8, spread: 52, lift: 16 });
      playCue('success');
    }
    cleaned.current = value;
    setClean(value);
  };
  const strain = (value: number) => {
    // The glass creaks one notch at a time, higher as it nears the green band.
    const next = Math.floor(value * 14);
    if (next > notch.current) playCue('tick', { step: next });
    const entering = value >= SNAP_ZONE.from && notch.current < Math.floor(SNAP_ZONE.from * 14);
    if (entering && navigator.vibrate) navigator.vibrate(12);
    notch.current = next;
    setTension(value);
  };
  const letGo = (value: number) => {
    const result = snapAt(value);
    notch.current = 0;
    if (result === 'none') { setTension(0); setSlipped(value > .12); return; }
    setTension(value);
    setSnap(result);
    playCue('glass');
    if (navigator.vibrate) navigator.vibrate(result === 'rough' ? [30, 30, 40] : 28);
  };
  const putBack = () => { notch.current = 0; setTension(0); };
  const down = (event: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || open || press.current || event.button !== 0) return;
    const point = at(event);
    press.current = { id: event.pointerId, start: point, last: point, way: 0, bending: wiped };
    keyboard.current = false;
    event.currentTarget.setPointerCapture(event.pointerId);
    setSlipped(false);
    if (!wiped) setPad(point);
  };
  const move = (event: React.PointerEvent<HTMLDivElement>) => {
    const held = press.current;
    if (!held || held.id !== event.pointerId) return;
    const point = at(event);
    if (cleaned.current >= 1) {
      // The wipe ended under this same press. Bending asks for a fresh grip, so a last wiping stroke never breaks the glass.
      if (!held.bending) return;
      setSide(point.x >= held.start.x ? 1 : -1);
      const value = bend(held.start, point);
      if (value >= 1) { press.current = null; letGo(1); } else strain(value);
      return;
    }
    const way = Math.sign(point.x - held.last.x);
    if (way && way !== held.way) { held.way = way; playCue('scrub', { step: way > 0 ? 1 : 0 }); }
    wipe(wipeNeck(cleaned.current, held.last, point));
    setPad(cleaned.current >= 1 ? null : point);
    held.last = point;
  };
  const release = (event: React.PointerEvent<HTMLDivElement>) => {
    const held = press.current;
    if (held?.id !== event.pointerId) return;
    press.current = null;
    setPad(null);
    if (!held.bending) return;
    // A cancelled touch puts the top back; only a real release decides.
    if (event.type === 'pointerup') letGo(bend(held.start, at(event))); else putBack();
  };
  const hold = useHold({
    disabled: disabled || open || !wiped,
    onHold: seconds => { setSide(1); const value = Math.min(1, seconds / HOLD_TO_BREAK); strain(value); return value >= 1; },
    onRelease: (seconds, cancelled) => { if (cancelled) putBack(); else letGo(Math.min(1, seconds / HOLD_TO_BREAK)); },
    onTap: byKey => { keyboard.current = byKey; setSide(1); letGo(SNAP_ZONE.from); },
  });
  const wipeByButton = (event: React.MouseEvent) => {
    keyboard.current = event.detail === 0;
    playCue('scrub');
    wipe(Math.min(1, clean + .5));
  };

  // Let the top fly before the stars cover it.
  useEffect(() => {
    if (!open) { setSettled(false); return; }
    burstFrom(art.current, 'spark', { count: snap === 'rough' ? 6 : 12, spread: 84, lift: 44 });
    const timer = window.setTimeout(() => setSettled(true), 620);
    return () => window.clearTimeout(timer);
  }, [open, snap]);
  const actionRef = useRef<HTMLButtonElement>(null);
  const refocus = useRef(false);
  React.useLayoutEffect(() => {
    // The wiping button becomes the holding button; keyboard players keep their place.
    if (refocus.current) actionRef.current?.focus();
    refocus.current = false;
  });
  const retry = () => { refocus.current = keyboard.current; setSnap('none'); setTension(0); setSettled(false); setSlipped(false); notch.current = 0; setRound(round + 1); };

  const result = snap === 'none' ? null : lines[snap];
  const lean = side * tension * 27;
  return <div className="ampoule-opening" data-ampoule-phase={open ? 'open' : wiped ? 'snap' : 'wipe'} data-snap={snap} data-zone={inZone && !open || undefined}>
    <div className="ampoule-stage" onPointerDown={down} onPointerMove={move} onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release}>
      <span className="ampoule-rays" aria-hidden="true"/>
      <div ref={art} className="ampoule-big">
        <GameArt viewBox={`0 0 ${view.width} ${view.height}`}>{({ pearl, blue, pink }) => <>
          <ellipse cx="60" cy="191" rx="38" ry="6" fill="#24496b" fillOpacity=".16" stroke="none"/>
          <g>
            <path d="M51 72Q50 88 38 98Q29 106 29 118V176Q29 190 43 190H77Q91 190 91 176V118Q91 106 82 98Q70 88 69 72Z" fill={pearl}/>
            <path className="ampoule-dose" d="M32 122Q46 113 60 120T88 118V175Q88 187 76 187H44Q32 187 32 175Z" fill={blue} stroke="none"/>
            <path d="M40 116V176" stroke="white" strokeWidth="6"/>
            <rect x="30.5" y="130" width="59" height="38" rx="3" fill="white" stroke="#639acd" strokeWidth="2"/>
            <path d="M55 136H65V144H73V154H65V162H55V154H47V144H55Z" fill={pink} stroke="none"/>
            {open && snap !== 'rough' && <ellipse cx="60" cy="72" rx="9" ry="3" fill="#dff4ff"/>}
            {snap === 'rough' && <path d="M51 73L54 66 57 74 61 67 64 74 67 68 69 73Q60 78 51 73Z" fill="#dff4ff" strokeWidth="2.4"/>}
          </g>
          <g key={round} className="ampoule-top" data-side={side} style={{ transform: open ? undefined : `rotate(${lean}deg)` }}>
            <path d="M51 71Q52 56 46 46V22Q46 8 60 8Q74 8 74 22V46Q68 56 69 71Z" fill={pearl}/>
            <path d="M54 18V42" stroke="white" strokeWidth="5"/>
            {snap === 'rough' && <path d="M50 70l5 5 5-6 5 6 4-5" strokeWidth="2.4"/>}
          </g>
          {!open && <path d="M50 71H70" stroke={wiped ? '#3d89da' : '#e58a2b'} strokeWidth="5"/>}
          {!open && tension > SNAP_ZONE.from - .1 && <path className="ampoule-crack" d={tension > SNAP_ZONE.bestFrom ? 'M50 71l5-5 4 7 5-8 6 6' : 'M50 71l5-4 4 5'} stroke="#ef529c" strokeWidth="2.6"/>}
          {!wiped && <g className="ampoule-dust" opacity={1 - clean * .9} fill="#a08a6a" stroke="none">
            <circle cx="53" cy="62" r="2.9"/><circle cx="66" cy="58" r="2.3"/><circle cx="61" cy="69" r="2.7"/><circle cx="52" cy="77" r="2.3"/><circle cx="68" cy="75" r="2.9"/><circle cx="58" cy="54" r="2"/><circle cx="60" cy="82" r="2.2"/>
          </g>}
          {!wiped && clean > 0 && <path d="M53 50Q50 64 52 80" stroke="#fff" strokeOpacity={clean} strokeWidth="4.4"/>}
          {wiped && !open && <g className="ampoule-shine" stroke="none" fill="#fff6b4"><path d="M84 50l3 8 8 3-8 3-3 8-3-8-8-3 8-3Z"/><path d="M33 66l2 5 5 2-5 2-2 5-2-5-5-2 5-2Z"/></g>}
        </>}</GameArt>
        {!wiped && <span className={`ampoule-pad ${pad ? '' : 'is-demo'}`} aria-hidden="true"
          style={{ left: `${(pad?.x ?? NECK.x) / view.width * 100}%`, top: `${(pad?.y ?? NECK.y) / view.height * 100}%` }}><WorkbenchObjectArt visual="pad"/></span>}
        {wiped && !open && tension === 0 && <svg className="ampoule-arrow" viewBox="0 0 80 46" aria-hidden="true"><path d="M8 34Q28 6 58 14" fill="none" stroke="#fff" strokeWidth="15" strokeLinecap="round"/><path d="M52 1l20 15-22 12Z" fill="#e2468f" stroke="#fff" strokeWidth="5" strokeLinejoin="round"/><path d="M8 34Q28 6 58 14" fill="none" stroke="#e2468f" strokeWidth="8" strokeLinecap="round"/></svg>}
        {snap === 'rough' && <span className="ampoule-shards" aria-hidden="true">{[0, 1, 2, 3, 4].map(i => <i key={i} style={{ '--n': i } as React.CSSProperties}/>)}</span>}
      </div>
      {wiped && !open && <div className="ampoule-gauge" aria-hidden="true">
        <i style={{ bottom: `${SNAP_ZONE.from * 100}%`, height: `${(SNAP_ZONE.to - SNAP_ZONE.from) * 100}%` }}/>
        <em style={{ bottom: `${SNAP_ZONE.bestFrom * 100}%`, height: `${(SNAP_ZONE.bestTo - SNAP_ZONE.bestFrom) * 100}%` }}/>
        <b style={{ height: `${tension * 100}%` }}/>
        <span style={{ bottom: `${tension * 100}%` }}/>
      </div>}
      {settled && snap !== 'none' && <HandsOnStars key={round} game="mini:ampoule" stars={snapStars[snap]} title={result!.title}/>}
    </div>
    <div className="ampoule-guide hands-on-guide">
      <ol className="hands-on-steps">
        <li data-now={!wiped || undefined} data-done={wiped || undefined}><i>{wiped ? <Check size={15} strokeWidth={3}/> : 1}</i>เช็ดคอ</li>
        <li data-now={(wiped && !open) || undefined} data-done={open || undefined}><i>{open ? <Check size={15} strokeWidth={3}/> : 2}</i>หักหลอด</li>
        <li><i>3</i>ดูดยา</li>
      </ol>
      <p role="status">{result ? result.text : !wiped ? 'กดค้างแล้วถูแผ่นแอลกอฮอล์ที่คอหลอดยาจนใส'
        : inZone ? 'อยู่ในโซนเขียวแล้ว ปล่อยได้เลย!' : tension > SNAP_ZONE.to ? 'แรงเกินไปแล้ว!'
        : slipped ? 'ยังไม่หัก ดึงให้ถึงโซนเขียวแล้วค่อยปล่อย' : 'จับส่วนบนแล้วดึงให้งอ ปล่อยเมื่อถึงโซนเขียว'}</p>
      <div className="hands-on-meter ampoule-meter" role="progressbar" aria-label="ความคืบหน้าการเปิดแอมพูล" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((clean + (open ? 1 : 0)) * 50)}><b style={{ width: `${(clean + (open ? 1 : 0)) * 50}%` }}/></div>
      {result ? <HandsOnNext stars={snapStars[snap as Exclude<Snap, 'none'>]} next="ไปดูดยา" focus={keyboard.current} onNext={() => onOpened(keyboard.current)} onRetry={retry}/>
        : wiped ? <button ref={actionRef} type="button" className="hands-on-button ampoule-action" data-ampoule-action data-holding={hold.holding || undefined} disabled={disabled} {...hold.handlers}>กดค้างที่ปุ่มนี้แทนการดึงได้</button>
        : <button type="button" className="hands-on-button ampoule-action" data-ampoule-action disabled={disabled} onClick={event => { refocus.current = event.detail === 0 && clean >= .5; wipeByButton(event); }}>เช็ดด้วยปุ่มนี้</button>}
    </div>
  </div>;
}
