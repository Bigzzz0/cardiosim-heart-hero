import { useEffect, useRef } from 'react';

/** Calls `step` with the seconds since the last frame while `running`. A long gap counts as one slow frame, never a jump. */
export function useFrames(running: boolean, step: (seconds: number) => void) {
  const latest = useRef(step);
  latest.current = step;
  useEffect(() => {
    if (!running) return;
    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const seconds = Math.min(.05, Math.max(0, (now - last) / 1000));
      last = now;
      latest.current(seconds);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [running]);
}
