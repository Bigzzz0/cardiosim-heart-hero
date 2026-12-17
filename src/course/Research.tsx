import { isPrototypeOwner } from '../backend/session';
import { useState } from 'react';
import { rounds, type CourseSession } from './session';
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
  const [data, setData] = useState<CourseSession[]>([]);
  const [message, setMessage] = useState('');
  async function unlock(file: File) {
    setData([]);
    try {
      const bytes = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
      const hash = Array.from(new Uint8Array(bytes), (n) => n.toString(16).padStart(2, '0')).join('');
      if (hash !== import.meta.env.VITE_CARDIOSIM_ADMIN_HASH) {
        setMessage('ไฟล์กุญแจไม่ตรงกับเครื่องที่ตั้งค่า');
        return;
      }
      const all = (await rounds()).filter(row => !isPrototypeOwner(row.owner));
      setData(all);
      setMessage('พบ ' + all.length + ' รอบในเบราว์เซอร์นี้');
    } catch {
      setMessage('อ่านกุญแจหรือข้อมูลในเครื่องไม่ได้');
    }
  }
  return (
    <div className="course-shell" style={{ padding: 15 }}>
      <section className="course-sheet report-sheet">
        <h1>ผู้ดูแลข้อมูลวิจัย</h1>
        <p>ใช้ไฟล์กุญแจของผู้ดูแลเพื่อส่งออกผลรวมทุกคนบนเครื่องนี้ รวมรอบที่ยังเรียนไม่จบ</p>
        <label>
          ไฟล์กุญแจ{' '}
          <input
            type="file"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void unlock(file);
            }}
          />
        </label>
        <p role="status">{message}</p>
        {data.length > 0 && <ExportButtons data={data} />}
        <a href="./" className="blue-course" style={{ marginTop: 18 }}>
          ออกจากหน้าผู้ดูแล
        </a>
      </section>
    </div>
  );
}
