import React, { useCallback, useEffect, useRef, useState } from 'react';

/** Shorter than this is a tap: the button then does the whole move by itself. */
export const TAP_SECONDS = .22;
interface Options {
  disabled?: boolean;
  /** Seconds held so far, once per frame. Return true to let go for the player. */
  onHold: (seconds: number) => boolean | void;
  /** `cancelled` when the window or the touch was taken away rather than let go. */
  onRelease: (seconds: number, cancelled: boolean) => void;
  onTap: (keyboard: boolean) => void;
}

/** Press and hold by pointer or Space; a quick tap, Enter or a screen reader's click counts as onTap. */
export function useHold({ disabled, onHold, onRelease, onTap }: Options) {
  const [holding, setHolding] = useState(false);
  const calls = useRef({ onHold, onRelease, onTap });
  calls.current = { onHold, onRelease, onTap };
  const press = useRef<{ start: number; frame: number; key: boolean; on: EventTarget } | null>(null);
  const swallow = useRef(false);

  const finish = useCallback((cancelled = false) => {
    const held = press.current;
    if (!held) return;
    press.current = null;
    window.cancelAnimationFrame(held.frame);
    setHolding(false);
    const seconds = (performance.now() - held.start) / 1000;
    if (seconds < TAP_SECONDS) { if (!cancelled) calls.current.onTap(held.key); }
    else calls.current.onRelease(seconds, cancelled);
  }, []);
  const begin = (key: boolean, on: EventTarget) => {
    if (disabled || press.current) return;
    const start = performance.now();
    const step = () => {
      const held = press.current;
      if (!held) return;
      const seconds = (performance.now() - held.start) / 1000;
      if (seconds >= TAP_SECONDS && calls.current.onHold(seconds)) { finish(); return; }
      held.frame = window.requestAnimationFrame(step);
    };
    press.current = { start, key, on, frame: window.requestAnimationFrame(step) };
    setHolding(true);
  };
  useEffect(() => {
    const cancel = () => finish(true);
    window.addEventListener('blur', cancel);
    document.addEventListener('visibilitychange', cancel);
    return () => {
      window.removeEventListener('blur', cancel);
      document.removeEventListener('visibilitychange', cancel);
      if (press.current) window.cancelAnimationFrame(press.current.frame);
      press.current = null;
    };
  }, [finish]);

  const handlers = {
    onPointerDown: (event: React.PointerEvent<HTMLElement>) => {
      if (event.button !== 0 || disabled) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      swallow.current = true;
      begin(false, event.currentTarget);
    },
    onPointerUp: () => finish(),
    onPointerCancel: () => finish(true),
    onLostPointerCapture: () => finish(true),
    onContextMenu: (event: React.MouseEvent) => { if (press.current) event.preventDefault(); },
    onKeyDown: (event: React.KeyboardEvent) => {
      if (event.key !== ' ' || event.metaKey || event.ctrlKey || event.altKey) return;
      event.preventDefault();
      if (!event.repeat) begin(true, event.currentTarget);
    },
    onKeyUp: (event: React.KeyboardEvent) => {
      if (event.key !== ' ') return;
      event.preventDefault();
      finish();
    },
    // Two controls may share this hold; pressing one moves the focus off the other.
    onBlur: (event: React.FocusEvent) => { if (press.current?.on === event.currentTarget) finish(true); },
    onClick: (event: React.MouseEvent) => {
      // The pointer path has already counted this press.
      if (event.detail && swallow.current) { swallow.current = false; return; }
      if (!disabled) calls.current.onTap(event.detail === 0);
    },
  };
  return { holding, handlers };
}
