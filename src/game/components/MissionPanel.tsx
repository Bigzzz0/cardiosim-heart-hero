import { panel } from '../../late';
import { AssessmentQuestFolder } from './AssessmentQuestFolder';
import { observedPatientChart, observedPatientVitals } from '../presentationAssets';
import './assessment-next.css';
import './bedside-ux.css';
import './case-brief.css';
import { SavedRoundActions } from './SavedRoundActions';
import { reviewTips } from '../rewards';
import React from 'react';
import { Check, ChevronRight, Circle, ClipboardList, Clock3, Lightbulb, Radio, ShieldAlert, X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { StageResult } from '../../types/game';
import { playerText, rejectedSlot } from '../playerText';
import { hintCost } from '../hintCost';
import { CaseEngine } from '../core/CaseEngine';
import type { ActivityStepProgress, Hotspot, MedicalTool, Objective } from '../types';
const DecisionBoard = panel(() => import('./DecisionBoard')).view('DecisionBoard');
import { MissionResultCard } from './MissionResultCard';
const MissionWorksheet = panel(() => import('./MissionWorksheet')).view('MissionWorksheet');
import { ioGaps, IOReadiness } from './IOReadiness';
import { medicationDestination, MedicationFooterGuide } from './MedicationFooterGuide';
import { InRoomDecisionSurface } from './InRoomDecisionSurface';
import { InRoomActivitySurface } from './InRoomActivitySurface';
import { VnNurseCoach } from './VnNurseCoach';
import { NurseSays } from './NurseSays';
import { ECGSideCard } from './ECGSideCard';
import { HandoverBrief } from './HandoverBrief';
import { TouchScrollRails } from './TouchScrollRails';
import { MiniGameInvite } from '../minigames/MiniGames';
import { stageMiniGame } from '../minigames/catalog';
import type { BedPostureMode } from './AnimatedPatientBed';

export type MissionPresentation = 'briefing' | 'field' | 'decision-board' | 'bedside-clipboard' | 'monitor-response' | 'medication-station' | 'io-board' | 'ecg-console' | 'worksheet' | 'procedure' | 'result';

type MissionPanelProps = {
  unlocked?: boolean;
  results?: import('../../types/courseProgress').Results;
  engine: CaseEngine;
  feedbackText: string;
  lastStage: StageResult | null;
  presentation: MissionPresentation;
  isOpen: boolean;
  interactionToastActive: boolean;
  emergency: boolean;
  elapsedLabel: string;
  emergencyElapsedLabel: string;
  primaryLabel: string;
  nextObjective?: Objective;
  nextTool?: MedicalTool;
  nextHotspot?: Hotspot;
  nextToolIcon?: LucideIcon;
  onToggle: () => void;
  onMainAction: () => void;
  onHint: () => void;
  onOpenChart: () => void;
  onMiniGame: (open: boolean) => void;
  onRestart: () => boolean;
  savedRound?: { title: string; onResume: () => void };
  onPostTest?: () => void;
  resultRecovery?: React.ReactNode;
  onStartNormal: () => void;
  onStartEmergency: () => void;
  onStartAnswerDrag: (optionId: string, event: React.PointerEvent<HTMLButtonElement>) => void;
  onClickAnswer: (optionId: string, slotId?: string) => boolean;
  activitySteps: readonly string[];
  activityStepProgress: Readonly<Record<string, ActivityStepProgress>>;
  activityPlacements: Readonly<Record<string, string>>;
  selectedActivityItemId: string | null;
  onAcknowledgeMissing: () => void;
  onStartActivityStepDrag: (id: string, event: React.PointerEvent<HTMLButtonElement>) => void;
  onStartSyringeToolDrag: (id: string, event: React.PointerEvent<HTMLButtonElement>) => void;
  onStepAction: (stepId:string,objectId:string,targetId?:string)=>void;
  onCompleteActivityStep: (id: string) => void;
  onPlaceSyringeTool: (stepId: string, targetId: string) => void;
  onSetSyringeAmount: (stepId: string, amount: number) => void;
  onStartActivityItemDrag: (id: string, event: React.PointerEvent<HTMLButtonElement>) => void;
  onSelectActivityItem: (id: string | null) => boolean;
  onPlaceActivityItem: (id: string, zoneId: string) => void;
};

export function MissionPanel({
  engine, feedbackText, lastStage, unlocked, results, presentation, isOpen, interactionToastActive, emergency, elapsedLabel, emergencyElapsedLabel,
  primaryLabel, nextObjective, nextTool, nextHotspot, nextToolIcon: NextToolIcon, onToggle, onMainAction,
  onHint, onOpenChart, onMiniGame, onRestart, savedRound, onPostTest, resultRecovery, onStartAnswerDrag, onClickAnswer,
  activitySteps, activityStepProgress, activityPlacements, selectedActivityItemId, onAcknowledgeMissing, onStartActivityStepDrag,
  onStepAction, onCompleteActivityStep, onPlaceSyringeTool, onStartSyringeToolDrag, onSetSyringeAmount, onStartActivityItemDrag, onSelectActivityItem, onPlaceActivityItem,
}: MissionPanelProps) {
  const mission = engine.mission.current;
  const toggle = React.useRef<HTMLButtonElement>(null);
  const panelId = React.useId();
  const ioDescriptionId = `${panelId}-io-readiness`;
  const medDescriptionId = `${panelId}-med-readiness`;
  const field = presentation === 'field';
  React.useEffect(() => {
    if (!field) return;
    function shortcut(event: KeyboardEvent) {
      if (event.defaultPrevented || event.repeat || event.isComposing || engine.paused
        || !event.shiftKey || event.ctrlKey || event.altKey || event.metaKey
        || (event.code !== 'KeyM' && event.key.toLowerCase() !== 'm')) return;
      if (event.target instanceof HTMLElement && (event.target.isContentEditable ||
        event.target.closest('input,textarea,select,[role="dialog"]'))) return;
      const button = toggle.current;
      if (!button?.getClientRects().length || getComputedStyle(button).visibility !== 'visible') return;
      event.preventDefault();
      button.focus({ preventScroll: true });
      button.click();
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, [field, engine]);
  const saveActions = mission.id === 'CASE_INTRO' && savedRound
    ? <SavedRoundActions title={savedRound.title} onResume={savedRound.onResume} onRestart={onRestart}/>
    : null;
  const decision = mission.decision;
  const nextHintCost = hintCost(engine);
  const pendingIO = presentation === 'io-board' && mission.activity && !engine.paused &&
    !engine.canContinue && !engine.mission.decisionConfirmed
    ? ioGaps(mission.activity, activityPlacements, engine.responses, !!decision && !engine.mission.decisions.length)
    : [];
  const medGuide = presentation === 'medication-station' && mission.activity && !engine.paused &&
    !engine.canContinue && !engine.mission.decisionConfirmed
    ? medicationDestination(mission.activity, activitySteps.length, engine.responses)
    : undefined;
  const readinessDescription = pendingIO.length ? ioDescriptionId : medGuide ? medDescriptionId : undefined;
  const hasWorkbench = Boolean(decision?.presentation || mission.activity?.presentation);
  const preparing = Boolean(mission.activity?.steps?.length && activitySteps.length < mission.activity.steps.length);
  const showFeedback = (!hasWorkbench || engine.feedback.kind !== 'info' || engine.hints.visible || engine.mission.decisionConfirmed) && !(mission.kind === 'intro' && engine.feedback.text === mission.description);
  const objectiveCount = mission.objectives?.length ?? 0;
  const objectiveDone = mission.objectives?.filter(item => engine.mission.completed.has(item.id)).length ?? 0;
  const assessmentReady = mission.id === 'ASSESSMENT' && mission.kind === 'interaction'
    && objectiveCount > 0 && objectiveDone === objectiveCount && engine.canContinue;
  const assessment = mission.id === 'ASSESSMENT' && mission.kind === 'interaction' && Boolean(mission.objectives?.length);
  const folder = (variant: 'compact' | 'full') => <AssessmentQuestFolder objectives={mission.objectives ?? []}
    completed={engine.mission.completed} ready={assessmentReady} variant={variant} onSubmit={onMainAction}/>;
  const actionButton = (variant: 'compact' | 'full') => mission.id !== 'PATIENT_STABILIZED' && <button type="button" className={`primary ${variant}-primary`}
    onClick={onMainAction} disabled={!engine.canContinue}
    aria-describedby={variant === 'full' ? readinessDescription : undefined}>
    {primaryLabel}<ChevronRight size={18}/></button>;
  const allChecked = mission.objectives && !nextObjective ? true : undefined;
  const compactProgress = mission.objectives
    ? `${objectiveDone}/${mission.objectives.length} จุดตรวจ · ${mission.objectives.find(item => !engine.mission.completed.has(item.id))?.label ?? 'ครบแล้ว'}`
    : mission.kind === 'transition'
      ? 'สังเกตผู้ป่วยและ Monitor ในห้องเดิม'
      : mission.activity?.title ?? 'ดูเป้าหมายปัจจุบัน';
  const worksheet = mission.activity ? <MissionWorksheet
    activity={mission.activity}
    decision={decision}
    decisions={engine.mission.decisions}
    responses={engine.responses}
    confirmed={engine.mission.decisionConfirmed}
    activitySteps={activitySteps}
    activityStepProgress={activityStepProgress}
    activityPlacements={activityPlacements}
    selectedItemId={selectedActivityItemId}
    onSetResponse={(id, value) => engine.setResponse(id, value)}
    onChoose={optionId => engine.choose(optionId)}
    onAcknowledgeMissing={onAcknowledgeMissing}
    onStartStepDrag={onStartActivityStepDrag}
    onStartSyringeToolDrag={onStartSyringeToolDrag}
    readings={observedPatientVitals(engine.vitals.current, engine.chart)}
    onStepAction={onStepAction}
    onCompleteStep={onCompleteActivityStep}
    onPlaceSyringeTool={onPlaceSyringeTool}
    onSetSyringeAmount={onSetSyringeAmount}
    onStartItemDrag={onStartActivityItemDrag}
    onSelectItem={onSelectActivityItem}
    onPlaceItem={onPlaceActivityItem}
  /> : null;

  const showBedPreview = mission.id === 'EMERGENCY_TREATMENT' && engine.mission.decisionConfirmed && engine.mission.decisions.some(id=>id.endsWith('::position-high-fowler'));
  const bedPosture: BedPostureMode | undefined = showBedPreview ? 'high_fowler' : undefined;
  const bedBreathing = engine.patient.state.breathing;

  const miniGame = stageMiniGame(mission);
  const invite = miniGame && <MiniGameInvite id={miniGame} onOpenChange={onMiniGame}/>;
  const intro = mission.id === 'CASE_INTRO';
  const shell = {
    id: panelId,
    'aria-label': `ภารกิจ: ${mission.title.replace(/\n/g, ' ')}`,
    onKeyDown: (event: React.KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || !isOpen || !field || engine.paused) return;
      event.preventDefault();
      event.stopPropagation();
      onToggle();
      toggle.current?.focus({ preventScroll: true });
    },
    'data-presentation': presentation,
    'data-assessment-ready': assessmentReady || undefined,
    'data-initial-feedback': engine.feedback.text === mission.description,
    'data-toast-active': interactionToastActive,
    className: `mission-panel mode-${presentation} ${intro ? 'case-brief-panel' : ''} ${isOpen ? '' : 'mission-collapsed'}`,
    'data-preparing': preparing,
  };
  const feedback = showFeedback && !(preparing && engine.feedback.kind === 'success') && <div className={`feedback ${engine.feedback.kind}`} role="status" aria-live="polite">
      {engine.feedback.kind === 'error' ? <NurseSays short text={feedbackText}/> : <>
        <span className="feedback-symbol">{engine.feedback.kind === 'success' ? <Check size={16}/> : <Lightbulb size={16}/>}</span>
        {mission.id === 'PATIENT_STABILIZED' && engine.feedback.kind === 'info'
          ? <span className="response-message"><b>พี่พยาบาล</b> {engine.config.scenarios[0].id === 'case-02'
            ? 'ผู้ป่วยพูดคุยได้ดีขึ้นแล้วค่ะ'
            : 'ผู้ป่วยหอบน้อยลงแล้วค่ะ'}</span>
          : <span>{feedbackText}</span>}
      </>}
    </div>;

  const heading = <div className="mission-heading">
      <span className={`eyebrow ${presentation === 'field' ? 'comms-eyebrow' : ''}`}>{presentation === 'field' && <Radio size={13}/>}<span>{presentation === 'field' ? 'ภารกิจตอนนี้' : presentation === 'procedure' ? 'PROCEDURE' : presentation === 'briefing' ? 'CASE BRIEF' : 'MISSION'}</span></span>
      <span className="mission-step">{String(engine.mission.index + 1).padStart(2, '0')} / {String(engine.config.missions.length).padStart(2, '0')}</span>
      <button type="button" ref={toggle} className="mission-toggle" onClick={onToggle}
        aria-controls={panelId} aria-keyshortcuts={field ? 'Shift+M' : undefined}
        aria-label={isOpen ? 'ย่อภารกิจ' : 'แสดงภารกิจ'} aria-expanded={isOpen}
        title={`${isOpen ? 'ย่อภารกิจ' : 'แสดงภารกิจ'}${field ? ' [Shift+M]' : ''}`}>
        {field && isOpen ? <X size={16}/> : <ChevronRight size={16}/>}
      </button>
    </div>;

  if (intro) return <aside {...shell}>
    <img className="brief-clip" src="/assets/clinic-motion/chart_clip.webp" alt="" draggable={false}/>
    <div className="brief-sheet" tabIndex={isOpen ? 0 : undefined}>
      {heading}
      <HandoverBrief
        caseNumber={Number(engine.config.scenarios[0]?.id.slice(-1)) || 1}
        title={engine.config.title}
        description={mission.description}
        vitals={engine.vitals.current}
        clinicalStatus={engine.config.clinicalStatus}
      />
      <VnNurseCoach
        compact
        excited
        variant="hero"
        label="พยาบาลหัวหน้าเวร"
        message="ตรวจข้อมูลแรกรับแล้วกดเริ่มดูแลผู้ป่วยได้เลยค่ะ!"
      />
      {feedback}
    </div>
    <div className="mission-compact">
      {!saveActions && <p>{compactProgress}</p>}
      {saveActions ? (!isOpen && saveActions) : actionButton('compact')}
    </div>
    {saveActions ? (isOpen && saveActions) : actionButton('full')}
  </aside>;

  if (mission.kind === 'placement') return <ECGSideCard engine={engine} feedbackText={feedbackText} shell={{ ...shell, className: 'mission-panel mode-procedure' }} actions={<>
    <div className="mission-actions">
      <button className="hint-button" onClick={onHint} aria-label="คำใบ้ · Hint" title={nextHintCost ? `หัก ${nextHintCost} คะแนน` : undefined}><Lightbulb size={16}/> ใบ้{nextHintCost > 0 && <small className="hint-cost" aria-hidden="true">−{nextHintCost}</small>}</button>
      <button className="chart-button" onClick={onOpenChart} aria-label={`แฟ้มผู้ป่วย · Patient chart ${engine.chart.length}`}><ClipboardList size={17}/> แฟ้ม <span>{engine.chart.length}</span></button>
    </div>
    {actionButton('compact')}
  </>}/>;

  return <aside {...shell}>
    {heading}
    {presentation === 'field' && (
      <div className="current-task-banner">
        <span className="current-task-title"><ClipboardList size={13}/> ภารกิจปัจจุบัน</span>
        {objectiveCount > 0 && <b className="current-task-count">{objectiveDone} / {objectiveCount}</b>}
      </div>
    )}
    <span className="phase-label">{mission.phase}</span>
    <h2>{mission.title.split('\n').map((part, index) => <React.Fragment key={`${index}-${part}`}>{index > 0 && <br/>}{part}</React.Fragment>)}</h2>
    {assessment && <div className="action-brief">
      <span className="action-tool-icon"><ClipboardList size={17}/></span>
      <span><small>ภารกิจตอนนี้</small><b>{assessmentReady ? 'ตรวจครบแล้ว!' : `ตรวจให้ครบ ${objectiveCount} จุด`}</b></span>
    </div>}
    {presentation === 'field' && !assessment && nextObjective && nextTool && nextHotspot && NextToolIcon && <div className="action-brief">
      <span className="action-tool-icon"><NextToolIcon size={17}/></span>
      <span><small>ขั้นตอนถัดไป</small><b>{mission.id==='ABC_ASSESSMENT'?<><span className="abc-path" aria-label="ประเมิน ABC">
        {mission.objectives?.map((o,i)=><i key={o.id} className={engine.mission.completed.has(o.id)?'passed':o.id===nextObjective.id?'now':''}>{'ABC'[i]}</i>)}
      </span><em>ตรวจตามลำดับ</em></>:<>{nextTool.name}<ChevronRight size={14}/>{nextHotspot.label}</>}</b></span>
      {invite}
    </div>}
    <div className="mission-compact">
      {!assessment && <p data-done={allChecked}>{allChecked ? 'ตรวจครบแล้ว!' : compactProgress}</p>}
      {mission.objectives && !assessment && <div className="objective-pips" role="progressbar" aria-label="ความคืบหน้าจุดตรวจ" aria-valuemin={0} aria-valuemax={objectiveCount} aria-valuenow={objectiveDone}>
        {mission.objectives.map(objective => <i key={objective.id} className={engine.mission.completed.has(objective.id) ? 'done' : objective.id === nextObjective?.id ? 'current' : ''}/>)}
      </div>}
      {assessment ? (!isOpen && folder('compact')) : mission.kind !== 'summary' && !(mission.kind === 'interaction' && !engine.canContinue) && actionButton('compact')}
    </div>
    <p>{playerText(mission.description)}</p>
    {mission.objectives && <div className="objectives">
      <div className="panel-title">CHECKLIST <span>{objectiveDone}/{mission.objectives.length}</span></div>
      {mission.objectives.map(item => {
        const done = engine.mission.completed.has(item.id);
        const active = engine.interaction.pending?.objective.id === item.id;
        return <div key={item.id} className={`objective ${done ? 'done' : ''} ${active ? 'active' : ''}`}>
          <span className="objective-icon">{done ? <Check size={14}/> : <Circle size={14}/>}</span>
          <span>{item.label}</span>
          {active && <span className="checking">กำลังตรวจ</span>}
        </div>;
      })}
    </div>}
    {mission.kind === 'summary' && <MissionResultCard
      unlocked={unlocked} before={engine.config.initialVitals} results={results}
      gradable={engine.config.gradable}
      clinicalStatus={engine.config.clinicalStatus}
      vitals={observedPatientVitals(engine.vitals.current, engine.chart)}
      findings={observedPatientChart(engine.chart)}
      patientCondition={engine.patient.state.condition}
      score={engine.score.total}
      timeLabel={elapsedLabel}
      lastStage={lastStage}
      attempts={engine.score.data.attempts}
      practiceAnswers={engine.practiceAnswers}
      review={engine.config.missions.filter(m => engine.score.data.review?.includes(m.id)).map(m => reviewTips[m.id] ?? m.title.replace(/\n/g, ' '))}
      mistakes={engine.score.data.mistakeCount}
      hints={engine.score.data.hintCount}
      onRestart={onRestart}
      onPostTest={onPostTest}
      resultRecovery={resultRecovery}
    />}
    {feedback}
    {mission.kind !== 'summary' && <div className="mission-actions">
      <button className="hint-button" onClick={onHint} aria-label="คำใบ้ · Hint" title={nextHintCost ? `หัก ${nextHintCost} คะแนน` : undefined}><Lightbulb size={16}/> ใบ้{nextHintCost > 0 && <small className="hint-cost" aria-hidden="true">−{nextHintCost}</small>}</button>
      <button className="chart-button" onClick={onOpenChart} aria-label={`แฟ้มผู้ป่วย · Patient chart ${engine.chart.length}`}><ClipboardList size={17}/> แฟ้ม <span>{engine.chart.length}</span></button>
      {presentation !== 'field' && invite}
      {pendingIO.length > 0 && <IOReadiness gaps={pendingIO} descriptionId={ioDescriptionId} />}
      {medGuide && <MedicationFooterGuide destination={medGuide} descriptionId={medDescriptionId} />}
    </div>}
    {mission.kind === 'decision' && decision && (decision.slots || !mission.activity) && (decision.presentation
      ? <InRoomDecisionSurface
          findings={observedPatientChart(engine.chart)}
          presentation={decision.presentation}
          missionTitle={mission.title}
          instruction={playerText(mission.description)}
          bedPosture={bedPosture}
          bedBreathing={bedBreathing}
          bedTitle="แบบจำลองระดับเตียงผู้ป่วย"
        ><DecisionBoard
          decision={decision}
          activity={mission.activity?.kind === 'matching' ? mission.activity : undefined}
          responses={engine.responses}
          onSetResponse={(id,value)=>engine.setResponse(id,value)}
          selections={engine.mission.decisions}
          wrongSlot={rejectedSlot(decision, engine.mission.decisions, engine.feedback)}
          attempts={engine.score.data.attempts}
          confirmed={engine.mission.decisionConfirmed}
          onStartDrag={onStartAnswerDrag}
          onRemoveSlot={slotId=>engine.removeDecisionSlot(slotId)}
        onClickAnswer={onClickAnswer}
          onChoose={optionId => engine.choose(optionId)}
        /></InRoomDecisionSurface>
      : <DecisionBoard
          decision={decision}
          activity={mission.activity?.kind === 'matching' ? mission.activity : undefined}
          responses={engine.responses}
          onSetResponse={(id,value)=>engine.setResponse(id,value)}
          selections={engine.mission.decisions}
          wrongSlot={rejectedSlot(decision, engine.mission.decisions, engine.feedback)}
          attempts={engine.score.data.attempts}
          confirmed={engine.mission.decisionConfirmed}
          onStartDrag={onStartAnswerDrag}
          onRemoveSlot={slotId=>engine.removeDecisionSlot(slotId)}
        onClickAnswer={onClickAnswer}
          onChoose={optionId => engine.choose(optionId)}
        />)}
    {mission.kind === 'decision' && mission.activity && !(mission.activity.kind === 'matching' && decision?.slots) && (mission.activity.presentation
      ? <InRoomActivitySurface presentation={mission.activity.presentation} missionTitle={mission.title} instruction={playerText(mission.description)}>{worksheet}</InRoomActivitySurface>
      : worksheet)}
    {assessment ? (isOpen && folder('full')) : mission.kind !== 'summary' && !(mission.kind === 'interaction' && !engine.canContinue) && actionButton('full')}
    {mission.id === 'ECG_INTERPRETATION' && <span className="clinical-pending"><ShieldAlert size={13}/> สื่อจำลองเพื่อการศึกษา</span>}
    {mission.id === 'EMERGENCY_TREATMENT' && <span className="clinical-pending">⚑ สถานการณ์ฝึกจำลอง · ห้ามใช้เป็นแนวทางรักษา</span>}
    {emergency && <div className="response-timer"><Clock3 size={16} aria-hidden="true"/> เวลาตั้งแต่เกิดเหตุ <b>{emergencyElapsedLabel}</b></div>}
    <div className="aside-footer"><span>LEARN BY DOING</span><p>ค่าตัวอย่างจากเอกสารที่แนบ<br/>รอผู้เชี่ยวชาญตรวจเนื้อหาทางคลินิก</p></div>
    {mission.kind === 'decision' && isOpen && <TouchScrollRails/>}
  </aside>;
}
