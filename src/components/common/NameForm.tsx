import { useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { CircleAlert, ShieldCheck } from 'lucide-react';
import { burstFrom } from '../../course/effects';
import { cleanName, nameLimit, nameMessage, nameProblem } from '../../course/playerName';
import { playCue } from '../../game/systems/sfx';
import { CertificateFace } from './CertificateFace';
import './name-form.css';

const preview = new URL('../../course/achievement-preview.webp', import.meta.url).href;
export const namePrivacy = 'ชื่อเก็บไว้ในเครื่องนี้เท่านั้น ไม่ส่งขึ้นเซิร์ฟเวอร์';

/** Asks for one name while writing it onto the real certificate. `actions` sit beside the confirm button. */
export function NameForm({ initial, confirm, note, busy, autoFocus, actions, onReady, onConfirm }: {
  initial: string; confirm: ReactNode; note?: string; busy?: boolean; autoFocus?: boolean; actions?: ReactNode;
  onReady?: (ready: boolean) => void; onConfirm: (name: string) => void;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const paper = useRef<HTMLDivElement>(null);
  const [value, setValue] = useState(initial);
  const [tried, setTried] = useState(false);
  const name = cleanName(value), problem = nameProblem(value);
  const shown = problem && (tried || problem === 'characters' || problem === 'long') ? problem : null;
  function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (problem) {
      setTried(true); playCue('error');
      input.current?.focus();
      return;
    }
    playCue('seal-folder');
    burstFrom(paper.current, 'confetti', { count: 26, spread: 190, lift: 90 });
    onConfirm(name);
  }
  return <form className="name-form" onSubmit={submit} noValidate data-ready={!problem}>
    <div className="name-paper" ref={paper} aria-hidden="true">
      <CertificateFace name={name.slice(0, 160) || 'ชื่อ–นามสกุลของคุณ'} sample={!name}>
        <img src={preview} width={960} height={679} alt="" />
      </CertificateFace>
      <small>ตัวอย่างเกียรติบัตร</small>
    </div>
    <label htmlFor={id}>ชื่อ–นามสกุล <small>ภาษาไทยหรืออังกฤษ</small></label>
    <div className="name-field">
      <input ref={input} id={id} name="name" data-name-input autoFocus={autoFocus} autoComplete="name" autoCapitalize="words"
        spellCheck={false} enterKeyHint="done" maxLength={200} placeholder="เช่น นางสาวใจดี รักพยาบาล" value={value}
        aria-invalid={shown ? true : undefined} aria-describedby={id + '-note' + (shown ? ` ${id}-problem` : '')}
        onChange={event => {
          setValue(event.target.value);
          onReady?.(!nameProblem(event.target.value));
        }} />
      {name.length > nameLimit - 20 && <output data-over={name.length > nameLimit}>{name.length}/{nameLimit}</output>}
    </div>
    {shown && <p id={id + '-problem'} className="name-problem" role="alert"><CircleAlert aria-hidden />{nameMessage[shown]}</p>}
    <p id={id + '-note'} className="name-note"><ShieldCheck aria-hidden />{note ?? namePrivacy}</p>
    <div className="name-actions">
      <button type="submit" data-name-confirm disabled={busy}>{confirm}</button>
      {actions}
    </div>
  </form>;
}
