import { useLayoutEffect, type RefObject } from 'react';

/* A toast never sits on the title, clock, score, vitals, buttons or answer cards. */
const controls = 'button, select, input, textarea, summary, [role="button"], [role="dialog"], '
  + '.brand, .game-hud .header-center, .hud-score-tag, .hud-bonus-tag, .hud-status-group, .hud-clock, .hud-emergency, .results-complete, '
  + '.hud-audio-panel:not([hidden]), .monitor, .ecg-monitor-unit, .recovery-plaque, .tray-hint-note, .nurse-says, '
  + '.stage-clear-stars, .stage-clear > strong, .stage-clear > em, .examination-plus';
/* Boards, the tray and the checklist note are kept whole while there is room elsewhere. */
const surfaces = '.mission-panel, .toolbar';
/* Where the screen is full, the smallest toast may rest on a board's bare edge, never on its words. */
const words = 'h1, h2, h3, h4, p, b, strong, small, span, label, li, td, th';

const sizes = ['full', 'compact', 'chip'] as const;
type Box = { left: number; top: number; right: number; bottom: number };

function boxes(selector: string, toast: Element): Box[] {
  const found: Box[] = [];
  for (const element of document.querySelectorAll(selector)) {
    if (toast.contains(element) || element.closest('.combo-moment')) continue;
    const box = element.getBoundingClientRect();
    if (box.width > 2 && box.height > 2 && element.checkVisibility?.({ visibilityProperty: true }) !== false) found.push(box);
  }
  return found;
}

const clear = (spot: Box, taken: Box[], gap: number) => taken.every(box =>
  box.left >= spot.right + gap || box.right + gap <= spot.left || box.top >= spot.bottom + gap || box.bottom + gap <= spot.top);

/** The highest free spot for a box of this size, nearest the middle of the screen. */
function freeSpot(width: number, height: number, first: number, taken: Box[], gap: number): Box | undefined {
  const viewWidth = document.documentElement.clientWidth, viewHeight = window.innerHeight;
  const middle = (viewWidth - width) / 2;
  const lefts: number[] = [];
  for (let step = 0; middle - step >= 4; step += 8) lefts.push(middle - step, ...(step ? [middle + step] : []));
  lefts.push(4, viewWidth - width - 4);
  for (let top = first; top + height <= viewHeight - 4; top += 3) {
    for (const left of lefts) {
      const spot = { left, top, right: left + width, bottom: top + height };
      if (left >= 0 && spot.right <= viewWidth && clear(spot, taken, gap)) return spot;
    }
  }
}

/** Puts a fixed toast in free space, shrinking it where the screen is full, and follows the screen while it shows.
 *  `also` names other toasts that it keeps clear of. */
export function useToastLane(ref: RefObject<HTMLElement | null>, shown: unknown, also = '') {
  useLayoutEffect(() => {
    const toast = ref.current;
    if (!shown || !toast) return;
    // Above the boards; it never takes a press.
    toast.style.zIndex = '90';
    toast.style.pointerEvents = 'none';
    toast.style.scrollMarginTop = 'env(safe-area-inset-top)';
    const first = (parseFloat(getComputedStyle(toast).scrollMarginTop) || 0) + 4;
    let held: (Box & { size: string; gap: number; strict: boolean }) | undefined;

    const put = (spot: Box) => {
      toast.style.left = `${Math.round((spot.left + spot.right) / 2)}px`;
      toast.style.top = `${Math.round(spot.top)}px`;
    };
    const place = () => {
      const whole = boxes([controls, surfaces, also].filter(Boolean).join(', '), toast);
      const bare = () => boxes([controls, words, also].filter(Boolean).join(', '), toast);
      // Stay put while the spot is still free.
      if (held && toast.dataset.size === held.size && toast.offsetWidth <= held.right - held.left + 1
        && held.right <= document.documentElement.clientWidth && held.bottom <= window.innerHeight
        && clear(held, held.strict ? whole : bare(), held.gap)) return;
      const attempts = [...sizes.map(size => ({ size, gap: size === 'chip' ? 2 : 6, strict: true })),
        { size: 'chip', gap: 2, strict: false }, { size: 'chip', gap: 0, strict: false }];
      for (const { size, gap, strict } of attempts) {
        toast.dataset.size = size;
        const spot = freeSpot(toast.offsetWidth, toast.offsetHeight, first, strict ? whole : bare(), gap);
        if (spot) {
          held = { ...spot, size, gap, strict };
          put(spot);
          return;
        }
      }
      // Nothing is free: the chip waits at the very top edge.
      held = undefined;
      const left = (document.documentElement.clientWidth - toast.offsetWidth) / 2;
      put({ left, top: first - 4, right: left + toast.offsetWidth, bottom: 0 });
    };
    place();
    const timer = window.setInterval(place, 160);
    window.addEventListener('resize', place);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('resize', place);
    };
  }, [ref, shown, also]);
}
