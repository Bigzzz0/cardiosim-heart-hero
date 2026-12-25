import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, Trash2 } from 'lucide-react';
import { AnimatedNurse } from '../components/ui/AnimatedNurse';
import { NameForm } from '../components/common/NameForm';
import { PulseLine } from '../course/PlayerTheme';
import { nameProblem } from '../course/playerName';
import './entry.css';
import './name-step.css';

const lines = {
  first: 'ก่อนเข้าเวร ขอชื่อ–นามสกุลหน่อยนะคะ พี่จะเขียนลงเกียรติบัตรให้',
  guest: 'ขอชื่อ–นามสกุลก่อนเริ่มเวรนะคะ เล่นจบแล้วจะได้เกียรติบัตรชื่อของคุณ',
  edit: 'แก้ชื่อได้เลยค่ะ เกียรติบัตรใบต่อไปจะใช้ชื่อนี้',
};

/** The nurse asks for the certificate name: after a first sign-in, before a guest starts, or from the profile. */
export function NameStep({ mode, initial, onConfirm, onLater, onBack, onForget }: {
  mode: keyof typeof lines; initial: string; onConfirm: (name: string) => void;
  onLater?: () => void; onBack?: () => void; onForget?: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [ready, setReady] = useState(!nameProblem(initial));
  // On a phone, opening the keyboard at once would cover the nurse and the certificate.
  const [typing] = useState(() => matchMedia('(pointer: fine)').matches);
  useEffect(() => {
    window.scrollTo(0, 0);
    if (!typing) heading.current?.focus({ preventScroll: true });
  }, []);
  return <main className="backend-entry player-view be-login name-step" data-name-step={mode} aria-labelledby="name-step-title"
    onKeyDown={event => { if (event.key === 'Escape') onBack?.(); }}>
    <div className="be-shell be-welcome">
      <div className="be-scene">
        <i className="be-glint" aria-hidden="true" />
        <PulseLine />
        <div className="be-host" aria-hidden="true"><AnimatedNurse excited={ready} flip /></div>
        <div className="be-counter">
          <p aria-live="polite"><b>พี่พยาบาล</b>{ready && mode !== 'edit'
            ? 'เขียนให้แล้วค่ะ ดูตัวสะกดบนใบอีกครั้ง ถ้าถูกแล้วกดใช้ชื่อนี้ได้เลย' : lines[mode]}</p>
        </div>
      </div>
      <section className="be-access name-card">
        <h1 id="name-step-title" ref={heading} tabIndex={-1} className="game-ribbon">ชื่อบนเกียรติบัตร</h1>
        <NameForm initial={initial} autoFocus={typing} onReady={setReady} onConfirm={onConfirm}
          confirm={<><Check aria-hidden />{mode === 'edit' ? 'บันทึกชื่อ' : mode === 'guest' ? 'ใช้ชื่อนี้ เริ่มเล่น' : 'ใช้ชื่อนี้'}</>}
          actions={<>
            {onLater && <button type="button" data-name-later onClick={onLater}>ไว้ทีหลัง</button>}
            {onBack && <button type="button" data-name-back onClick={onBack}>
              {mode === 'edit' ? 'ยกเลิก' : <><ArrowLeft aria-hidden />กลับ</>}</button>}
          </>} />
        {onForget && <button type="button" className="name-forget" data-name-forget onClick={onForget}><Trash2 aria-hidden />ลบชื่อออกจากเครื่องนี้</button>}
      </section>
    </div>
  </main>;
}
