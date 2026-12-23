import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, Check } from 'lucide-react';
import { Guide, type FormProps } from './Quiz';
import { groupedFormState } from './groupedForms';
import './grouped-forms.css';

export function GroupedForm({ round, patch, busy, title, total, answered, submit, renderItem, notes }: FormProps & {
  title: string;
  total: number;
  answered: (id: number) => boolean;
  submit: () => void;
  renderItem: (index: number, headingId: string) => ReactNode;
  notes?: ReactNode;
}) {
  const state = groupedFormState(total, round.cursor, answered);
  const root = useRef<HTMLElement>(null);
  const pendingFocus = useRef<number>();
  const [missingId, setMissingId] = useState<number>();
  const id = useId();
  const focusItem = (item: number) => {
    const heading = root.current?.querySelector<HTMLElement>(`[data-form-item="${item}"] [data-item-heading]`);
    heading?.focus({ preventScroll: true });
    heading?.scrollIntoView({ block: 'nearest' });
  };
  useLayoutEffect(() => {
    if (pendingFocus.current === undefined) return;
    focusItem(pendingFocus.current);
    pendingFocus.current = undefined;
  }, [round.cursor]);
  const go = (cursor: number) => {
    if (cursor === round.cursor) focusItem(cursor + 1);
    else { pendingFocus.current = cursor + 1; patch({ cursor }); }
  };
  const confirm = () => {
    if (busy) return;
    if (state.missing.length) {
      setMissingId(state.missing[0]);
      go(state.missing[0] - 1);
    } else submit();
  };
  return <div className="card-stage grouped-course" data-form-kind={round.step}>
    <Guide happy={state.count === total} text="เลือกตามความรู้สึกจริงของคุณนะคะ คำตอบไม่มีผลต่อคะแนนเกมค่ะ" />
    <section className="course-sheet" ref={root} aria-label={title}>
      <div className="card-title"><h1 data-course-heading tabIndex={-1}>{title}</h1><b>{state.count} / {total}</b></div>
      <progress value={state.count} max={total} aria-label="จำนวนข้อที่ตอบแล้ว" />
      <p className="grouped-page-range">ข้อ {state.start + 1}–{state.end} จาก {total}</p>
      <details className="grouped-item-map">
        <summary>เลือกข้อ · เหลือ {total - state.count} ข้อ</summary>
        <nav aria-label="เลือกข้อ">{Array.from({ length: total }, (_, index) => <button type="button" key={index}
          className="blue-course" aria-label={`ข้อ ${index + 1} ${answered(index + 1) ? 'ตอบแล้ว' : 'ยังไม่ตอบ'}`}
          aria-current={index >= state.start && index < state.end ? 'step' : undefined}
          onClick={event => {
            const details = event.currentTarget.closest('details');
            if (details) details.open = false;
            go(index);
          }}>{index + 1}{answered(index + 1) && <Check size={14} aria-hidden />}</button>)}</nav>
      </details>
      {missingId !== undefined && !answered(missingId) && <p className="grouped-error" role="alert">
        กรุณาตอบข้อ {missingId} ก่อนส่ง คำตอบข้ออื่นยังถูกเก็บไว้
      </p>}
      <div className="grouped-items">{Array.from({ length: state.end - state.start }, (_, offset) => {
        const index = state.start + offset;
        const headingId = `${id}-question-${index + 1}`;
        return <section key={index} data-form-item={index + 1} className="grouped-item" aria-labelledby={headingId}
          aria-invalid={missingId === index + 1 && !answered(index + 1) || undefined}>
          {renderItem(index, headingId)}
          {!answered(index + 1) && <span className="grouped-unanswered">ยังไม่ตอบ</span>}
        </section>;
      })}</div>
      {state.next === null && notes}
      <div className="card-nav grouped-nav">
        <button type="button" className="blue-course" disabled={state.previous === null || busy}
          onClick={() => state.previous !== null && go(state.previous)}><ArrowLeft size={18} aria-hidden />ย้อนกลับ</button>
        {state.next !== null ? <button type="button" className="primary-course" disabled={busy} onClick={() => go(state.next!)}>
          หน้าถัดไป<ArrowRight size={18} aria-hidden /></button>
          : <button type="button" className="primary-course" disabled={busy} onClick={confirm}>ยืนยันและส่ง<Check size={18} aria-hidden /></button>}
      </div>
    </section>
  </div>;
}
