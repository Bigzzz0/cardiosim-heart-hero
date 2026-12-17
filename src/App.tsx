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
  forgetActiveRound,
  loadRound,
  nextStep,
  readActiveRoundId,
  rememberActiveRound,
  runKey,
  saveRound,
  start,
  update,
  type CourseSession,
  type SessionPatch,
} from './course/session';
import { Confidence } from './course/Confidence';
import { TrailBar } from './course/TrailBar';
import { clearGameReturn, readGameReturn, writeGameReturn } from './types/cardioGameBridge';
import { hasCompletedCase, readResults } from './types/courseProgress';
import './course/course.css';

export function App() {
  if (new URLSearchParams(location.search).get('research') === '1') return <Research />;
  return <Course />;
}
function Course() {
  const [round, show] = useState<CourseSession>();
  const [motionKey, redraw] = useState(0);
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState<'saving' | 'saved' | 'error'>('saved');
  const [autoResume, setAutoResume] = useState(true);
  const live = useRef<CourseSession>();
  const revision = useRef(0);
  const clock = useRef(Date.now());
  const away = useRef(false);
  useEffect(() => {
    const visibility = () => {
      if (document.hidden) {
        if (!away.current && live.current && live.current.step !== 'results') void commit(live.current);
      } else clock.current = Date.now();
    };
    document.addEventListener('visibilitychange', visibility);
    return () => document.removeEventListener('visibilitychange', visibility);
  }, []);
  const queued = useRef(Promise.resolve());
  function commit(next: CourseSession) {
    const token = ++revision.current;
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
    setStatus('saving');
    const write = queued.current.then(async () => {
      await saveRound(next);
      if (revision.current === token) {
        const remembered = rememberActiveRound(next.id);
        setAutoResume(remembered);
        if (remembered && history.state?.skipCourseResume) history.replaceState(null, '', location.href);
        setStatus('saved');
      }
    });
    queued.current = write.catch(() => {
      if (revision.current === token) setStatus('error');
    });
    return write;
  }
  function patch(changes: SessionPatch) {
    if (live.current?.step === round?.step && live.current) void commit(update(live.current, changes));
  }
  function finish(changes: SessionPatch['telemetry'] = {}) {
    if (live.current && live.current.step === round?.step) void commit(advance(live.current, changes));
  }
  function home() {
    ++revision.current;
    const forgotten = forgetActiveRound();
    const clearedReturn = clearGameReturn();
    live.current = undefined;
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
      if (!cancelled && saved) {
        if (bridge?.roundId === saved.id && bridge.student.studentId === saved.owner) {
          const results = readResults(runKey(saved.id), bridge.telemetry);
          saved.telemetry.caseResults = { ...saved.telemetry.caseResults, ...results };
          saved.step = nextStep(saved);
        }
        // Older rounds could be waiting here even after completing one case.
        if (saved.step === 'cases' && hasCompletedCase(saved.telemetry.caseResults ?? {})) saved.step = nextStep(saved);
        await commit(saved);
        clearGameReturn();
      }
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
    // Entering a course stage resets the page; the question deck manages its own focus and scroll.
    window.scrollTo(0, 0);
  }, [round?.step]);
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
          onResume={(s) => {
            const step = s.step === 'cases' && hasCompletedCase(s.telemetry.caseResults ?? {}) ? nextStep(s) : s.step;
            void commit(step === s.step ? s : update(s, { step }));
          }}
          onStartGame={(profile) => {
            void commit(start(profile));
          }}
        />
      </>
    );
  }
  const { step, telemetry: t } = round;
  async function launch(key: string, retryStage?: number) {
    try {
      await commit(round!);
      if (!writeGameReturn({ student: t.student, telemetry: t, roundId: round!.id, retryStage }))
        throw Error();
      away.current = true;
      location.assign('/game.html?case=' + encodeURIComponent(key) + '&from=web');
      return true;
    } catch {
      away.current = false;
      setStatus('error');
      return false;
    }
  }
  return (
    <div className="course-shell">
      <TrailBar
        redraw={() => redraw((n) => n + 1)}
        step={step}
        student={t.student.name}
        home={home}
        status={status}
      />
      {status === 'error' && (
        <div className="course-alert" role="alert">
          ยังบันทึกไม่ได้ ตรวจพื้นที่ว่างและสิทธิ์เบราว์เซอร์
          <button onClick={() => void commit(round)}>ลองอีกครั้ง</button>
          <button onClick={() => backup(round)}>สำรองข้อมูล</button>
        </div>
      )}
      {status !== 'error' && !autoResume && (
        <p className="course-alert" role="status">
          บันทึกรอบแล้ว แต่เปิดต่ออัตโนมัติไม่ได้ เลือก “เล่นต่อ · ประวัติ” จากหน้าหลัก แล้วกรอกรหัสเดิม
        </p>
      )}
      <main key={step + motionKey} data-course={step}>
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
                  )
                }
              />
            </div>
          </Stage15Results>
        )}
      </main>
    </div>
  );
}
