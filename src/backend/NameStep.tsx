import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ArrowLeft, Building2, CircleAlert, GraduationCap, ShieldCheck, Trash2, UserRound } from 'lucide-react';
import { CertificateFace } from '../components/common/CertificateFace';
import { cleanName, nameLimit, nameMessage, nameProblem } from '../course/playerName';
import { institutionLimit, schoolYears, type PlayerSchool } from '../course/playerSchool';
import { burstFrom } from '../course/effects';
import { clinicalAudio } from '../services/clinicalAudioEngine';
import { ClipboardDesk, DutyCard } from './ClipboardDesk';
import './entry.css';
import './name-step.css';

const preview = new URL('../course/achievement-preview.webp', import.meta.url).href;
type Mode = 'first' | 'guest' | 'edit';
type Field = 'name' | 'institution' | 'year';

const greeting: Record<Mode, string> = {
  first: 'ก่อนเข้าเวร ขอทำบัตรนักศึกษาหน่อยนะคะ ชื่อนี้จะไปอยู่บนเกียรติบัตรให้เลย',
  guest: 'ขอทำบัตรนักศึกษาก่อนเข้าเวรนะคะ ชื่อนี้จะอยู่กับคุณตลอดรอบเลย',
  edit: 'แก้บัตรได้เลยค่ะ เกียรติบัตรใบต่อไปจะใช้ชื่อนี้',
};
const ready: Record<Mode, string> = {
  first: 'บัตรพร้อมแล้วค่ะ ดูตัวสะกดอีกครั้ง แล้วกดหัวใจได้เลย',
  guest: 'บัตรพร้อมแล้วค่ะ กดหัวใจแล้วเข้าเวรกันเลย',
  edit: 'เรียบร้อยค่ะ ดูตัวสะกดอีกครั้ง แล้วกดหัวใจเพื่อบันทึก',
};
const asking: Record<Field, string> = {
  name: 'พิมพ์ชื่อ–นามสกุล ภาษาไทยหรืออังกฤษก็ได้ค่ะ',
  institution: 'เรียนอยู่ที่ไหนคะ ช่องนี้ข้ามได้ค่ะ',
  year: 'ตอนนี้อยู่ชั้นปีไหนคะ ข้ามได้เหมือนกันค่ะ',
};
const confirmLabel: Record<Mode, string> = { first: 'เข้าเวร', guest: 'เริ่มเล่น', edit: 'บันทึก' };

/** The student card, filled in once: after a first sign-in, before a guest starts, or from the profile. */
export function NameStep({ mode, initial, school, onConfirm, onLater, onBack, onForget }: {
  mode: Mode; initial: string; school: PlayerSchool;
  onConfirm: (name: string, school: PlayerSchool) => void;
  onLater?: (school: PlayerSchool) => void; onBack?: () => void; onForget?: () => void;
}) {
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const heart = useRef<HTMLButtonElement>(null);
  const [value, setValue] = useState(initial);
  const [institution, setInstitution] = useState(school.institution);
  const [year, setYear] = useState(school.year);
  const [focus, setFocus] = useState<Field | null>(null);
  const [tried, setTried] = useState(0);
  // On a phone, opening the keyboard at once would cover the nurse and the card.
  const [typing] = useState(() => matchMedia('(pointer: fine)').matches);
  useEffect(() => {
    window.scrollTo(0, 0);
    if (!typing) heading.current?.focus({ preventScroll: true });
  }, []);

  const name = cleanName(value), problem = nameProblem(value);
  const shown = problem && (tried || problem === 'characters' || problem === 'long') ? problem : null;
  const answers = { institution, year };
  const filled = Number(!problem) + Number(Boolean(institution.trim())) + Number(Boolean(year));
  const line = shown ? nameMessage[shown] : problem ? focus && focus !== 'name' ? asking[focus] : value ? asking.name : greeting[mode]
    : focus && focus !== 'name' && !answers[focus].trim() ? asking[focus] : ready[mode];

  function submit(event: FormEvent) {
    event.preventDefault();
    if (problem) {
      setTried(count => count + 1);
      clinicalAudio.cue('wrong');
      input.current?.focus();
      return;
    }
    clinicalAudio.cue('stage');
    burstFrom(heart.current, 'confetti', { count: 26, spread: 190, lift: 90 });
    onConfirm(name, answers);
  }
  const field = (key: Field) => ({
    onFocus: () => setFocus(key), onBlur: () => setFocus(now => now === key ? null : now),
  });

  return <main className="backend-entry player-view be-login name-step" data-name-step={mode} aria-labelledby="name-step-title"
    onKeyDown={event => { if (event.key === 'Escape') onBack?.(); }}>
    <ClipboardDesk line={line} live excited={!problem} tone={shown ? 'alert' : problem ? 'normal' : 'happy'}
      // Guest rounds do not issue certificates, so a guest is not shown one.
      prop={mode !== 'guest' && <div className="cb-award" data-ready={!problem || undefined} aria-hidden="true">
        <CertificateFace name={name.slice(0, 160) || 'ชื่อ–นามสกุลของคุณ'} sample={!name}>
          <img src={preview} width={960} height={679} alt="" />
        </CertificateFace>
        <small>ตัวอย่างเกียรติบัตร</small>
      </div>}>
      <form className="cb-paper" onSubmit={submit} noValidate>
        <DutyCard owner="บัตรนักศึกษาพยาบาล" pill={problem ? 'WARD 01' : 'พร้อมแล้ว ♥'} ready={!problem}
          meter={{ value: filled, max: 3, label: `${filled}/3 ช่อง` }}>
          <h1 id="name-step-title" ref={heading} tabIndex={-1}>{mode === 'edit' ? 'แก้ข้อมูลบนบัตร' : 'ทำบัตรก่อนเข้าเวร'}</h1>
          <p className="cb-owner">{name && !problem ? name : mode === 'guest' ? 'ชื่อนี้ใช้ตลอดรอบ' : 'ชื่อนี้ใช้บนเกียรติบัตร'}</p>
        </DutyCard>
        <div className="cb-field">
          <label htmlFor={id + 'name'}><i aria-hidden="true">01</i>ชื่อ–นามสกุล<Mark done={!problem} wrong={Boolean(shown)}>จำเป็น *</Mark></label>
          <div className="cb-input" key={tried} data-state={shown ? 'wrong' : problem ? undefined : 'done'}>
            <span className="cb-badge" data-ink="pink" aria-hidden="true"><UserRound /></span>
            <input ref={input} id={id + 'name'} name="name" data-name-input required autoFocus={typing || tried > 0} autoComplete="name" autoCapitalize="words"
              spellCheck={false} enterKeyHint="next" maxLength={200} placeholder="เช่น นางสาวใจดี รักพยาบาล" value={value}
              aria-invalid={shown ? true : undefined} aria-describedby={id + 'note' + (shown ? ` ${id}problem` : '')}
              onChange={event => setValue(event.target.value)} {...field('name')} />
            {name.length > nameLimit - 20 && <output data-over={name.length > nameLimit || undefined}>{name.length}/{nameLimit}</output>}
          </div>
          {shown && <p id={id + 'problem'} className="cb-problem" role="alert"><CircleAlert aria-hidden />{nameMessage[shown]}</p>}
        </div>
        <div className="cb-field">
          <label htmlFor={id + 'school'}><i aria-hidden="true">02</i>สถาบันการศึกษา<Mark done={Boolean(institution.trim())}>ไม่บังคับ</Mark></label>
          <div className="cb-input" data-state={institution.trim() ? 'done' : undefined}>
            <span className="cb-badge" data-ink="mint" aria-hidden="true"><Building2 /></span>
            <input id={id + 'school'} name="institution" data-institution-input autoComplete="organization" enterKeyHint="next"
              maxLength={institutionLimit} placeholder="เช่น มหาวิทยาลัยขอนแก่น" value={institution}
              onChange={event => setInstitution(event.target.value)} {...field('institution')} />
          </div>
        </div>
        <fieldset className="cb-field" {...field('year')}>
          <legend><i aria-hidden="true">03</i>ชั้นปี<Mark done={Boolean(year)}>ไม่บังคับ</Mark></legend>
          <div className="cb-years"><GraduationCap aria-hidden />
            {schoolYears.map(([key, label]) => <label key={key}>
              {/* Pressing the chosen year again clears it: the answer is optional. */}
              <input type="radio" name="year" value={key} checked={year === key}
                onChange={() => { setYear(key); clinicalAudio.cue('pick', { step: key === 'other' ? 5 : Number(key) }); }}
                onClick={() => { if (year === key) setYear(''); }} />
              <span>{label}</span>
            </label>)}
          </div>
        </fieldset>
        <div className="cb-foot">
          <p id={id + 'note'} className="cb-note"><ShieldCheck aria-hidden />ข้อมูลบนบัตรเก็บไว้ในเครื่องนี้เท่านั้น {mode === 'guest'
            ? 'ถ้าอยากรับเกียรติบัตร ให้เล่นด้วยบัญชี Google' : 'ไม่ส่งขึ้นเซิร์ฟเวอร์'}</p>
          <div className="cb-side">
            {onBack && <button type="button" data-name-back onClick={onBack}>{mode === 'edit' ? 'ยกเลิก' : <><ArrowLeft aria-hidden />กลับ</>}</button>}
            {onLater && <button type="button" data-name-later onClick={() => onLater(answers)}>ไว้ทีหลัง</button>}
            {onForget && <button type="button" className="cb-forget" data-name-forget onClick={onForget}><Trash2 aria-hidden />ลบข้อมูลบนบัตร</button>}
          </div>
        </div>
        <button ref={heart} type="submit" className="cb-heart" data-name-confirm data-ready={!problem || undefined}>
          <HeartArt /><span>{confirmLabel[mode]}</span>
        </button>
      </form>
    </ClipboardDesk>
  </main>;
}

function Mark({ done, wrong, children }: { done: boolean; wrong?: boolean; children: ReactNode }) {
  return <em aria-hidden="true" data-state={wrong ? 'wrong' : done ? 'done' : undefined}>{done ? '✓ กรอกแล้ว' : children}</em>;
}

/** The pink heart from the login clipboard, drawn blank so each page can put its own word on it. */
function HeartArt() {
  return <svg viewBox="0 0 168 156" aria-hidden="true">
    <defs><linearGradient id="cb-heart-fill" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stopColor="#ff9fd2" /><stop offset=".55" stopColor="#f56bb3" /><stop offset="1" stopColor="#d9469a" />
    </linearGradient></defs>
    <path className="cb-heart-edge" d="M80 150C30 116 6 84 7 49 8 22 27 6 49 7c14 1 25 9 31 21C87 14 100 6 116 7c23 2 38 21 36 46-3 36-28 68-72 97Z" />
    <path fill="url(#cb-heart-fill)" stroke="#fff" strokeWidth="4" d="M80 142C35 111 13 81 14 50c1-22 16-36 35-35 15 1 26 10 31 26 6-17 18-27 35-26 19 2 31 17 29 38-3 32-25 61-64 89Z" />
    <path fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round" opacity=".85" d="M27 52c0-13 7-22 18-24" /><circle cx="29" cy="67" r="4" fill="#fff" opacity=".85" />
    <g className="cb-heart-plus"><circle cx="138" cy="126" r="22" fill="#f56bb3" stroke="#7a1d50" strokeWidth="3" /><circle cx="138" cy="126" r="18.5" fill="none" stroke="#fff" strokeWidth="3" />
      <path stroke="#fff" strokeWidth="7" strokeLinecap="round" d="M138 117v18M129 126h18" /></g>
  </svg>;
}
