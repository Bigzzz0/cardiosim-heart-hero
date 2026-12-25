import { forwardRef, useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { ArrowRight, Award, Check, ChevronRight, CircleCheck, Clock3, CloudDownload, FolderOpen,
  GraduationCap, HeartPulse, History, LoaderCircle, Lock, LogOut, Mail, Monitor, PencilLine, Play, Plus, ShieldCheck, UserRound } from 'lucide-react';
import { chooseFixture, googleSignInMessage, guestOwner, localFixtureAvailable, ownerOf, startGoogle, takeLoginRestore } from './session';
import type { BackendUser, ProgressRecord } from './sync';
import { path, type CourseSession } from '../course/session';
import { roundDetail } from '../course/roundDetail';
import { cleanName, nameProblem, readName, saveName } from '../course/playerName';
import { readSchool, saveSchool, schoolLine, type PlayerSchool } from '../course/playerSchool';
import { BookArt, PulseLine } from '../course/PlayerTheme';
import { SkillArt, StarArt, TrophyArt } from '../game/components/MissionRewardIllustrations';
import { cases, completedCaseKeys } from '../types/courseProgress';
import { AnimatedNurse2 } from '../game/components/AnimatedNurse2';
import { ASSETS } from '../constants/assets';
import { ClipboardDesk, DutyCard } from './ClipboardDesk';
import { NameStep } from './NameStep';
import { PracticeTransfer } from './PracticeTransfer';
import { useMusicMood } from '../services/clinicalAudioEngine';
import './entry.css';

const dateFormat = new Intl.DateTimeFormat('th-TH', { dateStyle: 'medium', timeStyle: 'short' });
function formatDate(value: string | undefined) {
  return value && Number.isFinite(Date.parse(value)) ? dateFormat.format(new Date(value)) : 'ไม่ทราบเวลา';
}

function Brand() {
  return <img className="be-logo" src="/assets/ui/web/cardiosim-logo.webp" alt="CardioSim Heart Hero Simulation" />;
}

function Guide() {
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    if (!missing) return;
    const retry = () => setMissing(false);
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, [missing]);
  return <div className="be-guide" aria-hidden="true" onErrorCapture={() => setMissing(true)}>
    {!missing && <AnimatedNurse2 framing="full" />}
  </div>;
}

function GoogleIcon() {
  return <svg aria-hidden="true" viewBox="0 0 24 24">
    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.76h3.57c2.09-1.92 3.27-4.75 3.27-8.09Z"/>
    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.76c-.98.66-2.23 1.04-3.71 1.04a6.62 6.62 0 0 1-6.23-4.56H2.09v2.84A11 11 0 0 0 12 23Z"/>
    <path fill="#FBBC05" d="M5.77 14.06a6.63 6.63 0 0 1 0-4.12V7.1H2.09a11 11 0 0 0 0 9.8Z"/>
    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.2 1.64l3.15-3.15A10.56 10.56 0 0 0 12 1a11 11 0 0 0-9.91 6.1l3.68 2.84A6.62 6.62 0 0 1 12 5.38Z"/>
  </svg>;
}

/** One way in: a numbered line on the clipboard that works like a big key. */
const Key = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { no: number; icon: ReactNode; main?: boolean }>(
  function Key({ no, icon, main, children, ...button }, ref) {
    return <button ref={ref} type="button" className="cb-key" data-main={main || undefined} {...button}>
      <span className="cb-badge" aria-hidden="true">{icon}</span>
      <i aria-hidden="true">{'0' + no}</i><span className="cb-key-label">{children}</span>
      {main ? <img src={ASSETS.ui.loginHeart} alt="" draggable={false} /> : <ChevronRight aria-hidden />}
    </button>;
  });

function score(round: CourseSession | undefined, step: 'pre' | 'post') {
  if (!round || round.sent[step] === undefined) return '–';
  const value = step === 'pre' ? round.telemetry.preTestScore : round.telemetry.postTestScore;
  return value == null ? '–' : value + '/10';
}

const milestones = [
  ['pre', 'ก่อนเรียน', <SkillArt skill="planning" />], ['lessons', 'บทเรียน', <BookArt />],
  ['cases', 'ฝึกเคส', <SkillArt skill="assessment" />], ['post', 'หลังเรียน', <StarArt earned />], ['results', 'สรุปผล', <TrophyArt />],
] as const;

function greeting(round?: CourseSession) {
  if (!round) return 'สวัสดีค่ะ พร้อมเข้าเวรแรกหรือยังคะ กดเริ่มเล่นได้เลย';
  return round.step === 'results' ? 'เก่งมากค่ะ จบรอบแล้ว ดูผลหรือเริ่มรอบใหม่ก็ได้นะคะ'
    : 'กลับมาแล้วเหรอคะ เก็บจุดเดิมไว้ให้แล้ว ไปต่อกันเลยค่ะ';
}

// The profile nickname this account chose before names moved onto the certificate.
const oldNickname = 'cardiosim.player.nickname.v1:';
function nicknameOf(user: BackendUser | null) {
  try {
    const name = cleanName(user && localStorage.getItem(oldNickname + user.id) || '');
    return nameProblem(name) ? '' : name;
  } catch { return ''; }
}
// Thai names can open with a vowel sign: skip ahead to the first consonant.
const initialOf = (name: string) => (name.replace(/^(นางสาว|นาย|นาง)\s*/, '').match(/[^เแโใไ\s\p{M}]/u)?.[0] ?? name.charAt(0)).toUpperCase();

function PracticePath({ round }: { round?: CourseSession }) {
  const index = round ? path.indexOf(round.step) : -1;
  const active = milestones.filter(([step]) => path.indexOf(step) <= index).length - 1;
  return <ol className="be-route" aria-label="เส้นทางการฝึก">
    {milestones.map(([step, label, art], i) =>
      <li key={step} data-past={i < active} data-locked={i > Math.max(active, 0)} data-next={active < 0 && i === 0} aria-current={i === active ? 'step' : undefined}>
        <span>{art}{i < active ? <i><Check aria-hidden /></i> : i > Math.max(active, 0) && <i><Lock aria-hidden /></i>}</span>{label}
      </li>)}
  </ol>;
}

function RoundSummary({ round, syncLabel }: { round?: CourseSession; syncLabel?: string }) {
  const reviewed = new Set(round?.reviewed).size;
  const completed = completedCaseKeys(round?.telemetry.caseResults ?? {});
  return <section className="be-summary" aria-labelledby="be-summary-title">
    <h2 id="be-summary-title">{round ? 'ความคืบหน้ารอบล่าสุด' : 'เส้นทางการฝึก'}
      <small role="status" className="be-sync">{syncLabel}</small>
    </h2>
    <dl>
      <div><dt><SkillArt skill="planning" />ก่อนเรียน</dt><dd>{score(round, 'pre')}</dd></div>
      <div><dt><BookArt />บทเรียนที่อ่าน</dt><dd>{reviewed}<small> / 6</small></dd></div>
      <div><dt><SkillArt skill="assessment" />เคสที่จบ</dt><dd>{completed.length}<small> / {cases.length}</small></dd></div>
      <div><dt><TrophyArt />หลังเรียน</dt><dd>{score(round, 'post')}</dd></div>
    </dl>
  </section>;
}

export function BackendEntry({ user, rounds, cloudChoices, onStart, onResume, onRestore, onResolveCloud, onLogout, onRetryAccount, logoutState, onRetryLogout, onGuestAfterMismatch, logoutDraft, note, syncNote, syncLabel }: {
  user: BackendUser | null; rounds: CourseSession[]; onStart: (name: string, institution: string) => void;
  onResume: (round: CourseSession) => void; onRestore: () => Promise<void>; onLogout: () => Promise<void>;
  cloudChoices: { local: CourseSession; record: ProgressRecord; serverPosition: string }[];
  onResolveCloud: (record: ProgressRecord, round: CourseSession) => Promise<void>;
  onRetryAccount?: () => void;
  logoutState?: 'pending' | 'retry' | 'different-account';
  onRetryLogout: () => void;
  onGuestAfterMismatch: () => void;
  logoutDraft?: { onOpen: () => Promise<void>; onBackup: () => void; onDiscard: () => Promise<void>; onCancel: () => void };
  note?: string; syncNote?: string; syncLabel?: string;
}) {
  const historyId = useId();
  useMusicMood('title');
  const [busy, setBusy] = useState(false);
  const [signingIn, setSigningIn] = useState<'kku' | 'gmail' | null>(null);
  const [error, setError] = useState('');
  const [restoring, setRestoring] = useState(false);
  // One student card per account on this device. It is asked once, right after the first sign-in.
  // A teacher on the way back from the admin page is not stopped: the lobby offers it instead.
  const owner = user ? ownerOf(user.id) : guestOwner;
  const [savedName, setSavedName] = useState(() => readName(owner));
  const [asking, setAsking] = useState<'first' | 'guest' | 'edit' | null>(
    () => user && user.role !== 'admin' && savedName === null ? 'first' : null);
  const [nameNote, setNameNote] = useState('');
  const profile = useRef<HTMLButtonElement>(null);
  const guest = useRef<HTMLButtonElement>(null);
  const opener = useRef<'profile' | 'guest'>();
  const askName = (mode: 'edit' | 'guest') => {
    opener.current = mode === 'edit' ? 'profile' : 'guest';
    setAsking(mode);
  };
  function keepCard(name: string, school: PlayerSchool) {
    const kept = [saveName(owner, name), saveSchool(owner, school)].every(Boolean);
    setNameNote(kept ? '' : 'เบราว์เซอร์นี้เก็บชื่อไว้ไม่ได้ จะจำชื่อไว้จนกว่าจะปิดหน้านี้');
    if (user) try { localStorage.removeItem(oldNickname + user.id); } catch { /* The new name already took over. */ }
    setSavedName(name); setAsking(null);
    if (asking === 'guest') onStart(name, schoolLine(school));
  }
  useEffect(() => {
    if (asking || !opener.current) return;
    (opener.current === 'profile' ? profile : guest).current?.focus();
    opener.current = undefined;
  }, [asking]);
  async function run(task: () => Promise<void>, fallback: string, restore = false) {
    setBusy(true); setRestoring(restore); setError('');
    try { await task(); } catch { setError(fallback); }
    finally { setBusy(false); setRestoring(false); }
  }
  const loadHistory = () => run(onRestore, 'เปิดเซฟบนเซิร์ฟเวอร์ไม่ได้ ลองใหม่อีกครั้ง', true);
  useEffect(() => {
    // Only a verified sign-in starts a pull. Reopening the dashboard, including
    // after a game return, must not reapply remote history over an active round.
    if (user && !logoutState && takeLoginRestore(user.id)) void loadHistory();
  }, [user, logoutState]);
  if (logoutState) return <main className="backend-entry player-view">
    <section className="backend-cloud-conflict" data-backend-logout-state={logoutState} aria-labelledby="logout-title">
      <h1 id="logout-title">{logoutState === 'pending' ? 'กำลังออกจากระบบ' : 'ยังยืนยันการออกจากระบบไม่ได้'}</h1>
      <p role={logoutState === 'pending' ? 'status' : 'alert'}>
        {logoutState === 'pending' ? 'ซ่อนข้อมูลบัญชีในแท็บนี้แล้ว กำลังรอการยืนยันจากเซิร์ฟเวอร์'
          : logoutState === 'different-account' ? 'พบอีกบัญชีที่ลงชื่อเข้าใช้ในเบราว์เซอร์นี้ จึงไม่ได้ออกจากบัญชีนั้น ข้อมูลในแท็บนี้ยังถูกซ่อน'
          : 'ข้อมูลบัญชีในแท็บนี้ยังถูกซ่อนอยู่ ลองอีกครั้งเมื่อเชื่อมต่อได้'}
      </p>
      {logoutState !== 'pending' && <div className="backend-entry-buttons">
        <button type="button" data-backend-retry-logout onClick={onRetryLogout}>ลองออกจากระบบอีกครั้ง</button>
        {logoutState === 'different-account' &&
          <button type="button" data-backend-guest-after-mismatch onClick={onGuestAfterMismatch}>กลับไปเล่นแบบ Guest ในแท็บนี้</button>}
      </div>}
    </section>
  </main>;
  if (asking) return <NameStep mode={asking} initial={savedName || nicknameOf(user)} school={readSchool(owner)} onConfirm={keepCard}
    onLater={asking === 'edit' ? undefined : school => keepCard('', school)}
    onBack={asking === 'first' ? undefined : () => setAsking(null)}
    onForget={asking === 'edit' && savedName ? () => keepCard('', { institution: '', year: '' }) : undefined} />;
  const latest = rounds[0];
  const demo = localFixtureAvailable();
  const notice = !restoring && (error || note) && <p className="backend-entry-notice" role={error ? 'alert' : 'status'}>{error || note}</p>;
  const account = user ? null : <ClipboardDesk excited={busy}
    line="สวัสดีค่ะ เลือกบัญชีแล้วเข้าเวรกันเลย วันนี้มีผู้ป่วยรออยู่ 2 คนนะคะ">
    <section className="cb-paper" aria-labelledby="account-access-title">
      <DutyCard owner="บัตรเข้าเวร" pill="WARD 01" meter={{ value: 1, max: 2, label: 'ขั้นที่ 1/2' }}>
        <h1 id="account-access-title">เลือกวิธีเข้าเล่น</h1>
        <p>เลือกบัญชี Google เพื่อบันทึกผลและเล่นต่อได้ทุกเครื่อง</p>
      </DutyCard>
      {onRetryAccount && <button type="button" className="cb-retry" disabled={busy} onClick={onRetryAccount}>ลองตรวจบัญชีอีกครั้ง</button>}
      {demo && <strong className="cb-demo">บัญชีจำลองสำหรับทดสอบ</strong>}
      <div className={'cb-keys ' + (demo ? 'backend-fixtures' : 'be-sign-in')}>
        {demo ? ([['kku', 'บัญชี KKU จำลอง', GraduationCap], ['gmail', 'บัญชี Gmail จำลอง', Mail], ['admin', 'ผู้ดูแลจำลอง', ShieldCheck]] as const).map(([account, label, Icon], i) =>
          <Key key={account} no={i + 1} icon={<Icon />} main={account === 'kku'} data-backend-fixture={account} disabled={busy} aria-describedby="account-data-scope"
            onClick={() => void run(async () => {
              await chooseFixture(account);
              location.assign(account === 'admin' ? '/?backend-admin=1' : '/?backend=1&signedIn=1');
            }, 'เข้าสู่ระบบด้วยบัญชีจำลองไม่ได้ ลองอีกครั้ง')}>{label}</Key>)
        : ([['kku', 'KKU Mail', GraduationCap], ['gmail', 'Gmail ส่วนตัว', GoogleIcon]] as const).map(([account, label, Icon], i) =>
          <Key key={account} no={i + 1} icon={signingIn === account ? <LoaderCircle className="be-spin" /> : <Icon />} main={account === 'kku'}
            data-login={account} disabled={busy} aria-busy={signingIn === account} aria-describedby="account-data-scope"
            onClick={() => void run(async () => {
              setSigningIn(account);
              try {
                const reason = await startGoogle(account);
                if (reason) setError(googleSignInMessage(reason));
              } finally { setSigningIn(null); }
            }, googleSignInMessage('google'))}>{signingIn === account ? 'กำลังเชื่อมต่อ…' : 'เข้าสู่ระบบด้วย ' + label}</Key>)}
        <div className="cb-guest">
          <Key ref={guest} no={demo ? 4 : 3} icon={<UserRound />} data-backend-local data-backend-start disabled={busy}
            aria-describedby={savedName ? 'guest-name guest-data-scope' : 'guest-data-scope'}
            onClick={() => savedName ? onStart(savedName, schoolLine(readSchool(owner))) : askName('guest')}>เล่นแบบ Guest
            <small id="guest-name" aria-hidden="true">{savedName ? `ในชื่อ ${savedName}` : 'เริ่มได้ทันที ไม่ต้องใช้บัญชี'}</small></Key>
          {savedName && <button type="button" data-guest-rename disabled={busy} aria-label="เปลี่ยนชื่อผู้เล่น Guest"
            onClick={() => askName('guest')}><PencilLine aria-hidden /></button>}
        </div>
      </div>
      {notice}
      <div className="cb-scopes">
        <p id="guest-data-scope"><Monitor aria-hidden />Guest เก็บผลไว้ในเบราว์เซอร์นี้เท่านั้น ไม่ส่งขึ้นเซิร์ฟเวอร์และไม่ย้ายเข้าบัญชีเมื่อเข้าสู่ระบบภายหลัง</p>
        <p id="account-data-scope"><ShieldCheck aria-hidden />เมื่อล็อกอิน ระบบจะเก็บอีเมลคู่กับผลการฝึกที่ส่งขึ้นเซิร์ฟเวอร์ ผู้ดูแลที่ได้รับสิทธิ์ดูข้อมูลทั้งสองกลุ่มและดาวน์โหลดรายงาน Excel ได้</p>
      </div>
      <details className="backend-data-notice">
        <summary>ข้อมูลใดส่งขึ้นระบบ ข้อมูลใดอยู่ที่เครื่อง</summary>
        <dl>
          <dt>ส่งขึ้นระบบ</dt>
          <dd>ความคืบหน้าบทเรียน คำตอบและคะแนนก่อน–หลังเรียน ระดับความมั่นใจ คะแนนแบบสอบถาม ผลเคส จำนวนครั้งที่ลอง จุดที่ทำผิด และการใช้คำใบ้</dd>
          <dt>ไม่ส่งขึ้นระบบบัญชี</dt>
          <dd>ชื่อ รหัสนักศึกษา สถาบัน ชั้นปี ความคิดเห็นแบบข้อความ และจุดเล่นต่อระหว่างเคสบนเครื่องนี้</dd>
          <dt>การจดจำบัญชี</dt>
          <dd>เมื่อเปิดเว็บอีกครั้งในโปรไฟล์เดิม ระบบใช้คุกกี้เพื่อตรวจการเข้าสู่ระบบ ผู้เล่นอยู่ในระบบได้นาน 8 ชั่วโมง ผู้ดูแล 1 ชั่วโมงนับจากเวลาเข้าสู่ระบบ</dd>
          <dt>ถ้าใช้เครื่องร่วมกัน</dt>
          <dd>ใช้โปรไฟล์เบราว์เซอร์ส่วนตัว การออกจากบัญชีไม่ได้ลบเซฟในเครื่อง ชื่อ สถาบัน ชั้นปี หรือไฟล์ที่ดาวน์โหลดไปแล้ว ชื่อที่ใช้เล่นแบบ Guest จะแสดงให้คนที่เปิดหน้านี้ต่อเห็นด้วย</dd>
        </dl>
      </details>
    </section>
  </ClipboardDesk>;
  return <main className={'backend-entry player-view ' + (user ? 'be-dashboard' : 'be-login')}>
    {account}
    <div className="be-shell">
    {user && <>
      <header className="be-bar">
        <Brand />
        <button type="button" className="be-profile" ref={profile} data-edit-name aria-label={savedName ? `แก้ชื่อ สถาบัน และชั้นปี ${savedName}` : 'ใส่ชื่อบนเกียรติบัตร'}
          onClick={() => askName('edit')}>
          <span className="be-avatar" aria-hidden="true">{initialOf(savedName || user.email)}</span>
          <span><b>{savedName || user.email}</b><small>{savedName ? user.email : user.accountType === 'kku' ? 'KKU Mail' : 'Gmail'}{demo && ' · บัญชีจำลอง'}</small></span>
          <PencilLine className="be-profile-edit" aria-hidden />
        </button>
        {user.role === 'admin' && <a href="/?backend-admin=1"><ShieldCheck /> หน้าผู้ดูแล</a>}
        <button type="button" data-backend-logout disabled={busy} onClick={() => void run(onLogout, 'ออกจากระบบไม่ได้ ลองใหม่อีกครั้ง')}>
          <LogOut /><span>ออกจากระบบ</span>
        </button>
      </header>
      <section className="be-hero">
        <PulseLine /><Guide />
        <p className="be-talk"><b>พยาบาลพี่เลี้ยง</b>{greeting(latest)}</p>
        <div className="be-intro">
          <p className="be-eyebrow"><HeartPulse /> ห้องฝึกดูแลผู้ป่วยหัวใจ</p>
          <h1 className="game-title">{!latest ? 'ยินดีต้อนรับ' : latest.step === 'results' ? 'ฝึกจบรอบแล้ว!' : 'ยินดีต้อนรับกลับมา'}</h1>
          <div className="be-mission">{latest ? <>
            <p className="be-position">{roundDetail(latest)}</p>
            <p className="be-caption">รอบล่าสุด · ขั้นที่ {path.indexOf(latest.step) + 1} จาก {path.length}</p>
          </> : <p className="be-position">เริ่มด้วยแบบทดสอบก่อนเรียน แล้วฝึกดูแลผู้ป่วยผ่านสถานการณ์จำลอง 2 เคส</p>}</div>
          <div className="backend-entry-buttons">
            {latest && <button type="button" className="be-primary" disabled={busy} onClick={() => onResume(latest)}>
              {latest.step === 'results' ? <><Award /> ดูผลรอบล่าสุด</> : <><Play fill="currentColor" /> เล่นต่อ</>}</button>}
            <button type="button" data-backend-start className={latest ? '' : 'be-primary'} disabled={busy} onClick={() => onStart(savedName ?? '', schoolLine(readSchool(owner)))}>
              {latest ? <><Plus /> เริ่มรอบใหม่</> : <>เริ่มเล่น <ArrowRight /></>}
            </button>
          </div>
        </div>
        <PracticePath round={latest} />
      </section>
      {notice}
      {nameNote && <p className="backend-entry-notice" role="status">{nameNote}</p>}
      {!savedName && <button type="button" className="be-name-missing" onClick={() => askName('edit')}>
        <Award aria-hidden /><span>เกียรติบัตรยังไม่มีชื่อ<small>ใส่ชื่อ–นามสกุลไว้ก่อน จบรอบแล้วรับได้เลย</small></span><b>ใส่ชื่อ</b>
      </button>}
      {!restoring && syncNote && <p className="backend-entry-notice" role="status">{syncNote}</p>}
      <RoundSummary round={latest} syncLabel={restoring ? 'กำลังโหลด…' : latest?.cloud?.forceLocal ? 'เฉพาะในเครื่อง' : syncLabel} />
    </>}
    {user && logoutDraft && <section className="backend-cloud-conflict" data-backend-logout-draft
      aria-labelledby="logout-draft-title">
      <h2 id="logout-draft-title">มีผลเคสที่ยังไม่ได้บันทึก</h2>
      <p>เปิดรอบเดิมเพื่อบันทึกผล หรือสำรองไฟล์ก่อนเลือกข้ามผลนี้</p>
      <div className="backend-entry-buttons">
        <button type="button" disabled={busy} onClick={() => void run(logoutDraft.onOpen,
          'เปิดรอบเดิมไม่ได้ ผลเคสยังอยู่ในแท็บนี้และสำรองได้')}>เปิดรอบที่ค้าง</button>
        <button type="button" disabled={busy} onClick={logoutDraft.onBackup}>สำรองผลเคส</button>
        <button type="button" data-backend-discard-and-logout disabled={busy} onClick={() =>
          void run(logoutDraft.onDiscard, 'ข้ามผลเคสไม่ได้ ผลค้างยังอยู่ในแท็บนี้')}>ข้ามผลนี้และออกจากระบบ</button>
        <button type="button" disabled={busy} onClick={logoutDraft.onCancel}>ยกเลิก</button>
      </div>
    </section>}
    {user && cloudChoices.map(({ local, record, serverPosition }) => (
      <section key={local.id} className="backend-cloud-conflict" data-backend-cloud-conflict
        aria-labelledby={'cloud-conflict-' + local.id}>
        <h2 id={'cloud-conflict-' + local.id}>พบเซฟสองฉบับ</h2>
        <p>เราไม่เขียนทับฉบับในเครื่องโดยอัตโนมัติ เก็บทั้งสองฉบับได้โดยแยกฉบับในเครื่องออกเป็นรอบใหม่</p>
        <dl className="backend-cloud-dates">
          <div><dt>ฉบับในเครื่อง</dt><dd><b className="backend-history-position">{roundDetail(local)}</b>{formatDate(local.updated)}</dd></div>
          <div><dt>ฉบับเซิร์ฟเวอร์</dt><dd><b className="backend-history-position">{serverPosition}</b>{formatDate(record.updatedAt)}</dd></div>
        </dl>
        <div className="backend-entry-buttons">
          <button type="button" disabled={busy} onClick={() => void run(() => onResolveCloud(record, local),
            'ยังสลับฉบับไม่ได้ กรุณาโหลดรอบจากเซิร์ฟเวอร์อีกครั้งเพื่อดูข้อมูลล่าสุด')}>
            เก็บฉบับนี้ในเครื่อง แล้วโหลดเซฟเซิร์ฟเวอร์
          </button>
          <button type="button" disabled={busy} onClick={() => onResume(local)}>ใช้ฉบับในเครื่องต่อ</button>
        </div>
      </section>
    ))}
    {(user || rounds.length > 0) && <section className="backend-history" aria-labelledby="backend-history-title">
      <div className="be-history-head">
        <h2 id="backend-history-title"><History />รอบที่บันทึกไว้ <small>{rounds.length}</small></h2>
        {user && <button type="button" data-backend-restore disabled={busy} aria-busy={restoring}
          onClick={() => void loadHistory()}>
          {restoring ? <LoaderCircle className="be-spin" /> : <CloudDownload />} โหลดรอบจากเซิร์ฟเวอร์
        </button>}
      </div>
      {restoring && <p className="backend-entry-notice" role="status">กำลังโหลดรอบจากเซิร์ฟเวอร์…</p>}
      {!rounds.length ? <div className="be-empty">
        <FolderOpen aria-hidden="true" />
        <div><b>ยังไม่มีรอบที่บันทึกไว้ในเครื่องนี้</b>
          <p>เคยฝึกบนเครื่องอื่นแล้วใช่ไหม? กดโหลดรอบจากเซิร์ฟเวอร์เพื่อเล่นต่อ</p></div>
      </div> : <ul>{rounds.map((r, index) => {
        const description = historyId + '-round-' + index;
        const done = r.step === 'results';
        return <li key={r.id}>
          <span className={'be-round-icon' + (done ? ' is-done' : '')}>{done ? <CircleCheck /> : <Clock3 />}</span>
          <div>
            <div id={description}>
              {r.cloud?.copyLabel && <strong>{r.cloud.copyLabel}</strong>}
              <b className="backend-history-position">{roundDetail(r)}</b>
              <span>{formatDate(r.updated)} · {done ? 'ฝึกเสร็จแล้ว' : 'ยังฝึกไม่จบ'}</span>
              <progress value={path.indexOf(r.step) + 1} max={path.length} aria-hidden="true" />
              <span className="be-round-score">ก่อนเรียน {score(r, 'pre')} · หลังเรียน {score(r, 'post')}</span>
            </div>
            {user && !cloudChoices.some(choice => choice.local.id === r.id) && <PracticeTransfer round={r} disabled={busy} />}
          </div>
          <button type="button" disabled={busy} aria-describedby={description} onClick={() => onResume(r)}>เปิดรอบนี้ <ChevronRight /></button>
        </li>;
      })}</ul>}
    </section>}
    {user && <p className="be-footnote"><ShieldCheck /> ผู้ดูแลดูความคืบหน้าและรายละเอียดการฝึกได้ คะแนนในรุ่นนี้เป็นคะแนนฝึก</p>}
    </div>
  </main>;
}
