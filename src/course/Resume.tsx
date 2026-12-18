import { isPrototypeOwner } from '../backend/session';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { FolderOpen, ArrowRight, X } from 'lucide-react';
import { path, rounds, start, type CourseSession } from './session';
import { readResults, checkpointKey, type Results } from '../types/courseProgress';
import { prepareFreshGameReturn } from '../types/cardioGameBridge';
import { names } from './TrailBar';

const views = { all: 'ทั้งหมด', active: 'ยังไม่จบ', results: 'ดูผล' } as const;
type View = keyof typeof views;

function roundDetail(round: CourseSession) {
  switch (round.step) {
    case 'before': return 'ความมั่นใจก่อนเรียน · ข้อ ' + (round.cursor + 1);
    case 'after': return 'ความมั่นใจหลังเรียน · ข้อ ' + (round.cursor + 1);
    case 'pre':
    case 'post':
    case 'survey': return names[path.indexOf(round.step)] + ' · ข้อ ' + (round.cursor + 1);
    case 'lessons': return 'บทเรียน · บทที่ ' + round.selectedLesson;
    case 'results': return round.telemetry.certificateDates?.length ? 'ออกเกียรติบัตรแล้ว' : 'สรุปผลการเรียน';
    default: return names[path.indexOf(round.step)];
  }
}

function legacyRounds(owner: string): Results | undefined {
  const results = readResults(owner);
  if (Object.keys(results).length) return results;
  try {
    const checkpoints = ['cardiosim-vertical-slice', 'case-02-acute-decompensated-heart-failure'];
    if (checkpoints.some((k) => localStorage.getItem(checkpointKey(k, owner)))) return results;
  } catch {
    // Separate legacy storage can be blocked without invalidating the IndexedDB results.
  }
}

export function Resume({ resume }: { resume?: (s: CourseSession) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const search = useRef<HTMLButtonElement>(null);
  const status = useRef<HTMLDivElement>(null);
  const resultsHeading = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  const lookup = useRef(0);
  const [id, setId] = useState('');
  const [found, setFound] = useState<CourseSession[]>();
  const [legacy, setLegacy] = useState<Results>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [view, setView] = useState<View>('all');
  const feedback = error || (found && !found.length && !legacy
    ? 'ไม่พบรอบเรียน ลองตรวจรหัสหรือเปิดในเบราว์เซอร์เดิม' : '');
  const all = found ?? [];
  const groups = {
    all,
    active: all.filter((round) => round.step !== 'results'),
    results: all.filter((round) => round.step === 'results'),
  };

  // On a short screen, the search form can fill the whole dialog. Bring
  // successful matches into view without stealing focus if the user moved on.
  useLayoutEffect(() => {
    const heading = resultsHeading.current;
    if (!heading || !dialog.current?.open) return;
    if (document.activeElement !== input.current && document.activeElement !== search.current) return;
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ block: 'start' });
  }, [found, legacy]);

  // Keep an unsuccessful lookup next to the field being corrected, even when
  // the on-screen keyboard or landscape layout leaves little vertical room.
  useLayoutEffect(() => {
    const message = status.current;
    if (!feedback || !message || !dialog.current?.open) return;
    if (document.activeElement !== input.current && document.activeElement !== search.current) return;
    message.scrollIntoView({ block: 'nearest' });
  }, [feedback]);

  function reset(value: string) {
    ++lookup.current;
    setId(value);
    setView('all');
    setBusy(false);
    setFound(undefined);
    setLegacy(undefined);
    setError('');
  }

  async function find() {
    const owner = id.trim();
    // An empty owner means "all owners" in the research export API.
    if (!owner || busy || isPrototypeOwner(owner)) return;
    const request = ++lookup.current;
    setBusy(true);
    setView('all');
    setError('');
    setFound(undefined);
    setLegacy(undefined);
    try {
      const saved = await rounds(owner);
      if (request !== lookup.current) return;
      setFound(saved);
      setLegacy(legacyRounds(owner));
    } catch {
      if (request === lookup.current) setError('เปิดแฟ้มไม่ได้ ตรวจสิทธิ์จัดเก็บข้อมูลแล้วค้นหาอีกครั้ง');
    } finally {
      if (request === lookup.current) setBusy(false);
    }
  }

  function review(key: string) {
    const { telemetry } = start({ studentId: id.trim(), name: '' });
    const launch = prepareFreshGameReturn({ student: telemetry.student, telemetry });
    if (launch === 'ready')
      location.assign('/game.html?from=web&case=' + key);
    else if (launch === 'pending')
      setError('ยังเปิดเคสทบทวนในแท็บนี้ไม่ได้ กรุณาจัดการผลเคสที่ค้าง หรือเปิดเกมในแท็บใหม่');
    else setError('เปิดประวัติไม่ได้ กรุณาอนุญาตการจัดเก็บข้อมูล');
  }

  return (
    <>
      <button
        className="resume-cover"
        aria-haspopup="dialog"
        onClick={() => {
          const picker = dialog.current;
          if (!picker || picker.open) return;
          picker.showModal();
          picker.scrollTop = 0;
          input.current?.focus({ preventScroll: true });
        }}
      >
        <FolderOpen size={20} aria-hidden /> เล่นต่อ · ประวัติ
      </button>
      <dialog ref={dialog} className="round-picker" aria-labelledby={titleId} onClose={() => reset('')}>
        <header className="round-picker-heading">
          <h2 id={titleId}>แฟ้มของฉัน</h2>
          <button type="button" aria-label="ปิดแฟ้ม" className="round-close" onClick={() => dialog.current?.close()}>
            <X aria-hidden />
          </button>
        </header>
        <p id="resume-hint" hidden={!!feedback || busy}>ใช้รหัสเดิมในเบราว์เซอร์ที่เริ่มเล่น</p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void find();
          }}
        >
          <div ref={status} id="resume-feedback" role="status" className="round-status" data-feedback={!!feedback || undefined}>
            {feedback || (busy ? 'กำลังเปิดแฟ้ม…' : null)}
          </div>
          <label htmlFor="resume-id">รหัสนักศึกษา</label>
          <input
            ref={input}
            id="resume-id"
            required
            maxLength={80}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            aria-describedby={feedback ? 'resume-feedback' : 'resume-hint'}
            value={id}
            onChange={(e) => reset(e.target.value)}
          />
          <button ref={search} className="resume-find" disabled={!id.trim()} aria-disabled={busy || undefined}>
            {busy ? 'กำลังค้นหา…' : 'ค้นหารอบเรียน'}
          </button>
        </form>
        {(!!found?.length || legacy) && (
          <h3 className="round-results-heading" ref={resultsHeading} tabIndex={-1}>
            {found?.length ? 'พบ ' + found.length + ' รอบ · ล่าสุดอยู่บนสุด' : 'พบรอบเดิมสำหรับทบทวน'}
          </h3>
        )}
        {groups.active.length > 0 && groups.results.length > 0 && (
          <div className="round-views" role="group" aria-label="กรองรอบเรียน">
            {(Object.keys(views) as View[]).map((key) => (
              <button key={key} type="button" aria-pressed={view === key} onClick={() => setView(key)}>
                {views[key]} {groups[key].length}
              </button>
            ))}
          </div>
        )}
        {groups[view].map((s) => {
          const index = path.indexOf(s.step);
          return (
            <button className="round-link" key={s.id} data-complete={s.step === 'results'} onClick={() => resume?.(s)}>
              <span className="round-ticket">
                <strong>{s.telemetry.student.name} · {s.step === 'results' ? 'ดูผล' : 'เล่นต่อ'}</strong>
                <span>{index + 1}/{path.length} · {roundDetail(s)}</span>
                <time dateTime={s.updated}>{new Date(s.updated).toLocaleString('th-TH')}</time>
                <progress value={index + 1} max={path.length} aria-label="ขั้นตอนปัจจุบัน" />
              </span>
              <ArrowRight size={18} aria-hidden />
            </button>
          );
        })}
        {legacy && (
          <>
            <p>รอบเดิมสำหรับทบทวน · แยกจากรอบวิจัย</p>
            {(['case-01', 'case-02'] as const).map((k, i) => (
              <button key={k} onClick={() => review(k)}>
                เคส {i + 1} · {legacy[k]?.demoScore ?? 'ทบทวน'}
              </button>
            ))}
          </>
        )}
      </dialog>
    </>
  );
}
