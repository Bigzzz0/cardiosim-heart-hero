import { createContext } from 'react';
import type { CaseEngine } from '../core/CaseEngine';
import type { ActivityConfig, ActivityItem } from '../types';
import { draftFields } from './draftFields';

/** The worksheet stays reusable; the game supplies its persistent calculation API. */
export const IOCalculationContext = createContext<CaseEngine | null>(null);

type Placements = Readonly<Record<string, string>>;

/** The mL written on a card, such as 3000 for "Urine · 3,000 mL". */
export function itemMl(item: Pick<ActivityItem, 'label'>) {
  const match = item.label.replace(/,/g, '').match(/(\d+(?:\.\d+)?)\s*mL/i);
  return match ? Number(match[1]) : 0;
}

/** "Urine · 3,000 mL" reads as a name and an amount on its card. */
export function labelParts(label: string): [string, string] {
  const at = label.indexOf(' · ');
  return at < 0 ? [label, ''] : [label.slice(0, at), label.slice(at + 3)];
}

/** One round scale for both jugs, high enough for every card, so that pouring into one never drains the other. */
export function jugScale(items: readonly Pick<ActivityItem, 'label'>[]) {
  const total = Math.max(1, items.reduce((sum, item) => sum + itemMl(item), 0));
  const step = [50, 100, 200, 250, 500, 1000, 2000, 5000].find(size => total / size <= 5) ?? Math.ceil(total / 5);
  const marks = Array.from({ length: Math.ceil(total / step) }, (_, index) => (index + 1) * step);
  return { max: marks[marks.length - 1], marks };
}

/** The player's own cards as a sum still to be worked out. Never its result. */
export function openSum(items: readonly ActivityItem[], placements: Placements, zoneId: string) {
  const amounts = items.filter(item => placements[item.id] === zoneId).map(item => itemMl(item).toLocaleString('en-US'));
  return amounts.length ? `${amounts.join(' + ')} = ?` : 'ยังไม่มีน้ำ';
}

export type IOStageId = 'sort' | 'sum' | 'trend' | 'care';

/** The four parts of the sheet in order. Done means filled in, never correct. */
export function ioStages(activity: ActivityConfig, placements: Placements, responses: Readonly<Record<string, string>>, trendChosen: boolean) {
  const fields = draftFields(activity.fields, responses);
  const care = responses.care?.length ?? 0;
  const stages: { id: IOStageId; done: boolean; started: boolean }[] = [
    { id: 'sort', done: (activity.items ?? []).every(item => placements[item.id] !== undefined), started: true },
    { id: 'sum', done: fields.count === fields.total, started: fields.count > 0 },
    { id: 'trend', done: trendChosen, started: trendChosen },
  ];
  if (activity.careChoices) stages.push({ id: 'care', done: care === 4, started: care > 0 });
  const next = stages.findIndex(stage => !stage.done);
  return stages.map((stage, index) => ({ ...stage, current: index === next, reached: next < 0 || index <= next || stage.started }));
}
