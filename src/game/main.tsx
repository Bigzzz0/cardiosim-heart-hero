import { ASSETS } from '../constants/assets';
import { EmergencyArt } from './components/EmergencyArt';
import { AnimatedNurse2 } from './components/AnimatedNurse2';
import { AnimatedClinicProp, type ClinicPropKind } from './components/AnimatedClinicProp';
import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import Phaser from 'phaser';
import { ArrowLeft, Bug, Check, ClipboardList, HeartPulse, Pause, Play, X } from 'lucide-react';
import { CaseEngine } from './core/CaseEngine';
import { clearCheckpoint, parseCheckpoint, readCheckpoint, readCheckpointSavedAt, saveCheckpoint } from './core/checkpoint';
import { getCurrentSession } from '../services/authService';
import { isSupabaseConfigured } from '../services/supabaseClient';
import {
  canonicalCaseId,
  clearCloudCaseCheckpoint,
  loadCaseProgress,
  pickNewerCheckpoint,
  upsertCaseCheckpoint,
  upsertCaseGameResult,
} from '../services/cloudPersistenceService';
import { getGameCase } from './cases';
import { readGameReturn, writeGameReturn } from '../types/cardioGameBridge';
import { AudioSystem } from './systems/AudioSystem';
import { PatientRoomScene } from './scenes/PatientRoomScene';
import type { ChartSection, MedicalTool, VitalSigns } from './types';
import type { GameResult } from '../types/game';
import { ECGMobileProcedure } from './components/ECGMobileProcedure';
import { GameHud } from './components/GameHud';
import { MissionPanel } from './components/MissionPanel';
import { presentationFor, primaryActionFor } from './presentation';
import { MedicalToolTray, ToolCustomArt } from './components/MedicalToolTray';
import { PatientChartModal } from './components/PatientChartModal';
import { PatientHotspotLayer } from './components/PatientHotspotLayer';
import { PatientMonitor } from './components/PatientMonitor';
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

const activeCase = getGameCase(new URLSearchParams(location.search).get('case'));
const launchedFromWeb = new URLSearchParams(location.search).get('from') === 'web';
const app = new CaseEngine(activeCase);
const sound = new AudioSystem();
const debug = new URLSearchParams(location.search).get('debug') === 'true';
function fmtTime(ms: number) { const seconds = Math.floor(ms / 1000); return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`; }
function fmtVital(value: number | null, unit = '') { return value === null ? '—' : `${Math.round(value)}${unit}`; }
function fmtVitals(value: VitalSigns) { return `BP ${fmtVital(value.bpSystolic)}/${fmtVital(value.bpDiastolic)} · HR ${fmtVital(value.hr)} · RR ${fmtVital(value.rr)} · SpO₂ ${fmtVital(value.spo2, '%')}`; }
function useGame() { useSyncExternalStore(app.subscribe, app.snapshot, app.snapshot); }

function capturePointer(event: React.PointerEvent<HTMLElement>) {
  try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* Synthetic browser-test pointers are not active DOM pointers. */ }
}

function App() {
  useGame();
  const host = useRef<HTMLDivElement>(null);
  const game = useRef<Phaser.Game | null>(null);
  const drag = useRef<{ id: string; x: number; y: number; pointerId: number } | null>(null);
  const answerDrag = useRef<{ id: string; x: number; y: number; pointerId: number } | null>(null);
  const leadDrag = useRef<{ id: string; x: number; y: number; pointerId: number } | null>(null);
  const stationDrag = useRef<{ kind: 'medication-step' | 'io-item' | 'syringe-tool'; id: string; x: number; y: number; pointerId: number } | null>(null);
  const skipAnswerClick = useRef(false);
  const skipLeadClick = useRef(false);
  const skipStationClick = useRef<'medication-step' | 'syringe-tool' | 'io-item' | null>(null);
  const capturedTarget = useRef<{ element: HTMLElement; pointerId: number } | null>(null);
  const toolGhostRef = useRef<HTMLDivElement | null>(null);
  const answerGhostRef = useRef<HTMLDivElement | null>(null);
  const leadGhostRef = useRef<HTMLDivElement | null>(null);
  const stationGhostRef = useRef<HTMLDivElement | null>(null);
  const audioManuallyToggled = useRef(false);
  const activityProgressSaveTimer = useRef<number | null>(null);
  const cloudUserIdRef = useRef<string | null>(null);
  const cloudSaveTimerRef = useRef<number | null>(null);
  const cloudDirtyRef = useRef(false);
  const [cloudRestoredFromRemote, setCloudRestoredFromRemote] = useState(false);
  const [cloudSyncState, setCloudSyncState] = useState<'none' | 'saving' | 'synced' | 'error'>('none');
  const [chartOpen, setChartOpen] = useState(false);
  const [paused, setPaused] = useState(false);
  const [audio, setAudio] = useState(false);
  const [volume, setVolume] = useState(.22);
  const [resumeAvailable, setResumeAvailable] = useState(false);
  const [answerGhost, setAnswerGhost] = useState<{ label: string; x: number; y: number } | null>(null);
  const [leadGhost, setLeadGhost] = useState<{ label: string; x: number; y: number; art?: string } | null>(null);
  const [stationGhost, setStationGhost] = useState<{ label: string; x: number; y: number } | null>(null);
  const [toolGhost, setToolGhost] = useState<{ id: string; name: string; sprite?: string; x: number; y: number } | null>(null);
  const [selectedActivityItemId, setSelectedActivityItemId] = useState<string | null>(null);
  const [missionPanelPreference, setMissionPanelPreference] = useState<{ missionId: string; open: boolean } | null>(null);
  const [interactionToast, setInteractionToast] = useState<{ id: number; success: boolean; text: string } | null>(null);
  const [streak, setStreak] = useState(0);
  const [monitorPing, setMonitorPing] = useState(false);
  const [patientSpeech, setPatientSpeech] = useState<string | null>(null);

  useEffect(() => {
    setResumeAvailable(Boolean(readCheckpoint(activeCase)));
    const canonicalId = canonicalCaseId(activeCase.scenarios[0]?.id ?? activeCase.id);

    const flushCloudCheckpoint = async () => {
      const userId = cloudUserIdRef.current;
      if (!userId || app.mission.current.id === 'CASE_INTRO') return;
      cloudDirtyRef.current = false;
      setCloudSyncState('saving');
      const ok = await upsertCaseCheckpoint(userId, canonicalId, app.checkpoint());
      setCloudSyncState(ok ? 'synced' : 'error');
    };

    const scheduleCloudCheckpoint = (immediate = false) => {
      if (!cloudUserIdRef.current || app.mission.current.id === 'CASE_INTRO') return;
      cloudDirtyRef.current = true;
      if (immediate) {
        if (cloudSaveTimerRef.current !== null) {
          window.clearTimeout(cloudSaveTimerRef.current);
          cloudSaveTimerRef.current = null;
        }
        void flushCloudCheckpoint();
        return;
      }
      if (cloudSaveTimerRef.current !== null) return;
      cloudSaveTimerRef.current = window.setTimeout(() => {
        cloudSaveTimerRef.current = null;
        if (cloudDirtyRef.current) void flushCloudCheckpoint();
      }, 4000);
    };

    let cancelledCloudInit = false;
    if (isSupabaseConfigured()) {
      void (async () => {
        const session = await getCurrentSession();
        if (cancelledCloudInit || !session?.user) return;
        cloudUserIdRef.current = session.user.id;
        setCloudSyncState('synced');

        const cloudRecord = await loadCaseProgress(session.user.id, canonicalId);
        if (cancelledCloudInit) return;

        const localCheckpoint = readCheckpoint(activeCase);
        const localSavedAt = readCheckpointSavedAt(activeCase.id);
        const cloudCheckpoint = cloudRecord?.checkpointJson
          ? parseCheckpoint(JSON.stringify(cloudRecord.checkpointJson), activeCase)
          : null;

        const chosen = pickNewerCheckpoint(
          localCheckpoint,
          localSavedAt,
          cloudCheckpoint,
          cloudRecord?.updatedAt,
        );

        if (chosen.source === 'cloud' && chosen.checkpoint) {
          const cloudEpoch = cloudRecord?.updatedAt ? Date.parse(cloudRecord.updatedAt) : Date.now();
          saveCheckpoint(chosen.checkpoint, Number.isFinite(cloudEpoch) ? cloudEpoch : Date.now());
          setResumeAvailable(true);
          setCloudRestoredFromRemote(true);
        } else if (chosen.source === 'local' && chosen.checkpoint && !cloudCheckpoint) {
          void upsertCaseCheckpoint(session.user.id, canonicalId, chosen.checkpoint);
        }
      })();
    }

    const onVisibilityOrHide = () => {
      if (document.visibilityState === 'hidden' && cloudDirtyRef.current) {
        void flushCloudCheckpoint();
      }
    };
    window.addEventListener('pagehide', onVisibilityOrHide);
    document.addEventListener('visibilitychange', onVisibilityOrHide);
    let dragMoveHandler: ((event: PointerEvent) => void) | null = null;
    let dragUpHandler: ((event: PointerEvent) => void) | null = null;
    let dragDownHandler: ((event: PointerEvent) => void) | null = null;
    let interactionToastTimer: number | undefined;
    let monitorPingTimer: number | undefined;
    let speechTimer: number | undefined;
    let interactionToastSequence = 0;
    const captureDragDown = (event: PointerEvent) => dragDownHandler?.(event);
    const captureDragMove = (event: PointerEvent) => dragMoveHandler?.(event);
    const captureDragUp = (event: PointerEvent) => dragUpHandler?.(event);
    // Register before Phaser so its canvas-level pointer handling cannot swallow a drag release.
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
            leadGhostRef.current.style.left = `${event.clientX}px`;
            leadGhostRef.current.style.top = `${event.clientY}px`;
          } else {
            const lead = activeCase.ecg.targets.find(item => item.id === heldLead.id);
            if (lead) { setLeadGhost({ label: lead.label, x: event.clientX, y: event.clientY, art: lead.art?.electrode }); }
          }
          document.body.classList.add('dragging');
        }
        return;
      }
      const heldAnswer = answerDrag.current;
      if (heldAnswer && heldAnswer.pointerId === event.pointerId) {
        if (Math.hypot(event.clientX - heldAnswer.x, event.clientY - heldAnswer.y) > 8) {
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
        }
        return;
      }
      const heldAnswer = answerDrag.current;
      if (heldAnswer && heldAnswer.pointerId === event.pointerId) {
        const didDrag = Math.hypot(event.clientX - heldAnswer.x, event.clientY - heldAnswer.y) > 8;
        answerDrag.current = null; setAnswerGhost(null); document.body.classList.remove('dragging');
        if (didDrag) {
          skipAnswerClick.current = true;
          window.setTimeout(() => { skipAnswerClick.current = false; }, 120);
          const slot = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-answer-slot]');
          if (slot?.dataset.answerSlot) app.chooseForSlot(slot.dataset.answerSlot, heldAnswer.id);
        }
        return;
      }
      const heldStationItem = stationDrag.current;
      if (heldStationItem && heldStationItem.pointerId === event.pointerId) {
        const didDrag = Math.hypot(event.clientX - heldStationItem.x, event.clientY - heldStationItem.y) > 8;
        stationDrag.current = null; setStationGhost(null); document.body.classList.remove('dragging');
        if (didDrag) {
          const draggedKind = heldStationItem.kind;
          skipStationClick.current = draggedKind;
          window.setTimeout(() => {
            if (skipStationClick.current === draggedKind) skipStationClick.current = null;
          }, 120);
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
      answerDrag.current = { id, x: event.clientX, y: event.clientY, pointerId: event.pointerId };
    };
    const onCancel = () => { releaseCapture(); drag.current = null; answerDrag.current = null; leadDrag.current = null; stationDrag.current = null; setToolGhost(null); setAnswerGhost(null); setLeadGhost(null); setStationGhost(null); document.body.classList.remove('dragging'); scene().setToolDragPoint(null); app.cancelToolDrag(); };
    const onLostCapture = () => { if (drag.current || answerDrag.current || leadDrag.current || stationDrag.current) onCancel(); };
    dragDownHandler = onDown; dragMoveHandler = onMove; dragUpHandler = onUp;
    window.addEventListener('pointercancel', onCancel); window.addEventListener('lostpointercapture', onLostCapture, true); window.addEventListener('blur', onCancel);
    const unsubscribe = app.bus.subscribe(event => {
      if (['MISSION_CHANGED', 'ASSESSMENT_RECORDED', 'ECG_LEAD_PLACED', 'ECG_CONFIRMED', 'ECG_LEAD_REMOVED', 'DECISION_SELECTED', 'DECISION_REMOVED', 'DECISION_CORRECT', 'WRONG_ACTION', 'HINT_REVEALED', 'ACTIVITY_OBJECT_CHANGED', 'ACTIVITY_STEP_TOOL_PLACED', 'ACTIVITY_STEP_COMPLETED', 'ACTIVITY_ITEM_PLACED', 'ACTIVITY_CONFIRMED', 'ACTIVITY_DRAFT_SAVED'].includes(event.type)) {
        saveCheckpoint(app.checkpoint());
        setResumeAvailable(true);
        scheduleCloudCheckpoint(event.type === 'MISSION_CHANGED' || event.type === 'ECG_CONFIRMED' || event.type === 'ACTIVITY_CONFIRMED');
      }
      if (event.type === 'MISSION_CHANGED') {
        if (interactionToastTimer !== undefined) window.clearTimeout(interactionToastTimer);
        setInteractionToast(null);
        setPatientSpeech(null);
        setSelectedActivityItemId(null);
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
        const text = rawText.replace(/^[✓✕×↺]\s*/, '');
        const room = host.current?.parentElement;
        const bounds = room?.getBoundingClientRect();
        const screenPoint = event.interaction.point ? scene().worldToClient(event.interaction.point) : null;
        const anchor = bounds && screenPoint ? {
          left: Phaser.Math.Clamp(screenPoint.x - bounds.left, window.innerWidth <= 760
            ? (room?.querySelector<HTMLElement>('.monitor')?.getBoundingClientRect().right ?? bounds.left) - bounds.left + Math.min(136, bounds.width * .4)
            : 190, bounds.width - (window.innerWidth <= 760 ? 124 : 190)),
          top: Phaser.Math.Clamp(screenPoint.y - bounds.top - 18, 72, bounds.height - 146),
        } : undefined;
        if (room && anchor) {
          room.style.setProperty('--interaction-toast-left', `${anchor.left}px`);
          room.style.setProperty('--interaction-toast-top', `${anchor.top}px`);
        }
        setInteractionToast({ id, success, text });
        if (interactionToastTimer !== undefined) window.clearTimeout(interactionToastTimer);
        interactionToastTimer = window.setTimeout(() => setInteractionToast(current => current?.id === id ? null : current), success ? 1850 : 2450);
      }
      if (event.type === 'TOOL_DRAG_STARTED') sound.cue('tool-pickup');
      if (event.type === 'INTERACTION_STARTED') { sound.cue('tool-contact'); if (event.detail === 'auscultation') sound.cue('auscultation'); }
      if (event.type === 'ASSESSMENT_RECORDED') {
        sound.cue('success');
        setStreak(value => value + 1);
        if (event.detail === 'history') {
          setPatientSpeech('“เมื่อคืนเหนื่อยหอบ นอนราบไม่ได้เลยค่ะ ขาก็บวมมากขึ้นด้วย...”');
          if (speechTimer !== undefined) window.clearTimeout(speechTimer);
          speechTimer = window.setTimeout(() => setPatientSpeech(null), 4600);
        }
        if (event.detail === 'bp' || event.detail === 'oxygen') {
          setMonitorPing(true);
          if (monitorPingTimer !== undefined) window.clearTimeout(monitorPingTimer);
          monitorPingTimer = window.setTimeout(() => setMonitorPing(false), 1850);
        }
      }
      if (event.type === 'ACTIVITY_STEP_TOOL_PLACED') sound.cue('tool-contact');
      if (event.type === 'ACTIVITY_STEP_COMPLETED' || event.type === 'ACTIVITY_CONFIRMED' || event.type === 'ACTIVITY_DRAFT_SAVED') {
        sound.cue('success');
        if (event.type === 'ACTIVITY_CONFIRMED') setStreak(value => value + 1);
      }
      if (event.type === 'WRONG_ACTION') { sound.cue('error'); setStreak(0); }
      if (event.type === 'DECISION_SELECTED' || event.type === 'ACTIVITY_OBJECT_CHANGED') sound.cue('tool-contact');
      if (event.type === 'ECG_LEAD_PLACED') sound.cue('tool-contact');
      if (event.type === 'ECG_CONFIRMED' || event.type === 'DECISION_CORRECT') { sound.cue('success'); setStreak(value => value + 1); }
      if (event.type === 'MISSION_CHANGED' && event.detail === 'EMERGENCY_TRANSITION') {
        scene().playEmergencyImpact();
        if (navigator.vibrate) navigator.vibrate([160, 100, 160]);
      }
    });
    const ticker = window.setInterval(() => {
      if (app.mission.current.id !== 'CASE_INTRO') {
        saveCheckpoint(app.checkpoint());
        if (cloudDirtyRef.current) void flushCloudCheckpoint();
      }
    }, 5000);
    const onKeys = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { onCancel(); app.selectTool(null); setChartOpen(false); setPaused(false); }
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLSelectElement) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === 'f' || event.key === 'F') {
        event.preventDefault();
        setChartOpen(prev => !prev);
        return;
      }
      if (event.key === 'h' || event.key === 'H') {
        event.preventDefault();
        app.hint();
        return;
      }
      const currentMission = app.mission.current;
      const activeToolIds = new Set(currentMission.kind === 'interaction'
        ? currentMission.objectives?.filter(objective => !app.mission.completed.has(objective.id)).map(objective => objective.tool) ?? []
        : []);
      const activeTools = activeCase.tools.filter(tool => activeToolIds.has(tool.id));
      const index = Number(event.key) - 1; if (index >= 0 && index < activeTools.length) app.selectTool(activeTools[index].id);
    };
    window.addEventListener('keydown', onKeys);
    return () => { cancelledCloudInit = true; if (cloudSaveTimerRef.current !== null) window.clearTimeout(cloudSaveTimerRef.current); window.removeEventListener('pagehide', onVisibilityOrHide); document.removeEventListener('visibilitychange', onVisibilityOrHide); unsubscribe(); window.clearInterval(ticker); if (activityProgressSaveTimer.current !== null) window.clearTimeout(activityProgressSaveTimer.current); if (interactionToastTimer !== undefined) window.clearTimeout(interactionToastTimer); if (monitorPingTimer !== undefined) window.clearTimeout(monitorPingTimer); if (speechTimer !== undefined) window.clearTimeout(speechTimer); window.removeEventListener('keydown', onKeys); dragDownHandler = null; dragMoveHandler = null; dragUpHandler = null; window.removeEventListener('pointerdown', captureDragDown, true); window.removeEventListener('pointermove', captureDragMove, true); window.removeEventListener('pointerup', captureDragUp, true); window.removeEventListener('pointercancel', onCancel); window.removeEventListener('lostpointercapture', onLostCapture, true); window.removeEventListener('blur', onCancel); instance.destroy(true); sound.dispose(); };
  }, []);
  useEffect(() => { app.paused = chartOpen || paused; app.refresh(); }, [chartOpen, paused]);
  useEffect(() => {
    if (!chartOpen && !paused) return;
    const dialog = document.querySelector<HTMLElement>(chartOpen ? '.chart-modal' : '.pause-card');
    if (!dialog) return;
    const restoreTarget = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const closeButton = dialog.querySelector<HTMLButtonElement>(chartOpen ? '.chart-header button' : '.primary');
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
  }, [chartOpen, paused]);

  const mission = app.mission.current;
  const presentation = presentationFor(mission);
  const defaultPanelOpen = presentation !== 'field' && presentation !== 'procedure';
  const missionPanelOpen = missionPanelPreference?.missionId === mission.id ? missionPanelPreference.open : defaultPanelOpen;
  const nextObjective = mission.objectives?.find(objective => !app.mission.completed.has(objective.id));
  const nextTool = nextObjective ? activeCase.tools.find(tool => tool.id === nextObjective.tool) : undefined;
  const nextHotspot = nextObjective ? activeCase.hotspots.find(hotspot => hotspot.id === nextObjective.target) : undefined;
  const emergency = app.emergency.alarm;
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
    event.preventDefault(); capturePointer(event); capturedTarget.current = { element: event.currentTarget, pointerId: event.pointerId }; skipAnswerClick.current = false; answerDrag.current = { id, x: event.clientX, y: event.clientY, pointerId: event.pointerId };
  };
  const startActivityStepDrag = (id: string, event: React.PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 || mission.kind !== 'decision' || app.mission.decisionConfirmed) return;
    event.preventDefault(); capturePointer(event); capturedTarget.current = { element: event.currentTarget, pointerId: event.pointerId }; skipStationClick.current = null;
    stationDrag.current = { kind: 'medication-step', id, x: event.clientX, y: event.clientY, pointerId: event.pointerId };
  };
  const startActivityItemDrag = (id: string, event: React.PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 || mission.kind !== 'decision' || app.mission.decisionConfirmed) return;
    event.preventDefault(); capturePointer(event); capturedTarget.current = { element: event.currentTarget, pointerId: event.pointerId }; skipStationClick.current = null;
    stationDrag.current = { kind: 'io-item', id, x: event.clientX, y: event.clientY, pointerId: event.pointerId };
  };
  const startSyringeToolDrag = (id: string, event: React.PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 || mission.kind !== 'decision' || app.mission.decisionConfirmed) return;
    event.preventDefault(); capturePointer(event); capturedTarget.current = { element: event.currentTarget, pointerId: event.pointerId }; skipStationClick.current = null;
    stationDrag.current = { kind: 'syringe-tool', id, x: event.clientX, y: event.clientY, pointerId: event.pointerId };
  };
  const placeSyringeTool = (stepId: string, targetId: string) => {
    if (skipStationClick.current === 'syringe-tool') { skipStationClick.current = null; return; }
    app.placeActivityStepTool(stepId, targetId);
  };
  const setSyringeAmount = (stepId: string, amount: number) => {
    app.setActivityStepAmount(stepId, amount);
    if (activityProgressSaveTimer.current !== null) window.clearTimeout(activityProgressSaveTimer.current);
    activityProgressSaveTimer.current = window.setTimeout(() => { saveCheckpoint(app.checkpoint()); setResumeAvailable(true); activityProgressSaveTimer.current = null; }, 250);
  };
  const completeActivityStep = (id: string) => {
    if (skipStationClick.current === 'medication-step') { skipStationClick.current = null; return; }
    app.completeActivityStep(id);
  };
  const selectActivityItem = (id: string) => {
    if (skipStationClick.current === 'io-item') { skipStationClick.current = null; return; }
    setSelectedActivityItemId(id);
  };
  const placeActivityItem = (id: string, zoneId: string) => {
    if (app.placeActivityItem(id, zoneId)) setSelectedActivityItemId(null);
  };
  const acknowledgeMissingActivity = () => app.acknowledgeMissingActivity();
  const clickAnswer = (optionId: string) => {
    if (skipAnswerClick.current) { skipAnswerClick.current = false; return; }
    const slots = mission.decision?.slots ?? [];
    const assigned = new Set(app.mission.decisions.map(value => value.split('::', 1)[0]));
    const firstOpen = slots.find(slot => !assigned.has(slot.id)) ?? slots[0];
    if (firstOpen) app.chooseForSlot(firstOpen.id, optionId);
  };
  const startLeadDrag = (id: string, event: React.PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 || mission.kind !== 'placement' || app.ecg.validated.has(id)) return;
    event.preventDefault(); capturePointer(event); capturedTarget.current = { element: event.currentTarget, pointerId: event.pointerId }; skipLeadClick.current = false; app.ecg.selected = id; app.refresh();
    leadDrag.current = { id, x: event.clientX, y: event.clientY, pointerId: event.pointerId };
  };
  const clickLead = (id: string) => {
    if (skipLeadClick.current) { skipLeadClick.current = false; return; }
    if (app.ecg.validated.has(id)) return;
    app.ecg.selected = id; app.refresh();
  };
  const clickLeadTarget = (id: string) => {
    const lead = app.ecg.selected;
    const target = activeCase.ecg.targets.find(item => item.id === id);
    if (lead && target) app.placeLead(lead, { x: target.x, y: target.y });
  };
  const toggleAudio = async (manual = true) => {
    if (manual) audioManuallyToggled.current = true;
    try {
      await sound.toggle();
      setAudio(!sound.muted);
    } catch { /* Ignore blocked autoplay audio context in headless mode. */ }
  };
  const unlockAudioOnStart = () => {
    if (!audioManuallyToggled.current && sound.muted) void toggleAudio(false);
  };
  const restart = () => {
    clearCheckpoint(activeCase.id);
    const userId = cloudUserIdRef.current;
    const canonicalId = canonicalCaseId(activeCase.scenarios[0]?.id ?? activeCase.id);
    if (userId) {
      void Promise.race([
        clearCloudCaseCheckpoint(userId, canonicalId),
        new Promise(resolve => window.setTimeout(resolve, 1200)),
      ]).finally(() => window.location.reload());
      return;
    }
    window.location.reload();
  };
  const resume = () => { const checkpoint = readCheckpoint(activeCase); if (checkpoint) app.restore(checkpoint); setResumeAvailable(false); };
  const returnToPostTest = () => {
    const result: GameResult = {
      caseId: activeCase.scenarios[0]?.id ?? activeCase.id,
      completedAt: new Date().toISOString(),
      durationMs: app.score.data.completionTime ?? app.elapsed,
      attempts: app.score.data.attempts,
      mistakes: app.score.data.mistakeCount,
      hints: app.score.data.hintCount,
      findings: app.chart.map(entry => entry.id),
      clinicalStatus: activeCase.clinicalStatus,
      demoScore: activeCase.gradable ? app.score.total : null,
      scoreStatus: activeCase.gradable ? 'demo' : 'unscored',
    };
    const bridge = readGameReturn();
    if (bridge) writeGameReturn({ ...bridge, telemetry: { ...bridge.telemetry, gameResult: result } });
    try { sessionStorage.setItem('cardiosim.game.result.v1', JSON.stringify(result)); } catch { /* Result remains visible in this scene if session storage is unavailable. */ }

    const userId = cloudUserIdRef.current;
    const canonicalId = canonicalCaseId(result.caseId);
    if (userId) {
      setCloudSyncState('saving');
      void Promise.race([
        upsertCaseGameResult(userId, canonicalId, result, app.checkpoint()),
        new Promise(resolve => window.setTimeout(resolve, 1500)),
      ]).finally(() => {
        if (launchedFromWeb) window.location.assign('/?stage=POSTTEST');
      });
      return;
    }
    if (launchedFromWeb) window.location.assign('/?stage=POSTTEST');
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

  const showNurse2Host = (mission.kind === 'intro' || mission.kind === 'interaction') && !debug;
  const nurse2Mood = emergency
    ? 'alert'
    : app.patient.state.animation === 'recovering'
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
  const activeToolId = app.tools.selected ?? nextTool?.id;
  const nurse2FloatingProp: ClinicPropKind | null =
    mission.kind !== 'interaction'
      ? null
      : emergency
        ? activeToolId === 'hand' || activeToolId === 'cpr'
          ? 'firstaid'
          : activeToolId === 'stethoscope'
            ? 'stethoscope'
            : 'firstaid'
        : activeToolId === 'stethoscope'
          ? 'stethoscope'
          : activeToolId === 'hand' || activeToolId === 'edema-check' || activeToolId === 'perfusion-check'
            ? 'edema'
            : activeToolId === 'bp'
              ? 'lab'
              : activeToolId === 'interview' || activeToolId === 'spo2' || activeToolId === 'history-interview'
                ? 'chart'
                : null;
  const nurse2Speaking = Boolean(
    interactionToast ||
    app.patient.state.animation === 'recovering' ||
    (mission.kind === 'interaction' && app.feedback.text && app.feedback.text !== mission.description),
  );
  const nurse2HintText =
    mission.kind === 'intro'
      ? 'รับช่วงต่อเวรแล้วค่ะ! ตรวจสอบสัญญาณชีพแรกรับแล้วกดเริ่มดูแลผู้ป่วยได้เลยค่ะ'
      : mission.kind === 'interaction' &&
          !patientSpeech &&
          !interactionToast &&
          app.feedback.text === mission.description &&
          !onboardingActive
        ? app.patient.state.condition === 'critical'
          ? 'สัญญาณชีพทรุดลง รีบประเมินตามขั้นตอน ABC ค่ะ'
          : 'เลือกเครื่องมือด้านล่างแล้วลากมาตรวจผู้ป่วยค่ะ'
        : undefined;
  const savedCheckpoint = resumeAvailable && mission.id === 'CASE_INTRO' ? readCheckpoint(activeCase) : null;
  const savedMissionPhase = savedCheckpoint
    ? activeCase.missions.find(item => item.id === savedCheckpoint.mission)?.phase ?? savedCheckpoint.mission.replace(/_/g, ' ')
    : '';

  return <div className="app-shell storybook-game" style={skinStyle}>
    <GameHud caseId={activeCase.scenarios[0]?.id.toUpperCase() ?? activeCase.id.toUpperCase()} missions={activeCase.missions} missionIndex={app.mission.index} missionPhase={mission.phase} emergency={emergency} patientCondition={app.patient.state.condition} score={app.score.total} gradable={activeCase.gradable} streak={streak} elapsedLabel={fmtTime(app.elapsed)} mistakeCount={app.score.data.mistakeCount} audioEnabled={audio} paused={paused} debug={debug} volume={volume} onToggleAudio={() => void toggleAudio()} onVolumeChange={next => { setVolume(next); sound.setVolume(next); }} onTogglePause={() => setPaused(value => !value)} onFullscreen={() => void document.documentElement.requestFullscreen?.()} />
    <div className="case-bar"><div><span className="eyebrow">PATIENT CARE / {activeCase.scenarios[0]?.id.toUpperCase()}</span><h1>{activeCase.title}</h1></div><div className="case-progress"><span>CASE PROGRESS <b>{app.progress}%</b></span><div className="progress-track"><i style={{ width: `${Math.max(4, app.progress)}%` }} /></div></div><span className="demo-tag">{activeCase.clinicalStatus}{cloudSyncState !== 'none' ? ` · ${cloudSyncState === 'saving' ? 'กำลังเซฟ Cloud...' : cloudSyncState === 'error' ? 'เซฟในเครื่องแล้ว' : 'Cloud Synced'}` : ''}</span></div>
    {savedCheckpoint && <div className="resume-banner"><span>{cloudRestoredFromRemote ? 'พบข้อมูลค้างไว้บนบัญชี Google' : 'พบข้อมูลค้างไว้'} · <b>{savedMissionPhase}</b></span><button type="button" onClick={resume}>เล่นต่อ</button><button type="button" className="start-fresh" onClick={restart}>เริ่มใหม่</button></div>}
    <main className={`presentation-${presentation}`} data-action-owner={primaryAction.owner} data-mistakes={app.score.data.mistakeCount} data-attempts={app.score.data.attempts} data-ecg-placed={app.ecg.placed.size} data-ecg-confirmed={app.ecg.confirmed} data-patient-targets={JSON.stringify(activeCase.hotspots)} data-mission={mission.id} data-game-paused={app.paused} data-interaction-pending={Boolean(app.interaction.pending)} data-decision-confirmed={app.mission.decisionConfirmed} data-decision-count={app.mission.decisions.length} data-ecg-layout={mission.kind === 'placement' ? JSON.stringify(activeCase.ecg.layout) : undefined} data-ecg-targets={mission.kind === 'placement' ? JSON.stringify(activeCase.ecg.targets) : undefined}><section className={`simulation ${mission.kind === 'placement' ? 'ecg-placement' : ''}`}><div className="room-topline"><span><span className="live-dot" /> PATIENT ROOM <b>01</b></span><span>OBSERVE · ASSESS · RESPOND</span></div><div className={`room-stage ${emergency ? 'emergency-room' : ''} ${app.patient.state.animation === 'recovering' ? 'recovery-room' : ''} ${mission.kind === 'placement' ? 'ecg-room' : ''}`}><div className="phaser-host" ref={host} />{emergency && <div className="crisis-vignette" aria-hidden="true" />}<PatientHotspotLayer visibleTargetIds={mission.objectives?.filter(o => !app.mission.completed.has(o.id)).map(o => o.target) ?? []} validTargetIds={activeCase.hotspots.filter(target => app.tools.selected && app.previewAt(target).outcome === 'valid').map(target => target.id)} hotspots={activeCase.hotspots} active={mission.kind === 'interaction'} dragging={app.tools.dragging} debug={debug} tutorialTargetId={onboardingActive ? onboardingTarget?.id : undefined} selectedTool={app.tools.selected ? app.tools.get(app.tools.selected) : undefined} pendingProgress={app.interaction.pending ? { targetId: app.interaction.pending.objective.target, progress: app.interaction.pending.total > 0 ? Math.min(1, Math.max(0, 1 - app.interaction.pending.remaining / app.interaction.pending.total)) : 1 } : null} onActivate={point => app.useAt(point)} />{interactionToast && <div key={interactionToast.id} className={`interaction-toast ${interactionToast.success ? 'success' : 'error'}`} role="status" aria-live="polite">{interactionToast.success ? <Check size={18} /> : <X size={18} />}<span>{interactionToast.text}</span></div>}{patientSpeech && <div className="patient-vn-speech" role="status" aria-live="polite"><span className="speech-speaker">ผู้ป่วย</span><p>{patientSpeech}</p></div>}{app.patient.state.animation === 'recovering' && mission.kind !== 'summary' && <div className="recovery-celebration" role="status"><HeartPulse size={16} /><span>สัญญาณชีพเริ่มคงที่ · อาการหอบเหนื่อยดีขึ้น</span></div>}<PatientMonitor emergency={emergency} gradable={activeCase.gradable} pulse={monitorPing} trace={monitorTrace} vitals={app.vitals.current} />{mission.kind === 'intro' && <div className="room-caption"><span className="caption-icon"><HeartPulse size={18} /></span><div><b>{app.patient.state.condition === 'critical' ? 'ผู้ป่วยมีอาการทรุดลง' : app.patient.state.condition === 'stable' ? 'ผู้ป่วยตอบสนองต่อการดูแล' : 'ผู้ป่วยพร้อมรับการประเมิน'}</b><span>ดูข้อมูลภารกิจเพื่อเริ่มดูแล</span></div></div>}<span className="room-watermark">CARDIOSIM / ORIGINAL SIMULATION ART</span>{mission.kind === 'transition' && app.patient.state.animation !== 'recovering' && <div className="room-alert" role="status"><EmergencyArt /><span><strong>Emergency Stage</strong>ผู้ป่วยทรุดลง<small>สังเกตผู้ป่วยและ Monitor · กำลังเข้าสู่การประเมิน ABC</small></span></div>}{debug && <div className="debug-panel"><b><Bug size={12} /> LIVE DEBUG</b><span>MISSION · {mission.id}</span><span>PATIENT · {app.patient.state.condition} / {app.patient.state.breathing}</span><span>TOOL · {app.tools.selected ?? 'none'}</span><span>VITAL · HR {fmtVital(app.vitals.current.hr)} · SpO₂ {fmtVital(app.vitals.current.spo2, '%')}</span>{app.bus.logs.slice(0, 4).map((event, index) => <small key={`${event.at}-${index}`}>{event.type} · {event.detail}</small>)}</div>}</div>
      {mission.kind === 'interaction' && <MedicalToolTray onOpenChart={() => setChartOpen(true)} onHint={() => app.hint()} findingsCount={app.chart.length} tools={availableTools} selectedId={app.tools.selected} dragging={app.tools.dragging} interactive={true} tutorial={tutorial} onPointerDown={startDrag} onClick={(tool, event) => { if (event.detail === 0) app.selectTool(tool.id); }} />}
      {showNurse2Host && <div className={`nurse2-stage-host ${mission.kind === 'intro' ? 'is-intro' : 'is-room'}`} aria-hidden="true">
        {nurse2FloatingProp && (
          <div className="nurse2-prop-badge">
            <AnimatedClinicProp kind={nurse2FloatingProp} />
          </div>
        )}
        {nurse2HintText && <div className="nurse2-vn-bubble"><span>พยาบาลผู้ช่วย</span><p>{nurse2HintText}</p></div>}
        <AnimatedNurse2 mood={nurse2Mood} pose={nurse2Pose} speaking={nurse2Speaking} />
      </div>}</section>
      {mission.kind === 'placement' && <ECGMobileProcedure hintsVisible={app.hints.visible} targets={activeCase.ecg.targets} image={activeCase.ecg.layout.image} imageSrc={activeCase.assets.ecgChest} placements={app.ecg.placements} validated={app.ecg.validated} confirmed={app.ecg.confirmed} onRemove={id => app.removeLead(id)} placed={app.ecg.placed} selected={app.ecg.selected} feedback={app.feedback} canContinue={app.canContinue} onDragStart={startLeadDrag} onSelect={clickLead} onTarget={clickLeadTarget} onHint={() => app.hint()} onChart={() => setChartOpen(true)} onConfirm={mainAction} />}
      <MissionPanel
        engine={app}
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
        onPostTest={launchedFromWeb ? returnToPostTest : undefined}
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
      />{paused && !chartOpen && <div className="pause-overlay"><section className="pause-card" role="dialog" aria-modal="true" aria-labelledby="pause-title" tabIndex={-1}><Pause size={28} /><span className="eyebrow">SIMULATION PAUSED</span><h2 id="pause-title">พักภารกิจชั่วคราว</h2><p>ผู้ป่วยและเวลาในภารกิจหยุดไว้แล้ว</p><div className="pause-actions"><button className="primary" onClick={() => setPaused(false)}><Play size={16} /> กลับไปเล่น</button><a className="pause-change-case" href="/?stage=SCENARIO_SELECT"><ArrowLeft size={15} /> เปลี่ยนเคส (กลับหน้าเลือกเคส)</a></div></section></div>}</main>
    <footer><span><span className="live-dot" /> ห้องจำลองพร้อมใช้งาน</span><span>PHASER 3 <i /> MOUSE & TOUCH <i /> {debug ? 'DEBUG ENABLED' : 'DEMO BUILD 0.1'}</span></footer>
    {toolGhost && <div ref={toolGhostRef} className="tool-drag-ghost" style={{ left: toolGhost.x, top: toolGhost.y }} aria-hidden="true">{toolGhost.sprite ? <img src={toolGhost.sprite} alt="" draggable={false} /> : <ToolCustomArt toolId={toolGhost.id} />}<span>{toolGhost.name}</span></div>}
    {leadGhost && <div ref={leadGhostRef} className="lead-ghost" style={{ left: leadGhost.x, top: leadGhost.y }}>{leadGhost.art && <img src={leadGhost.art} alt="" />}{leadGhost.label}</div>}{answerGhost && <div ref={answerGhostRef} className="answer-ghost" style={{ left: answerGhost.x, top: answerGhost.y }}>{answerGhost.label}</div>}{stationGhost && <div ref={stationGhostRef} className="answer-ghost station-ghost" style={{ left: stationGhost.x, top: stationGhost.y }}>{stationGhost.label}</div>}
    {chartOpen && (
      <PatientChartModal
        entries={app.chart}
        sources={activeCase.sources}
        formatVitals={fmtVitals}
        onClose={() => setChartOpen(false)}
      />
    )}
  </div>;
}
createRoot(document.getElementById('root')!).render(<App />);
