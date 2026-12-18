import { useId, useState } from 'react';
import { HeartPulse, Cloud, Smartphone, ShieldCheck } from 'lucide-react';
import { chooseFixture, localFixtureAvailable, startGoogle } from './session';
import type { BackendUser, ProgressRecord } from './sync';
import type { CourseSession } from '../course/session';
import { roundDetail } from '../course/roundDetail';
import './entry.css';

function formatDate(value: string | undefined) {
  return value && Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString('th-TH') : 'ไม่ทราบเวลา';
}

export function BackendEntry({ user, rounds, cloudChoices, onStart, onResume, onRestore, onResolveCloud, onLogout, onRetryAccount, logoutState, onRetryLogout, onGuestAfterMismatch, logoutDraft, note, syncNote }: {
  user: BackendUser | null; rounds: CourseSession[]; onStart: () => void;
  onResume: (round: CourseSession) => void; onRestore: () => Promise<void>; onLogout: () => Promise<void>;
  cloudChoices: { local: CourseSession; record: ProgressRecord; serverPosition: string }[];
  onResolveCloud: (record: ProgressRecord, round: CourseSession) => Promise<void>;
  onRetryAccount?: () => void;
  logoutState?: 'pending' | 'retry' | 'different-account';
  onRetryLogout: () => void;
  onGuestAfterMismatch: () => void;
  logoutDraft?: { onOpen: () => Promise<void>; onBackup: () => void; onDiscard: () => Promise<void>; onCancel: () => void };
  note?: string; syncNote?: string;
}) {
  const historyId = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [restoring, setRestoring] = useState(false);
  async function run(task: () => Promise<void>, fallback: string, restore = false) {
    setBusy(true); setRestoring(restore); setError('');
    try { await task(); } catch { setError(fallback); }
    finally { setBusy(false); setRestoring(false); }
  }
  if (logoutState) return <main className="backend-entry">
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
  return <main className="backend-entry">
    <header><HeartPulse aria-hidden="true" /><p>CARDIOSIM <span>HEART HERO</span></p><h1>ห้องฝึกดูแลผู้ป่วยหัวใจ</h1>
      <p>ฝึกทีละเคส แล้วกลับมาเล่นต่อได้ทุกเมื่อ</p></header>
    <div className="backend-entry-grid">
      <section aria-labelledby="player-access-title">
        <h2 id="player-access-title">{user ? <Cloud aria-hidden="true" /> : <Smartphone aria-hidden="true" />}
          {user ? 'บัญชีผู้เล่น' : 'เล่นโดยไม่สมัคร'}</h2>
        {user ? <>
          <p>{user.email} · {user.accountType === 'kku' ? 'KKU Mail' : 'Gmail'}</p>
          <p>บันทึกความคืบหน้าและรายละเอียดการฝึกให้ผู้ดูแลระบบดูได้ คะแนนในรุ่นนี้เป็นคะแนนฝึก</p>
          <div className="backend-entry-buttons">
            <button type="button" data-backend-start disabled={busy} onClick={onStart}>เริ่มเล่น</button>
            <button type="button" data-backend-restore disabled={busy} aria-busy={restoring}
              onClick={() => void run(onRestore, 'เปิดเซฟบนเซิร์ฟเวอร์ไม่ได้ ลองใหม่อีกครั้ง', true)}>โหลดรอบจากเซิร์ฟเวอร์</button>
            <button type="button" data-backend-logout disabled={busy} onClick={() => void run(onLogout, 'ออกจากระบบไม่ได้ ลองใหม่อีกครั้ง')}>ออกจากระบบ</button>
            {user.role === 'admin' && <a href="/?backend-admin=1">หน้าผู้ดูแล</a>}
          </div>
          {restoring && <p className="backend-entry-notice" role="status">กำลังโหลดรอบจากเซิร์ฟเวอร์…</p>}
        </> : <>
          <p id="guest-data-scope">ไม่ต้องกรอกชื่อหรืออีเมล ผลการฝึกอยู่ในเบราว์เซอร์นี้ ไม่ส่งขึ้นเซิร์ฟเวอร์และไม่ย้ายเข้าบัญชีเมื่อเข้าสู่ระบบภายหลัง</p>
          <button type="button" data-backend-local data-backend-start aria-describedby="guest-data-scope" onClick={onStart}>เล่นแบบ Guest</button>
        </>}
      </section>
      {!user && <section aria-labelledby="account-access-title">
        <h2 id="account-access-title"><Cloud aria-hidden="true" /> เซฟข้ามเครื่อง</h2>
        <p id="account-data-scope">ถ้าใช้ KKU Mail หรือ Gmail ระบบจะเก็บอีเมลคู่กับผลการฝึกที่ส่งขึ้นเซิร์ฟเวอร์ ผู้ดูแลที่ได้รับสิทธิ์ดูข้อมูลทั้งสองกลุ่มและดาวน์โหลดรายงาน Excel ได้</p>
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
        {onRetryAccount && <button type="button" onClick={onRetryAccount}>ลองตรวจบัญชีอีกครั้ง</button>}
        {!localFixtureAvailable() && <button type="button" aria-describedby="account-data-scope" onClick={startGoogle}>เข้าสู่ระบบด้วย Google</button>}
        {localFixtureAvailable() && <div className="backend-fixtures">
          <strong><ShieldCheck aria-hidden="true" /> บัญชีจำลองสำหรับทดสอบ</strong>
          <div className="backend-entry-buttons">{([['kku', 'บัญชี KKU จำลอง'], ['gmail', 'บัญชี Gmail จำลอง'], ['admin', 'ผู้ดูแลจำลอง']] as const).map(([account, label]) =>
            <button key={account} type="button" data-backend-fixture={account} disabled={busy} onClick={() => void run(async () => {
              await chooseFixture(account);
              location.assign(account === 'admin' ? '/?backend-admin=1' : '/?backend=1');
            }, 'เข้าสู่ระบบด้วยบัญชีจำลองไม่ได้ ลองอีกครั้ง')}>{label}</button>,
          )}</div>
        </div>}
      </section>}
    </div>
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
    {!!rounds.length && <section className="backend-history" aria-labelledby="backend-history-title">
      <h2 id="backend-history-title">รอบที่บันทึกไว้</h2>
      <ul>{rounds.map((r, index) => {
        const description = historyId + '-round-' + index;
        return <li key={r.id}><span id={description}>
          {r.cloud?.copyLabel && <strong>{r.cloud.copyLabel}<br /></strong>}
          <b className="backend-history-position">{roundDetail(r)}</b>
          {formatDate(r.updated)} · {r.step === 'results' ? 'ฝึกเสร็จแล้ว' : 'ยังฝึกไม่จบ'}</span>
          <button type="button" disabled={busy} aria-describedby={description} onClick={() => onResume(r)}>เปิดรอบนี้</button></li>;
      })}</ul>
    </section>}
    {!restoring && (error || note) && <p className="backend-entry-notice" role={error ? 'alert' : 'status'}>{error || note}</p>}
    {syncNote && <p className="backend-entry-notice" role="status">{syncNote}</p>}
  </main>;
}
