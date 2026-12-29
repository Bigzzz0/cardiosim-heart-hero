import { createEventJournal, EventJournalConflict, type EventJournal } from './eventJournal';
import { readCertificateReceipt, type CertificateReceipt } from './certificateReceipt';
import { readEarnedPasses, type QualifyingAttempt } from './earnedPass';

// The account is established by the session bootstrap, never by the learner's
// typed student ID. The server compares the owner header with its own cookie.
export interface BackendUser {
  id: string;
  email: string;
  accountType: 'kku' | 'gmail';
  role: 'player' | 'admin';
}

export interface GameplayEvent {
  eventId: string;
  roundId: string;
  attemptId?: string;
  caseId: string;
  stageId: string;
  kind: 'wrong_target' | 'wrong_confirmation' | 'step_success';
  itemId: string;
  targetId: string;
  atMs: number;
  reason?: 'out_of_order' | 'wrong_tool' | 'wrong_target';
}

export interface CaseSummary {
  caseId: string;
  durationMs: number;
  attempts: number;
  mistakes: number;
  hints: number;
  score: number | null;
  completedAt?: string;
}

export interface ProgressData {
  qualifyingAttempts?: QualifyingAttempt[];
  step: string;
  cursor: number;
  reviewed: number[];
  selectedLesson: number;
  version: string;
  sent: string[];
  preAnswers: Record<string, string>;
  postAnswers: Record<string, string>;
  preScore?: number;
  postScore?: number;
  confidenceBefore?: Record<string, number>;
  confidenceAfter?: Record<string, number>;
  surveyScores?: Record<string, number>;
  cases: CaseSummary[];
  createdAt?: string;
  completedAt?: string;
  sentAt?: Record<string, string>;
  totalTimeSeconds?: number;
  instrumentVersions?: { knowledge: string; confidence: string; satisfaction: string };
}

export interface ProgressRecord {
  earnedPasses?: QualifyingAttempt[];
  certificate?: CertificateReceipt;
  roundId: string;
  revision: number; // last known SERVER version, never the browser's writeRevision
  data: ProgressData;
  updatedAt?: string;
}

export interface SyncStatus {
  pending: number;
  conflict: boolean;
  state: 'local' | 'synced' | 'pending' | 'offline' | 'session' | 'conflict' | 'storage' | 'invalid';
  // 'synced' describes the confirmed outbox only, not gameplay verification.
  durability: 'local' | 'confirmed' | 'queued' | 'blocked';
}

type ConfirmationReceipt = { serverRevision: number; localRevision: number };
type DurableSnapshot = { record: ProgressRecord; localRevision: number; dirty?: boolean; confirmed?: ConfirmationReceipt };
type Source = {
  read(): Promise<DurableSnapshot[]>;
  acknowledge(roundId: string, localRevision: number, serverRevision: number, baseRevision: number): Promise<void>;
};
type Options = {
  storage?: Storage;
  fetch?: typeof fetch;
  target?: EventTarget;
  source?: Source;
  requestTimeoutMs?: number;
  restoreTimeoutMs?: number;
  lockTimeoutMs?: number;
  eventDelayMs?: number;
  progressDelayMs?: number;
  lockManager?: LockManager;
  eventJournal?: EventJournal;
};
type RoundQueue = {
  revision: number;
  request?: ProgressData;
  requestLocal?: number;
  requestSent?: boolean;
  latest?: ProgressData;
  latestLocal?: number;
  acknowledgedLocal?: number;
  conflict?: boolean;
};
type ErrorState = 'offline' | 'session' | 'storage' | 'invalid';
type Runner = {
  prefix: string;
  operation: () => Promise<ErrorState | undefined>;
  problem?: ErrorState;
  running?: Promise<void>;
  timer?: ReturnType<typeof setTimeout>;
  scheduledAt?: number;
  again: boolean;
  backoff: number;
};
const api = '/api/cardiosim/v1';
const token = (id: unknown, limit = 128): id is string =>
  typeof id === 'string' && id.length <= limit && /^[a-zA-Z0-9._:-]+$/.test(id);
const integer = (n: number, max = Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(n) && n >= 0 && n <= max;
const steps = new Set(['pre', 'before', 'lessons', 'cases', 'report', 'post', 'after', 'survey', 'results']);
const validCase = (id: string) => id === 'case-01' || id === 'case-02';

class SyncError extends Error {
  constructor(readonly state: ErrorState) { super(state); }
}
function check(ok: unknown): asserts ok { if (!ok) throw new SyncError('invalid'); }

// Deadline covers headers and body. Promise.race also frees the caller when a
// browser/adapter ignores cancellation; late completions have no side effects.
export async function withBackendDeadline<T>(operation: (signal: AbortSignal) => Promise<T>, lifetime?: AbortSignal, milliseconds = 8_000): Promise<T> {
  const controller = new AbortController();
  if (lifetime?.aborted) throw new Error('backend request cancelled');
  let cancel!: () => void;
  let timer!: ReturnType<typeof setTimeout>;
  const cancelled = new Promise<never>((_, reject) => {
    cancel = () => { reject(new Error('backend request cancelled')); controller.abort(); };
    lifetime?.addEventListener('abort', cancel, { once: true });
    timer = setTimeout(cancel, milliseconds);
  });
  try {
    return await Promise.race([cancelled, Promise.resolve().then(() => {
      if (controller.signal.aborted) throw new Error('backend request cancelled');
      return operation(controller.signal);
    })]);
  } finally {
    clearTimeout(timer);
    lifetime?.removeEventListener('abort', cancel);
  }
}

// Re-project on every read as well as on enqueue. Neither an old browser export
// nor untrusted extra keys (profile, free text, role, raw checkpoint) may escape.
function projectEvent(e: GameplayEvent): GameplayEvent {
  const { eventId, roundId, attemptId, caseId, stageId, kind, itemId, targetId, atMs, reason } = e;
  check(token(eventId) && token(roundId) && (attemptId === undefined || token(attemptId)) &&
    validCase(caseId) && token(stageId) && token(itemId, 256) && token(targetId, 256) &&
    ['wrong_target', 'wrong_confirmation', 'step_success'].includes(kind) && integer(atMs, 8_640_000_000_000_000) && atMs > 0);
  check(reason === undefined || (kind === 'wrong_target' && ['out_of_order', 'wrong_tool', 'wrong_target'].includes(reason)));
  return { eventId, roundId, attemptId, caseId, stageId, kind, itemId, targetId, atMs, reason };
}
const versionSlug = (v: unknown): v is string => typeof v === 'string' && /^[a-zA-Z0-9_.:/|+,-]{1,128}$/.test(v);
const iso = (value: unknown): value is string => typeof value === 'string' &&
  /^[1-9][0-9]{3}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{3}Z$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
function projectData(data: ProgressData): ProgressData {
  const qualifyingAttempts = data.qualifyingAttempts === undefined ? undefined : readEarnedPasses(data.qualifyingAttempts);
  check(data.qualifyingAttempts === undefined || qualifyingAttempts!.length === data.qualifyingAttempts.length);
  const { step, cursor, selectedLesson, version, sent, reviewed, preScore, postScore, createdAt, completedAt, totalTimeSeconds } = data;
  check(steps.has(step) && integer(cursor, ['before', 'after'].includes(step) ? 16 : 9) &&
    integer(selectedLesson, 6) && selectedLesson > 0 &&
    versionSlug(version) && (createdAt === undefined || iso(createdAt)) && (completedAt === undefined || iso(completedAt)) &&
    (totalTimeSeconds === undefined || (Number.isFinite(totalTimeSeconds) && totalTimeSeconds >= 0 && totalTimeSeconds <= 31_536_000)) &&
    Array.isArray(sent) && sent.length <= steps.size && new Set(sent).size === sent.length && sent.every(s => steps.has(s)) &&
    Array.isArray(reviewed) && reviewed.length <= 6 && new Set(reviewed).size === reviewed.length &&
    reviewed.every(n => integer(n, 6) && n > 0) &&
    (preScore === undefined || integer(preScore, 10)) && (postScore === undefined || integer(postScore, 10)) &&
    Array.isArray(data.cases) && data.cases.length <= 2 &&
    new Set(data.cases.map(c => c.caseId)).size === data.cases.length);
  function answers(items: Record<string, string>) {
    check(items && typeof items === 'object' && !Array.isArray(items));
    const entries = Object.entries(items);
    check(entries.every(([key, answer]) => /^(?:[1-9]|10)$/.test(key) && typeof answer === 'string' && /^[กขคง]$/.test(answer)));
    return Object.fromEntries(entries);
  }
  function ratings(items?: Record<string, number>, survey = false) {
    if (items === undefined) return;
    check(items && typeof items === 'object' && !Array.isArray(items));
    const entries = Object.entries(items);
    check(entries.every(([key, value]) => survey ? /^q(?:[1-9]|10)$/.test(key) && integer(value, 5) && value > 0 :
      /^(?:[1-9]|1[0-7])$/.test(key) && integer(value, 10)));
    return Object.fromEntries(entries);
  }
  const dates = data.sentAt;
  let sentAt: Record<string, string> | undefined;
  if (dates !== undefined) {
    check(dates && typeof dates === 'object' && !Array.isArray(dates));
    const entries = Object.entries(dates);
    check(entries.every(([key, date]) => sent.includes(key) && iso(date)));
    sentAt = Object.fromEntries(entries);
  }
  const versions = data.instrumentVersions;
  const instrumentVersions = versions === undefined ? undefined : (() => {
    const { knowledge, confidence, satisfaction } = versions;
    check([knowledge, confidence, satisfaction].every(versionSlug));
    return { knowledge, confidence, satisfaction };
  })();
  return {
    step, cursor, reviewed: [...reviewed], selectedLesson, version, sent: [...sent],
    preAnswers: answers(data.preAnswers), postAnswers: answers(data.postAnswers), preScore, postScore,
    confidenceBefore: ratings(data.confidenceBefore), confidenceAfter: ratings(data.confidenceAfter),
    surveyScores: ratings(data.surveyScores, true),
    createdAt, completedAt, sentAt, totalTimeSeconds, instrumentVersions, ...(qualifyingAttempts && { qualifyingAttempts }),
    cases: data.cases.map(({ caseId, durationMs, attempts, mistakes, hints, score, completedAt }) => {
      check(validCase(caseId) && Number.isFinite(durationMs) && durationMs >= 0 && durationMs <= 31_536_000_000 &&
        [attempts, mistakes, hints].every(n => integer(n, 1_000_000)) &&
        (score === null || (Number.isFinite(score) && score >= 0 && score <= 100)) && (completedAt === undefined || iso(completedAt)));
      return { caseId, durationMs, attempts, mistakes, hints, score, completedAt };
    }),
  };
}

export function createBackendSync(user: BackendUser | null, options: Options = {}) {
  const owner = user?.id;
  if (user !== null) check(token(owner, 262));
  const scope = owner ? 'user:' + encodeURIComponent(owner) : 'guest';
  const prefix = 'cardiosim.backend.v1:' + scope + ':';
  const events = prefix + 'event:';
  const rounds = prefix + 'round:';
  const target = options.target ?? (typeof window === 'undefined' ? undefined : window);
  const controller = new AbortController();
  const writeIssues = new Map<string, ErrorState>();
  const eventRunner: Runner = { prefix: events, operation: flushEvents, again: false, backoff: 1000 };
  const progressRunner: Runner = { prefix: rounds, operation: progressLane, again: false, backoff: 1000 };
  let readIssue: ErrorState | undefined;
  let inspectedSource = false;
  let listening = false;
  let flushResult: Promise<SyncStatus> | undefined;
  let committingToOutbox = 0;
  const eventFallback = new Map<string, GameplayEvent>();
  const journal = options.eventJournal ?? (!options.storage && typeof indexedDB !== 'undefined' ? createEventJournal() : undefined);
  const journalWrites = new Set<string>();
  const journalPending = new Set<string>();
  let journalInspected = !journal;
  const disposed = () => controller.signal.aborted;
  const issue = (error: unknown): ErrorState => error instanceof SyncError ? error.state : 'storage';
  const prioritize = (issues: (ErrorState | undefined)[]) =>
    (['storage', 'invalid', 'session', 'offline'] as const).find(value => issues.includes(value));

  function store(): Storage { return options.storage ?? localStorage; }
  function keys(start: string) {
    const storage = store();
    const matches: string[] = [];
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (key?.startsWith(start)) matches.push(key);
    }
    return matches;
  }
  // No network I/O while holding a lock. All mutations on a round key use
  // this lock, including ACKs and an explicit server-copy reconciliation.
  // The fallback serializes this document only; IndexedDB and server CAS
  // remain authoritative across older browsers without the Web Locks API.
  const fallbackLocks = new Map<string, Promise<unknown>>();
  async function locked<T>(id: string, action: () => T | Promise<T>, signal?: AbortSignal): Promise<T> {
    const locks = options.lockManager ?? (!options.storage && typeof navigator !== 'undefined' ? navigator.locks : undefined);
    if (locks) return await locks.request(rounds + id, { signal }, () => action());
    const previous = fallbackLocks.get(id) ?? Promise.resolve();
    const next = previous.catch(() => {}).then(action);
    fallbackLocks.set(id, next);
    void next.finally(() => {
      if (fallbackLocks.get(id) === next) fallbackLocks.delete(id);
    }).catch(() => {});
    return next;
  }
  // Only the interactive restore can give up and ask for a retry. Do not
  // drop background saves or report a timeout after an IDB write has begun.
  async function restoreLocked(id: string, action: () => Promise<boolean>): Promise<boolean> {
    const wait = new AbortController();
    let cancel!: () => void;
    const skipped = new Promise<false>(resolve => {
      cancel = () => { resolve(false); wait.abort(); };
    });
    const timer = setTimeout(cancel, options.lockTimeoutMs ?? 5_000);
    controller.signal.addEventListener('abort', cancel, { once: true });
    function cleanup() {
      clearTimeout(timer);
      controller.signal.removeEventListener('abort', cancel);
    }
    try {
      const result = locked(id, () => {
        cleanup();
        // The document-only fallback may still grant a canceled wait later.
        if (wait.signal.aborted || disposed()) return false;
        return action();
      }, wait.signal);
      return await Promise.race([skipped, result]);
    } finally { cleanup(); }
  }
  function readRound(id: string): RoundQueue {
    check(token(id));
    const raw = store().getItem(rounds + id);
    if (raw === null) return { revision: 0 };
    let row: RoundQueue;
    try { row = JSON.parse(raw); }
    catch { throw new SyncError('invalid'); }
    check(row && integer(row.revision) && (!row.latest || row.request) &&
      [row.requestLocal, row.latestLocal, row.acknowledgedLocal].every(n => n === undefined || integer(n)));
    return {
      revision: row.revision, request: row.request && projectData(row.request),
      requestLocal: row.requestLocal,
      // Conservative default: legacy queue rows without `requestSent` may already have been sent.
      requestSent: row.request ? row.requestSent !== false : undefined,
      latest: row.latest && projectData(row.latest),
      latestLocal: row.latestLocal, acknowledgedLocal: row.acknowledgedLocal,
      conflict: row.conflict === true,
    };
  }
  function writeRound(id: string, row: RoundQueue) {
    store().setItem(rounds + id, JSON.stringify(row));
  }
  function inspectRound(roundId: string) {
    if (!owner || disposed()) return { revision: 0, pending: false, conflict: false };
    try {
      const row = readRound(roundId);
      return { revision: row.revision, pending: Boolean(row.request) || writeIssues.has(rounds + roundId),
        conflict: row.conflict === true, localRevision: row.latestLocal ?? row.requestLocal ?? row.acknowledgedLocal };
    } catch (error) {
      writeIssues.set(rounds + roundId, issue(error));
      return { revision: 0, pending: true, conflict: false };
    }
  }
  function revision(roundId: string) { return inspectRound(roundId).revision; }
  async function adoptRevision(roundId: string, version: number, localRevision?: number) {
    if (!owner || disposed() || !integer(version) || !version) return false;
    return locked(roundId, () => {
      if (disposed()) return false;
      try {
        const row = readRound(roundId);
        if (row.request || row.conflict || row.revision > version || writeIssues.has(rounds + roundId)) return false;
        writeRound(roundId, { revision: version, acknowledgedLocal: localRevision ?? row.acknowledgedLocal });
        return true;
      } catch (error) { writeIssues.set(rounds + roundId, issue(error)); return false; }
    });
  }
  // The supplied callback must atomically CAS visible local state with the
  // server copy, and preserve any dirty local copy before returning its
  // committed new writeRevision. A mere pull never changes the sync base.
  async function reconcileRemote(
    roundId: string, expectedCloudBase: number, chosenCloudRevision: number,
    replace: () => Promise<number | null>, allowConflict = false,
  ) {
    if (!owner || disposed() || !token(roundId) || !integer(expectedCloudBase) ||
        !integer(chosenCloudRevision) || !chosenCloudRevision) return false;
    return restoreLocked(roundId, async () => {
      let committed = false;
      try {
        const row = readRound(roundId);
        const dirty = row.request || row.conflict || writeIssues.has(rounds + roundId);
        // If an old PUT is still in flight, it will fail server CAS because
        // the snapshot selected for the restore already has a newer revision.
        if (row.revision > expectedCloudBase || chosenCloudRevision < expectedCloudBase ||
          (dirty && (!allowConflict || chosenCloudRevision <= expectedCloudBase))) return false;
        // Probe writability before committing IDB so a quota/error is visible.
        writeRound(roundId, row);
        const checked = readRound(roundId);
        if (disposed()) return false;
        const localRevision = await replace();
        if (localRevision === null || !integer(localRevision)) return false;
        committed = true;
        const still = readRound(roundId);
        if (JSON.stringify(still) === JSON.stringify(checked)) {
          writeRound(roundId, { revision: chosenCloudRevision, acknowledgedLocal: localRevision });
          writeIssues.delete(rounds + roundId);
        } else queued(progressRunner); // Another document changed the journal; the receipt repairs it.
        return true;
      } catch (error) {
        writeIssues.set(rounds + roundId, issue(error));
        if (committed) queued(progressRunner);
        return committed;
      }
    });
  }
  function status(): SyncStatus {
    let pending = 0, conflict = false;
    let scan: ErrorState | undefined;
    if (owner) {
      try {
        pending = keys(events).length;
        for (const key of keys(rounds)) {
          try {
            const row = readRound(key.slice(rounds.length));
            if (row.request) pending++;
            if (row.conflict) conflict = true;
          } catch (error) { pending++; scan = issue(error); }
        }
      } catch (error) { scan = issue(error); }
    }
    const problem = prioritize([scan, ...writeIssues.values(), eventRunner.problem, progressRunner.problem, readIssue]);
    const awaitingSource = Boolean(owner && ((options.source && !inspectedSource) || !journalInspected));
    if (owner) pending += committingToOutbox + journalPending.size + eventFallback.size;
    const state = problem ?? (conflict ? 'conflict' : !owner ? 'local' : pending || awaitingSource ? 'pending' : 'synced');
    const durability = problem === 'storage' || problem === 'invalid' || awaitingSource ? 'blocked'
      : !owner ? 'local' : pending || conflict ? 'queued' : problem ? 'blocked' : 'confirmed';
    return { pending, conflict, state, durability };
  }
  function schedule(runner: Runner, delay = 120) {
    if (!listening || !owner || disposed()) return;
    const scheduledAt = Date.now() + delay;
    if (runner.scheduledAt !== undefined && runner.scheduledAt <= scheduledAt) return;
    clearTimeout(runner.timer);
    runner.scheduledAt = scheduledAt;
    runner.timer = setTimeout(() => {
      runner.timer = undefined;
      runner.scheduledAt = undefined;
      void run(runner);
    }, delay);
  }
  const eventDelay = options.eventDelayMs ?? 120;
  const progressDelay = options.progressDelayMs ?? 120;
  function queued(runner: Runner) {
    if (!owner || disposed()) return;
    if (runner.running) runner.again = true;
    else if (flushResult) void run(runner);
    else schedule(runner, runner === eventRunner ? eventDelay : progressDelay);
  }
  function persistEvent(event: GameplayEvent) {
    const key = events + event.eventId;
    const raw = JSON.stringify(event);
    const prior = store().getItem(key);
    check(prior === null || prior === raw);
    if (prior === null) store().setItem(key, raw);
    eventFallback.delete(key);
    writeIssues.delete(key);
  }
  function repairEventFallback() {
    for (const [key, event] of eventFallback) {
      if (journalWrites.has(key)) continue;
      try { persistEvent(event); }
      catch (error) {
        writeIssues.set(key, issue(error));
        if (issue(error) === 'storage') persistFallback(key, event);
      }
    }
  }
  function persistFallback(key: string, event: GameplayEvent) {
    if (!journal || journalWrites.has(key)) return;
    journalWrites.add(key);
    void journal.put(scope, event).then(() => {
      if (owner) journalPending.add(event.eventId);
      eventFallback.delete(key);
      writeIssues.delete(key);
      queued(eventRunner);
    }, error => {
      // Keep the in-document copy available if both durable stores fail.
      writeIssues.set(key, error instanceof EventJournalConflict ? 'invalid' : 'storage');
    }).finally(() => journalWrites.delete(key));
  }
  function queueEvent(input: GameplayEvent) {
    if (disposed()) return false;
    let event: GameplayEvent;
    try { event = projectEvent(input); }
    catch (error) {
      writeIssues.set(events + 'invalid:input', error instanceof TypeError ? 'invalid' : issue(error));
      return false;
    }
    try {
      if (!owner && eventFallback.size) repairEventFallback();
      persistEvent(event);
      queued(eventRunner);
      return true;
    } catch (error) {
      const key = events + event.eventId;
      writeIssues.set(key, issue(error));
      // Same immutable owner/event ID, never a migration. Use independent
      // browser-backed storage before relying on an in-memory retry.
      if (issue(error) === 'storage' && !eventFallback.has(key)) {
        eventFallback.set(key, event);
        persistFallback(key, event);
      }
      queued(eventRunner);
      return false;
    }
  }
  function enqueueRound(record: ProgressRecord, localRevision?: number, wake = true): Promise<boolean> {
    if (!owner || disposed() || !token(record.roundId)) return Promise.resolve(false);
    const key = rounds + record.roundId;
    return locked(record.roundId, () => {
      if (disposed()) return false;
      try {
        const row = readRound(record.roundId);
        if (localRevision !== undefined) {
          check(integer(localRevision) && integer(record.revision));
          const observed = row.latestLocal ?? row.requestLocal ?? row.acknowledgedLocal;
          if (observed !== undefined && observed >= localRevision) {
            writeIssues.delete(key); // A newer or same committed snapshot is already durable.
            return true;
          }
          if (!row.request && !row.conflict && record.revision > row.revision) row.revision = record.revision;
        } else if (record.revision !== row.revision || row.conflict) return false;
        const data = projectData(record.data);
        // Only coalesce into `request` when the stored row explicitly proves it
        // has never been dispatched (`requestSent === false` and no `latest`).
        if (!row.request || (row.requestSent === false && !row.latest)) {
          row.request = data;
          row.requestLocal = localRevision;
          row.requestSent = false;
        } else {
          row.latest = data;
          row.latestLocal = localRevision;
        }
        writeRound(record.roundId, row);
        writeIssues.delete(key);
        if (wake) queued(progressRunner);
        return true;
      } catch (error) {
        writeIssues.set(key, issue(error));
        if (wake) queued(progressRunner);
        return false;
      }
    });
  }
  async function queueProgress(record: ProgressRecord, localRevision?: number) {
    if (!owner || disposed()) return false;
    committingToOutbox++;
    try { return await enqueueRound(record, localRevision); }
    finally { committingToOutbox--; }
  }
  async function recover() {
    const blocked = new Set<string>();
    if (!options.source) return blocked;
    const snapshots = await options.source.read();
    if (disposed()) return blocked;
    for (const { record, localRevision, dirty, confirmed } of snapshots) {
      if (confirmed && !await repairConfirmation(record.roundId, confirmed)) {
        blocked.add(record.roundId);
        continue;
      }
      if (dirty !== false) await enqueueRound(record, localRevision, false);
    }
    inspectedSource = true;
    return blocked;
  }
  async function repairConfirmation(roundId: string, receipt: ConfirmationReceipt) {
    const key = rounds + roundId;
    return locked(roundId, () => {
      if (disposed()) return false;
      try {
        const row = readRound(roundId);
        // Seen journal revisions at or beyond this confirmation belong to
        // normal sync, including genuine conflicts with an even newer server.
        if (row.revision >= receipt.serverRevision) return true;
        // Keep only a committed local write newer than the confirmed one.
        // Its former base cannot win server CAS against the confirmed snapshot.
        const keepLatest = row.latest && (row.latestLocal ?? -1) > receipt.localRevision;
        const keepRequest = row.request && (row.requestLocal ?? -1) > receipt.localRevision;
        const nextRequest = keepLatest ? row.latest : keepRequest ? row.request : undefined;
        writeRound(roundId, {
          revision: receipt.serverRevision, acknowledgedLocal: receipt.localRevision,
          request: nextRequest,
          requestLocal: keepLatest ? row.latestLocal : keepRequest ? row.requestLocal : undefined,
          requestSent: nextRequest ? (keepLatest ? false : row.requestSent !== false) : undefined,
        });
        writeIssues.delete(key);
        return true;
      } catch (error) { writeIssues.set(key, issue(error)); return false; }
    });
  }
  async function request(path: '/events' | '/progress', method: 'GET' | 'PUT' | 'POST', body?: unknown,
    read?: { after?: string; signal: AbortSignal }) {
    if (!owner || disposed()) throw new SyncError('session');
    const headers: Record<string, string> = { 'X-Cardiosim-Owner': owner };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (read?.after !== undefined) headers['X-Cardiosim-After'] = read.after;
    try {
      const result = await withBackendDeadline(async signal => {
        const response = await (options.fetch ?? fetch)(api + path, {
          method, headers, body: JSON.stringify(body), signal,
          credentials: 'same-origin', mode: 'same-origin', cache: 'no-store', redirect: 'error',
        });
        if (response.status === 401 || response.status === 403) throw new SyncError('session');
        if (response.status === 409 && method === 'PUT') return null;
        if (!response.ok) throw new SyncError(response.status === 429 || response.status >= 500 ? 'offline' : 'invalid');
        try {
          const payload = await response.json();
          check(payload && typeof payload === 'object');
          return payload;
        } catch { throw new SyncError('invalid'); }
      }, read?.signal ?? controller.signal, options.requestTimeoutMs);
      if (disposed()) throw new SyncError('session');
      return result;
    } catch (error) {
      if (disposed()) throw new SyncError('session');
      throw error instanceof SyncError ? error : new SyncError('offline');
    }
  }
  async function pull(): Promise<ProgressRecord[]> {
    if (!owner || disposed()) return [];
    try {
      // Every GET has a network/body deadline. The entire restore also has a
      // deadline, so a long series of slow-but-successful pages cannot keep
      // the history controls locked. Never return only the pages read so far.
      const complete = await withBackendDeadline(async signal => {
        const resultRows: ProgressRecord[] = [];
        const cursors = new Set<string>();
        const ids = new Set<string>();
        let after: string | undefined;
        for (let page = 0; page < 2000; page++) {
          const result = await request('/progress', 'GET', undefined, { after, signal });
          check(Array.isArray(result.rounds));
          const cursor: unknown = result.nextCursor;
          // A legacy one-page response may omit the paging field.
          check(cursor === undefined ? after === undefined : result.rounds.length <= 50);
          for (const row of result.rounds as ProgressRecord[]) {
            check(row && typeof row === 'object');
            const { roundId, revision, data, updatedAt } = row;
            check(token(roundId) && !ids.has(roundId) && integer(revision) && revision > 0 && data && typeof data === 'object');
            let projected: ProgressData;
            try { projected = projectData(data); }
            catch { throw new SyncError('invalid'); }
            const earnedPasses = readEarnedPasses(row.earnedPasses);
            resultRows.push({ roundId, revision, data: projected, ...(earnedPasses.length && { earnedPasses }), certificate: readCertificateReceipt(row.certificate, roundId), updatedAt: iso(updatedAt) ? updatedAt : undefined });
            ids.add(roundId);
          }
          if (cursor === null || cursor === undefined) return resultRows;
          check(typeof cursor === 'string' && /^[A-Za-z0-9_-]{1,171}$/.test(cursor) && !cursors.has(cursor) && result.rounds.length > 0);
          cursors.add(cursor);
          after = cursor;
        }
        throw new SyncError('invalid');
      }, controller.signal, options.restoreTimeoutMs ?? 25_000);
      readIssue = undefined;
      return complete;
    } catch (error) {
      const fault = new SyncError(disposed() ? 'session' : error instanceof SyncError ? error.state : 'offline');
      readIssue = fault.state;
      throw fault;
    }
  }
  async function flushEvents() {
    repairEventFallback();
    let pending: string[] = [];
    try { pending = keys(events); }
    catch { /* IDB may still be available when localStorage isn't. */ }
    type Batch = { key?: string; raw?: string; event: GameplayEvent }[];
    let poisoned: ErrorState | undefined;
    async function post(batch: Batch) {
      if (!batch.length) return;
      let accepted;
      try {
        ({ accepted } = await request('/events', 'POST', { events: batch.map(r => r.event) }));
        check(Array.isArray(accepted));
      } catch (error) {
        // A corrupt/duplicate-conflicting row must not indefinitely hold back
        // valid gameplay activity. As a last resort split a rejected batch.
        if (issue(error) !== 'invalid') throw error;
        if (batch.length === 1) { poisoned = 'invalid'; return; }
        const midpoint = Math.floor(batch.length / 2);
        await post(batch.slice(0, midpoint));
        await post(batch.slice(midpoint));
        return;
      }
      const confirmed = new Set(accepted);
      const journalAccepted: GameplayEvent[] = [];
      for (const { key, raw, event } of batch) {
        if (!confirmed.has(event.eventId)) { poisoned = 'invalid'; continue; }
        if (key) {
          try {
            if (store().getItem(key) === raw) store().removeItem(key);
            writeIssues.delete(key);
          } catch { poisoned = prioritize([poisoned, 'storage']); }
        } else journalAccepted.push(event);
      }
      if (journal && journalAccepted.length) {
        try {
          await journal.removeAccepted(scope, journalAccepted);
          for (const event of journalAccepted) journalPending.delete(event.eventId);
        } catch { poisoned = prioritize([poisoned, 'storage']); }
      }
    }
    for (let i = 0; i < pending.length; i += 100) {
      const batch: Batch = [];
      for (const key of pending.slice(i, i + 100)) {
        try {
          const raw = store().getItem(key);
          if (raw === null) continue;
          const event = projectEvent(JSON.parse(raw));
          check(key === events + event.eventId);
          batch.push({ key, event, raw });
        } catch (error) { poisoned = prioritize([poisoned, error instanceof SyntaxError ? 'invalid' : issue(error)]); }
      }
      await post(batch);
    }
    if (journal) {
      let after: string | undefined;
      const notSeen = new Set(journalPending);
      do {
        let rows: GameplayEvent[];
        try { rows = await journal.list(scope, 100, after); }
        catch { return prioritize([poisoned, 'storage']); }
        for (const event of rows) {
          journalPending.add(event.eventId);
          notSeen.delete(event.eventId);
        }
        journalInspected = true;
        const batch: Batch = [];
        for (const row of rows) {
          try { batch.push({ event: projectEvent(row) }); }
          catch { poisoned = prioritize([poisoned, 'invalid']); }
        }
        await post(batch);
        const next = rows.length === 100 ? rows[rows.length - 1].eventId : undefined;
        if (next === after) break;
        after = next;
      } while (after !== undefined && !disposed());
      // A different tab can acknowledge these entries first. Drop only
      // pending IDs known before this complete scan and now missing.
      if (!disposed()) for (const id of notSeen) journalPending.delete(id);
    }
    return poisoned;
  }
  async function flushRound(roundId: string) {
    while (!disposed()) {
      const sent = await locked(roundId, () => {
        if (disposed()) return null;
        const row = readRound(roundId);
        if (row.conflict || !row.request) return null;
        if (row.requestSent !== true) {
          // Persist `requestSent: true` BEFORE dispatching PUT. If storage fails,
          // abort without sending so an unrecoverable PUT is never issued.
          writeRound(roundId, { ...row, requestSent: true });
        }
        return row;
      });
      if (!sent?.request) return;
      const result = await request('/progress', 'PUT', { roundId, revision: sent.revision, data: sent.request });
      const advanced = await locked(roundId, async () => {
        if (disposed()) return false;
        const row = readRound(roundId);
        // Another tab replayed or reconciled this exact key meanwhile.
        if (row.revision !== sent.revision || JSON.stringify(row.request) !== JSON.stringify(sent.request)) return false;
        if (!result) {
          writeRound(roundId, { ...row, conflict: true });
          return false;
        }
        check(result.roundId === roundId && result.revision === sent.revision + 1);
        if (row.requestLocal !== undefined && options.source) {
          // Advance the durable base BEFORE removing the only exact retry
          // payload. An interrupted ACK remains replayable after reload.
          await options.source.acknowledge(roundId, row.requestLocal, result.revision, sent.revision);
        }
        const latest = readRound(roundId);
        if (latest.revision !== row.revision || JSON.stringify(latest.request) !== JSON.stringify(row.request)) return false;
        writeRound(roundId, {
          revision: result.revision,
          request: latest.latest,
          requestLocal: latest.latestLocal,
          requestSent: latest.latest ? false : undefined,
          acknowledgedLocal: latest.requestLocal ?? latest.acknowledgedLocal,
        });
        return true;
      });
      if (!advanced) return;
    }
  }
  async function progressLane() {
    let blocked: ErrorState | undefined;
    let unrepaired: Set<string>;
    try { unrepaired = await recover(); }
    catch (error) { inspectedSource = false; return issue(error); }
    for (const key of keys(rounds)) {
      const id = key.slice(rounds.length);
      if (unrepaired.has(id)) continue;
      try { await flushRound(id); }
      catch (error) {
        blocked = prioritize([blocked, issue(error)]);
        if (blocked === 'session' || blocked === 'offline' || disposed()) break;
      }
    }
    return blocked;
  }
  function run(runner: Runner): Promise<void> {
    if (disposed()) return Promise.resolve();
    if (runner.running) return runner.running;
    clearTimeout(runner.timer);
    runner.timer = undefined;
    runner.scheduledAt = undefined;
    // Do not let a healthy but long backlog keep the other lane from
    // advancing, and do not forget writes queued during a lane's last await.
    runner.running = (async () => {
      do {
        runner.again = false;
        try { runner.problem = await runner.operation(); }
        catch (error) { runner.problem = issue(error); }
      } while (runner.again && !disposed());
      const retryable = (problem: ErrorState | undefined) => problem === 'offline' || problem === 'storage';
      if (retryable(runner.problem) || [...writeIssues].some(([key, problem]) => key.startsWith(runner.prefix) && retryable(problem))) {
        schedule(runner, runner.backoff);
        runner.backoff = Math.min(60_000, runner.backoff * 2);
      } else runner.backoff = 1000;
    })().finally(() => {
      runner.running = undefined;
      if (runner.again) queued(runner);
    });
    return runner.running;
  }
  function flush(): Promise<SyncStatus> {
    if (disposed()) return Promise.resolve(status());
    if (!owner) { repairEventFallback(); return Promise.resolve(status()); }
    if (flushResult) return flushResult;
    flushResult = (async () => {
      await Promise.all([run(eventRunner), run(progressRunner)]);
      while (!disposed() && (eventRunner.running || progressRunner.running)) {
        await Promise.all([eventRunner.running, progressRunner.running]);
      }
      return status();
    })().finally(() => { flushResult = undefined; });
    return flushResult;
  }
  function receive(event: Event) { queueEvent((event as CustomEvent<GameplayEvent>).detail); }
  function retry() { void flush(); }
  function flushOnHide() {
    if (typeof document === 'undefined' || document.hidden) void flush();
  }
  function dispose() {
    listening = false;
    controller.abort();
    clearTimeout(eventRunner.timer);
    clearTimeout(progressRunner.timer);
    target?.removeEventListener('cardiosim:telemetry', receive);
    target?.removeEventListener('online', retry);
    target?.removeEventListener('pageshow', retry);
    target?.removeEventListener('pagehide', retry);
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', flushOnHide);
  }
  function listen() {
    if (!listening && !disposed()) {
      listening = true;
      target?.addEventListener('cardiosim:telemetry', receive);
      if (owner) {
        target?.addEventListener('online', retry);
        target?.addEventListener('pageshow', retry);
        target?.addEventListener('pagehide', retry);
        if (typeof document !== 'undefined') document.addEventListener('visibilitychange', flushOnHide);
        schedule(eventRunner, 0);
        schedule(progressRunner, 0);
      }
    }
    return dispose;
  }
  return { queueProgress, queueEvent, revision, inspectRound, adoptRevision, reconcileRemote, flush, pull, status, listen, dispose };
}
