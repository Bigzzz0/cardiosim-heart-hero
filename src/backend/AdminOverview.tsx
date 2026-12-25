import { useState, type ReactNode } from 'react';
import {
  CalendarDays, ChartNoAxesColumn, CircleCheck, ClipboardList, CloudOff, Footprints, Hourglass, Layers3, Play, Stethoscope, TriangleAlert, UsersRound,
} from 'lucide-react';
import { knowledgeQuestions } from '../data/knowledgeVersions';
import { AnimatedNurse2 } from '../game/components/AnimatedNurse2';
import {
  countBy, hardQuestions, peopleByStep, statuses, statusHelp, statusNames, stepNames, stuck, type ChoiceCount, type Progress, type Status,
} from './adminView';

export type DayStat = { day: string; players: number; rounds: number };
export type Evaluation = { pairs: number; beforeMean: number | null; afterMean: number | null; surveys: number; satisfaction: number | null };
export type Learning = {
  savedRounds: number;
  finished: number;
  paired: number;
  preMean: number | null;
  postMean: number | null;
  cases: { caseId: string; attempts: number; scored: number; mean: number | null }[];
};
const icons = { finished: CircleCheck, active: Play, idle: Hourglass, unsynced: CloudOff };
const dayFormat = new Intl.DateTimeFormat('th-TH', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const dayYearFormat = new Intl.DateTimeFormat('th-TH', { day: 'numeric', month: 'short', year: '2-digit', timeZone: 'UTC' });
const shortDate = (day: string) => dayFormat.format(Date.parse(day));
const percentOf = (part: number, whole: number) => whole ? Math.round(100 * part / whole) : 0;
export const signed = (value: number) => (value > 0 ? '+' : '') + value;

export function StatusChip({ status, days }: { status: Status; days?: number | null }) {
  const Icon = icons[status];
  return <span className={`ca-chip ca-${status}`}><Icon size={14} aria-hidden="true" />
    {status === 'idle' && days ? `ค้าง ${days} วัน` : statusNames[status]}</span>;
}

/** Four numbers on the bedside monitor, then how the class splits. Each part of the split opens that list. */
export function ClassSummary({ accounts, rounds, mistakes, learning, progress, status, pick }: {
  accounts: number; rounds: number; mistakes: number; learning?: Learning; progress?: Progress[]; status: string; pick: (status: '' | Status) => void;
}) {
  const people = progress && countBy(progress);
  return <section className="ca-summary" aria-labelledby="ca-summary-title">
    <div className="ca-monitor">
      <h3 id="ca-summary-title">สรุปผลการเล่น</h3>
      <div className="ca-kpis">
        <div><span><UsersRound size={16} aria-hidden="true" />ผู้เล่นที่พบ</span><b>{accounts}</b></div>
        <div><span><Layers3 size={16} aria-hidden="true" />รอบการเล่น</span><b>{rounds}</b></div>
        {learning && <div><span><CircleCheck size={16} aria-hidden="true" />รอบที่จบแล้ว</span>
          <b>{learning.savedRounds ? percentOf(learning.finished, learning.savedRounds) + '%' : '–'}</b>
          <small>{learning.finished} จาก {learning.savedRounds} รอบ</small></div>}
        <div><span><TriangleAlert size={16} aria-hidden="true" />ครั้งที่พลาด</span><b>{mistakes}</b></div>
      </div>
      <svg className="ca-echo" viewBox="0 0 480 80" preserveAspectRatio="none" aria-hidden="true" focusable="false">
        <path d="M0 52H42L48 45H56L63 52H78L83 57L91 16L99 68L105 52H119L128 40H138L149 52H190L196 45H204L211 52H226L231 57L239 16L247 68L253 52H267L276 40H286L297 52H340L346 45H354L361 52H376L381 57L389 16L397 68L403 52H417L426 40H436L447 52H480" />
      </svg>
    </div>
    {people && <div className="ca-split">
      <div className="ca-split-bar" aria-hidden="true">{statuses.map(id => people[id] > 0 &&
        <span key={id} className={`ca-fill-${id}`} style={{ flexGrow: people[id] }} />)}</div>
      <div className="ca-split-keys" role="group" aria-label="แยกตามสถานะล่าสุด">{statuses.map(id => {
        const Icon = icons[id];
        return <button type="button" key={id} className={`ca-key ca-${id}`} aria-pressed={status === id} disabled={!people[id] && status !== id}
          title={statusHelp[id]} onClick={() => pick(status === id ? '' : id)}>
          <Icon size={17} aria-hidden="true" /><b>{people[id]}</b><span>{statusNames[id]}</span></button>;
      })}</div>
    </div>}
  </section>;
}

export const Nurse = () => <div className="ca-nurse" aria-hidden="true"><AnimatedNurse2 framing="portrait" pose="consult" /></div>;

/** One nurse, at most two things worth doing today. */
export function Advice({ progress, weakest, openStuck, openMistakes }: {
  progress?: Progress[]; weakest?: { name: string; count: number; total: number }; openStuck: () => void; openMistakes: () => void;
}) {
  const waiting = progress && stuck(progress);
  return <section className="ca-advice" aria-label="สิ่งที่ควรดูก่อน">
    <Nurse />
    <div className="ca-bubble">
      {progress && <div><p>{waiting ? <>ควรติดตาม <b>{waiting.players} คน</b> ที่ไม่ได้เล่นต่อเกิน 3 วัน
        {waiting.players > 1 ? <> ค้างมากสุดที่ <b>{stepNames.get(waiting.step)}</b> ({waiting.atStep} คน)</> : <> ค้างที่ <b>{stepNames.get(waiting.step)}</b></>}</>
        : 'ไม่มีใครค้างเกิน 3 วัน ทุกคนที่ยังไม่จบกำลังเล่นต่อ'}</p>
        {waiting && <button type="button" className="ca-btn ca-btn-main" onClick={openStuck}>ดูรายชื่อ {waiting.players} คน</button>}</div>}
      <div><p>{weakest ? <>ควรเน้นสอน <b>{weakest.name}</b> พลาด {weakest.count} จาก {weakest.total} ครั้ง</> : 'ยังไม่มีบันทึกการพลาดในเกม'}</p>
        {weakest && <button type="button" className="ca-btn" onClick={openMistakes}>ดูจุดที่พลาด</button>}</div>
    </div>
  </section>;
}

function Card({ icon: Icon, title, note, className = '', children }: {
  icon: typeof UsersRound; title: string; note: ReactNode; className?: string; children: ReactNode;
}) {
  return <section className={'ca-card ' + className} aria-label={title}>
    <div className="ca-panel-top"><span className="ca-icon"><Icon size={19} aria-hidden="true" /></span>
      <div><h3>{title}</h3><p className="ca-note">{note}</p></div></div>
    {children}
  </section>;
}

/** Where the unfinished stand. Whoever finished is counted above, so their bar would only flatten the ones that need reading. */
export function StepChart({ progress, step, pick }: { progress: Progress[]; step: string; pick: (step: string) => void }) {
  const rows = peopleByStep(progress).filter(row => row.step !== 'results');
  const waiting = rows.reduce((sum, row) => sum + row.total, 0), peak = Math.max(1, ...rows.map(row => row.total));
  const kinds = ['active', 'idle'] as const;
  return <Card icon={Footprints} title="คนที่ยังไม่จบ อยู่ขั้นไหน" className="ca-steps"
    note={waiting ? `${waiting} คน นับจากรอบล่าสุด กดที่ขั้นเพื่อดูรายชื่อ` : 'ตอนนี้ไม่มีใครค้างอยู่ระหว่างทาง'}>
    <ul>{rows.map(row => {
      const parts = kinds.filter(kind => row[kind]);
      const detail = parts.map(kind => `${statusNames[kind]} ${row[kind]} คน`).join(' · ') || 'ไม่มีผู้เรียนอยู่ขั้นนี้';
      return <li key={row.step}><button type="button" aria-pressed={step === row.step} disabled={!row.total && step !== row.step}
        aria-label={`${stepNames.get(row.step)} ${row.total} คน ${detail}`} onClick={() => pick(step === row.step ? '' : row.step)}>
        <span>{stepNames.get(row.step)}</span>
        <span className="ca-steps-bar"><span style={{ width: 100 * row.total / peak + '%' }}>{parts.map(kind =>
          <i key={kind} className={`ca-fill-${kind}`} style={{ flexGrow: row[kind] }} />)}</span></span>
        <b>{row.total}</b><em className="ca-hint" aria-hidden="true">{detail}</em>
      </button></li>;
    })}</ul>
    <p className="ca-legend" aria-hidden="true">{kinds.map(kind => <span key={kind}><i className={`ca-fill-${kind}`} />{statusNames[kind]}</span>)}</p>
  </Card>;
}

function Change({ label, note, before, after }: { label: string; note: string; before: number | null; after: number | null }) {
  const delta = before == null || after == null ? null : Math.round((after - before) * 10) / 10;
  const at = (value: number) => Math.max(0, Math.min(10, value)) * 10 + '%';
  return <div className="ca-change" role="img" aria-label={`${label} ${before == null || after == null ? 'ยังไม่มีข้อมูล'
    : `ก่อนเรียน ${before.toFixed(1)} หลังเรียน ${after.toFixed(1)} เต็ม 10`} ${note}`}>
    <p><strong>{label}</strong><small>{note}</small>
      {delta != null && <b className={delta < 0 ? 'ca-down' : ''}>{delta < 0 ? 'ลดลง ' : delta > 0 ? 'เพิ่มขึ้น ' : 'เท่าเดิม '}{delta !== 0 && Math.abs(delta).toFixed(1)}</b>}</p>
    {before == null || after == null ? <p className="ca-note">ยังไม่มีรอบที่ส่งครบทั้งก่อนและหลังเรียน</p> : <div className="ca-scale">
      <i style={{ left: at(Math.min(before, after)), width: Math.abs(after - before) * 10 + '%' }} />
      <span className="ca-before" style={{ left: at(before) }}><b>{before.toFixed(1)}</b></span>
      <span className="ca-after" style={{ left: at(after) }}><b>{after.toFixed(1)}</b></span>
    </div>}
  </div>;
}

function Meter({ label, note, value, max, digits = 0 }: { label: string; note: string; value: number | null; max: number; digits?: number }) {
  return <div className="ca-meter"><p><span>{label}<small>{note}</small></span>
    <b>{value == null ? '–' : value.toFixed(digits)}<small>/{max}</small></b></p>
    <div aria-hidden="true"><span style={{ width: 100 * (value ?? 0) / max + '%' }} /></div></div>;
}

export function LearningCards({ learning, evaluation }: { learning: Learning; evaluation?: Evaluation }) {
  const result = (id: string) => learning.cases.find(item => item.caseId === id);
  return <>
    <Card icon={ChartNoAxesColumn} title="ก่อนเรียนเทียบหลังเรียน" note="ค่าเฉลี่ยเต็ม 10 เฉพาะรอบที่ส่งครบทั้งสองครั้ง" className="ca-changes">
      <Change label="แบบทดสอบความรู้" note={`${learning.paired} รอบ`} before={learning.preMean} after={learning.postMean} />
      {evaluation && <Change label="ความมั่นใจ" note={`${evaluation.pairs} รอบ`} before={evaluation.beforeMean} after={evaluation.afterMean} />}
      <p className="ca-axis" aria-hidden="true"><span>0</span><span>5</span><span>10</span></p>
      <p className="ca-legend" aria-hidden="true"><span><i className="ca-dot-before" />ก่อนเรียน</span><span><i className="ca-dot-after" />หลังเรียน</span></p>
    </Card>
    <Card icon={Stethoscope} title="ผลฝึกแยกเคส" note="คะแนนเฉลี่ย เฉพาะรอบที่มีคะแนน" className="ca-meters">
      {(['case-01', 'case-02'] as const).map((id, i) => <Meter key={id} label={`เคส ${i + 1}`} note={`${result(id)?.scored ?? 0} รอบ`}
        value={result(id)?.mean ?? null} max={100} />)}
      {evaluation && <Meter label="ความพึงพอใจ" note={`${evaluation.surveys} รอบที่ตอบครบ`} value={evaluation.satisfaction} max={5} digits={1} />}
    </Card>
  </>;
}

export function DailyChart({ days, from }: { days: DayStat[]; from: string }) {
  if (!days.length) return null;
  const end = days[0].day;
  const byDate = new Map(days.map(d => [d.day, d]));
  const dates = Array.from({ length: 14 }, (_, i) =>
    new Date(Date.parse(end) - (13 - i) * 86400000).toISOString().slice(0, 10)
  ).filter(day => day >= from);
  const peak = Math.max(1, ...dates.map(day => byDate.get(day)?.players ?? 0));
  return <Card icon={CalendarDays} title="ผู้เล่นรายวัน" note={`${shortDate(dates[0])} – ${dayYearFormat.format(Date.parse(end))} นับแต่ละคนครั้งเดียวต่อวัน`} className="ca-daily">
    <ul className="ca-days">{dates.map(day => {
      const value = byDate.get(day)?.players ?? 0;
      return <li key={day}>
        <b className={value ? '' : 'ca-none'} aria-hidden="true">{value}</b><span aria-hidden="true" style={{ height: 100 * value / peak + '%' }} /><small aria-hidden="true">{Number(day.slice(-2))}</small>
        <em className="ca-hint">{shortDate(day)} · {value} คน · {byDate.get(day)?.rounds ?? 0} รอบ</em>
      </li>;
    })}</ul>
    <p className="ca-note">14 วันถึงวันที่มีข้อมูลล่าสุดในช่วงที่เลือก</p>
  </Card>;
}

const shownAtFirst = 5;
export function HardQuestions({ choices }: { choices: ChoiceCount[] }) {
  const lists = { post: hardQuestions(choices, 'post', knowledgeQuestions), pre: hardQuestions(choices, 'pre', knowledgeQuestions) };
  const [picked, setPicked] = useState<'pre' | 'post'>();
  const [all, setAll] = useState(false);
  const shown = picked ?? (lists.post.length ? 'post' : 'pre');
  const rows = lists[shown];
  return <Card icon={ClipboardList} title="ข้อสอบที่ตอบผิดบ่อย" note="จากแบบทดสอบที่ส่งแล้ว กดที่ข้อเพื่อดูตัวเลือก" className="ca-hard">
    <div className="ca-chips" role="group" aria-label="เลือกแบบทดสอบ">
      {([['pre', 'ก่อนเรียน'], ['post', 'หลังเรียน']] as const).map(([id, label]) =>
        <button type="button" key={id} aria-pressed={shown === id} onClick={() => setPicked(id)}>{label}</button>)}
    </div>
    {rows.length ? <ol>{rows.slice(0, all ? undefined : shownAtFirst).map(row => <li key={row.id + row.question}><details>
      <summary><span className="ca-index" aria-hidden="true">{row.id}</span>
        <span className="ca-hard-text"><strong><span className="ca-sr">ข้อ {row.id} </span>{row.question}</strong>
          <small>ผิด {row.wrong} จาก {row.total} รอบ</small></span>
        <b className="ca-badge ca-warm">ผิด {row.percent}%</b>
        <span className="ca-track" aria-hidden="true"><span style={{ width: row.percent + '%' }} /></span></summary>
      <p>{row.question}</p>
      <ul>{row.options.map(option => <li key={option.key} className={option.right ? 'ca-key-right' : option.key === row.trap?.key ? 'ca-key-trap' : ''}>
        <span>{option.key}. {option.text}{option.right ? <em>คำตอบที่ถูก</em> : option.key === row.trap?.key && <em>เลือกผิดมากสุด</em>}</span>
        <b>{option.count} <small>({percentOf(option.count, row.total)}%)</small></b></li>)}</ul>
    </details></li>)}</ol> : <p className="ca-note ca-fetch-state">ยังไม่มีแบบทดสอบ{shown === 'pre' ? 'ก่อน' : 'หลัง'}เรียนที่ส่งแล้ว</p>}
    {rows.length > shownAtFirst && <button type="button" className="ca-btn" aria-expanded={all} onClick={() => setAll(!all)}>
      {all ? 'แสดง 5 ข้อแรก' : `ดูทั้งหมด ${rows.length} ข้อ`}</button>}
  </Card>;
}
