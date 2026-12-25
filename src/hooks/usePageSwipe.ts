import { useEffect, useRef, type RefObject } from 'react';

/** Left or right for a clear sideways flick, nothing for a scroll, a slow drag or a tap. */
export function swipeDirection(x: number, y: number, ms: number): 'next' | 'previous' | null {
  if (ms > 700 || Math.abs(x) < 70 || Math.abs(x) < Math.abs(y) * 2) return null;
  return x < 0 ? 'next' : 'previous';
}

// Things that are slid, typed in or scrolled sideways keep the gesture for themselves.
function ownsGesture(from: Element, root: Element) {
  if (from.closest('input, textarea, select, video, [role="slider"], [draggable="true"]')) return true;
  for (let node: Element | null = from; node && node !== root; node = node.parentElement) {
    if (node.scrollWidth > node.clientWidth + 4 && /auto|scroll/.test(getComputedStyle(node).overflowX)) return true;
  }
  return false;
}

export function usePageSwipe(target: RefObject<HTMLElement>, turn: (direction: 'next' | 'previous') => void) {
  const latest = useRef(turn);
  latest.current = turn;
  useEffect(() => {
    const root = target.current;
    if (!root) return;
    let start: { x: number; y: number; at: number } | null = null;
    const begin = (event: TouchEvent) => {
      const touch = event.touches[0];
      start = event.touches.length === 1 && !ownsGesture(event.target as Element, root)
        ? { x: touch.clientX, y: touch.clientY, at: event.timeStamp } : null;
    };
    const end = (event: TouchEvent) => {
      const touch = event.changedTouches[0];
      const direction = start && swipeDirection(touch.clientX - start.x, touch.clientY - start.y, event.timeStamp - start.at);
      start = null;
      if (direction) latest.current(direction);
    };
    const cancel = () => { start = null; };
    root.addEventListener('touchstart', begin, { passive: true });
    root.addEventListener('touchend', end, { passive: true });
    root.addEventListener('touchcancel', cancel, { passive: true });
    return () => {
      root.removeEventListener('touchstart', begin);
      root.removeEventListener('touchend', end);
      root.removeEventListener('touchcancel', cancel);
    };
  }, [target]);
}
