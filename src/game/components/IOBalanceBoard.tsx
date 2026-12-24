import {nextWorksheetEntry,worksheetKeyHints} from './worksheetKeys';
import React from 'react';
import { Droplets, Undo2 } from 'lucide-react';
import type { ActivityConfig, ActivityItem, Decision } from '../types';
import { ActivityFields } from './ActivityFields';
import { MissingDataCard } from './MissingDataCard';

import { FluidArt } from './FluidArt';
import './io-collection.css';
import {focusPlayGrid} from './playNavigation';
import type { CaseEngine } from '../core/CaseEngine';

// The worksheet stays reusable; the game supplies its persistent calculation API.
export const IOCalculationContext = React.createContext<CaseEngine | null>(null);

// A number input may silently discard unfamiliar characters (even the minus
// sign). Accept one well-formed measurement, not whatever digits remain.
function clipboardMl(text: string) {
  const value = text.trim()
    .replace(/[๐-๙]/g, digit => String(digit.charCodeAt(0) - 0x0E50))
    .replace(/^−/, '-')
    .replace(/\s*mL$/i, '');
  if (!/^[+-]?(?:(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value)) return null;
  const canonical = value.replace(/,/g, '').replace(/^\+/, '');
  return Number.isFinite(Number(canonical)) ? canonical : null;
}

const fluidKind = (item: ActivityItem) =>
  item.visual ?? (item.id === 'iv-intake' ? 'iv' : item.id === 'urine-output' ? 'urine' : 'drink');

interface IOBalanceBoardProps {
  activity: ActivityConfig;
  decision?: Decision;
  decisions: readonly string[];
  placements: Readonly<Record<string, string>>;
  selectedItemId: string | null;
  responses: Readonly<Record<string, string>>;
  confirmed: boolean;
  onSetResponse: (id: string, value: string) => void;
  onChoose: (id: string) => void;
  onAcknowledgeMissing: () => void;
  onStartItemDrag: (id: string, event: React.PointerEvent<HTMLButtonElement>) => void;
  onSelectItem: (id: string | null) => boolean;
  onPlaceItem: (id: string, zoneId: string) => void;
}

export function IOBalanceBoard({ activity, decision, decisions, placements, selectedItemId, responses, confirmed, onSetResponse, onChoose, onAcknowledgeMissing, onStartItemDrag, onSelectItem, onPlaceItem }: IOBalanceBoardProps) {
  const engine = React.useContext(IOCalculationContext);
  const reflection = engine?.usesReflectionCalculation === true;
  const attempt = reflection ? engine?.calculationAttempt : undefined;
  const fieldsActivity: ActivityConfig = reflection ? activity : {
    ...activity, fields: activity.fields?.map(field => field.id === 'balance-total'
      ? { ...field, label: 'สมดุลสุทธิ (Intake − Output) · mL', placeholder: 'คำนวณ Intake − Output', ...(activity.calculation?.direction === 'negative' ? { assessmentMode: 'record-only' as const } : {}) } : field),
  };
  const [pasteIssue, setPasteIssue] = React.useState<string | null>(null);
  const onPasteAmount = (event: React.ClipboardEvent<HTMLDivElement>) => {
    const input = event.target;
    if (confirmed || !(input instanceof HTMLInputElement) || input.type !== 'number' || input.disabled) return;
    // ActivityFields renders one input/select per configured field, in order.
    const grid = input.closest('.activity-fields-grid');
    if (!grid) return;
    const field = activity.fields?.[Array.from(grid.querySelectorAll('input,select')).indexOf(input)];
    const text = event.clipboardData.getData('text/plain');
    if (field?.type !== 'number' || !text.trim()) return;
    const value = clipboardMl(text);
    if (value === null) {
      event.preventDefault();
      setPasteIssue(field.label);
      return;
    }
    setPasteIssue(null);
    if (value === text) return; // Preserve native selection/undo for ordinary digits.
    event.preventDefault();
    onSetResponse(field.id, value);
  };
  const care=responses.care ?? '';
  const careGroup=React.useRef<HTMLFieldSetElement>(null);
  const [careHistory,setCareHistory]=React.useState<{before:string; index:number}[]>([]);
  const updateCare=(value:string,index:number)=>{
    if(confirmed || care===value) return;
    setCareHistory(history=>[...history.slice(-11),{before:care,index}]);
    onSetResponse('care',value);
  };
  const undoCare=(event:React.MouseEvent<HTMLButtonElement>)=>{
    const edit=careHistory[careHistory.length-1];
    if(confirmed || !edit) return;
    // Keep Undo focused while more edits remain. Before the final Undo disables
    // itself, give keyboard/assistive activation back to the choice just edited.
    if(event.detail===0 && careHistory.length===1) {
      careGroup.current?.querySelectorAll('button')[edit.index]?.focus();
    }
    onSetResponse('care',edit.before);
    setCareHistory(history=>history.slice(0,-1));
  };
  const board=React.useRef<HTMLElement>(null);
  const [armed,setArmed]=React.useState(placements);
  // A successful drag may bypass onPlaceItem. Never keep a stale tap selection.
  const picked=confirmed || armed!==placements ? undefined : activity.items?.find(item=>item.id===selectedItemId);
  const selectItem=(event:React.MouseEvent<HTMLButtonElement>,id:string)=>{
    const next=picked?.id===id ? null : id;
    if(!onSelectItem(next)) return;
    setArmed(placements);
    if(next && event.detail===0) board.current?.querySelector<HTMLButtonElement>('[data-activity-zone]')?.focus();
  };
  const cancelItem=(event:React.KeyboardEvent<HTMLDivElement>)=>{
    if(event.key!=='Escape' || !picked || !onSelectItem(null)) return;
    event.preventDefault();
    event.stopPropagation();
    const tokens=Array.from(board.current?.querySelectorAll<HTMLButtonElement>('[data-activity-item]') ?? []);
    tokens.find(button=>button.dataset.activityItem===picked.id)?.focus();
  };
  const placeItem=(event:React.MouseEvent<HTMLButtonElement>,zone:string)=>{
    if(!picked) return;
    onPlaceItem(picked.id,zone);
    if(event.detail!==0) return;
    const next=Array.from(board.current?.querySelectorAll<HTMLButtonElement>('.io-item-token:not(.placed)') ?? [])
      .find(button=>button.dataset.activityItem!==picked.id);
    (next ?? board.current?.querySelector<HTMLElement>('.activity-field input, .activity-field select'))?.focus();
  };
  if (activity.dataStatus === 'missing' && activity.allowMissingDataAcknowledgement) return <MissingDataCard activity={activity} acknowledged={responses['missing-data-ack'] === 'recorded'} onAcknowledge={onAcknowledgeMissing}/>;
  const sumZoneMl = (zoneId?: string) => (activity.items ?? []).reduce((total, item) => {
    if (zoneId && placements[item.id] !== zoneId) return total;
    const match = item.label.replace(/,/g,'').match(/(\d+)\s*mL/i);
    return total + (match ? Number(match[1]) : 0);
  }, 0);
  const intake = sumZoneMl('intake'), output = sumZoneMl('output');
  // Keep a fixed scale while sorting. Adding to one glass must not drain the other.
  const capacity = Math.max(1,sumZoneMl());
  const net = intake-output;
  const placedCount = activity.items?.filter(item => placements[item.id] !== undefined).length ?? 0;
  return <section ref={board} className="activity-card io-balance-board">
    <div className="activity-head"><span>{activity.eyebrow}</span><b>{activity.title}</b></div>
    {activity.notice && <div className="activity-notice">{engine && !reflection ? 'บันทึกผลแบบเดิม · กรอก Intake − Output พร้อมเครื่องหมาย' : activity.notice}</div>}
    <div className="io-source-tray" aria-label="รายการจากบันทึกเวร" onKeyDown={cancelItem}>
      <b className="io-module-title">รายการที่พบ
        {!!activity.items?.length && <span className="io-placement-count" role="status">วางแล้ว {placedCount}/{activity.items.length}</span>}
      </b>
      <div className="io-item-list" onKeyDown={event=>focusPlayGrid(event,'.io-item-token')}>{activity.items?.map(item => {
        const placed = activity.zones?.find(zone=>zone.id===placements[item.id]);
        return <button key={item.id} type="button" data-activity-item={item.id} className={`io-item-token ${picked?.id === item.id ? 'selected' : ''} ${placed ? 'placed' : ''}`} onPointerDown={event => onStartItemDrag(item.id,event)} onClick={event=>selectItem(event,item.id)} disabled={confirmed}
          aria-pressed={picked?.id===item.id} aria-label={`${item.label} · ${placed ? 'อยู่ช่อง '+placed.label : 'ยังไม่ได้วาง'} · เลือกเพื่อจัดวาง`}>
          <FluidArt className="io-token-art" kind={fluidKind(item)} /><b>{item.label}</b>{placed && <small>{placed.label.split(' · ')[0]}</small>}<span>⠿</span>
        </button>;
      })}</div>
      <small role="status">{picked ? `เลือก ${picked.label} แล้ว · เลือกช่องที่จะวาง หรือแตะรายการซ้ำ / กด Esc เพื่อยกเลิก` : confirmed ? 'บันทึกรายการแล้ว' : 'ลากหรือแตะรายการแล้วเลือกช่อง · แตะรายการที่วางแล้วเพื่อย้ายได้'}</small>
    </div>
    <div className="io-zones" data-picking={!!picked} onKeyDown={event=>{cancelItem(event);if(!event.defaultPrevented) focusPlayGrid(event,'.io-zone');}}>{activity.zones?.map(zone => {
      const zoneItems = activity.items?.filter(item => placements[item.id] === zone.id) ?? [];
      return <button key={zone.id} type="button" data-activity-zone={zone.id} className={`io-zone ${zoneItems.length ? 'has-items' : ''}`} onClick={event=>placeItem(event,zone.id)} disabled={confirmed}>
        <span className="ward-glass" aria-hidden="true">
          <i style={{height:((zone.id==='intake'?intake:output)/capacity)*100+'%'}}/>
        </span>
        <span className="io-zone-heading"><b>{zone.label}</b></span>
        {zoneItems.length > 0 && <span className="io-compact-zone-count" aria-hidden="true">{zoneItems.length} รายการ</span>}
        {zoneItems.length ? <span className="io-zone-items">{zoneItems.map(item => (
          <i key={item.id} className="placed-slip">
            <FluidArt className="io-collected-art" kind={fluidKind(item)}/>
            <span>{item.label}</span>
          </i>
        ))}</span> : <small>วางรายการที่นี่</small>}
      </button>;
    })}</div>
    {confirmed && <section className="fluid-check" role="status">
      <b>เทียบปริมาณจากรายการที่จัด</b>
      <div className="fluid-share" aria-hidden="true"><i style={{width:intake/Math.max(1,intake+output)*100+'%'}}/></div>
      <p>เข้า {intake.toLocaleString('en-US')} − ออก {output.toLocaleString('en-US')} = {net>0?'+':''}{net.toLocaleString('en-US')} mL</p>
      {activity.fields?.some(f=>f.id==='balance-total' && f.assessmentMode==='record-only') &&
       <small>ยอดที่คำนวณจากรายการต่างจากเฉลยในเอกสาร ช่องยอดสุทธิจึงใช้ฝึกเท่านั้น</small>}
    </section>}
    <div className="io-calculation-panel" ref={worksheetKeyHints} onKeyDown={nextWorksheetEntry} onPaste={onPasteAmount}>
      <b className="io-module-title">รวมและคำนวณจากข้อมูลใน Case</b>
      <ActivityFields activity={fieldsActivity} responses={responses} confirmed={confirmed || !!attempt} onSetResponse={(id, value) => {
        setPasteIssue(null);
        onSetResponse(id, value);
      }}/>
      {pasteIssue && !confirmed && <small className="field-review-note" role="status">
        วางตัวเลขไม่ได้ในช่อง “{pasteIssue}” · ใช้ตัวเลขจำนวนเดียว พร้อมหน่วย mL ได้
      </small>}
      {decision && <div className="balance-options">{decision.options.map(option => <button key={option.id} aria-pressed={decisions.includes(option.id)} className={decisions.includes(option.id) ? 'chosen' : ''} onClick={() => onChoose(option.id)} disabled={confirmed || !!attempt}>
        <Droplets size={16}/><b>{option.label}</b><small>{option.detail}</small>
      </button>)}</div>}
      {reflection && !attempt && <button type="button" className="io-check-calculation" disabled={!engine?.calculationReady || engine.paused} onClick={() => engine?.submitCalculation()}>ตรวจผลคำนวณ</button>}
      {attempt && <section className="fluid-check" role="status">
        <b>{attempt.correct ? 'คำนวณถูกต้อง' : 'ตรวจผลคำนวณแล้ว'}</b>
        <p>คำตอบที่ส่ง: {Object.values(attempt.responses).join(' / ')} mL · {attempt.direction}</p>
        {!attempt.correct && <p>{activity.calculation?.explanation}</p>}
        <small>บันทึกคำตอบเดิมแล้ว · จัดรายการและเลือกการดูแลต่อได้</small>
      </section>}
      {activity.careChoices && <fieldset ref={careGroup} className="io-care" onKeyDown={event=>focusPlayGrid(event,'button')}>
        <legend role="status">เลือกการดูแล {care.length}/4 · {confirmed ? 'บันทึกแล้ว' : care.length===4 ? 'แตะข้อที่เลือกเพื่อเปลี่ยน' : `เหลือ ${4-care.length} ข้อ`}</legend>
        {activity.careChoices.map((label,index) => {
          const key = String(index+1);
          const active = care.includes(key);
          return <button key={key} type="button" aria-pressed={active} disabled={confirmed || (!active && care.length===4)}
            onClick={() => updateCare(active ? care.replace(key,'') : (care+key).split('').sort().join(''),index)}>
            {active ? '✓ ' : ''}{label}
          </button>;
        })}
      </fieldset>}
      {activity.careChoices && !confirmed && <button type="button" className="io-undo-care"
        disabled={!careHistory.length} onClick={undoCare}>
        <Undo2 size={16} aria-hidden="true"/> ย้อนการเลือกการดูแล
      </button>}
    </div>
  </section>;
}
