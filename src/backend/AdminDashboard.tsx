import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  Activity, ArrowLeft, ChartNoAxesColumn, ChevronLeft, ChevronRight, ClipboardList, Download, FileDown, History, Layers3, Printer, RefreshCw, Search, SearchX, ShieldCheck,
  TrendingUp, TriangleAlert, UsersRound, X,
} from 'lucide-react';
import { confidenceItems } from '../data/confidence';
import { knowledgeQuestions } from '../data/knowledgeVersions';
import { ALL_SURVEY_ITEMS } from '../data/surveyData';
import { Advice, ClassSummary, Nurse, DailyChart, HardQuestions, LearningCards, StatusChip, StepChart, signed, type DayStat, type Evaluation, type Learning } from './AdminOverview';
import { Email, RosterTable, SortSelect, providerName, type Account, type Learner } from './AdminRoster';
import {
  agoText, daysSince, periodPreset, periodPresets, presetPeriod, readView, statuses, statusHelp, statusNames, stepIds, stepNames as steps, viewHash,
  type ChoiceCount, type Period, type Progress, type Status, type View,
} from './adminView';
import { onBackendSessionChange } from './authSignal';
import { backendEntryUrl } from './session';
import type { GameplayEvent, ProgressRecord } from './sync';
import './admin.css';

type Answers = Record<string, string | number>;
type Round = Pick<ProgressRecord, 'roundId'> & { updatedAt: string; data: ProgressRecord['data'] | null; roundNumber: number };
type Reason = 'out_of_order' | 'wrong_tool' | 'wrong_target';
type Action = Omit<GameplayEvent, 'itemId' | 'targetId'> & {
  itemId?: string | null;
  targetId?: string | null;
  reason?: Reason | null;
  roundNumber?: number;
  attemptNumber?: number;
};
type Totals = { roundCount: number; eventCount: number; mistakeCount: number };
type IssueKey = Pick<Action, 'caseId' | 'stageId' | 'kind' | 'itemId' | 'targetId' | 'reason'>;
type FrequentMistake = { caseId: string; stageId: string; count: number };
type IssuesReport = {
  issues: (IssueKey & { count: number })[];
  issueTotal: number;
  issueLimit: number;
  issueOffset: number;
  frequentMistakes: FrequentMistake[];
  frequentMistakeTotal: number;
  caseTotals: { caseId: string; count: number }[];
  totals: Totals;
};
type Roster = IssuesReport & {
  daily?: DayStat[];
  evaluation?: Evaluation;
  learning?: Learning;
  progress?: Progress[];
  choices?: ChoiceCount[];
  /** Everyone who matches the search, whatever the roster's own status and step filter. */
  accounts?: number;
  players: Learner[];
  total: number;
  offset: number;
  limit: number;
};
type CaseVisits = { roundId: string; caseId: string; identifiedVisits: number; unidentifiedEvents: number };
type PlayerReport = IssuesReport & {
  scores?: Pick<Learning, 'paired' | 'preMean' | 'postMean'>;
  player: Account & { rounds: Round[]; events: Action[]; caseVisits?: CaseVisits[] };
  eventLimit: number;
  eventOffset: number;
  roundLimit: number;
  roundOffset: number;
};
type Fault = 'signedOut' | 'forbidden';
type QueryResult<T> = { status: 'loading' | 'inactive' | 'error' | 'rateLimited' | Fault } | { status: 'ok'; data: T };
type Query<T> = QueryResult<T> & { retry: () => void };
type Access = { owner: string | null; status: 'checking' | 'ready' | 'error' | Fault };
type ReportRequest = { path: string; body: string };
const AccessContext = createContext<Access>({ owner: null, status: 'checking' });
type ReportCooldown = {
  remaining: number;
  blocked: (owner: string) => boolean;
  untilFor: (owner: string) => number;
  limit: (owner: string, header: string | null) => void;
};
const ReportCooldownContext = createContext<ReportCooldown>({
  remaining: 0, blocked: () => false, untilFor: () => 0, limit: () => {},
});
const sessionCheckInterval = 15_000;
const sessionTimeout = 5_000;
const reportTimeout = 10_000;
const pageSize = 25;
const issuePageSize = 12;
const texts = {
  loading: 'กำลังโหลดผลการเล่น…',
  signedOut: 'โปรดเข้าสู่ระบบด้วยบัญชีผู้ดูแล',
  forbidden: 'เฉพาะผู้ดูแลระบบเท่านั้นที่ดูรายงานนี้ได้',
  error: 'โหลดผลการเล่นไม่สำเร็จ กรุณาลองอีกครั้ง',
  rateLimited: 'เรียกรายงานบ่อยเกินไป',
};
const endpoint = (path: string, params: Record<string, string | number>): ReportRequest => ({
  path: '/api/cardiosim/v1/admin/' + path,
  body: JSON.stringify(Object.fromEntries(Object.entries(params).filter(([, value]) => value !== ''))),
});
function knownReport(value: unknown, detail: boolean): boolean {
  if (!value || typeof value !== 'object') return false;
  const report = value as Partial<Roster & PlayerReport>;
  return Array.isArray(report.issues) && Array.isArray(report.frequentMistakes) && Array.isArray(report.caseTotals)
    && Number.isSafeInteger(report.issueTotal) && Number.isSafeInteger(report.totals?.mistakeCount)
    && (detail ? Array.isArray(report.player?.rounds) && Array.isArray(report.player?.events)
      : Array.isArray(report.players) && Number.isSafeInteger(report.total));
}
// One gate for all report hooks, independent from the lightweight /session
// revalidation. Read the ref at send time so queued work and independent panels
// agree before React has even committed the rate-limit response.
function useReportCooldown(owner: string | null) {
  type Deadline = { owner: string; until: number };
  const ref = useRef<Deadline>();
  const [deadline, setDeadline] = useState<Deadline>();
  const [clock, setClock] = useState(() => performance.now());
  const untilFor = useCallback((account: string) => ref.current?.owner === account ? ref.current.until : 0, []);
  const blocked = useCallback((account: string) => untilFor(account) > performance.now(), [untilFor]);
  const limit = useCallback((account: string, header: string | null) => {
    const value = header?.trim();
    const seconds = value && /^\d+$/.test(value) ? Math.max(1, Math.min(60, Number(value))) : 5;
    const now = performance.now();
    const until = Math.max(now + seconds * 1000, ref.current?.owner === account ? ref.current.until : 0);
    const next = { owner: account, until };
    ref.current = next;
    setDeadline(next);
    setClock(now);
  }, []);
  const until = deadline?.owner === owner ? deadline.until : 0;
  const remaining = Math.max(0, Math.ceil((until - Math.max(clock, performance.now())) / 1000));
  useEffect(() => {
    if (!until) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    function tick() {
      const now = performance.now();
      setClock(now);
      if (now < until) {
        const fraction = (until - now) % 1000;
        timer = setTimeout(tick, Math.max(1, fraction || 1000));
      }
    }
    tick();
    return () => clearTimeout(timer);
  }, [until]);
  // A new verified owner, or a confirmed sign-out, cannot inherit the old gate.
  useEffect(() => {
    if (ref.current && ref.current.owner !== owner) {
      ref.current = undefined;
      setDeadline(undefined);
    }
  }, [owner]);
  return { remaining, blocked, untilFor, limit };
}
function useAdminQuery<T>(request: ReportRequest | null, reportFault: (state: Fault) => void, delay = 0, refresh = 0): Query<T> {
  const { owner, status } = useContext(AccessContext);
  const { blocked, untilFor, limit } = useContext(ReportCooldownContext);
  const enabled = status === 'ready';
  const path = request?.path;
  const body = request?.body;
  const [retryVersion, setRetryVersion] = useState(0);
  const retry = () => { if (owner && !blocked(owner)) setRetryVersion(n => n + 1); };
  // One last successful snapshot per mounted panel, pinned to account and
  // request scope. A failed paging/filter request does not overwrite it.
  const [saved, setSaved] = useState<{ scope: string; data: T }>();
  const [failure, setFailure] = useState<{ key: string; result: QueryResult<T> }>();
  const scope = JSON.stringify([owner, path, body, refresh]);
  const key = JSON.stringify([scope, retryVersion]);
  const cached = saved?.scope === scope;
  const failed = failure?.key === key;
  // Once back on the cached successful page, a later trip to the failed
  // page is a new navigation, not a request to redisplay its old error.
  // The first timeline/issue page may instead come from the parent report
  // with no independent request. Returning there also ends a failed visit.
  useEffect(() => { if (cached || !path) setFailure(undefined); }, [cached, path]);
  useEffect(() => {
    if (!path || !body || !owner || !enabled || cached || failed) return;
    const answer = (result: QueryResult<T>) => setFailure({ key, result });
    const queuedAgainst = untilFor(owner);
    if (queuedAgainst > performance.now()) { answer({ status: 'rateLimited' }); return; }
    const controller = new AbortController();
    const { signal } = controller;
    let deadline: ReturnType<typeof setTimeout> | undefined;
    async function load(url: string, payload: string, verifiedOwner: string) {
      if (signal.aborted) return;
      // A debounce queued before a limit cannot fire just because its
      // wake time happens to fall after the cooldown.
      if (blocked(verifiedOwner) || untilFor(verifiedOwner) !== queuedAgainst) {
        answer({ status: 'rateLimited' }); return;
      }
      deadline = setTimeout(() => {
        if (signal.aborted) return;
        controller.abort();
        answer({ status: 'error' });
      }, reportTimeout);
      try {
        const res = await fetch(url, {
          method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Cardiosim-Owner': verifiedOwner },
          body: payload, cache: 'no-store', credentials: 'same-origin', redirect: 'error', signal,
        });
        if (signal.aborted) return;
        if (res.status === 429) {
          limit(verifiedOwner, res.headers.get('Retry-After'));
          answer({ status: 'rateLimited' });
          return;
        }
        if (res.status === 401 || res.status === 403) {
          reportFault(res.status === 401 ? 'signedOut' : 'forbidden');
          return;
        }
        if (!res.ok) throw new Error('Report unavailable');
        const data = await res.json() as unknown;
        if (!knownReport(data, url.endsWith('/admin/player'))) throw new Error('Unsupported report');
        if (!signal.aborted) {
          setSaved({ scope, data: data as T });
          setFailure(undefined);
        }
      } catch {
        if (!signal.aborted) answer({ status: 'error' });
      } finally { if (deadline !== undefined) clearTimeout(deadline); }
    }
    const timer = setTimeout(() => { void load(path, body, owner); }, delay);
    return () => { clearTimeout(timer); if (deadline !== undefined) clearTimeout(deadline); controller.abort(); };
  }, [blocked, body, cached, delay, enabled, failed, key, limit, owner, path, reportFault, scope, untilFor]);
  if (!request) return { status: 'inactive', retry };
  if (cached && saved) return { status: 'ok', data: saved.data, retry };
  return { ...(failed && failure ? failure.result : { status: 'loading' as const }), retry };
}
// Only the successful list's pager can move pages. Keep its offset (not its
// report data) so a failed move can return to the exact cached request, even
// when the failed move was Back. Filter/owner changes start a new scope.
function useReportPage(first = 0) {
  const [page, setPage] = useState<{ offset: number; previous?: number }>({ offset: first });
  return {
    offset: page.offset,
    move: (offset: number) => setPage(current => ({ offset, previous: current.offset })),
    reset: (offset = 0) => setPage({ offset }),
    restore: page.previous === undefined ? undefined : () => setPage(current =>
      current.previous === undefined ? current : { offset: current.previous }),
  };
}

function RequestState({ status, message, retry, backToPage }: {
  status: Exclude<QueryResult<unknown>['status'], 'ok'>; message?: string; retry?: () => void; backToPage?: () => void;
}) {
  const { remaining } = useContext(ReportCooldownContext);
  return <div className="ca-fetch-state">
    <p className="ca-note" role={status === 'loading' || status === 'inactive' || status === 'rateLimited' ? 'status' : 'alert'}>
      {message ?? texts[status === 'inactive' ? 'loading' : status]}
    </p>
    {(status === 'error' || status === 'rateLimited') && retry && <button type="button" className="ca-btn"
      disabled={remaining > 0} onClick={retry}>
      <RefreshCw size={15} aria-hidden="true" />ลองอีกครั้ง
    </button>}
    {(status === 'error' || status === 'rateLimited') && backToPage && <button type="button" className="ca-btn"
      onClick={backToPage}><ArrowLeft size={15} aria-hidden="true" />กลับหน้าที่ดูล่าสุด</button>}
  </div>;
}
function Pager({ label, offset, limit, total, onPage }: {
  label: string; offset: number; limit: number; total: number; onPage: (offset: number) => void;
}) {
  if (total <= limit && offset === 0) return null;
  return <div className="ca-pages" role="group" aria-label={label}>
    <button type="button" className="ca-btn" disabled={offset === 0} onClick={() => onPage(Math.max(0, offset - limit))}>ก่อนหน้า</button>
    <span className="ca-note" role="status">{total <= offset ? 'ไม่มีรายการในหน้านี้' : `${offset + 1}–${Math.min(offset + limit, total)} จาก ${total}`}</span>
    <button type="button" className="ca-btn" disabled={offset + limit >= total} onClick={() => onPage(offset + limit)}>ถัดไป</button>
  </div>;
}
const stages = new Map(Object.entries({
  PATIENT_INFORMATION: 'ซักประวัติ', ASSESSMENT: 'ตรวจประเมิน', DIAGNOSIS: 'ข้อวินิจฉัย',
  NURSING_INTERVENTION: 'แผนการพยาบาล', MEDICATION: 'บริหารยา', IO_BALANCE: 'สมดุลสารน้ำ',
  ABC_ASSESSMENT: 'ประเมิน ABC', ECG_PLACEMENT: 'ติดขั้ว ECG', ECG_INTERPRETATION: 'อ่านผล ECG',
  EMERGENCY_TREATMENT: 'การพยาบาลฉุกเฉิน',
}));
const points = new Map(Object.entries({
  head: 'ศีรษะ', chest: 'ทรวงอก', arm: 'ต้นแขน', wrist: 'ข้อมือ', finger: 'ปลายนิ้ว', leg: 'หน้าแข้ง',
  bp: 'เครื่องวัดความดัน', spo2: 'SpO₂', interview: 'ซักประวัติ', stethoscope: 'หูฟังแพทย์', hand: 'ประเมิน ABC', palpate: 'กดบุ๋ม',
  'iv-intake': 'สารน้ำ IV', 'oral-intake': 'น้ำดื่ม', 'urine-output': 'ปัสสาวะ', intake: 'สารน้ำเข้า', output: 'สารน้ำออก',
  'intake-total': 'ยอดสารน้ำเข้า', 'output-total': 'ยอดสารน้ำออก', 'balance-total': 'สมดุลสุทธิ',
  care: 'การพยาบาล', selection: 'ตัวเลือก', positive: 'สมดุลบวก', negative: 'สมดุลลบ', decision: 'ผลที่เลือก',
  'rhythm-answer': 'จังหวะหัวใจ', 'emergency-medication': 'ยาฉุกเฉิน', leads: 'ขั้ว ECG', board: 'แผงติดขั้ว',
  form: 'แบบบันทึก', confirm: 'ยืนยัน', preparation: 'การเตรียมยา', sequence: 'ลำดับขั้นตอน', amount: 'ปริมาตรยา',
  step_order_check: 'ตรวจคำสั่งยา', step_label_check: 'ตรวจฉลากยา', step_handwash_prep: 'เตรียมอุปกรณ์',
  step_draw_med: 'เตรียมยาในกระบอก', step_recheck_label: 'ตรวจฉลากซ้ำ', step_patient_id: 'ยืนยันตัวผู้ป่วย',
  step_administer_record: 'บันทึกให้ยา', syringe: 'กระบอกฉีดยา', needle: 'เข็ม', pad: 'แผ่นแอลกอฮอล์',
  order: 'คำสั่งยา', allergy: 'ประวัติแพ้ยา', ampoule: 'แอมพูล', recheck: 'ตรวจซ้ำ', label: 'ฉลากยา',
  wristband: 'สายรัดข้อมือ', 'patient-file': 'แฟ้มผู้ป่วย', monitor: 'มอนิเตอร์', mar: 'บันทึก MAR',
  'missing-label': 'ข้อมูลฉลากที่ขาด', 'aseptic-review': 'ทบทวนขั้นปลอดเชื้อ',
  drug: 'ชื่อยา', dose: 'ขนาดยา', route: 'วิธีให้ยา', 'side-effect': 'ผลข้างเคียง', monitoring: 'การติดตาม',
  field: 'ช่องคำตอบ', 'label-reader': 'แท่นตรวจฉลาก', 'sterile-tray': 'ถาดเตรียมอุปกรณ์', 'syringe-label': 'ฉลากบนกระบอก',
  'care-oxygen': 'ออกซิเจน', 'care-labs': 'ผลตรวจ', 'care-monitoring': 'ติดตามการไหลเวียน',
  'care-diuresis': 'ยาขับปัสสาวะ', 'care-drinking': 'การดื่มน้ำ', 'care-supine': 'การจัดท่า',
  'position-high-fowler': 'ท่า High Fowler', 'rapid-iv-fluid': 'เพิ่มสารน้ำ IV', 'monitor-ecg-vitals': 'ติดตาม ECG และสัญญาณชีพ',
  'patient-walking': 'ลุกเดิน', 'oxygen-support': 'ให้ออกซิเจน', 'ordered-furosemide': 'ยา Furosemide',
  response: 'การจัดท่า', oxygen: 'ออกซิเจน', medication: 'ยาตามคำสั่ง',
  'care-output': 'ปริมาตรเลือดออกจากหัวใจ', 'care-gas': 'การแลกเปลี่ยนแก๊ส', 'care-fluid': 'สารน้ำ', 'care-electrolyte': 'เกลือแร่',
}));
function pointName(id: string) {
  if (points.has(id)) return points.get(id);
  if (/^ask-\d+$/.test(id)) return 'คำถามที่ ' + id.slice(4);
  const match = /^(diagnosis|evidence)-([a-z]+|[1-4])$/.exec(id);
  if (!match) return id;
  const [, type, code] = match;
  const label = type === 'diagnosis' ? 'ข้อวินิจฉัย' : 'หลักฐาน';
  const detail = code === 'abdominal' ? 'อาการปวดท้อง' : code === 'secretions' ? 'น้ำมูกและเสมหะ'
    : points.get('care-' + code) ?? code;
  return label + ' ' + detail;
}
const kindLabel = (e: Pick<Action, 'kind' | 'reason'>) => {
  if (e.kind === 'step_success') return 'ทำสำเร็จ';
  if (e.kind === 'wrong_confirmation') return 'ยืนยันผิด';
  switch (e.reason) {
    case 'out_of_order': return 'ผิดลำดับ';
    case 'wrong_tool': return 'ผิดอุปกรณ์';
    case 'wrong_target': return 'ผิดตำแหน่ง';
    default: return 'ไม่ตรงเงื่อนไข (บันทึกเดิม)';
  }
};
const dateFormat = new Intl.DateTimeFormat('th-TH', {
  day: 'numeric', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  timeZone: 'Asia/Bangkok',
});
const date = (value: number | string) => {
  const at = new Date(value);
  return Number.isNaN(at.getTime()) ? 'ไม่มีเวลาที่อ่านได้' : dateFormat.format(at);
};
const caseName = (id: string) => id === 'case-01' ? 'เคส 1' : id === 'case-02' ? 'เคส 2' : id;
const isMistake = (e: Action) => e.kind === 'wrong_confirmation' || e.kind === 'wrong_target';
const stageName = (e: Pick<Action, 'caseId' | 'stageId'>) => caseName(e.caseId) + ' · ' + (stages.get(e.stageId) ?? e.stageId);
const providers = [
  { id: '', label: 'ทั้งหมด' }, { id: 'kku', label: 'KKU Mail' }, { id: 'gmail', label: 'Gmail' },
] as const;
const caseFilters = [
  { id: '', label: 'ทุกเคส' }, { id: 'case-01', label: 'เคส 1' }, { id: 'case-02', label: 'เคส 2' },
] as const;
// The API expands confirmed errors in its per-point rollup. The timeline
// keeps the original action together, even when one confirmation had many points.
function pointPair(item?: string | null, target?: string | null) {
  return [item, target].filter((id): id is string => !!id).map(pointName).join(' → ');
}
function actionPoints(event: Action) {
  const items = event.itemId?.split(':') ?? [];
  const targets = event.targetId?.split(':') ?? [];
  return Array.from({ length: Math.max(items.length, targets.length) }, (_, i) =>
    pointPair(items[i], targets[i] ?? (targets.length === 1 ? targets[0] : ''))).filter(Boolean).join(' / ');
}
type StageSelection = Pick<FrequentMistake, 'caseId' | 'stageId'>;
const stageValue = (e: StageSelection) => e.caseId + '|' + e.stageId;
function useIssueNavigation() {
  const [selected, setSelected] = useState<StageSelection>();
  const [caseId, setCaseId] = useState('');
  const page = useReportPage();
  return { selected, setSelected, caseId, setCaseId, page, clear: () => { setSelected(undefined); setCaseId(''); page.reset(); } };
}
function Issues({ base, path, params, reportFault, navigation }: {
  base: IssuesReport; path: string; params: Record<string, string | number>; reportFault: (state: Fault) => void;
  navigation: ReturnType<typeof useIssueNavigation>;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const focusIssues = () => heading.current?.focus();
  const { selected, setSelected, caseId, setCaseId } = navigation;
  const { offset, move, reset, restore } = navigation.page;
  const frequent = base.frequentMistakes;
  const options: StageSelection[] = frequent.filter(e => !caseId || e.caseId === caseId);
  // If the active stage drops out of the top 100 after refresh, do not
  // silently broaden the query to all stages.
  if (selected && !options.some(e => stageValue(e) === stageValue(selected))) options.push(selected);
  options.sort((a, b) => stageName(a).localeCompare(stageName(b), 'th'));
  const query = useAdminQuery<IssuesReport>(caseId || selected || offset ? endpoint(path, {
    ...params, ...(path === 'player' ? { roundLimit: 1, roundOffset: 0, eventLimit: 1 } : { limit: 1, offset: 0 }), caseId: selected?.caseId ?? caseId, stageId: selected?.stageId ?? '',
    issueLimit: issuePageSize, issueOffset: offset,
  }) : null, reportFault);
  const view = query.status === 'inactive' ? base : query.status === 'ok' ? query.data : null;
  const rows = view?.issues ?? [];
  const truncated = base.frequentMistakeTotal > frequent.length;
  const totals = (id: string) => id ? base.caseTotals.find(e => e.caseId === id)?.count ?? 0 : base.totals.mistakeCount;
  return (
    <section className="ca-card ca-issues" aria-labelledby="ca-issues-title" aria-busy={query.status === 'loading'}>
      <div className="ca-panel-top">
        <span className="ca-icon ca-icon-warm"><TriangleAlert size={21} aria-hidden="true" /></span>
        <div><h2 ref={heading} tabIndex={-1} id="ca-issues-title">จุดที่พลาด</h2><p className="ca-note">เรียงจากจุดที่พลาดบ่อยที่สุด</p></div>
      </div>
      <div className="ca-issue-controls">
        <div className="ca-chips ca-cases" role="group" aria-label="เลือกเคส">
          {caseFilters.map(({ id, label }) => (
            <button type="button" key={id} aria-pressed={caseId === id} onClick={() => {
              setCaseId(id); setSelected(undefined); reset();
            }}><span>{label}</span><b aria-hidden="true">{totals(id)}</b></button>
          ))}
        </div>
        <select aria-label="กรองเคสและขั้นตอน" value={selected ? stageValue(selected) : ''} onChange={e => {
          const stage = options.find(item => stageValue(item) === e.target.value);
          setSelected(stage && { caseId: stage.caseId, stageId: stage.stageId }); reset();
        }}>
          <option value="">{caseId ? 'ทุกขั้นตอน' : 'ทุกเคสและขั้นตอน'}</option>
          {options.map(e => <option key={stageValue(e)} value={stageValue(e)}>{stageName(e)}</option>)}
        </select>
      </div>
      {truncated && <p className="ca-note">ตัวกรองขั้นตอนแสดง {frequent.length} จาก {base.frequentMistakeTotal} รายการที่พบบ่อย
        แต่ยอดรวมและรายการจุดที่พลาดไม่ถูกตัด</p>}
      {view ? <>
        <p className="ca-note ca-count" aria-live="polite">
          พลาด <b data-testid="admin-mistakes">{view.totals.mistakeCount}</b> ครั้ง · {view.issueTotal} จุด
          {view.issueTotal > 0 && <span>ยืนยันผิดหลายช่องพร้อมกัน นับเป็น 1 ครั้ง</span>}
        </p>
        {rows.some(r => r.kind === 'wrong_target' && !r.reason) && <p className="ca-note">บันทึกเดิมไม่ได้แยกว่าผิดลำดับ อุปกรณ์ หรือตำแหน่ง</p>}
        {view.issueTotal > view.issueLimit && <p className="ca-note">แถบเทียบความถี่เฉพาะจุดในหน้านี้</p>}
        {rows.length ? <ol className="ca-issue-list" start={view.issueOffset + 1}>
          {rows.map((row, index) =>
            <li key={JSON.stringify([row.caseId, row.stageId, row.kind, row.reason, row.itemId, row.targetId])} data-testid="admin-problem">
              <span className="ca-index" aria-hidden="true">{String(index + view.issueOffset + 1).padStart(2, '0')}</span>
              <div>
                <span className="ca-meta">{stageName(row)}</span>
                <strong>{pointPair(row.itemId, row.targetId) || 'ไม่ระบุจุดที่พลาด'}</strong>
                <span className="ca-meta ca-kind">{kindLabel(row)}</span>
              </div>
              <b className="ca-badge ca-warm">{row.count} ครั้ง</b>
              <span className="ca-track" aria-hidden="true"><span style={{ width: (100 * row.count / Math.max(1, rows[0].count)) + '%' }} /></span>
            </li>
          )}
        </ol> : <div className="ca-message ca-issue-empty"><Activity aria-hidden="true" />
          <p>{view.issueTotal ? 'ไม่มีจุดที่พลาดในหน้านี้' : 'ยังไม่มีบันทึกการพลาดในเกม'}</p>
          {(caseId || selected) && <small>ลองเลือกเคสหรือขั้นตอนอื่น</small>}
        </div>}
        <Pager label="หน้ารายการจุดที่พลาด" offset={view.issueOffset} limit={view.issueLimit} total={view.issueTotal} onPage={n => { focusIssues(); move(n); }} />
      </> : <RequestState status={query.status === 'ok' ? 'loading' : query.status} retry={() => { focusIssues(); query.retry(); }}
        backToPage={restore && (() => { focusIssues(); restore(); })} />}
    </section>
  );
}

// The same words as the learner's own case report.
const spentTime = (ms: number) => `${Math.floor(Math.round(ms / 1000) / 60)} นาที ${Math.round(ms / 1000) % 60} วิ`;
const surveyText = new Map<string, string>(ALL_SURVEY_ITEMS.map(item => [String(item.id), item.text]));
const confidenceText = new Map<string, string>(confidenceItems.map(item => [String(item.id), item.text]));
function Responses({ title, values, submitted, bank, items }: {
  title: string; values?: Answers; submitted: boolean; bank?: ReturnType<typeof knowledgeQuestions>; items?: Map<string, string>;
}) {
  if (!values || !Object.keys(values).length) return null;
  const mark = (key: string, value: string | number) => {
    if (items?.has(key)) return { title: `${items.get(key)} · ให้ ${value} คะแนน` };
    const asked = submitted ? bank?.find(question => question.id === Number(key)) : undefined;
    return asked && { 'data-mark': asked.correctAnswer === value ? 'right' : 'wrong',
      title: `${asked.question} · ตอบ ${value}${asked.correctAnswer === value ? ' ถูก' : ` คำตอบที่ถูก ${asked.correctAnswer}`}` };
  };
  return <div className="ca-answers">
    <div className="ca-answer-heading"><strong>{title}</strong>
      <small>{submitted ? 'ส่งแล้ว' : 'ยังไม่มีบันทึกการส่ง'}</small></div>
    {Object.entries(values).map(([key, value]) => <span key={key} {...mark(key, value)}>{key.replace(/^q/, '')}: {value}</span>)}
  </div>;
}

// This is a count of identifiable visits, not a count of events or of scored actions.
function RoundVisits({ visits }: { visits?: CaseVisits[] }) {
  if (!visits) return null; // An older reporting server did not supply visit coverage.
  return <div className="ca-round-visits">
    <strong>ครั้งที่เข้าเคสจากเหตุการณ์ที่ซิงก์</strong>
    {visits.length ? visits.map(v => <p className="ca-meta" key={v.caseId}>{caseName(v.caseId)} ·
      {' '}{v.identifiedVisits ? `ระบุได้ ${v.identifiedVisits} ครั้ง` : 'ยังระบุจำนวนครั้งไม่ได้'}
      {v.unidentifiedEvents > 0 && ` · อีก ${v.unidentifiedEvents} เหตุการณ์ไม่ระบุครั้งที่เข้า`}</p>)
      : <p className="ca-meta">ยังไม่มีเหตุการณ์ที่ซิงก์สำหรับนับครั้งที่เข้าเคส</p>}
  </div>;
}
function RoundData({ data }: { data: NonNullable<Round['data']> }) {
  // The saved cursor is a position, not the number answered: all five forms let learners jump.
  const instrument = [
    { step: 'pre', answers: data.preAnswers }, { step: 'post', answers: data.postAnswers },
    { step: 'before', answers: data.confidenceBefore }, { step: 'after', answers: data.confidenceAfter },
    { step: 'survey', answers: data.surveyScores },
  ].find(item => item.step === data.step);
  return <>
    <p className="ca-meta">ขั้นล่าสุด: {steps.get(data.step) ?? data.step}
      {instrument && ` · ข้อที่ ${data.cursor + 1} · ${instrument.answers === undefined
        ? 'บันทึกนี้ไม่ระบุข้อมูลคำตอบ' : `บันทึกคำตอบแล้ว ${Object.keys(instrument.answers).length} ข้อ`}`}
      {data.step === 'lessons' && ` · บทที่ ${data.selectedLesson}`}
    </p>
    <p className="ca-meta">บทเรียนที่ทบทวน: {data.reviewed.join(', ') || 'ยังไม่มี'} · รุ่นแบบทดสอบ {data.version}</p>
    {!!data.sent.length && <p className="ca-meta">ส่งแล้ว: {data.sent.map(step => steps.get(step) ?? step).join(', ')}</p>}
    <p>คะแนนก่อนเรียน <b>{data.preScore ?? 'ยังไม่มีผล'}</b> · หลังเรียน <b>{data.postScore ?? 'ยังไม่มีผล'}</b></p>
    {data.cases?.map(c => <p key={c.caseId} className="ca-case-line">
      <b>{caseName(c.caseId)}</b> · การกระทำในผลเคส {c.attempts} ครั้ง · นับผิดในผลเคส {c.mistakes} ครั้ง · ใช้คำใบ้ {c.hints} ครั้ง
      {' · '}{spentTime(c.durationMs)} · {c.score == null ? 'ไม่คิดคะแนน' : <b>คะแนนฝึก {c.score}</b>}
    </p>)}
    <Responses title="คำตอบก่อนเรียน" values={data.preAnswers} submitted={data.sent.includes('pre')} bank={knowledgeQuestions('pre', data.version)} />
    <Responses title="คำตอบหลังเรียน" values={data.postAnswers} submitted={data.sent.includes('post')} bank={knowledgeQuestions('post', data.version)} />
    <Responses title="ความมั่นใจก่อนเรียน" values={data.confidenceBefore} submitted={data.sent.includes('before')} items={confidenceText} />
    <Responses title="ความมั่นใจหลังเรียน" values={data.confidenceAfter} submitted={data.sent.includes('after')} items={confidenceText} />
    <Responses title="แบบสอบถาม" values={data.surveyScores} submitted={data.sent.includes('survey')} items={surveyText} />
  </>;
}

function Timeline({ base, params, reportFault }: {
  base: PlayerReport; params: Record<string, string | number>; reportFault: (state: Fault) => void;
}) {
  const { offset, move, restore } = useReportPage();
  const summary = useRef<HTMLElement>(null);
  const query = useAdminQuery<PlayerReport>(offset ?
    endpoint('player', { ...params, eventLimit: pageSize, eventOffset: offset, issueLimit: 1, roundLimit: 1, roundOffset: 0 }) : null, reportFault);
  const view = query.status === 'inactive' ? base : query.status === 'ok' ? query.data : null;
  return <details className="ca-card ca-toggle">
    <summary ref={summary}><span className="ca-icon" aria-hidden="true"><History size={19} /></span>ลำดับการเล่น ({base.totals.eventCount} เหตุการณ์)</summary>
    <p className="ca-note">เรียงจากเก่าไปใหม่ ตามเวลาที่บันทึกในเครื่องผู้เล่น · เวลาไทย</p>
    {view ? <>
      <ol className="ca-timeline" start={view.eventOffset + 1}>
        {view.player.events.map(e => <li key={e.eventId} data-testid="admin-event">
          <span className="ca-meta">{date(e.atMs)}{e.roundNumber && ` · รอบ ${e.roundNumber}`} · {stageName(e)}
            {e.attemptNumber && ` · ครั้งที่เข้าเคส ${e.attemptNumber}`}</span>
          <div><b className={isMistake(e) ? 'ca-wrong' : 'ca-right'}>{kindLabel(e)}</b>
            {' '}{actionPoints(e)}</div>
        </li>)}
      </ol>
      {!view.player.events.length && <p className="ca-note">ไม่มีเหตุการณ์ในหน้านี้</p>}
      <Pager label="หน้าลำดับการเล่น" offset={view.eventOffset} limit={view.eventLimit} total={view.totals.eventCount} onPage={n => {
        // The pager unmounts while waiting. Keep keyboard navigation inside the open timeline.
        summary.current?.focus({ preventScroll: true });
        move(n);
      }} />
    </> : <RequestState status={query.status === 'ok' ? 'loading' : query.status} retry={query.retry}
      backToPage={restore && (() => { restore(); summary.current?.focus(); })} />}
  </details>;
}

function ExportExcel({ request, detail, single = false, research = false, reportFault }: {
  request: ReportRequest; detail: boolean; single?: boolean; research?: boolean; reportFault: (state: Fault) => void;
}) {
  const { owner, status } = useContext(AccessContext);
  const { remaining, blocked, limit } = useContext(ReportCooldownContext);
  const active = useRef<AbortController>();
  const [running, setRunning] = useState(false);
  const [notice, setNotice] = useState('');
  const { path, body } = request;
  useLayoutEffect(() => {
    setRunning(false);
    setNotice('');
    return () => { active.current?.abort(); active.current = undefined; };
  }, [owner, status, path, body]);

  async function download() {
    if (status !== 'ready' || !owner || active.current || blocked(owner)) return;
    const controller = new AbortController();
    const { signal } = controller;
    active.current = controller;
    setRunning(true);
    setNotice('');
    const timeout = setTimeout(() => {
      if (active.current === controller) {
        setNotice('ดาวน์โหลดไม่สำเร็จ กรุณาลองอีกครั้ง');
        controller.abort();
      }
    }, 30_000);
    try {
      const res = await fetch(path, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Cardiosim-Owner': owner },
        body, cache: 'no-store', credentials: 'same-origin', redirect: 'error', signal,
      });
      if (signal.aborted) return;
      if (res.status === 401 || res.status === 403) { reportFault(res.status === 401 ? 'signedOut' : 'forbidden'); return; }
      if (res.status === 429) {
        limit(owner, res.headers.get('Retry-After'));
        setNotice('ระบบกำลังจำกัดการเรียกรายงาน กรุณารอก่อนลองอีกครั้ง');
        return;
      }
      if (res.status === 404 || res.status === 413) {
        setNotice(res.status === 404 ? 'ไม่พบข้อมูลสำหรับดาวน์โหลด' : research
          ? 'ข้อมูลเกิน 500 รอบ กรุณาลดช่วงวันที่หรือเพิ่มตัวกรอง' : detail
          ? 'ข้อมูลเกิน 500 รอบ กรุณาเลือกรอบที่ต้องการ'
          : 'ผลค้นหาเกิน 1,000 บัญชี กรุณาเพิ่มตัวกรอง');
        return;
      }
      if (!res.ok || res.headers.get('Content-Type') !== 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') {
        throw new Error('Invalid workbook response');
      }
      const file = await res.blob();
      if (signal.aborted) return;
      if (!file.size) throw new Error('Empty workbook');
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = research ? 'cardiosim-research.xlsx' : detail ? 'cardiosim-rounds.xlsx' : 'cardiosim-players.xlsx';
      try { document.body.append(link); link.click(); }
      finally { link.remove(); setTimeout(() => URL.revokeObjectURL(url), 30_000); }
      setNotice('สร้างไฟล์ Excel แล้ว');
    } catch {
      if (!signal.aborted) setNotice('ดาวน์โหลดไม่สำเร็จ กรุณาลองอีกครั้ง');
    } finally {
      clearTimeout(timeout);
      if (active.current === controller) { active.current = undefined; setRunning(false); }
    }
  }

  return <div className="ca-export">
    <button type="button" className="ca-btn" disabled={status !== 'ready' || running || remaining > 0} onClick={() => void download()}>
      <Download size={17} aria-hidden="true" />
      {running ? 'กำลังเตรียมไฟล์…' : research ? 'ดาวน์โหลดสำหรับ SPSS (.xlsx)' : detail ? (single ? 'ดาวน์โหลดรอบนี้ (.xlsx)' : 'ดาวน์โหลดทุกรอบ (.xlsx)') : 'ดาวน์โหลดรายชื่อผู้เล่น (.xlsx)'}
    </button>
    <p className="ca-note">{research ? 'ทุกบัญชีตามตัวกรอง · ใช้รหัสแทนอีเมลในไฟล์นี้ · สูงสุด 500 รอบที่บันทึกความคืบหน้า'
      : detail ? 'ผลการฝึก คะแนน และคำตอบ · ไม่รวมลำดับเหตุการณ์'
      : 'สรุปผู้เล่นทุกหน้าตามตัวกรอง · มีอีเมลในไฟล์'}</p>
    {notice && <p className="ca-note" role="status">{notice}</p>}
  </div>;
}

function PlayerDetail({ playerId, period, reportFault, round, setRound, roundPage, issueNavigation, focusPlayer }: {
  period: Period;
  playerId: string; reportFault: (state: Fault) => void; round: string; setRound: (round: string) => void;
  roundPage: ReturnType<typeof useReportPage>; issueNavigation: ReturnType<typeof useIssueNavigation>; focusPlayer: () => void;
}) {
  const { offset: roundOffset, move: setRoundOffset, restore: restoreRoundPage } = roundPage;
  const roundPicker = useRef<HTMLSelectElement>(null);
  const selection = { playerId, ...period, roundLimit: pageSize, roundOffset, eventLimit: pageSize, eventOffset: 0, issueLimit: issuePageSize };
  // The round picker is tied to a page of all rounds, regardless of which
  // single round is being examined in the independent report below.
  const listing = useAdminQuery<PlayerReport>(endpoint('player', selection), reportFault);
  const query = useAdminQuery<PlayerReport>(round ? endpoint('player', { ...selection, roundId: round, roundLimit: 1, roundOffset: 0 }) : null, reportFault);
  if (listing.status !== 'ok') return <section className="ca-card" data-testid="admin-player-detail">
    <RequestState status={listing.status} retry={() => { focusPlayer(); listing.retry(); }} backToPage={restoreRoundPage && (() => {
      focusPlayer(); restoreRoundPage(); requestAnimationFrame(() => roundPicker.current?.focus({ preventScroll: true }));
    })} />
  </section>;
  const base = listing.data;
  const report = query.status === 'inactive' ? base : query.status === 'ok' ? query.data : null;
  // The picker still needs the page of all rounds. The scores must instead
  // come from the same response as the visible issues and events: a player
  // may have synced this round after the picker was loaded.
  const scoreRounds = report?.player.rounds.filter(item => !round || item.roundId === round) ?? [];
  const currentRound = round ? scoreRounds[0] : undefined;
  const rounds = base.player.rounds.map(item => item.roundId === currentRound?.roundId ? currentRound : item);
  return <>
    <label className="ca-round">
      <Layers3 size={19} aria-hidden="true" /><span>รอบการเล่น</span>
      <select ref={roundPicker} aria-label="รอบการเล่น" value={round} onChange={e => setRound(e.target.value)}>
        <option value="">ทุกรอบ ({base.totals.roundCount})</option>
        {rounds.map(r => <option key={r.roundId} value={r.roundId}>
          รอบ {r.roundNumber} · {r.data ? date(r.updatedAt) : 'มีเฉพาะเหตุการณ์'}
        </option>)}
      </select>
    </label>
    <Pager label="หน้ารอบการเล่น" offset={roundOffset} limit={base.roundLimit} total={base.totals.roundCount}
      onPage={n => { focusPlayer(); setRound(''); setRoundOffset(n); }} />
    {report ? <>
      <PersonalProgress report={report} single={!!round} />
      <Issues key={'points-' + round} navigation={issueNavigation} base={report} path="player" params={{ ...selection, roundId: round }} reportFault={reportFault} />
      {report.totals.eventCount > 0 && <Timeline key={'log-' + round} base={report} params={{ ...selection, roundId: round }} reportFault={reportFault} />}
      <section className="ca-card ca-scores" aria-labelledby="ca-scores-title">
        <div className="ca-panel-top"><span className="ca-icon"><ClipboardList size={21} aria-hidden="true" /></span>
          <h2 id="ca-scores-title">ผลการฝึกและคำตอบ</h2></div>
        <p className="ca-note">คะแนนจากเกมจำลอง ไม่ใช่ผลรับรองอย่างเป็นทางการ</p>
        {scoreRounds.length > 0 && <ExportExcel request={endpoint('player', { playerId, ...period, roundId: round, format: 'xlsx' })}
          detail single={Boolean(round)} reportFault={reportFault} />}
        {scoreRounds.some(r => r.data && r.data.cases.length > 0) &&
          <p className="ca-note">ผลเคสอาจนับผิดน้อยกว่าจำนวนครั้งที่พลาด เพราะบางกิจกรรมให้ลองใหม่โดยไม่หักคะแนน</p>}
        {scoreRounds.map(r =>
          <details key={r.roundId} className="ca-toggle" open={round === r.roundId || base.totals.roundCount === 1}>
            <summary>รอบ {r.roundNumber} · {r.data ? date(r.updatedAt) : 'ยังไม่มีผลการฝึก'}</summary>
            <RoundVisits visits={report.player.caseVisits?.filter(v => v.roundId === r.roundId)} />
            {r.data && <RoundData data={r.data} />}
          </details>)}
        {!scoreRounds.length && <p className="ca-note ca-fetch-state">{round ? 'ยังไม่พบข้อมูลล่าสุดของรอบที่เลือก' : 'ยังไม่พบรอบที่บันทึก'}</p>}
      </section>
    </> : <section className="ca-card" data-testid="admin-player-detail">
      <RequestState status={query.status === 'ok' ? 'loading' : query.status} retry={query.retry} />
    </section>}
  </>;
}

const mean = (value: number | null) => value == null ? '–' : value.toFixed(1);

function PeriodFilter({ period, apply }: { period: Period; apply: (value: Period) => void }) {
  const [custom, setCustom] = useState(false);
  const [draft, setDraft] = useState(period);
  const { from, to } = period;
  useEffect(() => { setDraft({ from, to }); }, [from, to]);
  const preset = custom ? 'custom' : periodPreset(period);
  const backwards = !!(draft.from && draft.to && draft.from > draft.to);
  function edit(patch: Partial<Period>, valid: boolean) {
    const next = { ...draft, ...patch };
    setDraft(next);
    // A year is typed one digit at a time. Wait for a whole, sensible date before asking the server.
    if (valid && !(next.from && next.to && next.from > next.to)) apply(next);
  }
  return <div className="ca-period">
    <select aria-label="ช่วงวันที่" title="นับจากวันที่ซิงก์รอบครั้งแรก เวลาไทย" value={preset} onChange={event => {
      const choice = event.target.value;
      setCustom(choice === 'custom');
      if (choice !== 'custom') apply(presetPeriod(choice));
    }}>{periodPresets.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select>
    {preset === 'custom' && <div className="ca-dates">
      <label>ตั้งแต่<input type="date" min="2020-01-01" max="2100-12-31" value={draft.from}
        onChange={e => edit({ from: e.target.value }, e.target.validity.valid)} /></label>
      <label>ถึง<input type="date" min="2020-01-01" max="2100-12-31" value={draft.to}
        onChange={e => edit({ to: e.target.value }, e.target.validity.valid)} /></label>
      <p className="ca-note" role="status">{backwards ? 'วันที่เริ่มต้นต้องไม่เกินวันสิ้นสุด' : 'นับจากวันที่ซิงก์รอบครั้งแรก เวลาไทย'}</p>
    </div>}
  </div>;
}

function PersonalProgress({ report, single }: { report: PlayerReport; single: boolean }) {
  const scores = report.scores;
  const rounds = report.player.rounds;
  if (!rounds.length) return null;
  return <section className="ca-card ca-progress">
    <div className="ca-panel-top"><span className="ca-icon"><TrendingUp size={19} aria-hidden="true" /></span><h2>พัฒนาการรายรอบ</h2></div>
    {!single && scores && <p className="ca-note">{scores.paired && scores.preMean != null && scores.postMean != null
      ? `เฉลี่ยทุกหน้า · ส่งครบ ${scores.paired} รอบ · ก่อนเรียน ${mean(scores.preMean)} → หลังเรียน ${mean(scores.postMean)} (${signed(Math.round((scores.postMean - scores.preMean) * 10) / 10)})`
      : 'ยังไม่มีรอบที่ส่งแบบทดสอบครบทั้งสองครั้ง'}</p>}
    <table><caption>คะแนนเต็ม 10 · แสดงเฉพาะผลที่ส่งแล้วในหน้านี้</caption>
      <thead><tr><th>รอบ</th><th>ก่อนเรียน</th><th>หลังเรียน</th><th>ผลต่าง</th></tr></thead>
      <tbody>{rounds.map(({ roundId, roundNumber, data }) => {
        const pre = data?.sent.includes('pre') ? data.preScore : null;
        const post = data?.sent.includes('post') ? data.postScore : null;
        return <tr key={roundId}><th scope="row">{roundNumber}</th><td>{pre ?? '–'}</td><td>{post ?? '–'}</td>
          <td>{pre != null && post != null ? signed(post - pre) : '–'}</td></tr>;
      })}</tbody>
    </table>
  </section>;
}

function PersonCard({ learner, children }: { learner: Learner; children: React.ReactNode }) {
  const { status, step, pre, post, case1, case2, updatedAt } = learner;
  const at = step ? stepIds.indexOf(step) : -1;
  return <section className="ca-card ca-person" aria-labelledby="ca-inspect">
    <div className="ca-person-top">
      <span className={`ca-avatar ca-avatar-${learner.accountType}`} aria-hidden="true">{learner.email.slice(0, 1).toUpperCase()}</span>
      <div>{children}
        <p><em className={`ca-badge ca-${learner.accountType}`}>{providerName(learner.accountType)}</em>
          {status && <StatusChip status={status} days={daysSince(updatedAt)} />}
          {updatedAt && <span className="ca-note" title={date(updatedAt)}>เล่นล่าสุด {agoText(updatedAt)}</span>}</p></div>
    </div>
    {at >= 0 && <ol className="ca-path" aria-label={`ขั้นล่าสุด ${steps.get(step!)} ขั้นที่ ${at + 1} จาก ${stepIds.length}`}>{stepIds.map((id, i) =>
      <li key={id} className={i < at ? 'ca-done' : i === at ? `ca-now ca-${status}` : ''} aria-current={i === at ? 'step' : undefined}>
        <span aria-hidden="true">{i + 1}</span><small>{steps.get(id)}</small></li>)}</ol>}
    {status === 'unsynced' && <p className="ca-note">{statusHelp.unsynced}</p>}
    {at >= 0 && <dl className="ca-facts">
      <div><dt>ก่อน → หลังเรียน</dt><dd>{pre ?? '–'} → {post ?? '–'}<small>/10</small></dd></div>
      <div><dt>เคส 1</dt><dd>{case1 ?? '–'}<small>/100</small></dd></div>
      <div><dt>เคส 2</dt><dd>{case2 ?? '–'}<small>/100</small></dd></div>
      <div><dt>พลาดทุกรอบ</dt><dd>{learner.mistakeCount}<small> ครั้ง</small></dd></div>
    </dl>}
  </section>;
}

/** An upright phone: there the section links stick under the top edge and take their own room (see admin.css). */
const phoneQuery = '(max-width: 760px) and (min-height: 481px)';
const watchPhone = (changed: () => void) => {
  const media = window.matchMedia(phoneQuery);
  media.addEventListener('change', changed);
  return () => media.removeEventListener('change', changed);
};
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
function goTo(id: string) {
  const target = document.getElementById(id);
  target?.focus({ preventScroll: true });
  target?.scrollIntoView({ block: 'start', behavior: calm() ? 'auto' : 'smooth' });
}
const sections = [['ca-inspect', 'ภาพรวม', ChartNoAxesColumn], ['ca-players-title', 'ผู้เรียน', UsersRound],
  ['ca-issues-title', 'จุดที่พลาด', TriangleAlert], ['ca-export-title', 'ส่งออก', FileDown]] as const;
/** Marks the history entry made by opening a learner. The learner's id is never written there or in the address. */
const detailMark = 'caDetail';
const onDetail = () => !!(window.history.state as Record<string, unknown> | null)?.[detailMark];
const markDetail = (on: boolean) => ({ ...(window.history.state as object | null), [detailMark]: on || undefined });

function ReportView({ reportFault, onBusy, onLoaded, refresh }: {
  reportFault: (state: Fault) => void; onBusy: (busy: boolean) => void; onLoaded: (at: number) => void; refresh: number;
}) {
  const phone = useSyncExternalStore(watchPhone, () => window.matchMedia(phoneQuery).matches);
  // What is typed is an address of a person, so it stays out of the URL. Every other filter lives there.
  const [query, setQuery] = useState('');
  const [view, setView] = useState<View>(() => readView(window.location.hash));
  const { offset, move: setOffset, reset: resetPage, restore: restorePage } = useReportPage((view.page - 1) * pageSize);
  const [selected, setSelected] = useState('');
  // Hold navigation, not report data, across a user-requested refresh. The
  // player panel is unmounted until fresh results confirm this row still exists.
  const [round, setRound] = useState('');
  const roundPage = useReportPage();
  const issueNavigation = useIssueNavigation();
  const inspect = useRef<HTMLHeadingElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const selectedRow = useRef<HTMLButtonElement>(null);
  const firstRow = useRef<HTMLButtonElement>(null);
  const period = { from: view.from, to: view.to };
  const { status, step, sort, dir, type } = view;
  const word = query.trim();
  const filters = { q: word, accountType: type, ...period };
  const rosterFilters = { ...filters, status, step, sort, dir };
  const response = useAdminQuery<Roster>(endpoint('players', { ...rosterFilters, limit: pageSize, offset, issueLimit: issuePageSize }),
    reportFault, word ? 250 : 0, refresh);
  const data = response.status === 'ok' ? response.data : null;
  // Sorting, paging and the roster's own filters do not change the class totals, so those stay on screen meanwhile.
  const classKey = JSON.stringify([filters, refresh]);
  const lastClass = useRef<{ key: string; data: Roster }>();
  if (data) lastClass.current = { key: classKey, data };
  const overview = lastClass.current?.key === classKey ? lastClass.current.data : null;
  useEffect(() => {
    onBusy(response.status === 'loading');
    if (data) onLoaded(Date.now());
  }, [data, response.status, onBusy, onLoaded]);

  const address = viewHash({ ...view, page: offset / pageSize + 1 });
  useEffect(() => {
    const { hash, pathname, search: params } = window.location;
    if (hash !== address) window.history.replaceState(window.history.state, '', pathname + params + address);
  }, [address]);

  function selectPlayer(id: string) {
    if (id !== selected) { setRound(''); roundPage.reset(); }
    if (id && !selected && !onDetail()) window.history.pushState(markDetail(true), '');
    if (!id && selected && onDetail()) window.history.replaceState(markDetail(false), '');
    setSelected(id);
  }
  function choose(id: string, returnTo?: HTMLButtonElement | null) {
    if (id !== selected) issueNavigation.clear();
    selectPlayer(id);
    requestAnimationFrame(() => {
      if (id) selectedRow.current?.scrollIntoView({ block: 'nearest' });
      const target = id ? inspect.current : returnTo?.isConnected ? returnTo : search.current;
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: id && window.matchMedia('(max-width: 900px)').matches ? 'start' : 'nearest' });
    });
  }
  /** Status, step and order describe the roster only. The rest asks about a different class. */
  function change(patch: Partial<View>) {
    if (selected || 'type' in patch || 'from' in patch) issueNavigation.clear();
    setView(current => ({ ...current, ...patch }));
    selectPlayer('');
    resetPage();
  }
  function list(patch: Partial<View>) {
    change(patch);
    if (patch.status || patch.step) requestAnimationFrame(() => goTo('ca-players-title'));
  }
  const pop = useRef<() => void>();
  const follow = useRef<() => void>();
  pop.current = () => { if (selected && !onDetail()) choose('', selectedRow.current); };
  follow.current = () => {
    const next = readView(window.location.hash);
    if (viewHash(next) === address) return;
    change(next);
    resetPage((next.page - 1) * pageSize);
  };
  useEffect(() => {
    const back = () => pop.current?.(), hash = () => follow.current?.();
    window.addEventListener('popstate', back);
    window.addEventListener('hashchange', hash);
    return () => { window.removeEventListener('popstate', back); window.removeEventListener('hashchange', hash); };
  }, []);

  const near = data?.players ?? [];
  const at = near.findIndex(p => p.id === selected), player = near[at];
  // If newly synced accounts moved this row off the page, drop its drill-down
  // before showing the refreshed overview. Never carry one player's round forward.
  const lost = !!data && !!selected && !player;
  useEffect(() => { if (lost) { selectPlayer(''); issueNavigation.clear(); } });
  const accounts = overview ? overview.accounts ?? overview.total : 0;
  const rosterFiltered = !!(status || step), classFiltered = !!(word || type || period.from || period.to);
  if (overview && !accounts && !rosterFiltered && !classFiltered) {
    return <section className="ca-card ca-message ca-empty"><Nurse />
      <p role="status"><strong>ยังไม่มีผู้เล่นที่ส่งข้อมูล</strong></p>
      <p>เมื่อผู้เรียนเข้าสู่ระบบด้วย KKU Mail หรือ Gmail แล้วเล่นขณะต่ออินเทอร์เน็ต รายชื่อและคะแนนจะขึ้นที่หน้านี้ กด “โหลดใหม่” เพื่อตรวจอีกครั้ง</p></section>;
  }
  const mistake = overview?.frequentMistakes[0];
  const searching = !!word, home = !selected && !searching;
  const jump = home && <nav className="ca-jump" aria-label="ไปยังส่วนของหน้า">{sections.map(([id, label, Icon]) =>
    <button type="button" key={id} onClick={() => goTo(id)}><Icon size={19} aria-hidden="true" />{label}</button>)}</nav>;
  return <>
    <div className="ca-toolbar">
      <label className="ca-input">
        <Search size={19} aria-hidden="true" />
        <input ref={search} type="search" autoComplete="off" spellCheck={false} aria-label="ค้นหาอีเมล" placeholder="ค้นหาอีเมล"
          maxLength={128} value={query} onChange={e => { setQuery(e.target.value); selectPlayer(''); resetPage(); issueNavigation.clear(); }}
          onKeyDown={e => { if ((e.key === 'ArrowDown' || e.key === 'Enter') && firstRow.current) { e.preventDefault(); firstRow.current.focus(); } }} />
      </label>
      <div className="ca-chips ca-provider" role="group" aria-label="ประเภทบัญชี">
        {providers.map(({ id, label }) => <button key={id} type="button" aria-pressed={type === id} onClick={() => change({ type: id })}>{label}</button>)}
      </div>
      <PeriodFilter period={period} apply={change} />
      {!phone && jump}
    </div>
    {phone && jump}
    {!selected && <h2 ref={inspect} tabIndex={-1} id="ca-inspect">{searching || type ? 'ภาพรวมผลค้นหา' : 'ภาพรวมทุกบัญชี'}</h2>}
    {home && !overview && response.status === 'loading' && <div className="ca-skeleton ca-overview" aria-hidden="true"><i /><i /></div>}
    {home && overview && <>
      <div className="ca-overview">
        <ClassSummary accounts={accounts} rounds={overview.totals.roundCount} mistakes={overview.totals.mistakeCount}
          learning={overview.learning} progress={overview.progress} status={status} pick={id => list({ status: id })} />
        {accounts > 0 && <Advice progress={overview.progress} weakest={mistake && { name: stageName(mistake), count: mistake.count, total: overview.totals.mistakeCount }}
          openStuck={() => list({ status: 'idle', step: '', sort: 'activity', dir: 'asc' })} openMistakes={() => goTo('ca-issues-title')} />}
      </div>
      {accounts > 0 && <div className="ca-charts">
        {overview.progress && <StepChart progress={overview.progress} step={step} pick={id => list({ step: id })} />}
        {overview.learning && <LearningCards learning={overview.learning} evaluation={overview.evaluation} />}
        {overview.daily && <DailyChart days={overview.daily} from={period.from} />}
      </div>}
    </>}
    <div className="ca-columns" data-open={!!selected} data-person={!!player}>
      <section className="ca-card ca-roster" aria-labelledby="ca-players-title" aria-busy={!data}>
        <div className="ca-panel-top">
          <span className="ca-icon"><UsersRound size={21} aria-hidden="true" /></span>
          <div><h2 id="ca-players-title" tabIndex={-1}>ผู้เรียน</h2>
            <p className="ca-note" role="status">{!data ? 'เลือกบัญชีเพื่อดูรายรอบ' : data.total ? `พบ ${data.total} บัญชี กดชื่อเพื่อดูรายละเอียด` : 'ไม่พบผู้เล่นที่ตรงกับตัวกรอง'}</p></div>
          {!selected && overview?.progress && <div className="ca-roster-tools">
            <select aria-label="กรองสถานะ" value={status} onChange={e => change({ status: e.target.value as Status | '' })}>
              <option value="">ทุกสถานะ</option>{statuses.map(id => <option key={id} value={id}>{statusNames[id]}</option>)}</select>
            <select aria-label="กรองขั้นล่าสุด" value={step} onChange={e => change({ step: e.target.value })}>
              <option value="">ทุกขั้น</option>{stepIds.map(id => <option key={id} value={id}>{steps.get(id)}</option>)}</select>
            <SortSelect order={{ sort, dir }} change={change} />
          </div>}
        </div>
        {!selected && rosterFiltered && <div className="ca-filter-note">
          <p>{[status && statusHelp[status], step && `ขั้นล่าสุดคือ${steps.get(step)}`].filter(Boolean).join(' · ')}</p>
          <button type="button" className="ca-btn" onClick={() => change({ status: '', step: '' })}><X size={16} aria-hidden="true" />ดูทุกคน</button></div>}
        {data && data.players.length > 0 && <RosterTable ref={selectedRow} first={firstRow} learners={data.players} selected={selected}
          order={{ sort, dir }} change={change} choose={id => choose(id)} />}
        {data && !data.total && <div className="ca-message"><SearchX size={40} aria-hidden="true" />
          <p>ลองพิมพ์อีเมลให้สั้นลง หรือล้างตัวกรอง</p>
          <button type="button" className="ca-btn" onClick={() => { setQuery(''); change({ type: '', from: '', to: '', status: '', step: '' }); search.current?.focus(); }}>ล้างตัวกรองทั้งหมด</button></div>}
        {data && <Pager label="หน้ารายชื่อผู้เล่น" offset={offset} limit={data.limit} total={data.total}
          onPage={n => { if (selected) issueNavigation.clear(); selectPlayer(''); setOffset(n); requestAnimationFrame(() => goTo('ca-players-title')); }} />}
        {!data && <><RequestState status={response.status === 'ok' ? 'loading' : response.status} retry={response.retry}
          backToPage={restorePage && (() => { restorePage(); choose(''); })} />
          {response.status === 'loading' && <div className="ca-skeleton ca-skeleton-rows" aria-hidden="true"><i /><i /><i /><i /><i /><i /></div>}</>}
      </section>
      {player && <section className="ca-focus" aria-label="รายละเอียดผู้เรียน">
        <div className="ca-walk">
          <button type="button" className="ca-return" onClick={() => {
            const row = selectedRow.current, back = onDetail();
            choose('', row);
            if (back) window.history.back();
          }}><ArrowLeft size={17} aria-hidden="true" />กลับไปดูภาพรวม</button>
          <span role="group" aria-label="ผู้เรียนคนอื่นในหน้านี้">
            <button type="button" className="ca-btn" aria-label="ผู้เรียนคนก่อนหน้า" disabled={!at} onClick={() => choose(near[at - 1].id)}><ChevronLeft size={18} aria-hidden="true" /></button>
            <small aria-label={`คนที่ ${at + 1} จาก ${near.length} ในหน้านี้`}>{at + 1}/{near.length}</small>
            <button type="button" className="ca-btn" aria-label="ผู้เรียนคนถัดไป" disabled={at + 1 >= near.length} onClick={() => choose(near[at + 1].id)}><ChevronRight size={18} aria-hidden="true" /></button>
          </span>
        </div>
        <PersonCard learner={player}><h2 ref={inspect} tabIndex={-1} id="ca-inspect"><Email of={player.email} /></h2></PersonCard>
        <PlayerDetail key={player.id} playerId={player.id} period={period} reportFault={reportFault}
          round={round} setRound={id => { setRound(id); issueNavigation.clear(); }} roundPage={roundPage} issueNavigation={issueNavigation} focusPlayer={() => inspect.current?.focus()} />
      </section>}
    </div>
    {!selected && overview && <div className="ca-lessons">
      <Issues key={classKey} navigation={issueNavigation} base={overview} path="players" params={{ ...filters, issueLimit: issuePageSize }} reportFault={reportFault} />
      {overview.choices && accounts > 0 && <HardQuestions key={'hard' + classKey} choices={overview.choices} />}
    </div>}
    {data && accounts > 0 && <section className="ca-card ca-downloads" aria-labelledby="ca-export-title">
      <div className="ca-panel-top"><span className="ca-icon"><FileDown size={20} aria-hidden="true" /></span>
        <div><h2 id="ca-export-title" tabIndex={-1}>นำข้อมูลไปใช้ต่อ</h2><p className="ca-note">ไฟล์ใช้ตัวกรองเดียวกับที่เลือกไว้ตอนนี้</p></div></div>
      {data.total > 0 && <ExportExcel request={endpoint('players', { ...rosterFilters, format: 'xlsx' })} detail={false} reportFault={reportFault} />}
      {!!overview?.learning?.savedRounds && <ExportExcel request={endpoint('players', { ...filters, format: 'research_xlsx' })}
        detail={false} research reportFault={reportFault} />}
      <div className="ca-export"><button type="button" className="ca-btn" onClick={() => window.print()}><Printer size={17} aria-hidden="true" />พิมพ์หรือบันทึกเป็น PDF</button>
        <p className="ca-note">เฉพาะข้อมูลที่แสดงอยู่บนหน้านี้</p></div>
    </section>}
  </>;
}

function useAdminAccess() {
  const [access, setAccess] = useState<Access>({ owner: null, status: 'checking' });
  const controls = useRef<{ recheck: () => void; deny: (fault: Fault) => void }>();
  const recheck = useCallback(() => controls.current?.recheck(), []);
  const deny = useCallback((fault: Fault) => controls.current?.deny(fault), []);
  useEffect(() => {
    let active: AbortController | undefined;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let poll: ReturnType<typeof setTimeout> | undefined;
    let expiry: ReturnType<typeof setTimeout> | undefined;
    let alive = true;
    function stop() {
      active?.abort();
      active = undefined;
      clearTimeout(timeout); clearTimeout(poll); clearTimeout(expiry);
    }
    function schedule(ms = sessionCheckInterval) {
      clearTimeout(poll);
      if (alive && !document.hidden) poll = setTimeout(() => check(), ms);
    }
    function blocked(status: Fault | 'error') {
      clearTimeout(expiry);
      // An unavailable check hides the report while retaining the layout.
      // A verified denial removes the old account subtree and all its data.
      setAccess(prev => ({ owner: status === 'error' ? prev.owner : null, status }));
      schedule();
    }
    function check(redact = false, restart = false) {
      if (!alive || document.hidden) return;
      clearTimeout(poll);
      if (redact) setAccess(prev => prev.status === 'checking' ? prev : { ...prev, status: 'checking' });
      if (active && !restart) return;
      active?.abort();
      clearTimeout(timeout);
      const controller = new AbortController();
      active = controller;
      const { signal } = controller;
      timeout = setTimeout(() => {
        if (active !== controller || !alive) return;
        controller.abort();
        active = undefined;
        blocked('error');
      }, sessionTimeout);
      async function load() {
        try {
          const response = await fetch('/api/cardiosim/v1/session', {
            cache: 'no-store', credentials: 'same-origin', redirect: 'error', signal,
          });
          if (signal.aborted || document.hidden) return;
          if (response.status === 401 || response.status === 403) {
            blocked(response.status === 401 ? 'signedOut' : 'forbidden');
            return;
          }
          if (!response.ok) throw new Error('Session unavailable');
          const { user, expiresAt } = await response.json() as {
            user?: null | { id?: string; role?: string }; expiresAt?: number | null;
          };
          if (signal.aborted || document.hidden) return;
          clearTimeout(expiry);
          if (user === null) { blocked('signedOut'); return; }
          if (user?.role === 'player') { blocked('forbidden'); return; }
          if (user?.role !== 'admin' || typeof user.id !== 'string' || !/^[A-Za-z0-9_.:-]{1,262}$/.test(user.id)
              || (expiresAt != null && !Number.isSafeInteger(expiresAt))) {
            throw new Error('Unsupported session response');
          }
          const remaining = expiresAt == null ? null : expiresAt - Date.now();
          if (remaining !== null && remaining <= 0) { blocked('signedOut'); return; }
          if (remaining !== null) expiry = setTimeout(() => check(true), Math.min(remaining, 2_147_483_647));
          const owner = user.id;
          setAccess(prev => prev.owner === owner && prev.status === 'ready' ? prev : { owner, status: 'ready' });
          schedule();
        } catch {
          if (!signal.aborted && !document.hidden) blocked('error');
        } finally {
          if (active === controller) { clearTimeout(timeout); active = undefined; }
        }
      }
      void load();
    }
    function deactivate() {
      stop();
      setAccess(prev => ({ ...prev, status: 'checking' }));
    }
    function visibility() {
      if (document.hidden) deactivate();
      else check(true, true);
    }
    function focus() { check(); }
    function pageShow(event: PageTransitionEvent) { if (event.persisted) visibility(); }
    const unsubscribe = onBackendSessionChange(() => { check(true, true); });
    controls.current = { recheck: () => check(true, true), deny: fault => { stop(); blocked(fault); } };
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('focus', focus);
    window.addEventListener('pagehide', deactivate);
    window.addEventListener('pageshow', pageShow);
    if (!document.hidden) check(true);
    return () => {
      alive = false;
      controls.current = undefined;
      stop();
      unsubscribe();
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('focus', focus);
      window.removeEventListener('pagehide', deactivate);
      window.removeEventListener('pageshow', pageShow);
    };
  }, []);
  return { access, recheck, deny };
}

const clock = new Intl.DateTimeFormat('th-TH', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok' });
export default function AdminDashboard() {
  const { access, recheck, deny } = useAdminAccess();
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(true);
  const [loadedAt, setLoadedAt] = useState(0);
  const cooldown = useReportCooldown(access.owner);
  const refresh = () => {
    if (access.status === 'ready' && access.owner && cooldown.blocked(access.owner)) return;
    setBusy(true); setReload(n => n + 1); recheck();
  };
  return <main className="ca-admin" data-testid="admin-dashboard">
    <div className="ca-wrap">
      <header className="ca-bar">
        <img className="ca-brand" src="/assets/ui/web/cardiosim-logo.webp" alt="CardioSim Heart Hero Simulation" />
        <div className="ca-title"><h1>ภาพรวมการฝึก</h1>
          <p className="ca-eyebrow"><ShieldCheck size={15} aria-hidden="true" /> สำหรับผู้ดูแล{access.owner === 'demo:admin' && ' · ข้อมูลจำลอง'}</p></div>
        {access.status === 'ready' && loadedAt > 0 && <p className="ca-note ca-updated">ข้อมูลเมื่อ {clock.format(loadedAt)} น.</p>}
        <button type="button" className="ca-btn" disabled={access.status === 'checking' || (access.status === 'ready' && (busy || cooldown.remaining > 0))} onClick={refresh}>
          <RefreshCw aria-hidden="true" size={17} /> โหลดใหม่
        </button>
        <a className="ca-btn" href={backendEntryUrl()}><ArrowLeft size={17} aria-hidden="true" /> กลับหน้าเกม</a>
      </header>
      {access.status !== 'ready' && <section className="ca-card ca-message ca-empty">
        <Nurse />
        <RequestState status={access.status === 'checking' ? 'loading' : access.status}
          message={access.status === 'error' ? 'ตรวจสอบสิทธิ์ผู้ดูแลไม่สำเร็จ จึงซ่อนรายงานไว้' : undefined}
          retry={recheck} />
        {(access.status === 'signedOut' || access.status === 'forbidden') && <>
          <p>{access.status === 'signedOut' ? 'เข้าสู่ระบบที่หน้าเกมก่อน แล้วกด “หน้าผู้ดูแล” ที่แถบด้านบน' : 'ถ้าควรเห็นหน้านี้ ให้ออกจากระบบแล้วเข้าใหม่ด้วยบัญชีที่ได้รับสิทธิ์'}</p>
          <a className="ca-btn ca-btn-main" href={backendEntryUrl()}>ไปหน้าเข้าสู่ระบบ</a></>}
      </section>}
      {access.owner && <div hidden={access.status !== 'ready'}>
        {cooldown.remaining > 0 && <div className="ca-card ca-report-cooldown" data-testid="admin-report-cooldown" role="status">
          <TriangleAlert size={19} aria-hidden="true" />
          <div><strong>ระบบกำลังจำกัดการเรียกรายงาน</strong>
            <p className="ca-note">รอ <span aria-live="off">{cooldown.remaining}</span> วินาที แล้วกดลองอีกครั้ง</p></div>
        </div>}
        <AccessContext.Provider value={access}>
          <ReportCooldownContext.Provider value={cooldown}>
            <ReportView key={access.owner} reportFault={deny} onBusy={setBusy} onLoaded={setLoadedAt} refresh={reload} />
          </ReportCooldownContext.Provider>
        </AccessContext.Provider>
      </div>}
    </div>
  </main>;
}
