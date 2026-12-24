import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Award, Printer, RefreshCw, X } from 'lucide-react';
import { eligible, historicalCertificate } from '../../course/eligibility';
import type { CourseSession } from '../../course/session';
import { isAccountOwner, playerFullNameFromOwner } from '../../backend/playerProfile';
import './award.css';

const template = new URL('../../course/achievement.jpg', import.meta.url).href;
// Thai vowel/tone marks and wide Latin capitals have very different ink widths.
// Fit the actual rendered name into the blank band, keeping cqw sizing for print.
function RecipientName({ name }: { name: string }) {
  const recipient = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const text = recipient.current;
    const card = text?.parentElement;
    if (!text || !card) return;
    const fit = () => {
      const width = card.clientWidth;
      if (!width) return; // The dialog or its artwork can still be hidden.
      const fits = (size: number) => {
        text.style.fontSize = size + 'cqw';
        return text.offsetHeight <= width * 0.105 && text.scrollWidth <= text.clientWidth;
      };
      if (fits(4.4)) return;
      let min = 0.7;
      let max = 4.4;
      for (let i = 0; i < 7; i++) {
        const candidate = (min + max) / 2;
        if (fits(candidate)) min = candidate;
        else max = candidate;
      }
      text.style.fontSize = min + 'cqw';
    };
    const observer = new ResizeObserver(fit);
    observer.observe(card);
    document.fonts.addEventListener('loadingdone', fit);
    window.addEventListener('beforeprint', fit);
    return () => {
      observer.disconnect();
      document.fonts.removeEventListener('loadingdone', fit);
      window.removeEventListener('beforeprint', fit);
    };
  }, [name]);
  return <strong ref={recipient}>{name}</strong>;
}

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
  const opener = useRef<HTMLButtonElement>(null);
  const printButton = useRef<HTMLButtonElement>(null);
  const retryButton = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const advanceAfterRetry = useRef(false);
  const [art, setArt] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [attempt, setAttempt] = useState(0);
  const [revealed, reveal] = useState(false);
  const history = round.telemetry.certificateDates ?? [];
  const issued = history[history.length - 1];
  const accountOwned = isAccountOwner(round.owner);
  const name = playerFullNameFromOwner(round.owner) || round.telemetry.student.name;
  const latest = useRef({ round, saved });
  latest.current = { round, saved };
  useLayoutEffect(() => {
    if (art !== 'ready' || !advanceAfterRetry.current) return;
    advanceAfterRetry.current = false;
    if (!dialog.current?.open) return;
    const print = printButton.current;
    (print && !print.disabled ? print : closeButton.current)?.focus({ preventScroll: true });
  }, [art]);
  if (!eligible(round)) return null;
  const image = new URL(template);
  if (attempt) image.searchParams.set('retry', String(attempt));
  const date = (v: string) =>
    new Date(v).toLocaleDateString('th-TH', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'Asia/Bangkok',
    });
  async function open() {
    if (!latest.current.saved || !eligible(latest.current.round)) return;
    if (!issued)
      try {
        await issue(new Date().toISOString());
      } catch {
        return;
      }
    // The successful write resolves before React necessarily paints saved=true.
    // Open once; the print control remains disabled until that paint completes.
    if (!eligible(latest.current.round)) return;
    reveal(Boolean(issued));
    dialog.current?.showModal();
  }
  return (
    <>
      <button ref={opener} disabled={!saved} className="primary-course receive-cert" onClick={open}>
        <Award />
        {issued ? 'พิมพ์เกียรติบัตรอีกครั้ง' : 'รับเกียรติบัตร'}
      </button>
      {issued && <small>ออกเมื่อ {date(issued)}</small>}
      {historicalCertificate(round) && <small>เกียรติบัตรเดิมที่ออกก่อนใช้เกณฑ์คะแนนรายเคส ยังคงเปิดและพิมพ์ได้</small>}
      {createPortal(
        <dialog
          ref={dialog}
          className="award-dialog"
          data-revealed={revealed}
          onPointerDown={() => reveal(true)}
          onKeyDown={() => reveal(true)}
          // A first certificate waits for its date to save. The temporarily
          // disabled opener is no longer the dialog's native return target.
          onClose={() => opener.current?.focus({ preventScroll: true })}
          aria-label="เกียรติบัตร CardioSim"
        >
          <div className="award-tools">
            {accountOwned && (
              <p className="award-name-note">
                ชื่อบนเกียรติบัตร: <strong>{name}</strong>
                <span> · เปลี่ยนชื่อได้ที่ปุ่ม “ตั้งค่า” ในหน้าแรก</span>
              </p>
            )}
            <div className="award-actions">
              <button
                className="primary-course"
                ref={printButton}
                disabled={art !== 'ready' || !saved || !issued}
                onClick={() => {
                  if (latest.current.saved && latest.current.round.telemetry.certificateDates?.length &&
                      art === 'ready' && eligible(latest.current.round)) window.print();
                }}
              >
                <Printer size={18} />
                พิมพ์ / บันทึก PDF
              </button>
              <button ref={closeButton} className="blue-course" onClick={() => dialog.current?.close()}>
                <X size={16} />
                ปิด
              </button>
            </div>
          </div>
          {art !== 'ready' && (
            <div className="award-status">
              {art === 'failed'
                ? <p role="alert">โหลดภาพเกียรติบัตรไม่ได้ ลองใหม่ได้โดยใช้วันออกเดิม</p>
                : <p role="status">กำลังเตรียมเกียรติบัตร…</p>}
              {(art === 'failed' || attempt > 0) && (
                <button
                  ref={retryButton}
                  type="button"
                  className="blue-course"
                  aria-disabled={art === 'loading'}
                  onClick={() => {
                    if (art !== 'failed') return;
                    setArt('loading');
                    setAttempt((n) => n + 1);
                  }}
                >
                  <RefreshCw size={18} aria-hidden /> โหลดภาพอีกครั้ง
                </button>
              )}
            </div>
          )}
          {art === 'ready' && <div className="award-envelope" aria-hidden="true"><Award size={50}/></div>}
          <div id="certificate-canvas" hidden={art !== 'ready'}>
            <img
              key={attempt}
              src={image.href}
              alt="เกียรติบัตร CardioSim มหาวิทยาลัยขอนแก่น"
              onLoad={() => {
                // Only replace focus when the successful retry removes its own button.
                advanceAfterRetry.current = !!retryButton.current && document.activeElement === retryButton.current;
                setArt('ready');
              }}
              onError={() => setArt('failed')}
            />
            <RecipientName name={name} />
            <span>{issued && date(issued)}</span>
          </div>
        </dialog>,
        document.body,
      )}
    </>
  );
}
