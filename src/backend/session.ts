import { createBackendSync, withBackendDeadline, type BackendUser, type GameplayEvent, type ProgressRecord } from './sync';
import { readGameReturn } from '../types/cardioGameBridge';
import { acknowledgeCourseRound, listCourseRoundsForSync, type CourseSession } from '../course/session';
import { notifyBackendSessionChange } from './authSignal';

const base = '/api/cardiosim/v1';
const marker = 'cardiosim.backend.tab.v1';
const logoutPrefix = 'logout:';
let logoutActor: string | null = null;
let mismatchActor: string | null = null;
const prefix = 'cardiosim-account:';
export const guestOwner = 'cardiosim-guest:prototype';
export const ownerOf = (id: string) => prefix + id;
export const isPrototypeOwner = (owner: string) => owner === guestOwner || owner.startsWith(prefix);
type Sync = ReturnType<typeof createBackendSync>;
let active = { user: null as BackendUser | null, sync: undefined as Sync | undefined };
let generation = 0;
function stopSync() {
  active.sync?.dispose();
  active = { user: null, sync: undefined };
}

function currentTab(): string | null {
  try { return sessionStorage.getItem(marker); } catch { return null; }
}
function setTab(value: string) { try { sessionStorage.setItem(marker, value); } catch { /* local storage unavailable */ } }

export function pendingBackendLogout(): string | null {
  const value = currentTab();
  return logoutActor ?? (value?.startsWith(logoutPrefix) ? value.slice(logoutPrefix.length) : null);
}

export function backendRoute() {
  const params = new URLSearchParams(location.search);
  return params.get('backend') === '1' || (Boolean(params.get('stage')) && currentTab() !== null);
}
export function enableBackendGuest() {
  generation++;
  stopSync();
  setTab('guest');
}
export function localFixtureAvailable() {
  return import.meta.env.DEV && ['127.0.0.1', 'localhost'].includes(location.hostname);
}

export class BackendAccountError extends Error {
  constructor(readonly reason: 'unavailable' | 'ended') { super(reason); }
}
let restoreAfterLogin: string | undefined;
export function takeLoginRestore(userId: string) {
  const requested = restoreAfterLogin === userId;
  restoreAfterLogin = undefined;
  return requested;
}
export function suspendBackendAccount() { generation++; restoreAfterLogin = undefined; stopSync(); }
let accountCheck: { marker: string; generation: number; result: Promise<BackendUser | null> } | undefined;

export function currentBackendAccount(): Promise<BackendUser | null> {
  const expected = currentTab();
  const requestGeneration = generation;
  if (pendingBackendLogout()) return Promise.reject(new BackendAccountError('unavailable'));
  if (!expected || expected === 'guest') return Promise.resolve(null);
  if (accountCheck?.marker === expected && accountCheck.generation === requestGeneration) return accountCheck.result;
  if (expected === 'pending') {
    const params = new URLSearchParams(location.search);
    if (params.get('authError') || params.get('signedIn') !== '1') {
      enableBackendGuest();
      return Promise.resolve(null);
    }
  }
  const result = (async () => {
    let user: BackendUser | null;
    try {
      user = await withBackendDeadline(async signal => {
        const response = await fetch(base + '/session', { cache: 'no-store', signal });
        if (response.status === 401 || response.status === 403) throw new BackendAccountError('ended');
        if (!response.ok) throw new BackendAccountError('unavailable');
        return (await response.json() as { user: BackendUser | null }).user;
      });
    } catch (error) {
      throw error instanceof BackendAccountError ? error : new BackendAccountError('unavailable');
    }
    if (requestGeneration !== generation || currentTab() !== expected) throw new BackendAccountError('unavailable');
    if (!user || (expected !== 'pending' && expected !== user.id)) throw new BackendAccountError('ended');
    setTab(user.id);
    if (new URLSearchParams(location.search).get('signedIn') === '1') {
      restoreAfterLogin = user.id;
      const url = new URL(location.href);
      url.searchParams.delete('signedIn');
      history.replaceState(history.state, '', url.href);
      if (expected === 'pending') notifyBackendSessionChange();
    }
    return user;
  })().finally(() => { if (accountCheck?.result === result) accountCheck = undefined; });
  accountCheck = { marker: expected, generation: requestGeneration, result };
  return result;
}
export function googleSignInMessage(reason: string) {
  switch (reason) {
    case 'cancelled': return 'ยกเลิกการเข้าสู่ระบบแล้ว เลือกบัญชีอีกครั้งหรือเล่นแบบ Guest ได้';
    case 'blocked': return 'บัญชีนี้ไม่ใช่ KKU Mail หรือ Gmail ที่รองรับ โปรดเลือกบัญชีอื่น';
    case 'unavailable': return 'ระบบนี้ยังไม่เปิดให้เข้าสู่ระบบด้วย Google เล่นแบบ Guest เพื่อเก็บผลในเครื่องนี้ได้';
    case 'storage': return 'เบราว์เซอร์บันทึกสถานะการเข้าสู่ระบบไม่ได้ โปรดอนุญาตให้เว็บไซต์จัดเก็บข้อมูลแล้วลองอีกครั้ง';
    case 'connection': return 'ติดต่อระบบบัญชีไม่ได้ ตรวจสอบการเชื่อมต่อแล้วลองอีกครั้ง หรือเล่นแบบ Guest';
    case 'busy': return 'มีผู้เข้าสู่ระบบพร้อมกันจำนวนมาก โปรดรอสักครู่แล้วลองอีกครั้ง';
    default: return 'เข้าสู่ระบบด้วย Google ไม่สำเร็จ ลองเลือกบัญชีอีกครั้ง';
  }
}

export async function startGoogle() {
  if (pendingBackendLogout()) return;
  const attempt = generation;
  // Only check availability after a click. A static demo may serve HTML
  // for API paths. Never navigate away or adopt another tab's session there.
  try {
    const enabled = await withBackendDeadline(async signal => {
      const res = await fetch(base + '/session', {
        cache: 'no-store', credentials: 'omit', redirect: 'error', signal,
      });
      if (res.status === 404 || (res.ok && !res.headers.get('content-type')?.includes('application/json'))) return false;
      if (!res.ok) throw new Error('session unavailable');
      return (await res.json()).google === true;
    });
    if (!enabled) return 'unavailable';
  } catch { return 'connection'; }
  if (attempt !== generation || pendingBackendLogout()) return;
  setTab('pending');
  if (currentTab() !== 'pending') return 'storage';
  generation++;
  stopSync();
  location.assign(base + '/auth/google');
}
export async function chooseFixture(account: 'kku' | 'gmail' | 'admin') {
  if (pendingBackendLogout()) throw new Error('logout is pending');
  const requestGeneration = ++generation;
  stopSync();
  // A stalled response (including its body) should release the sign-in
  // controls. Bind the tab only after the live attempt fully completes.
  const { user } = await withBackendDeadline(async signal => {
    const response = await fetch(base + '/auth/demo', {
      method: 'POST', cache: 'no-store', signal,
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ account }),
    });
    if (!response.ok) throw new Error('fixture unavailable');
    return await response.json() as { user: BackendUser };
  });
  if (requestGeneration !== generation) throw new Error('session changed');
  setTab(user.id);
  notifyBackendSessionChange();
  return user;
}
export class BackendLogoutError extends Error {
  constructor(readonly reason: 'unavailable' | 'different-account') { super(reason); }
}
export async function logoutBackend(expectedOwner: string) {
  const pending = pendingBackendLogout();
  if (!/^[a-zA-Z0-9._:-]{1,262}$/.test(expectedOwner) ||
      (pending ? pending !== expectedOwner : currentTab() !== expectedOwner))
    throw new BackendLogoutError('unavailable');

  mismatchActor = null;
  const requestGeneration = ++generation;
  stopSync();
  logoutActor = expectedOwner;
  const state = logoutPrefix + expectedOwner;
  try { sessionStorage.setItem(marker, state); }
  catch {
    // Do not reopen the account on reload if a browser cannot record the
    // logout state. This document still retains the actor for explicit retry.
    try { sessionStorage.removeItem(marker); } catch { /* storage unavailable */ }
  }
  try {
    await withBackendDeadline(async signal => {
      const response = await fetch(base + '/auth/logout', {
        method: 'POST', cache: 'no-store', signal, credentials: 'same-origin',
        mode: 'same-origin', redirect: 'error', headers: { 'X-Cardiosim-Owner': expectedOwner },
      });
      if (response.status === 403) {
        const info = await response.json().catch(() => null) as { error?: string } | null;
        if (info?.error === 'owner_mismatch') throw new BackendLogoutError('different-account');
      }
      if (!response.ok || (await response.json() as { user?: unknown }).user !== null)
        throw new BackendLogoutError('unavailable');
    });
  } catch (error) {
    if (error instanceof BackendLogoutError && error.reason === 'different-account' &&
        requestGeneration === generation && pendingBackendLogout() === expectedOwner)
      mismatchActor = expectedOwner;
    throw error instanceof BackendLogoutError ? error : new BackendLogoutError('unavailable');
  }
  if (requestGeneration !== generation || pendingBackendLogout() !== expectedOwner)
    throw new BackendLogoutError('unavailable');
  logoutActor = null;
  enableBackendGuest();
  notifyBackendSessionChange();
}
export function returnToBackendGuestAfterMismatch() {
  if (!mismatchActor || mismatchActor !== pendingBackendLogout()) return false;
  mismatchActor = null;
  logoutActor = null;
  enableBackendGuest();
  return true;
}
export function accountSync(user: BackendUser) {
  if (active.user?.id === user.id && active.sync) return active.sync;
  active.sync?.dispose();
  const learner = ownerOf(user.id);
  const sync = createBackendSync(user, { source: {
    read: async () => (await listCourseRoundsForSync(learner)).map(round => ({
      record: courseSnapshot(round), localRevision: round.writeRevision ?? 0,
      dirty: round.cloud?.dirty, confirmed: round.cloud?.confirmed ?? round.cloud?.restored,
    })),
    acknowledge: (id, local, server, base) => acknowledgeCourseRound(learner, id, local, server, base),
  } });
  active = { user, sync };
  sync.listen();
  return sync;
}

function courseSnapshot(round: CourseSession): ProgressRecord {
  const t = round.telemetry;
  const dates = Object.entries(round.sent);
  return {
    roundId: round.id,
    revision: round.cloud?.revision ?? 0,
    data: {
      step: round.step, cursor: round.cursor, reviewed: round.reviewed, selectedLesson: round.selectedLesson,
      version: round.versions.knowledge, sent: dates.map(([step]) => step),
      sentAt: Object.fromEntries(dates.flatMap(([step, date]) => date ? [[step, date]] : [])),
      createdAt: round.created || undefined,
      completedAt: round.step === 'results' ? t.completedAt || undefined : undefined,
      totalTimeSeconds: round.cloud?.unknownElapsed ? undefined : t.totalTimeSeconds,
      instrumentVersions: round.versions,
      preAnswers: t.preTestAnswers, postAnswers: t.postTestAnswers, preScore: t.preTestScore, postScore: t.postTestScore,
      confidenceBefore: t.confidenceBefore, confidenceAfter: t.confidenceAfter, surveyScores: t.surveyScores,
      cases: Object.values(t.caseResults ?? {}).flatMap(item => item ? [{
        caseId: item.caseId, durationMs: Math.round(item.durationMs), attempts: item.attempts, mistakes: item.mistakes,
        hints: item.hints, score: item.demoScore, completedAt: item.completedAt || undefined,
      }] : []),
    },
  };
}

export function queueCourseProgress(round: CourseSession) {
  const { sync, user } = active;
  if (!sync || !user || ownerOf(user.id) !== round.owner || !round.cloud?.dirty || round.cloud.forceLocal) return;
  void sync.queueProgress(courseSnapshot(round), round.writeRevision ?? 0);
}

// This check isolates the browser's handoff slots. It never authorizes a
// server write, and the same tab can still resume its own case while offline.
export function canOpenPrototypeGameBridge() {
  const params = new URLSearchParams(location.search);
  if (params.get('from') !== 'web') return true; // Standalone remains local practice.
  const owner = readGameReturn()?.student.studentId;
  const prototypeOwner = owner && isPrototypeOwner(owner);
  if ((prototypeOwner || params.get('backend') === '1') && pendingBackendLogout()) return false;
  if (!prototypeOwner) return true; // Keep legacy launch behavior.
  const actor = currentTab();
  return owner === guestOwner ? actor === 'guest' : !!actor && actor !== 'pending' && ownerOf(actor) === owner;
}
let gameInitialized = false;
export function initGameAnalytics() {
  if (gameInitialized || new URLSearchParams(location.search).get('backend') !== '1') return;
  gameInitialized = true;
  const expected = currentTab();
  const owner = readGameReturn()?.student.studentId;
  if (expected === 'guest' && owner === guestOwner) {
    createBackendSync(null).listen();
    return;
  }
  if (!expected || pendingBackendLogout() || expected === 'guest' || expected === 'pending' || owner !== ownerOf(expected)) return;
  // The course bound this tab to a verified account before launching the simulation.
  // A queued write is always checked against that owner again by the server.
  const placeholder: BackendUser = { id: expected, email: '', accountType: 'gmail', role: 'player' };
  try { accountSync(placeholder); } catch { /* a malformed tab marker cannot prevent gameplay */ }
}

export type { GameplayEvent };
