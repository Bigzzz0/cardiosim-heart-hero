import React, { useEffect, useRef } from 'react';
import { Check, Droplets, Minus, Plus, Syringe } from 'lucide-react';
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
        <svg className="ampoule-svg-art" viewBox="0 0 64 96" aria-hidden="true">
          <path d="M25,10 L39,10 L36,24 L48,36 L48,80 Q48,88 40,88 L24,88 Q16,88 16,80 L16,36 L28,24 Z" fill="#eff8fe" stroke="#3c5b6e" strokeWidth="2.8" strokeLinejoin="round" />
          <path d="M18,52 Q32,48 46,52 L46,80 Q46,86 40,86 L24,86 Q18,86 18,80 Z" fill="#9fd9f6" />
          <rect x="24" y="25" width="16" height="4" rx="2" fill="#3b82f6" opacity="0.65" />
          <rect x="20" y="54" width="24" height="22" rx="4" fill="#ffffff" stroke="#7fb3d0" strokeWidth="1.5" />
          <text x="32" y="68" textAnchor="middle" fill="#1e5372" fontSize="8" fontWeight="800">AMP</text>
        </svg>
        <small>{placed ? 'ต่อเข็มแล้ว' : 'แอมพูลยา'}</small>
      </button>
      {!placed ? <button type="button" className="syringe-tool-token" onPointerDown={event => onStartDrag(stepId, event)} onClick={() => onPlaceTool(stepId, interaction.targetId)} disabled={confirmed} aria-label="ลาก syringe ไปแตะ ampoule หรือแตะเพื่อวาง">
        <svg className="supplied-syringe-token" viewBox="0 0 120 44" aria-hidden="true">
          <line x1="6" y1="22" x2="28" y2="22" stroke="#64748b" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M28,17 L36,15 L36,29 L28,27 Z" fill="#7dd3fc" stroke="#3c4b52" strokeWidth="1.8" />
          <rect x="36" y="12" width="48" height="20" rx="3" fill="#f8fcff" stroke="#3c4b52" strokeWidth="2.2" />
          <rect x="44" y="15" width="12" height="14" fill="#bae6fd" />
          <line x1="84" y1="22" x2="108" y2="22" stroke="#64748b" strokeWidth="4" strokeLinecap="round" />
          <rect x="108" y="11" width="5" height="22" rx="2" fill="#94a3b8" stroke="#3c4b52" strokeWidth="1.8" />
        </svg>
        <b>{equipmentLabel}</b><small>กดค้างลากไปแตะแอมพูล</small>
      </button> : <div className="syringe-instrument" aria-label="กระบอกฉีดยาสำหรับดึงยา">
        <svg className="syringe-body-art horizontal-syringe-svg" viewBox="0 0 420 100" preserveAspectRatio="none" aria-hidden="true">
          <line x1="2" y1="50" x2="48" y2="50" stroke="#475569" strokeWidth="3" strokeLinecap="round" />
          <path d="M48,43 L62,39 L62,61 L48,57 Z" fill="#7dd3fc" stroke="#3c4b52" strokeWidth="2.4" strokeLinejoin="round" />
          <g style={{ transform: `translateX(${(ratio * 198).toFixed(1)}px)` }}>
            <rect x="64" y="45" width="136" height="10" rx="2" fill="#cbd5e1" stroke="#475569" strokeWidth="1.8" />
            <rect x="200" y="28" width="10" height="44" rx="4" fill="#94a3b8" stroke="#3c4b52" strokeWidth="2.2" />
          </g>
          <rect x="62" y="28" width="212" height="44" rx="5" fill="rgba(248, 252, 255, 0.85)" stroke="#3c4b52" strokeWidth="2.6" />
          <rect x="64" y="31" width={Math.max(0, ratio * 200)} height="38" rx="3" fill="#67bdf0" opacity="0.82" />
          <rect x={64 + ratio * 198 - 8} y="30" width="9" height="40" rx="2" fill="#334155" />
          <rect x="272" y="18" width="10" height="64" rx="4" fill="#e2e8f0" stroke="#3c4b52" strokeWidth="2.4" />
          {[0, 1, 2, 3, 4, 5].map(mark => (
            <line key={mark} x1={64 + (mark / 5) * 200} y1="29" x2={64 + (mark / 5) * 200} y2={mark % 1 === 0 ? 41 : 36} stroke="#334155" strokeWidth="1.8" />
          ))}
        </svg>
        <div className="syringe-volume-track" data-syringe-track="true">
        <div className="syringe-liquid-volume" style={{width:`${ratio*100}%`}} aria-hidden="true"/>
        <div className="syringe-scale" aria-hidden="true">{ticks.map(tick=><span key={tick} style={{left:`${tick/interaction.scaleMax*100}%`}}>{Number.isInteger(tick)?tick:''}</span>)}</div>
        <button type="button" role="slider" className="syringe-direct-grip" data-syringe-plunger="true" aria-label="ปรับปริมาณยาใน syringe" aria-valuemin={0} aria-valuemax={interaction.scaleMax} aria-valuenow={amount} aria-valuetext={`${amount.toFixed(1)} ${interaction.unit}`} style={{left:`${ratio*100}%`}} onPointerDown={beginPull} onPointerMove={movePull} onPointerUp={event=>endPull(event)} onPointerCancel={event=>endPull(event,true)} onLostPointerCapture={()=>{pull.current=null;}} onKeyDown={event=>{const delta=event.key==='ArrowRight'||event.key==='ArrowUp' ? .1 : event.key==='ArrowLeft'||event.key==='ArrowDown'?-.1:0;if(delta){event.preventDefault();adjust(amount+delta);}else if(event.key==='Home'||event.key==='End'){event.preventDefault();adjust(event.key==='Home'?0:interaction.scaleMax);}}} disabled={confirmed}><span className="grip-dots" aria-hidden="true">⠿</span></button>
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
