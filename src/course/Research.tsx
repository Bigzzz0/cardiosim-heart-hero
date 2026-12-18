import { useCallback, useEffect, useRef, useState } from 'react';
import { localResearchRounds, type CourseSession } from './session';
import { download } from '../services/researchExporter';

export function ExportButtons({ data }: { data: CourseSession[] }) {
  return (
    <div className="end-actions">
      {(['csv', 'json'] as const).map((ext) => (
        <button key={ext} className="blue-course" disabled={!data.length} onClick={() => download(data, ext)}>
          ดาวน์โหลด {ext.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
export function Research() {
  const [access, setAccess] = useState<{ phase: 'locked' | 'checking' | 'open'; data: CourseSession[]; message: string }>({
    phase: 'locked', data: [], message: '',
  });
  const generation = useRef(0);
  const keyInput = useRef<HTMLInputElement>(null);
  const lock = useCallback(() => {
    ++generation.current;
    setAccess({ phase: 'locked', data: [], message: 'ล็อกแล้ว เลือกไฟล์กุญแจอีกครั้งเพื่อส่งออกข้อมูล' });
  }, []);
  useEffect(() => {
    const onVisibility = () => { if (document.hidden) lock(); };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', lock);
    return () => {
      ++generation.current;
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', lock);
    };
  }, [lock]);
  async function unlock(file: File) {
    if (document.hidden) { lock(); return; }
    const current = ++generation.current;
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
      if (hash !== import.meta.env.VITE_CARDIOSIM_ADMIN_HASH) {
        setAccess({ phase: 'locked', data: [], message: 'ไฟล์กุญแจไม่ตรงกับเครื่องที่ตั้งค่า' });
        return;
      }
      const all = await localResearchRounds();
      if (stillChecking()) setAccess({ phase: 'open', data: all, message: 'พบ ' + all.length + ' รอบในเบราว์เซอร์นี้' });
    } catch {
      if (stillChecking()) setAccess({ phase: 'locked', data: [], message: 'อ่านกุญแจหรือข้อมูลในเครื่องไม่ได้' });
    }
  }
  return (
    <div className="course-shell" style={{ padding: 15 }}>
      <section className="course-sheet report-sheet">
        <h1>ผู้ดูแลข้อมูลวิจัย</h1>
        <p>ใช้ไฟล์กุญแจของผู้ดูแลเพื่อส่งออกผลรวมทุกคนบนเครื่องนี้ รวมรอบที่ยังเรียนไม่จบ</p>
        <p>หน้านี้จะล็อกเมื่อสลับแท็บหรือออกจากหน้า ไฟล์ที่ดาวน์โหลดแล้วจะยังอยู่ในเครื่อง</p>
        <label>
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
        <p role="status">{access.message}</p>
        {access.phase !== 'locked' && (
          <button type="button" className="blue-course" onClick={() => { lock(); keyInput.current?.focus(); }}>
            ล็อกข้อมูลวิจัย
          </button>
        )}
        {access.phase === 'open' && access.data.length > 0 && <ExportButtons data={access.data} />}
        <a href="./" className="blue-course" style={{ marginTop: 18 }}>
          ออกจากหน้าผู้ดูแล
        </a>
      </section>
    </div>
  );
}
