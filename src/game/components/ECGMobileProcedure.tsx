import { electrodeArt, leadSocketArt } from '../electrodeArt';
import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Check, ChevronRight, ClipboardList, Keyboard, Lightbulb, X } from 'lucide-react';
import type { ECGTarget, Feedback } from '../types';
import './ecg-keyboard-placement.css';
import {focusPlayGrid} from './playNavigation';

type ECGMobileProcedureProps = {
  targets: readonly ECGTarget[];
  image: { x: number; y: number; width: number; height: number };
  imageSrc: string;
  placed: ReadonlySet<string>;
  placements: Readonly<Record<string,string>>;
  validated: ReadonlySet<string>;
  confirmed: boolean;
  onRemove: (id:string)=>void;
  selected: string | null;
  feedback: Feedback;
  canContinue: boolean;
  hintsVisible: boolean;
  onDragStart: (id: string, event: React.PointerEvent<HTMLButtonElement>) => void;
  onSelect: (id: string) => void;
  onCancelSelection: () => void;
  onTarget: (id: string) => void;
  onHint: () => void;
  onChart: () => void;
  onConfirm: () => void;
};

export function ECGMobileProcedure(props: ECGMobileProcedureProps) {
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const launch = useRef<HTMLButtonElement>(null);
  const drawer = useRef<HTMLDialogElement>(null);
  const resumeControl = useRef<string>();
  const titleId = useId();
  const tipsId = useId();

  const dismiss = () => {
    drawer.current?.close();
    setKeyboardOpen(false);
    launch.current?.focus({ preventScroll: true });
  };

  useLayoutEffect(() => {
    if (!keyboardOpen || !drawer.current) return;
    const same = resumeControl.current && drawer.current.querySelector<HTMLButtonElement>(resumeControl.current);
    resumeControl.current = undefined;
    drawer.current.showModal();
    if (same && !same.disabled) same.focus();
    else focusNextLead(drawer.current);
  }, [keyboardOpen]);

  useEffect(() => {
    const button = launch.current;
    if (!button) return;
    const compactBoard = () => button.parentElement?.querySelector<HTMLElement>(':scope > .ecg-mobile-procedure');
    // display:none can blur the control to body before the breakpoint event arrives.
    let from: 'board' | 'launcher' | undefined;
    let control: string | undefined;
    const remember = () => {
      const active = document.activeElement;
      if (active === document.body) return;
      if (active instanceof HTMLButtonElement && active.matches(':focus-visible') && compactBoard()?.contains(active)) {
        from = 'board';
        control = active.dataset.mobileEcgTarget ? `[data-mobile-ecg-target="${CSS.escape(active.dataset.mobileEcgTarget)}"]`
          : active.dataset.ecgTrayLead ? `[data-ecg-tray-lead="${CSS.escape(active.dataset.ecgTrayLead)}"]` : undefined;
      } else {
        from = active === button && button.matches(':focus-visible') ? 'launcher' : undefined;
        if (!from) resumeControl.current = undefined;
      }
    };
    const forget = () => { from = undefined; control = undefined; resumeControl.current = undefined; };
    remember();
    document.addEventListener('focusin', remember);
    document.addEventListener('pointerdown', forget, true);
    const inline = window.matchMedia('(max-width: 760px), (orientation: landscape) and (max-height: 450px) and (max-width: 1119px)');
    const resize = () => {
      if (inline.matches && keyboardOpen) {
        dismiss();
        requestAnimationFrame(() => {
          const board = compactBoard();
          if (board?.isConnected && (document.activeElement === document.body || document.activeElement === button))
            focusNextLead(board, props.selected ?? undefined);
        });
      } else if (!keyboardOpen && !inline.matches && from === 'board') {
        resumeControl.current = control;
        button.focus({ preventScroll: true });
      } else if (!keyboardOpen && inline.matches && from === 'launcher') {
        const board = compactBoard();
        if (board) focusNextLead(board, props.selected ?? undefined);
      }
    };
    inline.addEventListener('change', resize);
    return () => {
      inline.removeEventListener('change', resize);
      document.removeEventListener('focusin', remember);
      document.removeEventListener('pointerdown', forget, true);
    };
  }, [keyboardOpen, props.selected]);

  return <>
    <button type="button" ref={launch} className="ecg-keyboard-launch" aria-haspopup="dialog"
      onClick={() => setKeyboardOpen(true)}><Keyboard size={20} aria-hidden="true"/> วางสาย ECG ด้วยแป้นพิมพ์</button>
    {keyboardOpen
      ? <dialog ref={drawer} className="ecg-keyboard-dialog" aria-labelledby={titleId} aria-describedby={tipsId}
          onCancel={event => { event.preventDefault(); dismiss(); }} onKeyDown={event => event.stopPropagation()}>
          <header>
            <div><span>ECG LEAD STATION</span><h2 id={titleId}>ติดสาย ECG ด้วยแป้นพิมพ์</h2></div>
            <button type="button" onClick={dismiss} aria-label="ปิดแผงติดสาย ECG"><X size={22} aria-hidden="true"/></button>
          </header>
          <p className="ecg-keyboard-tips" id={tipsId}>ใช้ลูกศรเลื่อนไปที่สายหรือจุด A ถึง F แล้วกด Enter เพื่อเลือก · Esc ยกเลิกสายที่ถือ หรือปิดแผงเมื่อไม่ได้ถือสาย</p>
          <ECGProcedureContent {...props} keyboard/>
        </dialog>
      : <ECGProcedureContent {...props}/>}
  </>;
}

function focusNextLead(board: HTMLElement, preferredId?: string) {
  const available = Array.from(board.querySelectorAll<HTMLButtonElement>('.ecg-mobile-lead:enabled'));
  const preferred = available.find(lead => lead.dataset.ecgTrayLead === preferredId);
  (preferred ?? available.find(lead => !lead.classList.contains('placed'))
    ?? board.querySelector<HTMLButtonElement>('.ecg-mobile-actions .primary:enabled') ?? available[0])?.focus();
}

function ECGProcedureContent(props: ECGMobileProcedureProps & { keyboard?: boolean }) {
  const { keyboard = false } = props;
  const { targets, image, imageSrc, placed, placements, validated, confirmed, onRemove, selected, feedback, canContinue, hintsVisible, onDragStart, onSelect, onCancelSelection, onTarget, onHint, onChart, onConfirm } = props;
  const boardRef = useRef<HTMLDivElement>(null);
  const afterUpdate = (focus: (board: HTMLElement) => void) => {
    const board = boardRef.current;
    const dialog = board?.closest('dialog');
    const origin = document.activeElement;
    requestAnimationFrame(() => {
      const current = document.activeElement;
      // Don't steal focus if the learner has already moved on before this update.
      if (current !== origin && current !== document.body) return;
      if (board === boardRef.current && board?.isConnected && (!dialog || dialog.open)) focus(board);
    });
  };
  const focusTarget = (id: string) => afterUpdate(board => {
    const available = Array.from(board.querySelectorAll<HTMLButtonElement>('.ecg-mobile-target:enabled'));
    (available.find(target => target.dataset.occupied === id) ?? available[0])?.focus();
  });
  const selectLead = (id: string, event: React.MouseEvent<HTMLButtonElement>) => {
    onSelect(id);
    if (event.detail === 0) focusTarget(id);
  };
  const returnFocus = (event: React.MouseEvent<HTMLButtonElement>, preferredId?: string) => {
    if (keyboard || event.detail === 0) afterUpdate(board => focusNextLead(board, preferredId));
  };
  const selectTarget = (id: string, parked: string | undefined, event: React.MouseEvent<HTMLButtonElement>) => {
    if (!selected) {
      // The enlarged letter is also a touch-friendly way to move an existing draft.
      if (parked) onSelect(parked);
      return;
    }
    onTarget(id);
    returnFocus(event);
  };
  const tray = <div className="ecg-mobile-tray" role="group" aria-label="ถาด ECG leads"
    onKeyDown={event=>focusPlayGrid(event,'.ecg-mobile-lead')}>{targets.map(target=><button key={target.id} type="button" data-ecg-tray-lead={target.id} className={`ecg-mobile-lead ${selected===target.id?'selected':''} ${placed.has(target.id)?'placed':''}`} onPointerDown={event=>onDragStart(target.id,event)} onClick={event => selectLead(target.id, event)} disabled={validated.has(target.id)} aria-pressed={selected===target.id} aria-label={`เลือกสาย ${target.id}${validated.has(target.id) ? ' · ตรวจแล้ว' : placed.has(target.id) ? ' · วางแล้ว' : ''}`}>{target.art&&<img src={electrodeArt(target.art.color)} alt="" draggable="false"/>}<span>{validated.has(target.id)&&<Check size={12}/>} {target.id}</span><small>{validated.has(target.id)?'ผ่านแล้ว':placed.has(target.id)?'วางแล้ว':'หยิบ'}</small></button>)}</div>;
  // The reviewed case text is unchanged; explain what the UI hint actually highlights.
  const feedbackText = feedback.text.replace(
    'ใช้ปุ่ม Hint เพื่อแสดงชื่อและตำแหน่งของแต่ละ lead',
    'เส้นหรือวงชี้จุดวาง ไม่บอกว่าสายไหนต้องอยู่จุดใด',
  );
  const status = <div className="lead-status">
    {selected && <button className="ecg-clear-selection" type="button" onClick={event => { onCancelSelection(); returnFocus(event, selected); }}>ยกเลิกการเลือก {selected}</button>}
    {selected&&placed.has(selected)&&!validated.has(selected)&&<button className="ecg-return-lead" type="button" onClick={event => { onRemove(selected); returnFocus(event, selected); }}>คืน {selected} เข้าถาด</button>}
    <div className={`ecg-mobile-feedback ${feedback.kind}`} role="status" aria-live="polite">{feedbackText}</div></div>;
  return <div ref={boardRef} className={`ecg-mobile-procedure ${hintsVisible ? 'show-hints' : ''}${keyboard ? ' ecg-keyboard-procedure' : ''}`} aria-label="ฝึกติดสาย ECG"
    onKeyDown={event => {
      if (event.key !== 'Escape' || !selected) return;
      event.preventDefault();
      event.stopPropagation();
      onCancelSelection();
      afterUpdate(board => focusNextLead(board, selected));
    }}>
    {!keyboard && <div className="ecg-mobile-heading"><div><span className="eyebrow">PROCEDURE · ECG</span><b>ติดสาย EKG <span>{placed.size}/{targets.length}</span></b></div><small role="status">{selected ? `ถือ ${selected} · วางทับเพื่อคืนสายเดิมเข้าถาด` : placed.size && !confirmed ? 'แตะจุดที่มีสายเพื่อย้ายหรือคืนเข้าถาด' : confirmed ? 'บันทึก ECG เพื่อไปต่อ' : 'ผังสาธิต · ลากสายหรือแตะสายแล้วเลือกจุด'}</small></div>}
    {keyboard && <><div className="ecg-keyboard-progress" role="status">ติดสายแล้ว <b>{placed.size}/{targets.length}</b>{selected && ` · ถือสาย ${selected}`}</div>{tray}{status}</>}
    <div className="ecg-mobile-map" style={{ aspectRatio: `${image.width} / ${image.height}` }}>
      <img src={imageSrc} alt="ผังแสดงตำแหน่ง ECG V1 ถึง V6 สำหรับสาธิต" draggable="false"/>
      <svg className="ecg-mobile-leaders" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">
        {targets.map(target=>{
          const x=((target.x-image.x)/image.width)*1000;
          const y=((target.y-image.y)/image.height)*1000;
          return <line key={target.id} x1={x} y1={y} x2={target.mobileLabel.x*1000} y2={target.mobileLabel.y*1000} className={validated.has(target.id)?'complete':''}/>;
        })}
      </svg>
      <svg className="ecg-connection-wires" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">
        {Object.entries(placements).map(([id,targetId])=>{const at=targets.find(t=>t.id===targetId);const lead=targets.find(t=>t.id===id);if(!at)return null;const x=(at.x-image.x)/image.width*1000,y=(at.y-image.y)/image.height*1000,end=(targets.findIndex(t=>t.id===id)+.5)/targets.length*1000;const wire = `M${x} ${y+18} C${x+45} ${y+150},${end} 860,${end} 1000`;
          return <g key={id+targetId}>
            <path pathLength={1} d={wire} stroke="#24486a" style={{strokeWidth: 12}}/>
            <path pathLength={1} d={wire} stroke={lead?.art?.color ?? '#587d96'}/>
            <path pathLength={1} d={wire} transform="translate(-1.6 0)" stroke="white" style={{strokeWidth: 2, opacity: .48}}/>
            <image className="ecg-wire-port" x={end-42} y={952} width={84} height={60} href={leadSocketArt(lead?.art?.color)}/>
          </g>;})}
      </svg>
      {Object.entries(placements).map(([id,targetId])=>{const at=targets.find(t=>t.id===targetId);const lead=targets.find(t=>t.id===id);if(!at)return null;return <button key={id+targetId} type="button" tabIndex={-1} className={`ecg-attached-lead ${validated.has(id)?'validated':''}`} data-ecg-attached={id} style={{left:`${(at.x-image.x)/image.width*100}%`,top:`${(at.y-image.y)/image.height*100}%`}} onPointerDown={event=>onDragStart(id,event)} onClick={event=>selectLead(id,event)} disabled={validated.has(id)} aria-label={`ย้าย ${id} ที่วางแล้ว`}>{lead?.art&&<img src={electrodeArt(lead.art.color)} alt="" draggable="false"/>}<b style={{top:targets.findIndex(t=>t.id===id)%2?'100%':'-14px'}}>{id}</b></button>;})}
      <div className="ecg-mobile-targets" role="group" aria-label="จุดวางสาย"
        onKeyDown={event=>focusPlayGrid(event,'.ecg-mobile-target',2)}>{targets.map((target,index)=>{
        const complete=validated.has(target.id);
        const parked = Object.keys(placements).find(id => placements[id] === target.id);
        const replacing=Boolean(parked && !complete && selected && parked!==selected);
        const letter=String.fromCharCode(65+index);
        const action=complete ? 'ตรวจแล้ว' : replacing ? `วางทับแล้วคืน ${parked} เข้าถาด` :
          parked && !selected ? 'เลือกสายเพื่อย้าย' : selected ? `วาง ${selected}` : 'เลือกสายก่อนวาง';
        const left=((target.x-image.x)/image.width)*100;
        const top=((target.y-image.y)/image.height)*100;
        return <React.Fragment key={target.id}>
          <span className={`ecg-target-anchor ${complete?'complete':''}`} style={{left:`${left}%`,top:`${top}%`}} aria-hidden="true"/>
          <button type="button" data-mobile-ecg-target={target.id}
            data-occupied={parked} data-replacing={replacing || undefined}
            className={`ecg-mobile-target ${complete?'complete':''}`}
            style={{left:`${target.mobileLabel.x*100}%`,top:`${target.mobileLabel.y*100}%`}}
            onClick={event => selectTarget(target.id, parked, event)}
            disabled={complete || (keyboard && !selected && !parked)}
            aria-label={`ตำแหน่ง ${letter}${parked ? ` · มีสาย ${parked}` : ""} · ${action}`}
            title={hintsVisible ? target.hint : action}>
            {complete ? <Check size={17}/> : <>{letter}{parked && <small>{parked}</small>}</>}
          </button>
        </React.Fragment>;
      })}</div>
    </div>
    {!keyboard && <>{tray}{status}</>}
    <div className="ecg-mobile-actions"><button onClick={onHint}><Lightbulb size={17}/> ใบ้</button>{!keyboard && <button onClick={onChart}><ClipboardList size={17}/> แฟ้ม</button>}<button className="primary" onClick={event => { onConfirm(); returnFocus(event); }} disabled={!canContinue}>{confirmed?'บันทึก ECG':'ยืนยัน ECG'} <ChevronRight size={17}/></button></div>
  </div>;
}
