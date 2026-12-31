import {nextWorksheetEntry,worksheetKeyHints} from './worksheetKeys';
import { ASSETS } from '../../constants/assets';
import { WorkbenchObjectArt } from './WorkbenchObjectArt';
import { ObjectWorkbench } from './ObjectWorkbench';
import {draftFields} from './draftFields';
import { focusMedicationField, medicationWorkbenchControl } from './MedicationFooterGuide';
import {focusPlayGrid} from './playNavigation';
import './worksheet-play.css';
import { PackViewer } from './PackViewer';
import { AnimatedClinicProp, type ClinicPropKind } from './AnimatedClinicProp';
import { CareArt } from './CareArt';
import React, { useState } from 'react';
import { suppliedArt } from '../presentationAssets';
import { Activity, BadgeCheck, ClipboardList, FileText, Hand, IdCard, Pill, ShieldCheck, Syringe } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { ActivityConfig, ActivityEquipmentIcon, ActivityStepProgress } from '../types';
import type { Decision } from '../types';
import { ActivityFields } from './ActivityFields';
import { IOCalculationContext } from './ioCalculation';
import { useRejected } from './useRejected';
import { MissingDataCard } from './MissingDataCard';
import { SkillArt } from './MissionRewardIllustrations';
import { SyringeWithdrawalMinigame } from './SyringeWithdrawalMinigame';

interface MedicationStationProps {
  activity: ActivityConfig;
  readings?: import('../types').VitalSigns;
  decision?: Decision;
  decisions: readonly string[];
  responses: Readonly<Record<string, string>>;
  completedSteps: readonly string[];
  stepProgress: Readonly<Record<string, ActivityStepProgress>>;
  confirmed: boolean;
  onSetResponse: (id: string, value: string) => void;
  onChoose: (id: string) => void;
  onAcknowledgeMissing: () => void;
  onStartStepDrag: (id: string, event: React.PointerEvent<HTMLButtonElement>) => void;
  onStartSyringeToolDrag: (id: string, event: React.PointerEvent<HTMLButtonElement>) => void;
  onStepAction: (stepId: string, objectId: string, targetId?: string) => void;
  onCompleteStep: (id: string) => void;
  onPlaceSyringeTool: (stepId: string, targetId: string) => void;
  onSetSyringeAmount: (stepId: string, amount: number) => void;
}

const stepIcons: Record<ActivityEquipmentIcon, LucideIcon> = {
  order: FileText,
  ampoule: Pill,
  aseptic: Hand,
  syringe: Syringe,
  'double-check': BadgeCheck,
  'patient-id': IdCard,
  monitor: Activity,
  intake: ClipboardList,
  output: ClipboardList,
  ecg: Activity,
};

export function MedicationStation({ activity, readings, onStepAction, decision, decisions, responses, completedSteps, stepProgress, confirmed, onSetResponse, onChoose, onAcknowledgeMissing, onStartStepDrag, onStartSyringeToolDrag, onCompleteStep, onPlaceSyringeTool, onSetSyringeAmount }: MedicationStationProps) {
  const [zoom, setZoom] = useState(false);
  const [overview, setOverview] = useState(false);
  const rejected = useRejected(React.useContext(IOCalculationContext)?.feedback, activity, responses);
  const order = React.useRef<HTMLDetailsElement>(null);
  // Both sheets lie over the tray; only one is out at a time, and reaching for a piece puts it away.
  const putAway = () => { setOverview(false); if (order.current) order.current.open = false; };
  const station=React.useRef<HTMLElement>(null);
  const keyboardHandoff=React.useRef(false);
  const overviewId=React.useId();
  const focusCurrent=React.useCallback(()=>{
    const controls=station.current;
    const next=medicationWorkbenchControl(controls)
      ?? controls?.querySelector<HTMLElement>('.station-check-fields input,.station-check-fields select');
    next?.focus();
  },[]);
  // A successful step replaces the whole bench. Preserve keyboard continuity
  // without auto-scrolling mouse users, resumed sessions, or failed attempts.
  React.useLayoutEffect(()=>{
    if(keyboardHandoff.current) focusCurrent();
    keyboardHandoff.current=false;
  },[completedSteps.length,focusCurrent]);
  if (activity.dataStatus === 'missing' && activity.allowMissingDataAcknowledgement) return <MissingDataCard activity={activity} acknowledged={responses['missing-data-ack'] === 'recorded'} onAcknowledge={onAcknowledgeMissing} />;
  const nextStep = activity.steps?.[completedSteps.length];
  const draft=draftFields(activity.fields,responses);
  const goToBlank=()=>focusMedicationField(station.current, draft.next);
  const equipmentSprites: Partial<Record<ActivityEquipmentIcon, string>> = {
    order: ASSETS.handover.orderSheet,
    ampoule: ASSETS.ui.coverPills,
    aseptic: ASSETS.nurseRig.props.firstaid,
    syringe: ASSETS.handover.syringe,
    'double-check': ASSETS.nurseRig.props.clipboard,
    'patient-id': ASSETS.nurseRig.props.edema,
    monitor: suppliedArt.hospitalMonitor,
  };
  const equipmentSprite = nextStep ? equipmentSprites[nextStep.icon] : undefined;
  const NextEquipment = nextStep ? stepIcons[nextStep.icon] : ShieldCheck;
  const medPropKind: ClinicPropKind = !nextStep
    ? 'chart'
    : nextStep.icon === 'aseptic'
      ? 'firstaid'
      : nextStep.icon === 'ampoule'
        ? 'lab'
        : 'syringe';
  const totalSteps = activity.steps?.length ?? 0;
  const medBannerEyebrow = totalSteps > 0
    ? nextStep
      ? `ขั้นตอน ${Math.min(completedSteps.length + 1, totalSteps)}/${totalSteps} · ${activity.eyebrow}`
      : `ครบ ${totalSteps}/${totalSteps} ขั้น · พร้อมตรวจทาน`
    : activity.eyebrow;
  const medBannerTitle = nextStep ? nextStep.label : activity.title;
  return <section ref={station} onClickCapture={event=>{
    keyboardHandoff.current=event.detail===0 && event.target instanceof Element &&
      !!event.target.closest('.workbench-confirm,.syringe-confirm,.dose-touch,.hands-on-button,.hands-on-go,.activity-equipment-token');
  }} className={`activity-card medication-station-card ${totalSteps > 0 && !nextStep ? 'is-complete' : ''} ${nextStep?.interaction ? 'has-active-workbench' : ''}`}>
    <div className="medication-head-row">
      <div className="activity-head" role="status" aria-atomic="true"><span>{medBannerEyebrow}</span><b>{medBannerTitle}</b></div>
      <AnimatedClinicProp kind={medPropKind} className="med-prop-spotlight" />
    </div>
    {activity.notice && <div className="activity-notice">{activity.notice}</div>}
    <details ref={order} onToggle={event => { if (event.currentTarget.open) setOverview(false); }} key={totalSteps > 0 ? (nextStep ? 'order-active' : 'order-done') : 'order-static'} className="medication-order-card supplied-order-document"><summary><WorkbenchObjectArt visual="order"/><span>ใบคำสั่งยา<span className="order-tab-note"> · สถานการณ์จำลอง</span></span></summary>
      <div className="order-document-body">
        {activity.drugPhoto && <button type="button" className="med-pack" aria-expanded={zoom} onClick={()=>setZoom(!zoom)}>
          <img className="order-photo" src={'/assets/bedside-media/' + activity.drugPhoto + '.jpg'} alt={'ภาพบรรจุภัณฑ์ ' + activity.drugPhoto}/>
          <span>{zoom ? '− ย่อภาพ' : '＋ ขยายฉลาก'}</span>
        </button>}
        {activity.drugPhoto && zoom && <PackViewer photo={activity.drugPhoto}/>}
        <div className="order-card-head"><FileText size={17} /><b>ใบคำสั่งยา · สถานการณ์จำลอง</b><span>VERIFY</span></div>
        {activity.rows?.map(row => <div className="activity-rows" key={row.label}><div><span>{row.label}</span><b>{row.value}</b></div></div>)}
      </div>
    </details>
    {Boolean(activity.steps?.length) && (
      <div className="med-quest-rail" aria-label="ความคืบหน้าขั้นตอนเตรียมยา">
        <b className="med-rail-title" aria-hidden="true"><SkillArt skill="medication"/>โต๊ะเตรียมยา</b>
        {activity.steps?.map((step, index) => {
          const done = completedSteps.includes(step.id);
          const current = index === completedSteps.length;
          return (
            <span
              key={`rail-${step.id}`}
              className={`med-quest-node ${done ? 'is-done' : ''} ${current ? 'is-current' : ''}`}
              title={step.label}
              aria-current={current ? 'step' : undefined}
              aria-label={`${index+1}. ${step.label}${done ? ' · เสร็จแล้ว' : ''}`}
            >
              {done ? '✓' : index + 1}
            </span>
          );
        })}
      </div>
    )}
    {Boolean(activity.steps?.length) && <div className={`medication-procedure ${nextStep?.interaction ? 'has-syringe-activity' : ''} ${!nextStep ? 'is-steps-complete' : ''}`}>
      <div><button type="button" className="medication-overview" aria-controls={overviewId} aria-expanded={overview} onClick={() => { putAway(); setOverview(!overview); }}>{overview ? 'ย่อรายการ' : 'ดูขั้นตอนทั้งหมด'}<span className="order-tab-note"> · {completedSteps.length}/{activity.steps?.length ?? 0}</span></button>
        <div id={overviewId} className={`medication-step-list ${overview ? 'expanded' : ''}`} aria-label="ลำดับเตรียมยา">
          {activity.steps?.map((step, index) => {
            const done = completedSteps.includes(step.id);
            const current = index === completedSteps.length;
            const Icon = stepIcons[step.icon];
            return <button key={step.id} type="button" data-activity-step-target={step.id} className={`medication-step ${done ? 'complete' : ''} ${current ? 'current' : ''}`} aria-current={current ? 'step' : undefined}
              onClick={() => {
                if(!step.interaction) onCompleteStep(step.id);
                else if(current) { setOverview(false); focusCurrent(); }
              }} disabled={confirmed || (!!step.interaction && !current)}>
              <span className="step-number">{done ? '✓' : String(index + 1).padStart(2, '0')}</span>
              <span className="step-copy"><b>{step.label}</b>{current && <small>{step.detail}{step.interaction && ' · ไปที่อุปกรณ์ ↓'}</small>}</span>
              <Icon size={17} />
            </button>;
          })}
        </div>
      </div><div className="medication-equipment-tray" onPointerDownCapture={putAway}>
        <span className="equipment-tray-label">อุปกรณ์ถัดไป</span>
        {nextStep?.interaction?.kind === 'syringe-withdrawal' ? <SyringeWithdrawalMinigame stepId={nextStep.id} equipmentLabel={nextStep.equipmentLabel} interaction={nextStep.interaction} progress={stepProgress[nextStep.id]} confirmed={confirmed} onStartDrag={onStartSyringeToolDrag} onPlaceTool={onPlaceSyringeTool} onSetAmount={onSetSyringeAmount} onComplete={onCompleteStep} /> : nextStep?.interaction ? <ObjectWorkbench key={nextStep.id} step={nextStep} interaction={nextStep.interaction} activity={activity} progress={stepProgress[nextStep.id]} readings={readings} onAction={onStepAction} onComplete={onCompleteStep} /> : nextStep ? <button type="button" className="activity-equipment-token" onPointerDown={event => onStartStepDrag(nextStep.id, event)} onClick={() => onCompleteStep(nextStep.id)} disabled={confirmed} aria-label={`ลาก ${nextStep.equipmentLabel} ไปยังขั้นตอนที่กำลังทำ หรือแตะเพื่อใช้`}>
          <span className="equipment-token-art">{equipmentSprite ? <img src={equipmentSprite} alt="" draggable="false" /> : <NextEquipment size={28} />}</span><b>{nextStep.equipmentLabel}</b><small>กดค้างลากไปขั้นปัจจุบัน · หรือแตะ</small>
        </button> : <div className="equipment-ready"><ShieldCheck size={23} /><b>ครบ {activity.steps?.length} ขั้น</b><small>ทบทวนรายการก่อนยืนยัน</small></div>}
        <div className="procedure-count"><span>{completedSteps.length}</span> / {activity.steps?.length ?? 0} ขั้นเสร็จ</div>
      </div>
    </div>}
    {!nextStep && <div className="station-check-fields" ref={worksheetKeyHints} onKeyDown={nextWorksheetEntry}><div className="station-subhead"><Syringe size={16} /> {activity.steps?.length ? 'ตรวจข้อมูลการเตรียมก่อนบันทึก' : 'บันทึกคำตอบเรื่องความปลอดภัยของยา'}</div>
      {!confirmed && draft.total>0 && <div className="draft-field-path">
        <span role="status">ตอบแล้ว {draft.count}/{draft.total} ข้อ</span>
        {draft.next<0 ? <b>พร้อมทบทวน</b> :
          <button type="button" onClick={goToBlank}>ไปข้อที่ยังไม่ตอบ →</button>}
      </div>}
      {activity.drugPhoto==='amiodarone' ? activity.fields?.map((field,i)=>
        <fieldset key={field.id} className="safety-round" data-wrong={rejected.has(field.id) || undefined} disabled={confirmed} onKeyDown={event=>focusPlayGrid(event,'button')}>
          <legend>{i+1}. {field.label}{rejected.has(field.id) && <em className="field-wrong">✕ ยังไม่ถูก</em>}</legend>
          {field.options?.map((option,j)=><button type="button" key={option}
            aria-pressed={responses[field.id]===option} onClick={()=>onSetResponse(field.id,option)}>
            <CareArt id={['output','monitoring','injection','safe'][(i+j)%4]}/>
            <span>{option}</span><b aria-hidden="true">{responses[field.id]!==option?'กขคงจ'[j]:rejected.has(field.id)?'✕':'✓'}</b>
          </button>)}
        </fieldset>
      ) : <ActivityFields activity={activity} responses={responses} confirmed={confirmed} onSetResponse={onSetResponse} marks={Object.fromEntries([...rejected].map(id => [id, 'ยังไม่ถูก']))} />}
    </div>
    }
    {activity.kind === 'fluid-balance' && decision && <div className="balance-options">{decision.options.map(option => <button key={option.id} className={decisions.includes(option.id) ? 'chosen' : ''} onClick={() => onChoose(option.id)} disabled={confirmed}>
      <ClipboardList size={15} /><b>{option.label}</b><small>{option.detail}</small>
    </button>)}</div>}
  </section>;
}
