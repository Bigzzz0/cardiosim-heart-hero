import { chestWire, electrodeArt, leadSocketArt, placedArtSize, placedElectrodeArt } from '../electrodeArt';
import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Check, ChevronRight, ClipboardList, Keyboard, Lightbulb, X } from 'lucide-react';
import type { ECGBoardLayout, ECGPreparation, ECGPreparationStep, ECGTarget, Feedback } from '../types';
import { ECGSkinPrep } from './ECGSkinPrep';
import { NurseSays } from './NurseSays';
import { leadTagOffsets } from '../ecgVisuals';
import { letterPlugAngle, letterWire, tightLabels } from '../suppliedECGLayout';
import { leadNote } from '../leadNote';
import { nearestSite } from '../chestTap';
import { CHEST_LEADS } from '../systems/ECGSystem';
import { burstFrom } from '../../course/effects';
import { EcgBand, LiveTrace } from './EcgKit';
import './ecg-keyboard-placement.css';
import {focusPlayGrid} from './playNavigation';

type ECGMobileProcedureProps = {
  preparation: ECGPreparation;
  preparationSelection: ECGPreparationStep | null;
  onSelectPreparation: (id: ECGPreparationStep) => boolean;
  onCompletePreparation: () => boolean;
  targets: readonly ECGTarget[];
  layout: ECGBoardLayout;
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
  hintPenalty: number;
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
  const ready = props.preparation.completed.length === 3;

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

  if (!ready) return <ECGSkinPrep preparation={props.preparation} selection={props.preparationSelection} targets={props.targets}
    layout={props.layout} imageSrc={props.imageSrc} feedback={props.feedback.text} onSelect={props.onSelectPreparation}
    onComplete={props.onCompletePreparation} onReady={() => requestAnimationFrame(() => {
    const inline = document.querySelector<HTMLElement>('main > .ecg-mobile-procedure');
    if (inline?.getClientRects().length) focusNextLead(inline);
    else launch.current?.focus({ preventScroll: true });
  })}/>;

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
          <p className="ecg-keyboard-tips" id={tipsId}>ใช้ลูกศรเลื่อนไปที่สายหรือจุด A ถึง J แล้วกด Enter เพื่อเลือก · Esc ยกเลิกสายที่ถือ หรือปิดแผงเมื่อไม่ได้ถือสาย</p>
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

/** A small chest puts its letters in four columns, so that two of them never touch. */
const shortBoard = '(orientation: landscape) and (max-height: 450px) and (max-width: 1119px), (orientation: portrait) and (max-width: 760px) and (max-height: 780px)';
/** The smallest phones, where only a chest as wide as the panel keeps V3 to V6 apart. */
const tightBoard = '(orientation: landscape) and (max-height: 340px) and (max-width: 1119px), (orientation: portrait) and (max-width: 760px) and (max-height: 620px)';
function useMedia(media: string) {
  const [matches, setMatches] = useState(() => window.matchMedia(media).matches);
  useEffect(() => {
    const query = window.matchMedia(media);
    const update = () => setMatches(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, [media]);
  return matches;
}

function ECGProcedureContent(props: ECGMobileProcedureProps & { keyboard?: boolean }) {
  const { keyboard = false } = props;
  const { targets, layout: { image }, imageSrc, placed, placements, validated, confirmed, onRemove, selected, feedback, canContinue, hintsVisible, hintPenalty, onDragStart, onSelect, onCancelSelection, onTarget, onHint, onChart, onConfirm } = props;
  const boardRef = useRef<HTMLDivElement>(null);
  const short = useMedia(shortBoard) && !keyboard, tight = useMedia(tightBoard) && !keyboard;
  // A finger gets a round target wider than the drawing. It stops short of the middle of the next electrode,
  // and on the smallest chest it leaves room to tap the free sites.
  const hitSize = tight ? .072 : .092;
  const labelOf = (target: ECGTarget) => tight ? tightLabels[target.id] ?? target.shortLabel : short ? target.shortLabel : target.mobileLabel;
  const wireOf = (target: ECGTarget) => {
    const [from, sag, to] = letterWire(target, labelOf(target)).map(point => `${point.x * 1000} ${point.y * 1000}`);
    return `M${from} Q${sag} ${to}`;
  };
  // Letters follow the buttons row by row, so they never repeat the tray order.
  const sites = [...targets].sort((a, b) => a.mobileLabel.y - b.mobileLabel.y || a.mobileLabel.x - b.mobileLabel.x);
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
  const token = (target: ECGTarget) => {
    const { id } = target, checked = validated.has(id), down = placed.has(id), color = target.art?.color ?? '#587d96';
    return <button key={id} type="button" data-ecg-tray-lead={id} className={`ecg-mobile-lead ${selected===id?'selected':''} ${down?'placed':''}`} style={{ '--lead': color } as React.CSSProperties} onPointerDown={event=>onDragStart(id,event)} onClick={event => selectLead(id, event)} disabled={checked} aria-pressed={selected===id} aria-label={`เลือกสาย ${id}${checked ? ' · ตรวจแล้ว' : down ? ' · วางแล้ว' : ''}`}>
      {/* A lead that is on the chest leaves its plug behind in the tray. */}
      <img src={down ? leadSocketArt(color) : electrodeArt(color)} alt="" draggable="false"/>
      <span>{id}{checked && <Check size={14} strokeWidth={4}/>}</span>
    </button>;
  };
  const groups = [{ id: 'chest', label: 'สายหน้าอก', leads: targets.filter(target => CHEST_LEADS.includes(target.id)) },
    { id: 'limb', label: 'สายแขนขา', leads: targets.filter(target => !CHEST_LEADS.includes(target.id)) }];
  const tray = <div className="ecg-mobile-tray" role="group" aria-label="ถาด ECG leads"
    onKeyDown={event=>focusPlayGrid(event,'.ecg-mobile-lead')}>{groups.map(group => <div key={group.id} className="ecg-lead-group" data-group={group.id}>
      <span className="ecg-group-name">{group.label}</span>{group.leads.map(token)}</div>)}</div>;
  const note = leadNote({ feedback, selected, placed, total: targets.length, confirmed });
  const status = <div className="lead-status">
    {selected && <button className="ecg-clear-selection" type="button" aria-label={`ยกเลิกการเลือก ${selected}`} onClick={event => { onCancelSelection(); returnFocus(event, selected); }}>ยกเลิก</button>}
    {selected&&placed.has(selected)&&!validated.has(selected)&&<button className="ecg-return-lead" type="button" onClick={event => { onRemove(selected); returnFocus(event, selected); }}>คืน {selected} เข้าถาด</button>}
    <div className={`ecg-mobile-feedback ${feedback.kind}`} data-long={note.length > 50 || undefined} role="status" aria-live="polite">{feedback.kind === 'error' ? <NurseSays short text={feedback.text}/> : note}</div></div>;
  useEffect(() => {
    if (confirmed && !keyboard) burstFrom(boardRef.current?.querySelector('.ecg-live'), 'heart', { count: 14, spread: 120, lift: 30 });
  }, [confirmed, keyboard]);
  /** A tap on the chest itself takes the nearest site, whichever site that is. */
  const tapChest = (event: React.MouseEvent<HTMLDivElement>) => {
    if (!selected || !(event.target instanceof Element) || event.target.closest('button')) return;
    const box = event.currentTarget.querySelector('img')!.getBoundingClientRect();
    const site = nearestSite(targets.filter(target => !validated.has(target.id)), image, box, { x: event.clientX, y: event.clientY });
    if (site) onTarget(site.id);
  };
  return <div ref={boardRef} data-ready={canContinue || undefined} data-holding={selected ?? undefined} className={`ecg-mobile-procedure ${hintsVisible ? 'show-hints' : ''}${keyboard ? ' ecg-keyboard-procedure' : ''}`} aria-label="ฝึกติดสาย ECG"
    onKeyDown={event => {
      if (event.key !== 'Escape' || !selected) return;
      event.preventDefault();
      event.stopPropagation();
      onCancelSelection();
      afterUpdate(board => focusNextLead(board, selected));
    }}>
    {!keyboard && <EcgBand title={confirmed ? 'คลื่นหัวใจขึ้นครบแล้ว' : 'ติดสาย ECG'} done={placed.size} total={targets.length} complete={confirmed}>
      <LiveTrace placed={placed.size} total={targets.length} running={confirmed}/></EcgBand>}
    {keyboard && <><div className="ecg-keyboard-progress" role="status">ติดสายแล้ว <b>{placed.size}/{targets.length}</b>{selected && ` · ถือสาย ${selected}`}</div>{tray}{status}</>}
    <div className="ecg-mobile-map" onClick={tapChest} style={{ aspectRatio: `${image.width} / ${image.height}` }}>
      <img src={imageSrc} alt="ผังแสดงตำแหน่ง ECG V1 ถึง V6 และ limb lead สำหรับสาธิต" draggable="false"/>
      <svg className="ecg-mobile-leaders" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">
        {targets.map(target=><path key={target.id} d={wireOf(target)} className={validated.has(target.id)?'complete':''}/>)}
      </svg>
      <svg className="ecg-connection-wires" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">
        {/* Each wire runs to its own letter button; the buttons are arranged so wires never cross. */}
        {Object.entries(placements).map(([id,targetId])=>{
          const at=targets.find(t=>t.id===targetId);
          const color=targets.find(t=>t.id===id)?.art?.color ?? '#587d96';
          if(!at)return null;
          const wire=wireOf(at);
          return <g key={id+targetId} data-wire-lead={id} data-wire-target={targetId} className={selected===id?'selected':selected?'muted':''}>
            {selected===id&&<path pathLength={1} d={wire} stroke="#fff" style={{strokeWidth: 24}}/>}
            <path pathLength={1} d={wire} stroke="#214561" style={{strokeWidth: chestWire.edge * 1000}}/>
            <path pathLength={1} d={wire} stroke={color} style={{strokeWidth: chestWire.core * 1000}}/>
          </g>;})}
      </svg>
      {Object.entries(placements).map(([id,targetId])=>{const at=targets.find(t=>t.id===targetId);const lead=targets.find(t=>t.id===id);if(!at)return null;return <button key={id+targetId} type="button" tabIndex={-1} className={`ecg-attached-lead ${validated.has(id)?'validated':''}`} data-ecg-attached={id} style={{left:`${(at.x-image.x)/image.width*100}%`,top:`${(at.y-image.y)/image.height*100}%`,width:`${hitSize*100}%`}} onPointerDown={event=>onDragStart(id,event)} onClick={event=>selectLead(id,event)} disabled={validated.has(id)} aria-label={`ย้าย ${id} ที่วางแล้ว`}>{lead?.art&&<img src={placedElectrodeArt(lead.art.color)} alt="" draggable="false" style={{width:`${placedArtSize/hitSize*100}%`,transform:`rotate(${letterPlugAngle(at,labelOf(at))}rad)`}}/>}<b style={{left:'calc(50% + '+(leadTagOffsets[targetId]?.[0] ?? 0)+'px)',top:'calc(50% + '+(leadTagOffsets[targetId]?.[1] ?? -24)+'px)'}}>{id}</b></button>;})}
      <div className="ecg-mobile-targets" role="group" aria-label="จุดวางสาย"
        onKeyDown={event=>focusPlayGrid(event,'.ecg-mobile-target',2)}>{sites.map((target,index)=>{
        const complete=validated.has(target.id);
        const parked = Object.keys(placements).find(id => placements[id] === target.id);
        const replacing=Boolean(parked && !complete && selected && parked!==selected);
        const letter=String.fromCharCode(65+index);
        const action=complete ? 'ตรวจแล้ว' : replacing ? `วางทับแล้วคืน ${parked} เข้าถาด` :
          parked && !selected ? 'เลือกสายเพื่อย้าย' : selected ? `วาง ${selected}` : 'เลือกสายก่อนวาง';
        const left=((target.x-image.x)/image.width)*100;
        const top=((target.y-image.y)/image.height)*100;
        const wire=targets.find(item => item.id === parked)?.art?.color;
        return <React.Fragment key={target.id}>
          <span className={`ecg-target-anchor ${complete?'complete':''}`} style={{left:`${left}%`,top:`${top}%`}} aria-hidden="true"/>
          <button type="button" data-mobile-ecg-target={target.id}
            data-occupied={parked} data-replacing={replacing || undefined}
            className={`ecg-mobile-target ${complete?'complete':''}`}
            style={{left:`${labelOf(target).x*100}%`,top:`${labelOf(target).y*100}%`,'--lead':wire} as React.CSSProperties}
            onClick={event => selectTarget(target.id, parked, event)}
            disabled={complete || (keyboard && !selected && !parked)}
            aria-label={`ตำแหน่ง ${letter}${parked ? ` · มีสาย ${parked}` : ""} · ${action}`}
            title={hintsVisible ? target.hint : action}>
            {complete ? <Check size={22} strokeWidth={3.6}/> : <>{letter}{parked && <small>{parked}</small>}</>}
          </button>
        </React.Fragment>;
      })}</div>
      <span className="ecg-map-note">ผังสาธิต</span>
    </div>
    {!keyboard && <>{tray}{status}</>}
    <div className="ecg-mobile-actions"><button onClick={onHint} title={hintPenalty ? `หัก ${hintPenalty} คะแนน` : undefined}><Lightbulb size={17}/> ใบ้{hintPenalty > 0 && <small className="hint-cost" aria-hidden="true">−{hintPenalty}</small>}</button>{!keyboard && <button onClick={onChart}><ClipboardList size={17}/> แฟ้ม</button>}<button className="primary" onClick={event => { onConfirm(); returnFocus(event); }} disabled={!canContinue}>{confirmed?'บันทึก ECG':'ยืนยัน ECG'} <ChevronRight size={17}/></button></div>
  </div>;
}
