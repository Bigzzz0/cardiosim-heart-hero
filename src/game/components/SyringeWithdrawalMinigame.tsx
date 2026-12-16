import React, { useEffect, useRef } from 'react';
import { Check, Droplets, Minus, Plus, Syringe } from 'lucide-react';
import { Ampoule, SyringeArt } from './MedicationArt';
import './syringe-grip.css';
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
  const pull = useRef<{id:number;x:number;amount:number;width:number} | null>(null);
  const ratio = Math.min(1,amount / interaction.scaleMax);
  const adjust = (value:number) => onSetAmount(stepId,Math.round(Math.max(0,Math.min(interaction.scaleMax,value))*10)/10);
  const beginPull = (event:React.PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 || confirmed) return;
    event.preventDefault(); event.stopPropagation();
    const width = event.currentTarget.closest('[data-syringe-track]')?.getBoundingClientRect().width ?? 1;
    pull.current = {id:event.pointerId,x:event.clientX,amount,width};
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const movePull = (event:React.PointerEvent<HTMLButtonElement>) => {
    const start = pull.current;
    if (!start || start.id !== event.pointerId) return;
    event.stopPropagation(); adjust(start.amount+(event.clientX-start.x)/start.width*interaction.scaleMax);
  };
  const endPull = (event:React.PointerEvent<HTMLButtonElement>,cancel=false) => {
    const start=pull.current;if (!start || start.id!==event.pointerId) return;
    if(cancel) adjust(start.amount);
    pull.current=null;
    if(event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };
  const ticks = Array.from({ length: Math.round(interaction.scaleMax * 2) + 1 }, (_, index) => index / 2);
  useEffect(() => {
    if (window.innerWidth > 760) return;
    const element = minigameRef.current;
    if (!element) return;
    const bounds = element.getBoundingClientRect();
    if (bounds.bottom > window.innerHeight - 68 || bounds.top < 70) {
      element.scrollIntoView({ block: 'nearest', behavior: 'auto' });
    }
  }, [stepId, placed]);

  return <div ref={minigameRef} className={`syringe-minigame ${placed ? 'is-placed' : ''}`} data-syringe-step={stepId}>
    <div className="syringe-game-instruction"><span className="syringe-game-icon"><Syringe size={19}/></span><span><b>ดูดยาตาม Order</b><small>ลาก syringe ไปแตะ ampoule แล้วปรับปริมาณตามสเกล</small></span></div>
    <div className="syringe-workbench">
      <button type="button" className={`ampoule-drop-target ${placed ? 'contacted' : ''}`} data-syringe-ampoule-target={interaction.targetId} onClick={() => onPlaceTool(stepId, interaction.targetId)} disabled={confirmed} aria-label="วาง syringe ที่ ampoule">
        <Ampoule className="ampoule-svg-art"/>
        <small>{placed ? 'ต่อเข็มแล้ว' : 'แอมพูลยา'}</small>
      </button>
      {!placed ? <button type="button" className="syringe-tool-token" onPointerDown={event => onStartDrag(stepId, event)} onClick={() => onPlaceTool(stepId, interaction.targetId)} disabled={confirmed} aria-label="ลาก syringe ไปแตะ ampoule หรือแตะเพื่อวาง">
        <SyringeArt className="supplied-syringe-token"/>
        <b>{equipmentLabel}</b><small>กดค้างลากไปแตะแอมพูล</small>
      </button> : <div className="syringe-instrument" aria-label="กระบอกฉีดยาสำหรับดึงยา">
        <SyringeArt className="syringe-body-art horizontal-syringe-svg" ratio={ratio} scaleMax={interaction.scaleMax}/>
        <div className="syringe-volume-track" data-syringe-track="true">
        <div className="syringe-liquid-volume" style={{width:`${ratio*100}%`}} aria-hidden="true"/>
        <div className="syringe-scale" aria-hidden="true">{ticks.map(tick=><span key={tick} style={{left:`${tick/interaction.scaleMax*100}%`}}>{Number.isInteger(tick)?tick:''}</span>)}</div>
        <button type="button" role="slider" className="syringe-direct-grip" data-syringe-plunger="true" aria-label="ปรับปริมาณยาใน syringe" aria-valuemin={0} aria-valuemax={interaction.scaleMax} aria-valuenow={amount} aria-valuetext={`${amount.toFixed(1)} ${interaction.unit}`} style={{left:`${ratio*100}%`}} onPointerDown={beginPull} onPointerMove={movePull} onPointerUp={event=>endPull(event)} onPointerCancel={event=>endPull(event,true)} onLostPointerCapture={()=>{pull.current=null;}} onKeyDown={event=>{const delta=event.key==='ArrowRight'||event.key==='ArrowUp' ? .1 : event.key==='ArrowLeft'||event.key==='ArrowDown'?-.1:0;if(delta){event.preventDefault();adjust(amount+delta);}else if(event.key==='Home'||event.key==='End'){event.preventDefault();adjust(event.key==='Home'?0:interaction.scaleMax);}}} disabled={confirmed}>
          <span className="syringe-grip-display" aria-hidden="true">
            <b>{amount.toFixed(1)}</b><small>{interaction.unit}</small>
          </span>
        </button>
        </div>
      </div>}
    </div>
    {placed && <div className="syringe-readout" aria-live="polite">
      <span className="syringe-volume"><Droplets size={17}/><b>{amount.toFixed(1)}</b><small>{interaction.unit}</small></span>
      <span className="syringe-volume-status">{`Order ${interaction.targetAmount.toFixed(1)} ${interaction.unit} · ยืนยันเพื่อตรวจ`}</span>
      <div className="syringe-adjust"><button type="button" aria-label="ลดปริมาณยา 0.1 mL" onClick={()=>adjust(amount-.1)} disabled={confirmed||amount<=0}><Minus size={18}/></button><span>ลากตัวปรับปริมาณ · หรือใช้ปุ่ม</span><button type="button" aria-label="เพิ่มปริมาณยา 0.1 mL" onClick={()=>adjust(amount+.1)} disabled={confirmed||amount>=interaction.scaleMax}><Plus size={18}/></button></div>
      <button type="button" className="syringe-confirm" onClick={() => onComplete(stepId)} disabled={confirmed}><Check size={16}/> ยืนยันปริมาณยา</button>
    </div>}
  </div>;
}
