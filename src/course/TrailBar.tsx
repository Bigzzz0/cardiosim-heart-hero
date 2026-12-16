import { Settings } from './Settings';
import {
  BookOpen,
  ClipboardList,
  Check,
  Home,
  HeartPulse,
  LockKeyhole,
  Medal,
  Stethoscope,
  Star,
  ChartColumn,
} from 'lucide-react';
import { path, type Step } from './session';
export const names = [
  'ก่อนเรียน',
  'ความมั่นใจ',
  'บทเรียน',
  'ดูแลผู้ป่วย',
  'ผลภารกิจ',
  'หลังเรียน',
  'ความมั่นใจ',
  'ความพึงพอใจ',
  'รางวัล',
];
const icons = [
  ClipboardList,
  HeartPulse,
  BookOpen,
  Stethoscope,
  ChartColumn,
  ClipboardList,
  HeartPulse,
  Star,
  Medal,
];
export function TrailBar({
  step,
  student,
  status,
  home,
  redraw,
}: {
  redraw: () => void;
  step: Step;
  student: string;
  status: string;
  home: () => void;
}) {
  const current = path.indexOf(step);
  return (
    <header className="trail-bar">
      <button onClick={home} aria-label="กลับหน้าหลัก" disabled={status !== 'saved'}>
        <Home size={21} />
      </button>
      <div className="trail-person">
        <strong>{student}</strong>
        <small role="status">
          {status === 'saved' ? '✓ บันทึกแล้ว' : status === 'saving' ? 'กำลังบันทึก…' : 'ยังไม่บันทึก'}
        </small>
      </div>
      <ol key={step} aria-label="เส้นทางการเรียน">
        {path.map((id, i) => {
          const Icon = i < current ? Check : icons[i];
          return (
            <li
              key={id}
              className={i === current ? 'here' : i < current ? 'done' : ''}
              aria-current={i === current ? 'step' : undefined}
              title={names[i]}
            >
              <Icon size={19} />
              {i > current && <LockKeyhole size={11} />}
              <span>{names[i]}</span>
            </li>
          );
        })}
      </ol>
      <b aria-live="polite" aria-label={names[current]}>
        {current + 1} / {path.length}
      </b>
      <Settings redraw={redraw} />
    </header>
  );
}
