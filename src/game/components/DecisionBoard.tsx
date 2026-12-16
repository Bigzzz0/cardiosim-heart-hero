import { VnNurseCoach } from './VnNurseCoach';
import { CareArt } from './CareArt';
import React,{useState} from 'react';
import { Check, X } from 'lucide-react';
import { ASSETS } from '../../constants/assets';
import type { ActivityConfig, Decision } from '../types';
import { decisionIcons } from './gameIcons';
import { ActivityFields } from './ActivityFields';
import './diagnosis-placement.css';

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
  activity?: ActivityConfig;
  responses: Readonly<Record<string,string>>;
  onSetResponse: (id:string,value:string)=>void;
  onStartDrag: (optionId: string, event: React.PointerEvent<HTMLButtonElement>) => void;
  onClickAnswer: (optionId: string) => void;
  onChoose: (optionId: string) => void;
  onRemoveSlot: (slotId: string) => void;
  onAssignSlot: (slotId:string,optionId:string)=>void;
};

export function DecisionBoard({ decision, selections, confirmed, activity, responses, onSetResponse, onStartDrag, onClickAnswer, onChoose, onAssignSlot, onRemoveSlot }: DecisionBoardProps) {
  const [activeSlot,setActiveSlot]=useState<string|null>(null);
  if (!decision.slots) {
    return <div className="decision-list">{decision.options.map(option => {
      const selected = selections.includes(option.id);
      const Icon = option.icon ? decisionIcons[option.icon] : Check;
      return <button key={option.id} className={`decision-option ${selected ? 'chosen' : ''}`} onClick={() => onChoose(option.id)} disabled={confirmed}>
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
  const pockets = decision.slots.map((slot, index) => ({ ...slot, number: String(index + 1).padStart(2, '0') }));
  return <div className={`matching-board ${decision.rows?.length || activity?.fields?.length ? 'has-order' : ''} ${multiSlots ? 'has-multi-slots' : ''}`}>
    {Boolean(decision.rows?.length || activity?.fields?.length) && <section className="decision-order" aria-label="คำสั่งแพทย์ช่วงฉุกเฉิน"><dl>{decision.rows?.map(row => <div key={row.label}><dt>{row.label}</dt><dd>{row.value}</dd></div>)}</dl>{activity && <ActivityFields activity={activity} responses={responses} confirmed={confirmed} onSetResponse={onSetResponse}/>}</section>}
    <div className="panel-title">{confirmed && !textOnly && <b className="file-stamp">✓ บันทึกแล้ว</b>}{textOnly ? 'จัดการ์ดข้อความลงกรอบ' : 'จัดบัตรลงแฟ้ม'} <span>{selections.length}/{decision.slots.length}</span></div>
    <div className="answer-slots">{pockets.map(slot => {
      const optionId = selections.find(value => value.startsWith(`${slot.id}::`))?.split('::')[1];
      const option = decision.options.find(item => item.id === optionId);

      return <div className="answer-slot-wrap" key={slot.id}><button type="button" onClick={()=>setActiveSlot(slot.id)} aria-pressed={activeSlot===slot.id} aria-label={bedside ? `ช่อง ${slot.number} ${slot.label}: ${option?.label ?? "ว่าง"}` : `เลือกช่อง ${slot.label} เพื่อแก้คำตอบ`} disabled={confirmed} className={`answer-slot ${option ? 'filled' : ''} ${confirmed ? 'locked' : ''}`} data-answer-slot={slot.id}>
        <span><i className="slot-number">{slot.number}</i>{slot.label}</span>
        {option ? <b className="placed-slip" key={option.id}>{!textOnly && <CareArt id={option.id}/>}{option.label}</b> : <small>{textOnly ? 'วางการ์ดที่นี่' : '＋ วางบัตรที่นี่'}</small>}
      </button>{option && !confirmed && <button type="button" className="answer-remove" onClick={()=>onRemoveSlot(slot.id)} aria-label={`นำบัตรออกจาก ${slot.label}`}><X size={16}/></button>}</div>;
    })}</div>
    <div className="answer-options">{decision.options.map(option => {

      const propImg = !textOnly && option.icon ? decisionPropArt[option.icon] : undefined;
      const destinations = pockets.filter(slot => selections.includes(`${slot.id}::${option.id}`));
      return <button key={option.id} className={`answer-card ${destinations.length ? 'assigned' : ''}`} title={option.detail} data-answer-option={option.id} onPointerDown={event => onStartDrag(option.id, event)} onClick={() => {if(activeSlot&&decision.slots?.some(slot=>slot.id===activeSlot)){onAssignSlot(activeSlot,option.id);setActiveSlot(null);}else onClickAnswer(option.id);}} disabled={confirmed}>
        {!textOnly && (propImg ? <span className="answer-prop-badge" aria-hidden="true"><img src={propImg} alt="" draggable={false}/></span> : <CareArt id={option.id}/>)}
        <span className="answer-card-copy">
          <b>{option.label}</b>
          {bedside && destinations.length > 0 ? (
            <em className="placement-receipt">
              อยู่ช่อง {destinations.map(slot => <i key={slot.id} title={slot.label}>{slot.number}</i>)}
            </em>
          ) : (
            <>
              <small>{destinations.length ? `วางแล้ว · ${destinations.map(slot => slot.label).join(' / ')}` : option.detail}</small>
              {destinations.length > 0 && <em className="card-assigned-label">วางแล้ว</em>}
            </>
          )}
        </span>
        {!textOnly && <span className="drag-grip" aria-hidden="true">⠿</span>}
      </button>;
    })}</div>
    <small className="drag-help">ลากบัตร → วางลงช่อง → ยืนยัน · แตะช่องแล้วแตะบัตรได้เช่นกัน</small>
  </div>;
}
