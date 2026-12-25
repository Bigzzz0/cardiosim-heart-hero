import { reducedMotion } from '../../course/preferences';
import type { CardKind } from './boardLanes';

const slides = (tray: HTMLElement) => tray.scrollWidth > tray.clientWidth + 4;
const edge = 12;

function slide(tray: HTMLElement, left: number, now = false) {
  tray.scrollTo({ left: Math.max(0, left), behavior: now || reducedMotion() ? 'auto' : 'smooth' });
}
const leftOf = (tray: HTMLElement, card: Element) => tray.scrollLeft + card.getBoundingClientRect().left - tray.getBoundingClientRect().left;

/** Roll the board to a slot, and nothing around the board. */
export function bringLane(board: HTMLElement, slotId: string, now = false) {
  const list = board.querySelector<HTMLElement>('.answer-slots');
  const lane = board.querySelector(`[data-answer-slot="${CSS.escape(slotId)}"]`)?.closest('.board-lane');
  if (!list || !lane || list.scrollHeight <= list.clientHeight + 4) return;
  const view = list.getBoundingClientRect(), box = lane.getBoundingClientRect();
  // The next lane peeks out, so that it is clear the board goes on. The lane above comes first: it stays whole where both fit.
  const pair = box.bottom - (lane.previousElementSibling ?? lane).getBoundingClientRect().top;
  const spare = view.height - pair - 4;
  const peek = spare >= 3 ? Math.min(22, spare) : 22;
  const below = box.bottom + peek - view.bottom, above = box.top - 14 - view.top;
  const by = above < 0 || box.height > view.height ? above : below > 0 ? Math.min(below, above) : 0;
  if (by) list.scrollTo({ top: list.scrollTop + by, behavior: now || reducedMotion() ? 'auto' : 'smooth' });
}

/** Slide a phone's tray to the first of these cards, unless one of them is already in full view. */
export function bringCards(board: HTMLElement | null, ids: readonly string[], now = false, always = false) {
  const tray = board?.querySelector<HTMLElement>('.answer-options');
  if (!tray || !slides(tray)) return;
  const cards = [...tray.querySelectorAll<HTMLElement>('[data-answer-option]')].filter(card => ids.includes(card.dataset.answerOption!));
  if (!cards.length) return;
  const view = tray.getBoundingClientRect();
  const visible = (card: HTMLElement) => { const box = card.getBoundingClientRect(); return box.left >= view.left - 2 && box.right <= view.right + 2; };
  if (!always && cards.some(visible)) return;
  slide(tray, leftOf(tray, cards[0]) - edge, now);
}

/** One view further, and from the end back to the start. */
export function nextCards(board: HTMLElement | null) {
  const tray = board?.querySelector<HTMLElement>('.answer-options');
  if (!tray || !slides(tray)) return;
  if (tray.scrollLeft + tray.clientWidth >= tray.scrollWidth - 4) { slide(tray, 0); return; }
  const view = tray.getBoundingClientRect();
  const cards = [...tray.querySelectorAll('[data-answer-option]')];
  const cut = cards.find(card => card.getBoundingClientRect().right > view.right + 2);
  const first = cards.find(card => card.getBoundingClientRect().left > view.left + edge + 2);
  const next = cut && cut.getBoundingClientRect().left > view.left + edge + 2 ? cut : first;
  if (next) slide(tray, leftOf(tray, next) - edge);
}

/** The kind of the first card in view. */
export function shownKind(tray: HTMLElement): CardKind {
  if (tray.scrollLeft + tray.clientWidth >= tray.scrollWidth - 4 && tray.scrollLeft > 4) return 'evidence';
  const from = tray.getBoundingClientRect().left;
  const card = [...tray.querySelectorAll<HTMLElement>('[data-answer-option]')].find(node => { const box = node.getBoundingClientRect(); return box.left + box.width / 2 > from; });
  return card?.dataset.answerCategory === 'evidence' ? 'evidence' : 'diagnosis';
}
