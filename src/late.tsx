import { createElement, useEffect, useReducer, useState, type ComponentProps, type ComponentType } from 'react';
import './late.css';

/** One file of the game that arrives when it is needed. */
export type Part = { ready(): boolean; load(): Promise<unknown> };

const later = (time: number) => new Promise(done => window.setTimeout(done, time));

/**
 * `part(() => import('./Screen'))` puts a screen in its own file. Once that file is here its views
 * render like any other component, with no extra frame, so focus and scroll handling stay the same.
 * Its styles are not split: scripts/eager-styles.mjs looks for `part(…)` and `panel(…)` and keeps them in the page.
 */
export function part<M extends object>(open: () => Promise<M>) {
  let found: M | undefined;
  let flight: Promise<unknown> | undefined;
  const item: Part = {
    ready: () => found !== undefined,
    // One lost request is asked for again before anyone hears about it. A finished file is never asked for twice.
    load: () => flight ??= open().catch(() => later(700).then(open))
      .then(module => { found = module; }, error => { flight = undefined; throw error; }),
  };
  return {
    ...item,
    view<K extends keyof M>(name: K) {
      type View = M[K] extends ComponentType<any> ? M[K] : never;
      const only = [item];
      return function Late(props: ComponentProps<View>) {
        const { ready, failed, retry } = useParts(only);
        if (ready) return createElement(found![name] as ComponentType<any>, props);
        if (!failed) return <p className="panel-wait" role="status">กำลังเตรียมอุปกรณ์…</p>;
        return <div className="panel-wait" role="alert"><p>เปิดส่วนนี้ไม่ได้</p><p>ตรวจอินเทอร์เน็ตแล้วลองใหม่ คะแนนไม่หาย</p>
          <button type="button" onClick={retry}>ลองใหม่</button></div>;
      } as unknown as View;
    },
  };
}

/** Follows the files of one screen. Pass the same array while the screen stays the same. */
export function useParts(parts: readonly Part[]) {
  const [, redraw] = useReducer((count: number) => count + 1, 0);
  const [missed, setMissed] = useState<readonly Part[]>();
  const ready = parts.every(item => item.ready());
  const fetchAll = () => Promise.all(parts.map(item => item.load()));
  useEffect(() => {
    if (ready) return;
    let active = true;
    fetchAll().then(() => { if (active) redraw(); }, () => { if (active) setMissed(parts); });
    return () => { active = false; };
  }, [parts, ready]);
  const retry = () => {
    setMissed(undefined);
    // Online and still missing: a new release has renamed the files, and only a reload finds them.
    fetchAll().then(redraw, () => { if (navigator.onLine) location.reload(); else setMissed(parts); });
  };
  return { ready, failed: !ready && missed === parts, retry };
}

/** Runs the task when the page has nothing better to do, and at the latest after `timeout` ms. */
export function whenIdle(task: () => void, timeout: number) {
  if (!window.requestIdleCallback) { const id = window.setTimeout(task, 300); return () => window.clearTimeout(id); }
  const id = window.requestIdleCallback(task, { timeout });
  return () => window.cancelIdleCallback(id);
}

const panels: Part[] = [];

/**
 * A part of the patient room that nobody sees in its first moments. warmPanels() fetches it before it
 * is needed. Only for panels that sit inside the mission card: the ECG board, the result and the chart
 * cover the room by themselves, and a player could not see that one of them is missing.
 */
export function panel<M extends object>(open: () => Promise<M>) {
  const item = part(open);
  panels.push(item);
  return item;
}

/** A miss is reported by the panel itself, when it opens. */
export async function warmPanels() {
  await Promise.all(panels.map(item => item.load().catch(() => {})));
}
