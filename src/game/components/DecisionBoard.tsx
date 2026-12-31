import { VnNurseCoach } from './VnNurseCoach';
import { CareArt } from './CareArt';
import { OrderTicketArt } from './EmergencyArt';
import React,{useState} from 'react';
import { Check, ChevronRight, Plus, Undo2, X } from 'lucide-react';
import { ASSETS } from '../../constants/assets';
import { numberedSlots } from '../playerText';
import type { ActivityConfig, Decision } from '../types';
import { decisionIcons } from './gameIcons';
import { ActivityFields } from './ActivityFields';
import './diagnosis-placement.css';

const tallPhone='(max-width: 760px) and (min-height: 701px)';
import {pocketSpeed} from './pocketScroll';
import {heldPoint,lookAgain,onHeldSlot} from '../heldPiece';
import {changedPocket} from './draftChange';
import {focusPlayGrid} from './playNavigation';
import {boardLanes,cardKind,cardsFor,waitingSlot,type CardKind} from './boardLanes';
import {bringLane,bringCards,nextCards,shownKind} from './cardTray';

const decisionPropArt: Record<'assessment' | 'position' | 'monitor' | 'medication' | 'care' | 'device', string> = {
  assessment: ASSETS.nurseRig.props.clipboard,
  position: ASSETS.nurseRig.props.firstaid,
  monitor: ASSETS.nurseRig.props.lab,
  medication: ASSETS.nurseRig.props.syringe,
  care: ASSETS.nurseRig.props.edema,
  device: ASSETS.nurseRig.props.stetho,
};

/** The picture on an answer card, on the board and in the hand. Text cards show none. */
export function CardFace({ decision, option }: { decision: Decision; option: Decision['options'][number] }) {
  if (decision.presentation === 'monitor-response') return null;
  return option.icon ? <span className="answer-prop-badge" aria-hidden="true"><img src={decisionPropArt[option.icon]} alt="" draggable={false}/></span> : <CareArt id={option.id}/>;
}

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
  /** Phones on their side: the doctor's order folds to a button in the band. */
  // Tall upright phones meet the order first; it folds as soon as a card goes down. Short ones start folded.
  const [orderOpen,setOrderOpen]=useState(() => selections.length===0 && window.matchMedia(tallPhone).matches);
  React.useEffect(()=>{ if(selections.length && window.matchMedia(tallPhone).matches) setOrderOpen(false); },[selections.length]);
  const orderToggle=React.useRef<HTMLButtonElement>(null);
  const [hoverPocket,setHoverPocket]=useState<string|null>(null);
  const board=React.useRef<HTMLDivElement>(null);
  const scrollFrame=React.useRef<number|null>(null);
  const stopScroll=React.useCallback(()=>{
    if(scrollFrame.current!==null) cancelAnimationFrame(scrollFrame.current);
    scrollFrame.current=null;
  },[]);
  React.useEffect(()=>stopScroll,[stopScroll]);
  React.useEffect(()=>{
    if(!wrongSlot || !board.current) return;
    // A lane board rolls by itself. scrollIntoView would push its frame sideways as well.
    if(board.current.classList.contains('lane-board')) { bringLane(board.current,wrongSlot,true); return; }
    const slot=board.current.querySelector(`[data-answer-slot="${CSS.escape(wrongSlot)}"]`);
    // On a low screen the emergency medals stay in sight. Bring the cards to choose from above them.
    const pinned=decision.presentation==='monitor-response' && slot?.closest('.answer-slots');
    if(pinned && getComputedStyle(pinned).position==='sticky') board.current.querySelector('.answer-options')?.scrollIntoView({block:'start'});
    else slot?.scrollIntoView({block:'nearest'});
  },[wrongSlot,attempts]); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(()=>onHeldSlot(slot=>setHoverPocket(slot?.key ?? null)),[]);
  const trackCard=(event:React.PointerEvent<HTMLButtonElement>)=>{
    const {currentTarget:source,pointerId}=event;
    if(confirmed || !source.hasPointerCapture(pointerId)) return;
    stopScroll();
    // The card in the hand decides, not the finger below it.
    const point=heldPoint();
    if(!point) return;
    const {x,y}=point;
    // Independent trays: moving a pocket must not move the source or the page.
    const tray=board.current?.querySelector<HTMLElement>('.answer-slots');
    if(!tray || tray.scrollHeight<=tray.clientHeight) return;
    const {left,right,top,height}=tray.getBoundingClientRect();
    const speed=pocketSpeed(y-top,height);
    if(x<left || x>right || !speed) return;
    let previous=performance.now();
    const tick=(now:number)=>{
      if(!source.hasPointerCapture(pointerId) || !document.body.classList.contains('dragging')) {
        stopScroll();
        return;
      }
      const elapsed=Math.max(0,Math.min(40,now-previous));
      previous=now;
      tray.scrollTop+=speed*elapsed/1000;
      lookAgain();
      if(speed<0 ? tray.scrollTop>0 : tray.scrollTop+tray.clientHeight<tray.scrollHeight)
        scrollFrame.current=requestAnimationFrame(tick);
    };
    scrollFrame.current=requestAnimationFrame(tick);
  };
  const lanes=decision.presentation==='bedside-clipboard' && decision.slots ? boardLanes(decision.slots) : null;
  // The slot being filled shows itself, and the tray turns to cards of its kind.
  const waiting=lanes && !confirmed ? waitingSlot(decision.slots!,selections,activeSlot) : null;
  const [trayKind,setTrayKind]=useState<CardKind>('diagnosis');
  const shown=React.useRef(false);
  React.useEffect(()=>{
    if(!waiting || !board.current) return;
    const first=!shown.current;
    shown.current=true;
    bringLane(board.current,waiting,first);
    bringCards(board.current,cardsFor(waiting,decision.options,selections),first);
  // Only another slot moves the tray. A card tapped out of turn leaves it where the player put it.
  },[waiting]); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(()=>{
    // A message or a turned phone takes room from the board. Keep the slot in view.
    const list=waiting && board.current?.querySelector('.answer-slots');
    if(!list) return;
    let first=true;
    const watch=new ResizeObserver(()=>{ if(!first && board.current) bringLane(board.current,waiting!,true); first=false; });
    watch.observe(list);
    return ()=>watch.disconnect();
  },[waiting]);
  const [undo,setUndo]=useState<ReturnType<typeof changedPocket>>(null);
  const previousDraft=React.useRef({decision,selections});
  const restoring=React.useRef(false);
  const removing=React.useRef(false);
  const focusAfterEdit=React.useRef<string|null>(null);
  React.useLayoutEffect(()=>{
    const prev=previousDraft.current;
    previousDraft.current={decision,selections};
    if(prev.decision!==decision || confirmed || !decision.slots) {
      focusAfterEdit.current=null;
      setUndo(null);
      setActiveSlot(null);
    } else if(prev.selections!==selections) {
      const change=changedPocket(prev.selections,selections);
      // The game took the wrong card back. Undo must not put it there again.
      const sentBack=Boolean(change?.previous) && change!.id===wrongSlot && !removing.current && !selections.some(value=>value.startsWith(wrongSlot+'::'));
      setUndo(restoring.current || sentBack ? null : change);
      setActiveSlot(null);
      // The confirm button has just gone dead under the keyboard. Go on from the empty slot.
      const active=document.activeElement;
      const target=focusAfterEdit.current ?? (sentBack && (!active || active===document.body || active.matches(':disabled')) ? wrongSlot! : null);
      focusAfterEdit.current=null;
      // The remove control unmounts and Undo becomes unavailable. Focus
      // the same pocket once its accessible label reflects the new draft.
      if(target) {
        const slots=board.current?.querySelectorAll<HTMLButtonElement>('[data-answer-slot]:enabled');
        Array.from(slots ?? []).find(button=>button.dataset.answerSlot===target)?.focus({preventScroll:sentBack});
      }
    }
    restoring.current=removing.current=false;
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
    removing.current=true;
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

  const kept = <b className="board-prompt"><i className="lane-medal"><Check size={17} strokeWidth={4}/></i>บันทึกแล้ว</b>;
  if (confirmed && decision.slots.some(slot=>slot.id==='care-output')) {
    return <><div className="panel-title">
      {kept}
      <span role="status" className="board-count" data-full>{selections.length}/{decision.slots.length}</span>
    </div>
    <section className="care-outcome">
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
      <ol>{decision.slots.map((slot,index)=>{
        const answer=decision.options.find(o=>o.id===slot.expected);
        return answer && <li key={slot.id}><i className="lane-medal" aria-hidden="true">{index+1}</i><small>{slot.label}</small><CareArt id={answer.id}/><b>{answer.label}</b></li>;
      })}</ol>
    </section></>;
  }
  const textOnly = decision.presentation === 'monitor-response';
  const multiSlots = decision.slots.length >= 6;
  const numberedResponse = numberedSlots(decision.slots);
  const pockets = decision.slots.map((slot, index) => ({ ...slot,
    label: numberedResponse ? `ลำดับที่ ${index + 1}` : slot.label,
    order: index + 1,
    number: String(index + 1).padStart(2, '0') }));
  const chooseCard = (optionId: string, event: React.MouseEvent<HTMLButtonElement>) => {
    const target = pockets.find(slot => slot.id === activeSlot);
    if (onClickAnswer(optionId, target?.id) && target) {
      if(event.detail===0) {
        const slots=Array.from(board.current?.querySelectorAll<HTMLButtonElement>('.answer-slot') ?? []);
        const current=slots.find(button=>button.dataset.answerSlot===target.id);
        (slots.find(button=>button!==current && !button.classList.contains('filled')) ?? current)?.focus();
      }
      setActiveSlot(null);
    }
  };
  const undoButton = !confirmed && <button type="button" className="pocket-undo" disabled={!undo} onClick={undoLast}
    aria-label="ย้อนการจัดบัตรล่าสุด"><Undo2 size={15} aria-hidden="true"/><span>ย้อน</span></button>;

  if (lanes) {
    const pairs = lanes.some(lane => lane.slots.length > 1);
    const laneOf = (slotId?: string | null) => lanes.find(lane => lane.slots.some(slot => slot.id === slotId))?.number;
    const nameOf = (slotId: string) => pockets.find(slot => slot.id === slotId)!.label;
    const filled = (slotId: string) => selections.some(entry => entry.startsWith(slotId + '::'));
    const kindNames = { diagnosis: 'ข้อวินิจฉัย', evidence: 'ข้อมูลสนับสนุน' };
    const waitingKind = waiting ? cardKind(waiting) : undefined;
    const prompt = !waiting ? <>ครบแล้ว กดยืนยันคำตอบได้เลย</>
      : <><i className="lane-medal">{laneOf(waiting)}</i>{filled(waiting) ? 'เลือกการ์ดใบใหม่' : waitingKind ? `เลือก${kindNames[waitingKind]}` : 'เลือกการดูแลให้ตรงปัญหา'}</>;
    return <div ref={board} onKeyDown={cancelPocket} className={`matching-board lane-board ${pairs ? 'has-pairs' : 'has-problems'} ${confirmed ? 'is-kept' : ''}`} data-waiting-kind={waitingKind}>
      <div className="panel-title">
        {confirmed ? kept : <b className="board-prompt">{prompt}</b>}
        {undoButton}
        <span role="status" className="board-count" data-full={selections.length === pockets.length || undefined}>{selections.length}/{pockets.length}</span>
      </div>
      <div className="answer-slots" onKeyDown={event=>focusPlayGrid(event,'.answer-slot')}>{lanes.map(lane => <div key={lane.number} className="board-lane" role="group" aria-label={`ลำดับ ${lane.number}`}
        data-complete={lane.slots.every(slot => filled(slot.id)) || undefined} data-current={laneOf(waiting) === lane.number || undefined}>
        <i className="lane-medal" aria-hidden="true">{lane.number}</i>
        {lane.slots.map((slot, index) => {
          const optionId = selections.find(value => value.startsWith(`${slot.id}::`))?.split('::')[1];
          const option = decision.options.find(item => item.id === optionId);
          const kind = cardKind(slot.id);
          const wrong = slot.id === wrongSlot;
          return <React.Fragment key={slot.id}>
            {index > 0 && <i className="lane-link" aria-hidden="true"/>}
            <div className="answer-slot-wrap" data-wrong={wrong || undefined}>
              <button type="button" onClick={event=>selectPocket(event,slot.id)} aria-pressed={activeSlot===slot.id} disabled={confirmed}
                aria-label={`${kind ? slot.label : `ช่อง ${String(lane.number).padStart(2, '0')} ${slot.label}`}: ${option?.label ?? 'ว่าง'}${wrong ? ' · ลองแก้ช่องนี้' : ''}`}
                className={`answer-slot ${option ? 'filled' : ''} ${confirmed ? 'locked' : ''}`} data-answer-slot={slot.id} data-answer-category={kind}
                data-waiting={slot.id===waiting || undefined}
                data-drop-preview={slot.id===hoverPocket && !confirmed ? option ? 'replace' : 'place' : undefined}>
                {!kind && <span className="lane-problem">{slot.label}</span>}
                {option ? <b className="placed-slip" key={option.id}><CareArt id={option.id}/>{option.label}</b>
                  : <small className="slot-empty"><Plus size={16} strokeWidth={3.4} aria-hidden="true"/><span>{kind ? <>{kindNames[kind]}<wbr/><em className="slot-order">ลำดับที่ {lane.number}</em></> : 'วางการ์ดที่นี่'}</span></small>}
                {wrong && <em className="slot-retry">ลองแก้ช่องนี้</em>}
              </button>
              {option && !confirmed && <button type="button" className="answer-remove" onClick={event=>removeFromPocket(event,slot.id)} aria-label={`นำบัตรออกจาก ${slot.label}`}><X size={16} strokeWidth={3}/></button>}
            </div>
          </React.Fragment>;
        })}
      </div>)}</div>
      {!confirmed && <div className="tray-head">
        {pairs ? <div className="tray-tabs" role="group" aria-label="ไปยังบัตร">{(['diagnosis', 'evidence'] as const).map(kind =>
          <button type="button" key={kind} data-kind={kind} data-shown={trayKind===kind || undefined} onClick={() => bringCards(board.current, decision.options.filter(option => cardKind(option.id)===kind).map(option => option.id), false, true)}>{kindNames[kind]}</button>)}</div>
          : <b className="board-prompt">{prompt}</b>}
        <button type="button" className="tray-next" aria-label="เลื่อนบัตรถัดไป" onClick={() => nextCards(board.current)}><ChevronRight size={20} strokeWidth={3} aria-hidden="true"/></button>
      </div>}
      {!confirmed && <div className="answer-options" onKeyDown={event=>focusPlayGrid(event,'.answer-card')} onScroll={event => { if (pairs) setTrayKind(shownKind(event.currentTarget)); }}>{decision.options.map(option => {
        const places = selections.filter(entry => entry.endsWith(`::${option.id}`)).map(entry => entry.split('::')[0]);
        const kind = cardKind(option.id);
        return <button key={option.id} type="button" className={`answer-card ${places.length ? 'assigned' : ''}`} title={option.detail} data-answer-option={option.id} data-answer-category={kind}
          data-off-kind={(kind && waitingKind && activeSlot && kind !== waitingKind) || undefined}
          onPointerDown={event => onStartDrag(option.id, event)} onPointerMove={trackCard} onPointerUp={stopScroll} onPointerCancel={stopScroll}
          onLostPointerCapture={stopScroll} onClick={event => chooseCard(option.id, event)}>
          <CardFace decision={decision} option={option}/>
          <span className="answer-category">{kind ? kindNames[kind] : option.detail}</span>
          <b>{option.label}</b>
          {places.length > 0 && <em className="placement-receipt">{pairs ? 'ลำดับ' : 'ข้อ'} {places.map(id => <i key={id} title={nameOf(id)}>{laneOf(id)}</i>)}</em>}
        </button>;
      })}</div>}
      <small className="drag-help" role="status">{hoverPocket && !confirmed ? `ปล่อยเพื่อ${filled(hoverPocket) ? 'แทนที่บัตรใน' : 'วางบัตรลง'}ช่อง ${nameOf(hoverPocket)}`
        : activeSlot && !confirmed ? `เลือกช่อง ${nameOf(activeSlot)} · เลือกบัตร หรือกด Esc เพื่อยกเลิก`
        : 'ลากบัตรไปวาง หรือแตะช่องแล้วแตะบัตร · คีย์บอร์ด: ลูกศรเลื่อนรายการ Enter เลือก'}</small>
    </div>;
  }

  // The emergency board: cards with words alone, on numbered medals.
  const hasOrder = Boolean(decision.rows?.length || activity?.fields?.length);
  const toChoose = activity?.fields?.some(field => !responses[field.id]);
  const answerOrder = (id: string, value: string) => {
    onSetResponse(id, value);
    if (!orderOpen || !value) return;
    orderToggle.current?.focus();
    setOrderOpen(false);
  };
  return <div ref={board} onKeyDown={cancelPocket} className={`matching-board ${decision.expected.length ? '' : 'unjudged'} ${hasOrder ? 'has-order' : ''} ${pockets.length >= 6 ? 'has-multi-slots' : ''}`}>
    {hasOrder && <button ref={orderToggle} type="button" className="order-toggle" aria-expanded={orderOpen} aria-controls="emergency-order" data-to-choose={toChoose || undefined} onClick={() => setOrderOpen(!orderOpen)}>
      <OrderTicketArt/><span>Doctor Order</span><em>{orderOpen ? 'ปิด' : !activity?.fields?.length ? 'อ่าน' : toChoose ? 'เลือกยา' : 'เลือกยาแล้ว'}</em></button>}
    {hasOrder && <section id="emergency-order" className="decision-order" data-open={orderOpen || undefined} aria-label="คำสั่งแพทย์ช่วงฉุกเฉิน"><OrderTicketArt/><dl>{decision.rows?.map(row => <div key={row.label}><dt>{row.label}</dt><dd>{row.value}</dd></div>)}</dl>{activity && <ActivityFields activity={activity} responses={responses} confirmed={confirmed} onSetResponse={answerOrder}/>}</section>}
    <div className="panel-title">จัดการ์ดข้อความลงกรอบ
      {undoButton}
      <span role="status">{selections.length}/{decision.slots.length}</span></div>
    <div className="answer-slots" onKeyDown={event=>focusPlayGrid(event,'.answer-slot')}>{pockets.map(slot => {
      const optionId = selections.find(value => value.startsWith(`${slot.id}::`))?.split('::')[1];
      const option = decision.options.find(item => item.id === optionId);

      return <div className="answer-slot-wrap" key={slot.id} data-wrong={slot.id===wrongSlot || undefined}><button type="button" onClick={event=>selectPocket(event,slot.id)} aria-pressed={activeSlot===slot.id} aria-label={`${numberedResponse ? slot.label : `ช่อง ${slot.number} ${slot.label}`}: ${option?.label ?? "ว่าง"}${slot.id===wrongSlot ? " · ลองแก้ช่องนี้" : ""}`} disabled={confirmed} className={`answer-slot ${option ? 'filled' : ''} ${confirmed ? 'locked' : ''}`} data-answer-slot={slot.id}
          data-drop-preview={slot.id===hoverPocket && !confirmed ? option ? 'replace' : 'place' : undefined}>
        <span>{!numberedResponse && <i className="slot-number">{slot.number}</i>}{numberedResponse ? <>ลำดับที่ <i className="slot-medal">{slot.order}</i></> : slot.label}{slot.id===wrongSlot && <em className="slot-retry">ลองแก้ช่องนี้</em>}</span>
        {option ? <b className="placed-slip" key={option.id}>{option.label}</b> : <small>วางการ์ดที่นี่</small>}
      </button>{option && !confirmed && <button type="button" className="answer-remove" onClick={event=>removeFromPocket(event,slot.id)} aria-label={`นำบัตรออกจาก ${slot.label}`}><X size={16}/></button>}</div>;
    })}</div>
    <div className="answer-options" onKeyDown={event=>focusPlayGrid(event,'.answer-card')}>{decision.options.map(option => {
      const destinations = pockets.filter(slot => selections.includes(`${slot.id}::${option.id}`));
      return <button key={option.id} className={`answer-card ${destinations.length ? 'assigned' : ''}`} title={option.detail} data-answer-option={option.id} onPointerDown={event => onStartDrag(option.id, event)}
        onPointerMove={trackCard} onPointerUp={stopScroll} onPointerCancel={stopScroll}
        onLostPointerCapture={stopScroll} onClick={event => chooseCard(option.id, event)} disabled={confirmed}>
        <span className="answer-card-copy">
          <b>{option.label}</b>
          {destinations.length > 0 ? (
            <em className="monitor-placement-receipt">
              ช่อง {destinations.map(slot => slot.number).join(', ')}
            </em>
          ) : <small>{option.detail}</small>}
        </span>
      </button>;
    })}</div>
    <small className="drag-help" role="status">{hoverPocket && !confirmed ?
      `ปล่อยเพื่อ${selections.some(entry=>entry.startsWith(hoverPocket+'::')) ? 'แทนที่บัตรใน' : 'วางบัตรลง'}ช่อง ${pockets.find(slot=>slot.id===hoverPocket)?.number}` :
      activeSlot && !confirmed ?
      `เลือกช่อง ${pockets.find(slot=>slot.id===activeSlot)?.number} · เลือกบัตร หรือกด Esc เพื่อยกเลิก` :
      'เลื่อนรายการเพื่อดูทั้งหมด · ลากบัตรหรือแตะช่องแล้วแตะบัตร · ใช้ลูกศรเลื่อนและ Enter เลือก'}</small>
  </div>;
}
