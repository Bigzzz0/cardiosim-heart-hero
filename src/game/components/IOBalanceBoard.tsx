import React from 'react';
import { Droplets } from 'lucide-react';
import type { ActivityConfig, ActivityItem, Decision } from '../types';
import { ActivityFields } from './ActivityFields';
import { MissingDataCard } from './MissingDataCard';

import { FluidArt } from './FluidArt';
import './io-collection.css';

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
  onSelectItem: (id: string) => void;
  onPlaceItem: (id: string, zoneId: string) => void;
}

export function IOBalanceBoard({ activity, decision, decisions, placements, selectedItemId, responses, confirmed, onSetResponse, onChoose, onAcknowledgeMissing, onStartItemDrag, onSelectItem, onPlaceItem }: IOBalanceBoardProps) {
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
  return <section className="activity-card io-balance-board">
    <div className="activity-head"><span>{activity.eyebrow}</span><b>{activity.title}</b></div>
    {activity.notice && <div className="activity-notice">{activity.notice}</div>}
    <div className="io-source-tray" aria-label="รายการจากบันทึกเวร">
      <b className="io-module-title">รายการที่พบ
        {!!activity.items?.length && <span className="io-placement-count" role="status">วางแล้ว {placedCount}/{activity.items.length}</span>}
      </b>
      <div className="io-item-list">{activity.items?.map(item => {
        const placed = placements[item.id] !== undefined;
        return <button key={item.id} type="button" data-activity-item={item.id} className={`io-item-token ${selectedItemId === item.id ? 'selected' : ''} ${placed ? 'placed' : ''}`} onPointerDown={event => onStartItemDrag(item.id,event)} onClick={() => onSelectItem(item.id)} disabled={confirmed} aria-label={`ลาก ${item.label} ไปยัง Intake หรือ Output`}>
          <FluidArt className="io-token-art" kind={fluidKind(item)} /><b>{item.label}</b>{placed && <small>วางแล้ว</small>}<span>⠿</span>
        </button>;
      })}</div>
      <small>ลากรายการไปยังช่อง Intake หรือ Output · แตะเลือกแล้วแตะช่องได้</small>
    </div>
    <div className="io-zones">{activity.zones?.map(zone => {
      const zoneItems = activity.items?.filter(item => placements[item.id] === zone.id) ?? [];
      return <button key={zone.id} type="button" data-activity-zone={zone.id} className={`io-zone ${zoneItems.length ? 'has-items' : ''}`} onClick={() => selectedItemId && onPlaceItem(selectedItemId,zone.id)} disabled={confirmed}>
        <span className="ward-glass" aria-hidden="true">
          <i style={{height:((zone.id==='intake'?intake:output)/capacity)*100+'%'}}/>
        </span>
        <span className="io-zone-heading"><b>{zone.label}</b></span>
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
    <div className="io-calculation-panel">
      <b className="io-module-title">รวมและคำนวณจากข้อมูลใน Case</b>
      <ActivityFields activity={activity} responses={responses} confirmed={confirmed} onSetResponse={onSetResponse}/>
      {decision && <div className="balance-options">{decision.options.map(option => <button key={option.id} className={decisions.includes(option.id) ? 'chosen' : ''} onClick={() => onChoose(option.id)} disabled={confirmed}>
        <Droplets size={16}/><b>{option.label}</b><small>{option.detail}</small>
      </button>)}</div>}
      {activity.careChoices && <fieldset className="io-care">
        <legend>เลือกการดูแลให้ครบ 4 ข้อ · {responses.care?.length ?? 0}/4</legend>
        {activity.careChoices.map((label,index) => {
          const key = String(index+1);
          const selected = responses.care ?? '';
          const active = selected.includes(key);
          return <button key={key} type="button" aria-pressed={active} disabled={confirmed || (!active && selected.length===4)}
            onClick={() => onSetResponse('care',active ? selected.replace(key,'') : (selected+key).split('').sort().join(''))}>
            {active ? '✓ ' : ''}{label}
          </button>;
        })}
      </fieldset>}
    </div>
  </section>;
}
