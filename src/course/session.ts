import type { GameResult, GameTelemetry, StudentProfile } from '../types/game';
import type { PendingCaseResult } from '../types/cardioGameBridge';
import { instruments } from '../data/confidence';
import { hasCompletedCase, keepPreferredCase } from '../types/courseProgress';

export const path = [
  'pre',
  'before',
  'lessons',
  'cases',
  'report',
  'post',
  'after',
  'survey',
  'results',
] as const;
export type Step = (typeof path)[number];
export type SessionPatch = Partial<Omit<CourseSession, 'telemetry'>> & { telemetry?: Partial<GameTelemetry> };
export interface CourseSession {
  id: string;
  schema: 2;
  writeRevision?: number;
  // At most one receipt per case/checkpoint lane, separate from research data.
  caseCompletions?: Record<string, string>;
  versions: typeof instruments;
  owner: string;
  created: string;
  updated: string;
  step: Step;
  cursor: number;
  reviewed: number[];
  selectedLesson: number;
  sent: Partial<Record<Step, string>>;
  telemetry: GameTelemetry;
}
export function start(student: StudentProfile): CourseSession {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    schema: 2,
    versions: instruments,
    owner: student.studentId,
    created: now,
    updated: now,
    step: 'pre',
    cursor: 0,
    reviewed: [],
    selectedLesson: 1,
    sent: {},
    telemetry: {
      student,
      preTestAnswers: {},
      postTestAnswers: {},
      surveyScores: {},
      feedbackText: '',
      confidenceBefore: {},
      confidenceAfter: {},
      caseResults: {},
      totalTimeSeconds: 0,
      discoveredHotspots: [],
    },
  };
}
export function update(s: CourseSession, patch: SessionPatch): CourseSession {
  return {
    ...s,
    ...patch,
    updated: new Date().toISOString(),
    telemetry: { ...s.telemetry, ...patch.telemetry },
  };
}
export function nextStep(s: CourseSession): Step {
  return (
    path.find((step) =>
      step === 'cases' ? !hasCompletedCase(s.telemetry.caseResults ?? {}) : !s.sent[step],
    ) ?? 'results'
  );
}
export function advance(s: CourseSession, changes: Partial<GameTelemetry> = {}): CourseSession {
  const next = update(s, {
    sent: { ...s.sent, [s.step]: new Date().toISOString() },
    cursor: 0,
    telemetry: changes,
  });
  next.step = nextStep(next);
  return next;
}
export const activeKey = 'cardiosim.active.v2';
// This is a tab-local convenience pointer. The round itself lives in IndexedDB.
export function readActiveRoundId(): string | null {
  try { return sessionStorage.getItem(activeKey); }
  catch { return null; }
}
export function rememberActiveRound(id: string): boolean {
  try { sessionStorage.setItem(activeKey, id); return true; }
  catch { return false; }
}
export function forgetActiveRound(): boolean {
  try { sessionStorage.removeItem(activeKey); return true; }
  catch { return false; }
}
export const runKey = (id: string) => 'round:' + id;
let connection: Promise<IDBDatabase> | undefined;
function database() {
  if (connection) return connection;
  const opening = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('cardiosim.course', 1);
    let blocked = false;
    request.onupgradeneeded = () =>
      request.result.createObjectStore('rounds', { keyPath: 'id' }).createIndex('owner', 'owner');
    request.onerror = () => reject(request.error);
    request.onblocked = () => {
      blocked = true;
      reject(new Error('close other tabs'));
    };
    request.onsuccess = () => {
      const db = request.result;
      // A blocked request can succeed later, after a retry has already started.
      // Do not let that abandoned connection block future changes to the store.
      if (blocked) { db.close(); return; }
      db.onversionchange = () => {
        db.close(); // Pending transactions can finish before the upgrade proceeds.
        if (connection === opening) connection = undefined;
      };
      db.onclose = () => {
        if (connection === opening) connection = undefined;
      };
      resolve(db);
    };
  }).catch((error) => {
    if (connection === opening) connection = undefined;
    throw error;
  });
  connection = opening;
  return connection;
}
// A successful request alone does not mean IndexedDB committed the transaction.
async function transaction<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('rounds', mode);
    const request = action(tx.objectStore('rounds'));
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = () => reject(tx.error ?? new Error('save failed'));
  });
}
export class RoundConflict extends Error {
  constructor() { super('The course round has changed since it was opened'); }
}

// Unversioned rounds already on disk are revision zero; null is a new round.
export const roundVersion = (s?: CourseSession): number | null => s ? s.writeRevision ?? 0 : null;

export async function saveRound(s: CourseSession, expected: number | null = s.writeRevision ?? null) {
  const db = await database();
  const saved = { ...s, writeRevision: (expected ?? 0) + 1 };
  return new Promise<CourseSession>((resolve, reject) => {
    const tx = db.transaction('rounds', 'readwrite');
    const store = tx.objectStore('rounds');
    const request = store.get(s.id);
    let stale = false;
    let writeError: unknown;
    request.onsuccess = () => {
      const current = request.result as CourseSession | undefined;
      stale = roundVersion(current) !== expected || (!!current && current.owner !== s.owner);
      if (!stale) {
        try { store.put(saved); }
        catch (error) { writeError = error; tx.abort(); }
      }
    };
    tx.oncomplete = () => stale ? reject(new RoundConflict()) : resolve(saved);
    tx.onabort = () => reject(writeError ?? tx.error ?? new Error('save failed'));
  });
}

export function applyCaseResult(s: CourseSession, result: GameResult, elapsedSeconds: number) {
  const key = result.caseId;
  if ((key !== 'case-01' && key !== 'case-02') || !Number.isFinite(elapsedSeconds) || elapsedSeconds < 0)
    throw new Error('Invalid case return');
  const caseResults = keepPreferredCase(s.telemetry.caseResults ?? {}, result);
  const next = update(s, { telemetry: {
    gameResult: caseResults[key],
    caseResults,
    totalTimeSeconds: s.telemetry.totalTimeSeconds + elapsedSeconds,
  } });
  next.step = nextStep(next);
  return next;
}
function completionSlot(pending: PendingCaseResult, retryStage?: number) {
  const key = pending.result.caseId;
  if (key !== 'case-01' && key !== 'case-02') throw new Error('Unknown case');
  if (retryStage === undefined) return key;
  if (!Number.isInteger(retryStage) || retryStage < 1 || retryStage > 7) throw new Error('Unknown retry stage');
  return key + ':retry:' + retryStage;
}

export function hasCaseReceipt(round: CourseSession, pending: PendingCaseResult, retryStage?: number) {
  const slot = completionSlot(pending, retryStage);
  if (pending.completionId) return round.caseCompletions?.[slot] === pending.completionId;
  // Already-persisted result from an older bridge without a completion ID.
  const result = pending.result;
  const key = result.caseId as 'case-01' | 'case-02';
  return round.telemetry.caseResults?.[key]?.completedAt === result.completedAt;
}

export async function saveCaseReturn(round: CourseSession, pending: PendingCaseResult, expected: number, retryStage?: number) {
  if (hasCaseReceipt(round, pending, retryStage)) return round;
  const next = applyCaseResult(round, pending.result, pending.elapsedSeconds);
  if (pending.completionId) {
    next.caseCompletions = { ...round.caseCompletions, [completionSlot(pending, retryStage)]: pending.completionId };
  }
  try {
    return await saveRound(next, expected);
  } catch (error) {
    // The same finished checkpoint can be open in two tabs. Only a matching
    // durable receipt permits a read-only success after losing the CAS.
    if (error instanceof RoundConflict) {
      const current = await loadRound(round.id);
      if (current?.owner === round.owner && hasCaseReceipt(current, pending, retryStage)) return current;
    }
    throw error;
  }
}
export const loadRound = (id: string) =>
  transaction<CourseSession | undefined>('readonly', (store) => store.get(id));
export async function rounds(owner?: string): Promise<CourseSession[]> {
  const all = await transaction<CourseSession[]>('readonly', (store) =>
    owner ? store.index('owner').getAll(owner) : store.getAll(),
  );
  return all.filter((s) => s.schema === 2).sort((a, b) => b.updated.localeCompare(a.updated));
}
function downloadBackup(value: unknown, file: string) {
  if (!confirm('ไฟล์สำรองมีข้อมูลส่วนบุคคล ต้องการดาวน์โหลดหรือไม่')) return;
  const url = URL.createObjectURL(new Blob([JSON.stringify(value)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = file;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function backup(s: CourseSession) {
  downloadBackup(s, 'CardioSim-' + s.id + '.json');
}
export function backupCaseReturn(round: CourseSession, pendingResult: PendingCaseResult) {
  downloadBackup({ roundId: round.id, owner: round.owner, pendingResult }, 'CardioSim-case-draft.json');
}
