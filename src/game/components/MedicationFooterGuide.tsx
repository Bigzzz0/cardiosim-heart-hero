import React from 'react';
import type { ActivityConfig } from '../types';
import { draftFields } from './draftFields';

type MedicationDestination = {
  label: string;
  summary: string;
  description: string;
  fieldIndex?: number;
};

export function medicationDestination(
  activity: ActivityConfig, stepsDone: number, responses: Readonly<Record<string, string>>,
): MedicationDestination | undefined {
  if (activity.dataStatus === 'missing' && activity.allowMissingDataAcknowledgement) return;
  const step = activity.steps?.[stepsDone];
  if (step) return {
    label: 'ไปอุปกรณ์ขั้นปัจจุบัน',
    summary: `ขั้น ${stepsDone + 1}/${activity.steps!.length} · ${step.label}`,
    description: `ต้องทำขั้นตอนเตรียมยาปัจจุบันให้เสร็จ: ${step.label}`,
  };
  const draft = draftFields(activity.fields, responses);
  if (draft.next < 0) return;
  const first = activity.fields![draft.next];
  const remaining = draft.total - draft.count;
  return {
    label: 'ไปข้อแรกที่ยังไม่ตอบ',
    summary: remaining === 1 ? `ยังขาด: ${first.label}` : `ยังขาดอีก ${remaining} ข้อ`,
    description: `ต้องตอบอีก ${remaining} ข้อ · ข้อแรก: ${first.label}${first.assessmentMode === 'record-only' ? ' (ต้องตอบ แต่ไม่คิดคะแนน)' : ''}`,
    fieldIndex: draft.next,
  };
}

export function medicationWorkbenchControl(station: HTMLElement | null | undefined) {
  return station?.querySelector<HTMLElement>(
    '[data-scrub-action], .workbench-object:not(.reviewed), .ampoule-action:enabled, .hands-on-go, .syringe-tool-token, [data-syringe-plunger], [data-syringe-barrel], .activity-equipment-token',
  ) ?? station?.querySelector<HTMLElement>('.workbench-confirm');
}

export function focusMedicationField(station: HTMLElement | null | undefined, index: number) {
  const entry = station?.querySelectorAll<HTMLElement>(
    '.station-check-fields :is(.activity-field input, .activity-field select, .safety-round)',
  )[index];
  const control = entry?.matches('.safety-round')
    ? entry.querySelector<HTMLButtonElement>('button:enabled')
    : entry;
  if (!control) return;
  // Anchor a long set of choices at its question, not halfway into its answers.
  const label = entry?.querySelector('legend') ?? entry?.closest('.activity-field') ?? control;
  label.scrollIntoView({ block: 'start', inline: 'nearest' });
  control.focus({ preventScroll: true });
}

export function MedicationFooterGuide({ destination, descriptionId }:
  { destination: MedicationDestination; descriptionId: string }) {
  const go = (event: React.MouseEvent<HTMLButtonElement>) => {
    const station = event.currentTarget.closest('.mode-medication-station')
      ?.querySelector<HTMLElement>('.medication-station-card');
    if (destination.fieldIndex !== undefined) {
      focusMedicationField(station, destination.fieldIndex);
      return;
    }
    const control = medicationWorkbenchControl(station);
    control?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    control?.focus({ preventScroll: true });
  };
  return <>
    <span className="bedside-sr" id={descriptionId} role="status" aria-atomic="true">{destination.description}</span>
    <button type="button" className="medication-footer-guide" aria-label={destination.label} aria-describedby={descriptionId} onClick={go}>
      <span>{destination.summary}</span>
      <strong>{destination.label} <span aria-hidden="true">↑</span></strong>
    </button>
  </>;
}
