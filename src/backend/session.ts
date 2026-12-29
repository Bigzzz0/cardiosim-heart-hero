import { createBackendSync, withBackendDeadline, type BackendUser, type GameplayEvent, type ProgressRecord } from './sync';
import { readGameReturn } from '../types/cardioGameBridge';
import { acknowledgeCourseRound, listCourseRoundsForSync, type CourseSession } from '../course/session';
import { notifyBackendSessionChange } from './authSignal';
import { requestCertificateReceipt } from './certificateReceipt';
import { readEarnedPasses } from './earnedPass';
import { caseEvidenceRoundId, isCompletedResult } from '../types/courseProgress';

const base = '/api/cardiosim/v1';
const marker = 'cardiosim.backend.tab.v1';
const logoutPrefix = 'logout:';
const resumeBlocked = 'cardiosim.backend.logout-pending.v1';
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

// A failed logout can leave the HttpOnly cookie valid. Don't reopen the account
// on a shared computer until logout completes or a new login is verified.
function blockResume(block: boolean) {
  try {
    if (block) localStorage.setItem(resumeBlocked, '1');
    else localStorage.removeItem(resumeBlocked);
  } catch { /* the tab still keeps its own logout state */ }
}
function mayResume() {
  try { return !localStorage.getItem(resumeBlocked); } catch { return false; }
}

export function pendingBackendLogout(): string | null {
  const value = currentTab();
  return logoutActor ?? (value?.startsWith(logoutPrefix) ? value.slice(logoutPrefix.length) : null);
}

export function requiresStrictAuth() {
  return typeof document !== 'undefined' && Boolean(document.querySelector('meta[name="cardiosim-require-auth"]'));
}

export function backendEntryUrl() {
  return requiresStrictAuth() ? '/' : '/?backend=1';
}

export function adminEntryUrl() {
  return requiresStrictAuth() ? '/admin' : '/?backend-admin=1';
}

export function isAdminRoute() {
  const path = location.pathname.replace(/\/+$/, '') || '/';
  if (path === '/admin') return true;
  return !requiresStrictAuth() && new URLSearchParams(location.search).get('backend-admin') === '1';
}

export function backendRoute() {
  const params = new URLSearchParams(location.search);
  return requiresStrictAuth() || params.get('backend') === '1' || (Boolean(params.get('stage')) && currentTab() !== null);
}

export function courseStageUrl(stage: string) {
  const params = new URLSearchParams(location.search);
  if (requiresStrictAuth()) return '/?stage=' + encodeURIComponent(stage);
  const keepBackend = params.get('backend') === '1' || currentTab() !== null;
  return (keepBackend ? '/?backend=1&stage=' : '/?stage=') + encodeURIComponent(stage);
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
let accountCheck: { marker: string | null; generation: number; result: Promise<BackendUser | null> } | undefined;

export function currentBackendAccount(): Promise<BackendUser | null> {
  const expected = currentTab();
  const requestGeneration = generation;
  if (pendingBackendLogout()) return Promise.reject(new BackendAccountError('unavailable'));
  // A fresh tab has no marker. Ask the server about its cookie before binding
  // that tab. An explicit Guest tab must never adopt a sibling's identity.
  const fresh = expected === null;
  if (expected === 'guest' || (fresh && (!mayResume() || new URLSearchParams(location.search).has('authError'))))
    return Promise.resolve(null);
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
        const response = await fetch(base + '/session', {
          cache: 'no-store', credentials: 'same-origin', mode: 'same-origin', redirect: 'error', signal,
        });
        // A static preview may return the entry HTML instead of a session API.
        if (fresh && (response.status === 401 || response.status === 404 ||
          (response.ok && !response.headers.get('content-type')?.includes('application/json')))) return null;
        if (response.status === 401 || response.status === 403) throw new BackendAccountError('ended');
        if (!response.ok) throw new BackendAccountError('unavailable');
        return (await response.json() as { user: BackendUser | null }).user;
      });
    } catch (error) {
      throw error instanceof BackendAccountError ? error : new BackendAccountError('unavailable');
    }
    if (requestGeneration !== generation || currentTab() !== expected) throw new BackendAccountError('unavailable');
    if (fresh && (!user || !mayResume())) return null;
    if (!user || (!fresh && expected !== 'pending' && expected !== user.id)) throw new BackendAccountError('ended');
    setTab(user.id);
    if (currentTab() !== user.id) throw new BackendAccountError('unavailable');
    if (expected === 'pending') blockResume(false);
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
    case 'cancelled': return 'ยกเลิกการเข้าสู่ระบบแล้ว กรุณาเลือกบัญชีเพื่อเข้าสู่ระบบอีกครั้ง';
    case 'blocked': return 'บัญชีนี้ไม่ใช่ KKU Mail หรือ Gmail ที่รองรับ โปรดเลือกบัญชีอื่น';
    case 'kku_required': return 'กรุณาเลือกบัญชี KKU Mail ของมหาวิทยาลัย หากใช้ @gmail.com ให้กดปุ่ม Gmail ส่วนตัว';
    case 'gmail_required': return 'กรุณาเลือกบัญชีส่วนตัว @gmail.com หากใช้บัญชีมหาวิทยาลัยให้กดปุ่ม KKU Mail';
    case 'unavailable': return 'ระบบนี้ยังไม่เปิดให้เข้าสู่ระบบด้วย Google กรุณาลองใหม่อีกครั้ง';
    case 'storage': return 'เบราว์เซอร์บันทึกสถานะการเข้าสู่ระบบไม่ได้ โปรดอนุญาตให้เว็บไซต์จัดเก็บข้อมูลแล้วลองอีกครั้ง';
    case 'connection': return 'ติดต่อระบบบัญชีไม่ได้ ตรวจสอบการเชื่อมต่อแล้วลองอีกครั้ง';
    case 'busy': return 'มีผู้เข้าสู่ระบบพร้อมกันจำนวนมาก โปรดรอสักครู่แล้วลองอีกครั้ง';
    default: return 'เข้าสู่ระบบด้วย Google ไม่สำเร็จ ลองเลือกบัญชีอีกครั้ง';
  }
}

export async function startGoogle(account: 'kku' | 'gmail') {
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
  location.assign(base + '/auth/google?account=' + account);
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
  blockResume(false);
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
  // An older tab retrying after a different login must not block the new account.
  if (!pending) blockResume(true);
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
        requestGeneration === generation && pendingBackendLogout() === expectedOwner) {
      mismatchActor = expectedOwner;
      if (!pending) blockResume(false);
    }
    throw error instanceof BackendLogoutError ? error : new BackendLogoutError('unavailable');
  }
  if (requestGeneration !== generation || pendingBackendLogout() !== expectedOwner)
    throw new BackendLogoutError('unavailable');
  logoutActor = null;
  blockResume(false);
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
  const isLocalHost = ['127.0.0.1', 'localhost'].includes(location.hostname);
  const sync = createBackendSync(user, {
    // Batch gameplay telemetry every 30s on deployed hosts (immediate flush still runs on
    // stage completion, tab hide/pagehide, and logout) to minimize Cloudflare D1 write load.
    eventDelayMs: isLocalHost ? 10_000 : 30_000,
    progressDelayMs: isLocalHost ? 3_000 : 5_000,
    source: {
      read: async () => (await listCourseRoundsForSync(learner)).map(round => ({
        record: courseSnapshot(round), localRevision: round.writeRevision ?? 0,
        dirty: round.cloud?.dirty, confirmed: round.cloud?.confirmed ?? round.cloud?.restored,
      })),
      acknowledge: (id, local, server, base) => acknowledgeCourseRound(learner, id, local, server, base),
    },
  });
  active = { user, sync };
  sync.listen();
  return sync;
}

export async function issueAccountCertificate(round: CourseSession, name: string) {
  const { user, sync } = active;
  const attempt = generation;
  if (!user || !sync || ownerOf(user.id) !== round.owner || round.cloud?.forceLocal || round.parentRoundId)
    throw new Error('Certificate account unavailable');
  // Both queues must reach the server before its evidence check. Failure leaves
  // issuance unconfirmed; the same explicit action safely retries a lost reply.
  await sync.flush();
  if (sync.status().durability !== 'confirmed' || generation !== attempt) throw new Error('Progress not confirmed');
  const receipt = await withBackendDeadline(signal => requestCertificateReceipt(user.id, round.id, name, signal));
  if (!receipt || generation !== attempt || active.user?.id !== user.id) throw new Error('Certificate session changed');
  return receipt;
}

export function courseSnapshot(round: CourseSession): ProgressRecord {
  const t = round.telemetry;
  const dates = Object.entries(round.sent);
  const qualifyingAttempts = ['case-01', 'case-02'].flatMap(key => {
    const prefix = 'completion:' + key + ':';
    const attempt = [...(round.caseAttemptHistory ?? [])].reverse().find(a => a.owner === round.owner &&
      a.roundId === caseEvidenceRoundId(round) && (a.retryStage === undefined || a.stageAttempts?.length === 7) && a.provenance === 'completion' &&
      a.sourceId.startsWith(prefix) && a.result.caseId === key &&
      isCompletedResult(key as 'case-01' | 'case-02', a.result) && a.result.demoScore! >= 70);
    if (!attempt) return [];
    const r = attempt.result;
    return readEarnedPasses([{ attemptId: attempt.sourceId.slice(prefix.length),
      ...(attempt.stageAttempts && { stages: attempt.stageAttempts }), result: {
      caseId: key, durationMs: Math.round(r.durationMs), attempts: r.attempts, mistakes: r.mistakes,
      hints: r.hints, score: r.demoScore, completedAt: r.completedAt,
    } }]);
  });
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
      ...(qualifyingAttempts.length && { qualifyingAttempts }),
      preAnswers: t.preTestAnswers, postAnswers: t.postTestAnswers, preScore: t.preTestScore, postScore: t.postTestScore,
      confidenceBefore: t.confidenceBefore, confidenceAfter: t.confidenceAfter, surveyScores: t.surveyScores,
      cases: Object.values(t.caseResults ?? {}).flatMap(item => item ? [{
        caseId: item.caseId, durationMs: Math.round(item.durationMs), attempts: item.attempts, mistakes: item.mistakes,
        hints: item.hints, score: item.demoScore, completedAt: item.completedAt || undefined,
      }] : []),
    },
  };
}

export function queueCourseProgress(round: CourseSession, immediate = false) {
  const { sync, user } = active;
  if (!sync || !user || ownerOf(user.id) !== round.owner || !round.cloud?.dirty || round.cloud.forceLocal) return;
  const queued = sync.queueProgress(courseSnapshot(round), round.writeRevision ?? 0);
  if (immediate) void queued.then(ok => { if (ok) void sync.flush(); });
}

// This check isolates the browser's handoff slots and rejects pasted unauthenticated links.
// When deployed with strict auth (Cloudflare Pages) or `?backend=1`, an active tab marker
// and matching handoff are mandatory; standalone local practice keeps legacy behavior.
export function canOpenPrototypeGameBridge() {
  const params = new URLSearchParams(location.search);
  const strict = requiresStrictAuth() || params.get('backend') === '1';
  if (params.get('from') !== 'web') return !strict;
  const owner = readGameReturn()?.student.studentId;
  const prototypeOwner = owner && isPrototypeOwner(owner);
  if ((prototypeOwner || strict) && pendingBackendLogout()) return false;
  if (!prototypeOwner) return !strict;
  if (strict && owner === guestOwner) return false;
  const actor = currentTab();
  return owner === guestOwner ? actor === 'guest' : !!actor && actor !== 'guest' && actor !== 'pending' && ownerOf(actor) === owner;
}

// Re-check the live HttpOnly session cookie with the server before booting an
// account-backed room so a revoked/logged-out tab cannot open the simulation.
export async function verifyPrototypeGameSession(): Promise<boolean> {
  if (!canOpenPrototypeGameBridge()) return false;
  const params = new URLSearchParams(location.search);
  const strict = requiresStrictAuth() || params.get('backend') === '1';
  const owner = readGameReturn()?.student.studentId;
  if (!owner || !isPrototypeOwner(owner)) return !strict;
  if (owner === guestOwner) return !strict;
  if (!strict) return true;
  try {
    const response = await withBackendDeadline(signal => fetch(base + '/session', {
      cache: 'no-store', credentials: 'same-origin', mode: 'same-origin', redirect: 'error', signal,
    }));
    if (response.status === 401 || response.status === 403) return false;
    if (!response.ok) return !requiresStrictAuth();
    const contentType = response.headers.get('content-type') ?? '';
    if (!contentType.includes('application/json')) return !requiresStrictAuth();
    const { user } = await response.json() as { user: BackendUser | null };
    return Boolean(user && ownerOf(user.id) === owner);
  } catch {
    // Allow already-authenticated offline tabs to continue if the tab marker & handoff matched,
    // while strictly rejecting unauthenticated/mismatched sessions above.
    return !navigator.onLine;
  }
}
let gameInitialized = false;
export function initGameAnalytics() {
  if (gameInitialized || !(requiresStrictAuth() || new URLSearchParams(location.search).get('backend') === '1')) return;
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
