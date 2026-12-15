import React from 'react';
import { Droplets, MoveRight } from 'lucide-react';
import { AnimatedClinicProp } from './AnimatedClinicProp';
import type { ActivityConfig } from '../types';
import type { Decision } from '../types';
import { ActivityFields } from './ActivityFields';
import { MissingDataCard } from './MissingDataCard';

function FluidItemIcon({ id, label }: { id: string; label: string }) {
  const lower = `${id} ${label}`.toLowerCase();
  if (lower.includes('iv')) {
    return (
      <svg className="io-token-art" viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <path d="M18 4 V8" stroke="#3c4b52" strokeWidth="2" strokeLinecap="round" />
        <rect x="10" y="8" width="16" height="19" rx="5" fill="#dbf1fc" stroke="#3c4b52" strokeWidth="2" />
        <path d="M10 18 Q18 15 26 18 V22 Q26 27 21 27 H15 Q10 27 10 22 Z" fill="#82cdf0" />
        <path d="M18 27 V33" stroke="#3c4b52" strokeWidth="2" strokeLinecap="round" />
      </svg>
    );
  }
  if (lower.includes('urine') || lower.includes('output')) {
    return (
      <svg className="io-token-art" viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <path d="M11 9 H25 L23 28 Q23 30 20 30 H16 Q13 30 13 28 Z" fill="#fff7da" stroke="#3c4b52" strokeWidth="2" strokeLinejoin="round" />
        <path d="M12.5 18 H23.5 L22.5 28 H13.5 Z" fill="#f5d370" />
        <path d="M16 14 H20 M16 21 H20" stroke="#786022" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg className="io-token-art" viewBox="0 0 36 36" fill="none" aria-hidden="true">
      <path d="M21 6 L24 4" stroke="#e06f95" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M11 11 H25 L23 28 Q22 30 18 30 Q14 30 13 28 Z" fill="#eaf7ff" stroke="#3c4b52" strokeWidth="2" strokeLinejoin="round" />
      <path d="M12.5 18 Q18 16 23.5 18 L22.5 28 H13.5 Z" fill="#8fd2f2" />
      <path d="M18 18 L21 6" stroke="#e06f95" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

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
  const sumZoneMl = (zoneId: string) => (activity.items ?? []).reduce((total, item) => {
    if (placements[item.id] !== zoneId) return total;
    const match = item.label.replace(/,/g,'').match(/(\d+)\s*mL/i);
    return total + (match ? Number(match[1]) : 0);
  }, 0);
  const placedIntakeMl = sumZoneMl('intake');
  const placedOutputMl = sumZoneMl('output');
  const gaugeMax = Math.max(400, placedIntakeMl, placedOutputMl);
  return <section className="activity-card io-balance-board">
    <div className="activity-head"><span>{activity.eyebrow}</span><b>{activity.title}</b></div>
    {activity.notice && <div className="activity-notice">{activity.notice}</div>}
    <div className="io-source-tray" aria-label="รายการจากบันทึกเวร">
      <b className="io-module-title">รายการที่พบ</b>
      <div className="io-item-list">{activity.items?.map(item => {
        const placed = placements[item.id] !== undefined;
        return <button key={item.id} type="button" data-activity-item={item.id} className={`io-item-token ${selectedItemId === item.id ? 'selected' : ''} ${placed ? 'placed' : ''}`} onPointerDown={event => onStartItemDrag(item.id,event)} onClick={() => onSelectItem(item.id)} disabled={confirmed} aria-label={`ลาก ${item.label} ไปยัง Intake หรือ Output`}>
          <FluidItemIcon id={item.id} label={item.label} /><b>{item.label}</b>{placed && <small>วางแล้ว</small>}<span>⠿</span>
        </button>;
      })}</div>
      <small>ลากรายการไปยังช่อง Intake หรือ Output · แตะเลือกแล้วแตะช่องได้</small>
    </div>
    <div className="io-zones">{activity.zones?.map(zone => {
      const zoneItems = activity.items?.filter(item => placements[item.id] === zone.id) ?? [];
      return <button key={zone.id} type="button" data-activity-zone={zone.id} className={`io-zone ${zoneItems.length ? 'has-items' : ''}`} onClick={() => selectedItemId && onPlaceItem(selectedItemId,zone.id)} disabled={confirmed}>
        <span className="io-zone-heading"><b>{zone.label}</b><MoveRight size={15}/></span>
        {zoneItems.length ? <span className="io-zone-items">{zoneItems.map(item => <i key={item.id}>{item.label}</i>)}</span> : <small>วางรายการที่นี่</small>}
      </button>;
    })}</div>
    {Boolean(activity.items?.length) && (
      <div className="io-fluid-gauge" aria-label="กราฟเปรียบเทียบปริมาณสารน้ำเข้าและออก">
        <div className="io-gauge-head">
          <AnimatedClinicProp kind="lab" className="io-lab-prop" />
          <b>สมดุลสารน้ำที่จัดวางแล้ว</b>
        </div>
        <div className="io-gauge-bar">
          <span>Intake ที่จัดแล้ว <b>{placedIntakeMl} mL</b></span>
          <div className="io-gauge-track"><i className="is-intake" style={{ width: `${Math.min(100, (placedIntakeMl / gaugeMax) * 100)}%` }} /></div>
        </div>
        <div className="io-gauge-bar">
          <span>Output ที่จัดแล้ว <b>{placedOutputMl} mL</b></span>
          <div className="io-gauge-track"><i className="is-output" style={{ width: `${Math.min(100, (placedOutputMl / gaugeMax) * 100)}%` }} /></div>
        </div>
      </div>
    )}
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
