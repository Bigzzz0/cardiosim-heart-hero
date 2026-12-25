export type CardGesture = 'pending' | 'drag' | 'scroll';

const slop = 8;
const sideways = 32;

/** Which way the list of cards runs: down beside the pockets, or across below them. */
export type ListAxis = 'x' | 'y';

/**
 * One finger on an answer card either scrolls its list or carries the card.
 * Pockets sit beside the list, so only a swipe that nearly follows the list is
 * a scroll, and a scroll that turns towards the pockets becomes a drag.
 */
export function cardGesture(current: CardGesture, dx: number, dy: number, axis: ListAxis | null): CardGesture {
  const [along, across] = axis === 'x' ? [Math.abs(dx), Math.abs(dy)] : [Math.abs(dy), Math.abs(dx)];
  if (current === 'drag') return 'drag';
  if (current === 'scroll') return across > sideways ? 'drag' : 'scroll';
  if (Math.hypot(dx, dy) <= slop) return 'pending';
  return axis && along > 2 * across ? 'scroll' : 'drag';
}

export type HeldAnswer = {
  id: string;
  x: number;
  y: number;
  pointerId: number;
  gesture: CardGesture;
  list: { element: HTMLElement; axis: ListAxis; from: number } | null;
};

export function holdAnswer(id: string, event: Pick<PointerEvent, 'clientX' | 'clientY' | 'pointerId' | 'pointerType'>, card: HTMLElement): HeldAnswer {
  return { id, x: event.clientX, y: event.clientY, pointerId: event.pointerId, gesture: 'pending',
    list: event.pointerType === 'touch' ? scrollingParent(card) : null };
}

/** Carry the list along with the finger. */
export function scrollHeldList({ list }: HeldAnswer, dx: number, dy: number) {
  if (list?.axis === 'x') list.element.scrollLeft = list.from - dx;
  else if (list) list.element.scrollTop = list.from - dy;
}

function scrollingParent(card: HTMLElement): HeldAnswer['list'] {
  for (let node = card.parentElement; node && node !== document.body; node = node.parentElement) {
    const { overflowX, overflowY } = getComputedStyle(node);
    if (node.scrollHeight > node.clientHeight + 4 && /auto|scroll/.test(overflowY)) return { element: node, axis: 'y', from: node.scrollTop };
    if (node.scrollWidth > node.clientWidth + 4 && /auto|scroll/.test(overflowX)) return { element: node, axis: 'x', from: node.scrollLeft };
  }
  return null;
}
