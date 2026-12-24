import React, { useEffect, useRef, useState } from 'react';
import { burstFrom } from '../../course/effects';
import { GERMS, scrub } from '../handScrub';
import { GameArt } from './GameArt';
import './hand-scrub.css';

const hand = 'M34 112Q20 92 24 72L18 48Q17 40 24 40T33 50L36 62 34 30Q34 21 41 21T49 30L51 58 54 24Q55 15 62 16T69 26L67 60 74 34Q77 26 83 28T88 38L82 78Q82 100 74 112Z';

/** Rub the germs off both hands. Practice only: washing technique is not assessed. */
export function HandScrub({ onDone }: { onDone: (keyboard: boolean) => void }) {
  const [worn, setWorn] = useState<readonly number[]>(() => GERMS.map(() => 0));
  const [soap, setSoap] = useState<{ x: number; y: number } | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const last = useRef<{ id: number; x: number; y: number } | null>(null);
  const keyboard = useRef(false);
  const latest = useRef(onDone);
  latest.current = onDone;
  const left = worn.filter(value => value < 1).length;
  useEffect(() => {
    if (left) return;
    burstFrom(stage.current, 'spark', { count: 12, spread: 90 });
    const timer = window.setTimeout(() => latest.current(keyboard.current), 700);
    return () => window.clearTimeout(timer);
  }, [left]);
  const at = (event: React.PointerEvent) => {
    const box = stage.current!.getBoundingClientRect();
    return { x: (event.clientX - box.left) / box.width * 100, y: (event.clientY - box.top) / box.height * 100 };
  };
  const release = (event: React.PointerEvent) => { if (last.current?.id === event.pointerId) { last.current = null; setSoap(null); } };
  return <div className="hand-scrub" data-clean={!left || undefined}>
    <div ref={stage} className="scrub-stage"
      onPointerDown={event => { if (event.button || last.current || !left) return; event.currentTarget.setPointerCapture(event.pointerId); const point = at(event); last.current = { id: event.pointerId, ...point }; setSoap(point); }}
      onPointerMove={event => { const from = last.current; if (from?.id !== event.pointerId) return; const point = at(event); setWorn(value => scrub(value, from, point)); last.current = { id: event.pointerId, ...point }; setSoap(point); }}
      onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release}>
      <GameArt viewBox="0 0 200 130">{() => <><path d={hand} fill="#ffdcc8"/><path d={hand} transform="matrix(-1 0 0 1 200 0)" fill="#ffd2ba"/><path d="M26 112H82V130H26ZM118 112H174V130H118Z" fill="#fff"/></>}</GameArt>
      {GERMS.map((germ, i) => <i key={i} className="germ" data-gone={worn[i] >= 1 || undefined} style={{ left: `${germ.x}%`, top: `${germ.y}%`, scale: String(1 - worn[i] * .5) }}>
        <svg viewBox="0 0 40 40"><path d="M20 2v36M2 20h36M7 7l26 26M33 7 7 33" stroke="#4d8a3a" strokeWidth="4" strokeLinecap="round"/><circle cx="20" cy="20" r="12" fill="#a5dc7c" stroke="#3d7030" strokeWidth="2.5"/><circle cx="16" cy="18" r="2.2"/><circle cx="24" cy="18" r="2.2"/><path d="M15 25q5-4 10 0" fill="none" stroke="#234" strokeWidth="2"/></svg></i>)}
      <span className="scrub-foam" aria-hidden="true">{worn.map((value, i) => value > 0 && <b key={i} style={{ left: `${GERMS[i].x + (i % 2 ? 4 : -4)}%`, top: `${GERMS[i].y - 5}%`, scale: String(value) }}/>)}</span>
      {soap && <span className="scrub-soap" aria-hidden="true" style={{ left: `${soap.x}%`, top: `${soap.y}%` }}/>}
    </div>
    <div className="scrub-guide">
      <p role="status">{left ? `ถูมือไล่เชื้อโรค · เหลือ ${left} ตัว` : 'มือสะอาดแล้ว!'}</p>
      <button type="button" data-scrub-action disabled={!left} onClick={event => {
        keyboard.current = event.detail === 0;
        setWorn(value => { let room = 2; return value.map(item => item < 1 && room-- > 0 ? 1 : item); });
      }}>ถูด้วยปุ่มนี้</button>
    </div>
  </div>;
}
