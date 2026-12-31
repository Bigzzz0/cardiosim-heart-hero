import React from 'react';
import type { ActivityConfig } from '../types';

interface ActivityFieldsProps {
  activity: ActivityConfig;
  responses: Readonly<Record<string, string>>;
  confirmed: boolean;
  onSetResponse: (id: string, value: string) => void;
  /** Fields to show as wrong, each with the words that say so. */
  marks?: Readonly<Record<string, string>>;
}

export function ActivityFields({ activity, responses, confirmed, onSetResponse, marks }: ActivityFieldsProps) {
  return <div className="activity-fields-grid">{activity.fields?.map(field => <label className="activity-field" key={field.id} data-wrong={marks?.[field.id] ? true : undefined}>
    <span>{field.label}</span>
    {field.assessmentMode === 'record-only' && <small className="field-review-note">บันทึกการฝึก · รอผู้เชี่ยวชาญยืนยันเฉลย ช่องนี้ยังไม่ตัดสินถูกผิด</small>}
    {field.type === 'select'
      ? <select aria-label={field.label} value={responses[field.id] ?? ''} onChange={event => onSetResponse(field.id, event.target.value)} disabled={confirmed}>
          <option value="">{field.placeholder}</option>
          {field.options?.map(option => <option value={option} key={option}>{option}</option>)}
        </select>
      : <input type={field.type} value={responses[field.id] ?? ''} placeholder={field.placeholder} onChange={event => onSetResponse(field.id, event.target.value)} disabled={confirmed}/>}
    {marks?.[field.id] && <small className="field-wrong">✕ {marks[field.id]}</small>}
  </label>)}</div>;
}
