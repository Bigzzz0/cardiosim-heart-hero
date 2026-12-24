import {stageStarts} from '../../course/stages';
import type { Checkpoint, GameCase, VitalSigns } from '../types';
import { checkpointKey } from '../../types/courseProgress';
import { readGameReturn, storageOwner } from '../../types/cardioGameBridge';
import { validAccounting } from '../systems/ScoreSystem';
import { decodeECGPreparation, LIMB_LEADS, withLegacyLimbLeads } from '../systems/ECGSystem';
// A course tab may lose its sessionStorage while localStorage survives.
// Never silently switch that tab to the shared, standalone practice slot.
function checkpointSlot(caseId: string): string | null {
  if (typeof location === 'undefined' || new URLSearchParams(location.search).get('from') !== 'web')
    return checkpointKey(caseId);
  const bridge = readGameReturn();
  if (!bridge?.student.studentId.trim()) return null;
  const { roundId, retryStage } = bridge;
  if (roundId !== undefined && (typeof roundId !== 'string' || !roundId.trim())) return null;
  if (retryStage !== undefined &&
      (!roundId || !Number.isInteger(retryStage) || retryStage < 1 || retryStage > stageStarts.length))
    return null;
  return checkpointKey(caseId, storageOwner(bridge));
}
const record = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const nonnegative = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const strings = (value: unknown): value is string[] => Array.isArray(value) && value.every(item => typeof item === 'string');
const vitals = (value: unknown): value is VitalSigns => record(value) && ['hr','bpSystolic','bpDiastolic','rr','spo2'].every(field => value[field] === null || nonnegative(value[field]));
// Persistence metadata, not part of the clinical engine snapshot.
export type StoredCheckpoint = Checkpoint & {
  attemptId?: string;
  completion?: { id: string; at: string };
};
const attemptId = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= 80;
export function parseCheckpoint(raw: string, config: GameCase): StoredCheckpoint | null {
  try {
    return parseSnapshot(JSON.parse(raw), config);
  } catch { return null; }
}

// Each stage is already decoded by the outer JSON.parse. Do not stringify
// and parse the remaining seven charts again on every resume preview.
function parseSnapshot(data: unknown, config: GameCase): StoredCheckpoint | null {
    const legacyCase1Content = record(data) && config.id === 'cardiosim-vertical-slice' && config.version === 4 && (data.version === 2 || data.version === 3);
    const legacySecond = record(data) && config.id === 'case-02-acute-decompensated-heart-failure' && data.version === 1;
    const updated = legacyCase1Content || legacySecond;
    if (!record(data) || data.caseId !== config.id || (data.version !== config.version && !updated) || !config.missions.some(m => m.id === data.mission)) return null;
    if (!strings(data.completed) || !strings(data.leads) || !strings(data.decisions) || !record(data.responses) || !Object.values(data.responses).every(value => typeof value === 'string') || !Array.isArray(data.chart) || !record(data.score) || !vitals(data.vitals)) return null;
    if (data.activitySteps !== undefined && !strings(data.activitySteps)) return null;
    if (data.activityPlacements !== undefined && (!record(data.activityPlacements) || !Object.values(data.activityPlacements).every(value => typeof value === 'string'))) return null;
    if (data.activityStepProgress !== undefined && (!record(data.activityStepProgress) || !Object.values(data.activityStepProgress).every(value => record(value) && typeof value.toolPlaced === 'boolean' && nonnegative(value.amount) && (value.layoutVersion === undefined || value.layoutVersion === 1) && (value.actions === undefined || record(value.actions) && Object.values(value.actions).every(action => typeof action === 'string'))))) return null;
    if (!['elapsed','phaseElapsed','emergencyElapsed'].every(field => nonnegative(data[field])) || !['mistakeCount','hintCount','attempts'].every(field => nonnegative((data.score as Record<string, unknown>)[field]))) return null;
    if (data.score.completionTime !== null && !nonnegative(data.score.completionTime)) return null;
    if (!validAccounting(data.score as unknown as Checkpoint['score'], config)) return null;
    if (typeof data.decisionConfirmed !== 'boolean') return null;
    if (data.score.review !== undefined && (!strings(data.score.review) || data.score.review.some(id => !config.missions.some(m => m.id === id)))) return null;
    if (legacySecond) {
      data.completed = data.completed.filter(id => id !== 'case2-start-cpr');
      data.chart = data.chart.filter(entry => !record(entry) || entry.id !== 'cpr-started');
    }
    if (!strings(data.completed) || !Array.isArray(data.chart)) return null;
    const objectives = config.missions.flatMap(m => (m.objectives ?? []).map(o => o.id));
    if (data.completed.some(id => !objectives.includes(id)) || data.leads.some(id => !config.ecg.targets.some(target => target.id === id))) return null;
    if(new Set(data.leads).size!==data.leads.length)return null;
    const leadPlacements = data.leadPlacements;
    if(leadPlacements!==undefined && (!record(leadPlacements)||Object.entries(leadPlacements).some(([id,target])=>!config.ecg.targets.some(t=>t.id===id)||typeof target!=='string'||!config.ecg.targets.some(t=>t.id===target))||new Set(Object.values(leadPlacements)).size!==Object.keys(leadPlacements).length||Object.keys(leadPlacements).length!==data.leads.length||data.leads.some(id=>!(id in leadPlacements))))return null;
    if(data.ecgConfirmed!==undefined && typeof data.ecgConfirmed!=='boolean')return null;
    if(data.ecgValidated!==undefined && (!strings(data.ecgValidated)||data.ecgValidated.some(id=>!(data.leads as string[]).includes(id))))return null;
    if(config.gradable && record(leadPlacements) && strings(data.ecgValidated) && data.ecgValidated.some(id=>leadPlacements[id]!==id))return null;
    if(config.gradable && data.ecgConfirmed===true && record(leadPlacements) && Object.entries(leadPlacements).some(([id,target])=>id!==target))return null;
    const afterECG = config.missions.findIndex(m => m.id === data.mission) > config.missions.findIndex(m => m.id === 'ECG_PLACEMENT');
    const completedLegacyECG = afterECG || data.ecgConfirmed === true;
    // A finished six-lead board stays finished; do not reopen it for the limb leads.
    if (completedLegacyECG) {
      const leads = withLegacyLimbLeads(data.leads);
      if (leads !== data.leads) {
        data.leads = leads;
        if (record(leadPlacements)) for (const id of LIMB_LEADS) leadPlacements[id] = id;
        if (strings(data.ecgValidated) && data.ecgValidated.length) data.ecgValidated = [...data.ecgValidated, ...LIMB_LEADS];
      }
    }
    if(data.ecgConfirmed===true && (data.leads as string[]).length!==config.ecg.targets.length)return null;
    const ecgPreparation = decodeECGPreparation(data.ecgPreparation, completedLegacyECG);
    if (data.ecgPreparation !== undefined && data.ecgConfirmed === true && ecgPreparation.completed.length !== 3) return null;
    data.ecgPreparation = ecgPreparation;
    const legacyECG = data.mission==='ECG_PLACEMENT' && leadPlacements===undefined && !completedLegacyECG;
    const active = config.missions.find(m => m.id === data.mission)!;
    const legacyMatchingOptions = active.id === 'DIAGNOSIS' ? ['breathing-problem','other-problem','respiratory-evidence','unrelated-evidence'] : active.id === 'NURSING_INTERVENTION' ? ['position-care','monitor-care','skip-monitoring'] : [];
    const legacyMatchingSlots = active.id === 'DIAGNOSIS' ? ['problem','support'] : ['intervention-1','intervention-2'];
    const legacyCase2Matching = (legacyCase1Content || config.id === 'case-02-acute-decompensated-heart-failure') && data.decisions.length > 0 && data.decisions.every(value => {
      const [slot, option] = value.split('::');
      return legacyMatchingSlots.includes(slot) && legacyMatchingOptions.includes(option);
    });
    const legacyCase1Treatment = config.id === 'cardiosim-vertical-slice' && active.id === 'EMERGENCY_TREATMENT' && data.decisions.length > 0 && data.decisions.every(value => ['priority-response','supine-water','wait-and-observe','response::priority-response','response::supine-water','response::wait-and-observe'].includes(value));
    if (!legacyCase2Matching && !legacyCase1Treatment && data.decisions.some(value => {
      const [slotId, optionId] = value.split('::');
      if (!active.decision?.slots?.length) return !active.decision?.options.some(option => option.id === value);
      // Accept a legacy single-choice checkpoint so restore() can reset this
      // in-progress answer while retaining already completed missions and chart.
      if (!optionId) return !active.decision.options.some(option => option.id === value);
      return !active.decision.slots.some(slot => slot.id === slotId) || !active.decision.options.some(option => option.id === optionId);
    })) return null;
    let activitySteps = (data.activitySteps as string[] | undefined) ?? [];
    let activityPlacements = (data.activityPlacements as Record<string, string> | undefined) ?? {};
    let activityStepProgress = (data.activityStepProgress as Checkpoint['activityStepProgress'] | undefined) ?? {};
    let responses = data.responses as Record<string, string>;
    const replacedMissingData = responses['missing-data-ack'] === 'recorded' && active.activity !== undefined && !active.activity.allowMissingDataAcknowledgement;
    const allowedStepIds = new Set(active.activity?.steps?.map(step => step.id) ?? []);
    const interactiveSteps = active.activity?.steps?.filter(step => step.interaction) ?? [];
    const allowedInteractionStepIds = new Set(interactiveSteps.map(step => step.id));
    const allowedItemIds = new Set(active.activity?.items?.map(item => item.id) ?? []);
    const allowedZoneIds = new Set(active.activity?.zones?.map(zone => zone.id) ?? []);
    const incompatibleActivity = activitySteps.some(id => !allowedStepIds.has(id))
      || Object.entries(activityPlacements).some(([itemId,zoneId]) => !allowedItemIds.has(itemId) || !allowedZoneIds.has(zoneId))
      || Object.entries(activityStepProgress).some(([id,progress]) => !allowedInteractionStepIds.has(id) || progress.amount > (()=>{const interaction=active.activity?.steps?.find(step=>step.id===id)?.interaction;return interaction?.kind==='syringe-withdrawal'?interaction.scaleMax:0;})())
      || Boolean(active.activity?.steps?.length && activitySteps.length === 0 && Object.keys(responses).length > 0);
    if (incompatibleActivity || replacedMissingData) { activitySteps = []; activityPlacements = {}; activityStepProgress = {}; responses = {}; }
    let resetCurrentStep = false;
    activityStepProgress = Object.fromEntries(Object.entries(activityStepProgress).flatMap(([id,progress]) => {
      const interaction = active.activity?.steps?.find(step=>step.id===id)?.interaction;
      if (!interaction || interaction.kind === 'syringe-withdrawal') return [[id,progress]];
      if (progress.layoutVersion !== 1) { resetCurrentStep = true; return []; }
      if (Object.entries(progress.actions ?? {}).some(([objectId,targetId]) => {
        const object=interaction.objects.find(item=>item.id===objectId);
        return !object || (object.targetId ? !interaction.targets.some(target=>target.id===targetId) : targetId!=='reviewed');
      })) { resetCurrentStep = true; return []; }
      return [[id,progress]];
    }));
    if (active.activity?.steps?.length && data.activityStepProgress === undefined && !data.decisionConfirmed) resetCurrentStep = true;
    for (const entry of data.chart) if (!record(entry) || !config.findings.some(f => f.id === entry.id) || !nonnegative(entry.at) || !config.missions.some(m => m.id === entry.mission) || (entry.vitals !== undefined && !vitals(entry.vitals))) return null;
    // Retry history is optional. A bad historical snapshot must not discard the
    // live attempt. Keep only a contiguous prefix so stage indices never shift.
    if (data.stageStarts !== undefined) {
      const starts: Checkpoint[] = [];
      if (Array.isArray(data.stageStarts)) {
        for (const [index, entry] of data.stageStarts.slice(0, stageStarts.length).entries()) {
          if (!record(entry) || entry.stageStarts !== undefined || entry.mission !== stageStarts[index]) break;
          const parsed = parseSnapshot(entry, config);
          if (!parsed) break;
          starts.push(parsed);
        }
      }
      data.stageStarts = starts;
    }
    // Replace saved text with trusted configuration text; storage only owns progress.
    const chart = data.chart.map(entry => ({ ...config.findings.find(f => f.id === entry.id)!, at: entry.at as number, mission: entry.mission as Checkpoint['mission'], ...(entry.vitals ? { vitals: entry.vitals as VitalSigns } : {}) }));
    const sourceVitals = { ...config.initialVitals };
    for (const mission of config.missions.slice(0, config.missions.indexOf(active) + 1)) Object.assign(sourceVitals, mission.onEnter?.vitals);
    const savedVitals = updated || (Object.values(data.vitals).every(value => value === null)) ? sourceVitals : data.vitals;
    const resetLegacyRhythm = updated && active.kind === 'decision';
    if (resetLegacyRhythm) { activitySteps = []; activityPlacements = {}; activityStepProgress = {}; }
    if (data.practiceAnswers !== undefined && (!strings(data.practiceAnswers) ||
        data.practiceAnswers.length > 20 || data.practiceAnswers.some(item => item.length > 512))) return null;
    const completion = data.mission === 'CASE_SUMMARY' && record(data.completion)
      && attemptId(data.completion.id)
      && typeof data.completion.at === 'string' && Number.isFinite(Date.parse(data.completion.at))
      ? { id: data.completion.id, at: data.completion.at } : undefined;
    return { ...data, missionHintRevealed: data.missionHintRevealed === true, attemptId: attemptId(data.attemptId) ? data.attemptId : undefined, completion, version: config.version, vitals: savedVitals, ...(replacedMissingData || legacyCase2Matching || legacyCase1Treatment || resetLegacyRhythm?{decisions:[],decisionConfirmed:false}:{}), ...(resetCurrentStep || legacyCase2Matching || legacyCase1Treatment || resetLegacyRhythm?{restartNotice:'activity-step'}:{}), ...(legacyECG?{restartNotice:'ecg-placement',leads:[],leadPlacements:{},ecgConfirmed:false,ecgValidated:[]}:{}), activitySteps, activityPlacements, activityStepProgress, responses: resetLegacyRhythm ? {} : responses, chart } as unknown as StoredCheckpoint;
}

// Only the per-attempt fields need storage. parseSnapshot rehydrates labels,
// descriptions and other static fields from the case, including retry starts.
function compact(snapshot: Checkpoint) {
  const { chart, ...rest } = snapshot;
  return { ...rest, chart: chart.map(({ id, at, mission, vitals }) => ({ id, at, mission, vitals })) };
}

export function serializeCheckpoint(value: Checkpoint) {
  return JSON.stringify({ ...compact(value), stageStarts: value.stageStarts?.map(compact) });
}

type Revision = { slot: string | null; raw: string | null; stale: boolean };
export type CheckpointWrite = 'saved' | 'conflict' | 'unavailable';

function loadCheckpoint(config: GameCase, revision?: Revision): StoredCheckpoint | null {
  try {
    const slot = checkpointSlot(config.id);
    if (!slot || (revision && revision.slot !== slot)) return null;
    const raw = localStorage.getItem(slot);
    if (revision) { revision.raw = raw; revision.stale = false; }
    return raw ? parseCheckpoint(raw, config) : null;
  } catch {
    return null;
  }
}

function changeCheckpoint(caseId: string, value: Checkpoint | null, revision?: Revision): CheckpointWrite {
  try {
    const slot = checkpointSlot(caseId);
    if (!slot || (revision && revision.slot !== slot)) return 'unavailable';
    if (revision?.stale) return 'conflict';
    const raw = value && serializeCheckpoint(value);
    // A second tab may have advanced or reset this exact save since we read it.
    // Check at the write itself: pagehide can run before a storage event arrives.
    if (revision && localStorage.getItem(slot) !== revision.raw) {
      revision.stale = true;
      return 'conflict';
    }
    if (raw === null) localStorage.removeItem(slot);
    else localStorage.setItem(slot, raw);
    if (revision) revision.raw = raw;
    return 'saved';
  } catch {
    return 'unavailable';
  }
}

// Only a deliberate load (not a preview render) adopts a different tab's save.
export function openCheckpoint(config: GameCase) {
  const revision: Revision = { slot: checkpointSlot(config.id), raw: null, stale: false };
  return {
    read: () => loadCheckpoint(config, revision),
    save: (value: Checkpoint): CheckpointWrite =>
      value.caseId === config.id ? changeCheckpoint(config.id, value, revision) : 'unavailable',
    clear: () => changeCheckpoint(config.id, null, revision),
  };
}

export function readCheckpoint(config: GameCase): StoredCheckpoint | null {
  return loadCheckpoint(config);
}

export function saveCheckpoint(value: Checkpoint): boolean {
  return changeCheckpoint(value.caseId, value) === 'saved';
}

export function clearCheckpoint(caseId: string): boolean {
  return changeCheckpoint(caseId, null) === 'saved';
}
