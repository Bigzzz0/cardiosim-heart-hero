import { ArrowRight } from 'lucide-react';
import { issueAccountCertificate } from './backend/session';
import 'eager-styles';
import './course/feedback';
import './course/motion.css';
import { AdminDashboard, BackendEntry, CertificateModal, Confidence, FloatingBits, Guide, Research, ScreenFailed, ScreenPage,
  Stage0Landing, Stage14PostTest, Stage15Results, Stage16Survey, Stage1PreTest, Stage2LearningHub, Stage3ScenarioSelect,
  StageReport, TrailBar, useScreen } from './course/screens';
import { eligible } from './course/eligibility';
import { accountPlaceholder, readName, roundName, saveName } from './course/playerName';
import React, { useState, useRef, useEffect } from 'react';
import {
  advance,
  backup,
  backupCaseReturn,
  forgetActiveRound,
  hasCaseReceipt,
  loadRound,
  nextStep,
  readActiveRoundId,
  rememberActiveRound,
  replaceRoundFromCloud,
  RoundConflict,
  roundVersion,
  rounds,
  runKey,
  saveCaseReturn,
  saveRound,
  skipCases,
  start,
  update,
  type CourseSession,
  type SessionPatch,
} from './course/session';
import { recordPreTestResult, acknowledgePreTestResult, hasPreTestResult } from './course/preTestResultState';
import { roundDetail } from './course/roundDetail';
import { openBonusStars } from './game/bonusStars';
import { clearGameReturn, prepareFreshGameReturn, readGameReturn, type CardioGameReturn } from './types/cardioGameBridge';
import { hasCompletedCase, readResults } from './types/courseProgress';
import { PlayerLoading } from './course/PlayerTheme';
import { accountSync, BackendAccountError, BackendLogoutError, backendEntryUrl, backendRoute, currentBackendAccount, googleSignInMessage, guestOwner, isAdminRoute, isPrototypeOwner, logoutBackend, ownerOf, pendingBackendLogout, queueCourseProgress, requiresStrictAuth, returnToBackendGuestAfterMismatch, suspendBackendAccount } from './backend/session';
import { onBackendSessionChange } from './backend/authSignal';
import { pullAfterUploads, restoredRound, retainLocalDetails } from './backend/restore';
import type { BackendUser, ProgressRecord } from './backend/sync';

export function App() {
  if (pendingBackendLogout()) return <Course prototype />;
  const params = new URLSearchParams(location.search);
  if (isAdminRoute()) return <ScreenPage screen="admin" wait={<PlayerLoading />}>{() => <AdminDashboard />}</ScreenPage>;
  if (!requiresStrictAuth() && params.get('research') === '1') return <ScreenPage screen="research" wait={<PlayerLoading />}>{() => <Research />}</ScreenPage>;
  return <Course prototype={backendRoute()} />;
}
type PendingHandoff = CardioGameReturn & { pendingResult: NonNullable<CardioGameReturn['pendingResult']> };

function samePendingHandoff(current: CardioGameReturn | null, expected: PendingHandoff) {
  const draft = current?.pendingResult;
  if (!current || !draft) return false;
  return current.roundId === expected.roundId && current.gameStorageId === expected.gameStorageId &&
    current.student.studentId === expected.student.studentId
    && current.roundRevision === expected.roundRevision && current.retryStage === expected.retryStage
    && draft.completionId === expected.pendingResult.completionId && draft.result.caseId === expected.pendingResult.result.caseId
    && draft.result.completedAt === expected.pendingResult.result.completedAt;
}

type RoundWriter = {
  id: string;
  expected: number | null;
  stale: boolean;
  returnDraft?: PendingHandoff;
  exportOnly?: boolean;
};
type CloudChoice = { record: ProgressRecord; local: CourseSession; serverPosition: string };

function Course({ prototype }: { prototype: boolean }) {
  const [coverDismissed, setCoverDismissed] = useState(false);
  const [account, setAccount] = useState<BackendUser | null>(null);
  const [historyRows, setHistoryRows] = useState<CourseSession[]>([]);
  const [backendNote, setBackendNote] = useState('');
  const [syncNote, setSyncNote] = useState('');
  const [syncLabel, setSyncLabel] = useState('');
  const [cloudChoices, setCloudChoices] = useState<CloudChoice[]>([]);
  const [accountIssue, setAccountIssue] = useState<BackendAccountError['reason']>();
  const [bootAttempt, setBootAttempt] = useState(0);
  const [logoutState, setLogoutState] = useState<'pending' | 'retry' | 'different-account'>();
  const [logoutDraft, setLogoutDraft] = useState<PendingHandoff>();
  const [launchBlocked, setLaunchBlocked] = useState(false);
  const logoutFlight = useRef(false);
  const logoutDiscard = useRef<PendingHandoff>();
  const bootOwner = useRef<string | null>(null);
  useEffect(() => {
    if (!account) return;
    const client = accountSync(account);
    const owner = ownerOf(account.id);
    let active = true;
    function refresh() {
      if (!active || bootOwner.current !== owner) return;
      const status = client.status();
      const offline = !navigator.onLine || status.state === 'offline';
      setSyncLabel(status.conflict ? 'พบเซฟสองฉบับ'
        : status.state === 'session' ? 'ต้องเข้าระบบอีกครั้ง'
        : offline ? 'ออฟไลน์'
        : status.durability === 'confirmed' ? 'ซิงก์แล้ว'
        : status.state === 'pending' ? 'กำลังซิงก์…' : 'ซิงก์ไม่สำเร็จ');
      setSyncNote(status.conflict ? 'เซิร์ฟเวอร์มีเซฟอีกฉบับ กลับหน้าหลักแล้วเลือกโหลดรอบเพื่อจัดการทั้งสองฉบับ'
        : status.state === 'session' ? 'เซสชันหมดอายุ ข้อมูลในเครื่องยังอยู่ กรุณาเข้าสู่ระบบด้วยบัญชีเดิมอีกครั้ง'
        : status.state === 'invalid' ? 'ส่งบางรายการไม่ได้ เซฟในเครื่องยังอยู่'
        : status.state === 'storage' ? 'พื้นที่ในเครื่องไม่พอที่จะพักข้อมูลรอส่ง'
        : offline ? 'ติดต่อเซิร์ฟเวอร์ไม่ได้ ระบบจะลองส่งข้อมูลที่ค้างในเครื่องอีกครั้งเมื่อเชื่อมต่อได้'
        : status.pending ? 'มีข้อมูลเก็บไว้ในเครื่อง รอส่งขึ้นเซิร์ฟเวอร์' : '');
    }
    refresh();
    void client.flush().then(refresh).catch(refresh);
    window.addEventListener('online', refresh);
    window.addEventListener('offline', refresh);
    const interval = window.setInterval(refresh, 1200);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener('online', refresh);
      window.removeEventListener('offline', refresh);
    };
  }, [account]);
  async function refreshHistory(owner: string) {
    const list = await rounds(owner);
    if (bootOwner.current === owner) setHistoryRows(list);
  }
  async function restore() {
    if (!account || bootOwner.current !== ownerOf(account.id)) return;
    const owner = ownerOf(account.id);
    const sync = accountSync(account);
    const saved = await pullAfterUploads(sync);
    if (bootOwner.current !== owner) return;
    let imported = 0, current = 0, skipped = 0, pendingCase = 0;
    const conflicts: CloudChoice[] = [];
    for (const record of saved) {
      const remote = restoredRound(record, account);
      if (!remote) { skipped++; continue; }
      const local = await loadRound(record.roundId);
      if (bootOwner.current !== owner) return;
      if (local && (local.owner !== owner || local.cloud?.forceLocal)) { skipped++; continue; }
      const outbox = sync.inspectRound(record.roundId);
      const base = Math.max(local?.cloud?.revision ?? 0, outbox.revision);
      if (local && record.revision <= base) { current++; continue; }
      if (local && pendingCourseCase(local)) { pendingCase++; continue; }
      const withLocal = local && retainLocalDetails(remote, local);
      if (local && (!local.cloud || local.cloud.dirty || outbox.pending || outbox.conflict || withLocal?.preserve)) {
        conflicts.push({ record, local, serverPosition: roundDetail(remote) }); continue;
      }
      const applied = await sync.reconcileRemote(record.roundId, base, record.revision, () =>
        bootOwner.current === owner && (!local || !pendingCourseCase(local))
          ? replaceRoundFromCloud(withLocal ? withLocal.candidate : remote, local) : Promise.resolve(null));
      if (applied) imported++; else skipped++;
    }
    await refreshHistory(owner);
    if (bootOwner.current !== owner) return;
    setCloudChoices(conflicts);
    setBackendNote(saved.length === 0 ? 'ยังไม่มีรอบบนเซิร์ฟเวอร์'
      : 'โหลดเซฟใหม่จากเซิร์ฟเวอร์ ' + imported + ' รอบ' + (current ? ' · เป็นฉบับล่าสุดแล้ว ' + current + ' รอบ' : '')
      + (skipped ? ' · ยังเปิดไม่ได้ ' + skipped + ' รอบ ลองโหลดอีกครั้ง' : '')
      + (pendingCase ? ' · เปิดรอบในเครื่องเพื่อจัดการผลเคสที่ยังค้างก่อน ' + pendingCase + ' รอบ' : ''));
  }
  function pendingCourseCase(local: CourseSession) {
    const bridge = readGameReturn();
    return Boolean(bridge?.roundId === local.id && bridge.student.studentId === local.owner &&
      bridge.pendingResult && !hasCaseReceipt(local, bridge.pendingResult, bridge.retryStage));
  }
  async function resolveCloud(record: ProgressRecord, local: CourseSession) {
    if (!account || bootOwner.current !== local.owner || local.owner !== ownerOf(account.id) || pendingCourseCase(local))
      throw new RoundConflict();
    const sync = accountSync(account);
    const latest = (await sync.pull()).find(item => item.roundId === record.roundId);
    if (!latest || latest.revision !== record.revision) {
      await restore();
      throw new RoundConflict();
    }
    const remote = restoredRound(latest, account);
    if (!remote) throw new RoundConflict();
    const { candidate } = retainLocalDetails(remote, local);
    const base = Math.max(local.cloud?.revision ?? 0, sync.inspectRound(local.id).revision);
    if (latest.revision <= base || !await sync.reconcileRemote(local.id, base, latest.revision, () =>
      bootOwner.current === local.owner && !pendingCourseCase(local)
        ? replaceRoundFromCloud(candidate, local, true) : Promise.resolve(null), true)) throw new RoundConflict();
    if (bootOwner.current !== local.owner) return;
    setCloudChoices(previous => previous.filter(item => item.local.id !== local.id));
    await refreshHistory(local.owner);
    setBackendNote('โหลดเซฟเซิร์ฟเวอร์แล้ว ฉบับเดิมเก็บเป็นสำเนาในเครื่องและไม่ซิงก์');
  }
  const [round, show] = useState<CourseSession>();
  const courseContent = useRef<HTMLElement | null>(null);
  const previousStep = useRef<CourseSession['step']>();
  const courseWasReady = useRef(false);
  const [booted, setReady] = useState(false);
  const showCover = prototype && !coverDismissed && !account && !accountIssue && !backendNote &&
    !logoutState && !history.state?.skipCourseResume;
  const screen = useScreen(round ? round.step : showCover ? 'landing' : prototype ? 'entry'
    : new URLSearchParams(location.search).has('stage') ? 'legacy' : 'landing');
  const ready = booted && screen.ready;
  const [status, setStatus] = useState<'saving' | 'saved' | 'error' | 'conflict' | 'pending' | 'backup-only'>('saved');
  const [autoResume, setAutoResume] = useState(true);
  const live = useRef<CourseSession>();
  const revision = useRef(0);
  const writer = useRef<RoundWriter>();
  const [reloadFailed, setReloadFailed] = useState(false);
  const clock = useRef(Date.now());
  const away = useRef(false);
  const savingPending = useRef(false);
  const deferredWrites = useRef(0);
  const pendingFlushRound = useRef<string | null>(null);
  useEffect(() => {
    const visibility = () => {
      if (document.hidden) {
        if (!away.current && !writer.current?.returnDraft && live.current && live.current.step !== 'results') {
          // Persist elapsed time locally; only push to the cloud when an unsaved draft exists.
          void commit(live.current, { deferSync: !live.current.cloud?.dirty });
        }
      } else clock.current = Date.now();
    };
    document.addEventListener('visibilitychange', visibility);
    return () => document.removeEventListener('visibilitychange', visibility);
  }, []);
  const queued = useRef(Promise.resolve());
  function hideBackendAccount() {
    suspendBackendAccount();
    bootOwner.current = null;
    ++revision.current;
    writer.current = undefined;
    live.current = undefined;
    show(undefined);
    setStatus('saved');
    setAccount(null);
    setAccountIssue(undefined);
    setHistoryRows([]);
    setCloudChoices([]);
    setBackendNote('');
    setSyncNote('');
    setSyncLabel('');
    setLogoutDraft(undefined);
  }
  function retryAccountCheck() {
    hideBackendAccount();
    setReady(false);
    setBootAttempt(previous => previous + 1);
  }
  useEffect(() => {
    if (!prototype) return;
    return onBackendSessionChange(() => {
      // Auth changed elsewhere. Hide the signed-in view until the cookie is
      // verified again. An intentional Guest session stays on the device.
      if (bootOwner.current !== guestOwner && !logoutFlight.current && !pendingBackendLogout()) retryAccountCheck();
    });
  }, [prototype]);
  function remember(id: string) {
    const remembered = rememberActiveRound(id);
    setAutoResume(remembered);
    if (remembered && history.state?.skipCourseResume) history.replaceState(null, '', location.href);
  }
  function openRound(next: CourseSession, exists = true) {
    ++revision.current;
    writer.current = { id: next.id, expected: exists ? roundVersion(next) : null, stale: false };
    clock.current = Date.now();
    live.current = next;
    openBonusStars(runKey(next.gameStorageId ?? next.id));
    show(next);
    setReloadFailed(false);
    setLaunchBlocked(false);
    // The dashboard note describes one load ("no rounds on the server yet"). Playing makes it stale.
    setBackendNote('');
    if (exists) remember(next.id);
    setStatus('saved');
  }
  function courseView(saved: CourseSession) {
    return saved.step === 'cases' && hasCompletedCase(saved.telemetry.caseResults ?? {})
      ? { ...saved, step: nextStep(saved) }
      : saved;
  }
  function openSavedRound(saved: CourseSession, bridge: CardioGameReturn | null, clearUnusedHandoff = false) {
    openRound(courseView(saved));
    const matching = bridge?.roundId === saved.id && bridge.student.studentId === saved.owner;
    if (!matching) return;
    if (bridge.pendingResult) {
      const draft = { ...bridge, pendingResult: bridge.pendingResult };
      if (hasCaseReceipt(saved, draft.pendingResult, draft.retryStage)) {
        if (samePendingHandoff(readGameReturn(), draft)) clearGameReturn();
        return;
      }
      const context = writer.current!;
      context.returnDraft = draft;
      context.stale = true; // Keep draft and committed round separate until resolved.
      context.exportOnly = !pendingMatchesRound(saved, draft);
      setStatus(context.exportOnly ? 'backup-only' : 'pending');
      return context;
    }
    if (!clearUnusedHandoff) return;
    const liveBridge = readGameReturn();
    if (liveBridge?.roundId === saved.id && liveBridge.student.studentId === saved.owner && !liveBridge.pendingResult)
      clearGameReturn();
  }
  async function resumeLatest(selected: CourseSession) {
    if (prototype ? !account || selected.owner === guestOwner || selected.owner !== bootOwner.current : isPrototypeOwner(selected.owner)) return;
    const intent = ++revision.current;
    const stillSelected = () => revision.current === intent && !live.current &&
      (!prototype || bootOwner.current === selected.owner);
    try {
      // A visible history row is only a shortcut, not a writable snapshot:
      // this tab or a second tab may have committed since the list was loaded.
      await queued.current;
      if (!stillSelected()) return;
      const latest = await loadRound(selected.id);
      if (!stillSelected()) return;
      if (!latest || latest.owner !== selected.owner) throw new Error('Missing round');
      openSavedRound(latest, readGameReturn());
    } catch {
      if (stillSelected()) setStatus('error');
    }
  }
  function pendingMatchesRound(saved: CourseSession, draft: PendingHandoff) {
    return saved.gameStorageId === draft.gameStorageId && roundVersion(saved) === (draft.roundRevision ?? 0);
  }
  async function savePendingCase(isActive = () => true) {
    const context = writer.current;
    const pending = context?.returnDraft;
    const current = live.current;
    if (!context || !pending || !current || context.exportOnly || savingPending.current) return;
    savingPending.current = true;
    setStatus('saving');
    try {
      if (!samePendingHandoff(readGameReturn(), pending)) throw new Error('Changed result handoff');
      const saved = await loadRound(current.id);
      if (!saved || saved.owner !== current.owner) throw new Error('Missing round');
      if (!hasCaseReceipt(saved, pending.pendingResult, pending.retryStage) && !pendingMatchesRound(saved, pending))
        throw new RoundConflict();
      const persisted = await saveCaseReturn(saved, pending.pendingResult, pending.roundRevision ?? 0, pending.retryStage);
      if (!isActive() || writer.current !== context) return;
      if (samePendingHandoff(readGameReturn(), pending)) clearGameReturn();
      openRound(courseView(persisted));
    } catch (error) {
      if (isActive() && writer.current === context) {
        context.exportOnly = error instanceof RoundConflict;
        setStatus(context.exportOnly ? 'backup-only' : 'error');
      }
    } finally {
      savingPending.current = false;
    }
  }
  function flushDeferredDraft() {
    const current = live.current;
    if (!current || !account || current.cloud?.forceLocal) return;
    if (deferredWrites.current > 0) pendingFlushRound.current = current.id;
    if (current.cloud?.dirty) {
      try { queueCourseProgress(current, true); } catch { /* retried on next sign-in */ }
    }
  }
  useEffect(() => {
    if (!prototype || !account) return;
    const onHide = () => { if (document.hidden) flushDeferredDraft(); };
    const onLeave = () => flushDeferredDraft();
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onLeave);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onLeave);
    };
  }, [prototype, account]);
  function commit(next: CourseSession, options?: { deferSync?: boolean }) {
    const token = ++revision.current;
    const active = writer.current;
    if (options?.deferSync) deferredWrites.current += 1;
    else if (pendingFlushRound.current === next.id) pendingFlushRound.current = null;
    if (live.current?.id === next.id && live.current.step !== 'results') {
      next = update(next, {
        telemetry: {
          totalTimeSeconds: next.telemetry.totalTimeSeconds + Math.max(0, Date.now() - clock.current) / 1000,
        },
      });
    }
    clock.current = Date.now();
    live.current = next;
    show(next);
    if (!active?.stale) setStatus('saving');
    const write = queued.current.then(async () => {
      if (!active || active.id !== next.id || active.stale) throw new RoundConflict();
      const saved = await saveRound(next, active.expected, { deferSync: options?.deferSync });
      active.expected = roundVersion(saved);
      if (revision.current === token) {
        live.current = saved;
        remember(saved.id);
        const flushAfterSave = Boolean(
          options?.deferSync && pendingFlushRound.current === saved.id && account && saved.cloud?.dirty && !saved.cloud.forceLocal,
        );
        if (flushAfterSave) {
          pendingFlushRound.current = null;
          try { queueCourseProgress(saved, true); } catch { /* committed dirty round is retried after verified sign-in */ }
        }
        if (account && !saved.cloud?.forceLocal) {
          setSyncLabel(
            !navigator.onLine ? 'ออฟไลน์'
              : options?.deferSync && !flushAfterSave ? 'บันทึกในเครื่องแล้ว · รอส่งจบชุด'
                : 'กำลังซิงก์…',
          );
        }
        setStatus('saved');
      }
      return saved;
    }).finally(() => {
      if (options?.deferSync) {
        deferredWrites.current = Math.max(0, deferredWrites.current - 1);
        if (deferredWrites.current === 0 && pendingFlushRound.current === next.id) pendingFlushRound.current = null;
      }
    });
    queued.current = write.then(() => {}, (error) => {
      if (error instanceof RoundConflict && active) active.stale = true;
      if (revision.current === token) setStatus(error instanceof RoundConflict ? 'conflict' : 'error');
    });
    return write;
  }
  async function reloadLatest() {
    const current = live.current;
    const context = writer.current;
    if (!current || !context || savingPending.current || !confirm(context.returnDraft
      ? 'ไม่บันทึกผลเคสที่ค้างในแท็บนี้และเปิดรอบล่าสุดใช่ไหม?'
      : 'โหลดรอบล่าสุดแทนฉบับในแท็บนี้ไหม? ข้อมูลที่ยังไม่บันทึกในแท็บนี้จะหายไป')) return;
    setReloadFailed(false);
    try {
      const saved = await loadRound(current.id);
      if (!saved || saved.owner !== current.owner) throw new Error('Missing round');
      if (current !== live.current || context !== writer.current) return;
      if (context.returnDraft && samePendingHandoff(readGameReturn(),context.returnDraft) && !clearGameReturn())
        throw new Error('Cannot clear result handoff');
      openRound(courseView(saved));
    } catch {
      setReloadFailed(true);
    }
  }
  function downloadCurrent() {
    const current = live.current;
    if (!current) return;
    const pending = writer.current?.returnDraft;
    if (pending) backupCaseReturn(current, pending.pendingResult);
    else backup(current);
  }
  function patch(changes: SessionPatch) {
    if (writer.current?.returnDraft) return;
    // Save every answer locally in IndexedDB; upload once as a batch on stage submit or page hide.
    if (live.current?.step === round?.step && live.current) void commit(update(live.current, changes), { deferSync: true });
  }
  function finish(changes: SessionPatch['telemetry'] = {}) {
    if (writer.current?.returnDraft) return;
    if (!live.current || live.current.step !== round?.step) return;
    if (live.current.step === 'pre') {
      // Ignore a second activation from the pre-submit render. Only the saved
      // result screen may acknowledge the receipt; storage errors use retry.
      if (status !== 'saved' || live.current.sent.pre !== round.sent.pre) return;
      const next = hasPreTestResult(live.current)
        ? acknowledgePreTestResult(live.current)
        : changes.preTestScore === undefined ? live.current : recordPreTestResult(live.current, changes.preTestScore);
      if (next !== live.current) void commit(next);
    } else void commit(advance(live.current, changes));
  }
  function skipCasesStep() {
    if (writer.current?.returnDraft) return;
    if (live.current && live.current.step === 'cases') void commit(skipCases(live.current));
  }
  function home() {
    flushDeferredDraft();
    ++revision.current;
    const forgotten = forgetActiveRound();
    const handoff = readGameReturn();
    // Going Home from an unrelated round must not discard another round's draft.
    const clearedReturn = !handoff || !!handoff.pendingResult || clearGameReturn();
    live.current = undefined;
    writer.current = undefined;
    show(undefined);
    // If storage refused to forget, do not reopen the old round on refresh.
    history.replaceState(forgotten && clearedReturn ? null : { skipCourseResume: true }, '', prototype ? backendEntryUrl() : '/');
    if (bootOwner.current) void refreshHistory(bootOwner.current).catch(() => setBackendNote('เปิดประวัติไม่ได้'));
  }
  function isOwnedDraft(draft: PendingHandoff, owner: string) {
    return bootOwner.current === owner && draft.student.studentId === owner &&
      samePendingHandoff(readGameReturn(), draft);
  }
  async function attemptLogout(actor: string) {
    if (logoutFlight.current) return;
    logoutFlight.current = true;
    hideBackendAccount();
    setLogoutState('pending');
    try {
      await logoutBackend(actor);
      forgetActiveRound();
      const discard = logoutDiscard.current;
      if (discard?.student.studentId === ownerOf(actor) && samePendingHandoff(readGameReturn(), discard))
        clearGameReturn(); // The player explicitly chose to skip this exact draft.
      logoutDiscard.current = undefined;
      location.replace(backendEntryUrl());
    } catch (error) {
      setLogoutState(error instanceof BackendLogoutError && error.reason === 'different-account' ? 'different-account' : 'retry');
    } finally {
      logoutFlight.current = false;
    }
  }
  async function requestLogout() {
    if (!account || logoutFlight.current || bootOwner.current !== ownerOf(account.id)) return;
    flushDeferredDraft();
    const handoff = readGameReturn();
    if (handoff?.pendingResult && handoff.student.studentId === ownerOf(account.id)) {
      setLogoutDraft({ ...handoff, pendingResult: handoff.pendingResult });
      return;
    }
    await attemptLogout(account.id);
  }
  async function viewLogoutDraft(draft: PendingHandoff) {
    const owner = account && ownerOf(account.id);
    if (!owner || !isOwnedDraft(draft, owner) || !draft.roundId) throw new Error('No matching draft');
    const saved = await loadRound(draft.roundId);
    if (!saved || saved.owner !== owner || !isOwnedDraft(draft, owner)) throw new Error('No matching draft');
    setLogoutDraft(undefined);
    openSavedRound(saved, draft);
  }
  function backupLogoutDraft(draft: PendingHandoff) {
    const owner = account && ownerOf(account.id);
    if (!owner || !isOwnedDraft(draft, owner)) return;
    if (!confirm('ไฟล์สำรองมีข้อมูลส่วนบุคคล ต้องการดาวน์โหลดหรือไม่') || !isOwnedDraft(draft, owner)) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify({
      roundId: draft.roundId, owner, pendingResult: draft.pendingResult,
    })], { type: 'application/json' }));
    const file = document.createElement('a');
    file.href = url;
    file.download = 'CardioSim-case-draft.json';
    file.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function discardAndLogout(draft: PendingHandoff) {
    const actor = account?.id;
    if (!actor || !isOwnedDraft(draft, ownerOf(actor)) ||
      !confirm('ข้ามผลเคสที่ยังไม่ได้บันทึกและออกจากระบบใช่ไหม?') ||
      !isOwnedDraft(draft, ownerOf(actor))) return;
    logoutDiscard.current = draft;
    await attemptLogout(actor);
  }
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (prototype) {
        if (pendingBackendLogout()) {
          setLogoutState('retry');
          return;
        }
        let user: BackendUser | null = null;
        try { user = await currentBackendAccount(); }
        catch (error) {
          if (!cancelled) {
            const reason = error instanceof BackendAccountError ? error.reason : 'unavailable';
            setAccountIssue(reason);
            setBackendNote(reason === 'unavailable'
              ? 'ยังตรวจบัญชีไม่ได้ ข้อมูลของบัญชีเดิมยังอยู่ในเครื่อง ลองตรวจอีกครั้งเมื่อเชื่อมต่อได้'
              : 'เซสชันของบัญชีนี้สิ้นสุดแล้ว เข้าสู่ระบบด้วยบัญชีเดิมเพื่อเปิดเซฟเดิม');
          }
          return; // Do not expose a history or outbox based on an unverified account marker.
        }
        if (cancelled) return;
        if (user) {
          accountSync(user); setAccount(user);
          bootOwner.current = ownerOf(user.id);
          await refreshHistory(bootOwner.current);
        } else {
          bootOwner.current = null;
          setHistoryRows([]);
          const authError = new URLSearchParams(location.search).get('authError');
          if (authError && !cancelled) setBackendNote(googleSignInMessage(authError));
          return;
        }
      }
      await queued.current;
      if (history.state?.skipCourseResume) return;
      const id = readActiveRoundId();
      const bridge = readGameReturn();
      // A completed case can return even if the tab-local course pointer was unavailable.
      const destination = new URLSearchParams(location.search).get('stage');
      const returning = destination === 'POSTTEST' || destination === 'SCENARIO_SELECT' || destination === 'RESULTS_DASHBOARD';
      const gameId = returning && typeof bridge?.roundId === 'string' && bridge.roundId.trim() ? bridge.roundId : null;
      const gameRound = gameId ? await loadRound(gameId) : undefined;
      const saved = gameRound && gameRound.owner === bridge?.student.studentId
        ? gameRound : id ? await loadRound(id) : undefined;
      if (cancelled || !saved || (prototype ? saved.owner !== bootOwner.current : isPrototypeOwner(saved.owner))) return;
      // The explicit game-return route keeps its existing conditional write.
      // An ordinary reopen or History selection only exposes the pending draft.
      const context = openSavedRound(saved, bridge, true);
      if (context && returning) await savePendingCase(() => !cancelled);
    })()
      .catch(() => setStatus('error'))
      .finally(() => {
        if (!cancelled) setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [prototype, bootAttempt]);
  useEffect(() => {
    const prior = previousStep.current;
    const current = round?.step;
    const wasReady = courseWasReady.current;
    previousStep.current = current;
    courseWasReady.current = ready;
    if (!ready) return;
    window.scrollTo(0, 0);
    // Don't steal focus on initial load or from a modal. Question-to-question
    // navigation within a stage remains the deck's responsibility.
    if (!wasReady || !current || prior === current || document.querySelector('dialog[open]')) return;
    const heading = courseContent.current?.querySelector<HTMLElement>('[data-course-heading]');
    if (!heading) return;
    heading.focus({ preventScroll: true });
    const bounds = heading.getBoundingClientRect();
    if (bounds.top < 0 || bounds.bottom > window.innerHeight) {
      heading.scrollIntoView({ block: 'center' });
    }
  }, [ready, round?.step]);
  if (screen.failed) return <ScreenFailed retry={screen.retry} />;
  if (!ready) return <PlayerLoading />;
  if (!round) {
    if (showCover) {
      return <Stage0Landing onPlay={() => setCoverDismissed(true)} />;
    }
    if (prototype) return <BackendEntry
      key={account?.id ?? 'guest'} user={account} rounds={historyRows} syncNote={syncNote} syncLabel={syncLabel} cloudChoices={cloudChoices}
      logoutState={logoutState}
      onRetryLogout={() => { const actor = pendingBackendLogout(); if (actor) void attemptLogout(actor); }}
      onGuestAfterMismatch={() => {
        if (!returnToBackendGuestAfterMismatch()) return;
        forgetActiveRound();
        location.replace(backendEntryUrl());
      }}
      logoutDraft={account && logoutDraft && isOwnedDraft(logoutDraft, ownerOf(account.id)) ? {
        onOpen: () => viewLogoutDraft(logoutDraft),
        onBackup: () => backupLogoutDraft(logoutDraft),
        onDiscard: () => discardAndLogout(logoutDraft),
        onCancel: () => setLogoutDraft(undefined),
      } : undefined}
      onResolveCloud={resolveCloud}
      onRetryAccount={accountIssue === 'unavailable' ? retryAccountCheck : undefined}
      note={status === 'error' ? 'เปิดแฟ้มไม่ได้ โปรดตรวจสิทธิ์เก็บข้อมูลของเบราว์เซอร์' : backendNote}
      onStart={(name, institution) => {
        if (!account) return;
        const next = start({ studentId: ownerOf(account.id), name: name || accountPlaceholder,
          ...(institution && { institution }) });
        openRound(next, false);
        void commit(next, { deferSync: true });
      }}
      onResume={saved => void resumeLatest(saved)}
      onRestore={restore}
      onLogout={requestLogout}
    />;
    const bridge = readGameReturn();
    // Isolated legacy / QA previews never award credit or a certificate.
    const requested = new URLSearchParams(location.search).get('stage');
    if (bridge && !bridge.roundId && requested) {
      const results = readResults(bridge.student.studentId, bridge.telemetry);
      if (requested === 'POSTTEST' && hasCompletedCase(results))
        return (
          <div>
            <h1>แบบทดสอบหลังเรียน · รอบเดิม</h1>
            <button onClick={home}>กลับหน้าหลัก</button>
          </div>
        );
      return (
        <Stage3ScenarioSelect
          studentId={bridge.student.studentId}
          results={results}
          onSelectScenario={(key) => location.assign('/game.html?case=' + key + '&from=web')}
        />
      );
    }
    return (
      <>
        {status === 'error' && (
          <p className="course-alert" role="alert">
            เปิดแฟ้มไม่ได้ โปรดตรวจสิทธิ์เก็บข้อมูลของเบราว์เซอร์
          </p>
        )}
        <Stage0Landing
          onStartGame={(profile) => {
            const next = start(profile);
            openRound(next, false);
            void commit(next);
          }}
        />
      </>
    );
  }
  const { step, telemetry: t } = round;
  const playerName = roundName(round, readName(round.owner), !!account);
  async function launch(key: string, retryStage?: number) {
    const context = writer.current;
    const current = live.current;
    if (!context || !current || context.returnDraft) return false;
    const stillSelected = () => writer.current === context && live.current?.id === current.id &&
      (!prototype || bootOwner.current === current.owner);
    setLaunchBlocked(false);
    if (readGameReturn()?.pendingResult) { setLaunchBlocked(true); return false; }
    try {
      const saved = await commit(current, { deferSync: !current.cloud?.dirty });
      if (!stillSelected() || context.stale) return false;
      // Another unfinished case may have returned while this round was saving.
      const handoff = prepareFreshGameReturn({ student: saved.telemetry.student, telemetry: saved.telemetry,
        roundId: saved.id, roundRevision: saved.writeRevision, gameStorageId: saved.gameStorageId, retryStage });
      if (handoff === 'pending') { setLaunchBlocked(true); return false; }
      if (handoff !== 'ready') throw Error();
      away.current = true;
      location.assign('/game.html?case=' + encodeURIComponent(key) + '&from=web' +
        (!requiresStrictAuth() && prototype && !saved.cloud?.forceLocal ? '&backend=1' : ''));
      return true;
    } catch (error) {
      away.current = false;
      if (stillSelected()) setStatus(error instanceof RoundConflict ? 'conflict' : 'error');
      return false;
    }
  }
  return (
    <div className="course-shell">
      <FloatingBits />
      <TrailBar
        step={step}
        student={playerName || t.student.name}
        cloudStatus={account ? round.cloud?.forceLocal ? 'เฉพาะในเครื่อง' : syncLabel : undefined}
        home={home}
        status={status}
      />
      {prototype && (round.cloud?.forceLocal || syncNote) &&
        <p className="course-alert" role="status">{round.cloud?.forceLocal ? 'กำลังใช้สำเนาในเครื่อง รอบนี้จะไม่ซิงก์' : syncNote}</p>}
      {launchBlocked && <p className="course-alert" role="alert">
        ยังเริ่มเคสนี้ในแท็บเดิมไม่ได้ กรุณาจัดการผลเคสที่ค้างหรือเปิดแท็บใหม่
      </p>}
      {status === 'pending' && (
        <section className="course-alert" aria-label="ผลเคสที่ยังไม่ได้บันทึก">
          <span>มีผลเคสค้างในแท็บนี้ ยังไม่ได้เพิ่มเข้าในรอบเรียน</span>
          <button type="button" onClick={() => void savePendingCase()}>บันทึกผลที่ค้าง</button>
          <button type="button" onClick={downloadCurrent}>สำรองผลเคส</button>
          <button type="button" onClick={() => void reloadLatest()}>ข้ามผลที่ค้าง</button>
          {reloadFailed && <span role="alert">เปิดรอบล่าสุดไม่ได้ ผลค้างยังอยู่ ลองอีกครั้งหรือสำรองข้อมูล</span>}
        </section>
      )}
      {status === 'error' && (
        <div className="course-alert" role="alert">
          ยังบันทึกไม่ได้ ตรวจพื้นที่ว่างและสิทธิ์เบราว์เซอร์
          <button onClick={() => writer.current?.returnDraft ? void savePendingCase() : void commit(round)}>ลองอีกครั้ง</button>
          <button onClick={downloadCurrent}>สำรองข้อมูล</button>
          {writer.current?.returnDraft && <button type="button" onClick={() => void reloadLatest()}>ข้ามผลที่ค้าง</button>}
          {reloadFailed && <span>เปิดรอบล่าสุดไม่ได้ ผลค้างยังอยู่</span>}
        </div>
      )}
      {status === 'conflict' && (
        <div className="course-alert" role="alert">
          <span>รอบนี้มีข้อมูลใหม่จากอีกแท็บ แท็บนี้จะไม่บันทึกทับ
          {writer.current?.returnDraft && ' · ผลจากเคสนี้ยังไม่ได้บันทึกในรอบเรียน'}</span>
          <button onClick={() => void reloadLatest()}>โหลดรอบล่าสุด</button>
          <button onClick={downloadCurrent}>สำรองข้อมูลแท็บนี้</button>
          {reloadFailed && <span>เปิดรอบล่าสุดไม่ได้ ลองอีกครั้งหรือสำรองข้อมูลก่อนออก</span>}
        </div>
      )}
      {status === 'backup-only' && (
        <section className="course-alert" aria-label="ผลเคสจากเซฟเก่า">
          <span>รอบต้นทางเปลี่ยนแล้ว จึงเพิ่มผลเคสนี้ลงรอบล่าสุดไม่ได้ ผลเคสเดิมยังอยู่ในแท็บนี้</span>
          <button type="button" onClick={downloadCurrent}>สำรองผลเคส</button>
          <button type="button" onClick={() => void reloadLatest()}>ข้ามผลที่ค้าง</button>
          {reloadFailed && <span role="alert">เปิดรอบล่าสุดไม่ได้ ผลค้างยังอยู่</span>}
        </section>
      )}
      {status === 'saved' && !autoResume && (
        <p className="course-alert" role="status">
          บันทึกรอบแล้ว แต่เปิดต่ออัตโนมัติไม่ได้ อย่าปิดแท็บนี้จนกว่าจะจบรอบ
        </p>
      )}
      <main key={step} data-course={step} ref={node => {
        courseContent.current = node;
        if (node) node.inert = Boolean(writer.current?.returnDraft);
      }}>
        {step === 'pre' && <Stage1PreTest round={round} patch={patch} finish={finish} busy={status !== 'saved'} />}
        {step === 'post' && <Stage14PostTest round={round} patch={patch} finish={finish} />}
        {step === 'lessons' && (
          <Stage2LearningHub
            selected={round.selectedLesson}
            reviewedLessons={round.reviewed}
            onChange={patch}
            onComplete={() => finish()}
          />
        )}
        {step === 'cases' && (
          <Stage3ScenarioSelect
            results={t.caseResults}
            studentId={runKey(round.gameStorageId ?? round.id)}
            onSelectScenario={launch}
            onSkip={skipCasesStep}
          />
        )}
        {(step === 'before' || step === 'after') && (
          <Confidence round={round} patch={patch} finish={finish} busy={status !== 'saved'} />
        )}
        {step === 'report' && (
          <div className="card-stage"><Guide happy text="ดูแลผู้ป่วยจบแล้วค่ะ ทบทวนแต่ละด่านได้เลย แล้วไปทำแบบทดสอบหลังเรียนต่อนะคะ" />
          <section className="course-sheet report-sheet">
            <StageReport results={t.caseResults ?? {}} round={round} playOptional={launch} />
            <div className="report-dock">
              <button className="primary-course" onClick={() => finish()}>
                ไปแบบทดสอบหลังเรียน<ArrowRight size={19} aria-hidden="true" />
              </button>
            </div>
          </section></div>
        )}
        {step === 'survey' && <Stage16Survey round={round} patch={patch} finish={finish} busy={status !== 'saved'} />}
        {step === 'results' && (
          <Stage15Results round={round} retry={launch} playOptional={launch}>
            <div className="end-actions">
              <CertificateModal
                round={round}
                name={playerName}
                saved={status === 'saved'}
                issue={async (date, name) => {
                  const current = live.current;
                  if (!current || current.id !== round.id || status !== 'saved' || !eligible(current))
                    throw new Error('Certificate requirements not met');
                  const dates = current.telemetry.certificateDates ?? [];
                  if (current.owner.startsWith('cardiosim-account:')) {
                    const certificate = await issueAccountCertificate(current, name);
                    if (live.current?.id !== current.id || live.current.owner !== current.owner) throw new Error('Round changed');
                    await commit(update(live.current, { certificate }));
                    return;
                  }
                  await commit(update(current, { telemetry: {
                    student: { ...current.telemetry.student, name },
                    certificateDates: dates.includes(date) ? dates : [...dates, date],
                  } }));
                  saveName(current.owner, name);
                }}
              />
            </div>
          </Stage15Results>
        )}
      </main>
    </div>
  );
}
