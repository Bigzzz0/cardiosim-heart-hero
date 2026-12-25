import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import type { CaseEngine } from '../core/CaseEngine';
import { playerText } from '../playerText';
import { hintCost } from '../hintCost';
import { ToolCustomArt } from './ToolCustomArt';
import './tray-hint.css';
import './bedside-ux.css';

export function TrayHint({ engine }: { engine: CaseEngine }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const note = useRef<HTMLDivElement>(null);
  const reading = useRef<HTMLDivElement>(null);
  const noteId = useId();
  const text = playerText(engine.mission.current.hint.trim());
  const cost = hintCost(engine);
  const hintFeedback = engine.hints.visible && engine.feedback.kind === 'info' && engine.feedback.text === engine.mission.current.hint;

  // The tray, panel and H shortcut all use the same scored reveal event.
  // Closing this card never resets the engine's per-mission hint state.
  useEffect(() => engine.bus.subscribe(event => {
    if (event.type === 'HINT_REVEALED') {
      setOpen(Boolean(trigger.current?.getClientRects().length && engine.mission.current.hint.trim()));
    } else if (['MISSION_CHANGED', 'TOOL_SELECTED', 'INTERACTION_STARTED', 'ASSESSMENT_RECORDED'].includes(event.type)) {
      setOpen(false);
    }
  }), [engine]);

  useEffect(() => { if (engine.paused) setOpen(false); }, [engine.paused]);

  function dismiss() {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }

  useLayoutEffect(() => {
    if (!open) return;
    const bulb = trigger.current;
    const popover = note.current;
    const tray = bulb?.closest('.toolbar');
    if (!bulb || !popover || !tray) return;
    const room = tray.closest('main');
    const hud = room?.parentElement?.querySelector('.game-hud');
    const utilities = hud?.querySelector('.hud-utilities');
    const position = () => {
      const button = bulb.getBoundingClientRect();
      if (!button.width) { setOpen(false); return; }
      const center = button.left + button.width / 2;
      const width = popover.offsetWidth;
      const left = Math.max(10, Math.min(center - width * .68, window.innerWidth - width - 10));
      const safeTop = Math.max(hud?.getBoundingClientRect().bottom ?? 0,
        utilities?.getBoundingClientRect().bottom ?? 0, 8) + 8;
      const anchor = tray.getBoundingClientRect().top - 13;
      const anchoredRoom = Math.floor(anchor - safeTop);
      // When a shallow landscape layout can't fit the note above the tray,
      // prefer an in-bounds reading card over an offscreen speech bubble.
      const docked = anchoredRoom < 82;
      const top = Math.min(safeTop, Math.max(8, window.innerHeight - 82));
      popover.toggleAttribute('data-docked', docked);
      popover.style.left = left + 'px';
      popover.style.top = docked ? top + 'px' : '';
      popover.style.bottom = docked ? '' : (window.innerHeight - anchor) + 'px';
      popover.style.setProperty('--bulb-x', (center - left) + 'px');
      const roomHeight = docked ? window.innerHeight - top - 12 : anchoredRoom;
      popover.style.setProperty('--card-room', Math.max(44, roomHeight - 24) + 'px');
      room?.style.setProperty('--tray-hint-offset', docked ? '0px' : (popover.offsetHeight + 9) + 'px');
    };
    position();
    // A portal lives after the game in the DOM. For a keyboard reveal, place
    // focus on the scrollable copy, not an unrelated control behind the note.
    if (document.activeElement === document.body || document.activeElement?.matches(':focus-visible')) {
      reading.current?.focus({ preventScroll: true });
    }
    const resize = new ResizeObserver(position);
    resize.observe(tray);
    resize.observe(bulb);
    resize.observe(popover);
    if (hud) resize.observe(hud);
    if (utilities) resize.observe(utilities);
    window.addEventListener('resize', position);
    const outside = (event: Event) => {
      if (event.target instanceof Node && !bulb.contains(event.target) && !popover.contains(event.target)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      dismiss();
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside, true);
    document.addEventListener('keydown', escape, true);
    return () => {
      resize.disconnect();
      room?.style.removeProperty('--tray-hint-offset');
      window.removeEventListener('resize', position);
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside, true);
      document.removeEventListener('keydown', escape, true);
    };
  }, [open]);

  return <>
    <button type="button" ref={trigger} className="tray-utility tray-hint-toggle"
      data-hint-feedback={hintFeedback || undefined}
      aria-label="ขอคำแนะนำ" aria-keyshortcuts="H" aria-expanded={open}
      aria-controls={open ? noteId : undefined} aria-describedby={open ? noteId + '-text' : undefined}
      title={open ? 'ปิดคำแนะนำ' : cost ? `ขอคำแนะนำ [H] · หัก ${cost} คะแนน` : 'ขอคำแนะนำ [H]'} disabled={!text}
      onKeyDown={event => {
        if (!open || (event.key !== 'ArrowDown' && (event.key !== 'Tab' || event.shiftKey))) return;
        event.preventDefault();
        reading.current?.focus({ preventScroll: true });
      }}
      onClick={() => open ? dismiss() : engine.hint()}>
      <span className="tool-pad"><ToolCustomArt toolId="hint" /></span>
      <span className="tool-slot-label"><span className="tool-name-full">คำแนะนำ</span><span className="tool-name-compact">คำใบ้</span></span>
      <kbd>H</kbd>
      {cost > 0 && <small className="hint-cost" aria-hidden="true">−{cost}</small>}
    </button>
    {open && createPortal(
      <div className="tray-hint-note" id={noteId} ref={note} role="region" aria-label="คำแนะนำภารกิจ">
        <span className="tray-hint-light" aria-hidden="true"><ToolCustomArt toolId="hint" /></span>
        <div className="tray-hint-copy" role="status" aria-atomic="true"
          ref={reading} tabIndex={0} aria-describedby={noteId + '-text'}
          onKeyDown={event => {
            if (event.key === 'Tab' && event.shiftKey) {
              event.preventDefault();
              trigger.current?.focus({ preventScroll: true });
            }
          }}>
          <strong>คำแนะนำภารกิจ</strong>
          <p id={noteId + '-text'}>{text}</p>
        </div>
        <button type="button" className="tray-hint-close" aria-label="ปิดคำแนะนำ"
          onKeyDown={event => {
            // Native Tab would continue into the end of the portal tree, not
            // the room. Return to the trigger; the next Tab follows room order.
            if (event.key === 'Tab' && !event.shiftKey) {
              event.preventDefault();
              dismiss();
            }
          }} onClick={dismiss}><X size={19} strokeWidth={2.6}/></button>
      </div>,
      document.body
    )}
  </>;
}
