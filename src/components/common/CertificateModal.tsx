import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Award, Printer, X } from 'lucide-react';
import { eligible } from '../../course/eligibility';
import type { CourseSession } from '../../course/session';
import './award.css';

const template = new URL('../../course/achievement.jpg', import.meta.url).href;
export function CertificateModal({
  round,
  issue,
  saved,
}: {
  round: CourseSession;
  issue: (date: string) => Promise<void>;
  saved: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [ready, setReady] = useState(false);
  const [revealed, reveal] = useState(false);
  const [failed, setFailed] = useState(false);
  const history = round.telemetry.certificateDates ?? [];
  const issued = history[history.length - 1];
  const name = round.telemetry.student.name;
  if (!eligible(round)) return null;
  const date = (v: string) =>
    new Date(v).toLocaleDateString('th-TH', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'Asia/Bangkok',
    });
  async function open() {
    if (!issued)
      try {
        await issue(new Date().toISOString());
      } catch {
        return;
      }
    reveal(Boolean(issued));
    dialog.current?.showModal();
  }
  return (
    <>
      <button disabled={!saved} className="primary-course receive-cert" onClick={open}>
        <Award />
        {issued ? 'พิมพ์เกียรติบัตรอีกครั้ง' : 'รับเกียรติบัตร'}
      </button>
      {issued && <small>ออกเมื่อ {date(issued)}</small>}
      {createPortal(
        <dialog ref={dialog} className="award-dialog" data-revealed={revealed} onPointerDown={() => reveal(true)} onKeyDown={() => reveal(true)} aria-label="เกียรติบัตร CardioSim">
          <div className="award-tools">
            <button
              className="primary-course"
              disabled={!ready || !saved || !issued}
              onClick={() => {
                if (eligible(round)) window.print();
              }}
            >
              <Printer size={18} />
              พิมพ์ / บันทึก PDF
            </button>
            <button className="blue-course" onClick={() => dialog.current?.close()}>
              <X size={16} />
              ปิด
            </button>
          </div>
          {failed && <p role="alert">เปิดต้นฉบับไม่ได้ โปรดโหลดหน้าอีกครั้ง</p>}
          <div className="award-envelope" aria-hidden="true"><Award size={50}/></div>
          <div id="certificate-canvas">
            <img
              src={template}
              alt="เกียรติบัตร CardioSim มหาวิทยาลัยขอนแก่น"
              onLoad={() => setReady(true)}
              onError={() => setFailed(true)}
            />
            <strong style={{ fontSize: Math.min(4.4, 130 / Math.max(name.length, 1)) + 'cqw' }}>
              {name}
            </strong>
            <span>{issued && date(issued)}</span>
          </div>
        </dialog>,
        document.body,
      )}
    </>
  );
}
