import { isPhone } from '../screen';
import React, { useEffect, useRef, useState } from 'react';
import { Check, Droplets, Minus, Plus, Syringe } from 'lucide-react';
import { Ampoule, SyringeArt } from './MedicationArt';
import './syringe-grip.css';
import { AmpouleOpening } from './AmpouleOpening';
import { BUBBLES } from '../ampoule';
import { amountAtPosition, amountForKey, scaleAmount } from './volumeScale';
import type { SyringeInteraction, ActivityStepProgress } from '../types';

interface SyringeWithdrawalMinigameProps {
  stepId: string;
  equipmentLabel: string;
  interaction: SyringeInteraction;
  progress?: ActivityStepProgress;
  confirmed: boolean;
  onStartDrag: (stepId: string, event: React.PointerEvent<HTMLButtonElement>) => void;
  onPlaceTool: (stepId: string, targetId: string) => void;
  onSetAmount: (stepId: string, amount: number) => void;
  onComplete: (stepId: string) => void;
}

export function SyringeWithdrawalMinigame({ stepId, equipmentLabel, interaction, progress, confirmed, onStartDrag, onPlaceTool, onSetAmount, onComplete }: SyringeWithdrawalMinigameProps) {
  const minigameRef = useRef<HTMLDivElement>(null);
  const placed = progress?.toolPlaced ?? false;
  const amount = progress?.amount ?? 0;
  // A saved round that already reached the needle has passed the opening.
  const [opened, setOpened] = useState(placed);
  const [airLeft, setAirLeft] = useState<number | null>(null);
  const [tapped, setTapped] = useState(false);
  const barrel = useRef<HTMLButtonElement>(null);
  const focusBarrel = useRef(false);
  const focusToken = useRef(false);
  const expelling = airLeft !== null;
  const pull = useRef<{id:number;x:number;amount:number;width:number;grip:HTMLButtonElement;rollback:()=>void} | null>(null);
  const ratio = Math.min(1,amount / interaction.scaleMax);
  const adjust = (value:number) => onSetAmount(stepId,scaleAmount(value,interaction.scaleMax));
  const gripRef = useRef<HTMLButtonElement>(null);
  const focusGrip = useRef(false);
  // Placement removes the token; +/- can disable themselves at a limit.
  // On a successful confirmation this bench unmounts and the station handles focus.
  React.useLayoutEffect(() => {
    if (focusGrip.current) gripRef.current?.focus();
    focusGrip.current = false;
  });
  const place = (event: React.MouseEvent<HTMLButtonElement>) => {
    focusGrip.current = !placed && event.detail === 0;
    onPlaceTool(stepId, interaction.targetId);
  };
  const nudge = (event: React.MouseEvent<HTMLButtonElement>, delta: number) => {
    if (pull.current) return;
    const next = scaleAmount(amount + delta, interaction.scaleMax);
    focusGrip.current = event.detail === 0 && (next === 0 || next === interaction.scaleMax);
    onSetAmount(stepId, next);
  };
  const confirm = (event: React.MouseEvent<HTMLButtonElement>) => {
    if (pull.current) return;
    // The right volume still has air in it; any other goes to the engine to be corrected.
    if (Math.abs(amount - interaction.targetAmount) <= interaction.accuracyWindow) {
      focusBarrel.current = event.detail === 0;
      setAirLeft(BUBBLES.length);
      return;
    }
    focusGrip.current = event.detail === 0;
    onComplete(stepId);
  };
  const tapBarrel = () => {
    if (!airLeft) return;
    setAirLeft(airLeft - 1);
    setTapped(false);
    window.requestAnimationFrame(() => setTapped(true));
  };
  const complete = useRef(onComplete);
  complete.current = onComplete;
  useEffect(() => {
    if (airLeft !== 0) return;
    // A paused game refuses the step, so it is offered again until this bench is replaced.
    let timer = window.setTimeout(function finish() {
      complete.current(stepId);
      timer = window.setTimeout(finish, 400);
    }, 560);
    return () => window.clearTimeout(timer);
  }, [airLeft, stepId]);
  React.useLayoutEffect(() => {
    if (focusBarrel.current) barrel.current?.focus();
    if (focusToken.current && opened) minigameRef.current?.querySelector<HTMLButtonElement>('.syringe-tool-token')?.focus();
    focusBarrel.current = focusToken.current = false;
  }, [expelling, opened]);
  const tapStart=useRef<{x:number;y:number}|null>(null);
  const beginTap=(event:React.PointerEvent<HTMLDivElement>)=>{
    tapStart.current=event.target===event.currentTarget && !pull.current && event.button===0
      ? {x:event.clientX, y:event.clientY} : null;
  };
  const tapScale = (event: React.MouseEvent<HTMLDivElement>) => {
    // After Esc a grip drag can dispatch a trailing click on the rail itself.
    const start=tapStart.current;
    tapStart.current=null;
    if (confirmed || pull.current || !start || event.target!==event.currentTarget) return;
    if (Math.hypot(event.clientX-start.x,event.clientY-start.y)>8) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const next = amountAtPosition(event.clientX-bounds.left,bounds.width,interaction.scaleMax);
    if (next === null) return;
    adjust(next);
    gripRef.current?.focus({preventScroll: true});
  };
  const finishPull = React.useCallback((pointerId:number, rollback:boolean) => {
    const start = pull.current;
    if (!start || start.id !== pointerId) return;
    // Clear first: releasing capture can also dispatch lostpointercapture.
    pull.current = null;
    if (rollback) start.rollback();
    if (start.grip.hasPointerCapture(pointerId)) start.grip.releasePointerCapture(pointerId);
  }, []);
  useEffect(() => {
    const cancel = () => { if (pull.current) finishPull(pull.current.id,true); };
    window.addEventListener('blur',cancel);
    return () => window.removeEventListener('blur',cancel);
  }, [finishPull]);
  const keyAdjust = (event:React.KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'Escape' && pull.current) {
      event.preventDefault();
      event.stopPropagation();
      finishPull(pull.current.id,true);
      return;
    }
    if (confirmed || pull.current || event.metaKey || event.ctrlKey || event.altKey) return;
    const next = amountForKey(event.key,amount,interaction.scaleMax);
    if (next === null) return;
    event.preventDefault();
    adjust(next);
  };
  const beginPull = (event:React.PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 || confirmed || pull.current) return;
    event.preventDefault(); event.stopPropagation();
    const width = event.currentTarget.closest('[data-syringe-track]')?.getBoundingClientRect().width;
    if (!width) return;
    event.currentTarget.focus({preventScroll:true});
    pull.current = {id:event.pointerId, x:event.clientX, amount, width, grip:event.currentTarget, rollback:()=>adjust(amount)};
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const movePull = (event:React.PointerEvent<HTMLButtonElement>) => {
    const start = pull.current;
    if (!start || start.id !== event.pointerId) return;
    event.stopPropagation(); adjust(start.amount+(event.clientX-start.x)/start.width*interaction.scaleMax);
  };
  const ticks = Array.from({ length: Math.round(interaction.scaleMax * 2) + 1 }, (_, index) => index / 2);
  useEffect(() => {
    if (!isPhone() && window.innerHeight > 450) return;
    const element = minigameRef.current;
    if (!element) return;
    const bounds = element.getBoundingClientRect();
    if (bounds.bottom > window.innerHeight - 68 || bounds.top < 70) {
      element.scrollIntoView({ block: 'nearest', behavior: 'auto' });
    }
  }, [stepId, placed, opened, expelling]);
  useEffect(() => { if (expelling && window.innerHeight <= 450) barrel.current?.scrollIntoView({ block: 'center' }); }, [expelling]);

  return <div ref={minigameRef} className={`syringe-minigame ${placed ? 'is-placed' : ''}`} data-syringe-step={stepId}>
    <div className="syringe-game-instruction"><span className="syringe-game-icon"><Syringe size={19}/></span><span><b>{expelling ? 'ไล่ฟองอากาศ' : opened ? 'ดูดยาตาม Order' : 'เปิดแอมพูล'}</b><small>{expelling ? 'แตะกระบอกยาเพื่อดันฟองอากาศออกทางเข็ม' : opened ? 'ลาก syringe ไปแตะ ampoule แล้วปรับปริมาณตามสเกล' : 'เช็ดคอแอมพูลให้สะอาด แล้วหักส่วนบนออก'}</small></span></div>
    {!opened ? <AmpouleOpening disabled={confirmed} onOpened={keyboard => { focusToken.current = keyboard; setOpened(true); }}/> : <>
    <div className="syringe-workbench">
      <button type="button" className={`ampoule-drop-target ${placed ? 'contacted' : ''}`} data-syringe-ampoule-target={interaction.targetId} onClick={place} disabled={confirmed} aria-label="วาง syringe ที่ ampoule">
        <Ampoule className="ampoule-svg-art" open/>
        <small>{placed ? 'ต่อเข็มแล้ว' : 'แอมพูลยา'}</small>
      </button>
      {!placed ? <button type="button" className="syringe-tool-token" onPointerDown={event => onStartDrag(stepId, event)} onClick={place} disabled={confirmed} aria-label="ลาก syringe ไปแตะ ampoule หรือแตะเพื่อวาง">
        <SyringeArt className="supplied-syringe-token"/>
        <b>{equipmentLabel}</b><small>กดค้างลากไปแตะแอมพูล</small>
      </button> : <div className={`syringe-instrument ${tapped ? 'is-tapped' : ''}`} aria-label="กระบอกฉีดยาสำหรับดึงยา">
        <SyringeArt className="syringe-body-art horizontal-syringe-svg" ratio={ratio} scaleMax={interaction.scaleMax}/>
        <div className="syringe-volume-track" data-syringe-track="true" onPointerDownCapture={beginTap} onClick={tapScale}>
        <div className="syringe-liquid-volume" style={{width:`${ratio*100}%`}} aria-hidden="true"/>
        <div className="syringe-scale" aria-hidden="true">{ticks.map(tick=><span key={tick} style={{left:`${tick/interaction.scaleMax*100}%`}}>{Number.isInteger(tick)?tick:''}</span>)}</div>
        <button ref={gripRef} type="button" role="slider" className="syringe-direct-grip" data-syringe-plunger="true" aria-label="ปรับปริมาณยาใน syringe" aria-valuemin={0} aria-valuemax={interaction.scaleMax} aria-valuenow={amount} aria-valuetext={`${amount.toFixed(1)} ${interaction.unit}`} style={{left:`${ratio*100}%`}} onPointerDown={beginPull} onPointerMove={movePull} onPointerUp={event=>finishPull(event.pointerId,false)}
          onPointerCancel={event=>finishPull(event.pointerId,true)}
          onLostPointerCapture={event=>finishPull(event.pointerId,true)} onKeyDown={keyAdjust}
          aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown Home End PageUp PageDown Escape"
          title="ปุ่มลูกศรปรับทีละ 0.1 · Page Up / Page Down ปรับทีละ 1 · Esc ยกเลิกการลาก" disabled={confirmed}>
          <span className="syringe-grip-display" aria-hidden="true">
            <b>{amount.toFixed(1)}</b><small>{interaction.unit}</small>
          </span>
        </button>
        </div>
        {expelling && <button ref={barrel} type="button" className="syringe-bubbles" data-syringe-barrel onClick={tapBarrel} aria-label={`แตะกระบอกยาไล่ฟองอากาศ เหลือ ${airLeft} ฟอง`}>
          {BUBBLES.map((bubble, index) => <i key={bubble.at} data-gone={index >= (airLeft ?? 0) || undefined}
            style={{ left: `${(65 + bubble.at * ratio * 200) / 420 * 100}%`, top: `${bubble.y}%`, width: `${bubble.r * 2 / 420 * 100}%` }}/>)}
        </button>}
      </div>}
    </div>
    {placed && <div className="syringe-readout" aria-live="polite">
      <span className="syringe-volume"><Droplets size={17}/><b>{amount.toFixed(1)}</b><small>{interaction.unit}</small></span>
      <span className="syringe-volume-status">{expelling ? `เหลือฟองอากาศ ${airLeft} ฟอง` : `Order ${interaction.targetAmount.toFixed(1)} ${interaction.unit} · ยืนยันเพื่อตรวจ`}</span>
      <div className="syringe-adjust"><button type="button" aria-label="ลดปริมาณยา 0.1 mL" onClick={event => nudge(event, -0.1)} disabled={confirmed||expelling||amount<=0}><Minus size={18}/></button><span>แตะสเกล · ปุ่ม ±0.1 {interaction.unit}</span><button type="button" aria-label="เพิ่มปริมาณยา 0.1 mL" onClick={event => nudge(event, 0.1)} disabled={confirmed||expelling||amount>=interaction.scaleMax}><Plus size={18}/></button></div>
      <button type="button" className="syringe-confirm" onClick={confirm} disabled={confirmed || expelling}><Check size={16}/> ยืนยันปริมาณยา</button>
    </div>}
    </>}
  </div>;
}
