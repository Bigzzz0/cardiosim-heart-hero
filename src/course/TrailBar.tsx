import { useRef } from 'react';
import { Settings } from './Settings';
import { useMusicMood } from '../services/clinicalAudioEngine';
import {
  BookOpen,
  ClipboardList,
  Check,
  ChevronDown,
  X,
  Home,
  HeartPulse,
  LockKeyhole,
  Medal,
  Stethoscope,
  Star,
  ChartColumn,
} from 'lucide-react';
import { path, type Step } from './session';
import { names } from './stepNames';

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
  cloudStatus,
  status,
  home,
}: {
  step: Step;
  student: string;
  cloudStatus?: string;
  status: string;
  home: () => void;
}) {
  const current = path.indexOf(step);
  useMusicMood('study');
  const guide = useRef<HTMLDialogElement>(null);
  const currentRow = useRef<HTMLLIElement>(null);

  function openGuide() {
    const dialog = guide.current;
    if (!dialog || dialog.open) return;
    dialog.showModal();
    // Move only the dialog, not the course behind it. The sticky heading
    // covers the top of the scroll area even when the list is already scrolled.
    const row = currentRow.current?.getBoundingClientRect();
    const header = dialog.querySelector('header')?.getBoundingClientRect();
    if (!row || !header) return;
    const bottom = dialog.getBoundingClientRect().top + dialog.clientTop + dialog.clientHeight;
    if (row.top < header.bottom || row.bottom > bottom) {
      dialog.scrollTop += (row.top + row.bottom - header.bottom - bottom) / 2;
    }
  }

  const stepTitle = (index: number) => {
    if (path[index] === 'before') return 'ความมั่นใจก่อนเรียน';
    if (path[index] === 'after') return 'ความมั่นใจหลังเรียน';
    return names[index];
  };
  return (
    <>
      <header className="trail-bar">
        <button onClick={home} aria-label="กลับหน้าหลัก" disabled={status !== 'saved'}>
          <Home size={21} />
        </button>
        <div className="trail-person">
          <strong>{student}</strong>
          <small role="status" data-saved={status === 'saved' && !cloudStatus || undefined}>
            {status === 'saved' ? cloudStatus || '✓ บันทึกแล้ว' : status === 'saving' ? 'กำลังบันทึก…' : 'ยังไม่บันทึก'}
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
                title={stepTitle(i)}
              >
                {i === current ? (
                  <button
                    className="journey-toggle"
                    aria-label={`ดูเส้นทางการเรียน · ขั้นที่ ${i + 1} จาก ${path.length} · ${stepTitle(i)}`}
                    aria-haspopup="dialog"
                    onClick={openGuide}
                  >
                    <Icon size={19} aria-hidden />
                    <span>{names[i]}</span>
                    <small>{i + 1}/{path.length}</small>
                    <ChevronDown size={16} aria-hidden />
                  </button>
                ) : (
                  <>
                    <Icon size={19} aria-hidden />
                    {i > current && <LockKeyhole size={11} aria-hidden />}
                    <span className="sr-only">{stepTitle(i)}</span>
                  </>
                )}
              </li>
            );
          })}
        </ol>
        <b aria-live="polite" aria-label={names[current]}>
          {current + 1} / {path.length}
        </b>
        <Settings />
      </header>
      <dialog ref={guide} className="journey-guide" aria-labelledby="journey-title">
        <header>
          <h2 id="journey-title">เส้นทางการเรียน</h2>
          <button type="button" aria-label="ปิดเส้นทางการเรียน" onClick={() => guide.current?.close()}>
            <X size={20} aria-hidden />
          </button>
        </header>
        <ol>
          {path.map((id, index) => {
            const Icon = index < current ? Check : icons[index];
            return (
              <li key={id} ref={index === current ? currentRow : undefined} aria-current={index === current ? 'step' : undefined}>
                <Icon size={18} aria-hidden />
                <span>{index + 1}. {stepTitle(index)}</span>
                <small>{index < current ? 'เสร็จแล้ว' : index === current ? 'ตอนนี้' : index === current + 1 ? 'ถัดไป' : ''}</small>
              </li>
            );
          })}
        </ol>
        <p>จบ 1 เคสก็ทำแบบทดสอบและแบบประเมินต่อได้ ถ้าต้องการเกียรติบัตร ให้ผ่านทั้งสองเคส เคสละ 70 คะแนนขึ้นไป</p>
      </dialog>
    </>
  );
}
