export type CardGesture = 'pending' | 'drag' | 'scroll';

const slop = 8;
const sideways = 32;

/**
 * One finger on an answer card either scrolls its list or carries the card.
 * Pockets sit beside the list, so only a nearly vertical swipe is a scroll,
 * and a scroll that turns towards the pockets becomes a drag.
 */
export function cardGesture(current: CardGesture, dx: number, dy: number, canScroll: boolean): CardGesture {
  if (current === 'drag') return 'drag';
  if (current === 'scroll') return Math.abs(dx) > sideways ? 'drag' : 'scroll';
  if (Math.hypot(dx, dy) <= slop) return 'pending';
  return canScroll && Math.abs(dy) > 2 * Math.abs(dx) ? 'scroll' : 'drag';
}

export type HeldAnswer = {
  id: string;
  x: number;
  y: number;
  pointerId: number;
  gesture: CardGesture;
  list: { element: HTMLElement; top: number } | null;
};

export function holdAnswer(id: string, event: Pick<PointerEvent, 'clientX' | 'clientY' | 'pointerId' | 'pointerType'>, card: HTMLElement): HeldAnswer {
  const element = event.pointerType === 'touch' ? scrollingParent(card) : null;
  return { id, x: event.clientX, y: event.clientY, pointerId: event.pointerId, gesture: 'pending',
    list: element && { element, top: element.scrollTop } };
}

function scrollingParent(card: HTMLElement) {
  for (let node = card.parentElement; node && node !== document.body; node = node.parentElement) {
    if (node.scrollHeight > node.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(node).overflowY)) return node;
  }
  return null;
}
