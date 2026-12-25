import React, { useEffect, useRef, useState } from 'react';
import { railThumb, scrollTopForThumb } from './scrollRail';
import './touch-scroll-rails.css';

const scrollers = '.in-room-decision-surface, .in-room-activity-surface, .answer-slots, .answer-options';
const touchDevice = '(any-pointer: coarse)';

type Rail = { element: HTMLElement; left: number; top: number; height: number; thumb: { top: number; height: number } };

/**
 * iPadOS and Android hide native scrollbars until the page is already moving, and
 * the answer cards use a swipe for dragging. Touch devices get a rail that stays
 * visible and can be dragged. It only mirrors native scrolling, so it is hidden
 * from assistive technology and leaves keyboard scrolling alone.
 */
export function TouchScrollRails() {
  const anchor = useRef<HTMLDivElement>(null);
  const grab = useRef<{ element: HTMLElement; offset: number } | null>(null);
  const [rails, setRails] = useState<Rail[]>([]);
  useEffect(() => {
    const panel = anchor.current?.parentElement;
    const query = window.matchMedia(touchDevice);
    if (!panel) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      if (!query.matches) { setRails([]); return; }
      const box = panel.getBoundingClientRect();
      const next: Rail[] = [];
      for (const element of panel.querySelectorAll<HTMLElement>(scrollers)) {
        observer.observe(element);
        for (const child of element.children) observer.observe(child);
        if (!/auto|scroll/.test(getComputedStyle(element).overflowY)) continue;
        const thumb = railThumb(element);
        if (!thumb) continue;
        const rect = element.getBoundingClientRect();
        next.push({
          element, thumb, height: element.clientHeight,
          left: rect.right - box.left - panel.clientLeft + panel.scrollLeft,
          top: rect.top + element.clientTop - box.top - panel.clientTop + panel.scrollTop,
        });
      }
      setRails(next);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(measure); };
    const observer = new ResizeObserver(schedule);
    observer.observe(panel);
    const changes = new MutationObserver(records => {
      if (records.some(record => !anchor.current?.contains(record.target))) schedule();
    });
    changes.observe(panel, { childList: true, subtree: true });
    panel.addEventListener('scroll', schedule, { capture: true, passive: true });
    query.addEventListener('change', schedule);
    schedule();
    return () => {
      if (frame) cancelAnimationFrame(frame);
      observer.disconnect();
      changes.disconnect();
      panel.removeEventListener('scroll', schedule, true);
      query.removeEventListener('change', schedule);
    };
  }, []);

  const pointAt = (event: React.PointerEvent<HTMLDivElement>) => event.clientY - event.currentTarget.getBoundingClientRect().top;
  const start = (rail: Rail, event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    const y = pointAt(event);
    const onThumb = y >= rail.thumb.top && y <= rail.thumb.top + rail.thumb.height;
    grab.current = { element: rail.element, offset: onThumb ? y - rail.thumb.top : rail.thumb.height / 2 };
    move(event);
  };
  const move = (event: React.PointerEvent<HTMLDivElement>) => {
    const held = grab.current;
    if (!held || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
    held.element.scrollTop = scrollTopForThumb(pointAt(event) - held.offset, held.element);
  };
  const release = () => { grab.current = null; };

  return <div ref={anchor} className="touch-scroll-rails" aria-hidden="true">
    {rails.map((rail, index) => <div key={index} className="touch-scroll-rail"
      data-list={rail.element.matches('.answer-slots, .answer-options') || undefined}
      style={{ left: rail.left, top: rail.top, height: rail.height }}
      onPointerDown={event => start(rail, event)} onPointerMove={move}
      onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release}>
      <i style={{ top: rail.thumb.top, height: rail.thumb.height }} />
    </div>)}
  </div>;
}
