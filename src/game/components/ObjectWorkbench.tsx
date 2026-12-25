import { Ampoule, SyringeArt } from './MedicationArt';

import React, { useRef, useState } from 'react';
import { Check } from 'lucide-react';
import type { ActivityConfig, ActivityStep, ActivityStepProgress, ObjectWorkbenchInteraction, VitalSigns, WorkbenchObject } from '../types';
import { WorkbenchObjectArt } from './WorkbenchObjectArt';
import { HandScrub } from './HandScrub';
import { DragGhost } from './DragGhost';
import { dragSlop } from '../dragFeel';
import { dropPiece, flyHome, heldSlot, holdPiece, movePiece, slotsMatching } from '../heldPiece';
import './workbench-play.css';

interface Props {
 step: ActivityStep;
 interaction: ObjectWorkbenchInteraction;
 activity: ActivityConfig;
 progress?: ActivityStepProgress;
 readings?: VitalSigns;
 onAction: (stepId:string,objectId:string,targetId?:string)=>void;
 onComplete: (id:string)=>void;
}

/** Pictures for objects whose case data names only a kind of equipment. */
const equipmentArt={'patient-id':'history',monitor:'monitor',aseptic:'hands'} as const;
/** Four different papers; each one looks like what it is. */
const paperArt={order:'order','missing-label':'unread-label','patient-file':'file',mar:'mar'} as const;

function ObjectGraphic({object}:{object:WorkbenchObject}) {
 if(object.icon==='order'&&!object.visual)return <WorkbenchObjectArt visual={paperArt[object.id as keyof typeof paperArt] ?? 'order'}/>;
 if(object.visual)return <WorkbenchObjectArt visual={object.visual}/>;
 if(object.icon==='ampoule')return <Ampoule/>;
 if(object.icon==='syringe')return <SyringeArt/>;
 return <WorkbenchObjectArt visual={equipmentArt[object.icon as keyof typeof equipmentArt] ?? 'recheck'}/>;
}

export function ObjectWorkbench({step,interaction,activity,progress,readings,onAction,onComplete}:Props) {
 const [selected,setSelected]=useState<string|null>(null);
 const [scrubbing,setScrubbing]=useState<string|null>(null);
 const [ghost,setGhost]=useState<{object:WorkbenchObject;over?:string}|null>(null);
 const held=useRef<{id:string;pointer:number;source:HTMLButtonElement;x:number;y:number;lifted?:boolean}|null>(null);
 const skipClick=useRef<string|null>(null);
 const benchRef=useRef<HTMLElement>(null);
 const placementTray=useRef<HTMLDivElement>(null);
 const focusAfterDrop=useRef(false);
 const actions=progress?.actions ?? {};
 const [showMissing,setShowMissing]=useState(false);
 // Track only untouched objects here. Placement validity belongs to the engine.
 const missing=interaction.objects.filter(object=>actions[object.id]===undefined);
 const reviewed=interaction.objects.length-missing.length;
 const retryId=React.useId();
 const confirm=(event:React.MouseEvent<HTMLButtonElement>)=>{
  const bench=event.currentTarget.closest('[data-workbench-step]');
  onComplete(step.id);
  if (missing.length) {
   setShowMissing(true);
   bench?.querySelector<HTMLButtonElement>('[data-workbench-object]:not(.reviewed)')?.focus();
  }
 };
 const selectedObject=interaction.objects.find(object=>object.id===selected);
 // A keyboard pickup is a two-key operation: choose, then place. Don't steal
 // focus from mouse/touch players or jump past a newly opened document.
 const activateObject=(object:WorkbenchObject,keyboard:boolean)=>{
  if(!object.targetId) {
   if(object.id==='aseptic-review' && actions[object.id]===undefined) {setSelected(null);setScrubbing(object.id);return;}
   onAction(step.id,object.id);
   return;
  }
  const pickup=selected!==object.id;
  setSelected(pickup ? object.id : null);
  if(pickup && keyboard) benchRef.current?.querySelector<HTMLButtonElement>('[data-workbench-target]')?.focus();
 };
 const useObject=(event:React.MouseEvent<HTMLButtonElement>, object:WorkbenchObject)=>{
  if(event.detail && skipClick.current===object.id){skipClick.current=null;return;}
  activateObject(object,event.detail===0);
 };
 const placeSelection=(event:React.MouseEvent<HTMLButtonElement>,targetId:string)=>{
  if(!selected) return;
  focusAfterDrop.current=event.detail===0;
  onAction(step.id,selected,targetId);
  setSelected(null);
 };
 const revealPlacement=React.useCallback(()=>{
  const tray=placementTray.current;
  const paper=tray?.closest<HTMLElement>('.in-room-activity-surface');
  // On short screens the entire tray may not fit once it holds several pieces.
  // In that case ensure the drop control itself can be reached first.
  const entry=tray && paper && tray.offsetHeight>paper.clientHeight
   ? tray.querySelector<HTMLButtonElement>('[data-workbench-target]') : tray;
  entry?.scrollIntoView({block:'nearest',inline:'nearest'});
 },[]);
 const dragging=ghost!==null;
 React.useLayoutEffect(()=>{
  if(selected && !dragging) revealPlacement();
  if(!focusAfterDrop.current) return;
  focusAfterDrop.current=false;
  benchRef.current?.querySelector<HTMLButtonElement>('[data-workbench-object]:not(.reviewed),.workbench-confirm')?.focus();
 },[selected,dragging,scrubbing,revealPlacement]);
 const returnSelection=(keyboard:boolean)=>{
  const source=benchRef.current?.querySelector<HTMLButtonElement>('.workbench-object.selected');
  setSelected(null);
  if(keyboard) source?.focus();
  else source?.scrollIntoView({block:'nearest',inline:'nearest'});
 };
 const cancelSelection=(event:React.KeyboardEvent<HTMLElement>)=>{
  if(event.key!=='Escape' || !selected) return;
  event.preventDefault();
  event.stopPropagation();
  returnSelection(true);
 };
 const releaseDrag=React.useCallback((pointer?:number)=>{
  const start=held.current;
  if (!start || (pointer!==undefined && start.pointer!==pointer)) return;
  held.current=null;
  const dropped=dropPiece();
  setGhost(null);
  if(start.source.hasPointerCapture(start.pointer)) start.source.releasePointerCapture(start.pointer);
  return {...start,dropped};
 },[]);
 const abortDrag=React.useCallback((pointer?:number)=>{
  const start=releaseDrag(pointer);
  if(!start) return;
  // Some browsers still send the pointer's click after capture is released.
  skipClick.current=start.id;
  if(start.dropped) flyHome(start.dropped.ghost,start.dropped.source);
  setSelected(null);
  return start.source;
 },[releaseDrag]);
 React.useEffect(()=>{
  const escapeDrag=(event:KeyboardEvent)=>{
   if(event.key!=='Escape') return;
   const source=abortDrag();
   if(!source) return;
   event.preventDefault();
   event.stopPropagation();
   source.focus({preventScroll:true});
  };
  const blurDrag=()=>{abortDrag();};
  // Pointer capture can be active while keyboard focus is outside the tray.
  window.addEventListener('keydown',escapeDrag,true);
  window.addEventListener('blur',blurDrag);
  return ()=>{
   window.removeEventListener('keydown',escapeDrag,true);
   window.removeEventListener('blur',blurDrag);
   if(held.current?.lifted) dropPiece();
   held.current=null;
  };
 },[abortDrag]);
 const beginDrag=(event:React.PointerEvent<HTMLButtonElement>,object:WorkbenchObject)=>{
  if(event.button!==0 || held.current || !object.targetId) return;
  event.preventDefault();
  event.currentTarget.setPointerCapture(event.pointerId);
  skipClick.current=null;
  held.current={id:object.id,pointer:event.pointerId,source:event.currentTarget,x:event.clientX,y:event.clientY};
 };
 const moveDrag=(event:React.PointerEvent<HTMLButtonElement>,object:WorkbenchObject)=>{
  const start=held.current;
  if(!start || start.pointer!==event.pointerId) return;
  if(start.lifted) movePiece(event);
  else if(Math.hypot(event.clientX-start.x,event.clientY-start.y)>dragSlop) {
   start.lifted=true;
   holdPiece({pointer:event,source:start.source,
    find:slotsMatching('[data-workbench-target]',target=>target.dataset.workbenchTarget,benchRef.current)});
  }
  else return;
  const over=heldSlot()?.key;
  if(!ghost || ghost.over!==over) setGhost({object,over});
 };
 const finishDrag=(event:React.PointerEvent<HTMLButtonElement>)=>{
  const start=held.current;
  if(!start || start.pointer!==event.pointerId) return;
  const moved=start.lifted || Math.hypot(event.clientX-start.x,event.clientY-start.y)>dragSlop;
  const dropped=releaseDrag(event.pointerId)?.dropped;
  if(!moved) {
   // A captured touch can end without a compatibility click after a drag.
   // Handle the real tap here, and consume its click if the browser emits one.
   // Mouse and keyboard continue through the native button click handler.
   if(event.pointerType==='touch') {
    skipClick.current=start.id;
    swallowTapClick();
    if(start.source.contains(document.elementFromPoint(event.clientX,event.clientY))) {
     const object=interaction.objects.find(object=>object.id===start.id);
     if(object) activateObject(object,false);
    }
   }
   return;
  }
  skipClick.current=start.id;
  const target=dropped?.slot?.key;
  if(target) onAction(step.id,start.id,target);
  else if(dropped) flyHome(dropped.ghost,dropped.source);
  // Missed the tray? Keep the piece in hand so a single tap can finish the move.
  setSelected(target ? null : start.id);
 };
 // Picking up a piece can scroll the sheet before the browser sends this tap's
 // click, which would then land on whatever moved under the finger.
 const swallowTapClick=()=>{
  const stop=(event:MouseEvent)=>{
   if(event.detail===0) return;
   event.preventDefault();
   event.stopPropagation();
   skipClick.current=null;
   done();
  };
  const done=()=>{
   window.clearTimeout(timer);
   window.removeEventListener('click',stop,true);
   window.removeEventListener('pointerdown',done,true);
  };
  const timer=window.setTimeout(done,400);
  window.addEventListener('click',stop,true);
  window.addEventListener('pointerdown',done,true);
 };
 const displayVital=(value:number|null)=>value===null?'ไม่มีข้อมูล':String(Math.round(value));
 return <section ref={benchRef} onKeyDown={cancelSelection} className={`object-workbench workbench-${interaction.kind}`} data-workbench-step={step.id}>
  <div className="workbench-caption">
   <b>{step.label}</b>
   <span className="workbench-count" role="status" aria-atomic="true">
    {missing.length ? 'ทำแล้ว' : 'ครบแล้ว'} {reviewed}/{interaction.objects.length}
    <span className="workbench-segments" aria-hidden="true">{interaction.objects.map(item=>
     <i key={item.id} data-done={actions[item.id]!==undefined}/>
    )}</span>
   </span>
  </div>
  {interaction.notice && <p className="workbench-notice">{interaction.notice}</p>}
  {scrubbing ? <HandScrub onDone={keyboard=>{
   focusAfterDrop.current=keyboard;
   onAction(step.id,scrubbing);
   setScrubbing(null);
  }}/> : <><div className="workbench-object-tray" aria-label="วัตถุสำหรับขั้นปัจจุบัน">{interaction.objects.map(object=>{
   const placed=actions[object.id]!==undefined;
   const detail=object.rowLabel?activity.rows?.find(row=>row.label===object.rowLabel)?.value ?? 'ไม่มีข้อมูล':object.detail;
   return <button type="button" key={object.id} data-workbench-object={object.id} data-workbench-movable={Boolean(object.targetId)}
    aria-describedby={showMissing && !placed ? retryId : undefined} className={`workbench-object ${placed?'reviewed':''} ${selected===object.id?'selected':''}`} aria-pressed={object.targetId ? selected===object.id : placed}
    onPointerDown={event=>beginDrag(event,object)}
    onPointerMove={event=>moveDrag(event,object)}
    onPointerUp={finishDrag} onPointerCancel={event=>abortDrag(event.pointerId)} onLostPointerCapture={event=>abortDrag(event.pointerId)}
    onClick={event=>useObject(event,object)}>
    <ObjectGraphic object={object}/>
    <b>{object.label}</b><small>{placed?'ตรวจ/จัดวางแล้ว':object.targetId?'หยิบแล้ววางที่อุปกรณ์':object.acknowledgement?'เปิดอ่านและรับทราบ':'แตะเพื่อเปิดตรวจ'}</small>
    {placed && <Check size={16} className="object-check"/>}
    {placed && detail && <span className="object-detail">{detail}</span>}
    {placed && object.icon==='monitor' && readings && <span className="object-detail">HR {displayVital(readings.hr)} · BP {displayVital(readings.bpSystolic)}/{displayVital(readings.bpDiastolic)} · RR {displayVital(readings.rr)} · SpO₂ {displayVital(readings.spo2)}</span>}
   </button>;
  })}</div>
  {interaction.targets.length>0 && <div className="workbench-target-tray" ref={placementTray}>{interaction.targets.map(target=><button type="button" key={target.id} data-workbench-target={target.id} data-drop-state={ghost?.over===target.id ? 'over' : ghost || selected ? 'ready' : undefined} className={`workbench-target ${interaction.kind==='label'?'syringe-label-target':''}`} onClick={event=>placeSelection(event,target.id)} aria-keyshortcuts={selected || ghost ? "Escape" : undefined}>
   {interaction.kind==='label'&&<SyringeArt/>}<b>{target.label}</b>
   <span>{interaction.objects.filter(object=>actions[object.id]===target.id).map(object=><i key={object.id}><ObjectGraphic object={object}/><span>{object.label}</span></i>)}</span>
   <small role="status">{ghost?.over===target.id ? 'ปล่อยเพื่อวาง · กด Esc เพื่อยกเลิก' : ghost ? 'ลากมาที่ช่อง · กด Esc เพื่อยกเลิก' : selectedObject ? `แตะเพื่อวาง ${selectedObject.label}` : 'ลากอุปกรณ์มาวาง · หรือแตะเลือกแล้วแตะช่อง'}</small>
  </button>)}
   {selectedObject && !ghost && <button type="button" className="workbench-cancel-pick"
    aria-keyshortcuts="Escape" onClick={event=>returnSelection(event.detail===0)}>
    ยกเลิกการหยิบ
   </button>}
  </div>}</>}
  {showMissing && missing.length>0 && <p className="workbench-retry" role="status" id={retryId}>
   ยังเหลือ {missing.length} รายการ · {missing.map(item=>item.label).join(' / ')}
  </p>}
  {!scrubbing && <button type="button" className="workbench-confirm" onClick={confirm}>ยืนยันขั้นตอน</button>}
  {ghost&&<DragGhost className="ghost-piece workbench-ghost"><ObjectGraphic object={ghost.object}/><b>{ghost.object.label}</b></DragGhost>}
 </section>;
}
