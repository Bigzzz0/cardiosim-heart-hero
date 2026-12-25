import type { Decision } from '../types';

type Slot = NonNullable<Decision['slots']>[number];
type Option = Decision['options'][number];
export type CardKind = 'diagnosis' | 'evidence';
export type Lane = { number: number; slots: Slot[] };

export const cardKind = (id: string): CardKind | undefined =>
  id.startsWith('diagnosis-') ? 'diagnosis' : id.startsWith('evidence-') ? 'evidence' : undefined;

/** A problem and its evidence share a lane. Any other slot has a lane to itself. */
export function boardLanes(slots: readonly Slot[]): Lane[] {
  const lanes: (Lane & { pair?: string })[] = [];
  for (const slot of slots) {
    const pair = cardKind(slot.id) && slot.id.slice(slot.id.indexOf('-') + 1);
    const partner = pair && lanes.find(lane => lane.pair === pair);
    if (partner) partner.slots.push(slot);
    else lanes.push({ number: lanes.length + 1, slots: [slot], pair });
  }
  return lanes.map(({ number, slots }) => ({ number, slots }));
}

/** The slot in the player's hands: the one they tapped, or else the first empty one. */
export function waitingSlot(slots: readonly Slot[], selections: readonly string[], tapped: string | null) {
  return tapped ?? slots.find(slot => !selections.some(entry => entry.startsWith(`${slot.id}::`)))?.id ?? null;
}

/** Cards worth showing for a slot: what lies in it, or else every unused card of its kind. Never says which is right. */
export function cardsFor(slotId: string, options: readonly Option[], selections: readonly string[]) {
  const placed = selections.find(entry => entry.startsWith(`${slotId}::`))?.split('::')[1];
  if (placed) return [placed];
  const kind = cardKind(slotId);
  const fitting = options.filter(option => !kind || cardKind(option.id) === kind).map(option => option.id);
  const unused = fitting.filter(id => !selections.some(entry => entry.endsWith(`::${id}`)));
  return unused.length ? unused : fitting;
}
