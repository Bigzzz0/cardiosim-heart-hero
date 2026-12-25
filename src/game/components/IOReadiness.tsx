import React from 'react';
import type { ActivityConfig } from '../types';
import { draftFields } from './draftFields';
import './io-readiness.css';

type Gap = { summary: string; description: string; selector: string; index?: number };

export function ioGaps(
  activity: ActivityConfig,
  placements: Readonly<Record<string, string>>,
  responses: Readonly<Record<string, string>>,
  needsTrend: boolean,
): Gap[] {
  if (activity.dataStatus === 'missing' && activity.allowMissingDataAcknowledgement) {
    return responses['missing-data-ack'] === 'recorded' ? [] : [{
      summary: 'รับทราบข้อมูลที่ขาด', description: 'รับทราบข้อมูลที่ขาด', selector: '.missing-data-ack',
    }];
  }

  // Describe what is missing, never whether the current draft is correct.
  // The engine remains the only authority on whether Confirm is available.
  const gaps: Gap[] = [];
  const items = (activity.items ?? []).filter(item => placements[item.id] === undefined);
  if (items.length) gaps.push({
    summary: `จัด ${items.length} รายการ`,
    description: `จัดรายการสารน้ำอีก ${items.length} รายการ`,
    selector: `[data-activity-item="${CSS.escape(items[0].id)}"]`,
  });
  const fields = draftFields(activity.fields, responses);
  if (fields.next >= 0) {
    const missing = fields.total - fields.count;
    const field = activity.fields![fields.next];
    const single = missing === 1;
    gaps.push({
      summary: single ? field.label.replace(/\s*·\s*mL$/i, '') : `กรอก ${missing} ช่อง`,
      description: single ? `กรอก ${field.label}${field.assessmentMode === 'record-only' ? ' (ต้องกรอก แต่ไม่คิดคะแนน)' : ''}` : `กรอกยอดสารน้ำอีก ${missing} ช่อง`,
      selector: '.io-calculation-panel .activity-fields-grid :is(input,select)',
      index: fields.next,
    });
  }
  if (needsTrend) gaps.push({
    summary: 'แนวโน้ม', description: 'เลือกแนวโน้มสมดุลสารน้ำ', selector: '.balance-options button:enabled',
  });
  const careMissing = activity.careKey ? 4 - (responses.care?.length ?? 0) : 0;
  if (careMissing > 0) gaps.push({
    summary: `ดูแล ${careMissing} ข้อ`, description: `เลือกการดูแลอีก ${careMissing} ข้อ`,
    selector: '.io-care button:enabled[aria-pressed="false"]',
  });
  return gaps;
}

export function IOReadiness({ gaps, descriptionId }: { gaps: Gap[]; descriptionId: string }) {
  const goToGap = (event: React.MouseEvent<HTMLButtonElement>) => {
    const first = gaps[0];
    const targets = event.currentTarget.closest('.mode-io-board')?.querySelectorAll<HTMLElement>(first.selector);
    const target = targets?.[first.index ?? 0];
    if (!target) return;
    // Show the total's label and any practice-only note, not just the input.
    // The care choices open from their heading, so as many as fit are in view.
    const care = target.closest('[data-io-stage="care"]');
    (care ?? target.closest('.activity-field') ?? target).scrollIntoView({ block: care ? 'start' : 'nearest', inline: 'nearest' });
    target.focus({ preventScroll: true });
  };
  return <>
    <span className="bedside-sr" id={descriptionId} role="status" aria-atomic="true">
      ยังต้องทำ: {gaps.map(gap => gap.description).join(' · ')}
    </span>
    <button type="button" className="io-readiness" aria-label="ไปส่วนแรกที่ขาด" aria-describedby={descriptionId} onClick={goToGap}>
      <span><i>ยังขาด: </i>{gaps[0].summary}</span>
      <strong>ไปทำต่อ <span aria-hidden="true">➜</span></strong>
    </button>
  </>;
}
