import type { HTMLAttributes, ReactNode } from 'react';
import { leadNote } from '../leadNote';
import type { CaseEngine } from '../core/CaseEngine';
import { EcgBand, LiveTrace } from './EcgKit';
import { NurseSays } from './NurseSays';

type SideCardProps = {
  engine: CaseEngine;
  feedbackText: string;
  shell: HTMLAttributes<HTMLElement>;
  /** Hint, chart and confirm, the same buttons as every other mission. */
  actions: ReactNode;
};

/** Beside the big chest board: the count, the trace waking up, and what to do next. */
export function ECGSideCard({ engine, feedbackText, shell, actions }: SideCardProps) {
  const { ecg, feedback } = engine, total = ecg.targets.length, { selected } = ecg;
  return <aside {...shell} data-ready={engine.canContinue || undefined}>
    <EcgBand title={ecg.confirmed ? 'คลื่นขึ้นครบแล้ว' : 'ติดสาย ECG'} done={ecg.placed.size} total={total} complete={ecg.confirmed}>
      <LiveTrace placed={ecg.placed.size} total={total} running={ecg.confirmed}/>
    </EcgBand>
    <div className={`feedback ${feedback.kind}`} role="status" aria-live="polite">
      {feedback.kind === 'error' ? <NurseSays short text={feedbackText}/>
        : leadNote({ feedback: { ...feedback, text: feedbackText }, selected, placed: ecg.placed, total, confirmed: ecg.confirmed })}
    </div>
    {selected && ecg.placed.has(selected) && !ecg.validated.has(selected) &&
      <button className="ecg-return-lead" type="button" onClick={() => engine.removeLead(selected)}>คืน {selected} เข้าถาด</button>}
    {actions}
  </aside>;
}
