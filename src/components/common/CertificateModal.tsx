import { useLayoutEffect, useRef, useState } from 'react';
import { clinicalAudio } from '../../services/clinicalAudioEngine';
import { createPortal } from 'react-dom';
import { Award, PencilLine, Printer, RefreshCw, X } from 'lucide-react';
import { eligible, historicalCertificate } from '../../course/eligibility';
import { cleanName, isPlaceholderName, nameProblem } from '../../course/playerName';
import type { CourseSession } from '../../course/session';
import { CertificateFace } from './CertificateFace';
import { NameForm, NamePaper } from './NameForm';
import './award.css';

const template = new URL('../../course/achievement.jpg', import.meta.url).href;
export function CertificateModal({
  round,
  name: suggested,
  issue,
  saved,
}: {
  round: CourseSession;
  /** What the player already called themselves. It goes on the certificate as it is; only a missing one is asked for. */
  name: string;
  issue: (date: string, name: string) => Promise<void>;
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
  const [checking, setChecking] = useState(false);
  const [spelling, setSpelling] = useState(false);
  const [refused, setRefused] = useState(false);
  const history = round.telemetry.certificateDates ?? [];
  const receipt = round.certificate?.roundId === round.id ? round.certificate : undefined;
  const issued = receipt?.issuedAt ?? history[history.length - 1];
  const written = receipt?.name ?? round.telemetry.student.name;
  const account = round.owner.startsWith('cardiosim-account:');
  const legacyLocal = account && !receipt && Boolean(issued);
  const asked = spelling || Boolean(nameProblem(suggested));
  const complete = Boolean(issued) && !isPlaceholderName(written);
  const latest = useRef({ round, saved });
  latest.current = { round, saved };
  useLayoutEffect(() => {
    if (art !== 'ready' || !advanceAfterRetry.current) return;
    advanceAfterRetry.current = false;
    if (!dialog.current?.open) return;
    const print = printButton.current;
    (print && !print.disabled ? print : closeButton.current)?.focus({ preventScroll: true });
  }, [art]);
  useLayoutEffect(() => {
    if (!checking || !dialog.current?.open) return;
    if (!asked) dialog.current.querySelector<HTMLButtonElement>('[data-name-confirm]')?.focus({ preventScroll: true });
    else if (spelling || matchMedia('(pointer: fine)').matches) dialog.current.querySelector<HTMLInputElement>('[data-name-input]')?.focus();
  }, [checking, asked, spelling]);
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
  function open() {
    if (!latest.current.saved || !eligible(latest.current.round)) return;
    setRefused(false); setSpelling(false); setChecking(!complete); reveal(complete);
    dialog.current?.showModal();
  }
  async function write(name: string) {
    if (!latest.current.saved || !eligible(latest.current.round)) return;
    setRefused(false);
    try {
      // A certificate that already has its date only gains the missing name.
      await issue(issued ?? new Date().toISOString(), name);
    } catch {
      setRefused(true);
      return;
    }
    // The successful write resolves before React necessarily paints saved=true.
    // The print control remains disabled until that paint completes.
    if (!eligible(latest.current.round)) return dialog.current?.close();
    setChecking(false); reveal(false);
    clinicalAudio.cue('reward');
    closeButton.current?.focus({ preventScroll: true });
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
          data-revealed={checking || revealed}
          data-checking={checking || undefined}
          onPointerDown={() => reveal(true)}
          onKeyDown={() => reveal(true)}
          // A first certificate waits for its date to save. The temporarily
          // disabled opener is no longer the dialog's native return target.
          onClose={() => { setChecking(false); setSpelling(false); opener.current?.focus({ preventScroll: true }); }}
          aria-label="เกียรติบัตร CardioSim"
        >
          <div className="award-tools">
            {checking ? <h2>{asked ? 'ชื่อบนเกียรติบัตร' : 'เกียรติบัตรของคุณพร้อมแล้ว'}</h2> : <button
              className="primary-course"
              ref={printButton}
              disabled={art !== 'ready' || !saved || !issued}
              onClick={() => {
                if (latest.current.saved && (latest.current.round.certificate || latest.current.round.telemetry.certificateDates?.length) &&
                    art === 'ready' && eligible(latest.current.round)) window.print();
              }}
            >
              <Printer size={18} />
              พิมพ์ / บันทึก PDF
            </button>}
            <button ref={closeButton} className="blue-course" onClick={() => dialog.current?.close()}>
              <X size={16} />
              ปิด
            </button>
          </div>
          {checking && !asked && <div className="award-ready">
            <NamePaper name={cleanName(suggested)} />
            <p>ชื่อบนใบ <strong>{cleanName(suggested)}</strong><small>ออกแล้วแก้ชื่อบนใบนี้ไม่ได้</small></p>
            {account && <p>ชื่อบนใบและวันออกครั้งแรกจะบันทึกกับบัญชีและรอบนี้ พร้อมอีเมลบัญชี</p>}
            <div className="award-ready-actions">
              <button type="button" className="primary-course" data-name-confirm disabled={!saved} onClick={() => void write(cleanName(suggested))}>
                <Award aria-hidden />ออกเกียรติบัตร
              </button>
              <button type="button" className="blue-course" data-name-correct disabled={!saved} onClick={() => setSpelling(true)}>
                <PencilLine size={17} aria-hidden />แก้ตัวสะกด
              </button>
            </div>
          </div>}
          {checking && asked && <NameForm initial={suggested} busy={!saved} onConfirm={name => void write(name)}
            confirm={<><Award aria-hidden />ออกเกียรติบัตรชื่อนี้</>}
            note={account ? 'ชื่อบนเกียรติบัตรและวันออกครั้งแรกจะบันทึกกับบัญชีและรอบนี้ ออกแล้วแก้ชื่อไม่ได้' : 'ออกแล้วแก้ชื่อบนใบนี้ไม่ได้ · ชื่อเก็บไว้ในเครื่องนี้เท่านั้น'} />}
          {checking && refused && <p role="alert" className="award-refused">ยังยืนยันการออกเกียรติบัตรไม่ได้ ตรวจการเชื่อมต่อและสถานะการบันทึก แล้วลองออกอีกครั้ง</p>}
          {legacyLocal && <p role="note">เกียรติบัตรเดิมเก็บเฉพาะเครื่องนี้ ยังไม่มีการยืนยันวันออกจากเซิร์ฟเวอร์ โปรดเก็บ PDF ไว้</p>}
          {!checking && art !== 'ready' && (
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
          {!checking && art === 'ready' && <div className="award-envelope" aria-hidden="true"><Award size={50}/></div>}
          <CertificateFace id="certificate-canvas" hidden={checking || art !== 'ready'} name={complete ? written : ''} email={receipt?.email} date={issued && date(issued)}>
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
          </CertificateFace>
        </dialog>,
        document.body,
      )}
    </>
  );
}
