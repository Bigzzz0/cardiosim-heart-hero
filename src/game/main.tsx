import { PressureGame } from './components/PressureGame';
import { electrodeArt } from './electrodeArt';
import '../course/feedback';
import {observeSharedMute,preferences,setPreference} from '../course/preferences';
import '../ui-scale.css';
import { isPhone } from './screen';
import '../course/motion.css';
import {retryStart,replaceStage} from '../course/stages';
import {loadRound,RoundConflict,saveCaseReturn,runKey} from '../course/session';
import {finishedStage, stageResults} from '../course/stages';
import { StageScoreNotice } from './components/StageScoreNotice';
import { EmergencySweep, NurseEmote, StageClearStamp } from './components/PlayMoments';
import { usePlayMotion } from './usePlayMotion';
import { cardGesture, holdAnswer, type HeldAnswer } from './components/cardGesture';
import {storageOwner} from '../types/cardioGameBridge';
import { skillMedals } from './rewards';
import { hasCompletedCase, keepPreferredCase, readResults, saveResults, type Results } from '../types/courseProgress';
import { ASSETS } from '../constants/assets';
import { EmergencyArt } from './components/EmergencyArt';
import { AnimatedNurse2 } from './components/AnimatedNurse2';
import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import Phaser from 'phaser';
import { Bug, Check, ClipboardList, HeartPulse, X } from 'lucide-react';
import { courseStageUrl, initGameAnalytics } from '../backend/session';
import { observeCommittedAttempts } from './core/committedAttempts';
import { decisionFeedback, playerText, withPenalty } from './playerText';
import { hintCost } from './hintCost';
import { PlayableCaseEngine } from './core/PlayableCaseEngine';
import { openCheckpoint, readCheckpoint, type CheckpointWrite, type StoredCheckpoint } from './core/checkpoint';
import { getGameCase } from './cases';
import { readGameReturn, writeGameReturn, type PendingCaseResult } from '../types/cardioGameBridge';
import { AudioSystem } from './systems/AudioSystem';
import { PatientRoomScene } from './scenes/PatientRoomScene';
import type { ChartSection, MedicalTool, VitalSigns } from './types';
import type { GameResult, StageResult } from '../types/game';
import { ECGMobileProcedure } from './components/ECGMobileProcedure';
import { GameHud } from './components/GameHud';
import { PauseDialog } from './components/PauseDialog';
import { FluidDragArt } from './components/FluidArt';
import { MissionPanel } from './components/MissionPanel';
import { IOCalculationContext } from './components/IOBalanceBoard';
import { RecoveryPlaque } from './components/RecoveryPlaque';
import { presentationFor, primaryActionFor } from './presentation';
import { MedicalToolTray, NurseToolNote } from './components/MedicalToolTray';
import { ToolCustomArt } from './components/ToolCustomArt';
import { PatientChartModal, type ChartViewBookmark } from './components/PatientChartModal';
import { ComfortTouch, PatientHotspotLayer } from './components/PatientHotspotLayer';
import { PatientMonitor } from './components/PatientMonitor';
import { observedPatientChart, observedPatientVitals } from './presentationAssets';
import { toolIcons } from './components/gameIcons';
import './styles.css';
import './layout.css';
import './gameplay.css';
import './storybook.css';
import './bedside.css';
import './instrument-ui.css';
import './care-ui.css';
import './ecg-art.css';
import './supplied-bedside.css';
import './supplied-care.css';
import './supplied-only.css';
import './game-polish.css';
import './game-skin.css';
import './blue-room.css';
import './ward.css';
import './cinematic.css';
import './assessment-placement.css';
import './components/emergency-notice.css';
import './components/interview-recovery.css';
import './clarity.css';
import './components/medication-bench.css';
import './components/fit-screens.css';
import { Playback, type Clip } from './components/RhythmVideo';
import { Interview } from './components/Interview';

const activeCase = getGameCase(new URLSearchParams(location.search).get('case'));
/** Lowest edge of the bars above the patient, plus room for a two-line message. */
const toastFloor = (room: HTMLElement) => {
  const top = room.getBoundingClientRect().top;
  const upright = window.innerHeight > window.innerWidth;
  const bars = ['.game-hud .header-center', ...(upright ? ['.monitor:not(.is-extended)', '.hud-emergency'] : [])]
    .map(selector => document.querySelector(selector)?.getBoundingClientRect().bottom ?? 0);
  return Math.max(...bars) - top + 68;
};
const launchedFromWeb = new URLSearchParams(location.search).get('from') === 'web';
const app = new PlayableCaseEngine(activeCase);
const checkpointSession = openCheckpoint(activeCase);
const launchInfo=launchedFromWeb?readGameReturn():null;
function matchesGameLaunch(bridge: ReturnType<typeof readGameReturn>) {
  return Boolean(bridge && launchInfo && bridge.roundId===launchInfo.roundId
    && bridge.gameStorageId===launchInfo.gameStorageId
    && bridge.student.studentId===launchInfo.student.studentId && bridge.retryStage===launchInfo.retryStage);
}
const currentKey=activeCase.scenarios[0].id as 'case-01'|'case-02';
const previous=launchInfo?.telemetry.caseResults?.[currentKey];
const retry=launchInfo?.roundId && previous?.starts ? launchInfo.retryStage : undefined;
function needsLegacyDecision(checkpoint: StoredCheckpoint | null, bridge: ReturnType<typeof readGameReturn>) {
  return Boolean(checkpoint?.mission==='CASE_SUMMARY' && !checkpoint.attemptId && !checkpoint.completion
    && bridge?.roundId && !bridge.pendingResult);
}
const retryCheckpoint=retry && previous ? checkpointSession.read() : null;
const initialLegacyReview=needsLegacyDecision(retryCheckpoint,launchInfo);
const pendingRetry=retryCheckpoint?.mission==='CASE_SUMMARY' && launchInfo?.pendingResult?.result.caseId===currentKey
  ? launchInfo.pendingResult : undefined;
const restoredRetry = retryCheckpoint && (retryCheckpoint.mission!=='CASE_SUMMARY' || pendingRetry || initialLegacyReview) ? retryCheckpoint : null;
if(retry && previous){
  app.retryStage=retry;
  app.restore(restoredRetry ?? retryStart(previous,retry));
}
let completion = restoredRetry?.completion;
let attemptId = completion?.id ?? restoredRetry?.attemptId;
function checkpointWithReceipt(value: StoredCheckpoint): StoredCheckpoint {
  if(value.mission==='CASE_INTRO') return value;
  // The preceding station can be the last durable checkpoint if the larger
  // summary write hits quota. It must identify the same attempt on recovery.
  attemptId ??= crypto.randomUUID();
  if(value.mission!=='CASE_SUMMARY') return { ...value, attemptId };
  completion ??= { id: attemptId, at: new Date().toISOString() };
  return { ...value, attemptId, completion };
}
// Only a deliberate course launch can bind a room to an account. A direct
// game.html visit must never reuse a prior account's stale handoff.
if (launchedFromWeb && launchInfo?.roundId && new URLSearchParams(location.search).get('backend') === '1') {
  initGameAnalytics();
  observeCommittedAttempts(app, () => ({
    roundId: launchInfo?.roundId,
    attemptId: attemptId ??= crypto.randomUUID(),
  }), detail => window.dispatchEvent(new CustomEvent('cardiosim:telemetry', { detail })));
}
const sound = new AudioSystem();
sound.setVolume(preferences().volume);
const debug = new URLSearchParams(location.search).get('debug') === 'true';
function fmtTime(ms: number) { const seconds = Math.floor(ms / 1000); return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`; }
function fmtVital(value: number | null, unit = '') { return value === null ? '—' : `${Math.round(value)}${unit}`; }
function fmtVitals(value: VitalSigns) { return `BP ${fmtVital(value.bpSystolic)}/${fmtVital(value.bpDiastolic)} · HR ${fmtVital(value.hr)} · RR ${fmtVital(value.rr)} · SpO₂ ${fmtVital(value.spo2, '%')}`; }
function useGame() { useSyncExternalStore(app.subscribe, app.snapshot, app.snapshot); }

function LabResultsModal({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = React.useId();
  const finding = activeCase.findings.find(entry => entry.id === 'labs');
  // "K⁺ 3.4 mEq, Na⁺ 132 mEq/L" reads as one tile a value; any other wording stays a sentence.
  const parts = finding?.text.split(', ').map(part => part.match(/^(\S+) ([\d.]+) (\S+)$/)?.slice(1)) ?? [];
  const values = parts.every(part => part) ? parts as string[][] : [];
  React.useLayoutEffect(() => {
    const node = dialog.current!;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    node.showModal();
    node.querySelector<HTMLButtonElement>('button')?.focus();
    return () => {
      node.close();
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);
  return <dialog ref={dialog} className="lab-results-modal" aria-labelledby={heading}
    onKeyDown={event => event.stopPropagation()} onCancel={event => { event.preventDefault(); onClose(); }}>
    <header><img src={ASSETS.reflection.labFlask} alt=""/><h2 id={heading}>ผลแล็บ · {currentKey === 'case-02' ? 'เคส 2' : 'เคส 1'}</h2>
      <button type="button" onClick={onClose} aria-label="ปิดผลแล็บ">ปิด <X size={18}/></button></header>
    <h3>{finding?.title ?? 'ผลตรวจทางห้องปฏิบัติการ'}</h3>
    {values.length > 0 && <ul className="lab-values" aria-hidden="true">{values.map(([name, value, unit]) =>
      <li key={name}><span>{name}</span><b>{value}</b><small>{unit}</small></li>)}</ul>}
    <p data-lab-result className={values.length ? 'bedside-sr' : undefined}>{finding?.text ?? 'ไม่มีผลตรวจในข้อมูลเคสนี้'}</p>
    {finding && <small>ข้อมูลจำลองเพื่อการศึกษา</small>}
  </dialog>;
}

function capturePointer(event: React.PointerEvent<HTMLElement>) {
  try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* Synthetic browser-test pointers are not active DOM pointers. */ }
}

function leadCurve(start: {x:number; y:number}, x:number, y:number) {
  const bend = Math.min(start.y, y) + Math.abs(start.y - y) * .65 + 40;
  return `M${start.x} ${start.y} C${start.x} ${bend},${x} ${bend},${x} ${y}`;
}

function App() {
  useGame();
  const host = useRef<HTMLDivElement>(null);
  const game = useRef<Phaser.Game | null>(null);
  const drag = useRef<{ id: string; x: number; y: number; pointerId: number } | null>(null);
  const answerDrag = useRef<HeldAnswer | null>(null);
  const leadDrag = useRef<{ id: string; x: number; y: number; pointerId: number } | null>(null);
  const stationDrag = useRef<{ kind: 'medication-step' | 'io-item' | 'syringe-tool'; id: string; x: number; y: number; pointerId: number } | null>(null);
  const skipAnswerClick = useRef(false);
  const skipLeadClick = useRef(false);
  const cancelledLeadPointer = useRef<{ id: number; suppressIdlessClick: boolean } | null>(null);
  const skipStationClick = useRef(false);
  const capturedTarget = useRef<{ element: HTMLElement; pointerId: number } | null>(null);
  const toolGhostRef = useRef<HTMLDivElement | null>(null);
  const answerGhostRef = useRef<HTMLDivElement | null>(null);
  const cable = useRef<SVGPathElement>(null);
  const leadGhostRef = useRef<HTMLDivElement | null>(null);
  const stationGhostRef = useRef<HTMLDivElement | null>(null);
  const audioManuallyToggled = useRef(preferences().muted);
  const activityProgressSaveTimer = useRef<number | null>(null);
  const [checkpointStatus,setCheckpointStatus]=useState<CheckpointWrite>('saved');
  const [checkpointRetried,setCheckpointRetried]=useState(false);
  const legacyReadOnly=useRef(initialLegacyReview);
  const [legacyReview,setLegacyReview]=useState(initialLegacyReview);
  const [legacyIssue,setLegacyIssue]=useState<'conflict' | 'unavailable' | null>(null);
  function updateLegacyReview(required: boolean) {
    legacyReadOnly.current=required;
    setLegacyReview(required);
  }
  const saveCheckpoint=(value:ReturnType<typeof app.checkpoint>)=>{
    // The briefing must never replace a saved round before Start or Resume.
    if (value.mission === 'CASE_INTRO' || restarting.current || legacyReadOnly.current) return false;
    const status=checkpointSession.save(checkpointWithReceipt(value));
    setCheckpointStatus(status);
    if (status !== 'unavailable') setCheckpointRetried(false);
    return status === 'saved';
  };
  const resultDraft=useRef<PendingCaseResult>();
  function downloadDraft(){
    if(!confirm('ดาวน์โหลดสำเนาความคืบหน้าและข้อมูลรอบเรียนหรือไม่? สำเนาอาจมีข้อมูลส่วนบุคคล และเล่นต่อจากไฟล์นี้ไม่ได้'))return;
    const checkpoint=app.checkpoint();
    const current=readGameReturn();
    const draft={round:matchesGameLaunch(current) ? current : launchInfo,
      checkpoint:legacyReadOnly.current ? checkpoint : checkpointWithReceipt(checkpoint),
      resultDraft:resultDraft.current};
    const href=URL.createObjectURL(new Blob([JSON.stringify(draft)],{type:'application/json'}));
    const link=document.createElement('a');link.href=href;link.download='CardioSim-draft.json';link.click();
    setTimeout(()=>URL.revokeObjectURL(href),1000);
  }
  const [chartOpen, setChartOpen] = useState(false);
  const [labOpen, setLabOpen] = useState(false);
  const chartBookmark = useRef<ChartViewBookmark | null>(null);
  const [paused, setPaused] = useState(false);
  const pauseOpener = useRef<HTMLButtonElement | null>(null);
  const [hidden, setHidden] = useState(document.hidden);
  useEffect(() => {
    const sync = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, []);
  const [unlocked, setUnlocked] = useState(false);
  const [results, setResults] = useState<Results>(() => {
    const bridge = launchedFromWeb && readGameReturn();
    return bridge ? readResults(storageOwner(bridge),bridge.telemetry) : {};
  });
  const [audio, setAudio] = useState(false);
  useEffect(() => observeSharedMute(() => {
    audioManuallyToggled.current = true;
    sound.mute();
    setAudio(false);
  }), []);
  const [volume, setVolume] = useState(sound.volume);
  const [recallVolume, setRecallVolume] = useState(() => sound.volume || preferences().bedsideAudibleVolume || .2);
  const commitVolume = useCallback((next: number) => {
    if (next > 0 && next <= 1) setRecallVolume(next);
  }, []);
  useEffect(() => {
    if (preferences().bedsideAudibleVolume !== recallVolume) setPreference({ bedsideAudibleVolume: recallVolume });
  }, [recallVolume]);
  function changeVolume(next: number) {
    setVolume(next);
    sound.setVolume(next);
    setPreference({ volume: next });
  }
  const [resumeAvailable, setResumeAvailable] = useState(() => !retry && Boolean(checkpointSession.read()));
  const [answerGhost, setAnswerGhost] = useState<{ label: string; x: number; y: number } | null>(null);
  const [leadGhost, setLeadGhost] = useState<{ label: string; x: number; y: number; art?: string } | null>(null);
  const [stationGhost, setStationGhost] = useState<{ label: string; x: number; y: number } | null>(null);
  const [toolGhost, setToolGhost] = useState<{ id: string; name: string; sprite?: string; x: number; y: number } | null>(null);
  const [selectedActivityItemId, setSelectedActivityItemId] = useState<string | null>(null);
  const [missionPanelPreference, setMissionPanelPreference] = useState<{ missionId: string; open: boolean } | null>(null);
  const [interactionToast, setInteractionToast] = useState<{ id: number; success: boolean; text: string } | null>(null);
  const [streak, setStreak] = useState(0);
  const [stageScore, setStageScore] = useState<StageResult | null>(null);
  const [monitorPing, setMonitorPing] = useState(false);
  const [patientSpeech, setPatientSpeech] = useState<string | null>(null);
  const [penalty, setPenalty] = useState<{ id: number; delta: number; text: string } | null>(null);

  const releaseCapture = () => {
    const held = capturedTarget.current;
    capturedTarget.current = null;
    if (!held) return;
    try {
      if (held.element.isConnected && held.element.hasPointerCapture(held.pointerId)) {
        held.element.releasePointerCapture(held.pointerId);
      }
    } catch { /* Ignore already-released capture. */ }
  };

  // Cancel the physical gesture as well as the visible selection. Otherwise
  // pointerup can still place the captured lead after Escape or an interruption.
  const cancelLeadSelection = () => {
    const held = leadDrag.current;
    if (held) {
      cancelledLeadPointer.current = { id: held.pointerId, suppressIdlessClick: true };
      leadDrag.current = null;
      setLeadGhost(null);
      document.body.classList.remove('dragging');
      releaseCapture();
    }
    app.ecg.selected = null;
    app.refresh();
  };
  useEffect(() => {
    let dragMoveHandler: ((event: PointerEvent) => void) | null = null;
    let dragUpHandler: ((event: PointerEvent) => void) | null = null;
    let dragDownHandler: ((event: PointerEvent) => void) | null = null;
    let interactionToastTimer: number | undefined;
    let monitorPingTimer: number | undefined;
    let speechTimer: number | undefined;
    let interactionToastSequence = 0;
    let knownScore = app.score.total;
    let penaltySequence = 0;
    const captureDragDown = (event: PointerEvent) => {
      const cancelled = cancelledLeadPointer.current;
      if (cancelled?.id === event.pointerId) cancelledLeadPointer.current = null;
      else if (cancelled && event.isPrimary) cancelled.suppressIdlessClick = false;
      dragDownHandler?.(event);
    };
    // Some browsers still synthesize a click when the cancelled pointer is
    // released over its source. Do not eat keyboard activation or a new press.
    const ignoreCancelledLeadClick = (event: MouseEvent) => {
      const cancelled = cancelledLeadPointer.current;
      if (!cancelled || !event.detail) return;
      if ('pointerId' in event ? event.pointerId !== cancelled.id : !cancelled.suppressIdlessClick) return;
      cancelledLeadPointer.current = null;
      event.preventDefault();
      event.stopPropagation();
    };
    const captureDragMove = (event: PointerEvent) => dragMoveHandler?.(event);
    const captureDragUp = (event: PointerEvent) => dragUpHandler?.(event);
    // Register before Phaser so its canvas-level pointer handling cannot swallow a drag release.
    window.addEventListener('click', ignoreCancelledLeadClick, true);
    window.addEventListener('pointerdown', captureDragDown, true);
    window.addEventListener('pointermove', captureDragMove, true);
    window.addEventListener('pointerup', captureDragUp, true);
    const instance = new Phaser.Game({ type: Phaser.AUTO, parent: host.current!, width: 1000, height: 720, backgroundColor: '#e0e7df', scene: [new PatientRoomScene(app, sound, debug)], scale: { mode: Phaser.Scale.RESIZE, autoCenter: Phaser.Scale.NO_CENTER }, audio: { noAudio: true }, render: { antialias: true, pixelArt: false, roundPixels: true } });
    game.current = instance;
    const scene = () => instance.scene.getScene('PatientRoomScene') as unknown as PatientRoomScene;
    const onMove = (event: PointerEvent) => {
      const heldLead = leadDrag.current;
      if (heldLead && heldLead.pointerId === event.pointerId) {
        if (Math.hypot(event.clientX - heldLead.x, event.clientY - heldLead.y) > 8) {
          if (leadGhostRef.current) {
            cable.current?.setAttribute('d', leadCurve(heldLead, event.clientX, event.clientY));
            leadGhostRef.current.style.left = `${event.clientX}px`;
            leadGhostRef.current.style.top = `${event.clientY}px`;
          } else {
            const lead = activeCase.ecg.targets.find(item => item.id === heldLead.id);
            if (lead) { setLeadGhost({ label: lead.label, x: event.clientX, y: event.clientY, art: lead.art && electrodeArt(lead.art.color) }); }
          }
          document.body.classList.add('dragging');
        }
        return;
      }
      const heldAnswer = answerDrag.current;
      if (heldAnswer && heldAnswer.pointerId === event.pointerId) {
        const dx = event.clientX - heldAnswer.x, dy = event.clientY - heldAnswer.y;
        heldAnswer.gesture = cardGesture(heldAnswer.gesture, dx, dy, !!heldAnswer.list);
        if (heldAnswer.gesture === 'scroll') { heldAnswer.list!.element.scrollTop = heldAnswer.list!.top - dy; return; }
        if (heldAnswer.gesture === 'drag') {
          if (answerGhostRef.current) {
            answerGhostRef.current.style.left = `${event.clientX}px`;
            answerGhostRef.current.style.top = `${event.clientY}px`;
          } else {
            const option = app.mission.current.decision?.options.find(item => item.id === heldAnswer.id);
            if (option) { setAnswerGhost({ label: option.label, x: event.clientX, y: event.clientY }); }
          }
          document.body.classList.add('dragging');
        }
        return;
      }
      const heldStationItem = stationDrag.current;
      if (heldStationItem && heldStationItem.pointerId === event.pointerId) {
        if (Math.hypot(event.clientX - heldStationItem.x, event.clientY - heldStationItem.y) > 8) {
          if (stationGhostRef.current) {
            stationGhostRef.current.style.left = `${event.clientX}px`;
            stationGhostRef.current.style.top = `${event.clientY}px`;
          } else {
            const activity = app.mission.current.activity;
            const label = heldStationItem.kind === 'medication-step'
              ? activity?.steps?.find(step => step.id === heldStationItem.id)?.equipmentLabel
              : heldStationItem.kind === 'io-item' ? activity?.items?.find(item => item.id === heldStationItem.id)?.label : 'Syringe';
            if (label) { setStationGhost({ label, x: event.clientX, y: event.clientY }); }
          }
          document.body.classList.add('dragging');
        }
        return;
      }
      const start = drag.current;
      if (!start || start.pointerId !== event.pointerId) return;
      if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > 8) document.body.classList.add('dragging');
      if (toolGhostRef.current) {
        toolGhostRef.current.style.left = `${event.clientX}px`;
        toolGhostRef.current.style.top = `${event.clientY}px`;
      } else {
        setToolGhost(current => current ? { ...current, x: event.clientX, y: event.clientY } : current);
      }
      scene().setToolDragPoint(scene().screenPoint(event.clientX, event.clientY));
    };
    const onUp = (event: PointerEvent) => {
      releaseCapture();
      const heldLead = leadDrag.current;
      if (heldLead && heldLead.pointerId === event.pointerId) {
        const didDrag = Math.hypot(event.clientX - heldLead.x, event.clientY - heldLead.y) > 8;
        leadDrag.current = null; setLeadGhost(null); document.body.classList.remove('dragging');
        if (didDrag) {
          skipLeadClick.current = true;
          window.setTimeout(() => { skipLeadClick.current = false; }, 120);
          const element = document.elementFromPoint(event.clientX, event.clientY);
          // The letter buttons are enlarged proxies for the same anatomical anchors.
          const label = element?.closest<HTMLElement>('[data-mobile-ecg-target]')?.dataset.mobileEcgTarget;
          const anchor = label && activeCase.ecg.targets.find(target => target.id === label);
          if (anchor) {
            app.placeLead(heldLead.id, { x: anchor.x, y: anchor.y });
            return;
          }
          const board = element?.closest<HTMLElement>('.ecg-mobile-map');
          const imageElement = board?.querySelector('img');
          const imageBounds = imageElement?.getBoundingClientRect();
          if (imageBounds && event.clientX >= imageBounds.left && event.clientY >= imageBounds.top && event.clientX <= imageBounds.right && event.clientY <= imageBounds.bottom) {
            const layout = activeCase.ecg.layout.image;
            app.placeLead(heldLead.id, {
              x: layout.x + (event.clientX - imageBounds.left) / imageBounds.width * layout.width,
              y: layout.y + (event.clientY - imageBounds.top) / imageBounds.height * layout.height,
            });
          } else { app.ecg.selected = null; app.refresh(); }
        } else {
          // The press already picked up this lead. Picking up can reflow the
          // board, so the tap's own click may hit a different lead or letter.
          cancelledLeadPointer.current = { id: event.pointerId, suppressIdlessClick: true };
        }
        return;
      }
      const heldAnswer = answerDrag.current;
      if (heldAnswer && heldAnswer.pointerId === event.pointerId) {
        const { gesture } = heldAnswer;
        answerDrag.current = null; setAnswerGhost(null); document.body.classList.remove('dragging');
        if (gesture !== 'pending') {
          skipAnswerClick.current = true;
          window.setTimeout(() => { skipAnswerClick.current = false; }, 120);
          const slot = gesture === 'drag' && document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-answer-slot]');
          if (slot && slot.dataset.answerSlot) app.chooseForSlot(slot.dataset.answerSlot, heldAnswer.id);
        }
        return;
      }
      const heldStationItem = stationDrag.current;
      if (heldStationItem && heldStationItem.pointerId === event.pointerId) {
        const didDrag = Math.hypot(event.clientX - heldStationItem.x, event.clientY - heldStationItem.y) > 8;
        stationDrag.current = null; setStationGhost(null); document.body.classList.remove('dragging');
        if (didDrag) {
          skipStationClick.current = true;
          window.setTimeout(() => { skipStationClick.current = false; }, 120);
          const element = document.elementFromPoint(event.clientX, event.clientY);
          if (heldStationItem.kind === 'medication-step') {
            const target = element?.closest<HTMLElement>('[data-activity-step-target]')?.dataset.activityStepTarget;
            if (target) app.completeActivityStep(target);
          } else if (heldStationItem.kind === 'syringe-tool') {
            const target = element?.closest<HTMLElement>('[data-syringe-ampoule-target]')?.dataset.syringeAmpouleTarget;
            if (target) app.placeActivityStepTool(heldStationItem.id, target);
          } else {
            const zone = element?.closest<HTMLElement>('[data-activity-zone]')?.dataset.activityZone;
            if (zone) app.placeActivityItem(heldStationItem.id, zone);
          }
        }
        return;
      }
      const start = drag.current;
      if (!start || start.pointerId !== event.pointerId) return;
      drag.current = null; setToolGhost(null); document.body.classList.remove('dragging');
      const didDrag = Math.hypot(event.clientX - start.x, event.clientY - start.y) > 8;
      const room = scene();
      room.setToolDragPoint(null);
      if (didDrag) app.endToolDrag(room.screenPoint(event.clientX, event.clientY));
      else {
        app.cancelToolDrag();
        app.selectTool(start.id);
      }
    };
    const onDown = (event: PointerEvent) => {
      if (event.button !== 0 || app.mission.current.kind !== 'decision' || app.mission.decisionConfirmed) return;
      const option = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLButtonElement>('[data-answer-option]');
      const id = option?.dataset.answerOption;
      if (!option || !id) return;
      event.preventDefault();
      try { option.setPointerCapture(event.pointerId); capturedTarget.current = { element: option, pointerId: event.pointerId }; } catch { /* Synthetic browser-test pointers are not active DOM pointers. */ }
      // A previous Phaser-owned pointer may have left a lead/tool drag ref behind after a scene transition.
      leadDrag.current = null; setLeadGhost(null);
      if (drag.current) { drag.current = null; setToolGhost(null); scene().setToolDragPoint(null); app.cancelToolDrag(); }
      skipAnswerClick.current = false;
      answerDrag.current = holdAnswer(id, event, option);
    };
    const onCancel = () => {
      if (leadDrag.current) cancelLeadSelection();
      releaseCapture();
      drag.current = null; answerDrag.current = null; stationDrag.current = null;
      setToolGhost(null); setAnswerGhost(null); setStationGhost(null);
      document.body.classList.remove('dragging'); scene().setToolDragPoint(null); app.cancelToolDrag();
    };
    const onLostCapture = () => { if (drag.current || answerDrag.current || leadDrag.current || stationDrag.current) onCancel(); };
    dragDownHandler = onDown; dragMoveHandler = onMove; dragUpHandler = onUp;
    window.addEventListener('pointercancel', onCancel); window.addEventListener('lostpointercapture', onLostCapture, true); window.addEventListener('blur', onCancel);
    const unsubscribe = app.bus.subscribe(event => {
      const delta = app.score.total - knownScore;
      knownScore = app.score.total;
      setPenalty(activeCase.gradable && delta < 0 && event.type !== 'CHECKPOINT_RESTORED'
        ? { id: ++penaltySequence, delta, text: app.feedback.text } : null);
      if (['ECG_PREPARATION_COMPLETED','CALCULATION_CONFIRMED','QUESTION_ASKED','DECISION_RECORDED_UNSCORED','MISSION_CHANGED', 'ASSESSMENT_RECORDED', 'ECG_LEAD_PLACED', 'ECG_CONFIRMED', 'ECG_LEAD_REMOVED', 'DECISION_SELECTED', 'DECISION_REMOVED', 'DECISION_CORRECT', 'WRONG_ACTION', 'HINT_REVEALED', 'ACTIVITY_OBJECT_CHANGED', 'ACTIVITY_STEP_TOOL_PLACED', 'ACTIVITY_STEP_COMPLETED', 'ACTIVITY_ITEM_PLACED', 'ACTIVITY_CONFIRMED', 'ACTIVITY_DRAFT_SAVED'].includes(event.type)) { saveCheckpoint(app.checkpoint()); setResumeAvailable(true); }
      if (event.type === 'MISSION_CHANGED') {
        if (interactionToastTimer !== undefined) window.clearTimeout(interactionToastTimer);
        setInteractionToast(null);
        setPatientSpeech(null);
        setSelectedActivityItemId(null);
        const finished = activeCase.gradable ? finishedStage(app.checkpoint()) : null;
        if (finished) setStageScore(finished);
        if (event.detail === 'CASE_SUMMARY') sound.cue('reward');
        if (event.detail === 'PATIENT_STABILIZED') {
          setMonitorPing(true);
          if (monitorPingTimer !== undefined) window.clearTimeout(monitorPingTimer);
          monitorPingTimer = window.setTimeout(() => setMonitorPing(false), 2400);
        }
      }
      if (event.interaction && event.interaction.phase !== 'started') {
        const success = event.interaction.phase === 'completed';
        if (navigator.vibrate) navigator.vibrate(success ? 18 : [14, 34, 14]);
        const id = ++interactionToastSequence;
        const rawText = success ? event.interaction.message ?? 'บันทึกผลการประเมินแล้ว' : event.interaction.reason ?? 'ตรวจตำแหน่งนี้ไม่ได้ ลองใหม่ได้';
        const text = playerText(rawText.replace(/^[✓✕×↺]\s*/, ''));
        const room = host.current?.parentElement;
        const bounds = room?.getBoundingClientRect();
        const screenPoint = event.interaction.point ? scene().worldToClient(event.interaction.point) : null;
        const anchor = bounds && screenPoint ? {
          left: Phaser.Math.Clamp(screenPoint.x - bounds.left, isPhone()
            ? Math.min(124, bounds.width * .4)
            : 190, bounds.width - (isPhone() ? 124 : 190)),
          // The message grows upwards from this line, so on a phone it starts below the top bar and the vitals.
          top: Phaser.Math.Clamp(screenPoint.y - bounds.top - 74, isPhone() ? toastFloor(room!) : 72, bounds.height - 146),
        } : undefined;
        if (room && anchor) {
          room.style.setProperty('--interaction-toast-left', `${anchor.left}px`);
          room.style.setProperty('--interaction-toast-top', `${anchor.top}px`);
        }
        setInteractionToast({ id, success, text });
        if (interactionToastTimer !== undefined) window.clearTimeout(interactionToastTimer);
        interactionToastTimer = window.setTimeout(() => setInteractionToast(current => current?.id === id ? null : current), success ? 1850 : 2450);
      }
      if (event.type === 'QUESTION_ASKED') sound.cue('tool-contact');
      if (event.type === 'TOOL_DRAG_STARTED') sound.cue('tool-pickup');
      if (event.type === 'INTERACTION_STARTED') { sound.cue('tool-contact'); if (event.detail === 'auscultation') sound.cue('auscultation'); }
      if (event.type === 'ASSESSMENT_RECORDED') {
        if (app.mission.current.id === 'ASSESSMENT') sound.cue(app.mission.interactionComplete() ? 'seal-folder' : 'file-result');
        else sound.cue('success');
        setStreak(value => value + 1);
        if (event.detail === 'history') {
          setPatientSpeech(activeCase.scenarios[0].id === 'case-02' ? '“ใจสั่นแล้วก็เหนื่อยหอบครับ”' : '“เมื่อคืนเหนื่อยหอบ นอนราบไม่ได้เลยค่ะ ขาก็บวมมากขึ้นด้วย...”');
          if (speechTimer !== undefined) window.clearTimeout(speechTimer);
          speechTimer = window.setTimeout(() => setPatientSpeech(null), 4600);
        }
        if (event.detail === 'bp' || event.detail === 'oxygen') {
          setMonitorPing(true);
          if (monitorPingTimer !== undefined) window.clearTimeout(monitorPingTimer);
          monitorPingTimer = window.setTimeout(() => setMonitorPing(false), 1850);
        }
      }
      if (event.type === 'ACTIVITY_STEP_TOOL_PLACED' || event.type === 'ACTIVITY_ITEM_PLACED') sound.cue('tool-contact');
      if (event.type === 'ACTIVITY_STEP_COMPLETED' || event.type === 'ACTIVITY_CONFIRMED' || event.type === 'ACTIVITY_DRAFT_SAVED') {
        sound.cue('success');
        if (event.type === 'ACTIVITY_CONFIRMED') setStreak(value => value + 1);
      }
      if (event.type === 'WRONG_ACTION') { sound.cue('error'); setStreak(0); }
      if (event.type === 'DECISION_SELECTED' || event.type === 'ACTIVITY_OBJECT_CHANGED') sound.cue('tool-contact');
      if (event.type === 'ECG_LEAD_PLACED') sound.cue('tool-contact');
      if (event.type === 'ECG_PREPARATION_COMPLETED') sound.cue('success');
      if (event.type === 'ECG_CONFIRMED' || event.type === 'DECISION_CORRECT') { sound.cue('success'); setStreak(value => value + 1); }
      if (event.type === 'MISSION_CHANGED' && event.detail === 'EMERGENCY_TRANSITION') {
        scene().playEmergencyImpact();
        if (navigator.vibrate) navigator.vibrate([160, 100, 160]);
      }
    });
    const ticker = window.setInterval(() => { if (!restarting.current && app.mission.current.id !== 'CASE_INTRO') saveCheckpoint(app.checkpoint()); }, 5000);
    const onKeys = (event: KeyboardEvent) => {
      if (app.cuffPoint) return;
      if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || document.querySelector('.pause-overlay[open], .lab-results-modal[open]')) return;
      if (event.key === 'Escape') { onCancel(); app.selectTool(null); setChartOpen(false); }
      if (event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.closest('input,textarea,select'))) return;
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
      // On Thai Kedmanee the number row starts ๅ / - and F/H produce ด/้.
      // Honor the numbered slots without remapping letters on other Latin layouts.
      let key = event.key.toLowerCase();
      if (!event.shiftKey && /^Digit[1-9]$/.test(event.code) && !/^[0-9]$/.test(key)) {
        key = event.code.slice(-1);
      } else if (!event.shiftKey && /^[ก-๛]$/.test(key)) {
        if (event.code === 'KeyF') key = 'f';
        else if (event.code === 'KeyH') key = 'h';
      }
      if (key === 'f') {
        event.preventDefault();
        setChartOpen(prev => prev ? false : !app.paused);
        return;
      }
      if (key === 'h') {
        event.preventDefault();
        if (app.mission.current.id !== 'CASE_INTRO') app.hint();
        return;
      }
      const currentMission = app.mission.current;
      const activeToolIds = new Set(currentMission.kind === 'interaction'
        ? currentMission.objectives?.filter(objective => !app.mission.completed.has(objective.id)).map(objective => objective.tool) ?? []
        : []);
      const activeTools = activeCase.tools.filter(tool => activeToolIds.has(tool.id));
      const index = Number(key) - 1; if (index >= 0 && index < activeTools.length) app.selectTool(activeTools[index].id);
    };
    window.addEventListener('keydown', onKeys);
    return () => { unsubscribe(); window.clearInterval(ticker); if (activityProgressSaveTimer.current !== null) window.clearTimeout(activityProgressSaveTimer.current); if (interactionToastTimer !== undefined) window.clearTimeout(interactionToastTimer); if (monitorPingTimer !== undefined) window.clearTimeout(monitorPingTimer); if (speechTimer !== undefined) window.clearTimeout(speechTimer); window.removeEventListener('keydown', onKeys); dragDownHandler = null; dragMoveHandler = null; dragUpHandler = null; window.removeEventListener('click', ignoreCancelledLeadClick, true); window.removeEventListener('pointerdown', captureDragDown, true); window.removeEventListener('pointermove', captureDragMove, true); window.removeEventListener('pointerup', captureDragUp, true); window.removeEventListener('pointercancel', onCancel); window.removeEventListener('lostpointercapture', onLostCapture, true); window.removeEventListener('blur', onCancel); instance.destroy(true); sound.dispose(); };
  }, []);
  useEffect(() => { app.paused = chartOpen || labOpen || paused || hidden; app.refresh(); }, [chartOpen, labOpen, paused, hidden]);
  useEffect(() => {
    if (!chartOpen) return;
    const dialog = document.querySelector<HTMLElement>('.chart-modal');
    if (!dialog) return;
    const restoreTarget = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const closeButton = dialog.querySelector<HTMLButtonElement>('.chart-header button');
    closeButton?.focus();
    const containFocus = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const focusable = [...dialog.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])')];
      if (focusable.length === 0) { event.preventDefault(); dialog.focus(); return; }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    dialog.addEventListener('keydown', containFocus);
    return () => {
      dialog.removeEventListener('keydown', containFocus);
      if (restoreTarget?.isConnected) restoreTarget.focus();
    };
  }, [chartOpen]);

  const displayedVitals = observedPatientVitals(app.vitals.current, app.chart);
  const displayedChart = React.useMemo(() => observedPatientChart(app.chart), [app.chart, app.chart.length]);
  const mission = app.mission.current;
  const presentation = presentationFor(mission);
  const defaultPanelOpen = presentation !== 'field' && presentation !== 'procedure';
  const missionPanelOpen = missionPanelPreference?.missionId === mission.id ? missionPanelPreference.open : defaultPanelOpen;
  const nextObjective = mission.objectives?.find(objective => !app.mission.completed.has(objective.id));
  const nextTool = nextObjective ? activeCase.tools.find(tool => tool.id === nextObjective.tool) : undefined;
  const nextHotspot = nextObjective ? activeCase.hotspots.find(hotspot => hotspot.id === nextObjective.target) : undefined;
  const emergency = app.emergency.alarm;
  usePlayMotion(app, mission.id, point => {
    const room = game.current?.scene.getScene('PatientRoomScene') as unknown as PatientRoomScene | undefined;
    return room?.worldToClient(point) ?? null;
  });
  // The result card shows the last stage itself, so nothing floats over the rank.
  const lastStage = React.useMemo(() => mission.kind === 'summary' && activeCase.gradable
    ? finishedStage(app.checkpoint()) : null, [mission]);
  const feedbackText = withPenalty(decisionFeedback(playerText(app.feedback.text), mission.decision),
    penalty?.text === app.feedback.text ? penalty.delta : 0);
  useEffect(() => {
    const sync = () => sound.scene(emergency, paused || chartOpen || document.hidden || !audio);
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, [emergency, paused, chartOpen, audio]);
  const second = activeCase.scenarios[0].id === 'case-02';
  const clip: Clip | undefined = app.patient.state.condition === 'stable' ? (second ? 'af' : 'nsr')
    : app.patient.state.condition === 'critical' ? (second ? 'vt' : 'st') : undefined;
  const monitorTrace = activeCase.monitorTraces?.[app.patient.state.condition];
  const availableToolIds = new Set(mission.kind === 'interaction'
    ? mission.objectives?.filter(objective => !app.mission.completed.has(objective.id)).map(objective => objective.tool) ?? []
    : []);
  const availableTools = activeCase.tools.filter(tool => availableToolIds.has(tool.id));
  const firstInteractionMission = activeCase.missions.find(candidate => candidate.kind === 'interaction' && candidate.objectives?.length);
  const onboardingObjective = firstInteractionMission?.objectives?.[0];
  const onboardingActive = firstInteractionMission?.id === mission.id
    && Boolean(onboardingObjective && !app.mission.completed.has(onboardingObjective.id));
  const onboardingTool = onboardingActive && onboardingObjective
    ? activeCase.tools.find(tool => tool.id === onboardingObjective.tool)
    : undefined;
  const onboardingTarget = onboardingActive && onboardingObjective
    ? activeCase.hotspots.find(hotspot => hotspot.id === onboardingObjective.target)
    : undefined;
  const tutorial = onboardingTool && onboardingTarget
    ? { toolId: onboardingTool.id, toolName: onboardingTool.name, targetName: onboardingTarget.label }
    : undefined;
  const startDrag = (tool: MedicalTool, event: React.PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 || mission.kind !== 'interaction') return;
    event.preventDefault();
    capturePointer(event);
    capturedTarget.current = { element: event.currentTarget, pointerId: event.pointerId };
    if (!app.beginToolDrag(tool.id)) {
      capturedTarget.current = null;
      return;
    }
    drag.current = { id: tool.id, x: event.clientX, y: event.clientY, pointerId: event.pointerId };
    setToolGhost({ id: tool.id, name: tool.name, sprite: tool.sprite, x: event.clientX, y: event.clientY });
    const room = game.current?.scene.getScene('PatientRoomScene') as unknown as PatientRoomScene | undefined;
    room?.setToolDragPoint(room.screenPoint(event.clientX, event.clientY));
  };
  const mainAction = () => {
    if (mission.kind === 'intro') unlockAudioOnStart();
    if (mission.kind === 'decision' && app.mission.decisionConfirmed) { app.next(); return; }
    if (mission.kind === 'decision' && mission.activity?.allowMissingDataAcknowledgement) { app.confirmActivity(); return; }
    if (mission.kind === 'decision' && (mission.activity?.kind === 'medication' || mission.activity?.kind === 'text-response')) { app.confirmActivity(); return; }
    if (mission.kind === 'decision') { app.confirmDecision(); return; }
    app.next();
  };
  const primaryAction = primaryActionFor(mission, app.mission.decisionConfirmed, app.ecg.confirmed);
  const primaryLabel = primaryAction.label;
  const startAnswerDrag = (id: string, event: React.PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 || mission.kind !== 'decision' || app.mission.decisionConfirmed) return;
    event.preventDefault(); capturePointer(event); capturedTarget.current = { element: event.currentTarget, pointerId: event.pointerId }; skipAnswerClick.current = false; answerDrag.current = holdAnswer(id, event, event.currentTarget);
  };
  const startActivityStepDrag = (id: string, event: React.PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 || mission.kind !== 'decision' || app.mission.decisionConfirmed) return;
    event.preventDefault(); capturePointer(event); capturedTarget.current = { element: event.currentTarget, pointerId: event.pointerId }; skipStationClick.current = false;
    stationDrag.current = { kind: 'medication-step', id, x: event.clientX, y: event.clientY, pointerId: event.pointerId };
  };
  const startActivityItemDrag = (id: string, event: React.PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 || mission.kind !== 'decision' || app.mission.decisionConfirmed) return;
    event.preventDefault(); capturePointer(event); capturedTarget.current = { element: event.currentTarget, pointerId: event.pointerId }; skipStationClick.current = false;
    stationDrag.current = { kind: 'io-item', id, x: event.clientX, y: event.clientY, pointerId: event.pointerId };
  };
  const startSyringeToolDrag = (id: string, event: React.PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 || mission.kind !== 'decision' || app.mission.decisionConfirmed) return;
    event.preventDefault(); capturePointer(event); capturedTarget.current = { element: event.currentTarget, pointerId: event.pointerId }; skipStationClick.current = false;
    stationDrag.current = { kind: 'syringe-tool', id, x: event.clientX, y: event.clientY, pointerId: event.pointerId };
  };
  const placeSyringeTool = (stepId: string, targetId: string) => {
    if (skipStationClick.current) { skipStationClick.current = false; return; }
    app.placeActivityStepTool(stepId, targetId);
  };
  const setSyringeAmount = (stepId: string, amount: number) => {
    app.setActivityStepAmount(stepId, amount);
    if (activityProgressSaveTimer.current !== null) window.clearTimeout(activityProgressSaveTimer.current);
    activityProgressSaveTimer.current = window.setTimeout(() => { saveCheckpoint(app.checkpoint()); setResumeAvailable(true); activityProgressSaveTimer.current = null; }, 250);
  };
  const completeActivityStep = (id: string) => {
    if (skipStationClick.current) { skipStationClick.current = false; return; }
    app.completeActivityStep(id);
  };
  const selectActivityItem = (id: string | null) => {
    if (skipStationClick.current) { skipStationClick.current = false; return false; }
    setSelectedActivityItemId(id);
    return true;
  };
  const placeActivityItem = (id: string, zoneId: string) => {
    if (app.placeActivityItem(id, zoneId)) setSelectedActivityItemId(null);
  };
  const acknowledgeMissingActivity = () => app.acknowledgeMissingActivity();
  const clickAnswer = (optionId: string, slotId?: string) => {
    if (skipAnswerClick.current) { skipAnswerClick.current = false; return false; }
    return app.chooseAnswer(optionId, slotId);
  };
  const startLeadDrag = (id: string, event: React.PointerEvent<HTMLButtonElement>) => {
    if (!app.ecg.preparationReady) return;
    if (event.button !== 0 || mission.kind !== 'placement' || app.ecg.validated.has(id)) return;
    event.preventDefault(); capturePointer(event); capturedTarget.current = { element: event.currentTarget, pointerId: event.pointerId }; skipLeadClick.current = false; app.ecg.selected = id; app.refresh();
    leadDrag.current = { id, x: event.clientX, y: event.clientY, pointerId: event.pointerId };
  };
  const clickLead = (id: string) => {
    if (!app.ecg.preparationReady) return;
    if (skipLeadClick.current) { skipLeadClick.current = false; return; }
    if (app.ecg.validated.has(id)) return;
    app.ecg.selected = id; app.refresh();
  };
  const clickLeadTarget = (id: string) => {
    const lead = app.ecg.selected;
    const target = activeCase.ecg.targets.find(item => item.id === id);
    if (lead && target) app.placeLead(lead, { x: target.x, y: target.y });
  };
  const toggleAudio = async (manual = true, action?: 'retry') => {
    if (manual) audioManuallyToggled.current = true;
    try {
      await sound.toggle(action);
      setAudio(!sound.muted);
      if(manual)setPreference({muted:sound.muted});
    } catch { /* Ignore blocked autoplay audio context in headless mode. */ }
  };
  const unlockAudioOnStart = () => {
    if (!audioManuallyToggled.current && !preferences().muted && sound.muted) void toggleAudio(false);
  };
  const restarting = useRef(false);
  const trySave=useRef<()=>Promise<void>>(async()=>{});
  const saving=useRef(Promise.resolve(true));
  const savingNow=useRef(false);
  const [saveFailed,setSaveFailed]=useState<'storage'|'conflict'|'handoff'|null>(null);
  const [handoffPending,setHandoffPending]=useState(false);
  const [restartFailed, setRestartFailed] = useState(false);
  useEffect(() => {
    const save = () => { if (!restarting.current && app.mission.current.id !== 'CASE_INTRO') saveCheckpoint(app.checkpoint()); };
    // Mobile browsers can freeze a hidden tab without pagehide or another
    // timer tick. Persist unconfirmed edits before that suspension.
    const saveIfHidden = () => { if (document.hidden) save(); };
    document.addEventListener('visibilitychange', saveIfHidden);
    window.addEventListener('pagehide', save);
    return () => {
      document.removeEventListener('visibilitychange', saveIfHidden);
      window.removeEventListener('pagehide', save);
    };
  }, []);
  const restart = () => {
    const status = checkpointSession.clear();
    if (status !== 'saved') {
      setCheckpointStatus(status === 'conflict' ? status : 'saved');
      setRestartFailed(status !== 'conflict');
      return false;
    }
    restarting.current = true;
    window.location.reload();
    return true;
  };
  const resume = () => {
    const checkpoint = checkpointSession.read();
    setCheckpointStatus('saved');
    if (checkpoint) {
      const bridge=readGameReturn();
      updateLegacyReview(needsLegacyDecision(checkpoint,matchesGameLaunch(bridge) ? bridge : launchInfo));
      // Resuming an audible room needs the same browser gesture as starting one.
      unlockAudioOnStart();
      completion=checkpoint.completion;
      attemptId=completion?.id ?? checkpoint.attemptId;
      app.restore(checkpoint);
      saveCheckpoint(app.checkpoint());
    }
    setResumeAvailable(false);
    setRestartFailed(false);
  };
  function recordLegacyResult() {
    if(!legacyReadOnly.current || !confirm('บันทึกเฉพาะเมื่อผลนี้ยังไม่เคยเข้ารอบเรียน หากเคยบันทึกแล้วอาจนับเวลาเดิมซ้ำ ต้องการบันทึกผลนี้ไหม?')) return;
    const bridge=readGameReturn();
    if(!bridge?.roundId || bridge.roundId!==launchInfo?.roundId
      || bridge.student.studentId!==launchInfo.student.studentId || bridge.pendingResult) {
      setLegacyIssue('unavailable');
      return;
    }
    // Don't allow recording unless the checkpoint can retain this decision and
    // its receipt. A retry after a refresh can then never count it twice.
    const status=checkpointSession.save(checkpointWithReceipt(app.checkpoint()));
    if(status!=='saved') { setLegacyIssue(status); return; }
    setLegacyIssue(null);
    saving.current=Promise.resolve(false);
    updateLegacyReview(false);
  }
  useEffect(() => {
    if (mission.id !== 'CASE_SUMMARY' || !launchedFromWeb || legacyReview || legacyReadOnly.current) return;
    const checkpoint = checkpointWithReceipt(app.checkpoint());
    let result: GameResult = {
      ...stageResults(checkpoint),
      caseId: activeCase.scenarios[0]?.id ?? activeCase.id,
      medals: skillMedals(app.chart).filter(item => item.done).map(item => item.id),
      patientComparison: {before:{...activeCase.initialVitals}, after:{...app.vitals.current}},
      completedAt: checkpoint.completion!.at,
      durationMs: app.score.data.completionTime ?? app.elapsed,
      attempts: app.score.data.attempts,
      mistakes: app.score.data.mistakeCount,
      hints: app.score.data.hintCount,
      scorePolicy: app.score.data.scorePolicy ?? 'legacy-v1',
      ...(app.score.data.breakdown ? { breakdown: structuredClone(app.score.data.breakdown) } : {}),
      findings: app.chart.map(entry => entry.id), practiceAnswers: [...app.practiceAnswers],
      clinicalStatus: activeCase.clinicalStatus,
      demoScore: activeCase.gradable ? app.score.total : null,
      scoreStatus: activeCase.gradable ? 'demo' : 'unscored',
    };
    if(retry&&previous)result=replaceStage(previous,retry,checkpoint,result.completedAt);
    const prepared=pendingRetry ?? {result,elapsedSeconds:checkpoint.elapsed/1000,completionId:checkpoint.completion!.id};
    resultDraft.current=prepared;
    trySave.current=async()=>{
      if(savingNow.current)return;
      const bridge=readGameReturn();
      if(!bridge || !matchesGameLaunch(bridge)) {
        saving.current=Promise.resolve(false);
        setHandoffPending(false);
        setSaveFailed(bridge ? 'handoff' : 'storage');
        return;
      }
      const staged=bridge.pendingResult;
      const pendingResult=staged && prepared.completionId && staged.completionId===prepared.completionId
        ? staged : prepared;
      resultDraft.current=pendingResult;
      const finished=pendingResult.result;
      const owner=bridge.roundId?runKey(bridge.gameStorageId ?? bridge.roundId):bridge.student.studentId;
      const write=async()=>{
        let combined=keepPreferredCase(readResults(owner,bridge.telemetry),finished);
        let returned={...bridge,retryStage:undefined,pendingResult:undefined as typeof bridge.pendingResult};
        if(bridge.roundId){
          const saved=await loadRound(bridge.roundId);
          if(!saved || saved.owner!==bridge.student.studentId)throw Error('Missing round');
          // A handoff refreshed while the game is open does not authorize
          // writing onto a newer course snapshot.
          const committed=await saveCaseReturn(saved,pendingResult,launchInfo?.roundRevision ?? 0,bridge.retryStage);
          combined=committed.telemetry.caseResults ?? {};
          returned={...returned,roundRevision:committed.writeRevision,telemetry:committed.telemetry};
        } else {
          returned={...returned,telemetry:{...bridge.telemetry,gameResult:finished,caseResults:combined}};
        }
        saveResults(owner,combined);
        if (!hasCompletedCase(results) && hasCompletedCase(combined)) setUnlocked(true);
        setResults(combined);
        if(matchesGameLaunch(readGameReturn())){
          if(retry){restarting.current=true;checkpointSession.clear()}
          writeGameReturn(returned);
          if(retry)window.location.replace(courseStageUrl('RESULTS_DASHBOARD'));
        }
      };
      savingNow.current=true;
      // If checkpoint access was previously blocked too, preserve this same
      // completion before retrying the course write.
      saveCheckpoint(checkpoint);
      saving.current=write().then(()=>{
        setSaveFailed(null);
        setHandoffPending(false);
        return true;
      },error=>{
        // Only stage a pending result against the handoff that launched it.
        setHandoffPending(Boolean(bridge.roundId && matchesGameLaunch(readGameReturn())
          && writeGameReturn({...bridge,roundRevision:launchInfo?.roundRevision,pendingResult})));
        setSaveFailed(error instanceof RoundConflict?'conflict':'storage');
        return false;
      }).finally(()=>{savingNow.current=false});
      try { sessionStorage.setItem('cardiosim.game.result.v1', JSON.stringify(finished)); } catch { /* In-memory summary remains available. */ }
      await saving.current;
    };
    void trySave.current();
  }, [mission.id, legacyReview]);
  const returnToPostTest = async () => {
    if(!await saving.current)return;
    const stage = hasCompletedCase(results) ? 'POSTTEST' : 'SCENARIO_SELECT';
    window.location.assign(courseStageUrl(stage));
  };

  const skinStyle = {
    '--skin-btn-idle': `url("${ASSETS.ui.caseButtonIdle}")`,
    '--skin-btn-hover': `url("${ASSETS.ui.caseButtonHover}")`,
    '--skin-btn-pressed': `url("${ASSETS.ui.caseButtonPressed}")`,
    '--skin-gold-banner': `url("${ASSETS.handover.bannerGold}")`,
    '--skin-gold-fill': `url("${ASSETS.handover.progressBarGold}")`,
    '--skin-card-sky': `url("${ASSETS.ui.caseCards.card1}")`,
    '--skin-card-aqua': `url("${ASSETS.ui.caseCards.card4}")`,
    '--skin-cert-frame': `url("${ASSETS.ui.certificateFrame}")`,
  } as React.CSSProperties;

  const comfortPatient = () => {
    (game.current?.scene.getScene('PatientRoomScene') as PatientRoomScene | undefined)?.comfort();
    sound.cue('success');
    setPatientSpeech(activeCase.scenarios[0].id === 'case-02' ? '“ขอบคุณครับ รู้สึกดีขึ้นมากเลย”' : '“ขอบคุณค่ะ รู้สึกดีขึ้นมากเลย”');
  };
  const showNurse2Host = (mission.kind === 'intro' || mission.kind === 'interaction' || mission.id === 'PATIENT_STABILIZED') && !debug;
  const nurse2Mood = interactionToast?.success === false || (emergency && !interactionToast)
    ? 'alert'
    : interactionToast?.success || app.patient.state.animation === 'recovering'
      ? 'celebrate'
      : app.tools.dragging || Boolean(app.interaction.pending)
        ? 'focused'
        : 'calm';
  const nurse2Pose: 'greet' | 'consult' | 'vitals' | 'careplan' =
    mission.kind === 'intro'
      ? 'greet'
      : emergency || mission.id.startsWith('ABC')
        ? 'vitals'
        : app.tools.dragging || Boolean(app.interaction.pending)
          ? 'consult'
          : 'careplan';
  const activeToolId = app.interaction.pending?.objective.tool ?? app.tools.selected ?? (onboardingActive ? nextTool?.id : undefined);
  const nurseTool = availableTools.find(tool => tool.id === activeToolId);
  const nurse2Speaking = Boolean(
    interactionToast ||
    app.patient.state.animation === 'recovering' ||
    (mission.kind === 'interaction' && app.feedback.text && app.feedback.text !== mission.description),
  );
  const nurse2HintText =
    mission.id === 'PATIENT_STABILIZED' ? (second ? 'ผู้ป่วยพูดคุยได้ดีขึ้นแล้วค่ะ ลองเทียบชีพจรกับตอนแรกรับนะคะ' : 'ผู้ป่วยหอบน้อยลงแล้วค่ะ ลองเทียบค่าออกซิเจนก่อนและหลังดูแลนะคะ') :
    mission.kind === 'intro'
      ? 'รับช่วงต่อเวรแล้วค่ะ! ตรวจสอบสัญญาณชีพแรกรับแล้วกดเริ่มดูแลผู้ป่วยได้เลยค่ะ'
      : mission.kind === 'interaction' &&
          !patientSpeech &&
          !interactionToast &&
          app.feedback.text === mission.description &&
          !onboardingActive
        ? app.patient.state.condition === 'critical'
          ? 'สัญญาณชีพทรุดลง รีบประเมินตามขั้นตอน ABC ค่ะ'
          : 'แตะเครื่องมือแล้วแตะจุดตรวจ หรือลากไปที่ผู้ป่วยได้ค่ะ'
        : undefined;
  const savedCheckpoint = resumeAvailable && mission.id === 'CASE_INTRO' ? readCheckpoint(activeCase) : null;
  const savedMissionTitle = savedCheckpoint
    ? activeCase.missions.find(item => item.id === savedCheckpoint.mission)?.title.replace(/\n/g, ' ') ?? 'จุดบันทึกล่าสุด'
    : '';

  return <Playback.Provider value={{clip,paused:paused || chartOpen || labOpen || hidden}}><div className="app-shell storybook-game" style={skinStyle}>
    {app.cuffPoint && <PressureGame onCue={cue => sound.cue(cue)} reading={`${app.vitals.current.bpSystolic}/${app.vitals.current.bpDiastolic}`} onClose={record => app.closeCuff(record)} />}
    {checkpointStatus==='conflict'&&!saveFailed&&<div className="resume-banner" role="alert">
      <span>จุดบันทึกเปลี่ยนในแท็บอื่น แท็บนี้จะไม่บันทึกทับ</span>
      <button onClick={() => { if (confirm('โหลดข้อมูลล่าสุดแทนรอบในแท็บนี้ไหม? ความคืบหน้าที่ยังไม่ได้บันทึกจะหายไป')) window.location.reload(); }}>โหลดข้อมูลล่าสุด</button>
      {mission.id !== 'CASE_INTRO' && <button onClick={downloadDraft}>สำรองข้อมูล</button>}
    </div>}
    {checkpointStatus==='unavailable'&&!saveFailed&&<div className="resume-banner checkpoint-retry" role="alert">
      <span>{checkpointRetried ? 'ยังบันทึกจุดเล่นต่อไม่ได้' : 'บันทึกจุดเล่นต่อไม่ได้'} ตรวจพื้นที่ว่าง</span>
      <button onClick={() => { setCheckpointRetried(true); saveCheckpoint(app.checkpoint()); }}>ลองบันทึกอีกครั้ง</button>
      <button className="start-fresh" onClick={downloadDraft}>ดาวน์โหลดสำเนา</button>
    </div>}
    {saveFailed==='storage'&&<div className="resume-banner" role="alert">บันทึกผลไม่สำเร็จ ตรวจสิทธิ์จัดเก็บหรือพื้นที่ว่างแล้วลองอีกครั้ง <button onClick={()=>void trySave.current()}>ลองอีกครั้ง</button><button onClick={downloadDraft}>สำรองข้อมูล</button></div>}
    {saveFailed==='handoff'&&<div className="resume-banner" role="alert">
      <span>รอบเรียนไม่ตรงกับเคสที่เปิดไว้ จึงไม่ได้บันทึกผลนี้</span>
      <button onClick={()=>void trySave.current()}>ลองอีกครั้ง</button><button onClick={downloadDraft}>สำรองข้อมูล</button>
    </div>}
    {saveFailed==='conflict'&&<div className="resume-banner" role="alert">
      <span>รอบเรียนมีข้อมูลใหม่จากอีกแท็บ ผลเคสนี้ยังไม่ได้บันทึก</span>
      <button onClick={downloadDraft}>สำรองข้อมูล</button>
      {handoffPending&&<button onClick={()=>window.location.assign(courseStageUrl('SCENARIO_SELECT'))}>กลับรอบเรียน</button>}
    </div>}
    {restartFailed && !savedCheckpoint && <div className="resume-banner" role="alert">ลบจุดบันทึกไม่ได้ ตรวจสิทธิ์จัดเก็บข้อมูลแล้วลองเล่นซ้ำอีกครั้ง</div>}
    <GameHud caseId={activeCase.scenarios[0]?.id.toUpperCase() ?? activeCase.id.toUpperCase()} missions={activeCase.missions} missionIndex={app.mission.index} missionPhase={mission.phase} emergency={emergency} patientCondition={app.patient.state.condition} score={app.score.total} penalty={penalty} gradable={activeCase.gradable} streak={streak} elapsedLabel={fmtTime(app.elapsed)} mistakeCount={app.score.data.mistakeCount} audioEnabled={audio} paused={paused} debug={debug} volume={volume} recallVolume={recallVolume} onVolumeCommit={commitVolume} onToggleAudio={action => void toggleAudio(true, action)} onVolumeChange={changeVolume}
      onTogglePause={trigger => { pauseOpener.current = trigger; setPaused(true); }} />
    <StageScoreNotice result={mission.kind === 'summary' ? null : stageScore} onDone={() => setStageScore(null)} />
    <StageClearStamp result={mission.kind === 'summary' || stageScore?.stage === 5 ? null : stageScore} />
    <div className="case-bar"><div><span className="eyebrow">PATIENT CARE / {activeCase.scenarios[0]?.id.toUpperCase()}</span><h1>{activeCase.title}</h1></div><div className="case-progress"><span>CASE PROGRESS <b>{app.progress}%</b></span><div className="progress-track"><i style={{ width: `${Math.max(4, app.progress)}%` }} /></div></div><span className="demo-tag">{activeCase.clinicalStatus}</span></div>
    <main className={`presentation-${presentation}`} data-action-owner={primaryAction.owner} data-mistakes={app.score.data.mistakeCount} data-attempts={app.score.data.attempts} data-ecg-placed={app.ecg.placed.size} data-ecg-confirmed={app.ecg.confirmed} data-patient-targets={JSON.stringify(activeCase.hotspots)} data-mission={mission.id} data-game-paused={app.paused} data-interaction-pending={Boolean(app.interaction.pending)} data-decision-confirmed={app.mission.decisionConfirmed} data-decision-count={app.mission.decisions.length} data-ecg-layout={mission.kind === 'placement' ? JSON.stringify(activeCase.ecg.layout) : undefined} data-ecg-targets={mission.kind === 'placement' ? JSON.stringify(activeCase.ecg.targets) : undefined}><section className={`simulation ${mission.kind === 'placement' ? 'ecg-placement' : ''}`}><div className="room-topline"><span><span className="live-dot" /> PATIENT ROOM <b>01</b></span><span>OBSERVE · ASSESS · RESPOND</span></div><div className={`room-stage ${emergency ? 'emergency-room' : ''} ${app.patient.state.animation === 'recovering' ? 'recovery-room' : ''} ${mission.kind === 'placement' ? 'ecg-room' : ''}`}><div className="phaser-host" ref={host} />{emergency && <div className="crisis-vignette" aria-hidden="true" />}<PatientHotspotLayer completedSpot={interactionToast?.success ? mission.objectives?.find(o=>o.id===Array.from(app.mission.completed).pop())?.target : undefined} visibleTargetIds={mission.objectives?.filter(o => !app.mission.completed.has(o.id)).map(o => o.target) ?? []} validTargetIds={activeCase.hotspots.filter(target => app.tools.selected && app.previewAt(target).outcome === 'valid').map(target => target.id)} hotspots={activeCase.hotspots} active={mission.kind === 'interaction'} dragging={app.tools.dragging} debug={debug} tutorialTargetId={onboardingActive ? onboardingTarget?.id : undefined} selectedTool={app.tools.selected ? app.tools.get(app.tools.selected) : undefined} pendingProgress={app.interaction.pending ? { targetId: app.interaction.pending.objective.target, progress: app.interaction.pending.total > 0 ? Math.min(1, Math.max(0, 1 - app.interaction.pending.remaining / app.interaction.pending.total)) : 1 } : null} onActivate={point => app.useAt(point)} />{mission.id === 'PATIENT_STABILIZED' && !app.paused && <ComfortTouch hotspots={activeCase.hotspots} onComfort={comfortPatient}/>}{interactionToast && <div key={interactionToast.id} className={`interaction-toast ${interactionToast.success ? 'success' : 'error'}`} role="status" aria-live="polite">{interactionToast.success ? <Check size={18} /> : <X size={18} />}<span>{interactionToast.text}</span></div>}{patientSpeech && <div className="patient-vn-speech" role="status" aria-live="polite"><span className="speech-speaker">ผู้ป่วย</span><p>{patientSpeech}</p></div>}{mission.id === 'PATIENT_STABILIZED' && (
      <RecoveryPlaque
        measure={second ? 'ชีพจร' : 'ออกซิเจนในเลือด'}
        comparison={second ? `${fmtVital(activeCase.initialVitals.hr)} → ${fmtVital(app.vitals.current.hr)} bpm` : `${fmtVital(activeCase.initialVitals.spo2, '%')} → ${fmtVital(displayedVitals.spo2, '%')}`}
        duration={mission.minDuration ?? 0}
        elapsed={app.mission.phaseElapsed}
        ready={app.canContinue}
        label={primaryLabel}
        onContinue={mainAction}
      />
    )}<PatientMonitor emergency={emergency} gradable={activeCase.gradable} pulse={monitorPing} trace={monitorTrace} vitals={displayedVitals} />{mission.kind === 'intro' && <div className="room-caption"><span className="caption-icon"><HeartPulse size={18} /></span><div><b>{app.patient.state.condition === 'critical' ? 'ผู้ป่วยมีอาการทรุดลง' : app.patient.state.condition === 'stable' ? 'ผู้ป่วยตอบสนองต่อการดูแล' : 'ผู้ป่วยพร้อมรับการประเมิน'}</b><span>ดูข้อมูลภารกิจเพื่อเริ่มดูแล</span></div></div>}<span className="room-watermark">CARDIOSIM / ORIGINAL SIMULATION ART</span>{mission.kind === 'transition' && app.patient.state.animation !== 'recovering' && <EmergencySweep />}{mission.kind === 'transition' && app.patient.state.animation !== 'recovering' && <div className="room-alert" role="status"><EmergencyArt /><span className="emergency-copy"><strong>ฉุกเฉิน · ผู้ป่วยทรุดลง</strong>
        <span>{second?'ชีพจรเร็วขึ้น ความดันกำลังลดลง':'ผู้ป่วยหอบมากขึ้น สังเกตค่าออกซิเจน'}</span>
        <small>พี่พยาบาล · ดูสัญญาณชีพแล้วเตรียมประเมิน ABC กันค่ะ</small></span></div>}{debug && <div className="debug-panel"><b><Bug size={12} /> LIVE DEBUG</b><span>MISSION · {mission.id}</span><span>PATIENT · {app.patient.state.condition} / {app.patient.state.breathing}</span><span>TOOL · {app.tools.selected ?? 'none'}</span><span>VITAL · HR {fmtVital(app.vitals.current.hr)} · SpO₂ {fmtVital(displayedVitals.spo2, '%')}</span>{app.bus.logs.slice(0, 4).map((event, index) => <small key={`${event.at}-${index}`}>{event.type} · {event.detail}</small>)}</div>}</div>
      {mission.kind === 'interaction' && <MedicalToolTray onOpenLab={() => setLabOpen(true)} onOpenChart={() => setChartOpen(true)} engine={app} findingsCount={app.chart.length} tools={availableTools} selectedId={app.tools.selected} dragging={app.tools.dragging} interactive={true} tutorial={tutorial} onPointerDown={startDrag} onClick={(tool, event) => { if (event.detail === 0) app.selectTool(tool.id); }} />}
      {showNurse2Host && <div className={`nurse2-stage-host ${mission.kind === 'intro' ? 'is-intro' : 'is-room'}`} aria-hidden="true">
        {nurseTool && <NurseToolNote key={nurseTool.id} tool={nurseTool} />}
        {nurse2HintText && <div className="nurse2-vn-bubble"><span>พยาบาลผู้ช่วย</span><p>{nurse2HintText}</p></div>}
        <NurseEmote mood={mission.kind === 'intro' ? 'calm' : nurse2Mood} />
        <AnimatedNurse2 mood={nurse2Mood} pose={nurse2Pose} speaking={Boolean(nurse2HintText) || nurse2Speaking} line={nurse2HintText ?? interactionToast?.text ?? feedbackText} />
      </div>}</section>
      {mission.kind === 'placement' && <ECGMobileProcedure preparation={app.ecg.preparation} preparationSelection={app.ecg.preparationSelection} onSelectPreparation={id => app.selectECGPreparation(id)} onCompletePreparation={() => app.completeECGPreparation()} hintsVisible={app.hints.visible} targets={activeCase.ecg.targets} layout={activeCase.ecg.layout} onPreparationTouch={() => sound.cue('tool-contact')} imageSrc={activeCase.assets.ecgChest} placements={app.ecg.placements} validated={app.ecg.validated} confirmed={app.ecg.confirmed} onRemove={id => app.removeLead(id)} placed={app.ecg.placed} selected={app.ecg.selected} feedback={{ ...app.feedback, text: !app.ecg.preparationReady && app.feedback.text === mission.description ? '' : feedbackText }} hintPenalty={hintCost(app)} canContinue={app.canContinue} onDragStart={startLeadDrag} onSelect={clickLead} onCancelSelection={cancelLeadSelection} onTarget={clickLeadTarget} onHint={() => app.hint()} onChart={() => setChartOpen(true)} onConfirm={mainAction} />}
      {mission.id === 'PATIENT_INFORMATION' && app.mission.completed.has('history') &&
        <Interview engine={app} onFinish={mainAction} />}
      <IOCalculationContext.Provider value={app}><MissionPanel
        engine={app}
        feedbackText={feedbackText}
        lastStage={lastStage}
        presentation={presentation}
        isOpen={missionPanelOpen}
        interactionToastActive={Boolean(interactionToast)}
        emergency={emergency}
        elapsedLabel={fmtTime(app.score.data.completionTime ?? app.elapsed)}
        emergencyElapsedLabel={fmtTime(app.emergency.elapsed)}
        primaryLabel={primaryLabel}
        nextObjective={nextObjective}
        nextTool={nextTool}
        nextHotspot={nextHotspot}
        nextToolIcon={nextTool ? toolIcons[nextTool.icon] : undefined}
        onToggle={() => setMissionPanelPreference({ missionId: mission.id, open: !missionPanelOpen })}
        onMainAction={mainAction}
        onHint={() => app.hint()}
        onOpenChart={() => setChartOpen(true)}
        onRestart={restart}
        savedRound={savedCheckpoint ? { title: savedMissionTitle, onResume: resume } : undefined}
        unlocked={unlocked} results={results}
        onPostTest={launchedFromWeb && !saveFailed && !legacyReview ? returnToPostTest : undefined}
        resultRecovery={legacyReview ? <section className="review-list" aria-label="ผลจากจุดบันทึกเดิม">
          <strong>กำลังดูผลเดิมโดยไม่บันทึก</strong>
          <p>{results[currentKey]
            ? 'มีผลของเคสนี้อยู่ในรอบเรียนแล้ว การบันทึกจุดเดิมอาจนับเวลาเดิมซ้ำ'
            : 'จุดบันทึกเก่านี้ไม่มีข้อมูลยืนยันว่าเคยบันทึกผลเข้ารอบเรียนแล้วหรือยัง'}</p>
          <div className="result-actions">
            <button type="button" onClick={()=>window.location.assign(courseStageUrl('SCENARIO_SELECT'))}>กลับรอบเรียนโดยไม่บันทึก</button>
            <button type="button" onClick={recordLegacyResult}>บันทึกผลจากจุดเล่นต่อนี้</button>
          </div>
          {legacyIssue && <p role="alert">{legacyIssue==='conflict'
            ? 'จุดบันทึกเปลี่ยนในแท็บอื่น ไม่ได้บันทึกผลนี้'
            : 'เตรียมบันทึกไม่ได้ ตรวจสิทธิ์จัดเก็บหรือพื้นที่ว่างแล้วลองอีกครั้ง ผลเดิมยังอยู่'}</p>}
        </section> : undefined}
        onStartNormal={() => { unlockAudioOnStart(); app.next(); }}
        onStartEmergency={() => app.startEmergencyStage()}
        onStartAnswerDrag={startAnswerDrag}
        onClickAnswer={clickAnswer}
        activitySteps={app.activitySteps}
        activityStepProgress={app.activityStepProgress}
        activityPlacements={app.activityPlacements}
        selectedActivityItemId={selectedActivityItemId}
        onAcknowledgeMissing={acknowledgeMissingActivity}
        onStartActivityStepDrag={startActivityStepDrag}
        onStepAction={(stepId, objectId, targetId) => app.performActivityStepAction(stepId, objectId, targetId)}
        onCompleteActivityStep={completeActivityStep}
        onPlaceSyringeTool={placeSyringeTool}
        onStartSyringeToolDrag={startSyringeToolDrag}
        onSetSyringeAmount={setSyringeAmount}
        onStartActivityItemDrag={startActivityItemDrag}
        onSelectActivityItem={selectActivityItem}
        onPlaceActivityItem={placeActivityItem}
      /></IOCalculationContext.Provider>{paused && !chartOpen && <PauseDialog opener={pauseOpener.current} volume={volume}
        caseLabel={currentKey.toUpperCase()} step={app.mission.index + 1} total={activeCase.missions.length}
        elapsedLabel={fmtTime(app.elapsed)}
        onVolumeChange={changeVolume} onVolumeCommit={commitVolume} onResume={() => setPaused(false)} />}</main>
    <footer><span><span className="live-dot" /> ห้องจำลองพร้อมใช้งาน</span><span>PHASER 3 <i /> MOUSE & TOUCH <i /> {debug ? 'DEBUG ENABLED' : 'DEMO BUILD 0.1'}</span></footer>
    {toolGhost && <div ref={toolGhostRef} className="tool-drag-ghost" style={{ left: toolGhost.x, top: toolGhost.y }} aria-hidden="true"><ToolCustomArt toolId={toolGhost.id} sprite={toolGhost.sprite} /><span>{toolGhost.name}</span></div>}
    {leadGhost && leadDrag.current && <svg className="lead-cable" aria-hidden="true" style={{stroke: activeCase.ecg.targets.find(lead => lead.id === leadDrag.current?.id)?.art?.color}}>
      <path ref={cable} d={leadCurve(leadDrag.current, leadGhost.x, leadGhost.y)} />
    </svg>}
    {leadGhost && <div ref={leadGhostRef} className="lead-ghost" style={{ left: leadGhost.x, top: leadGhost.y }}>{leadGhost.art && <img src={leadGhost.art} alt="" />}{leadGhost.label}</div>}{answerGhost && <div ref={answerGhostRef} className="answer-ghost" style={{ left: answerGhost.x, top: answerGhost.y }}>{answerGhost.label}</div>}{stationGhost && <div ref={stationGhostRef} className="answer-ghost station-ghost" style={{ left: stationGhost.x, top: stationGhost.y }}><FluidDragArt item={stationDrag.current?.kind === 'io-item' ? app.mission.current.activity?.items?.find(item => item.id === stationDrag.current?.id) : undefined}/>{stationGhost.label}</div>}
    {labOpen && <LabResultsModal onClose={() => setLabOpen(false)} />}
    {chartOpen && (
      <PatientChartModal
        caseId={currentKey}
        missions={activeCase.missions}
        entries={displayedChart}
        bookmark={chartBookmark}
        formatVitals={fmtVitals}
        onClose={() => setChartOpen(false)}
      />
    )}
  </div></Playback.Provider>;
}
createRoot(document.getElementById('root')!).render(<App />);
