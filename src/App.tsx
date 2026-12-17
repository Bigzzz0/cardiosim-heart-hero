import './course/feedback';
import './course/motion.css';
import { Research } from './course/Research';
import { CertificateModal } from './components/common/CertificateModal';
import { Stage15Results } from './components/stages/Stage15Results';
import { Stage16Survey } from './components/stages/Stage16Survey';
import { StageReport } from './course/StageReport';
import React, { useState, useRef, useEffect } from 'react';
import { Stage0Landing } from './components/stages/Stage0Landing';
import { Stage2LearningHub } from './components/stages/Stage2LearningHub';
import { Stage3ScenarioSelect } from './components/stages/Stage3ScenarioSelect';
import { Stage1PreTest } from './components/stages/Stage1PreTest';
import { Stage14PostTest } from './components/stages/Stage14PostTest';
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
  RoundConflict,
  roundVersion,
  runKey,
  saveCaseReturn,
  saveRound,
  start,
  update,
  type CourseSession,
  type SessionPatch,
} from './course/session';
import { Confidence } from './course/Confidence';
import { TrailBar } from './course/TrailBar';
import { clearGameReturn, readGameReturn, writeGameReturn, type CardioGameReturn } from './types/cardioGameBridge';
import { hasCompletedCase, readResults } from './types/courseProgress';
import './course/course.css';

export function App() {
  if (new URLSearchParams(location.search).get('research') === '1') return <Research />;
  return <Course />;
}
type PendingHandoff = CardioGameReturn & { pendingResult: NonNullable<CardioGameReturn['pendingResult']> };

function samePendingHandoff(current: CardioGameReturn | null, expected: PendingHandoff) {
  const draft = current?.pendingResult;
  if (!current || !draft) return false;
  return current.roundId === expected.roundId && current.student.studentId === expected.student.studentId
    && current.roundRevision === expected.roundRevision && current.retryStage === expected.retryStage
    && draft.completionId === expected.pendingResult.completionId && draft.result.caseId === expected.pendingResult.result.caseId
    && draft.result.completedAt === expected.pendingResult.result.completedAt;
}

type RoundWriter = {
  id: string;
  expected: number | null;
  stale: boolean;
  returnDraft?: PendingHandoff;
};

function Course() {
  const [round, show] = useState<CourseSession>();
  const courseContent = useRef<HTMLElement | null>(null);
  const previousStep = useRef<CourseSession['step']>();
  const courseWasReady = useRef(false);
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState<'saving' | 'saved' | 'error' | 'conflict' | 'pending'>('saved');
  const [autoResume, setAutoResume] = useState(true);
  const live = useRef<CourseSession>();
  const revision = useRef(0);
  const writer = useRef<RoundWriter>();
  const [reloadFailed, setReloadFailed] = useState(false);
  const clock = useRef(Date.now());
  const away = useRef(false);
  const savingPending = useRef(false);
  useEffect(() => {
    const visibility = () => {
      if (document.hidden) {
        if (!away.current && !writer.current?.returnDraft && live.current && live.current.step !== 'results') void commit(live.current);
      } else clock.current = Date.now();
    };
    document.addEventListener('visibilitychange', visibility);
    return () => document.removeEventListener('visibilitychange', visibility);
  }, []);
  const queued = useRef(Promise.resolve());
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
    show(next);
    setReloadFailed(false);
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
      setStatus('pending');
      return context;
    }
    if (!clearUnusedHandoff) return;
    const liveBridge = readGameReturn();
    if (liveBridge?.roundId === saved.id && liveBridge.student.studentId === saved.owner && !liveBridge.pendingResult)
      clearGameReturn();
  }
  async function savePendingCase(isActive = () => true) {
    const context = writer.current;
    const pending = context?.returnDraft;
    const current = live.current;
    if (!context || !pending || !current || savingPending.current) return;
    savingPending.current = true;
    setStatus('saving');
    try {
      if (!samePendingHandoff(readGameReturn(), pending)) throw new Error('Changed result handoff');
      const saved = await loadRound(current.id);
      if (!saved || saved.owner !== current.owner) throw new Error('Missing round');
      const persisted = await saveCaseReturn(saved, pending.pendingResult, pending.roundRevision ?? 0, pending.retryStage);
      if (!isActive() || writer.current !== context) return;
      if (samePendingHandoff(readGameReturn(), pending)) clearGameReturn();
      openRound(courseView(persisted));
    } catch (error) {
      if (isActive() && writer.current === context) setStatus(error instanceof RoundConflict ? 'conflict' : 'error');
    } finally {
      savingPending.current = false;
    }
  }
  function commit(next: CourseSession) {
    const token = ++revision.current;
    const active = writer.current;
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
      const saved = await saveRound(next, active.expected);
      active.expected = roundVersion(saved);
      if (revision.current === token) {
        remember(saved.id);
        setStatus('saved');
      }
      return saved;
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
    if (live.current?.step === round?.step && live.current) void commit(update(live.current, changes));
  }
  function finish(changes: SessionPatch['telemetry'] = {}) {
    if (writer.current?.returnDraft) return;
    if (live.current && live.current.step === round?.step) void commit(advance(live.current, changes));
  }
  function home() {
    ++revision.current;
    const forgotten = forgetActiveRound();
    const handoff = readGameReturn();
    // Going Home from an unrelated round must not discard another round's draft.
    const clearedReturn = !handoff || !!handoff.pendingResult || clearGameReturn();
    live.current = undefined;
    writer.current = undefined;
    show(undefined);
    // If storage refused to forget, do not reopen the old round on refresh.
    history.replaceState(forgotten && clearedReturn ? null : { skipCourseResume: true }, '', '/');
  }
  useEffect(() => {
    let cancelled = false;
    (async () => {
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
      if (cancelled || !saved) return;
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
  }, []);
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
  if (!ready) return <div className="course-loading">กำลังเปิดแฟ้ม…</div>;
  if (!round) {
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
          onResume={(s) => openSavedRound(s,readGameReturn())}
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
  async function launch(key: string, retryStage?: number) {
    if (writer.current?.returnDraft) return false;
    try {
      const saved = await commit(live.current!);
      if (!writeGameReturn({ student: saved.telemetry.student, telemetry: saved.telemetry,
        roundId: saved.id, roundRevision: saved.writeRevision, retryStage }))
        throw Error();
      away.current = true;
      location.assign('/game.html?case=' + encodeURIComponent(key) + '&from=web');
      return true;
    } catch (error) {
      away.current = false;
      setStatus(error instanceof RoundConflict ? 'conflict' : 'error');
      return false;
    }
  }
  return (
    <div className="course-shell">
      <TrailBar
        step={step}
        student={t.student.name}
        home={home}
        status={status}
      />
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
      {status === 'saved' && !autoResume && (
        <p className="course-alert" role="status">
          บันทึกรอบแล้ว แต่เปิดต่ออัตโนมัติไม่ได้ เลือก “เล่นต่อ · ประวัติ” จากหน้าหลัก แล้วกรอกรหัสเดิม
        </p>
      )}
      <main key={step} data-course={step} ref={node => {
        courseContent.current = node;
        if (node) node.inert = Boolean(writer.current?.returnDraft);
      }}>
        {step === 'pre' && <Stage1PreTest round={round} patch={patch} finish={finish} />}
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
            studentId={runKey(round.id)}
            onSelectScenario={launch}
          />
        )}
        {(step === 'before' || step === 'after') && (
          <Confidence round={round} patch={patch} finish={finish} />
        )}
        {step === 'report' && (
          <section className="course-sheet report-sheet">
            <StageReport results={t.caseResults ?? {}} playOptional={launch} />
            <button className="primary-course" onClick={() => finish()}>
              ไปแบบทดสอบหลังเรียน
            </button>
          </section>
        )}
        {step === 'survey' && <Stage16Survey round={round} patch={patch} finish={finish} />}
        {step === 'results' && (
          <Stage15Results round={round} retry={launch} playOptional={launch}>
            <div className="end-actions">
              <CertificateModal
                round={round}
                saved={status === 'saved'}
                issue={(date) =>
                  commit(
                    update(round, { telemetry: { certificateDates: [...(t.certificateDates ?? []), date] } }),
                  ).then(() => {})
                }
              />
            </div>
          </Stage15Results>
        )}
      </main>
    </div>
  );
}
