import { useState, useRef } from 'react';
import { FolderOpen, ArrowRight, X } from 'lucide-react';
import { rounds, type CourseSession } from './session';
import { readResults, checkpointKey } from '../types/courseProgress';
import { writeGameReturn } from '../types/cardioGameBridge';
import { names } from './TrailBar';
import { path, start } from './session';
export function Resume({ resume }: { resume?: (s: CourseSession) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [id, setId] = useState(''),
    [found, setFound] = useState<CourseSession[]>(),
    [error, setError] = useState('');
  const [legacy, setLegacy] = useState(false);
  async function find() {
    try {
      const owner = id.trim();
      const saved = await rounds(owner);
      setFound(saved);
      setLegacy(
        !!Object.keys(readResults(owner)).length ||
          ['cardiosim-vertical-slice', 'case-02-acute-decompensated-heart-failure'].some(
            (k) => !!localStorage.getItem(checkpointKey(k, owner)),
          ),
      );
    } catch {
      setError('เปิดข้อมูลไม่ได้ โปรดตรวจสิทธิ์จัดเก็บของเบราว์เซอร์');
    }
  }
  function review(key: string) {
    const { telemetry } = start({ studentId: id.trim(), name: '' });
    if (writeGameReturn({ student: telemetry.student, telemetry }))
      location.assign('/game.html?from=web&case=' + key);
    else setError('เปิดประวัติไม่ได้ กรุณาอนุญาตการจัดเก็บข้อมูล');
  }
  return (
    <>
      <button className="resume-cover" onClick={() => dialog.current?.showModal()}>
        <FolderOpen size={20} /> เล่นต่อ · ประวัติ
      </button>
      <dialog ref={dialog} className="round-picker" aria-label="แฟ้มของฉัน">
        <button aria-label="ปิดแฟ้ม" style={{ float: 'right' }} onClick={() => dialog.current?.close()}>
          <X />
        </button>
        <h2>แฟ้มของฉัน</h2>
        <p>ประวัติบนเบราว์เซอร์นี้</p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void find();
          }}
        >
          <label htmlFor="resume-id">รหัสนักศึกษา</label>
          <input
            id="resume-id"
            required
            pattern=".*\S.*"
            value={id}
            autoFocus
            onChange={(e) => {
              setId(e.target.value);
              setFound(undefined);
              setLegacy(false);
              setError('');
            }}
          />
          <button className="resume-find" disabled={!id.trim()}>
            ค้นหารอบเรียน
          </button>
        </form>
        <div role="status">
          {error || (found?.length === 0 && !legacy ? 'ไม่พบรอบเรียนบนเครื่องนี้' : null)}
        </div>
        {found?.map((s) => (
          <button className="round-link" key={s.id} onClick={() => resume?.(s)}>
            <span className="round-ticket">
              <strong>{s.telemetry.student?.name} · {s.step === 'results' ? 'ดูผล' : 'เล่นต่อ'}</strong>
              <span>{path.indexOf(s.step)+1}/{path.length} · {names[path.indexOf(s.step)]} · {new Date(s.updated).toLocaleString('th-TH')}</span>
              <progress value={path.indexOf(s.step)+1} max={path.length} aria-label="ขั้นตอนปัจจุบัน" />
            </span>
            <ArrowRight size={18} />
          </button>
        ))}
        {legacy && (
          <>
            <p>รอบเดิมสำหรับทบทวน · แยกจากรอบวิจัย</p>
            {(['case-01', 'case-02'] as const).map((k, i) => (
              <button key={k} onClick={() => review(k)}>
                เคส {i + 1} · {readResults(id)[k]?.demoScore ?? 'ทบทวน'}
              </button>
            ))}
          </>
        )}
      </dialog>
    </>
  );
}
