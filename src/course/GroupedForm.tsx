import { Fragment, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ArrowDown, Check, ClipboardList } from 'lucide-react';
import { Guide } from './Guide';
import type { FormProps } from './Quiz';
import { formState } from './groupedForms';
import './grouped-forms.css';

/** Every question on one page. The bar at the bottom keeps count and leads to whatever is still open. */
export function GroupedForm({ round, busy, title, total, answered, submit, renderItem, sectionTitle, notes, guide }: FormProps & {
  title: string;
  total: number;
  answered: (id: number) => boolean;
  submit: () => void;
  renderItem: (index: number, headingId: string) => ReactNode;
  /** Shown above the first question of each part. */
  sectionTitle?: (index: number) => ReactNode;
  notes?: ReactNode;
  guide?: string;
}) {
  const state = formState(total, round.cursor, answered);
  const root = useRef<HTMLElement>(null);
  const map = useRef<HTMLDetailsElement>(null);
  const [flagged, setFlagged] = useState<number>();
  const id = useId();
  const complete = state.next === null;
  const item = (n: number) => root.current?.querySelector<HTMLElement>(`[data-form-item="${n}"]`);
  const go = (n: number) => {
    if (map.current) map.current.open = false;
    item(n)?.querySelector<HTMLElement>('[data-item-heading]')?.focus({ preventScroll: true });
    item(n)?.scrollIntoView({ block: 'start' });
  };
  // Someone coming back lands on the first question they have left.
  const arrival = useRef(state.count > 0 && !complete ? state.next : null);
  useEffect(() => {
    const target = arrival.current;
    if (target === null) return;
    const frame = window.requestAnimationFrame(() => item(target)?.scrollIntoView({ block: 'start', behavior: 'auto' }));
    return () => window.cancelAnimationFrame(frame);
  }, []);
  useEffect(() => {
    const away = (event: PointerEvent) => {
      if (map.current?.open && !map.current.contains(event.target as Node)) map.current.open = false;
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, []);
  return <div className="card-stage grouped-course" data-form-kind={round.step}>
    <Guide cue={state.count} happy={complete}
      text={complete ? 'ครบทุกข้อแล้วค่ะ ตรวจคำตอบอีกครั้งก่อนส่งนะคะ'
        : guide ?? 'เลือกตามความรู้สึกจริงของคุณนะคะ คำตอบไม่มีผลต่อคะแนนเกมค่ะ'} />
    <section className="course-sheet" ref={root} aria-label={title}>
      <div className="card-title"><ClipboardList aria-hidden /><h1 data-course-heading tabIndex={-1}>{title}</h1><b>{total} ข้อ</b></div>
      <p className="form-lead">เลื่อนลงเพื่อตอบได้ทุกข้อในหน้านี้</p>
      <div className="grouped-items">{Array.from({ length: total }, (_, index) => {
        const n = index + 1, done = answered(n), headingId = `${id}-question-${n}`;
        const part = sectionTitle?.(index);
        return <Fragment key={n}>
        {part && <h2 className="form-part">{part}</h2>}
        <div role="group" data-form-item={n} className="grouped-item" aria-label={`ข้อที่ ${n} จาก ${total}`}
          data-answered={done || undefined} data-flagged={flagged === n && !done || undefined}>
          <span className="form-number" aria-hidden>{done ? <Check size={20} strokeWidth={3.5} /> : n}</span>
          {renderItem(index, headingId)}
        </div></Fragment>;
      })}</div>
      {notes}
      <div className="form-dock">
        <progress value={state.count} max={total} aria-label="จำนวนข้อที่ตอบแล้ว" />
        <details className="grouped-item-map" ref={map} onKeyDown={event => {
          if (event.key !== 'Escape' || !map.current?.open) return;
          event.preventDefault();
          map.current.open = false;
          map.current.querySelector('summary')?.focus();
        }}>
          <summary><span className="form-count">ตอบแล้ว <b>{state.count}/{total}</b></span></summary>
          <nav aria-label="เลือกข้อ">{Array.from({ length: total }, (_, index) => <button type="button" key={index}
            data-answered={answered(index + 1) || undefined} aria-label={`ข้อ ${index + 1} ${answered(index + 1) ? 'ตอบแล้ว' : 'ยังไม่ตอบ'}`}
            onClick={() => go(index + 1)}>{index + 1}{answered(index + 1) && <Check size={13} strokeWidth={3.5} aria-hidden />}</button>)}</nav>
        </details>
        {complete
          ? <button type="button" className="primary-course" disabled={busy} onClick={submit}>ยืนยันและส่ง<Check size={18} aria-hidden /></button>
          : <button type="button" className="blue-course" onClick={() => { setFlagged(state.next!); go(state.next!); }}>
            ไปข้อที่ยังไม่ตอบ<ArrowDown size={18} aria-hidden /></button>}
      </div>
    </section>
  </div>;
}
