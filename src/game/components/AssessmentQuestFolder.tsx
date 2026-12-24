import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronRight } from 'lucide-react';
import { GameArt } from './GameArt';
import type { Objective } from '../types';
import './assessment-folder.css';
import { reducedMotion } from '../../course/preferences';

const tagText: Record<string, string> = { stethoscope: 'ฟังปอด', bp: 'ความดัน', spo2: 'SpO₂', palpate: 'กดบุ๋ม' };

function ResultToken({ tool }: { tool: string }) {
  return <GameArt className="quest-result-token" viewBox="0 0 52 56">{({ pearl, blue, pink, violet }) => <>
    <path d="M7 10 17 4H42q5 0 5 5v39q0 5-5 5H11q-5 0-5-5Z" fill={pearl}/>
    <path d="M7 12h10V5" fill="none" strokeWidth="2"/>
    <rect x="13" y="16" width="27" height="20" rx="5" strokeWidth="2" fill={tool === 'bp' ? pink : tool === 'spo2' ? violet : tool === 'palpate' ? pearl : blue}/>
    {tool === 'bp' ? <>
      <path d="M19 30a7.5 7.5 0 0 1 15 0M26.5 29l4-4" strokeWidth="2.4"/>
      <circle cx="26.5" cy="29" r="1" fill="#22496b" stroke="none"/>
    </> : tool === 'spo2'
      ? <path d="M26 19c-1 3-6 7-6 10a6 6 0 0 0 12 0c0-3-5-7-6-10Zm-3 10c0 1 1 2 2 2" strokeWidth="2.1"/>
      : tool === 'palpate'
      ? <path d="M16 31h6q4.500 5 9 0h6M26.500 19v8m-3-3 3 3 3-3" strokeWidth="2.3"/>
      : <path d="M17 27h5l3-6 4 12 3-6h4" strokeWidth="2.3"/>}
    <path d="M14 41h21m-21 5h14" stroke="#6990b0" strokeWidth="2"/>
    <path d="M34 9h6" stroke="white" strokeWidth="3"/>
  </>}</GameArt>;
}

type Flight = { id: string; tool: string; x: number; y: number; endX: number; endY: number };

export function AssessmentQuestFolder({ objectives, completed, ready, variant, onSubmit }:
  { objectives: readonly Objective[]; completed: ReadonlySet<string>; ready: boolean; variant: 'compact' | 'full'; onSubmit: () => void }) {
  const board = useRef<HTMLDivElement>(null);
  const token = useRef<HTMLDivElement>(null);
  const [flight, setFlight] = useState<Flight | null>(null);
  const previous = useRef(new Set(objectives.filter(objective => completed.has(objective.id)).map(objective => objective.id)));
  const completedObjectives = objectives.filter(objective => completed.has(objective.id));
  const count = completedObjectives.length;

  useLayoutEffect(() => {
    const confirmed = new Set(completedObjectives.map(objective => objective.id));
    const fresh = completedObjectives.find(objective => !previous.current.has(objective.id));
    previous.current = confirmed;
    // Motion is optional. Never leave an acquired result hidden on browsers
    // without WAAPI, or when the learner opted out in course settings.
    if (!fresh || reducedMotion() || typeof Element.prototype.animate !== 'function') return;
    const start = document.querySelector(`[data-patient-hotspot="${CSS.escape(fresh.target)}"]`)?.getBoundingClientRect();
    const end = board.current?.querySelector(`[data-result-slot="${CSS.escape(fresh.id)}"] .quest-slot-pocket`)?.getBoundingClientRect();
    if (!start?.width || !end?.width) return;
    setFlight({ id: fresh.id, tool: fresh.tool,
      x: Math.max(24, Math.min(window.innerWidth - 24, start.x + start.width / 2)),
      y: Math.max(24, Math.min(window.innerHeight - 24, start.y + start.height / 2)),
      endX: end.x + end.width / 2, endY: end.y + end.height / 2 });
  });

  useLayoutEffect(() => {
    if (!flight || !token.current) return;
    const dx = flight.endX - flight.x, dy = flight.endY - flight.y;
    const animation = token.current.animate([
      { transform: 'translate(-50%, -50%) scale(.65) rotate(-10deg)', opacity: .45, offset: 0 },
      { transform: `translate(calc(-50% + ${dx * .27}px), calc(-50% + ${dy * .27 - 30}px)) scale(1) rotate(-12deg)`, opacity: 1, offset: .32 },
      { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy - 6}px)) scale(.67) rotate(3deg)`, opacity: 1, offset: .88 },
      { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(.55)`, opacity: .4, offset: 1 },
    ], { duration: 460, easing: 'cubic-bezier(.24,.55,.30,1)', fill: 'both' });
    const settle = () => setFlight(current => current === flight ? null : current);
    animation.onfinish = settle;
    animation.oncancel = settle;
    return () => {
      animation.onfinish = null;
      animation.oncancel = null;
      animation.cancel();
    };
  }, [flight]);

  const sealed = count === objectives.length && !flight;
  return <div className={`assessment-quest assessment-quest-${variant}`} ref={board}>
    <div className={`quest-folder ${sealed ? 'is-sealed' : ''}`} aria-label="แฟ้มผลตรวจ">
      <div className="quest-folder-tab"><span className="quest-folder-emblem" aria-hidden="true">+</span><b>แฟ้มผลตรวจ</b>
        <span className="quest-folder-count" role="progressbar" aria-valuetext={`เก็บแล้ว ${count} จาก ${objectives.length} รายการ`} aria-label="ผลตรวจที่เก็บแล้ว" aria-valuemin={0} aria-valuemax={objectives.length} aria-valuenow={count}>{count}/{objectives.length}</span></div>
      <ul className="quest-result-slots" aria-label="ช่องเก็บผลตรวจ">
        {objectives.map(objective => {
          const received = completed.has(objective.id);
          const arriving = flight?.id === objective.id;
          const label = tagText[objective.tool] ?? objective.label;
          return <li key={objective.id} data-result-slot={objective.id} data-received={received} className={`quest-result-slot ${received ? 'is-collected' : ''} ${arriving ? 'is-arriving' : ''}`}
            aria-label={`${label}: ${received ? 'เก็บแล้ว' : 'ยังไม่ตรวจ'}`}>
            <span className="quest-slot-pocket"><ResultToken tool={objective.tool}/>{received && <Check className="quest-slot-check" size={12} aria-hidden="true"/>}</span>
            <span className="quest-slot-label" aria-hidden="true">{label}</span>
          </li>;
        })}
      </ul>
      <div className="quest-folder-flap" aria-hidden="true"><span className="quest-folder-clip"><Check size={13}/></span></div>
    </div>
    <span className="assessment-next-announcement" role="status" aria-atomic="true">
      {ready ? 'ผลตรวจครบแล้ว พร้อมส่งผลตรวจ' : count > 0 ? `เก็บผลตรวจแล้ว ${count} จาก ${objectives.length} รายการ` : ''}
    </span>
    {ready && <button type="button" className={`primary ${variant}-primary assessment-next quest-submit`} onClick={onSubmit}>
      <span className="assessment-next-check" aria-hidden="true"><Check size={17}/></span>
      <span className="assessment-next-action">ส่งผลตรวจ</span>
      <span className="assessment-next-arrow" aria-hidden="true"><ChevronRight size={17}/></span>
    </button>}
    {flight && createPortal(<div className="quest-token-flight" ref={token} style={{ left: flight.x, top: flight.y }} aria-hidden="true"><ResultToken tool={flight.tool}/></div>, document.body)}
  </div>;
}
