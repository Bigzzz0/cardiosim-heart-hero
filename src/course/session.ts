import type { GameTelemetry, StudentProfile } from '../types/game';
import { instruments } from '../data/confidence';
import { hasCompletedCase } from '../types/courseProgress';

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
export const saveRound = (s: CourseSession) => transaction('readwrite', (store) => store.put(s));
export const loadRound = (id: string) =>
  transaction<CourseSession | undefined>('readonly', (store) => store.get(id));
export async function rounds(owner?: string): Promise<CourseSession[]> {
  const all = await transaction<CourseSession[]>('readonly', (store) =>
    owner ? store.index('owner').getAll(owner) : store.getAll(),
  );
  return all.filter((s) => s.schema === 2).sort((a, b) => b.updated.localeCompare(a.updated));
}
export function backup(s: CourseSession) {
  if (!confirm('ไฟล์สำรองมีชื่อ รหัสนักศึกษา และข้อมูลส่วนบุคคล ต้องการดาวน์โหลดหรือไม่')) return;
  const url = URL.createObjectURL(new Blob([JSON.stringify(s)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'CardioSim-' + s.id + '.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
