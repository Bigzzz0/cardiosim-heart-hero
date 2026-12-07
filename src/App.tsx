import React, { useState, useEffect, useRef, useCallback } from 'react';
import { GameStage, StudentProfile, GameTelemetry } from './types/game';
import { Header, CloudSyncStatus } from './components/common/Header';
import { AdminExportModal } from './components/common/AdminExportModal';
import { PatientVitalsRibbon } from './components/common/PatientVitalsRibbon';
import { FloatingEHRDrawer } from './components/common/FloatingEHRDrawer';
import { FloatingClinicalDock } from './components/common/FloatingClinicalDock';
import { Stage0Landing } from './components/stages/Stage0Landing';
import { Stage1PreTest } from './components/stages/Stage1PreTest';
import { Stage2LearningHub } from './components/stages/Stage2LearningHub';
import { Stage3ScenarioSelect } from './components/stages/Stage3ScenarioSelect';
import { Stage4MissionBrief } from './components/stages/Stage4MissionBrief';
import { Stage5Handover } from './components/stages/Stage5Handover';
import { Stage6Assessment } from './components/stages/Stage6Assessment';
import { Stage7Prioritization } from './components/stages/Stage7Prioritization';
import { Stage8Rationale } from './components/stages/Stage8Rationale';
import { Stage9ActionABC } from './components/stages/Stage9ActionABC';
import { Stage10Medication } from './components/stages/Stage10Medication';
import { Stage11IORecord } from './components/stages/Stage11IORecord';
import { Stage12CrisisEvent } from './components/stages/Stage12CrisisEvent';
import { Stage13Debrief } from './components/stages/Stage13Debrief';
import { Stage14PostTest } from './components/stages/Stage14PostTest';
import { Stage15Results } from './components/stages/Stage15Results';
import { Stage16Survey } from './components/stages/Stage16Survey';
import { calculateHakeGain } from './services/researchExporter';
import { readGameReturn, writeGameReturn } from './types/cardioGameBridge';
import { isSupabaseConfigured } from './services/supabaseClient';
import {
  AuthProfileRecord,
  getCurrentSession,
  profileRecordToStudent,
  ProfileUpdateInput,
  saveUserProfile,
  signInWithGoogle,
  signOutGoogle,
  subscribeAuthChanges,
  validateSessionAndLoadProfile,
} from './services/authService';
import {
  canonicalCaseId,
  CaseProgressRecord,
  CaseProgressStatus,
  loadUserCloudBundle,
  saveLearningState,
  upsertCasePostgameTelemetry,
} from './services/cloudPersistenceService';

const STAGE_LABEL_TH: Partial<Record<GameStage, string>> = {
  PRETEST: 'แบบทดสอบก่อนเรียน (Pre-Test)',
  LEARNING_HUB: 'คลังใบความรู้ 6 หัวข้อ',
  SCENARIO_SELECT: 'หน้าเลือกสถานการณ์ผู้ป่วย',
  POSTTEST: 'แบบทดสอบหลังเรียน (Post-Test)',
  RESULTS_DASHBOARD: 'หน้าสรุปผลการเรียนรู้',
  SURVEY: 'แบบประเมินความพึงพอใจ',
};

function createEmptyTelemetry(profile: StudentProfile): GameTelemetry {
  return {
    student: profile,
    preTestScore: 0,
    preTestAnswers: {},
    postTestScore: 0,
    postTestAnswers: {},
    learningGain: 0,
    discoveredHotspots: [],
    prioritizationErrors: 0,
    medicationErrors: 0,
    ioErrors: 0,
    crisisResponseTimeSeconds: 0,
    totalTimeSeconds: 0,
    surveyScores: {},
    feedbackText: '',
  };
}

export const App: React.FC = () => {
  const cloudAuthEnabled = isSupabaseConfigured();

  const getInitialStage = (): GameStage => {
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const stageParam = urlParams.get('stage') as GameStage;
      if (stageParam) return stageParam;
    } catch {
      // ignore
    }
    return 'LANDING';
  };

  const hasExplicitStageParam = (() => {
    try {
      return Boolean(new URLSearchParams(window.location.search).get('stage'));
    } catch {
      return false;
    }
  })();

  const [currentStage, setCurrentStage] = useState<GameStage>(getInitialStage);

  // Each new screen starts at its heading, including after a long quiz on mobile.
  useEffect(() => { window.scrollTo(0, 0); }, [currentStage]);

  // Student Profile
  const [student, setStudent] = useState<StudentProfile>(() => {
    const gameReturn = readGameReturn();
    if (gameReturn?.student) return gameReturn.student;
    try {
      const urlParams = new URLSearchParams(window.location.search);
      if (urlParams.get('stage')) {
        return {
          studentId: '66010204',
          name: 'พว. ณัฐชา พงษ์ไพศาล',
          institution: 'คณะพยาบาลศาสตร์ มหาวิทยาลัยขอนแก่น',
        };
      }
    } catch {
      // ignore
    }
    return {
      studentId: '',
      name: '',
      institution: '',
    };
  });

  // Cloud Auth & Persistence state
  const [authLoading, setAuthLoading] = useState(cloudAuthEnabled);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authProfile, setAuthProfile] = useState<AuthProfileRecord | null>(null);
  const [cloudSyncStatus, setCloudSyncStatus] = useState<CloudSyncStatus>('idle');
  const [learningTopicsRead, setLearningTopicsRead] = useState<number[]>([]);
  const [activeCaseId, setActiveCaseId] = useState<string | null>(() => {
    const returnedCase = readGameReturn()?.telemetry?.gameResult?.caseId;
    return returnedCase ? canonicalCaseId(returnedCase) : null;
  });
  const [cloudCases, setCloudCases] = useState<Record<string, CaseProgressRecord>>({});
  const [savedCloudStage, setSavedCloudStage] = useState<GameStage | null>(null);
  const [showAdminExport, setShowAdminExport] = useState(false);

  // User rankings & errors from stages
  const [prioritizationRanking, setPrioritizationRanking] = useState<string[]>([]);
  const [prioritizationErrors, setPrioritizationErrors] = useState(0);

  const [telemetry, setTelemetry] = useState<GameTelemetry>(() => {
    const gameReturn = readGameReturn();
    const returned = gameReturn?.telemetry;
    let fallbackGameResult = returned?.gameResult;
    if (!fallbackGameResult) {
      try {
        const raw = sessionStorage.getItem('cardiosim.game.result.v1');
        if (raw) fallbackGameResult = JSON.parse(raw);
      } catch {
        // ignore storage errors
      }
    }

    if (returned) {
      return {
        ...createEmptyTelemetry(gameReturn?.student || student),
        ...returned,
        student: gameReturn?.student || returned.student || student,
        gameResult: fallbackGameResult,
      };
    }

    try {
      const urlParams = new URLSearchParams(window.location.search);
      if (urlParams.get('stage')) {
        return {
          ...createEmptyTelemetry({
            studentId: '66010204',
            name: 'พว. ณัฐชา พงษ์ไพศาล',
            institution: 'คณะพยาบาลศาสตร์ มหาวิทยาลัยขอนแก่น',
          }),
          gameResult: fallbackGameResult,
        };
      }
    } catch {
      // ignore
    }

    return createEmptyTelemetry(student);
  });

  const telemetryRef = useRef(telemetry);
  telemetryRef.current = telemetry;
  const draftTimerRef = useRef<number | null>(null);

  const syncCloudLearning = useCallback(
    async (
      userId: string | undefined,
      patch: Parameters<typeof saveLearningState>[1],
    ) => {
      if (!cloudAuthEnabled || !userId) return;
      setCloudSyncStatus('saving');
      const ok = await saveLearningState(userId, patch);
      setCloudSyncStatus(ok ? 'saved' : 'error');
    },
    [cloudAuthEnabled],
  );

  const syncCloudCasePostgame = useCallback(
    async (
      userId: string | undefined,
      caseId: string | null | undefined,
      nextTelemetry: GameTelemetry,
    ) => {
      if (!cloudAuthEnabled || !userId) return;
      const targetCase = canonicalCaseId(caseId || nextTelemetry.gameResult?.caseId || 'case-01');
      setCloudSyncStatus('saving');
      const ok = await upsertCasePostgameTelemetry(userId, targetCase, nextTelemetry);
      setCloudSyncStatus(ok ? 'saved' : 'error');
    },
    [cloudAuthEnabled],
  );

  // Hydrate Supabase session & cloud progress on mount / auth change
  useEffect(() => {
    if (!cloudAuthEnabled) return;
    let active = true;

    const hydrateFromSession = async (session: Awaited<ReturnType<typeof getCurrentSession>>) => {
      setAuthLoading(true);
      const { profile, rejectedReason } = await validateSessionAndLoadProfile(session);
      if (!active) return;

      if (rejectedReason) {
        setAuthError(rejectedReason);
        setAuthProfile(null);
        setAuthLoading(false);
        return;
      }

      setAuthError(null);
      setAuthProfile(profile);

      if (!profile) {
        setAuthLoading(false);
        return;
      }

      const nextStudent = profileRecordToStudent(profile);
      setStudent(nextStudent);

      const bundle = await loadUserCloudBundle(profile.id);
      if (!active) return;

      setCloudCases(bundle.cases);
      const ls = bundle.learningState;
      const preferredCase =
        canonicalCaseId(
          telemetryRef.current.gameResult?.caseId || ls?.activeCaseId || '',
        );
      const matchedCaseRecord =
        bundle.cases[preferredCase] ||
        (ls?.activeCaseId ? bundle.cases[ls.activeCaseId] : undefined);

      if (ls) {
        setLearningTopicsRead(ls.learningTopicsRead);
        if (ls.activeCaseId) setActiveCaseId(ls.activeCaseId);
        if (ls.currentStage && ls.currentStage !== 'LANDING') {
          setSavedCloudStage(ls.currentStage);
        }
      }

      setTelemetry((prev) => ({
        ...prev,
        student: nextStudent,
        preTestScore: ls ? ls.preTestScore : prev.preTestScore,
        preTestAnswers:
          ls && Object.keys(ls.preTestAnswers).length > 0
            ? ls.preTestAnswers
            : prev.preTestAnswers,
        totalTimeSeconds: Math.max(prev.totalTimeSeconds, ls?.totalTimeSeconds ?? 0),
        gameResult: prev.gameResult ?? matchedCaseRecord?.gameResultJson ?? undefined,
        postTestScore:
          prev.postTestScore || matchedCaseRecord?.postTestScore || 0,
        postTestAnswers:
          Object.keys(prev.postTestAnswers).length > 0
            ? prev.postTestAnswers
            : matchedCaseRecord?.postTestAnswers ?? {},
        learningGain: prev.learningGain || matchedCaseRecord?.learningGain || 0,
        surveyScores:
          Object.keys(prev.surveyScores).length > 0
            ? prev.surveyScores
            : matchedCaseRecord?.surveyScores ?? {},
        feedbackText: prev.feedbackText || matchedCaseRecord?.feedbackText || '',
        completedAt: prev.completedAt || matchedCaseRecord?.completedAt || undefined,
      }));

      setCloudSyncStatus('saved');
      setAuthLoading(false);
    };

    void getCurrentSession().then((session) => {
      if (active) void hydrateFromSession(session);
    });

    const unsubscribe = subscribeAuthChanges((_event, session) => {
      if (active) void hydrateFromSession(session);
    });

    return () => {
      active = false;
      unsubscribe();
      if (draftTimerRef.current !== null) window.clearTimeout(draftTimerRef.current);
    };
  }, [cloudAuthEnabled]);

  useEffect(() => {
    (window as any).__setStage = (stage: GameStage) => {
      setCurrentStage(stage);
      const url = new URL(window.location.href);
      url.searchParams.set('stage', stage);
      window.history.replaceState({}, '', url.toString());
    };
  }, []);

  // Timer tracking
  useEffect(() => {
    const timer = setInterval(() => {
      setTelemetry(prev => ({
        ...prev,
        totalTimeSeconds: prev.totalTimeSeconds + 1
      }));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const getProgressPercentage = (stage: GameStage): number => {
    switch (stage) {
      case 'LANDING': return 0;
      case 'PRETEST': return 5;
      case 'LEARNING_HUB': return 10;
      case 'SCENARIO_SELECT': return 10;
      case 'MISSION_BRIEF': return 10;
      case 'STAGE1_HANDOVER': return 10;
      case 'STAGE2_ASSESSMENT': return 20;
      case 'STAGE3_PRIORITIZATION': return 25;
      case 'STAGE4_RATIONALE': return 25;
      case 'STAGE5_ABC_ACTION': return 30;
      case 'STAGE6_MEDICATION': return 40;
      case 'STAGE7_IO_RECORD': return 50;
      case 'STAGE8_CRISIS_EVENT': return 85;
      case 'STAGE9_DEBRIEF': return 90;
      case 'POSTTEST': return 95;
      case 'RESULTS_DASHBOARD': return 100;
      case 'SURVEY': return 100;
      default: return 0;
    }
  };

  // Auth Handlers
  const handleGoogleSignIn = async () => {
    setAuthError(null);
    const { error } = await signInWithGoogle();
    if (error) setAuthError(error);
  };

  const handleSaveCloudProfile = async (input: ProfileUpdateInput): Promise<boolean> => {
    if (!authProfile) return false;
    setAuthError(null);
    const { profile, error } = await saveUserProfile(
      authProfile.id,
      authProfile.email,
      input,
      authProfile.avatarUrl,
    );
    if (error || !profile) {
      setAuthError(error ?? 'ไม่สามารถบันทึกข้อมูลผู้เรียนได้');
      return false;
    }

    setAuthProfile(profile);
    const nextStudent = profileRecordToStudent(profile);
    setStudent(nextStudent);
    setTelemetry((prev) => ({ ...prev, student: nextStudent }));

    const nextStage = savedCloudStage && savedCloudStage !== 'LANDING' ? savedCloudStage : 'PRETEST';
    setCurrentStage(nextStage);
    void syncCloudLearning(profile.id, { currentStage: nextStage });
    return true;
  };

  const handleContinueCloudSession = () => {
    if (!authProfile) return;
    const nextStudent = profileRecordToStudent(authProfile);
    setStudent(nextStudent);
    setTelemetry((prev) => ({ ...prev, student: nextStudent }));
    const nextStage =
      savedCloudStage && savedCloudStage !== 'LANDING' ? savedCloudStage : 'PRETEST';
    setCurrentStage(nextStage);
  };

  const handleSignOut = async () => {
    await signOutGoogle();
    setAuthProfile(null);
    setCloudCases({});
    setSavedCloudStage(null);
    setLearningTopicsRead([]);
    setActiveCaseId(null);
    setCloudSyncStatus('idle');
    setShowAdminExport(false);
    setStudent({ studentId: '', name: '', institution: '' });
    setTelemetry(createEmptyTelemetry({ studentId: '', name: '', institution: '' }));
    try {
      sessionStorage.removeItem('cardiosim.game.result.v1');
    } catch {
      // ignore
    }
    setCurrentStage('LANDING');
  };

  // Stage Handlers
  const handleStartGame = (profile: StudentProfile) => {
    setStudent(profile);
    setTelemetry(createEmptyTelemetry(profile));
    setCurrentStage('PRETEST');
  };

  const handlePreTestDraftChange = (answers: Record<number, string>) => {
    setTelemetry((prev) => ({ ...prev, preTestAnswers: answers }));
    if (!authProfile?.id) return;
    if (draftTimerRef.current !== null) window.clearTimeout(draftTimerRef.current);
    draftTimerRef.current = window.setTimeout(() => {
      draftTimerRef.current = null;
      void syncCloudLearning(authProfile.id, {
        currentStage: 'PRETEST',
        preTestAnswers: answers,
        totalTimeSeconds: telemetryRef.current.totalTimeSeconds,
      });
    }, 1500);
  };

  const handleCompletePreTest = (score: number, answers: Record<number, string>) => {
    if (draftTimerRef.current !== null) {
      window.clearTimeout(draftTimerRef.current);
      draftTimerRef.current = null;
    }
    setTelemetry(prev => ({
      ...prev,
      preTestScore: score,
      preTestAnswers: answers
    }));
    setSavedCloudStage('LEARNING_HUB');
    setCurrentStage('LEARNING_HUB');
    void syncCloudLearning(authProfile?.id, {
      currentStage: 'LEARNING_HUB',
      preTestScore: score,
      preTestAnswers: answers,
      preTestCompletedAt: new Date().toISOString(),
      totalTimeSeconds: telemetryRef.current.totalTimeSeconds,
    });
  };

  const handleLearningTopicsChange = (reviewedIds: number[]) => {
    setLearningTopicsRead(reviewedIds);
    void syncCloudLearning(authProfile?.id, {
      currentStage: 'LEARNING_HUB',
      learningTopicsRead: reviewedIds,
      totalTimeSeconds: telemetryRef.current.totalTimeSeconds,
    });
  };

  const handleCompleteLearningHub = () => {
    setSavedCloudStage('SCENARIO_SELECT');
    setCurrentStage('SCENARIO_SELECT');
    void syncCloudLearning(authProfile?.id, {
      currentStage: 'SCENARIO_SELECT',
      learningTopicsRead,
      totalTimeSeconds: telemetryRef.current.totalTimeSeconds,
    });
  };

  const handleSelectScenario = (scenarioId: string) => {
    const canonical = canonicalCaseId(scenarioId);
    setActiveCaseId(canonical);
    writeGameReturn({ student, telemetry: { ...telemetry, gameResult: undefined } });
    try { sessionStorage.removeItem('cardiosim.game.result.v1'); } catch { /* Game launch still works without session storage. */ }

    const targetUrl = `/game.html?case=${encodeURIComponent(scenarioId)}&from=web`;
    if (authProfile?.id) {
      void Promise.race([
        syncCloudLearning(authProfile.id, {
          currentStage: 'SCENARIO_SELECT',
          activeCaseId: canonical,
          totalTimeSeconds: telemetryRef.current.totalTimeSeconds,
        }),
        new Promise((resolve) => window.setTimeout(resolve, 1000)),
      ]).finally(() => {
        window.location.assign(targetUrl);
      });
      return;
    }
    window.location.assign(targetUrl);
  };

  const handleAcceptMission = () => {
    setCurrentStage('STAGE1_HANDOVER');
  };

  const handleCompleteHandover = () => {
    setCurrentStage('STAGE2_ASSESSMENT');
  };

  const handleCompleteAssessment = (discoveredHotspots: string[]) => {
    setTelemetry(prev => ({
      ...prev,
      discoveredHotspots
    }));
    setCurrentStage('STAGE3_PRIORITIZATION');
  };

  const handleCompletePrioritization = (userRanking: string[], errorCount: number) => {
    setPrioritizationRanking(userRanking);
    setPrioritizationErrors(errorCount);
    setTelemetry(prev => ({
      ...prev,
      prioritizationErrors: errorCount
    }));
    setCurrentStage('STAGE4_RATIONALE');
  };

  const handleCompleteRationale = () => {
    setCurrentStage('STAGE5_ABC_ACTION');
  };

  const handleCompleteActionABC = () => {
    setCurrentStage('STAGE6_MEDICATION');
  };

  const handleCompleteMedication = () => {
    setCurrentStage('STAGE7_IO_RECORD');
  };

  const handleCompleteIORecord = (ioErrors: number) => {
    setTelemetry(prev => ({
      ...prev,
      ioErrors
    }));
    setCurrentStage('STAGE8_CRISIS_EVENT');
  };

  const handleCompleteCrisisEvent = () => {
    setCurrentStage('STAGE9_DEBRIEF');
  };

  const handleCompleteDebrief = () => {
    setCurrentStage('POSTTEST');
  };

  const handlePostTestDraftChange = (answers: Record<number, string>) => {
    setTelemetry((prev) => ({ ...prev, postTestAnswers: answers }));
  };

  const handleCompletePostTest = (score: number, answers: Record<number, string>) => {
    const gain = calculateHakeGain(telemetry.preTestScore, score);
    const completedAt = new Date().toISOString();
    const nextTelemetry: GameTelemetry = {
      ...telemetryRef.current,
      postTestScore: score,
      postTestAnswers: answers,
      learningGain: gain,
      completedAt,
    };
    setTelemetry(nextTelemetry);
    setSavedCloudStage('RESULTS_DASHBOARD');
    setCurrentStage('RESULTS_DASHBOARD');

    const caseId = canonicalCaseId(activeCaseId || nextTelemetry.gameResult?.caseId || 'case-01');
    void syncCloudLearning(authProfile?.id, {
      currentStage: 'RESULTS_DASHBOARD',
      activeCaseId: caseId,
      totalTimeSeconds: nextTelemetry.totalTimeSeconds,
    });
    void syncCloudCasePostgame(authProfile?.id, caseId, nextTelemetry);
  };

  const handleProceedToSurvey = () => {
    setSavedCloudStage('SURVEY');
    setCurrentStage('SURVEY');
    void syncCloudLearning(authProfile?.id, {
      currentStage: 'SURVEY',
      totalTimeSeconds: telemetryRef.current.totalTimeSeconds,
    });
  };

  const handleSurveyDraftChange = (
    surveyScores: Record<string, number>,
    feedbackText: string,
  ) => {
    setTelemetry((prev) => ({ ...prev, surveyScores, feedbackText }));
  };

  const handleSubmitSurvey = async (updatedTelemetry: GameTelemetry) => {
    setTelemetry(updatedTelemetry);
    const caseId = canonicalCaseId(activeCaseId || updatedTelemetry.gameResult?.caseId || 'case-01');
    await syncCloudCasePostgame(authProfile?.id, caseId, updatedTelemetry);
    await syncCloudLearning(authProfile?.id, {
      currentStage: 'SURVEY',
      activeCaseId: caseId,
      totalTimeSeconds: updatedTelemetry.totalTimeSeconds,
    });
  };

  const handleRestart = () => {
    if (authProfile) {
      // Keep authenticated student session intact; return to Landing or Scenario Select cleanly
      setCurrentStage('LANDING');
      return;
    }
    setTelemetry(createEmptyTelemetry({ studentId: '', name: '', institution: '' }));
    setStudent({ studentId: '', name: '', institution: '' });
    try {
      sessionStorage.removeItem('cardiosim.game.result.v1');
    } catch {
      // ignore
    }
    setCurrentStage('LANDING');
  };

  const cloudProgressMap: Record<string, CaseProgressStatus> = {};
  for (const [cid, record] of Object.entries(cloudCases)) {
    cloudProgressMap[cid] = record.status === 'completed' ? 'cleared' : 'in_progress';
  }

  const savedStageLabel =
    savedCloudStage && savedCloudStage !== 'LANDING'
      ? STAGE_LABEL_TH[savedCloudStage] ?? savedCloudStage
      : null;

  const isLanding = currentStage === 'LANDING';

  const isClinicalStage = [
    'STAGE1_HANDOVER',
    'STAGE2_ASSESSMENT',
    'STAGE3_PRIORITIZATION',
    'STAGE4_RATIONALE',
    'STAGE5_ABC_ACTION',
    'STAGE6_MEDICATION',
    'STAGE7_IO_RECORD',
    'STAGE8_CRISIS_EVENT',
    'STAGE9_DEBRIEF'
  ].includes(currentStage);

  return (
    <div className={`min-h-screen flex flex-col font-prompt selection:bg-[#216c99] selection:text-white relative ${
      isLanding
        ? 'bg-[#e5feff] text-[#173d5c]'
        : 'bg-gradient-to-b from-[#e4f7fd] via-[#daf2fb] to-[#cceaf9] text-[#173d5c]'
    }`}>
      {!isLanding && (
        <Header
          currentStage={currentStage}
          progressPercent={getProgressPercentage(currentStage)}
          student={student}
          onResetToLanding={handleRestart}
          cloudSyncStatus={authProfile ? cloudSyncStatus : undefined}
          onOpenAdminExport={
            student.role === 'admin' ? () => setShowAdminExport(true) : undefined
          }
          onSignOut={authProfile ? () => void handleSignOut() : undefined}
        />
      )}

      {/* Persistent Patient Vitals Ribbon across clinical simulation stages */}
      <PatientVitalsRibbon currentStage={currentStage} />

      {/* Slide-over EHR Drawer floating in clinical stages */}
      {isClinicalStage && <FloatingEHRDrawer />}

      {/* 21st.dev Bedside Clinical HUD Dock */}
      {isClinicalStage && <FloatingClinicalDock currentStage={currentStage} />}

      <main className="flex-1">
        {currentStage === 'LANDING' && (
          <Stage0Landing
            onStartGame={handleStartGame}
            cloudAuthEnabled={cloudAuthEnabled && !hasExplicitStageParam}
            authLoading={authLoading}
            authError={authError}
            authProfile={authProfile}
            savedStageLabel={savedStageLabel}
            onGoogleSignIn={handleGoogleSignIn}
            onSaveCloudProfile={handleSaveCloudProfile}
            onContinueCloudSession={handleContinueCloudSession}
            onSignOut={handleSignOut}
            onOpenAdminExport={
              authProfile?.role === 'admin' ? () => setShowAdminExport(true) : undefined
            }
          />
        )}
        {currentStage === 'PRETEST' && (
          <Stage1PreTest
            onComplete={handleCompletePreTest}
            initialAnswers={telemetry.preTestAnswers}
            onDraftChange={handlePreTestDraftChange}
          />
        )}
        {currentStage === 'LEARNING_HUB' && (
          <Stage2LearningHub
            onComplete={handleCompleteLearningHub}
            initialReviewedIds={learningTopicsRead}
            onReviewedChange={handleLearningTopicsChange}
          />
        )}
        {currentStage === 'SCENARIO_SELECT' && (
          <Stage3ScenarioSelect
            onSelectScenario={handleSelectScenario}
            cloudProgressMap={cloudProgressMap}
          />
        )}
        {currentStage === 'MISSION_BRIEF' && (
          <Stage4MissionBrief onAcceptMission={handleAcceptMission} />
        )}
        {currentStage === 'STAGE1_HANDOVER' && (
          <Stage5Handover onComplete={handleCompleteHandover} />
        )}
        {currentStage === 'STAGE2_ASSESSMENT' && (
          <Stage6Assessment onComplete={handleCompleteAssessment} />
        )}
        {currentStage === 'STAGE3_PRIORITIZATION' && (
          <Stage7Prioritization onComplete={handleCompletePrioritization} />
        )}
        {currentStage === 'STAGE4_RATIONALE' && (
          <Stage8Rationale
            userRanking={prioritizationRanking}
            errorCount={prioritizationErrors}
            onNext={handleCompleteRationale}
          />
        )}
        {currentStage === 'STAGE5_ABC_ACTION' && (
          <Stage9ActionABC onComplete={handleCompleteActionABC} />
        )}
        {currentStage === 'STAGE6_MEDICATION' && (
          <Stage10Medication onComplete={handleCompleteMedication} />
        )}
        {currentStage === 'STAGE7_IO_RECORD' && (
          <Stage11IORecord onComplete={handleCompleteIORecord} />
        )}
        {currentStage === 'STAGE8_CRISIS_EVENT' && (
          <Stage12CrisisEvent onComplete={handleCompleteCrisisEvent} />
        )}
        {currentStage === 'STAGE9_DEBRIEF' && (
          <Stage13Debrief onComplete={handleCompleteDebrief} />
        )}
        {currentStage === 'POSTTEST' && (
          <Stage14PostTest
            onComplete={handleCompletePostTest}
            initialAnswers={telemetry.postTestAnswers}
            onDraftChange={handlePostTestDraftChange}
          />
        )}
        {currentStage === 'RESULTS_DASHBOARD' && (
          <Stage15Results
            student={student}
            preScore={telemetry.preTestScore}
            postScore={telemetry.postTestScore}
            telemetry={telemetry}
            onProceedToSurvey={handleProceedToSurvey}
          />
        )}
        {currentStage === 'SURVEY' && (
          <Stage16Survey
            telemetry={telemetry}
            onRestart={handleRestart}
            onSubmitSurvey={handleSubmitSurvey}
            onDraftChange={handleSurveyDraftChange}
          />
        )}
      </main>

      {student.role === 'admin' && (
        <AdminExportModal
          isOpen={showAdminExport}
          onClose={() => setShowAdminExport(false)}
        />
      )}
    </div>
  );
};
