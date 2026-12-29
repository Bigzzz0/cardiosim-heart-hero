import type { CaseAttempt, CasePass, GameResult, GameTelemetry, StudentProfile } from '../types/game';
import type { PendingCaseResult } from '../types/cardioGameBridge';
import type { CertificateReceipt } from '../backend/certificateReceipt';
import { instruments } from '../data/confidence';
import { guestOwner, isPrototypeOwner, queueCourseProgress } from '../backend/session';
import { caseEvidenceRoundId, caseSourceId, hasCompletedCase, isStoredResult, keepPreferredCase, withCaseEvidence } from '../types/courseProgress';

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
export type SessionPatch = Partial<Omit<CourseSession, 'telemetry' | 'versions'>> & { telemetry?: Partial<GameTelemetry> };
export interface InstrumentVersions { knowledge: string; confidence: string; satisfaction: string }
export interface CourseSession {
  certificate?: CertificateReceipt;
  id: string;
  schema: 2;
  writeRevision?: number;
  // For a fork, keep the old same-browser game checkpoint with its local copy.
  gameStorageId?: string;
  // Only an explicit local conflict copy shares its original course lineage.
  parentRoundId?: string;
  // Persisted in the same transaction as answers; the transient outbox is not
  // authoritative about whether this device has unsent work.
  cloud?: {
    revision: number; dirty: boolean; forceLocal?: true; copyLabel?: string; unknownElapsed?: true;
    confirmed?: { serverRevision: number; localRevision: number };
    // Kept for rounds saved before ordinary acknowledgments gained receipts.
    restored?: { serverRevision: number; localRevision: number };
  };
  // At most one receipt per case/checkpoint lane, separate from research data.
  caseCompletions?: Record<string, string>;
  caseAttemptHistory?: CaseAttempt[];
  casePasses?: Partial<Record<'case-01' | 'case-02', CasePass>>;
  certificatePolicy?: 'per-case-70-v1';
  versions: InstrumentVersions;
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
    certificatePolicy: 'per-case-70-v1',
    versions: { ...instruments },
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
    versions: preservedVersions(s),
    updated: new Date().toISOString(),
    telemetry: { ...s.telemetry, ...patch.telemetry },
  };
}
// Missing knowledge metadata predates the supplied replacement bank. Never
// upgrade an existing round to the latest key while loading or editing it.
function preservedVersions(s: CourseSession): InstrumentVersions {
  return { ...instruments, ...s.versions, knowledge: s.versions?.knowledge === undefined ? 'final-1' : s.versions.knowledge };
}
export function nextStep(s: CourseSession): Step {
  return (
    path.find((step) =>
      step === 'cases'
        ? !hasCompletedCase(s.telemetry.caseResults ?? {}) && s.sent.cases === undefined
        : s.sent[step] === undefined,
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
export function skipCases(s: CourseSession): CourseSession {
  const now = new Date().toISOString();
  const next = update(s, {
    sent: { ...s.sent, cases: now, report: now },
    cursor: 0,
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

export async function saveRound(
  s: CourseSession,
  expected: number | null = s.writeRevision ?? null,
  options?: { skipBackend?: boolean; deferSync?: boolean },
) {
  const db = await database();
  const saved = { ...withCaseEvidence(s), versions: preservedVersions(s), writeRevision: (expected ?? 0) + 1 };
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
        if (!options?.skipBackend && isPrototypeOwner(s.owner) && s.owner !== guestOwner) {
          const cloud = current?.cloud ?? { revision: 0, dirty: false };
          saved.cloud = cloud.forceLocal ? { ...cloud } : { ...cloud, dirty: true };
        }
        try { store.put(saved); }
        catch (error) { writeError = error; tx.abort(); }
      }
    };
    tx.oncomplete = () => {
      if (stale) { reject(new RoundConflict()); return; }
      // A sync/storage failure cannot turn a committed local transaction into a failed transaction.
      // Mid-stage drafts stay in local IndexedDB (deferSync) and upload once per completed stage.
      if (!options?.skipBackend && !options?.deferSync && saved.cloud?.dirty && !saved.cloud.forceLocal)
        try { queueCourseProgress(saved); } catch { /* committed dirty round is retried after verified sign-in */ }
      resolve(saved);
    };
    tx.onabort = () => reject(writeError ?? tx.error ?? new Error('save failed'));
  });
}

export async function listCourseRoundsForSync(owner: string) {
  if (!isPrototypeOwner(owner) || owner === guestOwner) return [];
  return (await rounds(owner)).filter(r => r.cloud && !r.cloud.forceLocal && (r.cloud.dirty || r.cloud.confirmed || r.cloud.restored));
}

export async function acknowledgeCourseRound(owner: string, id: string, writeRevision: number, serverRevision: number, baseRevision: number) {
  if (!isPrototypeOwner(owner) || owner === guestOwner) return;
  const db = await database();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction('rounds', 'readwrite');
    const store = tx.objectStore('rounds');
    const request = store.get(id);
    request.onsuccess = () => {
      const current = request.result as CourseSession | undefined;
      if (!current || current.owner !== owner || !current.cloud?.dirty || current.cloud.forceLocal ||
        (current.cloud.revision !== baseRevision && current.cloud.revision !== 0) || (current.writeRevision ?? 0) < writeRevision) return;
      store.put({ ...current, cloud: { ...current.cloud, revision: serverRevision, dirty: current.writeRevision !== writeRevision,
        confirmed: { serverRevision, localRevision: writeRevision },
      } });
    };
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error('acknowledgment save failed'));
  });
}

// Stage a replacement and (for an explicit conflict resolution) preserve the
// device's whole course record in the same transaction. A quota failure or a
// concurrently committed edit leaves both the original record and outbox as-is.
export async function replaceRoundFromCloud(candidate: CourseSession, expected?: CourseSession, preserve = false) {
  if (!isPrototypeOwner(candidate.owner) || candidate.owner === guestOwner || !candidate.cloud || candidate.cloud.dirty ||
    (expected && (candidate.owner !== expected.owner || candidate.id !== expected.id))) return null;
  const db = await database();
  return new Promise<number | null>((resolve, reject) => {
    const tx = db.transaction('rounds', 'readwrite');
    const store = tx.objectStore('rounds');
    const request = store.get(candidate.id);
    let result: number | null = null;
    request.onsuccess = () => {
      const current = request.result as CourseSession | undefined;
      if (roundVersion(current) !== roundVersion(expected) || (current && (
        current.owner !== candidate.owner || current.cloud?.forceLocal ||
        current.cloud?.revision !== expected?.cloud?.revision || current.cloud?.dirty !== expected?.cloud?.dirty ||
        (!preserve && current.cloud?.dirty)
      ))) return;
      if (preserve && current) store.add({
        ...current, id: crypto.randomUUID(), writeRevision: 1,
        certificate: undefined,
        parentRoundId: caseEvidenceRoundId(current),
        gameStorageId: current.gameStorageId ?? current.id,
        cloud: { revision: 0, dirty: false, forceLocal: true, copyLabel: 'สำเนาในเครื่อง · ไม่ซิงก์', unknownElapsed: current.cloud?.unknownElapsed },
      } satisfies CourseSession);
      result = (roundVersion(expected) ?? 0) + 1;
      store.put({ ...candidate, writeRevision: result, cloud: { ...candidate.cloud!,
        confirmed: { serverRevision: candidate.cloud!.revision, localRevision: result },
      },
        gameStorageId: preserve ? crypto.randomUUID() : current?.gameStorageId,
      } satisfies CourseSession);
    };
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(tx.error ?? new Error('cloud restore failed'));
  });
}

export function applyCaseResult(s: CourseSession, result: GameResult, elapsedSeconds: number, completionId?: string, retryStage?: number) {
  const key = result.caseId;
  if ((key !== 'case-01' && key !== 'case-02') || !isStoredResult(key, result) ||
    s.owner !== s.telemetry.student.studentId || !Number.isFinite(elapsedSeconds) || elapsedSeconds < 0)
    throw new Error('Invalid case return');
  const prior = withCaseEvidence(s);
  const sourceId = caseSourceId(result, completionId);
  const duplicate = prior.caseAttemptHistory?.find(a => a.roundId === caseEvidenceRoundId(s) && a.owner === s.owner && a.sourceId === sourceId);
  if (duplicate) {
    if (JSON.stringify(duplicate.result) !== JSON.stringify(result)) throw new Error('Changed case completion');
    return prior;
  }
  const caseResults = keepPreferredCase(s.telemetry.caseResults ?? {}, result);
  const previous = [...(prior.caseAttemptHistory ?? [])].reverse().find(a => a.owner === s.owner &&
    a.roundId === caseEvidenceRoundId(s) && JSON.stringify(a.result) === JSON.stringify(s.telemetry.caseResults?.[key]));
  const stageAttempts = !completionId ? undefined : retryStage === undefined
    ? Array.from({ length: 7 }, (_,i) => ({ stage: i+1, attemptId: completionId }))
    : previous?.stageAttempts?.map(a => a.stage === retryStage ? { ...a, attemptId: completionId } : a);
  const next = update(prior, { caseAttemptHistory: [...(prior.caseAttemptHistory ?? []), {
    roundId: caseEvidenceRoundId(s), owner: s.owner, sourceId, provenance: 'completion', result: structuredClone(result), retryStage, stageAttempts,
  }], telemetry: {
    gameResult: caseResults[key],
    caseResults,
    totalTimeSeconds: s.telemetry.totalTimeSeconds + elapsedSeconds,
  } });
  next.step = nextStep(next);
  return withCaseEvidence(next);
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
  if (round.owner !== round.telemetry.student.studentId) return false;
  if (round.caseAttemptHistory?.some(a => a.roundId === caseEvidenceRoundId(round) && a.owner === round.owner &&
    a.sourceId === caseSourceId(pending.result, pending.completionId) &&
    JSON.stringify(a.result) === JSON.stringify(pending.result))) return true;
  if (pending.completionId) return round.caseCompletions?.[slot] === pending.completionId &&
    JSON.stringify(round.telemetry.caseResults?.[pending.result.caseId as 'case-01' | 'case-02']) === JSON.stringify(pending.result);
  // Already-persisted result from an older bridge without a completion ID.
  const result = pending.result;
  const key = result.caseId as 'case-01' | 'case-02';
  return round.telemetry.caseResults?.[key]?.completedAt === result.completedAt;
}

export async function saveCaseReturn(round: CourseSession, pending: PendingCaseResult, expected: number, retryStage?: number) {
  if (hasCaseReceipt(round, pending, retryStage)) return round;
  const next = applyCaseResult(round, pending.result, pending.elapsedSeconds, pending.completionId, retryStage);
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
export const loadRound = async (id: string) => {
  const round = await transaction<CourseSession | undefined>('readonly', (store) => store.get(id));
  return round ? withCaseEvidence({ ...round, versions: preservedVersions(round) }) : undefined;
};
function currentRounds(all: CourseSession[]) {
  // getAll() previously returned equal-time records in primary-key order.
  return all.filter((s) => s.schema === 2).map(s => withCaseEvidence({ ...s, versions: preservedVersions(s) })).sort((a, b) =>
    b.updated.localeCompare(a.updated) || indexedDB.cmp(a.id, b.id));
}
export async function rounds(owner: string): Promise<CourseSession[]> {
  if (!owner) return [];
  return currentRounds(await transaction<CourseSession[]>('readonly', store => store.index('owner').getAll(owner)));
}

// A local research key covers local course IDs, not prototype accounts or the
// prototype Guest. Inspect distinct owner keys without loading their records;
// read only the eligible owners' rounds, in the same readonly snapshot.
export async function localResearchRounds(): Promise<CourseSession[]> {
  const db = await database();
  const all = await new Promise<CourseSession[]>((resolve, reject) => {
    const tx = db.transaction('rounds', 'readonly');
    const index = tx.objectStore('rounds').index('owner');
    const rows: CourseSession[] = [];
    const owners = index.openKeyCursor(null, 'nextunique');
    owners.onsuccess = () => {
      const cursor = owners.result;
      if (!cursor) return;
      const owner = cursor.key;
      if (typeof owner === 'string' && !isPrototypeOwner(owner)) {
        const group = index.getAll(owner);
        group.onsuccess = () => {
          for (const row of group.result) rows.push(row);
        };
      }
      cursor.continue();
    };
    tx.oncomplete = () => resolve(rows);
    tx.onabort = () => reject(tx.error ?? new Error('Research data could not be read'));
  });
  return currentRounds(all);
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
