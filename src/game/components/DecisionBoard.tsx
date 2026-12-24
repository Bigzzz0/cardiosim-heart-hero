import { VnNurseCoach } from './VnNurseCoach';
import { CareArt } from './CareArt';
import React,{useState} from 'react';
import { Check, ChevronDown, Undo2, X } from 'lucide-react';
import { ASSETS } from '../../constants/assets';
import { numberedSlots } from '../playerText';
import type { ActivityConfig, Decision } from '../types';
import { decisionIcons } from './gameIcons';
import { ActivityFields } from './ActivityFields';
import './diagnosis-placement.css';
import {pocketSpeed} from './pocketScroll';
import {changedPocket} from './draftChange';
import {focusPlayGrid} from './playNavigation';

const decisionPropArt: Record<'assessment' | 'position' | 'monitor' | 'medication' | 'care' | 'device', string> = {
  assessment: ASSETS.nurseRig.props.clipboard,
  position: ASSETS.nurseRig.props.firstaid,
  monitor: ASSETS.nurseRig.props.lab,
  medication: ASSETS.nurseRig.props.syringe,
  care: ASSETS.nurseRig.props.edema,
  device: ASSETS.nurseRig.props.stetho,
};

type DecisionBoardProps = {
  decision: Decision;
  selections: readonly string[];
  confirmed: boolean;
  /** Slot named by the last rejected answer. */
  wrongSlot?: string;
  attempts?: number;
  activity?: ActivityConfig;
  responses: Readonly<Record<string,string>>;
  onSetResponse: (id:string,value:string)=>void;
  onStartDrag: (optionId: string, event: React.PointerEvent<HTMLButtonElement>) => void;
  onClickAnswer: (optionId: string, slotId?: string) => boolean;
  onChoose: (optionId: string) => void;
  onRemoveSlot: (slotId: string) => void;
};

export function DecisionBoard({ decision, selections, confirmed, wrongSlot, attempts, activity, responses, onSetResponse, onStartDrag, onClickAnswer, onChoose, onRemoveSlot }: DecisionBoardProps) {
  const [activeSlot,setActiveSlot]=useState<string|null>(null);
  const [hoverPocket,setHoverPocket]=useState<string|null>(null);
  const board=React.useRef<HTMLDivElement>(null);
  const scrollFrame=React.useRef<number|null>(null);
  const stopScroll=React.useCallback(()=>{
    if(scrollFrame.current!==null) cancelAnimationFrame(scrollFrame.current);
    scrollFrame.current=null;
  },[]);
  React.useEffect(()=>stopScroll,[stopScroll]);
  React.useEffect(()=>{
    if(!wrongSlot) return;
    board.current?.querySelector(`[data-answer-slot="${CSS.escape(wrongSlot)}"]`)?.scrollIntoView({block:'nearest'});
  },[wrongSlot,attempts]);
  const clearHover=()=>{stopScroll();setHoverPocket(null);};
  const trackCard=(event:React.PointerEvent<HTMLButtonElement>)=>{
    const {currentTarget:source,pointerId,clientX:x,clientY:y}=event;
    if(confirmed || !source.hasPointerCapture(pointerId)) return;
    stopScroll();
    const updateHover=()=>{
      const hit=document.elementFromPoint(x,y)?.closest<HTMLElement>('[data-answer-slot]');
      setHoverPocket(hit && board.current?.contains(hit) ? hit.dataset.answerSlot ?? null : null);
    };
    updateHover();
    // Independent trays: moving a pocket must not move the source or the page.
    const tray=board.current?.querySelector<HTMLElement>('.answer-slots');
    if(!tray || tray.scrollHeight<=tray.clientHeight) return;
    const {left,right,top,height}=tray.getBoundingClientRect();
    const speed=pocketSpeed(y-top,height);
    if(x<left || x>right || !speed) return;
    let previous=performance.now();
    const tick=(now:number)=>{
      if(!source.hasPointerCapture(pointerId) || !document.body.classList.contains('dragging')) {
        clearHover();
        return;
      }
      const elapsed=Math.max(0,Math.min(40,now-previous));
      previous=now;
      tray.scrollTop+=speed*elapsed/1000;
      updateHover();
      if(speed<0 ? tray.scrollTop>0 : tray.scrollTop+tray.clientHeight<tray.scrollHeight)
        scrollFrame.current=requestAnimationFrame(tick);
    };
    scrollFrame.current=requestAnimationFrame(tick);
  };
  const [undo,setUndo]=useState<ReturnType<typeof changedPocket>>(null);
  const previousDraft=React.useRef({decision,selections});
  const restoring=React.useRef(false);
  const focusAfterEdit=React.useRef<string|null>(null);
  React.useLayoutEffect(()=>{
    const prev=previousDraft.current;
    previousDraft.current={decision,selections};
    if(prev.decision!==decision || confirmed || !decision.slots) {
      focusAfterEdit.current=null;
      setUndo(null);
      setActiveSlot(null);
    } else if(prev.selections!==selections) {
      setUndo(restoring.current ? null : changedPocket(prev.selections,selections));
      setActiveSlot(null);
      const target=focusAfterEdit.current;
      focusAfterEdit.current=null;
      // The remove control unmounts and Undo becomes unavailable. Focus
      // the same pocket once its accessible label reflects the new draft.
      if(target) {
        const slots=board.current?.querySelectorAll<HTMLButtonElement>('[data-answer-slot]:enabled');
        Array.from(slots ?? []).find(button=>button.dataset.answerSlot===target)?.focus();
      }
    }
    restoring.current=false;
  },[decision,selections,confirmed]);
  const undoLast=(event:React.MouseEvent<HTMLButtonElement>)=>{
    if(!undo || confirmed) return;
    focusAfterEdit.current=event.detail===0 ? undo.id : null;
    restoring.current=true;
    if(!undo.previous) onRemoveSlot(undo.id);
    else if(!onClickAnswer(undo.previous,undo.id)) {
      restoring.current=false;
      focusAfterEdit.current=null;
    }
  };
  const removeFromPocket=(event:React.MouseEvent<HTMLButtonElement>,id:string)=>{
    focusAfterEdit.current=event.detail===0 ? id : null;
    onRemoveSlot(id);
  };
  const selectPocket=(event:React.MouseEvent<HTMLButtonElement>,id:string)=>{
    const next=activeSlot===id ? null : id;
    setActiveSlot(next);
    if(event.detail===0 && next) {
      const selected=selections.find(entry=>entry.startsWith(id+'::'))?.split('::')[1];
      const cards=Array.from(board.current?.querySelectorAll<HTMLButtonElement>('[data-answer-option]') ?? []);
      (cards.find(button=>button.dataset.answerOption===selected) ?? cards[0])?.focus();
    }
  };
  const cancelPocket=(event:React.KeyboardEvent<HTMLDivElement>)=>{
    if (event.key!=='Escape' || !activeSlot) return;
    event.preventDefault();
    event.stopPropagation();
    board.current?.querySelector<HTMLButtonElement>('.answer-slot[aria-pressed=true]')?.focus();
    setActiveSlot(null);
  };
  if (!decision.slots) {
    return <div className="decision-list" onKeyDown={event=>focusPlayGrid(event,'.decision-option')}>{decision.options.map(option => {
      const selected = selections.includes(option.id);
      const Icon = option.icon ? decisionIcons[option.icon] : Check;
      return <button key={option.id} aria-pressed={selected} className={`decision-option ${selected ? 'chosen' : ''}`} onClick={() => onChoose(option.id)} disabled={confirmed}>
        <span className="choice-dot">{selected ? <Check size={13}/> : <Icon size={14}/>}</span>
        <span><b>{option.label}</b><small>{option.detail}</small></span>
      </button>;
    })}</div>;
  }

  if (confirmed && decision.slots.some(slot=>slot.id==='care-output')) {
    return <section className="care-outcome">
      <VnNurseCoach tone="success" excited message="จัดท่า Semi-Fowler ตามแผนแล้วค่ะ มาทบทวนสิ่งที่ต้องติดตามกันนะคะ" />
      <svg viewBox="0 0 280 114" role="img" aria-label="จำลองการยกหัวเตียงและติดตามสัญญาณชีพ">
        <g stroke="#365773" strokeWidth="3" strokeLinejoin="round">
          <path d="M69 104H214M106 86V103M176 86V103" fill="none"/>
          <rect x="38" y="82" width="199" height="8" rx="4" fill="#76bced"/>
          <rect x="119" y="68" width="115" height="14" rx="6" fill="white"/>
          <path d="M119 69V52Q140 45 161 52T223 59L227 69Z" fill="#a0cafa"/>
          <g className="care-raise" transform="rotate(35 119 76)">
            <rect x="31" y="68" width="93" height="14" rx="6" fill="white"/>
            <circle cx="55" cy="54" r="13" fill="#ffe0cc"/>
            <path d="M68 68Q69 44 90 48L127 53V68Z" fill="#c0e8f4"/>
          </g>
          <rect x="189" y="5" width="55" height="35" rx="7" fill="#224363"/>
          <path stroke="#79deff" fill="none" className="care-wave" d="M195 23H205L210 15L215 31L220 17L225 23H237"/>
          <path d="M217 40V54" stroke="#638caf"/>
        </g>
      </svg>
      {decision.slots.map(slot=>{
        const answer=decision.options.find(o=>o.id===slot.expected);
        return answer && <p key={slot.id}><CareArt id={answer.id}/>{answer.label}</p>;
      })}
    </section>;
  }
  const textOnly = decision.presentation === 'monitor-response';
  const multiSlots = decision.slots.length >= 6;
  const bedside = decision.presentation === 'bedside-clipboard';
  const carePairing = bedside && decision.slots.some(slot => slot.id === 'care-output');
  const diagnosisPairing = decision.slots.some(slot => slot.id.startsWith('diagnosis-'));
  const numberedResponse = numberedSlots(decision.slots);
  const category = (id: string) => diagnosisPairing
    ? id.startsWith('diagnosis-') ? 'diagnosis' : id.startsWith('evidence-') ? 'evidence' : undefined
    : undefined;
  const pockets = decision.slots.map((slot, index) => ({ ...slot,
    label: numberedResponse ? `ลำดับที่ ${index + 1}` : slot.label,
    number: String(index + 1).padStart(2, '0') }));
  function nextCareItem(selector: '.answer-slots' | '.answer-options') {
    const stack = board.current?.querySelector<HTMLElement>(selector);
    if (!stack) return;
    const top = stack.getBoundingClientRect().top;
    const limit = stack.scrollHeight - stack.clientHeight;
    const next = [...stack.children].map(item => stack.scrollTop + item.getBoundingClientRect().top - top)
      .find(offset => offset - stack.scrollTop > 8);
    stack.scrollTop = stack.scrollTop >= limit - 2 ? 0 : Math.min(next ?? limit, limit);
  }
  return <div ref={board} onKeyDown={cancelPocket} className={`matching-board ${decision.rows?.length || activity?.fields?.length ? 'has-order' : ''} ${multiSlots ? 'has-multi-slots' : ''}`}>
    {Boolean(decision.rows?.length || activity?.fields?.length) && <section className="decision-order" aria-label="คำสั่งแพทย์ช่วงฉุกเฉิน"><dl>{decision.rows?.map(row => <div key={row.label}><dt>{row.label}</dt><dd>{row.value}</dd></div>)}</dl>{activity && <ActivityFields activity={activity} responses={responses} confirmed={confirmed} onSetResponse={onSetResponse}/>}</section>}
    <div className="panel-title">{confirmed && !textOnly && <b className="file-stamp">✓ บันทึกแล้ว</b>}
      {carePairing ? <b className="care-stack-heading">จัดบัตรลงแฟ้ม</b> : diagnosisPairing ? 'จัดบัตร' : textOnly ? 'จัดการ์ดข้อความลงกรอบ' : 'จัดบัตรลงแฟ้ม'}
      {(carePairing || diagnosisPairing) && <div className={`care-stack-nav ${diagnosisPairing ? 'diagnosis-scroll-nav' : ''}`} role="group" aria-label="เลื่อนรายการจับคู่">
        <button type="button" aria-label={diagnosisPairing ? 'เลื่อนช่องคำตอบถัดไป' : undefined} onClick={() => nextCareItem('.answer-slots')}>{diagnosisPairing ? 'ช่อง' : 'ช่องถัดไป'} <ChevronDown size={13} aria-hidden="true" /></button>
        <button type="button" aria-label={diagnosisPairing ? 'เลื่อนบัตรถัดไป' : undefined} onClick={() => nextCareItem('.answer-options')}>{diagnosisPairing ? 'บัตร' : 'การ์ดถัดไป'} <ChevronDown size={13} aria-hidden="true" /></button>
      </div>}
      {!confirmed && <button type="button" className="pocket-undo" disabled={!undo} onClick={undoLast}
      aria-label="ย้อนการจัดบัตรล่าสุด"><Undo2 size={15} aria-hidden="true"/>ย้อน</button>}
      <span role="status">{selections.length}/{decision.slots.length}</span></div>
    <div className="answer-slots" onKeyDown={event=>focusPlayGrid(event,'.answer-slot')}>{pockets.map(slot => {
      const optionId = selections.find(value => value.startsWith(`${slot.id}::`))?.split('::')[1];
      const option = decision.options.find(item => item.id === optionId);

      return <div className="answer-slot-wrap" key={slot.id} data-wrong={slot.id===wrongSlot || undefined}><button type="button" onClick={event=>selectPocket(event,slot.id)} aria-pressed={activeSlot===slot.id} aria-label={`${diagnosisPairing || numberedResponse ? slot.label : `ช่อง ${slot.number} ${slot.label}`}: ${option?.label ?? "ว่าง"}${slot.id===wrongSlot ? " · ลองแก้ช่องนี้" : ""}`} disabled={confirmed} className={`answer-slot ${option ? 'filled' : ''} ${confirmed ? 'locked' : ''}`} data-answer-slot={slot.id} data-answer-category={category(slot.id)}
          data-drop-preview={slot.id===hoverPocket && !confirmed ? option ? 'replace' : 'place' : undefined}>
        <span>{!diagnosisPairing && !numberedResponse && <i className="slot-number">{slot.number}</i>}{slot.label}{slot.id===wrongSlot && <em className="slot-retry">ลองแก้ช่องนี้</em>}</span>
        {option ? <b className="placed-slip" key={option.id}>{!textOnly && <CareArt id={option.id}/>}{option.label}</b> : <small>{textOnly ? 'วางการ์ดที่นี่' : '＋ วางบัตรที่นี่'}</small>}
      </button>{option && !confirmed && <button type="button" className="answer-remove" onClick={event=>removeFromPocket(event,slot.id)} aria-label={`นำบัตรออกจาก ${slot.label}`}><X size={16}/></button>}</div>;
    })}</div>
    <div className="answer-options" onKeyDown={event=>focusPlayGrid(event,'.answer-card')}>{decision.options.map(option => {

      const propImg = !textOnly && option.icon ? decisionPropArt[option.icon] : undefined;
      const destinations = pockets.filter(slot => selections.includes(`${slot.id}::${option.id}`));
      return <button key={option.id} className={`answer-card ${destinations.length ? 'assigned' : ''}`} title={option.detail} data-answer-option={option.id} data-answer-category={category(option.id)} onPointerDown={event => onStartDrag(option.id, event)}
        onPointerMove={trackCard} onPointerUp={clearHover} onPointerCancel={clearHover}
        onLostPointerCapture={clearHover} onClick={event => {
        const target = pockets.find(slot => slot.id === activeSlot);
        if (onClickAnswer(option.id, target?.id) && target) {
          if(event.detail===0) {
            const slots=Array.from(board.current?.querySelectorAll<HTMLButtonElement>('.answer-slot') ?? []);
            const current=slots.find(button=>button.dataset.answerSlot===target.id);
            (slots.find(button=>button!==current && !button.classList.contains('filled')) ?? current)?.focus();
          }
          setActiveSlot(null);
        }
      }} disabled={confirmed}>
        {!textOnly && (propImg ? <span className="answer-prop-badge" aria-hidden="true"><img src={propImg} alt="" draggable={false}/></span> : <CareArt id={option.id}/>)}
        <span className="answer-card-copy">
          {category(option.id) && <span className="answer-category">{category(option.id) === 'diagnosis' ? 'ข้อวินิจฉัย' : 'ข้อมูลสนับสนุน'}</span>}
          <b>{option.label}</b>
          {textOnly && destinations.length > 0 ? (
            <em className="monitor-placement-receipt">
              ช่อง {destinations.map(slot => slot.number).join(', ')}
            </em>
          ) : bedside && destinations.length > 0 ? (
            <em className="placement-receipt">
              อยู่ช่อง {destinations.map(slot => <i key={slot.id} title={slot.label}>{slot.number}</i>)}
            </em>
          ) : (
            <>
              {(destinations.length > 0 || !category(option.id)) && <small>{destinations.length ? `วางแล้ว · ${destinations.map(slot => slot.label).join(' / ')}` : option.detail}</small>}
              {destinations.length > 0 && <em className="card-assigned-label">วางแล้ว</em>}
            </>
          )}
        </span>
        {!textOnly && <span className="drag-grip" aria-hidden="true">⠿</span>}
      </button>;
    })}</div>
    <small className="drag-help" role="status">{hoverPocket && !confirmed ?
      `ปล่อยเพื่อ${selections.some(entry=>entry.startsWith(hoverPocket+'::')) ? 'แทนที่บัตรใน' : 'วางบัตรลง'}ช่อง ${pockets.find(slot=>slot.id===hoverPocket)?.number}` :
      activeSlot && !confirmed ?
      `เลือกช่อง ${pockets.find(slot=>slot.id===activeSlot)?.number} · เลือกบัตร หรือกด Esc เพื่อยกเลิก` :
      'เลื่อนรายการเพื่อดูทั้งหมด · ลากบัตรหรือแตะช่องแล้วแตะบัตร · ใช้ลูกศรเลื่อนและ Enter เลือก'}</small>
  </div>;
}
