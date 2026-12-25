import { useLayoutEffect, type RefObject } from 'react';

/* Toolbar buttons and patient readings. A toast never sits on these. */
const keepClear = '.hud-utilities button, .hud-audio-panel:not([hidden]), .monitor, .ecg-monitor-unit, .recovery-plaque';
/* The emergency badge stays in view too, unless that would push a toast past mid-screen. */
const preferClear = '.hud-emergency';
const gap = 10;

/** Puts a centred, fixed toast in the highest free row, and follows the screen while it shows.
 *  `below` names other toasts that it stacks under. */
export function useToastLane(ref: RefObject<HTMLElement | null>, shown: unknown, below = '') {
  useLayoutEffect(() => {
    const toast = ref.current;
    if (!shown || !toast) return;
    // The top row is shared with the header pills, so the toast reads over them.
    toast.style.zIndex = '90';
    toast.style.scrollMarginTop = 'env(safe-area-inset-top)';
    const first = (parseFloat(getComputedStyle(toast).scrollMarginTop) || 0) + 6;
    let frame = 0;
    const place = () => {
      const { offsetWidth: width, offsetHeight: height } = toast;
      const left = (document.documentElement.clientWidth - width) / 2;
      const freeRow = (selectors: string[]) => {
        const taken = [...document.querySelectorAll(selectors.filter(Boolean).join(', '))]
          .map(element => element.getBoundingClientRect())
          .filter(box => box.width && box.height && box.right > left && box.left < left + width)
          .sort((a, b) => a.top - b.top);
        let row = first;
        for (const box of taken) if (box.top < row + height + gap && box.bottom + gap > row) row = box.bottom + gap;
        return row;
      };
      let top = freeRow([keepClear, preferClear, below]);
      if (top + height > window.innerHeight / 2) top = freeRow([keepClear, below]);
      toast.style.top = `${top + height > window.innerHeight ? first : Math.round(top)}px`;
      frame = requestAnimationFrame(place);
    };
    place();
    return () => cancelAnimationFrame(frame);
  }, [ref, shown, below]);
}
