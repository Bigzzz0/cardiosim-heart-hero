import { useCallback, useEffect, useRef, useState } from 'react';
import { localResearchRounds, type CourseSession } from './session';
import { download, downloadRoundCounts, type ResearchExportOptions } from '../services/researchExporter';
import './research-options.css';

const idleMs = 5 * 60_000;
const warningMs = 60_000;

export function ExportButtons({ data, research }: { data: CourseSession[]; research?: ResearchExportOptions }) {
  // Raw JSON is a research export, not a player-facing course report.
  const formats: ReadonlyArray<'csv' | 'json'> = research ? ['csv', 'json'] : ['csv'];
  return (
    <div className="end-actions">
      {formats.map((ext) => (
        <button key={ext} className="blue-course" disabled={!data.length} onClick={() => download(data, ext, research)}>
          ดาวน์โหลด {ext.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
function ResearchDownloads({ data, canContinue }: { data: CourseSession[]; canContinue: () => boolean }) {
  const [includeSubmittedFeedback, setIncludeSubmittedFeedback] = useState(false);
  const [resultsOnly, setResultsOnly] = useState(false);
  const detail = resultsOnly ? data.filter(s => s.step === 'results') : data;
  const counts = (
    <section className="research-counts" aria-labelledby="research-counts-heading">
      <h2 id="research-counts-heading">เฉพาะจำนวนรอบ</h2>
      <p>ถ้าต้องการแค่นับรอบ ให้ใช้ไฟล์นี้ มีเพียงยอดรวม จำนวนรอบที่ถึงหน้าผล และจำนวนรอบที่ยังไม่ถึงหน้าผล ไม่นับเป็นจำนวนคนและไม่มีข้อมูลรายบุคคล</p>
      <button type="button" className="blue-course" onClick={() => downloadRoundCounts(data, canContinue)}>ดาวน์โหลดจำนวนรอบ (CSV)</button>
    </section>
  );
  if (!data.length) return <>{counts}<p>ไม่มีรอบหลักสูตรในขอบเขตวิจัย จึงไม่มีไฟล์รายละเอียดรายรอบ</p></>;
  return <>
    {counts}
    <h2>รายละเอียดรายรอบ</h2>
    <p>ไฟล์รายละเอียดมีชื่อ รหัสนักศึกษา สถาบัน และคำตอบรายบุคคล</p>
    <div className="research-feedback-option">
      <label>
        <input type="checkbox" checked={resultsOnly} aria-describedby="research-round-scope"
          onChange={e => setResultsOnly(e.target.checked)} /> ส่งออกเฉพาะรอบที่ถึงหน้าผล
      </label>
      <p id="research-round-scope" aria-live="polite">{resultsOnly
        ? detail.length ? `ไฟล์รายละเอียดจะมี ${detail.length} จาก ${data.length} รอบ ไม่รวมรอบที่ยังไม่ถึงหน้าผล`
          : 'ยังไม่มีรอบที่ถึงหน้าผล จึงไม่มีไฟล์รายละเอียดให้ดาวน์โหลด'
        : `ไฟล์รายละเอียดจะมีทั้ง ${data.length} รอบ รวมรอบที่ยังไม่ถึงหน้าผล`}</p>
    </div>
    <div className="research-feedback-option">
      <label>
        <input type="checkbox" checked={includeSubmittedFeedback} aria-describedby="research-feedback-help"
          onChange={e => setIncludeSubmittedFeedback(e.target.checked)} /> รวมข้อเสนอแนะที่ผู้เรียนส่งแล้ว
      </label>
      <p id="research-feedback-help">ถ้าไม่เลือก ไฟล์รายละเอียดทั้ง CSV และ JSON จะเว้นช่องข้อเสนอแนะไว้ ข้อความที่ผู้เรียนยังไม่ได้กดส่งจะไม่รวมในไฟล์</p>
    </div>
    <ExportButtons data={detail} research={{ includeSubmittedFeedback, resultsOnly, canContinue }} />
  </>;
}
export function Research() {
  const verifier = import.meta.env.VITE_CARDIOSIM_ADMIN_HASH;
  const configured = typeof verifier === 'string' && /^[0-9a-f]{64}$/i.test(verifier);
  return (
    <div className="course-shell research-page">
      <section className="course-sheet report-sheet">
        <h1>ผู้ดูแลข้อมูลวิจัย</h1>
        <p>ส่งออกเฉพาะรอบหลักสูตรในเบราว์เซอร์นี้ รวมรอบที่ยังเรียนไม่จบ ไม่รวมรอบบัญชี KKU/Gmail หรือ Guest</p>
        {!configured ? (
          <p role="status">เว็บชุดนี้ยังไม่ได้ตั้งค่ากุญแจวิจัย จึงส่งออกไม่ได้ ไม่ต้องเลือกไฟล์กุญแจ ให้ผู้ดูแลตั้งค่าก่อนสร้างเว็บชุดใหม่</p>
        ) : typeof globalThis.crypto?.subtle?.digest !== 'function' ? (
          <p role="status">หน้านี้ตรวจไฟล์กุญแจไม่ได้ ต้องใช้เบราว์เซอร์ที่รองรับผ่าน HTTPS หรือ localhost ข้อมูลรอบเรียนอยู่กับที่อยู่เว็บและโปรไฟล์เบราว์เซอร์เดิม</p>
        ) : <ResearchAccess verifier={verifier.toLowerCase()} />}
        <a href="./" className="blue-course research-exit">
          ออกจากหน้าผู้ดูแล
        </a>
      </section>
    </div>
  );
}

function ResearchAccess({ verifier }: { verifier: string }) {
  const [access, setAccess] = useState<{ phase: 'locked' | 'checking' | 'open'; data: CourseSession[]; message: string }>({
    phase: 'locked', data: [], message: '',
  });
  const generation = useRef(0);
  const keyInput = useRef<HTMLInputElement>(null);
  const expiringControls = useRef<HTMLDivElement>(null);
  const deadline = useRef(0);
  const renew = useRef<(() => void) | undefined>(undefined);
  const [idleWarning, setIdleWarning] = useState(false);
  const lock = useCallback((idle = false) => {
    ++generation.current;
    deadline.current = 0;
    setIdleWarning(false);
    setAccess({ phase: 'locked', data: [], message: idle
      ? 'ล็อกข้อมูลวิจัยแล้วเนื่องจากไม่มีการใช้งาน 5 นาที เลือกไฟล์กุญแจอีกครั้งเพื่อใช้งานต่อ'
      : 'ล็อกแล้ว เลือกไฟล์กุญแจอีกครั้งเพื่อส่งออกข้อมูล' });
    if (idle && !document.hidden && expiringControls.current?.contains(document.activeElement)) {
      keyInput.current?.focus({ preventScroll: true });
    }
  }, []);
  useEffect(() => {
    const onVisibility = () => { if (document.hidden) lock(); };
    const onPageHide = () => lock();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      ++generation.current;
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, [lock]);
  // Recheck the wall-clock deadline when the browser wakes or a confirmation
  // closes. A timer alone can be paused while the browser is not running.
  const canExport = useCallback(() => {
    if (document.hidden) { lock(); return false; }
    if (!deadline.current) return false;
    if (Date.now() >= deadline.current) { lock(true); return false; }
    return true;
  }, [lock]);
  useEffect(() => {
    if (access.phase !== 'open') return;
    let timer: number;
    const generationAtOpen = generation.current;
    function schedule() {
      if (generationAtOpen !== generation.current || !canExport()) return;
      const left = deadline.current - Date.now();
      const near = left <= warningMs;
      setIdleWarning(near);
      window.clearTimeout(timer);
      timer = window.setTimeout(schedule, Math.max(0, near ? left : left - warningMs));
    }
    function extend() {
      if (generationAtOpen !== generation.current || !canExport()) return;
      deadline.current = Date.now() + idleMs;
      schedule();
    }
    // Deliberate interaction keeps the screen open; mere pointer movement does not.
    const useScreen = (e: Event) => { if (e.isTrusted) extend(); };
    renew.current = extend;
    schedule();
    document.addEventListener('click', useScreen, true); // Includes assistive-technology activation.
    document.addEventListener('pointerdown', useScreen, true);
    document.addEventListener('keydown', useScreen, true);
    return () => {
      renew.current = undefined;
      window.clearTimeout(timer);
      document.removeEventListener('click', useScreen, true);
      document.removeEventListener('pointerdown', useScreen, true);
      document.removeEventListener('keydown', useScreen, true);
    };
  }, [access.phase, canExport]);
  async function unlock(file: File) {
    if (document.hidden) { lock(); return; }
    const current = ++generation.current;
    deadline.current = 0;
    setIdleWarning(false);
    // The setup tool creates exactly 32 raw bytes. A mistaken document
    // selection must not cause the browser to read its contents to hash it.
    if (file.size !== 32) {
      setAccess({ phase: 'locked', data: [], message: 'ไฟล์กุญแจต้องมีขนาด 32 ไบต์ ระบบไม่ได้อ่านเนื้อหาไฟล์ที่เลือก' });
      return;
    }
    const stillChecking = () => generation.current === current && !document.hidden;
    setAccess({ phase: 'checking', data: [], message: 'กำลังตรวจไฟล์กุญแจ…' });
    try {
      const bytes = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
      if (!stillChecking()) return;
      const hash = Array.from(new Uint8Array(bytes), (n) => n.toString(16).padStart(2, '0')).join('');
      if (hash !== verifier) {
        setAccess({ phase: 'locked', data: [], message: 'ไฟล์กุญแจไม่ตรงกับเครื่องที่ตั้งค่า' });
        return;
      }
      const all = await localResearchRounds();
      if (stillChecking()) {
        deadline.current = Date.now() + idleMs;
        setAccess({ phase: 'open', data: all, message: 'พบ ' + all.length + ' รอบในเบราว์เซอร์นี้' });
      }
    } catch {
      if (stillChecking()) setAccess({ phase: 'locked', data: [], message: 'อ่านกุญแจหรือข้อมูลในเครื่องไม่ได้' });
    }
  }
  return (
    <>
      <p>หน้านี้จะล็อกเมื่อสลับแท็บ ออกจากหน้า หรือไม่มีการใช้งาน 5 นาที ไฟล์ที่ดาวน์โหลดแล้วจะยังอยู่ในเครื่อง</p>
      <label className="research-key">
        ไฟล์กุญแจ{' '}
        <input
          type="file"
          ref={keyInput}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.currentTarget.value = ''; // Allow selecting the same key after relocking.
            if (file) void unlock(file);
          }}
        />
      </label>
      <p role="status">{idleWarning
        ? 'หน้าวิจัยจะล็อกภายใน 1 นาทีหากไม่มีการใช้งาน เลือกต่อเวลาเพื่อใช้งานต่อ'
        : access.message}</p>
      {access.phase !== 'locked' && (
        <div ref={expiringControls}>
          <div className="end-actions">
            {access.phase === 'open' && (
              <button type="button" className="blue-course" onClick={() => renew.current?.()}>
                ต่อเวลาอีก 5 นาที
              </button>
            )}
            <button type="button" className="blue-course" onClick={() => { lock(); keyInput.current?.focus(); }}>
              ล็อกข้อมูลวิจัย
            </button>
          </div>
          {access.phase === 'open' && <ResearchDownloads data={access.data} canContinue={canExport} />}
        </div>
      )}
    </>
  );
}
