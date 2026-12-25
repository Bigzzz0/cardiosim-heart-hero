import { useId, useState, type ReactNode } from 'react';
import { burstFrom } from './effects';
import { nextButtonRow } from './nextButtonRow';

export function RatingScale({ label, value, options, choose, className = 'confidence-scale' }: {
  label: string;
  value?: number;
  options: { value: number; label: string; content: ReactNode }[];
  choose: (value: number) => void;
  className?: string;
}) {
  const hintId = useId();
  const [focused, setFocused] = useState<number>();
  const tabStop = focused ?? (options.some(o => o.value === value) ? value : options[0].value);
  return <>
    <div className={className} role="toolbar" aria-label={label} aria-describedby={hintId}
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(undefined); }}>
      {options.map((option, index) => <button type="button" key={option.value} aria-label={option.label}
        aria-pressed={value === option.value} tabIndex={option.value === tabStop ? 0 : -1}
        onFocus={() => setFocused(option.value)}
        onClick={event => { choose(option.value); burstFrom(event.currentTarget, 'spark', { count: 7, spread: 44, lift: 10 }); }}
        onKeyDown={event => {
          if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
          const buttons = event.currentTarget.parentElement?.querySelectorAll('button');
          if (!buttons) return;
          const positions: Partial<Record<string, number>> = {
            ArrowLeft: Math.max(0, index - 1), ArrowRight: Math.min(options.length - 1, index + 1),
            Home: 0, End: options.length - 1,
          };
          const position = positions[event.key];
          const target = event.key === 'ArrowUp' || event.key === 'ArrowDown'
            ? nextButtonRow(event.currentTarget, buttons, event.key === 'ArrowUp' ? -1 : 1)
            : position === undefined ? undefined : buttons[position];
          if (target) { event.preventDefault(); target.focus(); }
        }}>{option.content}</button>)}
    </div>
    <p className="confidence-key-hint" id={hintId}>ใช้ปุ่ม ← → เลื่อนระดับ หรือ ↑ ↓ เพื่อข้ามแถว แล้วกด Enter เพื่อเลือก</p>
  </>;
}
