import { electrodeArt, leadSocketArt } from '../electrodeArt';
import React from 'react';
import { Check, ChevronRight, ClipboardList, Lightbulb } from 'lucide-react';
import type { ECGTarget, Feedback } from '../types';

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
  onTarget: (id: string) => void;
  onHint: () => void;
  onChart: () => void;
  onConfirm: () => void;
};

export function ECGMobileProcedure(props: ECGMobileProcedureProps) {
  const { targets, image, imageSrc, placed, placements, validated, confirmed, onRemove, selected, feedback, canContinue, hintsVisible, onDragStart, onSelect, onTarget, onHint, onChart, onConfirm } = props;
  return <div className={`ecg-mobile-procedure ${hintsVisible ? 'show-hints' : ''}`} aria-label="ECG lead placement mini-game">
    <div className="ecg-mobile-heading"><div><span className="eyebrow">PROCEDURE · ECG</span><b>ติดสาย EKG <span>{placed.size}/6</span></b></div><small>ผังสาธิต · ลากสายหรือแตะสายแล้วเลือกจุด</small></div>
    <div className="ecg-mobile-map" style={{ aspectRatio: `${image.width} / ${image.height}` }}>
      <img src={imageSrc} alt="ผังแสดงตำแหน่ง ECG V1 ถึง V6 สำหรับสาธิต" draggable="false"/>
      <svg className="ecg-mobile-leaders" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">
        {targets.map(target=>{
          const x=((target.x-image.x)/image.width)*1000;
          const y=((target.y-image.y)/image.height)*1000;
          return <line key={target.id} x1={x} y1={y} x2={target.mobileLabel.x*1000} y2={target.mobileLabel.y*1000} className={placed.has(target.id)?'complete':''}/>;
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
      {Object.entries(placements).map(([id,targetId])=>{const at=targets.find(t=>t.id===targetId);const lead=targets.find(t=>t.id===id);if(!at)return null;return <button key={id+targetId} type="button" className={`ecg-attached-lead ${validated.has(id)?'validated':''}`} data-ecg-attached={id} style={{left:`${(at.x-image.x)/image.width*100}%`,top:`${(at.y-image.y)/image.height*100}%`}} onPointerDown={event=>onDragStart(id,event)} onClick={()=>onSelect(id)} disabled={validated.has(id)} aria-label={`ย้าย ${id} ที่วางแล้ว`}>{lead?.art&&<img src={electrodeArt(lead.art.color)} alt="" draggable="false"/>}<b style={{top:targets.findIndex(t=>t.id===id)%2?'100%':'-14px'}}>{id}</b></button>;})}
      <div className="ecg-mobile-targets">{targets.map((target,index)=>{
        const complete=validated.has(target.id);
        const left=((target.x-image.x)/image.width)*100;
        const top=((target.y-image.y)/image.height)*100;
        return <React.Fragment key={target.id}>
          <span className={`ecg-target-anchor ${complete?'complete':''}`} style={{left:`${left}%`,top:`${top}%`}} aria-hidden="true"/>
          <button type="button" data-mobile-ecg-target={target.id} className={`ecg-mobile-target ${complete?'complete':''}`} style={{left:`${target.mobileLabel.x*100}%`,top:`${target.mobileLabel.y*100}%`}} onClick={()=>onTarget(target.id)} aria-label={`ตำแหน่ง ${String.fromCharCode(65+index)}${complete?' · วางแล้ว':''}`} title={hintsVisible?target.hint:'เลือกตำแหน่งนี้เพื่อวางชิ้นที่ถือ'}>{complete?<Check size={17}/>:String.fromCharCode(65+index)}</button>
        </React.Fragment>;
      })}</div>
    </div>
    <div className="ecg-mobile-tray" aria-label="ถาด ECG leads">{targets.map(target=><button key={target.id} type="button" className={`ecg-mobile-lead ${selected===target.id?'selected':''} ${placed.has(target.id)?'placed':''}`} onPointerDown={event=>onDragStart(target.id,event)} onClick={()=>onSelect(target.id)} disabled={validated.has(target.id)} aria-pressed={selected===target.id} aria-label={`กดค้างแล้วลาก ${target.id} ไปยังตำแหน่งบนผัง`}>{target.art&&<img src={electrodeArt(target.art.color)} alt="" draggable="false"/>}<span>{validated.has(target.id)&&<Check size={12}/>} {target.id}</span><small>{validated.has(target.id)?'ผ่านแล้ว':placed.has(target.id)?'วางแล้ว':'หยิบ'}</small></button>)}</div>
    <div className="lead-status">
    {selected&&placed.has(selected)&&!validated.has(selected)&&<button className="ecg-return-lead" type="button" onClick={()=>onRemove(selected)}>คืน {selected} เข้าถาด</button>}
    <div className={`ecg-mobile-feedback ${feedback.kind}`} role="status" aria-live="polite">{feedback.text}</div></div>
    <div className="ecg-mobile-actions"><button onClick={onHint}><Lightbulb size={17}/> ใบ้</button><button onClick={onChart}><ClipboardList size={17}/> แฟ้ม</button><button className="primary" onClick={onConfirm} disabled={!canContinue}>{confirmed?'บันทึก ECG':'ยืนยัน ECG'} <ChevronRight size={17}/></button></div>
  </div>;
}
