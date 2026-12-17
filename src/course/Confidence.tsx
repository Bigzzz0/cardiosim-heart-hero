import { useId, useState } from 'react';
import { Stethoscope, Brain, HeartPulse, MessagesSquare, GraduationCap } from 'lucide-react';
import { confidenceItems, domains } from '../data/confidence';
import { Cards, type FormProps } from './Quiz';
import { clinicalAudio } from '../services/clinicalAudioEngine';

function nextScaleRow(current: HTMLButtonElement, buttons: NodeListOf<HTMLButtonElement>, direction: -1 | 1) {
  // Use layout coordinates rather than transformed rectangles: the selected
  // button lifts visually, and the wrap changes with the size of the sheet.
  const top = current.offsetTop;
  const center = current.offsetLeft + current.offsetWidth / 2;
  let closest: HTMLButtonElement | undefined;
  let rowDistance = Infinity;
  let columnDistance = Infinity;
  for (const button of buttons) {
    const row = (button.offsetTop - top) * direction;
    if (row <= 0 || row > rowDistance) continue;
    const column = Math.abs(button.offsetLeft + button.offsetWidth / 2 - center);
    if (row < rowDistance || column < columnDistance) {
      closest = button;
      rowDistance = row;
      columnDistance = column;
    }
  }
  return closest;
}

export function Confidence(props: FormProps) {
  const { round, patch, finish } = props;
  const pre = round.step === 'before';
  const field = pre ? 'confidenceBefore' : 'confidenceAfter';
  const values = round.telemetry[field] ?? {};
  const q = confidenceItems[round.cursor];
  const hintId = useId();
  const [focused, setFocused] = useState<{ id: number; level: number }>();
  const tabStop = focused?.id === q.id ? focused.level : values[q.id] ?? 0;
  const Symbol = [Stethoscope, Brain, HeartPulse, MessagesSquare, GraduationCap][q.domain];
  return (
    <Cards
      {...props}
      total={confidenceItems.length}
      title={'ความมั่นใจ' + (pre ? 'ก่อนเรียน' : 'หลังเรียน')}
      label={<><Symbol aria-hidden size={18}/> ด้านที่ {q.domain+1} · {domains[q.domain]}</>}
      done={(id) => values[id] !== undefined}
      submit={() => finish()}
    >
      <h2>
        {q.id}. {q.text}
      </h2>
      <div
        className="confidence-scale"
        role="toolbar"
        aria-label="ระดับความมั่นใจ 0 ถึง 10"
        aria-describedby={hintId}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setFocused(undefined);
        }}
      >
        {Array.from({ length: 11 }, (_, n) => (
          <button
            key={n}
            aria-label={String(n)}
            aria-pressed={values[q.id] === n}
            tabIndex={n === tabStop ? 0 : -1}
            onFocus={() => setFocused({ id: q.id, level: n })}
            onKeyDown={(event) => {
              if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
              const buttons = event.currentTarget.parentElement?.querySelectorAll('button');
              if (!buttons) return;
              const linear: Partial<Record<string, number>> = {
                ArrowLeft: Math.max(0, n - 1),
                ArrowRight: Math.min(10, n + 1),
                Home: 0,
                End: 10,
              };
              const offset = linear[event.key];
              const target = event.key === 'ArrowUp' || event.key === 'ArrowDown'
                ? nextScaleRow(event.currentTarget, buttons, event.key === 'ArrowUp' ? -1 : 1)
                : offset == null ? undefined : buttons[offset];
              if (!target) return;
              event.preventDefault();
              target.focus();
            }}
            onClick={() => {
              clinicalAudio.playHeartBeep(670, 0.04);
              patch({ telemetry: { [field]: { ...values, [q.id]: n } } });
            }}
          >
            {n}
          </button>
        ))}
      </div>
      <p className="confidence-key-hint" id={hintId}>
        ใช้ปุ่ม ← → เลื่อนระดับ หรือ ↑ ↓ เพื่อข้ามแถว แล้วกด Enter เพื่อเลือก
      </p>
      <div className="scale-ends">
        <span>0 · ไม่มั่นใจเลย</span>
        <span>10 · มั่นใจมากที่สุด</span>
      </div>
    </Cards>
  );
}
