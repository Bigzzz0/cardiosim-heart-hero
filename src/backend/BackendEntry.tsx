import { useEffect, useId, useState } from 'react';
import { ArrowRight, Award, BookOpen, Check, ChevronRight, CircleCheck, Clock3, CloudDownload, FolderOpen,
  GraduationCap, HeartPulse, History, LoaderCircle, Lock, LogOut, Mail, Monitor, Play, Plus, ShieldCheck, Stethoscope, UserRound } from 'lucide-react';
import { chooseFixture, googleSignInMessage, localFixtureAvailable, startGoogle, takeLoginRestore } from './session';
import type { BackendUser, ProgressRecord } from './sync';
import { path, type CourseSession } from '../course/session';
import { roundDetail } from '../course/roundDetail';
import { BookArt, PulseLine } from '../course/PlayerTheme';
import { SkillArt, StarArt, TrophyArt } from '../game/components/MissionRewardIllustrations';
import { cases, completedCaseKeys } from '../types/courseProgress';
import { AnimatedNurse2 } from '../game/components/AnimatedNurse2';
import { AnimatedNurse } from '../components/ui/AnimatedNurse';
import { PracticeTransfer } from './PracticeTransfer';
import './entry.css';

const dateFormat = new Intl.DateTimeFormat('th-TH', { dateStyle: 'medium', timeStyle: 'short' });
function formatDate(value: string | undefined) {
  return value && Number.isFinite(Date.parse(value)) ? dateFormat.format(new Date(value)) : 'ไม่ทราบเวลา';
}

function Brand() {
  return <img className="be-logo" src="/assets/ui/cardiosim-logo-hd.webp" alt="CardioSim Heart Hero Simulation" />;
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
  user: BackendUser | null; rounds: CourseSession[]; onStart: () => void;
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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [restoring, setRestoring] = useState(false);
  const [editing, setEditing] = useState(false);
  const profileKey = 'cardiosim.player.nickname.v1:' + user?.id;
  const [nickname, setNickname] = useState(() => {
    try { return user ? localStorage.getItem(profileKey)?.trim().slice(0, 30) ?? '' : ''; }
    catch { return ''; }
  });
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
  const latest = rounds[0];
  const demo = localFixtureAvailable();
  const notice = !restoring && (error || note) && <p className="backend-entry-notice" role={error ? 'alert' : 'status'}>{error || note}</p>;
  return <main className={'backend-entry player-view ' + (user ? 'be-dashboard' : 'be-login')}>
    <div className="be-shell">
    {user ? <>
      <header className="be-bar">
        <Brand />
        <button type="button" className="be-profile" aria-expanded={editing} aria-label="แก้ไขโปรไฟล์"
          onClick={() => setEditing(!editing)}>
          <span className="be-avatar" aria-hidden="true">{(nickname || user.email).charAt(0).toUpperCase()}</span>
          <span><b>{nickname || user.email}</b><small>{nickname ? user.email : user.accountType === 'kku' ? 'KKU Mail' : 'Gmail'}{demo && ' · บัญชีจำลอง'}</small></span>
        </button>
        {user.role === 'admin' && <a href="/?backend-admin=1"><ShieldCheck /> หน้าผู้ดูแล</a>}
        <button type="button" data-backend-logout disabled={busy} onClick={() => void run(onLogout, 'ออกจากระบบไม่ได้ ลองใหม่อีกครั้ง')}>
          <LogOut /><span>ออกจากระบบ</span>
        </button>
      </header>
      {editing && <form className="be-edit-profile" onSubmit={event => {
        event.preventDefault();
        const name = String(new FormData(event.currentTarget).get('nickname') ?? '').trim().slice(0, 30);
        try {
          if (name) localStorage.setItem(profileKey, name);
          else localStorage.removeItem(profileKey);
          setNickname(name); setEditing(false); setError('');
        } catch { setError('บันทึกชื่อเล่นไม่ได้ โปรดตรวจสิทธิ์จัดเก็บข้อมูล'); }
      }}>
        <label>ชื่อเล่นบนอุปกรณ์นี้
          <input name="nickname" defaultValue={nickname} maxLength={30} autoComplete="off" placeholder="เว้นว่างเพื่อใช้อีเมล" />
        </label>
        <button type="submit">บันทึกชื่อเล่น</button>
        <button type="button" onClick={() => setEditing(false)}>ยกเลิก</button>
        <small>ใช้เฉพาะหน้าโปรไฟล์ในเบราว์เซอร์นี้ ไม่ส่งขึ้นเซิร์ฟเวอร์หรือเปลี่ยนชื่อในเกียรติบัตร</small>
      </form>}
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
            <button type="button" data-backend-start className={latest ? '' : 'be-primary'} disabled={busy} onClick={onStart}>
              {latest ? <><Plus /> เริ่มรอบใหม่</> : <>เริ่มเล่น <ArrowRight /></>}
            </button>
          </div>
        </div>
        <PracticePath round={latest} />
      </section>
      {notice}
      {!restoring && syncNote && <p className="backend-entry-notice" role="status">{syncNote}</p>}
      <RoundSummary round={latest} syncLabel={restoring ? 'กำลังโหลด…' : latest?.cloud?.forceLocal ? 'เฉพาะในเครื่อง' : syncLabel} />
    </> : <div className="be-welcome">
      <div className="be-scene">
        <i className="be-glint" aria-hidden="true" />
        <Brand /><PulseLine />
        <div className="be-host" aria-hidden="true"><AnimatedNurse excited={busy} flip /></div>
        <div className="be-counter">
          <p><b>พี่พยาบาล</b>สวัสดีค่ะ เลือกบัญชีแล้วเข้าเวรกันเลย วันนี้มีผู้ป่วยรออยู่ 2 คนนะคะ</p>
          <div className="be-brief"><span><BookOpen />6 บทเรียน</span><span><Stethoscope />2 เคสจำลอง</span><span><Award />เกียรติบัตร</span></div>
        </div>
      </div>
      <section className="be-access" aria-labelledby="account-access-title">
        <i className="be-clip" aria-hidden="true" />
        <p className="be-eyebrow"><HeartPulse /> ห้องฝึกดูแลผู้ป่วยหัวใจ</p>
        <h1 id="account-access-title">เลือกวิธีเข้าเล่น</h1>
        <p>ใช้ KKU Mail หรือ Gmail เพื่อบันทึกความคืบหน้าและเล่นต่อได้ทุกเครื่อง</p>
        {onRetryAccount && <button type="button" disabled={busy} onClick={onRetryAccount}>ลองตรวจบัญชีอีกครั้ง</button>}
        {demo ? <div className="backend-fixtures">
          <strong>บัญชีจำลองสำหรับทดสอบ</strong>
          {([['kku', 'บัญชี KKU จำลอง', GraduationCap], ['gmail', 'บัญชี Gmail จำลอง', Mail], ['admin', 'ผู้ดูแลจำลอง', ShieldCheck]] as const).map(([account, label, Icon]) =>
            <button key={account} type="button" data-backend-fixture={account} disabled={busy} aria-describedby="account-data-scope"
              onClick={() => void run(async () => {
                await chooseFixture(account);
                location.assign(account === 'admin' ? '/?backend-admin=1' : '/?backend=1&signedIn=1');
              }, 'เข้าสู่ระบบด้วยบัญชีจำลองไม่ได้ ลองอีกครั้ง')}><span className="be-key-icon"><Icon /></span>{label}<ChevronRight /></button>
          )}
        </div> : <button type="button" className="be-google" disabled={busy} aria-busy={busy} aria-describedby="account-data-scope"
          onClick={() => void run(async () => {
            const reason = await startGoogle();
            if (reason) setError(googleSignInMessage(reason));
          }, googleSignInMessage('google'))}>{busy ? <><LoaderCircle className="be-spin" />กำลังตรวจสอบระบบบัญชี…</> : <><GoogleIcon />เข้าสู่ระบบด้วย Google</>}</button>}
        {notice}
        <div className="be-divider">หรือ</div>
        <button type="button" data-backend-local data-backend-start disabled={busy} aria-describedby="guest-data-scope" onClick={onStart}><span className="be-key-icon"><UserRound /></span><span>เล่นแบบ Guest<small aria-hidden="true">เริ่มได้ทันที ไม่ต้องใช้บัญชี</small></span><ChevronRight /></button>
        <div className="be-scopes">
        <p id="guest-data-scope"><Monitor aria-hidden />Guest เก็บผลไว้ในเบราว์เซอร์นี้เท่านั้น เมื่อเข้าสู่ระบบภายหลัง ผลเดิมจะไม่ย้ายเข้าบัญชี</p>
        <p id="account-data-scope"><ShieldCheck aria-hidden />เมื่อล็อกอิน ระบบจะเก็บอีเมลคู่กับผลการฝึกที่ส่งขึ้นเซิร์ฟเวอร์ ผู้ดูแลที่ได้รับสิทธิ์ดูข้อมูลทั้งสองกลุ่มและดาวน์โหลดรายงาน Excel ได้</p>
        </div>
        <details className="backend-data-notice">
          <summary>ข้อมูลใดส่งขึ้นระบบ ข้อมูลใดอยู่ที่เครื่อง</summary>
          <dl>
            <dt>ส่งขึ้นระบบ</dt>
            <dd>ความคืบหน้าบทเรียน คำตอบและคะแนนก่อน–หลังเรียน ระดับความมั่นใจ คะแนนแบบสอบถาม ผลเคส จำนวนครั้งที่ลอง จุดที่ทำผิด และการใช้คำใบ้</dd>
            <dt>ไม่ส่งขึ้นระบบบัญชี</dt>
            <dd>ชื่อ รหัสนักศึกษา สถาบัน ความคิดเห็นแบบข้อความ และจุดเล่นต่อระหว่างเคสบนเครื่องนี้</dd>
            <dt>ถ้าใช้เครื่องร่วมกัน</dt>
            <dd>ใช้โปรไฟล์เบราว์เซอร์ส่วนตัว การออกจากบัญชีไม่ได้ลบเซฟในเครื่องหรือไฟล์ที่ดาวน์โหลดไปแล้ว</dd>
          </dl>
        </details>
      </section>
    </div>}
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
